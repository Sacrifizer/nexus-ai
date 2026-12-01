use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::watch;

use crate::state::AppState;
use crate::vault;

#[derive(Deserialize, Serialize, Clone)]
pub struct WireMessage {
    pub role: String,
    pub content: String,
}

#[derive(Deserialize, Clone)]
pub struct Attachment {
    pub mime: String,
    pub data: String,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StreamRequest {
    pub stream_id: String,
    pub provider: String,
    pub model: String,
    pub messages: Vec<WireMessage>,
    pub system: Option<String>,
    pub temperature: Option<f32>,
    pub max_tokens: Option<u32>,
    pub attachments: Option<Vec<Attachment>>,
    pub fallback: Option<Vec<String>>,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CompletionRequest {
    pub provider: String,
    pub model: String,
    pub messages: Vec<WireMessage>,
    pub system: Option<String>,
    pub temperature: Option<f32>,
    pub max_tokens: Option<u32>,
    pub attachments: Option<Vec<Attachment>>,
}

#[derive(Default)]
struct Accum {
    text: String,
    tokens_in: i64,
    tokens_out: i64,
}

const PROVIDERS: [&str; 10] = [
    "anthropic", "openai", "gemini", "groq", "ollama", "openrouter", "deepseek", "mistral",
    "lmstudio", "cohere",
];

fn provider_meta(provider: &str) -> Option<(&'static str, &'static str, bool)> {
    Some(match provider {
        "anthropic" => ("anthropic", "https://api.anthropic.com", true),
        "openai" => ("openai", "https://api.openai.com/v1", true),
        "gemini" => ("gemini", "https://generativelanguage.googleapis.com/v1beta", true),
        "groq" => ("openai", "https://api.groq.com/openai/v1", true),
        "ollama" => ("ollama", "http://127.0.0.1:11434", false),
        "openrouter" => ("openai", "https://openrouter.ai/api/v1", true),
        "deepseek" => ("openai", "https://api.deepseek.com/v1", true),
        "mistral" => ("openai", "https://api.mistral.ai/v1", true),
        "lmstudio" => ("openai", "http://127.0.0.1:1234/v1", false),
        "cohere" => ("cohere", "https://api.cohere.com", true),
        _ => return None,
    })
}

fn default_model(provider: &str) -> &'static str {
    match provider {
        "anthropic" => "claude-sonnet-4-5",
        "openai" => "gpt-4o",
        "gemini" => "gemini-2.0-flash",
        "groq" => "llama-3.3-70b-versatile",
        "ollama" => "llama3.2",
        "openrouter" => "anthropic/claude-sonnet-4.5",
        "deepseek" => "deepseek-chat",
        "mistral" => "mistral-large-latest",
        "lmstudio" => "local-model",
        "cohere" => "command-r-plus",
        _ => "",
    }
}

fn env_api_key(provider: &str) -> Option<String> {
    let name = match provider {
        "anthropic" => "ANTHROPIC_API_KEY",
        "openai" => "OPENAI_API_KEY",
        "gemini" => "GEMINI_API_KEY",
        "groq" => "GROQ_API_KEY",
        "openrouter" => "OPENROUTER_API_KEY",
        "deepseek" => "DEEPSEEK_API_KEY",
        "mistral" => "MISTRAL_API_KEY",
        "cohere" => "COHERE_API_KEY",
        _ => return None,
    };
    std::env::var(name).ok().filter(|v| !v.trim().is_empty())
}

fn strip_data_url(data: &str) -> &str {
    if let Some(idx) = data.find(";base64,") {
        &data[idx + 8..]
    } else {
        data
    }
}

fn rough_tokens(text: &str) -> i64 {
    ((text.chars().count() as f64) / 4.0).ceil().max(1.0) as i64
}

fn emit(app: &AppHandle, event: Value) {
    let _ = app.emit("ai://event", event);
}

async fn read_sse<F: FnMut(&str)>(
    res: reqwest::Response,
    abort: &mut watch::Receiver<bool>,
    mut on_data: F,
) -> Result<(), String> {
    let mut stream = res.bytes_stream();
    let mut buffer = String::new();
    loop {
        tokio::select! {
            _ = abort.changed() => return Err("aborted".to_string()),
            item = stream.next() => {
                match item {
                    Some(Ok(bytes)) => {
                        buffer.push_str(&String::from_utf8_lossy(&bytes));
                        while let Some(idx) = buffer.find("\n\n") {
                            let frame: String = buffer[..idx].to_string();
                            buffer.drain(..idx + 2);
                            let mut data_lines: Vec<String> = Vec::new();
                            for line in frame.lines() {
                                if let Some(rest) = line.strip_prefix("data:") {
                                    data_lines.push(rest.trim().to_string());
                                }
                            }
                            if !data_lines.is_empty() {
                                on_data(&data_lines.join("\n"));
                            }
                        }
                    }
                    Some(Err(err)) => return Err(err.to_string()),
                    None => break,
                }
            }
        }
    }
    Ok(())
}

async fn read_ndjson<F: FnMut(&str)>(
    res: reqwest::Response,
    abort: &mut watch::Receiver<bool>,
    mut on_line: F,
) -> Result<(), String> {
    let mut stream = res.bytes_stream();
    let mut buffer = String::new();
    loop {
        tokio::select! {
            _ = abort.changed() => return Err("aborted".to_string()),
            item = stream.next() => {
                match item {
                    Some(Ok(bytes)) => {
                        buffer.push_str(&String::from_utf8_lossy(&bytes));
                        while let Some(idx) = buffer.find('\n') {
                            let line: String = buffer[..idx].trim().to_string();
                            buffer.drain(..idx + 1);
                            if !line.is_empty() {
                                on_line(&line);
                            }
                        }
                    }
                    Some(Err(err)) => return Err(err.to_string()),
                    None => break,
                }
            }
        }
    }
    Ok(())
}

async fn run_once(
    app: &AppHandle,
    req: &StreamRequest,
    provider: &str,
    model: &str,
    key: Option<String>,
    abort: &mut watch::Receiver<bool>,
    acc: &mut Accum,
    silent: bool,
) -> Result<(), String> {
    let (protocol, base, requires_key) =
        provider_meta(provider).ok_or_else(|| format!("Unknown provider {provider}"))?;
    let key = key.or_else(|| env_api_key(provider));
    if requires_key && key.as_deref().unwrap_or("").is_empty() {
        return Err(format!(
            "No API key configured for {provider}. Add one in Settings → AI Providers."
        ));
    }
    let client = reqwest::Client::new();
    let sid = req.stream_id.clone();
    let temperature = req.temperature.unwrap_or(0.7);
    let max_tokens = req.max_tokens.unwrap_or(4096);
    let attachments = req.attachments.clone().unwrap_or_default();
    let last_user_index = req
        .messages
        .iter()
        .rposition(|m| m.role == "user")
        .unwrap_or(usize::MAX);

    let request = match protocol {
        "anthropic" => {
            let messages: Vec<Value> = req
                .messages
                .iter()
                .enumerate()
                .filter(|(_, m)| m.role != "system")
                .map(|(index, m)| {
                    if index == last_user_index && !attachments.is_empty() {
                        let mut content: Vec<Value> = attachments
                            .iter()
                            .map(|a| {
                                json!({
                                    "type": "image",
                                    "source": {
                                        "type": "base64",
                                        "media_type": a.mime,
                                        "data": strip_data_url(&a.data)
                                    }
                                })
                            })
                            .collect();
                        content.push(json!({ "type": "text", "text": m.content }));
                        json!({ "role": "user", "content": content })
                    } else {
                        json!({ "role": m.role, "content": m.content })
                    }
                })
                .collect();
            let mut body = json!({
                "model": model,
                "max_tokens": max_tokens,
                "stream": true,
                "temperature": temperature,
                "messages": messages,
            });
            if let Some(system) = &req.system {
                body["system"] = json!(system);
            }
            client
                .post(format!("{base}/v1/messages"))
                .header("content-type", "application/json")
                .header("x-api-key", key.clone().unwrap_or_default())
                .header("anthropic-version", "2023-06-01")
                .json(&body)
        }
        "openai" => {
            let mut messages: Vec<Value> = Vec::new();
            if let Some(system) = &req.system {
                messages.push(json!({ "role": "system", "content": system }));
            }
            for (index, m) in req.messages.iter().enumerate() {
                if index == last_user_index && !attachments.is_empty() {
                    let mut parts: Vec<Value> =
                        vec![json!({ "type": "text", "text": m.content })];
                    for a in &attachments {
                        let url = if a.data.starts_with("data:") {
                            a.data.clone()
                        } else {
                            format!("data:{};base64,{}", a.mime, a.data)
                        };
                        parts.push(json!({ "type": "image_url", "image_url": { "url": url } }));
                    }
                    messages.push(json!({ "role": m.role, "content": parts }));
                } else {
                    messages.push(json!({ "role": m.role, "content": m.content }));
                }
            }
            let mut body = json!({
                "model": model,
                "messages": messages,
                "stream": true,
                "stream_options": { "include_usage": true },
                "temperature": temperature,
                "max_tokens": max_tokens,
            });
            if model.contains("o1") || model.contains("o3") {
                body.as_object_mut().map(|o| o.remove("temperature"));
            }
            let mut builder = client
                .post(format!("{base}/chat/completions"))
                .header("content-type", "application/json")
                .header("authorization", format!("Bearer {}", key.clone().unwrap_or_default()));
            if provider == "openrouter" {
                builder = builder
                    .header("HTTP-Referer", "https://nexus.ai")
                    .header("X-Title", "Nexus AI");
            }
            builder.json(&body)
        }
        "gemini" => {
            let contents: Vec<Value> = req
                .messages
                .iter()
                .enumerate()
                .filter(|(_, m)| m.role != "system")
                .map(|(index, m)| {
                    let mut parts: Vec<Value> = Vec::new();
                    if index == last_user_index && !attachments.is_empty() {
                        for a in &attachments {
                            parts.push(json!({
                                "inlineData": {
                                    "mimeType": a.mime,
                                    "data": strip_data_url(&a.data)
                                }
                            }));
                        }
                    }
                    parts.push(json!({ "text": m.content }));
                    json!({
                        "role": if m.role == "assistant" { "model" } else { "user" },
                        "parts": parts
                    })
                })
                .collect();
            let mut body = json!({
                "contents": contents,
                "generationConfig": {
                    "temperature": temperature,
                    "maxOutputTokens": max_tokens
                }
            });
            if let Some(system) = &req.system {
                body["systemInstruction"] = json!({ "parts": [{ "text": system }] });
            }
            let api_key = key.clone().unwrap_or_default();
            client
                .post(format!(
                    "{base}/models/{model}:streamGenerateContent?alt=sse&key={api_key}"
                ))
                .header("content-type", "application/json")
                .json(&body)
        }
        "cohere" => {
            let mut messages: Vec<Value> = Vec::new();
            if let Some(system) = &req.system {
                messages.push(json!({ "role": "system", "content": system }));
            }
            for m in &req.messages {
                if m.role == "system" {
                    continue;
                }
                messages.push(json!({ "role": m.role, "content": m.content }));
            }
            let body = json!({
                "model": model,
                "messages": messages,
                "stream": true,
                "temperature": temperature,
                "max_tokens": max_tokens,
            });
            client
                .post(format!("{base}/v2/chat"))
                .header("content-type", "application/json")
                .header("authorization", format!("Bearer {}", key.clone().unwrap_or_default()))
                .json(&body)
        }
        _ => {
            let mut messages: Vec<Value> = Vec::new();
            if let Some(system) = &req.system {
                messages.push(json!({ "role": "system", "content": system }));
            }
            for m in &req.messages {
                messages.push(json!({ "role": m.role, "content": m.content }));
            }
            let body = json!({
                "model": model,
                "messages": messages,
                "stream": true,
                "options": { "temperature": temperature, "num_predict": max_tokens }
            });
            client
                .post(format!("{base}/api/chat"))
                .header("content-type", "application/json")
                .json(&body)
        }
    };

    let res = tokio::select! {
        _ = abort.changed() => return Err("aborted".to_string()),
        result = request.send() => result.map_err(|e| format!("request failed: {e}"))?,
    };

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        let snippet: String = body.chars().take(400).collect();
        return Err(format!("HTTP {status}: {snippet}"));
    }

    match protocol {
        "anthropic" => {
            read_sse(res, abort, |data| {
                if data == "[DONE]" {
                    return;
                }
                let Ok(value) = serde_json::from_str::<Value>(data) else {
                    return;
                };
                match value.get("type").and_then(|t| t.as_str()) {
                    Some("content_block_delta") => {
                        if let Some(text) = value["delta"]["text"].as_str() {
                            acc.text.push_str(text);
                            if !silent {
                                emit(app, json!({ "streamId": sid, "type": "delta", "text": text }));
                            }
                        }
                    }
                    Some("message_start") => {
                        if let Some(v) = value["message"]["usage"]["input_tokens"].as_i64() {
                            acc.tokens_in = v;
                        }
                    }
                    Some("message_delta") => {
                        if let Some(v) = value["usage"]["output_tokens"].as_i64() {
                            acc.tokens_out = v;
                        }
                        if let Some(v) = value["usage"]["input_tokens"].as_i64() {
                            acc.tokens_in = v;
                        }
                    }
                    _ => {}
                }
            })
            .await?;
        }
        "openai" => {
            read_sse(res, abort, |data| {
                if data == "[DONE]" {
                    return;
                }
                let Ok(value) = serde_json::from_str::<Value>(data) else {
                    return;
                };
                if let Some(text) = value["choices"][0]["delta"]["content"].as_str() {
                    if !text.is_empty() {
                        acc.text.push_str(text);
                        if !silent {
                            emit(app, json!({ "streamId": sid, "type": "delta", "text": text }));
                        }
                    }
                }
                if let Some(usage) = value.get("usage").filter(|u| !u.is_null()) {
                    if let Some(v) = usage["prompt_tokens"].as_i64() {
                        acc.tokens_in = v;
                    }
                    if let Some(v) = usage["completion_tokens"].as_i64() {
                        acc.tokens_out = v;
                    }
                }
            })
            .await?;
        }
        "gemini" => {
            read_sse(res, abort, |data| {
                let Ok(value) = serde_json::from_str::<Value>(data) else {
                    return;
                };
                if let Some(parts) = value["candidates"][0]["content"]["parts"].as_array() {
                    for part in parts {
                        if let Some(text) = part["text"].as_str() {
                            acc.text.push_str(text);
                            if !silent {
                                emit(app, json!({ "streamId": sid, "type": "delta", "text": text }));
                            }
                        }
                    }
                }
                if let Some(meta) = value.get("usageMetadata") {
                    if let Some(v) = meta["promptTokenCount"].as_i64() {
                        acc.tokens_in = v;
                    }
                    if let Some(v) = meta["candidatesTokenCount"].as_i64() {
                        acc.tokens_out = v;
                    }
                }
            })
            .await?;
        }
        "cohere" => {
            read_sse(res, abort, |data| {
                if data == "[DONE]" {
                    return;
                }
                let Ok(value) = serde_json::from_str::<Value>(data) else {
                    return;
                };
                if let Some(text) = value["delta"]["message"]["content"]["text"].as_str() {
                    acc.text.push_str(text);
                    if !silent {
                        emit(app, json!({ "streamId": sid, "type": "delta", "text": text }));
                    }
                }
                if let Some(tokens) = value["delta"]["usage"]["tokens"]
                    .as_object()
                    .or_else(|| value["usage"]["tokens"].as_object())
                {
                    if let Some(v) = tokens.get("input_tokens").and_then(|v| v.as_i64()) {
                        acc.tokens_in = v;
                    }
                    if let Some(v) = tokens.get("output_tokens").and_then(|v| v.as_i64()) {
                        acc.tokens_out = v;
                    }
                }
            })
            .await?;
        }
        _ => {
            read_ndjson(res, abort, |line| {
                let Ok(value) = serde_json::from_str::<Value>(line) else {
                    return;
                };
                if let Some(text) = value["message"]["content"].as_str() {
                    acc.text.push_str(text);
                    if !silent {
                        emit(app, json!({ "streamId": sid, "type": "delta", "text": text }));
                    }
                }
                if let Some(v) = value["prompt_eval_count"].as_i64() {
                    acc.tokens_in = v;
                }
                if let Some(v) = value["eval_count"].as_i64() {
                    acc.tokens_out = v;
                }
            })
            .await?;
        }
    }

    if acc.tokens_in == 0 {
        let prompt: String = req.messages.iter().map(|m| m.content.as_str()).collect::<Vec<_>>().join(" ");
        acc.tokens_in = rough_tokens(&prompt);
    }
    if acc.tokens_out == 0 {
        acc.tokens_out = rough_tokens(&acc.text);
    }
    Ok(())
}

pub async fn stream_task(
    app: AppHandle,
    req: StreamRequest,
    keys: HashMap<String, String>,
    mut abort: watch::Receiver<bool>,
) {
    let mut candidates: Vec<(String, String)> = vec![(req.provider.clone(), req.model.clone())];
    for provider in req.fallback.clone().unwrap_or_default() {
        if provider != req.provider && provider_meta(&provider).is_some() {
            candidates.push((provider.clone(), default_model(&provider).to_string()));
        }
    }

    let mut acc = Accum::default();
    let mut attempts: Vec<Value> = Vec::new();
    let mut success: Option<(String, String)> = None;

    for (provider, model) in candidates {
        let before = acc.text.len();
        match run_once(
            &app,
            &req,
            &provider,
            &model,
            keys.get(&provider).cloned(),
            &mut abort,
            &mut acc,
            false,
        )
        .await
        {
            Ok(()) => {
                success = Some((provider, model));
                break;
            }
            Err(err) => {
                if *abort.borrow() {
                    break;
                }
                attempts.push(json!({ "provider": provider, "error": err }));
                if acc.text.len() > before {
                    break;
                }
            }
        }
    }

    let aborted = *abort.borrow();
    if let Some((provider, model)) = success {
        emit(
            &app,
            json!({
                "streamId": req.stream_id,
                "type": "usage",
                "tokensIn": acc.tokens_in,
                "tokensOut": acc.tokens_out,
                "cost": 0,
                "provider": provider,
                "model": model,
            }),
        );
        emit(
            &app,
            json!({
                "streamId": req.stream_id,
                "type": "done",
                "provider": provider,
                "model": model,
            }),
        );
    } else if !aborted {
        let detail = if attempts.is_empty() {
            "Request failed".to_string()
        } else {
            attempts
                .iter()
                .map(|a| {
                    format!(
                        "{}: {}",
                        a["provider"].as_str().unwrap_or("provider"),
                        a["error"].as_str().unwrap_or("failed")
                    )
                })
                .collect::<Vec<_>>()
                .join("\n")
        };
        emit(
            &app,
            json!({ "streamId": req.stream_id, "type": "error", "message": detail }),
        );
    }

    let removed = {
        let state = app.state::<AppState>();
        state
            .streams
            .lock()
            .map(|mut streams| streams.remove(&req.stream_id));
    };
    drop(removed);
}

fn collect_keys(state: &State<'_, AppState>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let db = state.db();
    for provider in PROVIDERS {
        if let Some(key) = vault::get_api_key(&db, &state.vault_key, provider) {
            map.insert(provider.to_string(), key);
        }
    }
    map
}

#[tauri::command]
pub async fn ai_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    req: StreamRequest,
) -> Result<(), String> {
    let (tx, rx) = watch::channel(false);
    state
        .streams
        .lock()
        .map_err(|e| e.to_string())?
        .insert(req.stream_id.clone(), tx);
    let keys = collect_keys(&state);
    drop(state);
    tauri::async_runtime::spawn(async move {
        stream_task(app, req, keys, rx).await;
    });
    Ok(())
}

#[tauri::command]
pub fn ai_abort(state: State<'_, AppState>, stream_id: String) -> Result<(), String> {
    let streams = state.streams.lock().map_err(|e| e.to_string())?;
    if let Some(tx) = streams.get(&stream_id) {
        let _ = tx.send(true);
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_complete(
    app: AppHandle,
    state: State<'_, AppState>,
    req: CompletionRequest,
) -> Result<Value, String> {
    let keys = collect_keys(&state);
    drop(state);
    let stream_req = StreamRequest {
        stream_id: format!("complete-{}", vault::now_ms()),
        provider: req.provider.clone(),
        model: req.model.clone(),
        messages: req.messages.clone(),
        system: req.system.clone(),
        temperature: req.temperature,
        max_tokens: req.max_tokens,
        attachments: req.attachments.clone(),
        fallback: None,
    };
    let (_tx, mut abort) = watch::channel(false);
    let mut acc = Accum::default();
    run_once(
        &app,
        &stream_req,
        &req.provider,
        &req.model,
        keys.get(&req.provider).cloned(),
        &mut abort,
        &mut acc,
        true,
    )
    .await?;
    Ok(json!({
        "text": acc.text,
        "tokensIn": acc.tokens_in,
        "tokensOut": acc.tokens_out,
        "provider": req.provider,
        "model": req.model,
    }))
}

#[tauri::command]
pub async fn ai_test_provider(
    app: AppHandle,
    state: State<'_, AppState>,
    provider: String,
) -> Result<Value, String> {
    let (_, base, requires_key) =
        provider_meta(&provider).ok_or_else(|| "Unknown provider".to_string())?;
    let key = {
        let db = state.db();
        vault::get_api_key(&db, &state.vault_key, &provider).or_else(|| env_api_key(&provider))
    };
    if requires_key && key.as_deref().unwrap_or("").is_empty() {
        return Ok(json!({ "ok": false, "message": "No API key saved" }));
    }
    if provider == "ollama" {
        match reqwest::get(format!("{base}/api/tags")).await {
            Ok(res) if res.status().is_success() => {
                return Ok(json!({ "ok": true, "message": "Ollama reachable" }))
            }
            Ok(res) => {
                return Ok(json!({ "ok": false, "message": format!("Ollama responded {}", res.status()) }))
            }
            Err(err) => return Ok(json!({ "ok": false, "message": err.to_string() })),
        }
    }
    if provider == "lmstudio" {
        match reqwest::get(format!("{base}/models")).await {
            Ok(res) if res.status().is_success() => {
                return Ok(json!({ "ok": true, "message": "LM Studio reachable" }))
            }
            Ok(res) => {
                return Ok(json!({ "ok": false, "message": format!("LM Studio responded {}", res.status()) }))
            }
            Err(err) => return Ok(json!({ "ok": false, "message": err.to_string() })),
        }
    }

    let model = default_model(&provider).to_string();
    let stream_req = StreamRequest {
        stream_id: "test".to_string(),
        provider: provider.clone(),
        model: model.clone(),
        messages: vec![WireMessage {
            role: "user".to_string(),
            content: "Reply with the single word: ready".to_string(),
        }],
        system: None,
        temperature: Some(0.0),
        max_tokens: Some(16),
        attachments: None,
        fallback: None,
    };
    let (_tx, mut abort) = watch::channel(false);
    let mut acc = Accum::default();
    match run_once(
        &app,
        &stream_req,
        &provider,
        &model,
        key,
        &mut abort,
        &mut acc,
        true,
    )
    .await
    {
        Ok(()) => Ok(json!({ "ok": true, "message": format!("Connected — {}", acc.text.trim().chars().take(40).collect::<String>()) })),
        Err(err) => Ok(json!({ "ok": false, "message": err })),
    }
}
