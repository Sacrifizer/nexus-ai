use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::Deserialize;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::process::Command;
use tauri::{AppHandle, Manager};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcActionRequest {
    pub kind: String,
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
    #[serde(default)]
    pub to_x: f64,
    #[serde(default)]
    pub to_y: f64,
    #[serde(default)]
    pub amount: f64,
    #[serde(default)]
    pub button: Option<String>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub key: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub pid: Option<u32>,
}

#[cfg(windows)]
const PS_SCRIPT: &str = r#"param(
  [string]$action,
  [int]$x = 0,
  [int]$y = 0,
  [int]$x2 = 0,
  [int]$y2 = 0,
  [int]$amount = 0,
  [string]$button = "left",
  [string]$text = "",
  [string]$keys = "",
  [string]$title = "",
  [int]$processId = 0,
  [string]$out = ""
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class NxInput {
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, IntPtr e);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
}
"@
switch ($action) {
  "screenshot" {
    $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Output ("{`"width`":{0},`"height`":{1}}" -f $b.Width, $b.Height)
  }
  "move" { [NxInput]::SetCursorPos($x, $y) | Out-Null }
  "click" {
    [NxInput]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 30
    switch ($button) {
      "right"  { $down = 0x0008; $up = 0x0010 }
      "middle" { $down = 0x0020; $up = 0x0040 }
      default  { $down = 0x0002; $up = 0x0004 }
    }
    [NxInput]::mouse_event($down, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 40
    [NxInput]::mouse_event($up, 0, 0, 0, [IntPtr]::Zero)
  }
  "drag" {
    [NxInput]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 30
    [NxInput]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
    $steps = 12
    for ($i = 1; $i -le $steps; $i++) {
      $nx = [int]($x + ($x2 - $x) * $i / $steps)
      $ny = [int]($y + ($y2 - $y) * $i / $steps)
      [NxInput]::SetCursorPos($nx, $ny) | Out-Null
      Start-Sleep -Milliseconds 15
    }
    [NxInput]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
  }
  "scroll" { [NxInput]::mouse_event(0x0800, 0, 0, $amount, [IntPtr]::Zero) }
  "type" {
    $decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($text))
    Set-Clipboard -Value $decoded
    Start-Sleep -Milliseconds 80
    [System.Windows.Forms.SendKeys]::SendWait("^v")
  }
  "key" { [System.Windows.Forms.SendKeys]::SendWait($keys) }
  "focus" {
    $ws = New-Object -ComObject WScript.Shell
    [void]$ws.AppActivate($title)
  }
  "activate" {
    $ws = New-Object -ComObject WScript.Shell
    [void]$ws.AppActivate($processId)
  }
  "windows" {
    Get-Process | Where-Object { $_.MainWindowTitle -ne "" } |
      Select-Object @{n='title';e={$_.MainWindowTitle}}, @{n='pid';e={$_.Id}} |
      ConvertTo-Json -Compress
  }
  default { Write-Error "Unknown action: $action" }
}
"#;

fn script_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No app data dir: {e}"))?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("nexus-pc.ps1");
    if !path.exists() {
        std::fs::write(&path, PS_SCRIPT).map_err(|e| e.to_string())?;
    }
    Ok(path)
}

#[cfg(windows)]
fn run_ps(app: &AppHandle, args: &[(&str, String)]) -> Result<String, String> {
    let script = script_path(app)?;
    let mut command = Command::new("powershell.exe");
    command
        .arg("-NoProfile")
        .arg("-NonInteractive")
        .arg("-STA")
        .arg("-ExecutionPolicy")
        .arg("Bypass")
        .arg("-File")
        .arg(script);
    for (flag, value) in args {
        command.arg(format!("-{flag}")).arg(value);
    }
    let output = command.output().map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn send_keys_combo(key: &str) -> String {
    let lower = key.trim().to_lowercase();
    let named = |name: &str| -> String {
        match name {
            "enter" | "return" => "{ENTER}".into(),
            "tab" => "{TAB}".into(),
            "escape" | "esc" => "{ESC}".into(),
            "backspace" => "{BACKSPACE}".into(),
            "delete" | "del" => "{DELETE}".into(),
            "up" => "{UP}".into(),
            "down" => "{DOWN}".into(),
            "left" => "{LEFT}".into(),
            "right" => "{RIGHT}".into(),
            "home" => "{HOME}".into(),
            "end" => "{END}".into(),
            "pageup" => "{PGUP}".into(),
            "pagedown" => "{PGDN}".into(),
            "space" => " ".into(),
            other => {
                if let Some(rest) = other.strip_prefix('f') {
                    if rest.chars().all(|c| c.is_numeric()) && !rest.is_empty() {
                        return format!("{{{}}}", other.to_uppercase());
                    }
                }
                other.to_string()
            }
        }
    };
    let mut parts: Vec<&str> = lower.split('+').map(|p| p.trim()).collect();
    let mut prefix = String::new();
    while parts.len() > 1 {
        match parts[0] {
            "ctrl" | "control" => prefix.push('^'),
            "alt" | "option" => prefix.push('%'),
            "shift" => prefix.push('+'),
            "meta" | "cmd" | "win" | "super" => prefix.push('^'),
            _ => break,
        }
        parts.remove(0);
    }
    format!("{}{}", prefix, named(parts.first().copied().unwrap_or("")))
}

#[tauri::command]
pub async fn pc_screenshot(app: AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let out = dir.join(format!("nexus-shot-{}.png", crate::vault::now_ms()));

        #[cfg(windows)]
        let meta = run_ps(
            &app,
            &[
                ("action", "screenshot".to_string()),
                ("out", out.to_string_lossy().to_string()),
            ],
        )?;

        #[cfg(target_os = "macos")]
        let meta = {
            let status = Command::new("screencapture")
                .arg("-x")
                .arg(&out)
                .status()
                .map_err(|e| format!("screencapture failed: {e}"))?;
            if !status.success() {
                return Err("screencapture was denied or failed".into());
            }
            let probe = Command::new("sips")
                .args(["-g", "pixelWidth", "-g", "pixelHeight"])
                .arg(&out)
                .output()
                .ok();
            let text = probe.map(|p| String::from_utf8_lossy(&p.stdout).to_string()).unwrap_or_default();
            let width = text.lines().find(|l| l.contains("pixelWidth")).and_then(|l| l.split(':').nth(1)).and_then(|v| v.trim().parse::<u32>().ok()).unwrap_or(0);
            let height = text.lines().find(|l| l.contains("pixelHeight")).and_then(|l| l.split(':').nth(1)).and_then(|v| v.trim().parse::<u32>().ok()).unwrap_or(0);
            json!({ "width": width, "height": height }).to_string()
        };

        #[cfg(all(unix, not(target_os = "macos")))]
        let meta = {
            let status = Command::new("import")
                .args(["-window", "root"])
                .arg(&out)
                .status()
                .or_else(|_| Command::new("gnome-screenshot").arg("-f").arg(&out).status())
                .map_err(|e| format!("No screenshot tool found (install imagemagick or gnome-screenshot): {e}"))?;
            if !status.success() {
                return Err("Screenshot command failed".into());
            }
            json!({ "width": 0, "height": 0 }).to_string()
        };

        let parsed: Value = serde_json::from_str(&meta).unwrap_or(json!({ "width": 0, "height": 0 }));
        let bytes = std::fs::read(&out).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_file(&out);
        Ok::<Value, String>(json!({
            "dataUrl": format!("data:image/png;base64,{}", B64.encode(bytes)),
            "width": parsed["width"],
            "height": parsed["height"],
            "displayId": "primary",
            "capturedAt": crate::vault::now_ms(),
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn pc_action(app: AppHandle, action: PcActionRequest) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
            let mut args: Vec<(&str, String)> = vec![("action", action.kind.clone())];
            match action.kind.as_str() {
                "move" | "click" => {
                    args.push(("x", action.x.round().to_string()));
                    args.push(("y", action.y.round().to_string()));
                    if let Some(button) = &action.button {
                        args.push(("button", button.clone()));
                    }
                }
                "drag" => {
                    args.push(("x", action.x.round().to_string()));
                    args.push(("y", action.y.round().to_string()));
                    args.push(("x2", action.to_x.round().to_string()));
                    args.push(("y2", action.to_y.round().to_string()));
                }
                "scroll" => args.push(("amount", action.amount.round().to_string())),
                "type" => args.push((
                    "text",
                    B64.encode(action.text.clone().unwrap_or_default().as_bytes()),
                )),
                "key" => args.push((
                    "keys",
                    send_keys_combo(action.key.as_deref().unwrap_or("enter")),
                )),
                "focus" => args.push(("title", action.title.clone().unwrap_or_default())),
                "activate" => args.push(("processId", action.pid.unwrap_or(0).to_string())),
                "windows" => {}
                other => return Err(format!("Unsupported PC action: {other}")),
            }
            let output = run_ps(&app, &args)?;
            return Ok::<Value, String>(json!({ "ok": true, "output": output }));
        }

        #[cfg(target_os = "macos")]
        {
            let script = match action.kind.as_str() {
                "click" => format!(
                    "tell application \"System Events\" to click at {{{}, {}}}",
                    action.x.round(),
                    action.y.round()
                ),
                "type" => format!(
                    "tell application \"System Events\" to keystroke \"{}\"",
                    action.text.clone().unwrap_or_default().replace('"', "\\\"")
                ),
                "key" => format!(
                    "tell application \"System Events\" to keystroke \"{}\" using command down",
                    action.key.clone().unwrap_or_default()
                ),
                "focus" => format!(
                    "tell application \"{}\" to activate",
                    action.title.clone().unwrap_or_default()
                ),
                other => return Err(format!("Action {other} needs Accessibility permission")),
            };
            let output = Command::new("osascript")
                .arg("-e")
                .arg(script)
                .output()
                .map_err(|e| e.to_string())?;
            if !output.status.success() {
                return Err(String::from_utf8_lossy(&output.stderr).to_string());
            }
            return Ok::<Value, String>(json!({ "ok": true }));
        }

        #[cfg(all(unix, not(target_os = "macos")))]
        {
            let mut command = Command::new("xdotool");
            match action.kind.as_str() {
                "move" => {
                    command
                        .args(["mousemove", &action.x.round().to_string(), &action.y.round().to_string()]);
                }
                "click" => {
                    command.args([
                        "mousemove",
                        &action.x.round().to_string(),
                        &action.y.round().to_string(),
                        "click",
                        "1",
                    ]);
                }
                "type" => {
                    command.args(["type", "--clearmodifiers", &action.text.clone().unwrap_or_default()]);
                }
                "key" => {
                    command.args(["key", &action.key.clone().unwrap_or_default()]);
                }
                "windows" => {
                    command.args(["search", "--name", ".*"]);
                }
                "focus" => {
                    command.args(["search", "--name", &action.title.clone().unwrap_or_default(), "windowactivate"]);
                }
                other => return Err(format!("Unsupported PC action: {other}")),
            }
            let output = command.output().map_err(|e| format!("xdotool unavailable: {e}"))?;
            if !output.status.success() {
                return Err(String::from_utf8_lossy(&output.stderr).to_string());
            }
            return Ok::<Value, String>(json!({ "ok": true }));
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn pc_windows(app: AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
            let output = run_ps(&app, &[("action", "windows".to_string())])?;
            if output.trim().is_empty() {
                return Ok::<Value, String>(json!([]));
            }
            let parsed: Value = serde_json::from_str(&output).unwrap_or(json!([]));
            let list = match parsed {
                Value::Array(items) => Value::Array(items),
                other => json!([other]),
            };
            return Ok(list);
        }
        #[cfg(not(windows))]
        {
            let _ = app;
            Ok::<Value, String>(json!([]))
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn pc_capabilities() -> Value {
    let mut notes: Vec<&str> = Vec::new();
    if cfg!(windows) {
        notes.push("Screen capture and SendInput automation run through a hardened PowerShell helper.");
        notes.push("Windows SmartScreen may warn the first time the PowerShell helper runs.");
    } else if cfg!(target_os = "macos") {
        notes.push("Grant Nexus AI Screen Recording and Accessibility permissions in System Settings.");
    } else {
        notes.push("Install xdotool and imagemagick for full mouse/keyboard and screenshot support.");
    }
    json!({
        "platform": std::env::consts::OS,
        "input": true,
        "notes": notes,
    })
}
