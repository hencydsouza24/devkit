use super::Error;
use super::recipe::Recipe;
use super::secrets::Vault;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tag {
    Local,
    Dev,
    Prod,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Connection {
    pub id: String,
    pub name: String,
    pub recipe: String,
    pub tag: Tag,
    /// Non-secret values only. Secrets live in the vault.
    pub fields: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase", tag = "kind", content = "value")]
pub enum Selection {
    All,
    Names(Vec<String>),
    Pattern(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Schedule {
    pub hour: u8,
    pub minute: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Job {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub source: String,
    pub selection: Selection,
    pub destination: Option<String>,
    pub drop: bool,
    pub schedule: Option<Schedule>,
    pub keep: u32,
    #[serde(default)]
    pub confirmation: Option<String>,
}

/// A connection with its secrets filled in. Never serialized.
pub struct Resolved {
    pub connection: Connection,
    pub recipe: Recipe,
    pub fields: BTreeMap<String, String>,
    pub secrets: Vec<String>,
}

pub const BUNDLED: &[(&str, &str)] = &[
    ("mongodb", include_str!("recipes/mongodb.yaml")),
    ("postgresql", include_str!("recipes/postgresql.yaml")),
    ("mysql", include_str!("recipes/mysql.yaml")),
    ("sqlite", include_str!("recipes/sqlite.yaml")),
];

pub struct Store {
    dir: PathBuf,
    vault: Arc<dyn Vault>,
}

fn random_hex(bytes: usize) -> Result<String, Error> {
    let mut buf = vec![0u8; bytes];
    std::io::Read::read_exact(&mut std::fs::File::open("/dev/urandom")?, &mut buf)?;
    Ok(buf.iter().map(|b| format!("{b:02x}")).collect())
}

fn invalid(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

/// Ids become file names and launchd labels.
pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

const FINGERPRINT_KEY: &str = "fingerprint-key";

impl Store {
    pub fn open(dir: &Path, vault: Arc<dyn Vault>) -> Result<Self, Error> {
        std::fs::create_dir_all(dir.join("recipes"))?;
        Ok(Self {
            dir: dir.to_path_buf(),
            vault,
        })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    fn read<T: serde::de::DeserializeOwned + Default>(&self, name: &str) -> Result<T, Error> {
        match std::fs::read(self.dir.join(name)) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|e| Error::Failed(format!("{name} is unreadable: {e}"))),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
            Err(e) => Err(e.into()),
        }
    }

    fn write<T: Serialize>(&self, name: &str, value: &T) -> Result<(), Error> {
        let path = self.dir.join(name);
        let tmp = path.with_extension(format!("tmp-{}", std::process::id()));
        let json = serde_json::to_vec_pretty(value).map_err(|e| Error::Failed(e.to_string()))?;
        std::fs::write(&tmp, json)?;
        std::fs::rename(tmp, path)?;
        Ok(())
    }

    pub fn connections(&self) -> Result<Vec<Connection>, Error> {
        self.read("connections.json")
    }

    pub fn save_connection(
        &self,
        id: Option<&str>,
        name: &str,
        recipe: &str,
        tag: Tag,
        fields: BTreeMap<String, String>,
    ) -> Result<Connection, Error> {
        if name.trim().is_empty() {
            return Err(invalid("the connection needs a name"));
        }
        let definition = self.recipe(recipe)?;
        let mut all = self.connections()?;
        let id = match id {
            Some(id) if all.iter().any(|c| c.id == id) => id.to_string(),
            Some(id) => return Err(invalid(format!("no connection {id}"))),
            None => random_hex(8)?,
        };
        let mut plain = BTreeMap::new();
        for field in &definition.fields {
            let value = fields.get(&field.key);
            if !field.secret {
                plain.insert(field.key.clone(), value.cloned().unwrap_or_default());
            } else if let Some(value) = value.filter(|v| !v.is_empty()) {
                // An empty secret means "keep what is saved": the webview never receives it.
                self.vault.set(&format!("{id}:{}", field.key), value)?;
            }
        }
        let connection = Connection {
            id: id.clone(),
            name: name.trim().to_string(),
            recipe: recipe.to_string(),
            tag,
            fields: plain,
        };
        match all.iter_mut().find(|c| c.id == id) {
            Some(existing) => *existing = connection.clone(),
            None => all.push(connection.clone()),
        }
        self.write("connections.json", &all)?;
        Ok(connection)
    }

    pub fn delete_connection(&self, id: &str) -> Result<(), Error> {
        if let Some(job) = self
            .jobs()?
            .iter()
            .find(|j| j.source == id || j.destination.as_deref() == Some(id))
        {
            return Err(invalid(format!(
                "the job \"{}\" uses this connection",
                job.name
            )));
        }
        let mut all = self.connections()?;
        if let Some(c) = all.iter().find(|c| c.id == id)
            && let Ok(recipe) = self.recipe(&c.recipe)
        {
            for field in recipe.fields.iter().filter(|f| f.secret) {
                self.vault.delete(&format!("{id}:{}", field.key))?;
            }
        }
        all.retain(|c| c.id != id);
        self.write("connections.json", &all)
    }

    pub fn resolve(&self, id: &str) -> Result<Resolved, Error> {
        let connection = self
            .connections()?
            .into_iter()
            .find(|c| c.id == id)
            .ok_or_else(|| invalid(format!("no connection {id}")))?;
        let recipe = self.recipe(&connection.recipe)?;
        let mut fields = connection.fields.clone();
        let mut secrets = Vec::new();
        for field in recipe.fields.iter().filter(|f| f.secret) {
            let value = self
                .vault
                .get(&format!("{id}:{}", field.key))
                .unwrap_or_default();
            if !value.is_empty() {
                secrets.push(value.clone());
            }
            fields.insert(field.key.clone(), value);
        }
        Ok(Resolved {
            connection,
            recipe,
            fields,
            secrets,
        })
    }

    pub fn jobs(&self) -> Result<Vec<Job>, Error> {
        self.read("jobs.json")
    }

    pub fn job(&self, id: &str) -> Result<Job, Error> {
        self.jobs()?
            .into_iter()
            .find(|j| j.id == id)
            .ok_or_else(|| invalid(format!("no job {id}")))
    }

    /// A confirmation survives a save only if it was already stored: callers cannot supply one.
    pub fn save_job(&self, mut job: Job) -> Result<Job, Error> {
        if job.name.trim().is_empty() {
            return Err(invalid("the job needs a name"));
        }
        if let Selection::Pattern(p) = &job.selection {
            regex::Regex::new(p).map_err(|e| invalid(e.to_string()))?;
        }
        if let Some(s) = &job.schedule
            && (s.hour > 23 || s.minute > 59)
        {
            return Err(invalid("that is not a time of day"));
        }
        job.keep = job.keep.max(1);
        let mut all = self.jobs()?;
        if job.id.is_empty() {
            job.id = random_hex(8)?;
        }
        if !valid_id(&job.id) {
            return Err(invalid("invalid job id"));
        }
        match all.iter_mut().find(|j| j.id == job.id) {
            Some(existing) => {
                job.confirmation = existing.confirmation.clone();
                *existing = job.clone();
            }
            None => {
                job.confirmation = None;
                all.push(job.clone());
            }
        }
        self.write("jobs.json", &all)?;
        Ok(job)
    }

    pub fn confirm_job(&self, id: &str) -> Result<(), Error> {
        let fingerprint = self.fingerprint(&self.job(id)?)?;
        let mut all = self.jobs()?;
        for job in all.iter_mut().filter(|j| j.id == id) {
            job.confirmation = Some(fingerprint.clone());
        }
        self.write("jobs.json", &all)
    }

    pub fn delete_job(&self, id: &str) -> Result<(), Error> {
        let mut all = self.jobs()?;
        all.retain(|j| j.id != id);
        self.write("jobs.json", &all)
    }

    /// Identifies what a person agreed to when they confirmed a job that writes somewhere.
    /// Keyed, because it covers secrets and is stored in plain JSON.
    pub fn fingerprint(&self, job: &Job) -> Result<String, Error> {
        use sha2::Digest;
        let key = match self.vault.get(FINGERPRINT_KEY) {
            Ok(key) => key,
            Err(_) => {
                let key = random_hex(32)?;
                self.vault.set(FINGERPRINT_KEY, &key)?;
                key
            }
        };
        let side = |id: &str| -> Result<serde_json::Value, Error> {
            let r = self.resolve(id)?;
            Ok(serde_json::json!([
                id,
                r.connection.tag,
                r.fields,
                r.recipe.hash()
            ]))
        };
        let target = job.destination.as_deref().map(side).transpose()?;
        let material =
            serde_json::json!([key, side(&job.source)?, target, job.selection, job.drop]);
        Ok(sha2::Sha256::digest(material.to_string().as_bytes())
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect())
    }

    pub fn recipe_ids(&self) -> Result<Vec<String>, Error> {
        let mut ids: Vec<String> = BUNDLED.iter().map(|(id, _)| id.to_string()).collect();
        let mut own = Vec::new();
        for entry in std::fs::read_dir(self.dir.join("recipes"))? {
            let path = entry?.path();
            if path.extension().is_some_and(|e| e == "yaml")
                && let Some(stem) = path.file_stem().and_then(|s| s.to_str())
            {
                own.push(stem.to_string());
            }
        }
        own.sort();
        ids.extend(own);
        Ok(ids)
    }

    pub fn recipe(&self, id: &str) -> Result<Recipe, Error> {
        if let Some((_, yaml)) = BUNDLED.iter().find(|(b, _)| *b == id) {
            return Recipe::parse(yaml);
        }
        if !valid_id(id) {
            return Err(invalid(format!("invalid recipe id: {id}")));
        }
        Recipe::parse(&std::fs::read_to_string(
            self.dir.join("recipes").join(format!("{id}.yaml")),
        )?)
    }

    pub fn save_recipe(&self, id: &str, yaml: &str) -> Result<(), Error> {
        if !valid_id(id) {
            return Err(invalid("use letters, numbers, - and _ for a recipe id"));
        }
        if BUNDLED.iter().any(|(b, _)| *b == id) {
            return Err(invalid(
                "that id belongs to a built-in recipe; duplicate it instead",
            ));
        }
        Recipe::parse(yaml)?;
        std::fs::write(self.dir.join("recipes").join(format!("{id}.yaml")), yaml)?;
        Ok(())
    }

    pub fn delete_recipe(&self, id: &str) -> Result<(), Error> {
        if let Some(c) = self.connections()?.iter().find(|c| c.recipe == id) {
            return Err(invalid(format!(
                "the connection \"{}\" uses this recipe",
                c.name
            )));
        }
        if !valid_id(id) {
            return Err(invalid("invalid recipe id"));
        }
        std::fs::remove_file(self.dir.join("recipes").join(format!("{id}.yaml")))?;
        Ok(())
    }

    // Approvals live in the vault: a file the webview's plugins might reach must not grant execution.
    pub fn approve_recipe(&self, id: &str) -> Result<(), Error> {
        self.vault
            .set(&format!("approved:{id}"), &self.recipe(id)?.hash())
    }

    pub fn is_approved(&self, id: &str) -> Result<bool, Error> {
        if BUNDLED.iter().any(|(b, _)| *b == id) {
            return Ok(true);
        }
        let hash = self.recipe(id)?.hash();
        Ok(self.vault.get(&format!("approved:{id}")).ok() == Some(hash))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::databases::secrets::MemoryVault;
    use std::sync::Arc;

    struct Fixture {
        dir: PathBuf,
        vault: Arc<MemoryVault>,
    }

    impl Fixture {
        fn new(name: &str) -> Self {
            let dir =
                std::env::temp_dir().join(format!("devkit-store-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            Self {
                dir,
                vault: Arc::default(),
            }
        }
        fn open(&self) -> Store {
            Store::open(&self.dir, self.vault.clone()).unwrap()
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn fields(uri: &str) -> BTreeMap<String, String> {
        [("uri".to_string(), uri.to_string())].into()
    }

    fn seeded(store: &Store) -> Job {
        let source = store
            .save_connection(None, "dev", "mongodb", Tag::Dev, fields("mongodb://dev"))
            .unwrap();
        let target = store
            .save_connection(
                None,
                "local",
                "mongodb",
                Tag::Local,
                fields("mongodb://one"),
            )
            .unwrap();
        store
            .save_job(Job {
                id: String::new(),
                name: "sync".into(),
                source: source.id,
                selection: Selection::All,
                destination: Some(target.id),
                drop: true,
                schedule: None,
                keep: 5,
                confirmation: None,
            })
            .unwrap()
    }

    #[test]
    fn secret_values_never_reach_the_json_file() {
        let fx = Fixture::new("secret");
        let store = fx.open();
        let c = store
            .save_connection(
                None,
                "dev",
                "mongodb",
                Tag::Dev,
                fields("mongodb://u:hunter2@h"),
            )
            .unwrap();
        for entry in std::fs::read_dir(&fx.dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_file() {
                assert!(!std::fs::read_to_string(path).unwrap().contains("hunter2"));
            }
        }
        assert!(c.fields.is_empty());
        assert_eq!(
            fx.open().resolve(&c.id).unwrap().fields["uri"],
            "mongodb://u:hunter2@h"
        );
    }

    #[test]
    fn saving_without_a_secret_keeps_the_stored_one() {
        let fx = Fixture::new("keep");
        let store = fx.open();
        let c = store
            .save_connection(None, "dev", "mongodb", Tag::Dev, fields("mongodb://a"))
            .unwrap();
        store
            .save_connection(Some(&c.id), "renamed", "mongodb", Tag::Dev, BTreeMap::new())
            .unwrap();
        assert_eq!(store.resolve(&c.id).unwrap().fields["uri"], "mongodb://a");
    }

    #[test]
    fn fingerprint_changes_when_target_host_changes() {
        let fx = Fixture::new("host");
        let store = fx.open();
        let job = seeded(&store);
        let before = store.fingerprint(&job).unwrap();
        store
            .save_connection(
                job.destination.as_deref(),
                "local",
                "mongodb",
                Tag::Local,
                fields("mongodb://two"),
            )
            .unwrap();
        assert_ne!(before, store.fingerprint(&job).unwrap());
    }

    #[test]
    fn fingerprint_changes_when_selection_or_drop_changes() {
        let fx = Fixture::new("selection");
        let store = fx.open();
        let job = seeded(&store);
        let before = store.fingerprint(&job).unwrap();
        let mut other = job.clone();
        other.drop = false;
        assert_ne!(before, store.fingerprint(&other).unwrap());
        let mut other = job;
        other.selection = Selection::Pattern("^a".into());
        assert_ne!(before, store.fingerprint(&other).unwrap());
    }

    #[test]
    fn fingerprint_stable_across_reopen() {
        let fx = Fixture::new("stable");
        let job = seeded(&fx.open());
        assert_eq!(
            fx.open().fingerprint(&job).unwrap(),
            fx.open().fingerprint(&job).unwrap()
        );
    }

    #[test]
    fn saving_a_job_cannot_smuggle_in_a_confirmation() {
        let fx = Fixture::new("smuggle");
        let store = fx.open();
        let mut job = seeded(&store);
        job.confirmation = Some(store.fingerprint(&job).unwrap());
        assert_eq!(store.save_job(job).unwrap().confirmation, None);
    }

    #[test]
    fn editing_a_recipe_revokes_its_approval() {
        let fx = Fixture::new("approval");
        let store = fx.open();
        let yaml = include_str!("recipes/mongodb.yaml").replace("name: MongoDB", "name: Mine");
        store.save_recipe("mine", &yaml).unwrap();
        assert!(!store.is_approved("mine").unwrap());
        store.approve_recipe("mine").unwrap();
        assert!(store.is_approved("mine").unwrap());
        store
            .save_recipe("mine", &yaml.replace("--gzip", "--quiet"))
            .unwrap();
        assert!(!store.is_approved("mine").unwrap());
        assert!(store.is_approved("mongodb").unwrap());
    }

    #[test]
    fn a_user_recipe_cannot_replace_a_bundled_one() {
        let fx = Fixture::new("shadow");
        assert!(
            fx.open()
                .save_recipe("mongodb", include_str!("recipes/mongodb.yaml"))
                .is_err()
        );
        assert!(
            fx.open()
                .save_recipe("../x", include_str!("recipes/mongodb.yaml"))
                .is_err()
        );
    }
}
