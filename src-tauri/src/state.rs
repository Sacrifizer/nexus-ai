use crate::mcp::McpConnection;
use crate::store::Database;
use portable_pty::{Child, MasterPty};
use std::collections::HashMap;
use std::io::Write;
use std::sync::{Arc, Mutex};

pub struct TerminalHandle {
    pub writer: Box<dyn Write + Send>,
    pub master: Box<dyn MasterPty + Send>,
    pub child: Box<dyn Child + Send + Sync>,
}

pub struct AppState {
    pub db: Database,
    pub vault_key: Vec<u8>,
    pub vault_backend: &'static str,
    pub terminals: Mutex<HashMap<String, TerminalHandle>>,
    pub mcp: Mutex<HashMap<String, Arc<McpConnection>>>,
    pub streams: Mutex<HashMap<String, tokio::sync::watch::Sender<bool>>>,
    pub watchers: Mutex<HashMap<String, notify::RecommendedWatcher>>,
}

impl AppState {
    pub fn db(&self) -> std::sync::MutexGuard<'_, rusqlite::Connection> {
        self.db.conn.lock().expect("db poisoned")
    }
}
