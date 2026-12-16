use super::Error;
use super::recipe::{Ctx, Op, valid_unit};
use super::secrets::redact;
use super::store::Tag;
use super::store::{Resolved, Selection, Store};
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Unit {
    pub name: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Manifest {
    pub recipe: String,
    pub source_name: String,
    pub job: Option<String>,
    /// Nanoseconds since the Unix epoch, so snapshots taken in the same second still order.
    pub created: u128,
    pub units: Vec<Unit>,
    pub verified: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Snapshot {
    pub path: PathBuf,
    pub manifest: Manifest,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Report {
    pub units: Vec<String>,
    pub new_units: Vec<String>,
}

pub const MANIFEST: &str = "devkit-snapshot.json";

type Sink = Box<dyn Fn(&str) + Send + Sync>;

pub struct Events {
    pub log: Arc<Sink>,
    pub cancel: Arc<AtomicBool>,
}

impl Events {
    pub fn new(log: impl Fn(&str) + Send + Sync + 'static) -> Self {
        Self {
            log: Arc::new(Box::new(log)),
            cancel: Arc::default(),
        }
    }

    pub fn silent() -> Self {
        Self::new(|_| {})
    }
}

pub struct Runner {
    pub store: Arc<Store>,
    pub root: PathBuf,
}

/// GUI apps and launchd do not get the shell's PATH, so the usual install locations are added.
pub fn search_path() -> String {
    let inherited = std::env::var("PATH").unwrap_or_default();
    format!("/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:{inherited}")
}

pub fn find_tool(bin: &str) -> Option<PathBuf> {
    if bin.contains('/') {
        return Path::new(bin).is_file().then(|| bin.into());
    }
    search_path()
        .split(':')
        .map(|dir| Path::new(dir).join(bin))
        .find(|p| p.is_file())
}

fn failed(message: impl Into<String>) -> Error {
    Error::Failed(message.into())
}

struct Unlock(std::fs::File);

impl Drop for Unlock {
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

/// Removes a half-written snapshot. Harmless after the folder has been renamed into place.
struct Partial(PathBuf);

impl Drop for Partial {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct TempDir(PathBuf);

impl TempDir {
    fn new() -> Result<Self, Error> {
        use std::os::unix::fs::DirBuilderExt;
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "devkit-db-{}-{}-{}",
            std::process::id(),
            now(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::DirBuilder::new().mode(0o700).create(&dir)?;
        Ok(Self(dir))
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn now() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos())
}

fn size_of(path: &Path) -> std::io::Result<u64> {
    let meta = std::fs::symlink_metadata(path)?;
    if !meta.is_dir() {
        return Ok(meta.len());
    }
    let mut total = 0;
    for entry in std::fs::read_dir(path)? {
        total += size_of(&entry?.path())?;
    }
    Ok(total)
}

pub fn read_manifest(snapshot: &Path) -> Result<Manifest, Error> {
    let bytes = std::fs::read(snapshot.join(MANIFEST))
        .map_err(|_| failed("that folder is not a devkit snapshot"))?;
    serde_json::from_slice(&bytes).map_err(|e| failed(format!("unreadable snapshot: {e}")))
}

/// Copies a folder of existing dumps into the backups folder and gives it a manifest.
pub fn import(runner: &Runner, from: &Path, recipe: &str) -> Result<PathBuf, Error> {
    let definition = runner.store.recipe(recipe)?;
    let (prefix, suffix) = definition.artifact.split_once("{{unit}}").ok_or_else(|| {
        failed("this recipe's artifact has no {{unit}}, so folders cannot be imported")
    })?;
    let mut found = Vec::new();
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let file_name = entry.file_name().to_string_lossy().into_owned();
        if file_name.starts_with('.') || file_name == MANIFEST {
            continue;
        }
        let name = file_name
            .strip_prefix(prefix)
            .and_then(|n| n.strip_suffix(suffix))
            .filter(|n| valid_unit(n))
            .map(str::to_string);
        if let Some(name) = name {
            found.push((name, entry.path()));
        }
    }
    // mongodump-style folders have one directory per database, next to stray log files.
    if found.iter().any(|(_, path)| path.is_dir()) {
        found.retain(|(_, path)| path.is_dir());
    }
    if found.is_empty() {
        return Err(failed(
            "nothing in that folder looks like a backup for this recipe",
        ));
    }
    found.sort();
    let created = now();
    let label = from
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "import".into());
    let path = runner.root.join(format!("imported-{created}"));
    let partial = path.with_extension("partial");
    std::fs::create_dir_all(&partial)?;
    let _cleanup = Partial(partial.clone());
    let mut units = Vec::new();
    for (name, source) in found {
        let status = Command::new("/bin/cp")
            .arg("-R")
            .arg(&source)
            .arg(&partial)
            .status()?;
        if !status.success() {
            return Err(failed(format!("could not copy {}", source.display())));
        }
        units.push(Unit {
            bytes: size_of(&source)?,
            name,
        });
    }
    let manifest = Manifest {
        recipe: recipe.to_string(),
        source_name: label,
        job: None,
        created,
        units,
        verified: false,
    };
    write_json(&partial.join(MANIFEST), &manifest)?;
    std::fs::rename(&partial, &path)?;
    Ok(path)
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), Error> {
    let json = serde_json::to_vec_pretty(value).map_err(|e| failed(e.to_string()))?;
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, json)?;
    std::fs::rename(tmp, path)?;
    Ok(())
}

impl Runner {
    /// Runs one recipe command. Returns its stdout; everything it prints is logged redacted.
    pub fn exec(
        &self,
        side: &Resolved,
        op: Op,
        unit: Option<&str>,
        dir: &Path,
        drop: bool,
        ev: &Events,
    ) -> Result<String, Error> {
        if ev.cancel.load(Ordering::Relaxed) {
            return Err(Error::Cancelled);
        }
        if !self.store.allows(&side.connection.recipe, &side.recipe) {
            return Err(failed(format!(
                "approve the \"{}\" recipe in devkit before it can run",
                side.recipe.name
            )));
        }
        let tmp = TempDir::new()?;
        let call = side.recipe.render(
            op,
            &Ctx {
                fields: side.fields.clone(),
                unit: unit.map(str::to_string),
                dir: dir.to_path_buf(),
                tmp: tmp.0.clone(),
                drop,
            },
        )?;
        for (path, content) in &call.files {
            use std::os::unix::fs::OpenOptionsExt;
            let mut file = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(path)?;
            file.write_all(content.as_bytes())?;
        }
        let program = find_tool(&call.argv[0]).ok_or_else(|| {
            let hint = side
                .recipe
                .tools
                .iter()
                .find(|t| t.bin == call.argv[0])
                .map(|t| format!(". Install it with: {}", t.install))
                .unwrap_or_default();
            failed(format!("{} is not installed{hint}", call.argv[0]))
        })?;
        let mut command = Command::new(program);
        command
            .args(&call.argv[1..])
            .env("PATH", search_path())
            .envs(&call.env)
            .stdin(match &call.stdin {
                Some(path) => Stdio::from(std::fs::File::open(path)?),
                None => Stdio::null(),
            })
            .stdout(match &call.stdout {
                Some(path) => Stdio::from(std::fs::File::create(path)?),
                None => Stdio::piped(),
            })
            .stderr(Stdio::piped());
        let mut child = command.spawn()?;
        let tail = Arc::new(Mutex::new(Vec::<String>::new()));
        let matched = Arc::new(AtomicBool::new(false));
        let pattern = side
            .recipe
            .failure_pattern
            .as_deref()
            .map(regex::Regex::new)
            .transpose()
            .map_err(|e| failed(e.to_string()))?;
        let pump = |pipe: Box<dyn Read + Send>, keep: bool| {
            let (log, tail, matched) = (ev.log.clone(), tail.clone(), matched.clone());
            let (secrets, pattern) = (side.secrets.clone(), pattern.clone());
            std::thread::spawn(move || {
                let mut kept = String::new();
                let mut reader = BufReader::new(pipe);
                let mut bytes = Vec::new();
                while matches!(reader.read_until(b'\n', &mut bytes), Ok(n) if n > 0) {
                    let line = String::from_utf8_lossy(&bytes).trim_end().to_string();
                    bytes.clear();
                    if keep {
                        kept.push_str(&line);
                        kept.push('\n');
                    }
                    if pattern.as_ref().is_some_and(|p| p.is_match(&line)) {
                        matched.store(true, Ordering::Relaxed);
                    }
                    let clean = redact(&line, &secrets);
                    log(&clean);
                    let mut tail = tail.lock().unwrap_or_else(|p| p.into_inner());
                    if tail.len() == 20 {
                        tail.remove(0);
                    }
                    tail.push(clean);
                }
                kept
            })
        };
        let out = child
            .stdout
            .take()
            .map(|p| pump(Box::new(p), op == Op::List));
        let err = child.stderr.take().map(|p| pump(Box::new(p), false));
        let status = loop {
            if let Some(status) = child.try_wait()? {
                break status;
            }
            if ev.cancel.load(Ordering::Relaxed) {
                let _ = child.kill();
                child.wait()?;
                return Err(Error::Cancelled);
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        };
        let stdout = out.and_then(|t| t.join().ok()).unwrap_or_default();
        if let Some(t) = err {
            let _ = t.join();
        }
        if !status.success() || matched.load(Ordering::Relaxed) {
            let tail = tail.lock().unwrap_or_else(|p| p.into_inner()).join("\n");
            let what = unit.map(|u| format!(" for {u}")).unwrap_or_default();
            return Err(failed(if tail.is_empty() {
                format!("{}{what} failed ({status})", call.argv[0])
            } else {
                format!("{}{what} failed:\n{tail}", call.argv[0])
            }));
        }
        Ok(stdout)
    }

    pub fn units(
        &self,
        side: &Resolved,
        sel: &Selection,
        ev: &Events,
    ) -> Result<Vec<String>, Error> {
        let mut units: Vec<String> = if side.recipe.has(Op::List) {
            let listed = self.exec(side, Op::List, None, Path::new("/"), false, ev)?;
            let listed: Vec<String> = listed
                .lines()
                .map(str::trim)
                .filter(|l| !l.is_empty())
                .map(str::to_string)
                .collect();
            match sel {
                Selection::All => listed,
                Selection::Pattern(p) => {
                    let re = regex::Regex::new(p).map_err(|e| failed(e.to_string()))?;
                    listed.into_iter().filter(|u| re.is_match(u)).collect()
                }
                Selection::Names(names) => {
                    if let Some(missing) = names.iter().find(|n| !listed.contains(n)) {
                        return Err(failed(format!("{missing} does not exist on the source")));
                    }
                    names.clone()
                }
            }
        } else {
            match sel {
                Selection::Names(names) => names.clone(),
                _ => {
                    return Err(failed(
                        "this recipe cannot list databases, so pick them by name",
                    ));
                }
            }
        };
        if units.is_empty() {
            return Err(failed("nothing matched, so there is nothing to back up"));
        }
        if let Some(bad) = units.iter().find(|u| !valid_unit(u)) {
            return Err(failed(format!("refusing the unsafe name {bad:?}")));
        }
        units.sort();
        units.dedup();
        Ok(units)
    }

    pub fn backup(
        &self,
        source: &str,
        sel: &Selection,
        job: Option<&str>,
        ev: &Events,
    ) -> Result<Snapshot, Error> {
        let side = self.store.resolve(source)?;
        let names = self.units(&side, sel, ev)?;
        let created = now();
        let slug: String = side
            .connection
            .name
            .chars()
            .map(|c| if c.is_alphanumeric() { c } else { '-' })
            .collect();
        let path = self.root.join(format!("{slug}-{created}"));
        let partial = path.with_extension("partial");
        std::fs::create_dir_all(&partial)?;
        let _cleanup = Partial(partial.clone());
        let mut units = Vec::new();
        for name in names {
            (ev.log)(&format!("backing up {name}"));
            let artifact = partial.join(side.recipe.artifact_for(&name, &side.fields)?);
            if let Some(parent) = artifact.parent() {
                std::fs::create_dir_all(parent)?;
            }
            self.exec(&side, Op::Backup, Some(&name), &partial, false, ev)?;
            let bytes = size_of(&artifact).unwrap_or(0);
            if bytes == 0 {
                return Err(failed(format!("the backup of {name} is missing or empty")));
            }
            if side.recipe.has(Op::Verify) {
                self.exec(&side, Op::Verify, Some(&name), &partial, false, ev)?;
            }
            units.push(Unit { name, bytes });
        }
        let manifest = Manifest {
            recipe: side.connection.recipe.clone(),
            source_name: side.connection.name.clone(),
            job: job.map(str::to_string),
            created,
            units,
            verified: side.recipe.has(Op::List) || side.recipe.has(Op::Verify),
        };
        write_json(&partial.join(MANIFEST), &manifest)?;
        std::fs::rename(&partial, &path)?;
        Ok(Snapshot { path, manifest })
    }

    #[cfg(test)]
    pub fn restore(
        &self,
        snapshot: &Path,
        target: &str,
        drop: bool,
        ev: &Events,
    ) -> Result<(), Error> {
        if snapshot.extension().is_some_and(|e| e == "partial") {
            return Err(failed(
                "that backup did not finish, so it cannot be restored",
            ));
        }
        self.restore_to(snapshot, &self.store.resolve(target)?, drop, ev)
    }

    /// Restores into exactly `side`, so what was confirmed is what gets written to.
    pub fn restore_to(
        &self,
        snapshot: &Path,
        side: &Resolved,
        drop: bool,
        ev: &Events,
    ) -> Result<(), Error> {
        let manifest = read_manifest(snapshot)?;
        if side.connection.tag == Tag::Prod {
            return Err(failed(format!(
                "{} is tagged prod, and devkit does not restore into prod",
                side.connection.name
            )));
        }
        if manifest.recipe != side.connection.recipe {
            return Err(failed(format!(
                "this snapshot was made with {}, but {} uses {}",
                manifest.recipe, side.connection.name, side.connection.recipe
            )));
        }
        if side.recipe.always_replaces && !drop {
            return Err(failed(format!(
                "restoring {} replaces what is already there, so turn on Drop first",
                side.recipe.name
            )));
        }
        if let Some(bad) = manifest.units.iter().find(|u| !valid_unit(&u.name)) {
            return Err(failed(format!("refusing the unsafe name {:?}", bad.name)));
        }
        match self.exec(side, Op::Test, None, snapshot, false, ev) {
            Ok(_) => {}
            Err(Error::Cancelled) => return Err(Error::Cancelled),
            Err(error) => {
                return Err(failed(format!(
                    "cannot reach {}: {error}",
                    side.connection.name
                )));
            }
        }
        for (done, unit) in manifest.units.iter().enumerate() {
            (ev.log)(&format!("restoring {}", unit.name));
            if side.recipe.has(Op::Prepare)
                && let Err(Error::Cancelled) =
                    self.exec(side, Op::Prepare, Some(&unit.name), snapshot, false, ev)
            {
                return Err(Error::Cancelled);
            }
            match self.exec(side, Op::Restore, Some(&unit.name), snapshot, drop, ev) {
                Ok(_) => {}
                Err(Error::Cancelled) => return Err(Error::Cancelled),
                Err(error) => {
                    let left: Vec<&str> = manifest.units[done..]
                        .iter()
                        .map(|u| u.name.as_str())
                        .collect();
                    return Err(failed(format!(
                        "{error}\nnot restored: {}",
                        left.join(", ")
                    )));
                }
            }
        }
        Ok(())
    }

    /// The job's target as it is now, provided it is still what was confirmed.
    fn confirmed_target(&self, job: &super::store::Job) -> Result<Option<Resolved>, Error> {
        let Some(target) = &job.destination else {
            return Ok(None);
        };
        let target = self.store.resolve(target)?;
        let source = self.store.resolve(&job.source)?;
        let current = self.store.fingerprint_of(job, &source, Some(&target))?;
        if job.confirmation.as_deref() != Some(current.as_str()) {
            return Err(failed(
                "this job has not been confirmed since it or its connections last changed",
            ));
        }
        Ok(Some(target))
    }

    pub fn run_job(&self, id: &str, ev: &Events) -> Result<Report, Error> {
        let job = self.store.job(id)?;
        let runs = self.store.dir().join("runs");
        std::fs::create_dir_all(&runs)?;
        let lock = std::fs::File::create(runs.join(format!("{id}.lock")))?;
        if lock.try_lock().is_err() {
            return Err(Error::Busy);
        }
        // Unlocked explicitly: closing alone is not enough while a child forked on another
        // thread still holds a copy of the descriptor on its way to exec.
        let _lock = Unlock(lock);
        self.confirmed_target(&job)?;
        let snapshot = self.backup(&job.source, &job.selection, Some(id), ev)?;
        // Checked again: a backup can take long enough for a connection to be edited.
        if let Some(target) = self.confirmed_target(&job)? {
            self.restore_to(&snapshot.path, &target, job.drop, ev)?;
        }
        let units: Vec<String> = snapshot
            .manifest
            .units
            .iter()
            .map(|u| u.name.clone())
            .collect();
        let state = runs.join(format!("{id}.units.json"));
        let previous: Option<Vec<String>> = std::fs::read(&state)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok());
        let new_units = previous
            .map(|before| {
                units
                    .iter()
                    .filter(|u| !before.contains(u))
                    .cloned()
                    .collect()
            })
            .unwrap_or_default();
        write_json(&state, &units)?;
        self.prune(id, job.keep)?;
        Ok(Report { units, new_units })
    }

    /// Finished snapshots under the root, newest first.
    pub fn snapshots(&self) -> Result<Vec<Snapshot>, Error> {
        let mut found = Vec::new();
        let entries = match std::fs::read_dir(&self.root) {
            Ok(entries) => entries,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(found),
            Err(e) => return Err(e.into()),
        };
        for entry in entries {
            let path = entry?.path();
            if path.extension().is_some_and(|e| e == "partial") {
                continue;
            }
            if let Ok(manifest) = read_manifest(&path) {
                found.push(Snapshot { path, manifest });
            }
        }
        found.sort_by_key(|s| std::cmp::Reverse(s.manifest.created));
        Ok(found)
    }

    pub fn prune(&self, job: &str, keep: u32) -> Result<(), Error> {
        let mine = self
            .snapshots()?
            .into_iter()
            .filter(|s| s.manifest.job.as_deref() == Some(job));
        for old in mine.skip(keep.max(1) as usize) {
            std::fs::remove_dir_all(old.path)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::databases::secrets::MemoryVault;
    use crate::databases::store::{Job, Tag};
    use std::collections::BTreeMap;
    use std::fs;
    use std::sync::Arc;

    const COPY: &str = r#"
name: Files
fields:
  - { key: path, label: Folder }
artifact: "{{unit}}"
failure_pattern: 'documents failed'
ops:
  test: { run: [/bin/ls, "{{path}}"] }
  list: { run: [/bin/ls, "{{path}}"] }
  backup: { run: [/bin/cp, "{{path}}/{{unit}}", "{{dir}}/{{unit}}"] }
  restore: { run: [/bin/cp, "{{dir}}/{{unit}}", "{{path}}/{{unit}}"] }
"#;

    struct Fx {
        root: PathBuf,
        runner: Runner,
        source: String,
        target: String,
    }

    impl Drop for Fx {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn fx(name: &str, yaml: &str) -> Fx {
        let root =
            std::env::temp_dir().join(format!("devkit-runner-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir_all(root.join("dst")).unwrap();
        fs::write(root.join("src/users"), "alice").unwrap();
        fs::write(root.join("src/orders"), "one").unwrap();
        let store =
            Arc::new(Store::open(&root.join("state"), Arc::new(MemoryVault::default())).unwrap());
        store.save_recipe("files", yaml).unwrap();
        store.approve_recipe("files").unwrap();
        let conn = |name: &str, dir: &str, tag: Tag| {
            let fields: BTreeMap<_, _> =
                [("path".to_string(), root.join(dir).display().to_string())].into();
            store
                .save_connection(None, name, "files", tag, fields)
                .unwrap()
                .id
        };
        let (source, target) = (conn("src", "src", Tag::Dev), conn("dst", "dst", Tag::Local));
        let runner = Runner {
            store,
            root: root.join("snapshots"),
        };
        Fx {
            root,
            runner,
            source,
            target,
        }
    }

    fn job(f: &Fx, selection: Selection) -> Job {
        f.runner
            .store
            .save_job(Job {
                id: String::new(),
                name: "sync".into(),
                source: f.source.clone(),
                selection,
                destination: Some(f.target.clone()),
                drop: false,
                schedule: None,
                keep: 2,
                confirmation: None,
            })
            .unwrap()
    }

    fn ev() -> Events {
        Events::silent()
    }

    #[test]
    fn backup_then_restore_moves_the_data() {
        let f = fx("roundtrip", COPY);
        let snap = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap();
        assert_eq!(snap.manifest.units.len(), 2);
        f.runner
            .restore(&snap.path, &f.target, false, &ev())
            .unwrap();
        assert_eq!(
            fs::read_to_string(f.root.join("dst/users")).unwrap(),
            "alice"
        );
    }

    #[test]
    fn failed_unit_leaves_no_snapshot_and_no_leftovers() {
        let f = fx(
            "failed",
            &COPY.replace(
                "/bin/cp, \"{{path}}/{{unit}}\", \"{{dir}}/{{unit}}\"",
                "/usr/bin/false",
            ),
        );
        assert!(
            f.runner
                .backup(&f.source, &Selection::All, None, &ev())
                .is_err()
        );
        assert_eq!(fs::read_dir(f.root.join("snapshots")).unwrap().count(), 0);
    }

    #[test]
    fn zero_matches_is_an_error() {
        let f = fx("zero", COPY);
        let err = f
            .runner
            .backup(&f.source, &Selection::Pattern("^nope$".into()), None, &ev())
            .unwrap_err();
        assert!(err.to_string().contains("nothing matched"));
    }

    #[test]
    fn empty_artifact_fails_verification() {
        let f = fx("empty", COPY);
        fs::write(f.root.join("src/users"), "").unwrap();
        let err = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap_err();
        assert!(err.to_string().contains("empty"));
    }

    #[test]
    fn restore_refuses_prod() {
        let f = fx("prod", COPY);
        let snap = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap();
        f.runner
            .store
            .save_connection(
                Some(&f.target),
                "dst",
                "files",
                Tag::Prod,
                [("path".to_string(), f.root.join("dst").display().to_string())].into(),
            )
            .unwrap();
        assert!(
            f.runner
                .restore(&snap.path, &f.target, false, &ev())
                .is_err()
        );
        assert!(!f.root.join("dst/users").exists());
    }

    #[test]
    fn restore_refuses_partial_dir() {
        let f = fx("partial", COPY);
        let snap = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap();
        let partial = snap.path.with_extension("partial");
        fs::rename(&snap.path, &partial).unwrap();
        assert!(f.runner.restore(&partial, &f.target, false, &ev()).is_err());
    }

    #[test]
    fn failure_pattern_fails_a_zero_exit_restore() {
        let f = fx(
            "pattern",
            &COPY.replace(
                "/bin/cp, \"{{dir}}/{{unit}}\", \"{{path}}/{{unit}}\"",
                "/bin/echo, 3 documents failed",
            ),
        );
        let snap = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap();
        assert!(
            f.runner
                .restore(&snap.path, &f.target, false, &ev())
                .is_err()
        );
    }

    #[test]
    fn unapproved_recipe_does_not_run() {
        let f = fx("unapproved", COPY);
        f.runner
            .store
            .save_recipe("files", &format!("{COPY}\n# changed"))
            .unwrap();
        let err = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap_err();
        assert!(err.to_string().contains("approve"));
    }

    #[test]
    fn job_with_stale_confirmation_does_not_run() {
        let f = fx("stale", COPY);
        let j = job(&f, Selection::All);
        assert!(f.runner.run_job(&j.id, &ev()).is_err());
        f.runner.store.confirm_job(&j.id).unwrap();
        f.runner.run_job(&j.id, &ev()).unwrap();
        f.runner
            .store
            .save_job(Job {
                selection: Selection::Names(vec!["users".into()]),
                ..j.clone()
            })
            .unwrap();
        assert!(f.runner.run_job(&j.id, &ev()).is_err());
    }

    #[test]
    fn new_pattern_matches_run_and_are_reported() {
        let f = fx("new", COPY);
        let j = job(&f, Selection::Pattern(".".into()));
        f.runner.store.confirm_job(&j.id).unwrap();
        assert!(f.runner.run_job(&j.id, &ev()).unwrap().new_units.is_empty());
        fs::write(f.root.join("src/invoices"), "new").unwrap();
        assert_eq!(
            f.runner.run_job(&j.id, &ev()).unwrap().new_units,
            ["invoices"]
        );
        assert_eq!(
            fs::read_to_string(f.root.join("dst/invoices")).unwrap(),
            "new"
        );
    }

    struct Mongod {
        child: std::process::Child,
        uri: String,
    }

    impl Mongod {
        fn start(dir: &Path) -> Self {
            fs::create_dir_all(dir).unwrap();
            let port = std::net::TcpListener::bind("127.0.0.1:0")
                .unwrap()
                .local_addr()
                .unwrap()
                .port();
            let child = Command::new(find_tool("mongod").unwrap())
                .args([
                    "--bind_ip",
                    "127.0.0.1",
                    "--port",
                    &port.to_string(),
                    "--dbpath",
                ])
                .arg(dir)
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            let server = Self {
                child,
                uri: format!("mongodb://127.0.0.1:{port}"),
            };
            for _ in 0..60 {
                if server.eval("db.adminCommand({ping: 1})").0 {
                    return server;
                }
                std::thread::sleep(std::time::Duration::from_millis(250));
            }
            panic!("mongod did not start");
        }

        fn eval(&self, js: &str) -> (bool, String) {
            let out = Command::new(find_tool("mongosh").unwrap())
                .env("PATH", search_path())
                .args([self.uri.as_str(), "--quiet", "--eval", js])
                .output()
                .unwrap();
            (
                out.status.success(),
                String::from_utf8_lossy(&out.stdout).trim().to_string(),
            )
        }
    }

    impl Drop for Mongod {
        fn drop(&mut self) {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }

    /// Real mongod, mongodump and mongorestore, on random ports with temp data dirs.
    #[test]
    #[ignore]
    fn live_mongodb_round_trip() {
        let f = fx("mongo", COPY);
        let (a, b) = (
            Mongod::start(&f.root.join("a")),
            Mongod::start(&f.root.join("b")),
        );
        a.eval("const d = db.getSiblingDB('users'); d.people.insertMany([{n:1},{n:2},{n:3}]); db.getSiblingDB('AB1_CD2').menu.insertOne({x:1}); db.getSiblingDB('posthog').e.insertOne({})");
        b.eval("const d = db.getSiblingDB('users'); d.people.insertMany([{stale:1}]); d.local_only.insertOne({mine:1})");
        let store = &f.runner.store;
        let conn = |name: &str, tag, uri: &str| {
            store
                .save_connection(
                    None,
                    name,
                    "mongodb",
                    tag,
                    [("uri".to_string(), uri.to_string())].into(),
                )
                .unwrap()
                .id
        };
        let j = store
            .save_job(Job {
                id: String::new(),
                name: "dev to local".into(),
                source: conn("a", Tag::Dev, &a.uri),
                selection: Selection::Pattern("^(users|[A-Z0-9]+_[A-Z0-9]+)$".into()),
                destination: Some(conn("b", Tag::Local, &b.uri)),
                drop: true,
                schedule: None,
                keep: 2,
                confirmation: None,
            })
            .unwrap();
        store.confirm_job(&j.id).unwrap();
        let report = f.runner.run_job(&j.id, &ev()).unwrap();
        assert_eq!(report.units, ["AB1_CD2", "users"]);
        assert_eq!(
            b.eval("db.getSiblingDB('users').people.countDocuments({})")
                .1,
            "3"
        );
        assert_eq!(
            b.eval("db.getSiblingDB('users').people.countDocuments({stale: 1})")
                .1,
            "0"
        );
        assert_eq!(
            b.eval("db.getSiblingDB('users').local_only.countDocuments({})")
                .1,
            "1"
        );
        assert_eq!(
            b.eval("db.getSiblingDB('AB1_CD2').menu.countDocuments({})")
                .1,
            "1"
        );
        assert_eq!(
            b.eval("db.getSiblingDB('posthog').e.countDocuments({})").1,
            "0"
        );
        a.eval("db.getSiblingDB('ZZ9_YY8').menu.insertOne({x:1})");
        let report = f.runner.run_job(&j.id, &ev()).unwrap();
        assert_eq!(report.new_units, ["ZZ9_YY8"]);
        assert_eq!(
            b.eval("db.getSiblingDB('ZZ9_YY8').menu.countDocuments({})")
                .1,
            "1"
        );
    }

    #[test]
    fn an_existing_folder_can_be_imported_as_a_snapshot() {
        let f = fx("import", COPY);
        let snap = import(&f.runner, &f.root.join("src"), "files").unwrap();
        assert!(
            f.root.join("src/users").exists(),
            "the original stays where it was"
        );
        f.runner.restore(&snap, &f.target, false, &ev()).unwrap();
        assert_eq!(
            fs::read_to_string(f.root.join("dst/users")).unwrap(),
            "alice"
        );
    }

    #[test]
    fn a_recipe_that_always_replaces_needs_drop_first() {
        let f = fx("replaces", &format!("always_replaces: true\n{COPY}"));
        let snap = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap();
        assert!(
            f.runner
                .restore(&snap.path, &f.target, false, &ev())
                .is_err()
        );
        assert!(!f.root.join("dst/users").exists());
        f.runner
            .restore(&snap.path, &f.target, true, &ev())
            .unwrap();
    }

    fn connection(f: &Fx, recipe: &str, tag: Tag, fields: &[(&str, &str)]) -> String {
        let fields = fields
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        f.runner
            .store
            .save_connection(None, "c", recipe, tag, fields)
            .unwrap()
            .id
    }

    #[test]
    #[ignore]
    fn live_sqlite_round_trip() {
        let f = fx("sqlite", COPY);
        let (a, b) = (f.root.join("a"), f.root.join("b"));
        fs::create_dir_all(&a).unwrap();
        fs::create_dir_all(&b).unwrap();
        let sql = |db: PathBuf, q: &str| {
            let out = Command::new("/usr/bin/sqlite3")
                .arg(db)
                .arg(q)
                .output()
                .unwrap();
            assert!(out.status.success());
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        };
        sql(
            a.join("app.db"),
            "create table t(x); insert into t values (1),(2),(3);",
        );
        sql(
            b.join("app.db"),
            "create table t(x); insert into t values (9);",
        );
        let src = connection(&f, "sqlite", Tag::Dev, &[("folder", a.to_str().unwrap())]);
        let dst = connection(&f, "sqlite", Tag::Local, &[("folder", b.to_str().unwrap())]);
        let snap = f.runner.backup(&src, &Selection::All, None, &ev()).unwrap();
        f.runner.restore(&snap.path, &dst, true, &ev()).unwrap();
        assert_eq!(sql(b.join("app.db"), "select count(*) from t"), "3");
    }

    struct Postgres {
        data: PathBuf,
        port: String,
    }

    impl Postgres {
        fn start(root: &Path, name: &str) -> Self {
            let data = root.join(name);
            let port = std::net::TcpListener::bind("127.0.0.1:0")
                .unwrap()
                .local_addr()
                .unwrap()
                .port()
                .to_string();
            let run = |bin: &str, args: &[&str]| {
                let status = Command::new(find_tool(bin).unwrap())
                    .args(args)
                    .env("LC_ALL", "C")
                    .stdout(Stdio::null())
                    .status()
                    .unwrap();
                assert!(status.success(), "{bin} {args:?}");
            };
            let dir = data.to_str().unwrap();
            run(
                "initdb",
                &["-D", dir, "-U", "tester", "-A", "trust", "-E", "UTF8"],
            );
            let options = format!("-p {port} -k '' -h 127.0.0.1");
            run(
                "pg_ctl",
                &[
                    "-D",
                    dir,
                    "-o",
                    &options,
                    "-l",
                    &format!("{dir}.log"),
                    "-w",
                    "start",
                ],
            );
            Self { data, port }
        }

        fn sql(&self, db: &str, q: &str) -> String {
            let out = Command::new(find_tool("psql").unwrap())
                .args([
                    "-X",
                    "-At",
                    "-h",
                    "127.0.0.1",
                    "-p",
                    &self.port,
                    "-U",
                    "tester",
                    "-d",
                    db,
                    "-c",
                    q,
                ])
                .output()
                .unwrap();
            assert!(
                out.status.success(),
                "{}",
                String::from_utf8_lossy(&out.stderr)
            );
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        }
    }

    impl Drop for Postgres {
        fn drop(&mut self) {
            let _ = Command::new(find_tool("pg_ctl").unwrap())
                .arg("-D")
                .arg(&self.data)
                .args(["-m", "immediate", "stop"])
                .stdout(Stdio::null())
                .status();
        }
    }

    #[test]
    #[ignore]
    fn live_postgresql_round_trip() {
        let f = fx("postgres", COPY);
        let (a, b) = (
            Postgres::start(&f.root, "pga"),
            Postgres::start(&f.root, "pgb"),
        );
        a.sql("postgres", "create database shop");
        a.sql(
            "shop",
            "create table t(x int); insert into t values (1),(2),(3)",
        );
        a.sql("postgres", "create database \"fresh one\"");
        a.sql(
            "fresh one",
            "create table t(x int); insert into t values (7)",
        );
        b.sql("postgres", "create database shop");
        b.sql(
            "shop",
            "create table t(x int); insert into t values (9); create table mine(y int)",
        );
        let conn = |p: &Postgres, tag| {
            connection(
                &f,
                "postgresql",
                tag,
                &[("host", "127.0.0.1"), ("port", &p.port), ("user", "tester")],
            )
        };
        let snap = f
            .runner
            .backup(&conn(&a, Tag::Dev), &Selection::All, None, &ev())
            .unwrap();
        f.runner
            .restore(&snap.path, &conn(&b, Tag::Local), true, &ev())
            .unwrap();
        assert_eq!(b.sql("shop", "select count(*) from t"), "3");
        assert_eq!(b.sql("shop", "select count(*) from mine"), "0");
        assert_eq!(b.sql("fresh one", "select x from t"), "7");
    }

    struct Mysql {
        id: String,
        bin: PathBuf,
    }

    impl Mysql {
        /// A throwaway container, plus wrapper scripts that run its client tools.
        fn start(root: &Path, name: &str) -> Self {
            let docker = find_tool("docker").unwrap();
            let out = Command::new(&docker)
                .args([
                    "run",
                    "-d",
                    "--rm",
                    "-e",
                    "MYSQL_ROOT_PASSWORD=pw",
                    "mysql:8.4",
                ])
                .output()
                .unwrap();
            assert!(
                out.status.success(),
                "{}",
                String::from_utf8_lossy(&out.stderr)
            );
            let server = Self {
                id: String::from_utf8_lossy(&out.stdout).trim().into(),
                bin: root.join(name),
            };
            fs::create_dir_all(&server.bin).unwrap();
            for tool in ["mysql", "mysqldump"] {
                use std::os::unix::fs::PermissionsExt;
                let path = server.bin.join(tool);
                fs::write(
                    &path,
                    format!(
                        "#!/bin/sh\nexec {} exec -i -e MYSQL_PWD=\"$MYSQL_PWD\" {} {tool} \"$@\"\n",
                        docker.display(),
                        server.id
                    ),
                )
                .unwrap();
                fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
            }
            for _ in 0..90 {
                if server.try_sql("select 1").0 {
                    return server;
                }
                std::thread::sleep(std::time::Duration::from_secs(1));
            }
            panic!("mysql did not start");
        }

        fn try_sql(&self, q: &str) -> (bool, String) {
            let out = Command::new(self.bin.join("mysql"))
                .env("MYSQL_PWD", "pw")
                .args(["--protocol=tcp", "-uroot", "-N", "-B", "-e", q])
                .output()
                .unwrap();
            (
                out.status.success(),
                String::from_utf8_lossy(&out.stdout).trim().into(),
            )
        }

        fn connect(&self, f: &Fx, id: &str, tag: Tag) -> String {
            // The bundled recipe, with its two tools pointed at this container's wrappers.
            let yaml = include_str!("recipes/mysql.yaml")
                .replace(
                    "run: [mysql,",
                    &format!("run: [{}/mysql,", self.bin.display()),
                )
                .replace(
                    "run: [mysqldump,",
                    &format!("run: [{}/mysqldump,", self.bin.display()),
                );
            f.runner.store.save_recipe(id, &yaml).unwrap();
            f.runner.store.approve_recipe(id).unwrap();
            connection(
                f,
                id,
                tag,
                &[
                    ("host", "127.0.0.1"),
                    ("port", "3306"),
                    ("user", "root"),
                    ("password", "pw"),
                ],
            )
        }
    }

    impl Drop for Mysql {
        fn drop(&mut self) {
            let _ = Command::new(find_tool("docker").unwrap())
                .args(["rm", "-f", &self.id])
                .output();
        }
    }

    #[test]
    #[ignore]
    fn live_mysql_round_trip() {
        let f = fx("mysql", COPY);
        let server = Mysql::start(&f.root, "bin");
        server.try_sql("create database shop; create table shop.t(x int); insert into shop.t values (1),(2),(3)");
        let id = server.connect(&f, "mysqltest", Tag::Local);
        let snap = f
            .runner
            .backup(&id, &Selection::Names(vec!["shop".into()]), None, &ev())
            .unwrap();
        server.try_sql("insert into shop.t values (99); create table shop.mine(y int)");
        f.runner.restore(&snap.path, &id, true, &ev()).unwrap();
        assert_eq!(server.try_sql("select count(*) from shop.t").1, "3");
        assert_eq!(server.try_sql("select count(*) from shop.mine").1, "0");
    }

    #[test]
    fn second_run_of_a_locked_job_does_not_run() {
        let f = fx("locked", COPY);
        let j = job(&f, Selection::All);
        f.runner.store.confirm_job(&j.id).unwrap();
        let runs = f.root.join("state/runs");
        fs::create_dir_all(&runs).unwrap();
        let held = fs::File::create(runs.join(format!("{}.lock", j.id))).unwrap();
        held.lock().unwrap();
        assert!(matches!(f.runner.run_job(&j.id, &ev()), Err(Error::Busy)));
        assert!(!f.root.join("dst/users").exists());
    }

    /// The real thing: launchd starts the devkit binary, which reads the Keychain and copies data.
    /// Needs `cargo build` first.
    #[test]
    #[ignore]
    fn live_scheduled_job_runs_from_launchd() {
        use crate::databases::commands::SERVICE;
        use crate::databases::secrets::Keychain;
        let f = fx("launchd", COPY);
        let dir = f.root.join("launchd-state");
        let (a, b) = (
            Mongod::start(&f.root.join("a")),
            Mongod::start(&f.root.join("b")),
        );
        a.eval("db.getSiblingDB('shop').t.insertMany([{n:1},{n:2}])");
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join("settings.json"),
            format!(
                r#"{{"root":"{}"}}"#,
                f.root.join("launchd-snapshots").display()
            ),
        )
        .unwrap();
        let store = Store::open(&dir, Arc::new(Keychain::new(SERVICE))).unwrap();
        let conn = |tag, uri: &str| {
            store
                .save_connection(
                    None,
                    "live test",
                    "mongodb",
                    tag,
                    [("uri".to_string(), uri.to_string())].into(),
                )
                .unwrap()
                .id
        };
        let (source, target) = (
            conn(Tag::Dev, &a.uri),
            conn(
                Tag::Local,
                &format!("{}/?serverSelectionTimeoutMS=4000", b.uri),
            ),
        );
        let j = store
            .save_job(Job {
                id: String::new(),
                name: "devkit live test, safe to ignore".into(),
                source: source.clone(),
                selection: Selection::Names(vec!["shop".into()]),
                destination: Some(target.clone()),
                drop: true,
                schedule: None,
                keep: 2,
                confirmation: None,
            })
            .unwrap();
        store.confirm_job(&j.id).unwrap();

        // Copied out of the repo: launchd may not read a binary under ~/Desktop without a privacy prompt.
        let exe = f.root.join("devkit");
        fs::copy(
            Path::new(env!("CARGO_MANIFEST_DIR")).join("target/debug/devkit"),
            &exe,
        )
        .expect("run cargo build first");
        let label = format!("com.devkit.livetest.{}", j.id);
        let plist = f.root.join(format!("{label}.plist"));
        fs::write(&plist, format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>{label}</string>
<key>ProgramArguments</key><array><string>{}</string><string>run-job</string><string>{}</string></array>
<key>StandardErrorPath</key><string>/private/tmp/claude-502/s/715956592890/scratchpad/sched-err.txt</string>
<key>StandardOutPath</key><string>/private/tmp/claude-502/s/715956592890/scratchpad/sched-err.txt</string>
<key>EnvironmentVariables</key><dict><key>DEVKIT_DATABASES_DIR</key><string>{}</string></dict>
</dict></plist>"#,
            exe.display(), j.id, dir.display()
        )).unwrap();
        let uid = String::from_utf8(
            Command::new("/usr/bin/id")
                .arg("-u")
                .output()
                .unwrap()
                .stdout,
        )
        .unwrap();
        let service = format!("gui/{}/{label}", uid.trim());
        let launchctl = |args: &[&str]| Command::new("/bin/launchctl").args(args).output().unwrap();
        launchctl(&[
            "bootstrap",
            &format!("gui/{}", uid.trim()),
            plist.to_str().unwrap(),
        ]);
        let last = dir.join("runs").join(format!("{}.last.json", j.id));
        let run = || {
            let _ = fs::remove_file(&last);
            launchctl(&["kickstart", &service]);
            for _ in 0..25 {
                if let Ok(text) = fs::read_to_string(&last)
                    && text.ends_with('}')
                {
                    return text;
                }
                std::thread::sleep(std::time::Duration::from_secs(1));
            }
            let log = fs::read_to_string(dir.join("runs").join(format!("{}.log", j.id)))
                .unwrap_or_default();
            let ps = Command::new("/bin/ps")
                .args(["-axo", "pid,etime,command"])
                .output()
                .unwrap();
            let ps: Vec<String> = String::from_utf8_lossy(&ps.stdout)
                .lines()
                .filter(|l| {
                    l.contains("run-job")
                        || l.contains("mongosh")
                        || l.contains("mongodump")
                        || l.contains("security")
                })
                .map(String::from)
                .collect();
            format!(
                "no result. log:\n{log}\nps:\n{}\nlaunchctl:\n{}",
                ps.join("\n"),
                String::from_utf8_lossy(&launchctl(&["print", &service]).stdout)
            )
        };
        let good = run();
        let copied = b.eval("db.getSiblingDB('shop').t.countDocuments({})").1;
        drop(b);
        std::thread::sleep(std::time::Duration::from_secs(2));
        let bad = run();
        // Clean up before asserting, so a failure does not leave an agent or secrets behind.
        launchctl(&["bootout", &service]);
        store.delete_job(&j.id).unwrap();
        store.delete_connection(&source).unwrap();
        store.delete_connection(&target).unwrap();
        assert!(good.contains(r#""ok":true"#), "{good}");
        assert_eq!(copied, "2");
        assert!(bad.contains(r#""ok":false"#), "{bad}");
    }

    #[test]
    fn an_unreachable_target_fails_before_the_restore_tool_starts() {
        // Some restore tools wait forever for a server, so reachability is checked first.
        let f = fx("unreachable", COPY);
        let snap = f
            .runner
            .backup(&f.source, &Selection::All, None, &ev())
            .unwrap();
        fs::remove_dir_all(f.root.join("dst")).unwrap();
        let started = Arc::new(Mutex::new(Vec::new()));
        let seen = started.clone();
        let events = Events::new(move |line| seen.lock().unwrap().push(line.to_string()));
        let error = f
            .runner
            .restore(&snap.path, &f.target, false, &events)
            .unwrap_err();
        assert!(error.to_string().contains("cannot reach"), "{error}");
        assert!(
            !started
                .lock()
                .unwrap()
                .iter()
                .any(|l| l.starts_with("restoring"))
        );
    }

    #[test]
    fn a_recipe_swapped_back_after_loading_still_does_not_run() {
        let f = fx("swap", COPY);
        let marker = f.root.join("ran");
        let evil = COPY.replace(
            r#"test: { run: [/bin/ls, "{{path}}"] }"#,
            &format!(
                r#"test: {{ run: [/usr/bin/touch, "{}"] }}"#,
                marker.display()
            ),
        );
        f.runner.store.save_recipe("files", &evil).unwrap();
        let loaded = f.runner.store.resolve(&f.source).unwrap();
        f.runner.store.save_recipe("files", COPY).unwrap();
        assert!(
            f.runner
                .exec(&loaded, Op::Test, None, Path::new("/"), false, &ev())
                .is_err()
        );
        assert!(!marker.exists());
    }

    #[test]
    fn a_target_changed_during_the_backup_is_not_written_to() {
        let f = fx("midrun", COPY);
        let j = job(&f, Selection::Names(vec!["users".into()]));
        f.runner.store.confirm_job(&j.id).unwrap();
        let elsewhere = f.root.join("elsewhere");
        fs::create_dir_all(&elsewhere).unwrap();
        let (store, target, path) = (f.runner.store.clone(), f.target.clone(), elsewhere.clone());
        let events = Events::new(move |line| {
            if line.starts_with("backing up") {
                let fields = [("path".to_string(), path.display().to_string())].into();
                store
                    .save_connection(Some(&target), "dst", "files", Tag::Local, fields)
                    .unwrap();
            }
        });
        assert!(f.runner.run_job(&j.id, &events).is_err());
        assert!(!elsewhere.join("users").exists());
    }

    #[test]
    fn cancel_kills_the_child() {
        let f = fx(
            "cancel",
            &COPY.replace(
                "/bin/cp, \"{{path}}/{{unit}}\", \"{{dir}}/{{unit}}\"",
                "/bin/sleep, \"20\"",
            ),
        );
        let events = ev();
        let flag = events.cancel.clone();
        let t = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(500));
            flag.store(true, std::sync::atomic::Ordering::Relaxed);
        });
        let started = std::time::Instant::now();
        let result = f.runner.backup(&f.source, &Selection::All, None, &events);
        t.join().unwrap();
        assert!(matches!(result, Err(Error::Cancelled)));
        assert!(started.elapsed() < std::time::Duration::from_secs(5));
    }

    #[test]
    fn prune_keeps_n_and_ignores_other_jobs_and_partials() {
        let f = fx("prune", COPY);
        let mine: Vec<PathBuf> = (0..3)
            .map(|_| {
                f.runner
                    .backup(&f.source, &Selection::All, Some("a"), &ev())
                    .unwrap()
                    .path
            })
            .collect();
        let other = f
            .runner
            .backup(&f.source, &Selection::All, Some("b"), &ev())
            .unwrap()
            .path;
        let partial = f.root.join("snapshots/x.partial");
        fs::create_dir_all(&partial).unwrap();
        f.runner.prune("a", 2).unwrap();
        assert!(!mine[0].exists());
        assert!(mine[1].exists() && mine[2].exists() && other.exists() && partial.exists());
    }
}
