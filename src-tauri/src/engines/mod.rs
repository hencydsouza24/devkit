//! Conversion engines: downloaded on first use, run as separate processes.
mod catalog;
mod install;
mod run;
mod svgpdf;
mod unzip;
mod vectorize;

pub use run::Jobs;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State, ipc::Channel, ipc::Response};
use tauri_plugin_fs::FsExt;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error("download failed: {0}")]
    Download(String),
    #[error("{name} did not match its expected checksum, so it was not installed")]
    Checksum { name: String },
    #[error("invalid output name: {0}")]
    OutputName(String),
    #[error("unknown engine: {0}")]
    Unknown(String),
    #[error("cancelled")]
    Cancelled,
    #[error("{0}")]
    Failed(String),
}

// Tauri sends a command's error to the webview as this string.
impl Serialize for Error {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    id: &'static str,
    installed: bool,
    size_bytes: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunJob {
    id: String,
    program: String,
    input: PathBuf,
    output_name: String,
    args: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunResult {
    output_path: PathBuf,
    stdout: String,
}

fn root(app: &AppHandle) -> Result<PathBuf, Error> {
    let dir = app.path().app_data_dir();
    Ok(dir
        .map_err(|e| Error::Failed(e.to_string()))?
        .join("engines"))
}

fn engine(id: &str) -> Result<&'static catalog::Engine, Error> {
    catalog::find(id).ok_or_else(|| Error::Unknown(id.into()))
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, Error> + Send + 'static,
) -> Result<T, Error> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| Error::Failed(e.to_string()))?
}

#[tauri::command]
pub fn engine_status(app: AppHandle) -> Result<Vec<EngineStatus>, Error> {
    let root = root(&app)?;
    Ok(catalog::ENGINES
        .iter()
        .map(|e| EngineStatus {
            id: e.id,
            installed: install::is_installed(&root, e),
            size_bytes: e
                .files
                .iter()
                .filter_map(|f| std::fs::metadata(root.join(e.id).join(f.name)).ok())
                .map(|m| m.len())
                .sum(),
        })
        .collect())
}

#[tauri::command]
pub async fn engine_install(app: AppHandle, id: String) -> Result<(), Error> {
    let root = root(&app)?;
    let engine = engine(&id)?;
    blocking(move || install::install_with(&root, engine, install::curl)).await
}

#[tauri::command]
pub fn engine_remove(app: AppHandle, id: String) -> Result<(), Error> {
    let dir = root(&app)?.join(engine(&id)?.id);
    if dir.exists() {
        std::fs::remove_dir_all(dir)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn engine_asset(app: AppHandle, id: String) -> Result<Response, Error> {
    let engine = engine(&id)?;
    let file = engine
        .files
        .iter()
        .find(|f| !f.executable)
        .ok_or_else(|| Error::Unknown(id.clone()))?;
    let path = root(&app)?.join(engine.id).join(file.name);
    blocking(move || Ok(Response::new(std::fs::read(path)?))).await
}

fn program_path(app: &AppHandle, program: &str) -> Result<PathBuf, Error> {
    let id = match program {
        "ffmpeg" | "ffprobe" => "ffmpeg",
        "pandoc" => "pandoc",
        _ => return Err(Error::Unknown(program.into())),
    };
    Ok(root(app)?.join(id).join(program))
}

#[tauri::command]
pub async fn engine_run(
    app: AppHandle,
    jobs: State<'_, Jobs>,
    job: RunJob,
    on_event: Channel<String>,
) -> Result<RunResult, Error> {
    let program = program_path(&app, &job.program)?;
    run::check_output_name(&job.id)?;
    run::check_output_name(&job.output_name)?;
    run::check_args(&job.program, &job.args)?;
    if !app.fs_scope().is_allowed(&job.input) {
        return Err(Error::Failed(
            "devkit was not given access to that file".into(),
        ));
    }
    let cache = app.path().app_cache_dir();
    let dir = cache
        .map_err(|e| Error::Failed(e.to_string()))?
        .join("convert")
        .join(&job.id);
    let jobs = jobs.inner().clone();
    blocking(move || {
        std::fs::create_dir_all(&dir)?;
        let output = dir.join(&job.output_name);
        let argv = run::build_argv(&job.program, &job.args, &job.input, &output);
        let result = run::execute(&jobs, &job.id, &program, &argv, move |line| {
            let _ = on_event.send(line);
        })
        .and_then(|stdout| {
            let empty = std::fs::metadata(&output).map_or(true, |m| m.len() == 0);
            if job.program != "ffprobe" && empty {
                return Err(Error::Failed("the converter produced an empty file".into()));
            }
            Ok(stdout)
        });
        match result {
            Ok(stdout) => Ok(RunResult {
                output_path: output,
                stdout,
            }),
            Err(error) => {
                let _ = std::fs::remove_dir_all(&dir);
                Err(error)
            }
        }
    })
    .await
}

/// Resolves `path` and refuses anything outside devkit's own conversion output.
fn cached(app: &AppHandle, path: &std::path::Path) -> Result<PathBuf, Error> {
    let cache = app.path().app_cache_dir();
    let root = cache
        .map_err(|e| Error::Failed(e.to_string()))?
        .join("convert")
        .canonicalize()?;
    let resolved = path.canonicalize()?;
    if !resolved.starts_with(root) {
        return Err(Error::Failed("not a converted file".into()));
    }
    Ok(resolved)
}

#[tauri::command]
pub async fn engine_save(app: AppHandle, from: PathBuf, to: PathBuf) -> Result<(), Error> {
    let from = cached(&app, &from)?;
    if !app.fs_scope().is_allowed(&to) {
        return Err(Error::Failed(
            "devkit was not given access to that location".into(),
        ));
    }
    blocking(move || {
        std::fs::copy(from, to)?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn engine_read(app: AppHandle, path: PathBuf) -> Result<Response, Error> {
    let path = cached(&app, &path)?;
    blocking(move || Ok(Response::new(std::fs::read(path)?))).await
}

/// Results from the previous session were either saved or abandoned.
pub fn clear_cache(app: &AppHandle) {
    if let Ok(cache) = app.path().app_cache_dir() {
        let _ = std::fs::remove_dir_all(cache.join("convert"));
    }
}

#[derive(Serialize)]
pub struct Unzipped {
    dir: PathBuf,
    entries: Vec<String>,
}

fn scratch(app: &AppHandle, kind: &str) -> Result<PathBuf, Error> {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let cache = app.path().app_cache_dir();
    let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let dir = cache
        .map_err(|e| Error::Failed(e.to_string()))?
        .join("convert")
        .join(format!("{kind}-{}-{n}", std::process::id()));
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command]
pub async fn engine_unzip(app: AppHandle, path: PathBuf) -> Result<Unzipped, Error> {
    if !app.fs_scope().is_allowed(&path) {
        return Err(Error::Failed(
            "devkit was not given access to that file".into(),
        ));
    }
    let dir = scratch(&app, "unzip")?;
    app.fs_scope()
        .allow_directory(&dir, true)
        .map_err(|e| Error::Failed(e.to_string()))?;
    blocking(move || {
        let entries = unzip::unpack(&path, &dir)?;
        Ok(Unzipped { dir, entries })
    })
    .await
}

/// Links extracted frames under numbered names and returns the pattern ffmpeg reads them with.
#[tauri::command]
pub async fn engine_sequence(app: AppHandle, files: Vec<PathBuf>) -> Result<PathBuf, Error> {
    let files = files
        .iter()
        .map(|f| cached(&app, f))
        .collect::<Result<Vec<_>, _>>()?;
    let dir = scratch(&app, "frames")?;
    app.fs_scope()
        .allow_directory(&dir, true)
        .map_err(|e| Error::Failed(e.to_string()))?;
    blocking(move || unzip::number(&files, &dir)).await
}

#[tauri::command]
pub async fn engine_vectorize(
    app: AppHandle,
    path: PathBuf,
    output_name: String,
    mode: String,
    optimize: bool,
) -> Result<PathBuf, Error> {
    run::check_output_name(&output_name)?;
    if !app.fs_scope().is_allowed(&path) {
        return Err(Error::Failed(
            "devkit was not given access to that file".into(),
        ));
    }
    let output = scratch(&app, "svg")?.join(output_name);
    blocking(move || {
        std::fs::write(&output, vectorize::to_svg(&path, &mode, optimize)?)?;
        Ok(output)
    })
    .await
}

#[tauri::command]
pub async fn engine_svg_to_pdf(
    app: AppHandle,
    path: PathBuf,
    output_name: String,
) -> Result<PathBuf, Error> {
    run::check_output_name(&output_name)?;
    if !app.fs_scope().is_allowed(&path) {
        return Err(Error::Failed(
            "devkit was not given access to that file".into(),
        ));
    }
    let output = scratch(&app, "pdf")?.join(output_name);
    blocking(move || {
        std::fs::write(&output, svgpdf::to_pdf(&path)?)?;
        Ok(output)
    })
    .await
}

#[tauri::command]
pub fn engine_cancel(jobs: State<'_, Jobs>, id: String) {
    jobs.cancel(&id);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Real downloads and real binaries. Run with `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn live_install_and_run() {
        let root = std::env::temp_dir().join(format!("devkit-live-{}", std::process::id()));
        for e in catalog::ENGINES {
            install::install_with(&root, e, install::curl).unwrap();
            assert!(install::is_installed(&root, e), "{}", e.id);
        }
        let jobs = Jobs::default();
        let exec = |program: PathBuf, args: &[&str]| {
            let argv: Vec<String> = args.iter().map(|a| a.to_string()).collect();
            run::execute(&jobs, "live", &program, &argv, |_| {}).unwrap()
        };
        let ffmpeg = root.join("ffmpeg/ffmpeg");
        println!("{}", exec(ffmpeg.clone(), &["-hide_banner", "-encoders"]));
        let wav = root.join("t.wav").display().to_string();
        let mp3 = root.join("t.mp3").display().to_string();
        exec(
            ffmpeg.clone(),
            &["-f", "lavfi", "-i", "sine=duration=1", &wav],
        );
        exec(ffmpeg, &["-i", &wav, &mp3]);
        let probe = exec(
            root.join("ffmpeg/ffprobe"),
            &[
                "-v",
                "error",
                "-show_entries",
                "stream=codec_name",
                "-of",
                "csv=p=0",
                &mp3,
            ],
        );
        assert_eq!(probe.trim(), "mp3");
        assert!(exec(root.join("pandoc/pandoc"), &["--version"]).contains("3.14"));
        std::fs::remove_dir_all(&root).unwrap();
    }
}
