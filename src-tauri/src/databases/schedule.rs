//! Daily jobs, run by a per-user launchd agent that starts devkit as `devkit run-job <id>`.
use super::Error;
use super::commands::{open_runner, run_and_record, summary};
use super::runner::{Events, Report};
use super::store::{Job, Schedule, valid_id};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

const PREFIX: &str = "com.devkit.job.";

/// The longest a scheduled run may take.
const LIMIT: std::time::Duration = std::time::Duration::from_secs(2 * 60 * 60);

fn xml(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn plist(id: &str, schedule: &Schedule, exe: &Path) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{PREFIX}{id}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{}</string>
    <string>run-job</string>
    <string>{id}</string>
  </array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>{}</integer><key>Minute</key><integer>{}</integer></dict>
</dict>
</plist>
"#,
        xml(&exe.display().to_string()),
        schedule.hour,
        schedule.minute
    )
}

/// Makes the agents in `dir` match the scheduled jobs. `launchctl` is called with
/// `bootout` or `bootstrap` and the plist that changed.
fn sync_agents(
    jobs: &[Job],
    dir: &Path,
    exe: &Path,
    launchctl: &dyn Fn(&str, &Path) -> bool,
) -> Result<(), Error> {
    std::fs::create_dir_all(dir)?;
    let mut wanted = Vec::new();
    let mut refused = Vec::new();
    for job in jobs {
        let Some(schedule) = &job.schedule else {
            continue;
        };
        if !valid_id(&job.id) {
            continue;
        }
        let path = dir.join(format!("{PREFIX}{}.plist", job.id));
        let content = plist(&job.id, schedule, exe);
        if std::fs::read_to_string(&path).ok().as_deref() != Some(content.as_str()) {
            launchctl("bootout", &path);
            std::fs::write(&path, content)?;
            if !launchctl("bootstrap", &path) {
                // Without the file, the next sync sees a difference and tries again.
                std::fs::remove_file(&path)?;
                refused.push(job.name.clone());
            }
        }
        wanted.push(path);
    }
    for entry in std::fs::read_dir(dir)? {
        let path = entry?.path();
        let ours = path
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.starts_with(PREFIX) && n.ends_with(".plist"));
        if ours && !wanted.contains(&path) {
            launchctl("bootout", &path);
            std::fs::remove_file(&path)?;
        }
    }
    if !refused.is_empty() {
        return Err(Error::Failed(format!(
            "macOS did not accept the schedule for {}. It will not run on its own.",
            refused.join(", ")
        )));
    }
    Ok(())
}

fn launchctl(verb: &str, plist: &Path) -> bool {
    let Ok(out) = Command::new("/usr/bin/id").arg("-u").output() else {
        return false;
    };
    let domain = format!("gui/{}", String::from_utf8_lossy(&out.stdout).trim());
    let mut command = Command::new("/bin/launchctl");
    match (verb, plist.file_stem().and_then(|s| s.to_str())) {
        ("bootout", Some(label)) => command.arg(verb).arg(format!("{domain}/{label}")),
        _ => command.arg(verb).arg(&domain).arg(plist),
    };
    command.output().is_ok_and(|out| out.status.success())
}

/// Called on app start and whenever a job is saved or deleted.
pub fn sync(jobs: &[Job]) -> Result<(), Error> {
    // A debug binary lives in target/ and must not become what launchd runs every night.
    if cfg!(debug_assertions) {
        return Ok(());
    }
    let home = PathBuf::from(std::env::var("HOME").unwrap_or_default());
    sync_agents(
        jobs,
        &home.join("Library/LaunchAgents"),
        &std::env::current_exe()?,
        &launchctl,
    )
}

/// The text goes in as arguments to the script, never into the script itself.
fn notification_args(title: &str, text: &str) -> Vec<String> {
    [
        "-e",
        "on run argv",
        "-e",
        "display notification (item 1 of argv) with title (item 2 of argv)",
        "-e",
        "end run",
        text,
        title,
    ]
    .map(String::from)
    .to_vec()
}

fn notice_for(name: &str, result: &Result<Report, Error>) -> Option<String> {
    match result {
        Ok(report) if report.new_units.is_empty() => None,
        Ok(report) => Some(format!("{name}: {}", summary(report))),
        Err(Error::Busy) => None,
        Err(error) => Some(format!("{name} failed: {error}")),
    }
}

/// Entry point for `devkit run-job <id>`.
pub fn run_headless(id: &str, identifier: &str) -> ExitCode {
    let dir = match std::env::var_os("DEVKIT_DATABASES_DIR") {
        Some(dir) => PathBuf::from(dir),
        None => PathBuf::from(std::env::var("HOME").unwrap_or_default())
            .join("Library/Application Support")
            .join(identifier)
            .join("databases"),
    };
    let mut name = id.to_string();
    let result = open_runner(&dir).and_then(|runner| {
        if !valid_id(id) {
            return Err(Error::Invalid("invalid job id".into()));
        }
        name = runner.store.job(id)?.name;
        let runs = runner.store.dir().join("runs");
        std::fs::create_dir_all(&runs)?;
        let path = runs.join(format!("{id}.log"));
        let log = std::sync::Mutex::new(
            std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(path)?,
        );
        let events = Events::new(move |line| {
            if let Ok(mut file) = log.lock() {
                let _ = std::io::Write::write_all(&mut *file, format!("{line}\n").as_bytes());
            }
        });
        // Nobody is watching to press Stop, so a tool that hangs is stopped for them.
        let cancel = events.cancel.clone();
        std::thread::spawn(move || {
            std::thread::sleep(LIMIT);
            cancel.store(true, std::sync::atomic::Ordering::Relaxed);
        });
        run_and_record(&runner, id, &events)
    });
    if let Some(text) = notice_for(&name, &result) {
        let _ = Command::new("/usr/bin/osascript")
            .args(notification_args("devkit", &text))
            .status();
    }
    match result {
        Ok(_) | Err(Error::Busy) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::databases::store::Selection;
    use std::cell::RefCell;

    fn job(id: &str, schedule: Option<Schedule>) -> Job {
        Job {
            id: id.into(),
            name: "sync".into(),
            source: "a".into(),
            selection: Selection::All,
            destination: None,
            drop: false,
            schedule,
            keep: 5,
            confirmation: None,
        }
    }

    const TEN_PM: Option<Schedule> = Some(Schedule {
        hour: 22,
        minute: 0,
    });

    struct Dir(PathBuf);
    impl Dir {
        fn new(name: &str) -> Self {
            let path =
                std::env::temp_dir().join(format!("devkit-agents-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&path);
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn sync(dir: &Dir, jobs: &[Job], exe: &str) -> Vec<String> {
        let calls = RefCell::new(Vec::new());
        sync_agents(jobs, &dir.0, Path::new(exe), &|verb, path| {
            calls.borrow_mut().push(format!(
                "{verb} {}",
                path.file_name().unwrap().to_string_lossy()
            ));
            true
        })
        .unwrap();
        calls.into_inner()
    }

    #[test]
    fn plist_escapes_xml_in_paths() {
        let xml = plist(
            "abc",
            &Schedule { hour: 7, minute: 5 },
            Path::new("/Apps/Dev & <kit>/devkit"),
        );
        assert!(xml.contains("<string>/Apps/Dev &amp; &lt;kit&gt;/devkit</string>"));
        assert!(xml.contains("<string>run-job</string>"));
        assert!(xml.contains("<key>Hour</key><integer>7</integer>"));
    }

    #[test]
    fn sync_adds_an_agent_once_and_then_leaves_it_alone() {
        let dir = Dir::new("add");
        let jobs = [job("abc", TEN_PM), job("manual", None)];
        assert_eq!(
            sync(&dir, &jobs, "/a/devkit"),
            [
                "bootout com.devkit.job.abc.plist",
                "bootstrap com.devkit.job.abc.plist"
            ]
        );
        assert!(sync(&dir, &jobs, "/a/devkit").is_empty());
    }

    #[test]
    fn sync_rewrites_agents_pointing_at_an_old_executable() {
        let dir = Dir::new("moved");
        let jobs = [job("abc", TEN_PM)];
        sync(&dir, &jobs, "/old/devkit");
        assert_eq!(sync(&dir, &jobs, "/new/devkit").len(), 2);
        assert!(
            std::fs::read_to_string(dir.0.join("com.devkit.job.abc.plist"))
                .unwrap()
                .contains("/new/devkit")
        );
    }

    #[test]
    fn sync_removes_agents_for_deleted_jobs() {
        let dir = Dir::new("deleted");
        std::fs::write(dir.0.join("com.other.app.plist"), "").unwrap();
        sync(&dir, &[job("abc", TEN_PM)], "/a/devkit");
        assert_eq!(
            sync(&dir, &[], "/a/devkit"),
            ["bootout com.devkit.job.abc.plist"]
        );
        assert!(!dir.0.join("com.devkit.job.abc.plist").exists());
        assert!(dir.0.join("com.other.app.plist").exists());
    }

    #[test]
    fn a_schedule_launchd_refused_is_reported_and_retried_next_time() {
        let dir = Dir::new("refused");
        let jobs = [job("abc", TEN_PM)];
        let result = sync_agents(&jobs, &dir.0, Path::new("/a/devkit"), &|verb, _| {
            verb != "bootstrap"
        });
        assert!(result.is_err());
        assert!(!dir.0.join("com.devkit.job.abc.plist").exists());
        assert_eq!(sync(&dir, &jobs, "/a/devkit").len(), 2);
    }

    #[test]
    fn notification_text_is_passed_as_data_not_script() {
        let evil = "\" & do shell script \"rm -rf ~";
        let args = notification_args("devkit", evil);
        assert_eq!(args.last().unwrap(), "devkit");
        assert_eq!(args[args.len() - 2], evil);
        assert!(args[..args.len() - 2].iter().all(|a| !a.contains("rm -rf")));
    }

    #[test]
    fn only_failures_and_new_databases_notify() {
        let quiet = Report {
            units: vec!["a".into()],
            new_units: vec![],
        };
        let fresh = Report {
            units: vec!["a".into(), "b".into()],
            new_units: vec!["b".into()],
        };
        assert_eq!(notice_for("sync", &Ok(quiet)), None);
        assert!(notice_for("sync", &Ok(fresh)).unwrap().contains("New: b"));
        assert!(
            notice_for("sync", &Err(Error::Failed("no route to host".into())))
                .unwrap()
                .contains("no route to host")
        );
        assert_eq!(notice_for("sync", &Err(Error::Busy)), None);
    }
}
