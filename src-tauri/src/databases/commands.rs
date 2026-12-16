//! Tauri commands. Anything that grants execution or writes to a database is confirmed here
//! with a native dialog, so the webview cannot do it on its own.
use super::Error;
use super::recipe::Field;
use super::runner::{self, Events, Report, Runner, Snapshot, find_tool};
use super::secrets::Keychain;
use super::store::{Connection, Job, Selection, Store, Tag};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

pub const SERVICE: &str = "com.devkit.databases";

#[derive(Default, Clone)]
pub struct Running(Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>);

impl Running {
    fn map(&self) -> MutexGuard<'_, HashMap<String, Arc<AtomicBool>>> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Kills every running tool and waits briefly, so none outlives the app.
    pub fn shutdown(&self) {
        self.map()
            .values()
            .for_each(|f| f.store(true, Ordering::Relaxed));
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(1);
        while !self.map().is_empty() && std::time::Instant::now() < deadline {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }
}

#[derive(Default, Serialize, Deserialize)]
struct Settings {
    root: Option<PathBuf>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LastRun {
    /// Seconds since the Unix epoch.
    pub finished: u64,
    pub ok: bool,
    pub message: String,
}

pub fn open_runner(dir: &Path) -> Result<Runner, Error> {
    let store = Arc::new(Store::open(dir, Arc::new(Keychain::new(SERVICE)))?);
    let settings: Settings = std::fs::read(dir.join("settings.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    let root = match settings.root {
        Some(root) => root,
        None => PathBuf::from(std::env::var("HOME").unwrap_or_default()).join("devkit-backups"),
    };
    Ok(Runner { store, root })
}

/// Runs a job and records how it went, for the jobs list. Shared with scheduled runs.
pub fn run_and_record(runner: &Runner, id: &str, ev: &Events) -> Result<Report, Error> {
    let result = runner.run_job(id, ev);
    if !matches!(result, Err(Error::Busy)) {
        let record = LastRun {
            finished: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_secs()),
            ok: result.is_ok(),
            message: match &result {
                Ok(report) => summary(report),
                Err(error) => error.to_string(),
            },
        };
        let dir = runner.store.dir().join("runs");
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(json) = serde_json::to_vec(&record) {
            let _ = std::fs::write(dir.join(format!("{id}.last.json")), json);
        }
    }
    result
}

pub fn summary(report: &Report) -> String {
    let count = report.units.len();
    let mut text = format!(
        "{count} {}",
        if count == 1 { "database" } else { "databases" }
    );
    if !report.new_units.is_empty() {
        text.push_str(&format!(". New: {}", report.new_units.join(", ")));
    }
    text
}

/// Points launchd at this copy of devkit, in case it was moved or updated.
pub fn sync_schedules(app: &AppHandle) {
    let result = dir(app)
        .and_then(|dir| open_runner(&dir))
        .and_then(|r| super::schedule::sync(&r.store.jobs()?));
    if let Err(error) = result {
        eprintln!("could not update scheduled jobs: {error}");
    }
}

fn dir(app: &AppHandle) -> Result<PathBuf, Error> {
    let data = app.path().app_data_dir();
    Ok(data
        .map_err(|e| Error::Failed(e.to_string()))?
        .join("databases"))
}

async fn blocking<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(AppHandle, Runner) -> Result<T, Error> + Send + 'static,
) -> Result<T, Error> {
    let runner = open_runner(&dir(app)?)?;
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || work(app, runner))
        .await
        .map_err(|e| Error::Failed(e.to_string()))?
}

fn ask(app: &AppHandle, title: &str, message: String, confirm: &str) -> Result<(), Error> {
    let yes = app
        .dialog()
        .message(message)
        .title(title)
        .buttons(MessageDialogButtons::OkCancelCustom(
            confirm.into(),
            "Cancel".into(),
        ))
        .blocking_show();
    if yes { Ok(()) } else { Err(Error::Cancelled) }
}

/// Resolves `path` and refuses anything that is not a snapshot directly inside the root.
fn snapshot_in(root: &Path, path: &Path) -> Result<PathBuf, Error> {
    let resolved = path.canonicalize()?;
    if resolved.parent() != Some(root.canonicalize()?.as_path())
        || !resolved.join(runner::MANIFEST).is_file()
    {
        return Err(Error::Failed(
            "that is not a snapshot in your backups folder".into(),
        ));
    }
    Ok(resolved)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeInfo {
    id: String,
    name: String,
    bundled: bool,
    approved: bool,
    can_list: bool,
    yaml: String,
    fields: Vec<FieldInfo>,
    missing_tools: Vec<MissingTool>,
    error: Option<String>,
}

#[derive(Serialize)]
struct FieldInfo {
    key: String,
    label: String,
    secret: bool,
    default: String,
}

#[derive(Serialize)]
struct MissingTool {
    bin: String,
    install: String,
}

#[tauri::command]
pub async fn db_recipes(app: AppHandle) -> Result<Vec<RecipeInfo>, Error> {
    blocking(&app, |_, r| {
        let mut all = Vec::new();
        for id in r.store.recipe_ids()? {
            let bundled = super::store::BUNDLED.iter().any(|(b, _)| *b == id);
            let raw = match super::store::BUNDLED.iter().find(|(b, _)| *b == id) {
                Some((_, yaml)) => yaml.to_string(),
                None => std::fs::read_to_string(
                    r.store.dir().join("recipes").join(format!("{id}.yaml")),
                )?,
            };
            all.push(match r.store.recipe(&id) {
                Ok(recipe) => RecipeInfo {
                    approved: r.store.is_approved(&id)?,
                    can_list: recipe.has(super::recipe::Op::List),
                    yaml: raw,
                    fields: recipe
                        .fields
                        .iter()
                        .map(
                            |Field {
                                 key,
                                 label,
                                 secret,
                                 default,
                             }| FieldInfo {
                                key: key.clone(),
                                label: label.clone(),
                                secret: *secret,
                                default: default.clone(),
                            },
                        )
                        .collect(),
                    missing_tools: recipe
                        .tools
                        .iter()
                        .filter(|t| find_tool(&t.bin).is_none())
                        .map(|t| MissingTool {
                            bin: t.bin.clone(),
                            install: t.install.clone(),
                        })
                        .collect(),
                    name: recipe.name,
                    error: None,
                    bundled,
                    id,
                },
                Err(error) => RecipeInfo {
                    name: id.clone(),
                    approved: false,
                    can_list: false,
                    yaml: raw,
                    fields: vec![],
                    missing_tools: vec![],
                    error: Some(error.to_string()),
                    bundled,
                    id,
                },
            });
        }
        Ok(all)
    })
    .await
}

#[tauri::command]
pub async fn db_save_recipe(app: AppHandle, id: String, yaml: String) -> Result<(), Error> {
    blocking(&app, move |_, r| r.store.save_recipe(&id, &yaml)).await
}

#[tauri::command]
pub async fn db_delete_recipe(app: AppHandle, id: String) -> Result<(), Error> {
    blocking(&app, move |_, r| r.store.delete_recipe(&id)).await
}

#[tauri::command]
pub async fn db_approve_recipe(app: AppHandle, id: String) -> Result<(), Error> {
    blocking(&app, move |app, r| {
        let recipe = r.store.recipe(&id)?;
        ask(
            &app,
            "Allow this recipe to run commands?",
            format!(
                "\"{}\" will be able to run these programs on your Mac, with your connection secrets:\n\n{}\n\nOnly allow a recipe you wrote or have read.",
                recipe.name,
                recipe.describe()
            ),
            "Allow",
        )?;
        r.store.approve_recipe_as(&id, &recipe)
    })
    .await
}

#[tauri::command]
pub async fn db_import_recipe(app: AppHandle) -> Result<Option<String>, Error> {
    blocking(&app, |app, r| {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Recipe", &["yaml", "yml"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| Error::Failed(e.to_string()))?;
        let stem: String = path
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default()
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '_' {
                    c
                } else {
                    '-'
                }
            })
            .collect();
        let existing = r.store.recipe_ids()?;
        let id = (1..)
            .map(|n| {
                if n == 1 {
                    stem.clone()
                } else {
                    format!("{stem}-{n}")
                }
            })
            .find(|id| !existing.contains(id))
            .unwrap_or(stem.clone());
        r.store.save_recipe(&id, &std::fs::read_to_string(path)?)?;
        Ok(Some(id))
    })
    .await
}

#[tauri::command]
pub async fn db_export_recipe(app: AppHandle, id: String) -> Result<(), Error> {
    blocking(&app, move |app, r| {
        let recipe = r.store.recipe(&id)?;
        let Some(file) = app
            .dialog()
            .file()
            .set_file_name(format!("{id}.yaml"))
            .blocking_save_file()
        else {
            return Ok(());
        };
        let path = file.into_path().map_err(|e| Error::Failed(e.to_string()))?;
        std::fs::write(path, recipe.source())?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn db_connections(app: AppHandle) -> Result<Vec<Connection>, Error> {
    blocking(&app, |_, r| r.store.connections()).await
}

#[derive(Deserialize)]
pub struct ConnectionInput {
    id: Option<String>,
    name: String,
    recipe: String,
    tag: Tag,
    fields: BTreeMap<String, String>,
}

#[tauri::command]
pub async fn db_save_connection(
    app: AppHandle,
    input: ConnectionInput,
) -> Result<Connection, Error> {
    blocking(&app, move |app, r| {
        // Taking the prod tag off is what would make a production database writable.
        if let Some(id) = &input.id
            && input.tag != Tag::Prod
            && r.store
                .connections()?
                .iter()
                .any(|c| &c.id == id && c.tag == Tag::Prod)
        {
            ask(
                &app,
                "Remove the prod tag?",
                format!(
                    "devkit will be able to restore into \"{}\", which can overwrite its data.",
                    input.name
                ),
                "Remove prod tag",
            )?;
        }
        r.store.save_connection(
            input.id.as_deref(),
            &input.name,
            &input.recipe,
            input.tag,
            input.fields,
        )
    })
    .await
}

#[tauri::command]
pub async fn db_delete_connection(app: AppHandle, id: String) -> Result<(), Error> {
    blocking(&app, move |_, r| r.store.delete_connection(&id)).await
}

#[tauri::command]
pub async fn db_test_connection(app: AppHandle, id: String) -> Result<(), Error> {
    blocking(&app, move |_, r| {
        let side = r.store.resolve(&id)?;
        r.exec(
            &side,
            super::recipe::Op::Test,
            None,
            Path::new("/"),
            false,
            &Events::silent(),
        )?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn db_list_units(app: AppHandle, id: String) -> Result<Vec<String>, Error> {
    blocking(&app, move |_, r| {
        r.units(&r.store.resolve(&id)?, &Selection::All, &Events::silent())
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobInfo {
    #[serde(flatten)]
    job: Job,
    needs_confirmation: bool,
    last_run: Option<LastRun>,
}

#[tauri::command]
pub async fn db_jobs(app: AppHandle) -> Result<Vec<JobInfo>, Error> {
    blocking(&app, |_, r| {
        let mut all = Vec::new();
        for mut job in r.store.jobs()? {
            let needs_confirmation =
                job.destination.is_some() && r.store.fingerprint(&job).ok() != job.confirmation;
            let last_run = std::fs::read(
                r.store
                    .dir()
                    .join("runs")
                    .join(format!("{}.last.json", job.id)),
            )
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok());
            job.confirmation = None;
            all.push(JobInfo {
                job,
                needs_confirmation,
                last_run,
            });
        }
        Ok(all)
    })
    .await
}

#[tauri::command]
pub async fn db_save_job(app: AppHandle, job: Job) -> Result<String, Error> {
    blocking(&app, move |_, r| {
        let id = r.store.save_job(job)?.id;
        super::schedule::sync(&r.store.jobs()?)?;
        Ok(id)
    })
    .await
}

#[tauri::command]
pub async fn db_delete_job(app: AppHandle, id: String) -> Result<(), Error> {
    blocking(&app, move |_, r| {
        r.store.delete_job(&id)?;
        super::schedule::sync(&r.store.jobs()?)
    })
    .await
}

#[tauri::command]
pub async fn db_confirm_job(app: AppHandle, id: String) -> Result<(), Error> {
    blocking(&app, move |app, r| {
        let job = r.store.job(&id)?;
        let Some(target) = &job.destination else {
            return Ok(());
        };
        let target = r.store.resolve(target)?;
        let source = r.store.resolve(&job.source)?;
        if target.connection.tag == Tag::Prod {
            return Err(Error::Failed(format!(
                "{} is tagged prod, and devkit does not restore into prod",
                target.connection.name
            )));
        }
        let shown = r.store.fingerprint_of(&job, &source, Some(&target))?;
        let what = match &job.selection {
            Selection::All => "every database".to_string(),
            Selection::Names(names) => names.join(", "),
            Selection::Pattern(p) => {
                format!("every database matching {p}, including ones created later")
            }
        };
        ask(
            &app,
            "Allow this job to write?",
            format!(
                "\"{}\" will copy {what}\n\nfrom {} ({})\ninto {} ({:?}, {})\n\n{}",
                job.name,
                source.connection.name,
                source.endpoint(),
                target.connection.name,
                target.connection.tag,
                target.endpoint(),
                if job.drop {
                    "What is already there under the same names will be dropped and replaced."
                } else {
                    "Existing data is not dropped first."
                }
            ),
            "Allow",
        )?;
        r.store.confirm_job_as(&id, &shown)
    })
    .await
}

async fn tracked<T: Send + 'static>(
    app: &AppHandle,
    running: &Running,
    run_id: String,
    log: Channel<String>,
    work: impl FnOnce(AppHandle, Runner, &Events) -> Result<T, Error> + Send + 'static,
) -> Result<T, Error> {
    let events = Events::new(move |line| {
        let _ = log.send(line.to_string());
    });
    running.map().insert(run_id.clone(), events.cancel.clone());
    let result = blocking(app, move |app, r| work(app, r, &events)).await;
    running.map().remove(&run_id);
    result
}

#[tauri::command]
pub async fn db_run_job(
    app: AppHandle,
    running: State<'_, Running>,
    id: String,
    run_id: String,
    log: Channel<String>,
) -> Result<String, Error> {
    tracked(&app, running.inner(), run_id, log, move |_, r, ev| {
        run_and_record(&r, &id, ev).map(|report| summary(&report))
    })
    .await
}

#[tauri::command]
pub async fn db_backup(
    app: AppHandle,
    running: State<'_, Running>,
    connection: String,
    selection: Selection,
    run_id: String,
    log: Channel<String>,
) -> Result<Snapshot, Error> {
    tracked(&app, running.inner(), run_id, log, move |_, r, ev| {
        r.backup(&connection, &selection, None, ev)
    })
    .await
}

#[tauri::command]
pub async fn db_restore(
    app: AppHandle,
    running: State<'_, Running>,
    snapshot: PathBuf,
    target: String,
    drop: bool,
    run_id: String,
    log: Channel<String>,
) -> Result<(), Error> {
    tracked(&app, running.inner(), run_id, log, move |app, r, ev| {
        let path = snapshot_in(&r.root, &snapshot)?;
        let manifest = runner::read_manifest(&path)?;
        let side = r.store.resolve(&target)?;
        if side.connection.tag == Tag::Prod {
            return Err(Error::Failed(format!(
                "{} is tagged prod, and devkit does not restore into prod",
                side.connection.name
            )));
        }
        let names: Vec<&str> = manifest.units.iter().map(|u| u.name.as_str()).collect();
        ask(
            &app,
            "Restore?",
            format!(
                "This writes {} into {} ({:?}, {}).\n\n{}",
                names.join(", "),
                side.connection.name,
                side.connection.tag,
                side.endpoint(),
                if drop {
                    "What is already there under the same names will be dropped and replaced."
                } else {
                    "Existing data is not dropped first."
                }
            ),
            "Restore",
        )?;
        r.restore_to(&path, &side, drop, ev)
    })
    .await
}

#[tauri::command]
pub fn db_cancel(running: State<'_, Running>, run_id: String) {
    if let Some(flag) = running.map().get(&run_id) {
        flag.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub async fn db_snapshots(app: AppHandle) -> Result<Vec<Snapshot>, Error> {
    blocking(&app, |_, r| r.snapshots()).await
}

#[tauri::command]
pub async fn db_delete_snapshot(app: AppHandle, path: PathBuf) -> Result<(), Error> {
    blocking(&app, move |app, r| {
        let path = snapshot_in(&r.root, &path)?;
        ask(
            &app,
            "Delete this backup?",
            format!("{}\n\nThis cannot be undone.", path.display()),
            "Delete",
        )?;
        std::fs::remove_dir_all(path)?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn db_reveal(app: AppHandle, path: PathBuf) -> Result<(), Error> {
    blocking(&app, move |_, r| {
        std::process::Command::new("/usr/bin/open")
            .arg("-R")
            .arg(snapshot_in(&r.root, &path)?)
            .spawn()?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn db_import_snapshot(app: AppHandle, recipe: String) -> Result<bool, Error> {
    blocking(&app, move |app, r| {
        let Some(folder) = app.dialog().file().blocking_pick_folder() else {
            return Ok(false);
        };
        let from = folder
            .into_path()
            .map_err(|e| Error::Failed(e.to_string()))?;
        runner::import(&r, &from, &recipe)?;
        Ok(true)
    })
    .await
}

#[tauri::command]
pub async fn db_root(app: AppHandle) -> Result<PathBuf, Error> {
    blocking(&app, |_, r| Ok(r.root)).await
}

#[tauri::command]
pub async fn db_pick_root(app: AppHandle) -> Result<Option<PathBuf>, Error> {
    blocking(&app, |app, r| {
        let Some(folder) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let root = folder
            .into_path()
            .map_err(|e| Error::Failed(e.to_string()))?;
        let json = serde_json::to_vec(&Settings {
            root: Some(root.clone()),
        })
        .map_err(|e| Error::Failed(e.to_string()))?;
        std::fs::write(r.store.dir().join("settings.json"), json)?;
        Ok(Some(root))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_snapshots_directly_inside_the_root_are_accepted() {
        let base = std::env::temp_dir().join(format!("devkit-guard-{}", std::process::id()));
        let root = base.join("root");
        for dir in ["root/good", "root/plain", "root/good/nested", "outside"] {
            std::fs::create_dir_all(base.join(dir)).unwrap();
        }
        for dir in ["root/good", "root/good/nested", "outside"] {
            std::fs::write(base.join(dir).join(runner::MANIFEST), "{}").unwrap();
        }
        assert!(snapshot_in(&root, &root.join("good")).is_ok());
        for bad in [
            "root",
            "root/plain",
            "root/good/nested",
            "outside",
            "root/good/../../outside",
        ] {
            assert!(snapshot_in(&root, &base.join(bad)).is_err(), "{bad}");
        }
        std::fs::remove_dir_all(base).unwrap();
    }
}
