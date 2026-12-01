use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{Manager, State};

mod ai;
mod fsops;
mod gitops;
mod mcp;
mod pcuse;
mod state;
mod store;
mod sys;
mod terminal;
mod vault;

use state::AppState;

#[tauri::command]
fn store_get(state: State<'_, AppState>, key: String) -> Result<Option<Value>, String> {
    let db = state.db();
    Ok(store::kv_get(&db, &key))
}

#[tauri::command]
fn store_set(state: State<'_, AppState>, key: String, value: Value) -> Result<(), String> {
    let db = state.db();
    store::kv_set(&db, &key, &value)
}

#[tauri::command]
fn usage_add(state: State<'_, AppState>, entry: store::UsageEntry) -> Result<(), String> {
    let db = state.db();
    store::add_usage(&db, &entry)
}

#[tauri::command]
fn usage_list(state: State<'_, AppState>) -> Result<Vec<store::UsageEntry>, String> {
    let db = state.db();
    store::list_usage(&db)
}

#[tauri::command]
fn vault_set(state: State<'_, AppState>, provider: String, key: String) -> Result<(), String> {
    let db = state.db();
    vault::set_api_key(&db, &state.vault_key, &provider, &key)
}

#[tauri::command]
fn vault_remove(state: State<'_, AppState>, provider: String) -> Result<(), String> {
    let db = state.db();
    vault::delete_api_key(&db, &provider);
    Ok(())
}

#[tauri::command]
fn vault_status(state: State<'_, AppState>) -> Value {
    let db = state.db();
    vault::status(&db)
}

#[tauri::command]
async fn vault_test(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    provider: String,
) -> Result<Value, String> {
    ai::ai_test_provider(app, state, provider).await
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            sys::show_main(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        sys::toggle_main(app);
                        let _ = tauri::Emitter::emit(app, "shortcut://toggle", ());
                    }
                })
                .build(),
        )
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| -> Box<dyn std::error::Error> { e.to_string().into() })?;
            let conn = store::init(&data_dir).map_err(|e| -> Box<dyn std::error::Error> { e.into() })?;
            let (vault_key, vault_backend) = vault::master_key(&data_dir);
            app.manage(AppState {
                db: store::Database {
                    conn: Mutex::new(conn),
                },
                vault_key,
                vault_backend,
                terminals: Mutex::new(HashMap::new()),
                mcp: Mutex::new(HashMap::new()),
                streams: Mutex::new(HashMap::new()),
                watchers: Mutex::new(HashMap::new()),
            });

            if let Err(err) = sys::setup_tray(app.handle()) {
                eprintln!("[nexus] tray unavailable: {err}");
            }
            {
                use tauri_plugin_global_shortcut::GlobalShortcutExt;
                if let Err(err) = app.global_shortcut().register("CommandOrControl+Space") {
                    eprintln!("[nexus] global shortcut unavailable: {err}");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sys::app_info,
            store_get,
            store_set,
            usage_add,
            usage_list,
            vault_set,
            vault_remove,
            vault_status,
            vault_test,
            fsops::fs_read_tree,
            fsops::fs_read_file,
            fsops::fs_read_attachment,
            fsops::fs_write_file,
            fsops::fs_create_file,
            fsops::fs_create_dir,
            fsops::fs_rename,
            fsops::fs_remove,
            fsops::fs_search,
            fsops::fs_watch,
            fsops::fs_remember_project,
            fsops::fs_recent_projects,
            terminal::terminal_create,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_kill,
            ai::ai_stream,
            ai::ai_abort,
            ai::ai_complete,
            ai::ai_test_provider,
            mcp::mcp_connect,
            mcp::mcp_disconnect,
            mcp::mcp_states,
            mcp::mcp_call_tool,
            mcp::mcp_read_resource,
            mcp::mcp_get_prompt,
            pcuse::pc_screenshot,
            pcuse::pc_action,
            pcuse::pc_windows,
            pcuse::pc_capabilities,
            gitops::git_status,
            gitops::git_diff,
            gitops::git_log,
            gitops::git_commit,
            gitops::git_branches,
            gitops::git_checkout,
            gitops::exec_command,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Nexus AI");
}
