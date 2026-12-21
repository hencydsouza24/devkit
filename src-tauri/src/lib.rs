mod databases;
mod engines;

pub fn run_job(id: &str) -> std::process::ExitCode {
    databases::schedule::run_headless(id, "com.hencydsouza.devkit")
}

/// Menu item ids. Each one is also the event the frontend listens for.
#[cfg(target_os = "macos")]
const CHECK_FOR_UPDATES: &str = "check-for-updates";
#[cfg(target_os = "macos")]
const OPEN_SETTINGS: &str = "open-settings";
#[cfg(target_os = "macos")]
const TOGGLE_SIDEBAR: &str = "toggle-sidebar";
#[cfg(target_os = "macos")]
const FRONTEND_EVENTS: [&str; 3] = [CHECK_FOR_UPDATES, OPEN_SETTINGS, TOGGLE_SIDEBAR];

#[cfg(target_os = "macos")]
fn build_macos_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};

    let app_submenu = SubmenuBuilder::new(app, "devkit")
        .item(&PredefinedMenuItem::about(app, None, None)?)
        .item(&MenuItemBuilder::with_id(CHECK_FOR_UPDATES, "Check for Updates…").build(app)?)
        .item(&MenuItemBuilder::with_id(OPEN_SETTINGS, "Settings…").build(app)?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, None)?)
        .item(&PredefinedMenuItem::hide_others(app, None)?)
        .item(&PredefinedMenuItem::show_all(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, None)?)
        .build()?;

    let file_submenu = SubmenuBuilder::new(app, "File")
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    let edit_submenu = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;

    // No accelerators: the frontend already owns Cmd+B, and a second binding would fire twice.
    let view_submenu = SubmenuBuilder::new(app, "View")
        .item(&MenuItemBuilder::with_id(TOGGLE_SIDEBAR, "Toggle Sidebar").build(app)?)
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .build()?;

    let window_submenu = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, None)?)
        .build()?;

    MenuBuilder::new(app)
        .item(&app_submenu)
        .item(&file_submenu)
        .item(&edit_submenu)
        .item(&view_submenu)
        .item(&window_submenu)
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_process::init());

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        // persisted-scope must be registered after fs
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .manage(engines::Jobs::default())
        .manage(databases::commands::Running::default())
        .invoke_handler(tauri::generate_handler![
            engines::engine_status,
            engines::engine_install,
            engines::engine_remove,
            engines::engine_asset,
            engines::engine_run,
            engines::engine_cancel,
            engines::engine_save,
            engines::engine_read,
            engines::engine_vectorize,
            engines::engine_svg_to_pdf,
            engines::engine_unzip,
            engines::engine_sequence,
            databases::commands::db_recipes,
            databases::commands::db_save_recipe,
            databases::commands::db_delete_recipe,
            databases::commands::db_approve_recipe,
            databases::commands::db_import_recipe,
            databases::commands::db_export_recipe,
            databases::commands::db_connections,
            databases::commands::db_save_connection,
            databases::commands::db_delete_connection,
            databases::commands::db_test_connection,
            databases::commands::db_list_units,
            databases::commands::db_jobs,
            databases::commands::db_save_job,
            databases::commands::db_delete_job,
            databases::commands::db_confirm_job,
            databases::commands::db_run_job,
            databases::commands::db_backup,
            databases::commands::db_restore,
            databases::commands::db_cancel,
            databases::commands::db_snapshots,
            databases::commands::db_delete_snapshot,
            databases::commands::db_reveal,
            databases::commands::db_import_snapshot,
            databases::commands::db_root,
            databases::commands::db_pick_root,
        ]);

    #[cfg(target_os = "macos")]
    let builder = builder
        .setup(|app| {
            use tauri::Manager;
            engines::clear_cache(app.handle());
            databases::commands::sync_schedules(app.handle());
            let menu = build_macos_menu(app.handle())?;
            app.set_menu(menu)?;
            // The window starts hidden and the frontend shows it after its first render.
            // If the frontend never does, show it anyway so the app cannot stay invisible.
            if let Some(window) = app.get_webview_window("main") {
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    let _ = window.show();
                });
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            use tauri::Emitter;
            let id = event.id().as_ref();
            if FRONTEND_EVENTS.contains(&id)
                && let Err(error) = app.emit(id, ())
            {
                eprintln!("could not send menu event {id}: {error}");
            }
        });

    builder
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|_app, _event| {
            #[cfg(desktop)]
            if let tauri::RunEvent::Exit = _event {
                use tauri::Manager;
                _app.state::<engines::Jobs>().shutdown();
                _app.state::<databases::commands::Running>().shutdown();
            }
        });
}
