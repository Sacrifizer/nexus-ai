use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin};
use tokio::sync::{oneshot, Mutex as AsyncMutex};

use crate::state::AppState;

#[derive(Deserialize, Clone)]
pub struct McpConfig {
    pub id: String,
    pub name: String,
    pub transport: String,
    #[serde(default)]
    pub command: Option<String>,
    #[serde(default)]
    pub args: Option<Vec<String>>,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub env: Option<HashMap<String, String>>,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct McpState {
    pub id: String,
    pub status: String,
    pub error: Option<String>,
    pub tools: Vec<Value>,
    pub resources: Vec<Value>,
    pub prompts: Vec<Value>,
    pub server_info: Option<Value>,
    pub last_connected_at: Option<i64>,
    pub logs: Vec<Value>,
}

pub struct McpConnection {
    pub id: String,
    name: String,
    transport: String,
    command: Option<String>,
    args: Vec<String>,
    cwd: Option<String>,
    url: Option<String>,
    env: HashMap<String, String>,
    stdin: AsyncMutex<Option<ChildStdin>>,
    child: AsyncMutex<Option<Child>>,
    post_url: AsyncMutex<Option<String>>,
    pending: Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>,
    next_id: AtomicU64,
    state: AsyncMutex<McpState>,
    app: AppHandle,
    reader: Mutex<Option<tokio::task::JoinHandle<()>>>,
}

impl McpConnection {
    pub fn new(config: McpConfig, app: AppHandle) -> Self {
        Self {
            id: config.id.clone(),
            name: config.name.clone(),
            transport: config.transport.clone(),
            command: config.command,
            args: config.args.unwrap_or_default(),
            cwd: config.cwd,
            url: config.url,
            env: config.env.unwrap_or_default(),
            stdin: AsyncMutex::new(None),
            child: AsyncMutex::new(None),
            post_url: AsyncMutex::new(None),
            pending: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
            state: AsyncMutex::new(McpState {
                id: config.id,
                status: "disconnected".to_string(),
                logs: Vec::new(),
                ..Default::default()
            }),
            app,
            reader: Mutex::new(None),
        }
    }

    async fn snapshot(&self) -> Value {
        let state = self.state.lock().await.clone();
        serde_json::to_value(state).unwrap_or(Value::Null)
    }

    async fn emit_state(&self) {
        let snapshot = self.snapshot().await;
        let _ = self
            .app
            .emit("mcp://event", json!({ "type": "state", "state": snapshot }));
    }

    async fn set_status(&self, status: &str, error: Option<String>) {
        {
            let mut state = self.state.lock().await;
            state.status = status.to_string();
            state.error = error;
            if status == "connected" {
                state.last_connected_at = Some(crate::vault::now_ms());
            }
        }
        self.emit_state().await;
    }

    async fn log(&self, level: &str, message: String) {
        {
            let mut state = self.state.lock().await;
            state.logs.push(json!({
                "ts": crate::vault::now_ms(),
                "level": level,
                "message": message.chars().take(1200).collect::<String>(),
            }));
            if state.logs.len() > 400 {
                state.logs.remove(0);
            }
        }
        self.emit_state().await;
    }

    pub async fn connect(self: &Arc<Self>) -> Result<(), String> {
        self.set_status("connecting", None).await;
        let attempt = async {
            if self.transport == "sse" {
                self.connect_sse().await?;
            } else {
                self.connect_stdio().await?;
            }
            let init = self
                .request(
                    "initialize",
                    json!({
                        "protocolVersion": "2024-11-05",
                        "capabilities": { "roots": { "listChanged": true } },
                        "clientInfo": { "name": "nexus-ai", "version": "1.0.0" }
                    }),
                )
                .await?;
            if let Some(info) = init.get("serverInfo") {
                let label = info["name"].as_str().unwrap_or(&self.name).to_string();
                self.state.lock().await.server_info = Some(info.clone());
                self.log("info", format!("Server: {label}")).await;
            }
            self.notify("notifications/initialized", json!({})).await?;
            self.refresh().await;
            Ok::<(), String>(())
        }
        .await;

        match attempt {
            Ok(()) => {
                self.set_status("connected", None).await;
                Ok(())
            }
            Err(err) => {
                self.set_status("error", Some(err.clone())).await;
                self.log("error", format!("Connection failed: {err}")).await;
                self.cleanup().await;
                Err(err)
            }
        }
    }

    async fn connect_stdio(self: &Arc<Self>) -> Result<(), String> {
        let command = self
            .command
            .clone()
            .filter(|c| !c.trim().is_empty())
            .ok_or_else(|| "No command configured".to_string())?;

        let mut cmd = if cfg!(windows) {
            let mut c = tokio::process::Command::new("cmd");
            c.arg("/C").arg(&command);
            c
        } else {
            tokio::process::Command::new(&command)
        };
        cmd.args(&self.args)
            .envs(self.env.clone())
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true);
        if let Some(cwd) = &self.cwd {
            cmd.current_dir(cwd);
        }
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);

        let mut child = cmd.spawn().map_err(|e| format!("Failed to start {command}: {e}"))?;
        let stdin = child.stdin.take();
        *self.stdin.lock().await = stdin;

        if let Some(stdout) = child.stdout.take() {
            let connection = Arc::clone(self);
            let handle = tokio::spawn(async move {
                let mut lines = BufReader::new(stdout).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    match serde_json::from_str::<Value>(trimmed) {
                        Ok(message) => connection.handle_message(message).await,
                        Err(_) => {
                            connection
                                .log("warn", format!("Non-JSON stdout: {}", trimmed.chars().take(180).collect::<String>()))
                                .await
                        }
                    }
                }
            });
            if let Ok(mut reader) = self.reader.lock() {
                *reader = Some(handle);
            }
        }

        if let Some(stderr) = child.stderr.take() {
            let connection = Arc::clone(self);
            tokio::spawn(async move {
                let mut lines = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() {
                        connection.log("info", trimmed.chars().take(400).collect::<String>()).await;
                    }
                }
            });
        }

        *self.child.lock().await = Some(child);
        tokio::time::sleep(Duration::from_millis(250)).await;
        Ok(())
    }

    async fn connect_sse(self: &Arc<Self>) -> Result<(), String> {
        let base = self
            .url
            .clone()
            .filter(|u| !u.trim().is_empty())
            .ok_or_else(|| "No SSE URL configured".to_string())?;
        let response = reqwest::Client::new()
            .get(&base)
            .header("accept", "text/event-stream")
            .send()
            .await
            .map_err(|e| format!("SSE connect failed: {e}"))?;
        if !response.status().is_success() {
            return Err(format!("SSE endpoint responded {}", response.status()));
        }

        let connection = Arc::clone(self);
        tokio::spawn(async move {
            let mut stream = response.bytes_stream();
            let mut buffer = String::new();
            while let Some(Ok(chunk)) = stream.next().await {
                buffer.push_str(&String::from_utf8_lossy(&chunk));
                while let Some(index) = buffer.find("\n\n") {
                    let frame: String = buffer[..index].to_string();
                    buffer.drain(..index + 2);
                    let mut event = String::new();
                    let mut data: Vec<String> = Vec::new();
                    for line in frame.lines() {
                        if let Some(rest) = line.strip_prefix("event:") {
                            event = rest.trim().to_string();
                        } else if let Some(rest) = line.strip_prefix("data:") {
                            data.push(rest.trim().to_string());
                        }
                    }
                    if data.is_empty() {
                        continue;
                    }
                    let payload = data.join("\n");
                    if event == "endpoint" {
                        let resolved = if payload.starts_with("http") {
                            payload.clone()
                        } else {
                            format!(
                                "{}/{}",
                                connection.url.clone().unwrap_or_default().trim_end_matches('/'),
                                payload.trim_start_matches('/')
                            )
                        };
                        *connection.post_url.lock().await = Some(resolved);
                    } else if let Ok(message) = serde_json::from_str::<Value>(&payload) {
                        connection.handle_message(message).await;
                    }
                }
            }
        });

        for _ in 0..150 {
            if self.post_url.lock().await.is_some() {
                return Ok(());
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        Err("Timed out waiting for the SSE endpoint event".to_string())
    }

    async fn send(&self, payload: &Value) -> Result<(), String> {
        if self.transport == "sse" {
            let url = self
                .post_url
                .lock()
                .await
                .clone()
                .ok_or_else(|| "No SSE message endpoint".to_string())?;
            let res = reqwest::Client::new()
                .post(url)
                .json(payload)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !res.status().is_success() {
                return Err(format!("SSE POST failed: {}", res.status()));
            }
            return Ok(());
        }
        let mut guard = self.stdin.lock().await;
        let stdin = guard.as_mut().ok_or_else(|| "Server stdin is closed".to_string())?;
        stdin
            .write_all(payload.to_string().as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        stdin.write_all(b"\n").await.map_err(|e| e.to_string())?;
        stdin.flush().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn request(&self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = oneshot::channel();
        if let Ok(mut pending) = self.pending.lock() {
            pending.insert(id, tx);
        }
        self.send(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))
            .await?;
        match tokio::time::timeout(Duration::from_secs(45), rx).await {
            Err(_) => {
                if let Ok(mut pending) = self.pending.lock() {
                    pending.remove(&id);
                }
                Err(format!("Timed out waiting for {method}"))
            }
            Ok(Err(_)) => Err("Connection closed".to_string()),
            Ok(Ok(Ok(value))) => Ok(value),
            Ok(Ok(Err(err))) => Err(err),
        }
    }

    async fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        self.send(&json!({ "jsonrpc": "2.0", "method": method, "params": params }))
            .await
    }

    async fn handle_message(self: &Arc<Self>, message: Value) {
        if let Some(id_value) = message.get("id") {
            if message.get("method").is_some() {
                let method = message["method"].as_str().unwrap_or_default();
                let response = if method == "ping" {
                    json!({ "jsonrpc": "2.0", "id": id_value, "result": {} })
                } else {
                    json!({
                        "jsonrpc": "2.0",
                        "id": id_value,
                        "error": { "code": -32601, "message": "Method not supported by Nexus AI" }
                    })
                };
                let _ = self.send(&response).await;
                return;
            }
            if let Some(id) = id_value.as_u64() {
                let sender = self.pending.lock().ok().and_then(|mut pending| pending.remove(&id));
                if let Some(tx) = sender {
                    if let Some(error) = message.get("error") {
                        let text = error["message"].as_str().unwrap_or("RPC error").to_string();
                        let _ = tx.send(Err(text));
                    } else {
                        let _ = tx.send(Ok(message.get("result").cloned().unwrap_or(Value::Null)));
                    }
                }
            }
            return;
        }
        if message
            .get("method")
            .and_then(|m| m.as_str())
            .map(|m| m.starts_with("notifications/"))
            .unwrap_or(false)
        {
            self.refresh().await;
        }
    }

    async fn refresh(&self) {
        if let Ok(result) = self.request("tools/list", json!({})).await {
            if let Some(items) = result.get("tools").and_then(|t| t.as_array()) {
                let tools: Vec<Value> = items
                    .iter()
                    .map(|tool| {
                        let mut value = tool.clone();
                        if let Some(object) = value.as_object_mut() {
                            object.insert("serverId".into(), json!(self.id));
                            object.insert("serverName".into(), json!(self.name));
                        }
                        value
                    })
                    .collect();
                self.state.lock().await.tools = tools;
            }
        } else {
            self.log("warn", "tools/list unavailable".to_string()).await;
        }
        if let Ok(result) = self.request("resources/list", json!({})).await {
            if let Some(items) = result.get("resources").and_then(|r| r.as_array()) {
                let resources: Vec<Value> = items
                    .iter()
                    .map(|resource| {
                        let mut value = resource.clone();
                        if let Some(object) = value.as_object_mut() {
                            object.insert("serverId".into(), json!(self.id));
                        }
                        value
                    })
                    .collect();
                self.state.lock().await.resources = resources;
            }
        }
        if let Ok(result) = self.request("prompts/list", json!({})).await {
            if let Some(items) = result.get("prompts").and_then(|p| p.as_array()) {
                let prompts: Vec<Value> = items
                    .iter()
                    .map(|prompt| {
                        let mut value = prompt.clone();
                        if let Some(object) = value.as_object_mut() {
                            object.insert("serverId".into(), json!(self.id));
                        }
                        value
                    })
                    .collect();
                self.state.lock().await.prompts = prompts;
            }
        }
        self.emit_state().await;
    }

    pub async fn call_tool(&self, tool: &str, args: Value) -> Result<Value, String> {
        let start = std::time::Instant::now();
        self.log("traffic", format!("→ tools/call {tool}")).await;
        let result = self
            .request("tools/call", json!({ "name": tool, "arguments": args }))
            .await;
        let elapsed = start.elapsed().as_millis() as u64;
        match result {
            Ok(value) => {
                let mut value = value;
                if let Some(object) = value.as_object_mut() {
                    object.insert("durationMs".into(), json!(elapsed));
                }
                self.log("traffic", format!("← {tool} ({elapsed}ms)")).await;
                Ok(value)
            }
            Err(err) => {
                self.log("error", format!("{tool} failed: {err}")).await;
                Err(err)
            }
        }
    }

    async fn cleanup(&self) {
        if let Ok(mut reader) = self.reader.lock() {
            if let Some(handle) = reader.take() {
                handle.abort();
            }
        }
        if let Some(mut child) = self.child.lock().await.take() {
            let _ = child.kill().await;
        }
        *self.stdin.lock().await = None;
        if let Ok(mut pending) = self.pending.lock() {
            pending.clear();
        }
    }

    pub async fn disconnect(&self) {
        self.cleanup().await;
        {
            let mut state = self.state.lock().await;
            state.status = "disconnected".to_string();
            state.tools.clear();
            state.resources.clear();
            state.prompts.clear();
        }
        self.emit_state().await;
    }
}

fn find_connection(state: &State<'_, AppState>, server_id: &str) -> Result<Arc<McpConnection>, String> {
    let connections = state.mcp.lock().map_err(|e| e.to_string())?;
    connections
        .get(server_id)
        .cloned()
        .ok_or_else(|| format!("Server {server_id} is not connected"))
}

#[tauri::command]
pub async fn mcp_connect(
    app: AppHandle,
    state: State<'_, AppState>,
    config: McpConfig,
) -> Result<Value, String> {
    let old = state
        .mcp
        .lock()
        .map_err(|e| e.to_string())?
        .remove(&config.id);
    if let Some(old) = old {
        old.disconnect().await;
    }
    let connection = Arc::new(McpConnection::new(config.clone(), app));
    state
        .mcp
        .lock()
        .map_err(|e| e.to_string())?
        .insert(config.id.clone(), Arc::clone(&connection));
    connection.connect().await?;
    Ok(connection.snapshot().await)
}

#[tauri::command]
pub async fn mcp_disconnect(state: State<'_, AppState>, server_id: String) -> Result<(), String> {
    let connection = state
        .mcp
        .lock()
        .map_err(|e| e.to_string())?
        .remove(&server_id);
    if let Some(connection) = connection {
        connection.disconnect().await;
    }
    Ok(())
}

#[tauri::command]
pub async fn mcp_states(state: State<'_, AppState>) -> Result<Value, String> {
    let connections: Vec<Arc<McpConnection>> = {
        let map = state.mcp.lock().map_err(|e| e.to_string())?;
        map.values().cloned().collect()
    };
    let mut out = Vec::new();
    for connection in connections {
        out.push(connection.snapshot().await);
    }
    Ok(Value::Array(out))
}

#[tauri::command]
pub async fn mcp_call_tool(
    state: State<'_, AppState>,
    server_id: String,
    tool: String,
    args: Value,
) -> Result<Value, String> {
    let connection = find_connection(&state, &server_id)?;
    drop(state);
    connection.call_tool(&tool, args).await
}

#[tauri::command]
pub async fn mcp_read_resource(
    state: State<'_, AppState>,
    server_id: String,
    uri: String,
) -> Result<Value, String> {
    let connection = find_connection(&state, &server_id)?;
    drop(state);
    connection.request("resources/read", json!({ "uri": uri })).await
}

#[tauri::command]
pub async fn mcp_get_prompt(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
    args: Value,
) -> Result<Value, String> {
    let connection = find_connection(&state, &server_id)?;
    drop(state);
    connection
        .request("prompts/get", json!({ "name": name, "arguments": args }))
        .await
}
