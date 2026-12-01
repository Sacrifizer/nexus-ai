use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

pub struct Database {
    pub conn: Mutex<Connection>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UsageEntry {
    pub ts: i64,
    pub provider: String,
    pub model: String,
    pub tokens_in: i64,
    pub tokens_out: i64,
    pub cost: f64,
    pub kind: String,
}

pub fn init(data_dir: &Path) -> Result<Connection, String> {
    std::fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let conn = Connection::open(data_dir.join("nexus.db")).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         CREATE TABLE IF NOT EXISTS kv (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS usage (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ts INTEGER NOT NULL,
            provider TEXT NOT NULL,
            model TEXT NOT NULL,
            tokens_in INTEGER NOT NULL,
            tokens_out INTEGER NOT NULL,
            cost REAL NOT NULL,
            kind TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS projects (
            path TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            opened_at INTEGER NOT NULL
         );",
    )
    .map_err(|e| e.to_string())?;

    // Migrate a JSON store from earlier versions, if present.
    let legacy = data_dir.join("nexus-store.json");
    if let Ok(raw) = std::fs::read_to_string(&legacy) {
        if let Ok(serde_json::Value::Object(map)) = serde_json::from_str::<serde_json::Value>(&raw) {
            for (key, value) in map {
                let _ = conn.execute(
                    "INSERT OR IGNORE INTO kv (key, value, updated_at) VALUES (?1, ?2, ?3)",
                    params![key, value.to_string(), crate::vault::now_ms()],
                );
            }
        }
    }
    Ok(conn)
}

pub fn kv_get(conn: &Connection, key: &str) -> Option<serde_json::Value> {
    let raw: Option<String> = conn
        .query_row("SELECT value FROM kv WHERE key = ?1", [key], |row| row.get(0))
        .ok();
    raw.and_then(|r| serde_json::from_str(&r).ok())
}

pub fn kv_set(conn: &Connection, key: &str, value: &serde_json::Value) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES (?1, ?2, ?3)",
        params![key, value.to_string(), crate::vault::now_ms()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn kv_delete(conn: &Connection, key: &str) {
    let _ = conn.execute("DELETE FROM kv WHERE key = ?1", [key]);
}

pub fn add_usage(conn: &Connection, entry: &UsageEntry) -> Result<(), String> {
    conn.execute(
        "INSERT INTO usage (ts, provider, model, tokens_in, tokens_out, cost, kind)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            entry.ts,
            entry.provider,
            entry.model,
            entry.tokens_in,
            entry.tokens_out,
            entry.cost,
            entry.kind
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_usage(conn: &Connection) -> Result<Vec<UsageEntry>, String> {
    let mut stmt = conn
        .prepare("SELECT ts, provider, model, tokens_in, tokens_out, cost, kind FROM usage ORDER BY ts ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(UsageEntry {
                ts: row.get(0)?,
                provider: row.get(1)?,
                model: row.get(2)?,
                tokens_in: row.get(3)?,
                tokens_out: row.get(4)?,
                cost: row.get(5)?,
                kind: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows.flatten() {
        out.push(row);
    }
    Ok(out)
}

pub fn remember_project(conn: &Connection, path: &str) -> Result<(), String> {
    let name = Path::new(path)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string());
    conn.execute(
        "INSERT OR REPLACE INTO projects (path, name, opened_at) VALUES (?1, ?2, ?3)",
        params![path, name, crate::vault::now_ms()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
