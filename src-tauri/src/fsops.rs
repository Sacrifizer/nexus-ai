use notify::{RecursiveMode, Watcher};
use serde::Deserialize;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};

use crate::state::AppState;

const IGNORED: [&str; 10] = [
    "node_modules", ".git", "dist", "build", "release", ".next", ".cache", "out", "target",
    "__pycache__",
];
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;

fn ignored_name(name: &str) -> bool {
    IGNORED.contains(&name)
}

fn is_binary(path: &Path) -> bool {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    matches!(
        ext.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "ico" | "bmp" | "mp4" | "mov" | "mp3"
            | "wav" | "zip" | "gz" | "pdf" | "exe" | "dll" | "so" | "dylib" | "woff"
            | "woff2" | "ttf" | "otf" | "rbxl" | "rbxm" | "db" | "sqlite"
    )
}

fn language_for(path: &Path) -> &'static str {
    match path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
        .as_str()
    {
        "ts" | "tsx" | "mts" | "cts" => "typescript",
        "js" | "jsx" | "mjs" | "cjs" => "javascript",
        "json" => "json",
        "md" | "mdx" => "markdown",
        "css" => "css",
        "scss" => "scss",
        "html" | "htm" => "html",
        "py" => "python",
        "rs" => "rust",
        "go" => "go",
        "rb" => "ruby",
        "java" => "java",
        "c" | "h" => "c",
        "cpp" | "hpp" | "cc" => "cpp",
        "cs" => "csharp",
        "php" => "php",
        "sh" | "bash" | "zsh" => "shell",
        "yml" | "yaml" => "yaml",
        "toml" | "ini" | "cfg" => "ini",
        "sql" => "sql",
        "lua" => "lua",
        "xml" | "svg" | "rbxlx" => "xml",
        "vue" | "svelte" => "html",
        _ => "plaintext",
    }
}

fn walk(dir: &Path, depth: usize, max_depth: usize, budget: &mut usize) -> Vec<Value> {
    if depth > max_depth || *budget == 0 {
        return vec![];
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return vec![];
    };
    let mut dirs: Vec<(PathBuf, bool)> = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if ignored_name(&name) {
            continue;
        }
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        dirs.push((entry.path(), is_dir));
    }
    dirs.sort_by(|a, b| match (a.1, b.1) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.0.file_name().cmp(&b.0.file_name()),
    });

    let mut out = Vec::new();
    for (path, is_dir) in dirs {
        if *budget == 0 {
            break;
        }
        *budget -= 1;
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        if is_dir {
            out.push(json!({
                "name": name,
                "path": path.to_string_lossy(),
                "type": "dir",
                "children": walk(&path, depth + 1, max_depth, budget),
            }));
        } else {
            let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            out.push(json!({
                "name": name,
                "path": path.to_string_lossy(),
                "type": "file",
                "size": size,
            }));
        }
    }
    out
}

#[tauri::command]
pub async fn fs_read_tree(root: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut budget = 4000usize;
        Ok(Value::Array(walk(Path::new(&root), 0, 7, &mut budget)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn fs_read_file(path: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
        if meta.len() > MAX_FILE_BYTES {
            return Err(format!(
                "File is too large to open ({:.1} MB)",
                meta.len() as f64 / 1_048_576.0
            ));
        }
        if is_binary(&p) {
            return Err("Binary files cannot be opened in the text editor".into());
        }
        let content = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        Ok(json!({ "content": content, "language": language_for(&p) }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn fs_read_attachment(path: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
        let name = p
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let ext = p
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let image = matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp");
        if image {
            use base64::engine::general_purpose::STANDARD as B64;
            use base64::Engine;
            if meta.len() > 8 * 1024 * 1024 {
                return Err("Image is larger than 8 MB".into());
            }
            let bytes = fs::read(&p).map_err(|e| e.to_string())?;
            let mime = match ext.as_str() {
                "jpg" | "jpeg" => "image/jpeg",
                "gif" => "image/gif",
                "webp" => "image/webp",
                _ => "image/png",
            };
            return Ok(json!({
                "path": p.to_string_lossy(),
                "name": name,
                "size": meta.len(),
                "kind": "image",
                "mime": mime,
                "data": format!("data:{};base64,{}", mime, B64.encode(bytes)),
            }));
        }
        if meta.len() > 512 * 1024 {
            return Err("Text attachment is larger than 512 KB".into());
        }
        let content = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        Ok(json!({
            "path": p.to_string_lossy(),
            "name": name,
            "size": meta.len(),
            "kind": "file",
            "data": content,
            "mime": "text/plain",
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn fs_write_file(path: String, content: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&p, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn fs_create_file(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&p)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn fs_create_dir(path: String) -> Result<(), String> {
    fs::create_dir_all(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn fs_rename(from: String, to: String) -> Result<(), String> {
    fs::rename(&from, &to).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn fs_remove(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if p.is_dir() {
        fs::remove_dir_all(&p).map_err(|e| e.to_string())
    } else {
        fs::remove_file(&p).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub async fn fs_search(root: String, query: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let needle = query.to_lowercase();
        let mut results: Vec<Value> = Vec::new();
        if needle.trim().is_empty() {
            return Ok(Value::Array(results));
        }
        fn scan(dir: &Path, needle: &str, results: &mut Vec<Value>) {
            if results.len() > 200 {
                return;
            }
            let Ok(entries) = fs::read_dir(dir) else {
                return;
            };
            for entry in entries.flatten() {
                if results.len() > 200 {
                    return;
                }
                let name = entry.file_name().to_string_lossy().to_string();
                if ignored_name(&name) {
                    continue;
                }
                let path = entry.path();
                if path.is_dir() {
                    scan(&path, needle, results);
                    continue;
                }
                if is_binary(&path) {
                    continue;
                }
                let meta = match fs::metadata(&path) {
                    Ok(m) => m,
                    Err(_) => continue,
                };
                if meta.len() > 1_000_000 {
                    continue;
                }
                let Ok(text) = fs::read_to_string(&path) else {
                    continue;
                };
                for (index, line) in text.lines().enumerate() {
                    if line.to_lowercase().contains(needle) {
                        results.push(json!({
                            "path": path.to_string_lossy(),
                            "line": index + 1,
                            "text": line.chars().take(300).collect::<String>(),
                        }));
                        if results.len() > 200 {
                            return;
                        }
                    }
                }
            }
        }
        scan(Path::new(&root), &needle, &mut results);
        Ok(Value::Array(results))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn fs_watch(app: AppHandle, state: State<'_, AppState>, root: String) -> Result<(), String> {
    let mut watchers = state.watchers.lock().map_err(|e| e.to_string())?;
    if watchers.contains_key(&root) {
        return Ok(());
    }
    let emit_root = root.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if res.is_ok() {
            let _ = app.emit("fs://tree-changed", json!({ "root": emit_root }));
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(Path::new(&root), RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    watchers.insert(root, watcher);
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectArg {
    pub path: String,
}

#[tauri::command]
pub fn fs_remember_project(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let db = state.db();
    crate::store::remember_project(&db, &path)
}

#[tauri::command]
pub fn fs_recent_projects(state: State<'_, AppState>) -> Result<Value, String> {
    let db = state.db();
    let mut stmt = db
        .prepare("SELECT path, name, opened_at FROM projects ORDER BY opened_at DESC LIMIT 24")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(json!({
                "path": row.get::<_, String>(0)?,
                "name": row.get::<_, String>(1)?,
                "openedAt": row.get::<_, i64>(2)?,
            }))
        })
        .map_err(|e| e.to_string())?;
    Ok(Value::Array(rows.flatten().collect()))
}
