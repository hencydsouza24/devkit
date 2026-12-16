use super::Error;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Extracts `zip` into `dest` and returns the regular files in it, relative and sorted.
/// Symlinks are left out: they could point anywhere on the disk.
pub fn unpack(zip: &Path, dest: &Path) -> Result<Vec<String>, Error> {
    let output = Command::new("/usr/bin/ditto")
        .args(["-x", "-k"])
        .arg(zip)
        .arg(dest)
        .output()?;
    if !output.status.success() {
        return Err(Error::Failed(
            String::from_utf8_lossy(&output.stderr).trim().to_string(),
        ));
    }
    let mut entries = Vec::new();
    let mut pending = vec![dest.to_path_buf()];
    while let Some(dir) = pending.pop() {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            if kind.is_dir() {
                pending.push(entry.path());
            } else if kind.is_file()
                && let Ok(relative) = entry.path().strip_prefix(dest)
            {
                entries.push(relative.to_string_lossy().into_owned());
            }
        }
    }
    entries.sort();
    Ok(entries)
}

pub fn number(files: &[PathBuf], dest: &Path) -> Result<PathBuf, Error> {
    let ext = files
        .first()
        .and_then(|f| f.extension())
        .ok_or_else(|| Error::Failed("no frames to read".into()))?
        .to_string_lossy()
        .to_lowercase();
    for (index, file) in files.iter().enumerate() {
        fs::copy(file, dest.join(format!("{index:06}.{ext}")))?;
    }
    Ok(dest.join(format!("%06d.{ext}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("devkit-unzip-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("out")).unwrap();
        dir
    }

    fn zip_with(zip: &Path, python: &str) {
        let script =
            format!("import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1],'w')\n{python}\nz.close()");
        let status = Command::new("/usr/bin/python3")
            .args(["-I", "-c", &script])
            .arg(zip)
            .status()
            .unwrap();
        assert!(status.success());
    }

    #[test]
    fn lists_extracted_files_relative_and_sorted() {
        let dir = temp("plain");
        zip_with(
            &dir.join("a.zip"),
            "z.writestr('b.png','b')\nz.writestr('d/a.png','a')",
        );
        let entries = unpack(&dir.join("a.zip"), &dir.join("out")).unwrap();
        assert_eq!(entries, ["b.png", "d/a.png"]);
    }

    #[test]
    fn writes_nothing_outside_the_destination() {
        let dir = temp("slip");
        zip_with(
            &dir.join("a.zip"),
            "z.writestr('../escaped.txt','x')\nz.writestr('ok.txt','y')",
        );
        let _ = unpack(&dir.join("a.zip"), &dir.join("out"));
        assert!(!dir.join("escaped.txt").exists());
    }

    #[test]
    fn does_not_list_symlinks() {
        let dir = temp("link");
        zip_with(
            &dir.join("a.zip"),
            "i=zipfile.ZipInfo('evil.png')\ni.create_system=3\ni.external_attr=(0o120777)<<16\nz.writestr(i,'/etc/hosts')\nz.writestr('ok.png','y')",
        );
        let entries = unpack(&dir.join("a.zip"), &dir.join("out")).unwrap();
        assert_eq!(entries, ["ok.png"]);
    }

    #[test]
    fn numbers_frames_in_the_given_order() {
        let dir = temp("frames");
        fs::write(dir.join("z.png"), b"first").unwrap();
        fs::write(dir.join("a.png"), b"second").unwrap();
        let pattern = number(&[dir.join("z.png"), dir.join("a.png")], &dir.join("out")).unwrap();
        assert_eq!(pattern, dir.join("out/%06d.png"));
        assert_eq!(fs::read(dir.join("out/000000.png")).unwrap(), b"first");
        assert_eq!(fs::read(dir.join("out/000001.png")).unwrap(), b"second");
    }
}
