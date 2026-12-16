use super::Error;
use super::catalog::{Engine, File};
use std::fs;
use std::path::Path;
#[cfg(test)]
use std::path::PathBuf;
use std::process::Command;

pub fn is_installed(root: &Path, engine: &Engine) -> bool {
    engine
        .files
        .iter()
        .all(|file| root.join(engine.id).join(file.name).is_file())
}

/// Stages every file in a temp directory and renames it into place last, so a failed or
/// interrupted install leaves nothing that looks installed.
pub fn install_with(
    root: &Path,
    engine: &Engine,
    fetch: impl Fn(&File, &Path) -> Result<(), Error>,
) -> Result<(), Error> {
    // One install at a time: they share a staging directory, and a second caller for the same
    // engine should find the first one's work instead of repeating it.
    static INSTALLING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = INSTALLING
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if is_installed(root, engine) {
        return Ok(());
    }
    fs::create_dir_all(root)?;
    let staging = root.join(format!(".{}.partial", engine.id));
    let _ = fs::remove_dir_all(&staging);
    let result = stage(&staging, engine, fetch).and_then(|()| {
        let target = root.join(engine.id);
        let _ = fs::remove_dir_all(&target);
        Ok(fs::rename(&staging, &target)?)
    });
    if result.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    result
}

fn stage(
    staging: &Path,
    engine: &Engine,
    fetch: impl Fn(&File, &Path) -> Result<(), Error>,
) -> Result<(), Error> {
    fs::create_dir(staging)?;
    for file in engine.files {
        let download = staging.join(".download");
        fetch(file, &download)?;
        if sha256(&download)? != file.sha256 {
            return Err(Error::Checksum {
                name: file.name.into(),
            });
        }
        let dest = staging.join(file.name);
        match file.zip_member {
            None => fs::rename(&download, &dest)?,
            Some(member) => {
                let unpacked = staging.join(".unpacked");
                run(Command::new("/usr/bin/ditto")
                    .args(["-x", "-k"])
                    .arg(&download)
                    .arg(&unpacked))?;
                fs::rename(unpacked.join(member), &dest)?;
                fs::remove_dir_all(&unpacked)?;
                fs::remove_file(&download)?;
            }
        }
        if file.executable {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&dest, fs::Permissions::from_mode(0o755))?;
        }
    }
    Ok(())
}

fn curl_args() -> Vec<&'static str> {
    vec![
        "-fsSL",
        "--proto",
        "=https",
        "--connect-timeout",
        "20",
        "--speed-limit",
        "1",
        "--speed-time",
        "60",
        "-o",
    ]
}

pub fn curl(file: &File, to: &Path) -> Result<(), Error> {
    run(Command::new("/usr/bin/curl")
        .args(curl_args())
        .arg(to)
        .arg(file.url))
    .map_err(|error| Error::Download(error.to_string()))
}

fn run(command: &mut Command) -> Result<(), Error> {
    let output = command.output()?;
    if output.status.success() {
        return Ok(());
    }
    Err(Error::Failed(
        String::from_utf8_lossy(&output.stderr).trim().to_string(),
    ))
}

fn sha256(path: &Path) -> Result<String, Error> {
    let output = Command::new("/usr/bin/shasum")
        .args(["-a", "256"])
        .arg(path)
        .output()?;
    let text = String::from_utf8_lossy(&output.stdout);
    Ok(text
        .split_whitespace()
        .next()
        .unwrap_or_default()
        .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engines::catalog::{Engine, File};

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("devkit-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_fake(_file: &File, to: &Path) -> Result<(), Error> {
        fs::write(to, b"hello")?;
        Ok(())
    }

    const GOOD: Engine = Engine {
        id: "fake",
        files: &[File {
            url: "",
            sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
            zip_member: None,
            name: "tool",
            executable: true,
        }],
    };
    const BAD: Engine = Engine {
        id: "fake",
        files: &[File {
            url: "",
            sha256: "00",
            zip_member: None,
            name: "tool",
            executable: true,
        }],
    };

    #[test]
    fn rejects_checksum_mismatch() {
        let root = temp("mismatch");
        let result = install_with(&root, &BAD, write_fake);
        assert!(matches!(result, Err(Error::Checksum { .. })));
        assert_eq!(fs::read_dir(&root).unwrap().count(), 0);
    }

    #[test]
    fn leaves_nothing_behind_when_the_download_fails() {
        let root = temp("offline");
        let result = install_with(&root, &GOOD, |_, _| Err(Error::Download("offline".into())));
        assert!(matches!(result, Err(Error::Download(_))));
        assert_eq!(fs::read_dir(&root).unwrap().count(), 0);
    }

    #[test]
    fn a_second_install_waits_for_the_first_instead_of_sharing_its_staging() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let root = temp("race");
        let fetches = AtomicUsize::new(0);
        let slow = |file: &File, to: &Path| {
            fetches.fetch_add(1, Ordering::SeqCst);
            std::thread::sleep(std::time::Duration::from_millis(300));
            write_fake(file, to)
        };
        std::thread::scope(|scope| {
            let first = scope.spawn(|| install_with(&root, &GOOD, slow));
            std::thread::sleep(std::time::Duration::from_millis(100));
            let second = scope.spawn(|| install_with(&root, &GOOD, slow));
            first.join().unwrap().unwrap();
            second.join().unwrap().unwrap();
        });
        assert_eq!(fetches.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_stalled_download_gives_up() {
        let args = curl_args().join(" ");
        assert!(args.contains("--speed-limit 1 --speed-time 60"));
    }

    #[test]
    fn installs_a_verified_file() {
        let root = temp("good");
        install_with(&root, &GOOD, write_fake).unwrap();
        assert!(is_installed(&root, &GOOD));
        assert_eq!(fs::read(root.join("fake/tool")).unwrap(), b"hello");
    }
}
