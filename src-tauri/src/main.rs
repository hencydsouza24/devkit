// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() -> std::process::ExitCode {
    let mut args = std::env::args().skip(1);
    // Scheduled database jobs run headless: no window, no webview.
    if let (Some(command), Some(id)) = (args.next(), args.next())
        && command == "run-job"
    {
        return devkit_lib::run_job(&id);
    }
    devkit_lib::run();
    std::process::ExitCode::SUCCESS
}
