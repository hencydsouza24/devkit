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
    /// Kills every running engine and waits briefly for them to go, so none outlives the app.
    pub fn shutdown(&self) {
        self.map()
            .values()
            .for_each(|flag| flag.store(true, Ordering::Relaxed));
        let deadline = std::time::Instant::now() + Duration::from_secs(1);
        while !self.map().is_empty() && std::time::Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    fn map(&self) -> MutexGuard<'_, HashMap<String, Arc<AtomicBool>>> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn cancel(&self, id: &str) {
        // Created if missing: a cancel can reach us before the job it is for has registered.
        self.map()
            .entry(id.to_string())
            .or_default()
            .store(true, Ordering::Relaxed);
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

/// The webview supplies the arguments, so only the shapes devkit builds are let through:
/// known flags, the two placeholders, and values that cannot name a file or load code.
pub fn check_args(program: &str, args: &[String]) -> Result<(), Error> {
    let refuse = |arg: &str| Err(Error::Failed(format!("argument not allowed: {arg}")));
    let plain = |value: &str| {
        value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "_+-.:".contains(c))
    };
    if program == "pandoc" {
        for arg in args {
            let format = arg
                .strip_prefix("--from=")
                .or_else(|| arg.strip_prefix("--to="))
                .is_some_and(|name| {
                    !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric())
                });
            if !format && !["--standalone", "-o", "{input}", "{output}"].contains(&arg.as_str()) {
                return refuse(arg);
            }
        }
        return Ok(());
    }
    let probe = program == "ffprobe";
    let mut rest = args.iter().map(String::as_str);
    while let Some(arg) = rest.next() {
        let ok = match arg {
            "{input}" => probe,
            "{output}" => !probe && rest.clone().next().is_none(),
            "-hide_banner" | "-nostdin" | "-y" | "-nostats" | "-vn" | "-an" | "-shortest" => !probe,
            "-v" | "-show_entries" | "-of" if probe => {
                matches!(rest.next(), Some("error" | "format=duration" | "csv=p=0"))
            }
            "-progress" if !probe => rest.next() == Some("pipe:1"),
            "-i" if !probe => matches!(
                rest.next(),
                Some("{input}" | "color=c=black:s=1280x720:r=25")
            ),
            "-f" if !probe => matches!(
                rest.next(),
                Some(
                    "lavfi" | "image2" | "mp4" | "apng" | "h264" | "ogg" | "avi" | "ipod" | "aiff"
                )
            ),
            "-vf" if !probe => rest.next().is_some_and(|filters| {
                !filters.contains("movie")
                    && filters
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || "_=:,;[]()*/.".contains(c))
            }),
            "-fflags" | "-map_metadata" | "-map" | "-c:v" | "-c:a" | "-preset" | "-pix_fmt"
            | "-b:v" | "-b:a" | "-r" | "-s" | "-ar" | "-ac" | "-loop" | "-plays"
            | "-block_size" | "-strict" | "-framerate"
                if !probe =>
            {
                rest.next().is_some_and(plain)
            }
            _ => false,
        };
        if !ok {
            return refuse(arg);
        }
    }
    Ok(())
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
    let cancelled = jobs.map().entry(id.to_string()).or_default().clone();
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
    if cancelled.load(Ordering::Relaxed) {
        return Err(Error::Cancelled);
    }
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
    fn accepts_the_arguments_devkit_itself_builds() {
        for ok in [
            "-hide_banner -nostdin -y -nostats -progress pipe:1 -i {input} -vn -c:a libmp3lame -b:a 192k -ar 48000 -ac 1 {output}",
            "-hide_banner -nostdin -y -nostats -progress pipe:1 -i {input} -f lavfi -i color=c=black:s=1280x720:r=25 -map 1:v -map 0:a -shortest -c:v libx264 -preset medium -pix_fmt yuv420p -c:a aac {output}",
            "-hide_banner -nostdin -y -nostats -progress pipe:1 -i {input} -loop 0 -vf fps=10,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse -an {output}",
            "-hide_banner -nostdin -y -nostats -progress pipe:1 -f image2 -framerate 5 -i {input} -c:v libx264 -r 5 -b:v 900k -vf scale=trunc(iw/2)*2:trunc(ih/2)*2 {output}",
            "-hide_banner -nostdin -y -nostats -progress pipe:1 -fflags +genpts -i {input} -map_metadata -1 -c:v amv -c:a adpcm_ima_amv -ar 22050 -ac 1 -r 25 -block_size 882 -strict -1 {output}",
        ] {
            let list: Vec<String> = ok.split(' ').map(String::from).collect();
            check_args("ffmpeg", &list).unwrap_or_else(|e| panic!("{ok}: {e}"));
        }
        check_args(
            "ffprobe",
            &args(&[
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "csv=p=0",
                "{input}",
            ]),
        )
        .unwrap();
        check_args(
            "pandoc",
            &args(&[
                "--from=markdown",
                "--to=docx",
                "--standalone",
                "{input}",
                "-o",
                "{output}",
            ]),
        )
        .unwrap();
    }

    #[test]
    fn refuses_arguments_that_reach_other_files_or_run_code() {
        let bad: &[(&str, &[&str])] = &[
            ("ffmpeg", &["-i", "{input}", "/Users/me/.zshrc"]),
            ("ffmpeg", &["-i", "{input}", "stolen.txt", "{output}"]),
            ("ffmpeg", &["-i", "/etc/passwd", "{output}"]),
            (
                "ffmpeg",
                &["-i", "{input}", "-vf", "movie=/etc/passwd", "{output}"],
            ),
            ("ffmpeg", &["-i", "{input}", "-f", "tee", "{output}"]),
            (
                "ffmpeg",
                &["-i", "{input}", "-filter_script", "x", "{output}"],
            ),
            (
                "ffmpeg",
                &["-i", "{input}", "-progress", "/tmp/x", "{output}"],
            ),
            ("ffprobe", &["-o", "/tmp/x", "{input}"]),
            (
                "pandoc",
                &["--lua-filter=evil.lua", "{input}", "-o", "{output}"],
            ),
            (
                "pandoc",
                &["--filter", "/bin/sh", "{input}", "-o", "{output}"],
            ),
            ("pandoc", &["{input}", "-o", "/tmp/elsewhere"]),
        ];
        for (program, list) in bad {
            assert!(
                check_args(program, &args(list)).is_err(),
                "{program} {list:?}"
            );
        }
    }

    #[test]
    fn rejects_output_name_with_separator() {
        for bad in ["../x", "a/b", "", "..", "."] {
            assert!(check_output_name(bad).is_err(), "{bad}");
        }
        assert!(check_output_name("a b (1).mp3").is_ok());
    }

    #[test]
    fn a_cancel_that_arrives_before_the_job_starts_still_stops_it() {
        let jobs = Jobs::default();
        jobs.cancel("early");
        let result = execute(
            &jobs,
            "early",
            Path::new("/bin/sleep"),
            &args(&["3"]),
            |_| {},
        );
        assert!(matches!(result, Err(Error::Cancelled)));
    }

    #[test]
    fn shutdown_waits_for_running_children_to_die() {
        let jobs = Jobs::default();
        let other = jobs.clone();
        let job = std::thread::spawn(move || {
            execute(&other, "q", Path::new("/bin/sleep"), &args(&["5"]), |_| {})
        });
        std::thread::sleep(Duration::from_millis(400));
        let started = std::time::Instant::now();
        jobs.shutdown();
        assert!(jobs.map().is_empty());
        assert!(started.elapsed() < Duration::from_secs(2));
        assert!(matches!(job.join().unwrap(), Err(Error::Cancelled)));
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
