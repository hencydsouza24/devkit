use super::Error;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

#[derive(Default, Clone)]
pub struct Jobs(Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>);

impl Jobs {
    fn map(&self) -> MutexGuard<'_, HashMap<String, Arc<AtomicBool>>> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn cancel(&self, id: &str) {
        if let Some(flag) = self.map().get(id) {
            flag.store(true, Ordering::Relaxed);
        }
    }
}

/// Placeholders become whole argv items, so a path can never be split or read as a flag.
/// The leading flags keep the engines off the network.
pub fn build_argv(program: &str, args: &[String], input: &Path, output: &Path) -> Vec<String> {
    let lead: &[&str] = match program {
        "pandoc" => &["--sandbox"],
        _ => &["-protocol_whitelist", "file,pipe,crypto,data"],
    };
    lead.iter()
        .map(|flag| flag.to_string())
        .chain(args.iter().map(|arg| match arg.as_str() {
            "{input}" => input.to_string_lossy().into_owned(),
            "{output}" => output.to_string_lossy().into_owned(),
            _ => arg.clone(),
        }))
        .collect()
}

pub fn check_output_name(name: &str) -> Result<(), Error> {
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\0']) {
        return Err(Error::OutputName(name.into()));
    }
    Ok(())
}

/// Runs to completion or cancellation. Returns stdout; each stdout line is also passed to `on_line`.
pub fn execute(
    jobs: &Jobs,
    id: &str,
    program: &Path,
    argv: &[String],
    on_line: impl Fn(String) + Send + 'static,
) -> Result<String, Error> {
    let cancelled = Arc::new(AtomicBool::new(false));
    jobs.map().insert(id.to_string(), cancelled.clone());
    let result = supervise(&cancelled, program, argv, on_line);
    jobs.map().remove(id);
    result
}

fn supervise(
    cancelled: &AtomicBool,
    program: &Path,
    argv: &[String],
    on_line: impl Fn(String) + Send + 'static,
) -> Result<String, Error> {
    let mut child = Command::new(program)
        .args(argv)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let out = std::thread::spawn(move || {
        let mut all = String::new();
        if let Some(pipe) = stdout {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                all.push_str(&line);
                all.push('\n');
                on_line(line);
            }
        }
        all
    });
    let err = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(mut pipe) = stderr {
            let _ = pipe.read_to_end(&mut bytes);
        }
        String::from_utf8_lossy(&bytes).into_owned()
    });
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if cancelled.load(Ordering::Relaxed) {
            let _ = child.kill();
            child.wait()?;
            return Err(Error::Cancelled);
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let stdout = out.join().unwrap_or_default();
    let stderr = err.join().unwrap_or_default();
    if status.success() {
        return Ok(stdout);
    }
    let lines: Vec<&str> = stderr.lines().collect();
    let tail = lines[lines.len().saturating_sub(40)..].join("\n");
    Err(Error::Failed(if tail.is_empty() {
        status.to_string()
    } else {
        tail
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn substitutes_placeholders_as_single_args() {
        let argv = build_argv(
            "ffmpeg",
            &args(&["-i", "{input}", "{output}"]),
            Path::new("/tmp/-a b.mp4"),
            Path::new("/tmp/out/ü.mp3"),
        );
        assert_eq!(
            argv,
            args(&[
                "-protocol_whitelist",
                "file,pipe,crypto,data",
                "-i",
                "/tmp/-a b.mp4",
                "/tmp/out/ü.mp3"
            ])
        );
    }

    #[test]
    fn pandoc_is_always_sandboxed() {
        let argv = build_argv(
            "pandoc",
            &args(&["{input}"]),
            Path::new("/a.md"),
            Path::new("/b"),
        );
        assert_eq!(argv, args(&["--sandbox", "/a.md"]));
    }

    #[test]
    fn rejects_output_name_with_separator() {
        for bad in ["../x", "a/b", "", "..", "."] {
            assert!(check_output_name(bad).is_err(), "{bad}");
        }
        assert!(check_output_name("a b (1).mp3").is_ok());
    }

    #[test]
    fn cancel_kills_child() {
        let jobs = Jobs::default();
        let other = jobs.clone();
        let killer = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            other.cancel("t");
        });
        let started = std::time::Instant::now();
        let result = execute(&jobs, "t", Path::new("/bin/sleep"), &args(&["20"]), |_| {});
        killer.join().unwrap();
        assert!(matches!(result, Err(Error::Cancelled)));
        assert!(started.elapsed() < Duration::from_secs(5));
    }
}
