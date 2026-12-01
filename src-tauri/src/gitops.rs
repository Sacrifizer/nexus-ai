use serde_json::{json, Value};
use std::process::Command;

fn run(cwd: &str, args: &[&str]) -> Result<String, String> {
    let output = if cfg!(windows) {
        let mut cmd = Command::new("git");
        cmd.args(args).current_dir(cwd);
        cmd.output()
    } else {
        let mut cmd = Command::new("git");
        cmd.args(args).current_dir(cwd);
        cmd.output()
    }
    .map_err(|e| format!("Failed to run git: {e}"))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[tauri::command]
pub async fn git_status(cwd: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(err) = run(&cwd, &["rev-parse", "--is-inside-work-tree"]) {
            return Ok(json!({ "branch": "", "ahead": 0, "behind": 0, "entries": [], "root": Value::Null, "error": err }));
        }
        let branch = run(&cwd, &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap_or_default();
        let root = run(&cwd, &["rev-parse", "--show-toplevel"]).unwrap_or_default();
        let porcelain = run(&cwd, &["status", "--porcelain=1", "--branch"]).unwrap_or_default();
        let mut entries: Vec<Value> = Vec::new();
        let mut ahead = 0;
        let mut behind = 0;
        for line in porcelain.lines() {
            if line.starts_with("##") {
                if let Some(rest) = line.split("ahead ").nth(1) {
                    ahead = rest.split(|c: char| !c.is_ascii_digit()).next().unwrap_or("0").parse().unwrap_or(0);
                }
                if let Some(rest) = line.split("behind ").nth(1) {
                    behind = rest.split(|c: char| !c.is_ascii_digit()).next().unwrap_or("0").parse().unwrap_or(0);
                }
                continue;
            }
            if line.len() < 4 {
                continue;
            }
            let index = line.as_bytes()[0] as char;
            let worktree = line.as_bytes()[1] as char;
            let raw = line[3..].trim();
            let path = if let Some((_, to)) = raw.split_once(" -> ") { to } else { raw };
            if index != ' ' && index != '?' {
                entries.push(json!({ "path": path, "status": index.to_string(), "staged": true }));
            }
            if worktree != ' ' || index == '?' {
                entries.push(json!({
                    "path": path,
                    "status": if index == '?' { "U".to_string() } else { worktree.to_string() },
                    "staged": false,
                }));
            }
        }
        Ok(json!({
            "branch": branch.trim(),
            "ahead": ahead,
            "behind": behind,
            "entries": entries,
            "root": root.trim(),
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_diff(cwd: String, file: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut args = vec!["diff"];
        if let Some(f) = &file {
            args.push("--");
            args.push(f);
        }
        match run(&cwd, &args) {
            Ok(out) if !out.trim().is_empty() => Ok(out),
            _ => {
                let mut args = vec!["diff", "--cached"];
                if let Some(f) = &file {
                    args.push("--");
                    args.push(f);
                }
                run(&cwd, &args).or_else(|_| Ok(String::new()))
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_log(cwd: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out = run(&cwd, &["log", "-n", "40", "--pretty=format:%h\x1f%s\x1f%an\x1f%ar"]).unwrap_or_default();
        let rows: Vec<Value> = out
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(|line| {
                let parts: Vec<&str> = line.split('\x1f').collect();
                json!({
                    "hash": parts.first().unwrap_or(&""),
                    "message": parts.get(1).unwrap_or(&""),
                    "author": parts.get(2).unwrap_or(&""),
                    "date": parts.get(3).unwrap_or(&""),
                })
            })
            .collect();
        Ok(Value::Array(rows))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_commit(cwd: String, message: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run(&cwd, &["add", "-A"])?;
        match run(&cwd, &["commit", "-m", &message]) {
            Ok(_) => Ok(json!({ "ok": true })),
            Err(err) => Ok(json!({ "ok": false, "error": err })),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_branches(cwd: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out = run(&cwd, &["branch", "--format=%(refname:short)"]).unwrap_or_default();
        Ok(json!(out
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect::<Vec<_>>()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_checkout(cwd: String, branch: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || match run(&cwd, &["checkout", &branch]) {
        Ok(_) => Ok(json!({ "ok": true })),
        Err(err) => Ok(json!({ "ok": false, "error": err })),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn exec_command(
    cwd: String,
    command: String,
    timeout_secs: Option<u64>,
) -> Result<serde_json::Value, String> {
    let timeout = std::time::Duration::from_secs(timeout_secs.unwrap_or(60).min(600));
    let cwd = if cwd.is_empty() {
        std::env::current_dir().map_err(|e| e.to_string())?
    } else {
        std::path::PathBuf::from(cwd)
    };
    #[cfg(windows)]
    let mut cmd = {
        let mut c = tokio::process::Command::new("cmd");
        c.arg("/C").arg(&command);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = tokio::process::Command::new("sh");
        c.arg("-c").arg(&command);
        c
    };
    cmd.current_dir(cwd)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    let child = cmd.spawn().map_err(|e| e.to_string())?;
    match tokio::time::timeout(timeout, child.wait_with_output()).await {
        Ok(Ok(output)) => Ok(serde_json::json!({
            "code": output.status.code().unwrap_or(-1),
            "stdout": String::from_utf8_lossy(&output.stdout),
            "stderr": String::from_utf8_lossy(&output.stderr),
        })),
        Ok(Err(err)) => Err(err.to_string()),
        Err(_) => Err(format!("Command timed out after {}s", timeout.as_secs())),
    }
}
