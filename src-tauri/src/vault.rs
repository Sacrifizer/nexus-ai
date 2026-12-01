use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use rand::rngs::OsRng;
use rand::RngCore;
use rusqlite::Connection;
use std::path::Path;

const SERVICE: &str = "ai.nexus.desktop";
const USER: &str = "vault-master-key";

fn read_keyring() -> Option<Vec<u8>> {
    let entry = keyring::Entry::new(SERVICE, USER).ok()?;
    let stored = entry.get_password().ok()?;
    let bytes = B64.decode(stored).ok()?;
    if bytes.len() == 32 {
        Some(bytes)
    } else {
        None
    }
}

fn write_keyring(key: &[u8]) -> bool {
    if let Ok(entry) = keyring::Entry::new(SERVICE, USER) {
        return entry.set_password(&B64.encode(key)).is_ok();
    }
    false
}

/// Master key lives in the OS credential vault (DPAPI / Keychain / Secret Service).
/// If that is unavailable we fall back to a 0600 file next to the database.
pub fn master_key(data_dir: &Path) -> (Vec<u8>, &'static str) {
    if let Some(key) = read_keyring() {
        return (key, "os-keychain");
    }
    let mut key = vec![0u8; 32];
    OsRng.fill_bytes(&mut key);
    if write_keyring(&key) {
        return (key, "os-keychain");
    }
    let path = data_dir.join(".vault-key");
    if let Ok(existing) = std::fs::read(&path) {
        if existing.len() == 32 {
            return (existing, "local-key-file");
        }
    }
    let _ = std::fs::write(&path, &key);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    (key, "local-key-file")
}

fn encrypt(key: &[u8], plaintext: &str) -> Option<String> {
    let cipher = Aes256Gcm::new_from_slice(key).ok()?;
    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let encrypted = cipher.encrypt(nonce, plaintext.as_bytes()).ok()?;
    let mut out = Vec::with_capacity(12 + encrypted.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&encrypted);
    Some(B64.encode(out))
}

fn decrypt(key: &[u8], payload: &str) -> Option<String> {
    let raw = B64.decode(payload).ok()?;
    if raw.len() < 13 {
        return None;
    }
    let cipher = Aes256Gcm::new_from_slice(key).ok()?;
    let nonce = Nonce::from_slice(&raw[..12]);
    let plaintext = cipher.decrypt(nonce, &raw[12..]).ok()?;
    String::from_utf8(plaintext).ok()
}

pub fn set_api_key(db: &Connection, key: &[u8], provider: &str, api_key: &str) -> Result<(), String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        let _ = db.execute("DELETE FROM kv WHERE key = ?1", [format!("vault:{provider}")]);
        return Ok(());
    }
    let cipher = encrypt(key, trimmed).ok_or_else(|| "Encryption failed".to_string())?;
    let entry = serde_json::json!({
        "cipher": cipher,
        "last4": trimmed.chars().rev().take(4).collect::<String>().chars().rev().collect::<String>(),
        "updatedAt": now_ms(),
    });
    db.execute(
        "INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES (?1, ?2, ?3)",
        rusqlite::params![format!("vault:{provider}"), entry.to_string(), now_ms()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn get_api_key(db: &Connection, key: &[u8], provider: &str) -> Option<String> {
    let raw: Option<String> = db
        .query_row(
            "SELECT value FROM kv WHERE key = ?1",
            [format!("vault:{provider}")],
            |row| row.get(0),
        )
        .ok();
    let parsed: serde_json::Value = serde_json::from_str(&raw?).ok()?;
    let cipher = parsed.get("cipher")?.as_str()?;
    decrypt(key, cipher)
}

pub fn delete_api_key(db: &Connection, provider: &str) {
    let _ = db.execute("DELETE FROM kv WHERE key = ?1", [format!("vault:{provider}")]);
}

pub fn status(db: &Connection) -> serde_json::Value {
    let providers = [
        "anthropic", "openai", "gemini", "groq", "ollama", "openrouter", "deepseek", "mistral",
        "lmstudio", "cohere",
    ];
    let mut map = serde_json::Map::new();
    for provider in providers {
        let raw: Option<String> = db
            .query_row(
                "SELECT value FROM kv WHERE key = ?1",
                [format!("vault:{provider}")],
                |row| row.get(0),
            )
            .ok();
        if let Some(raw) = raw {
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&raw) {
                map.insert(
                    provider.to_string(),
                    serde_json::json!({
                        "has": true,
                        "last4": parsed.get("last4").cloned().unwrap_or(serde_json::Value::Null)
                    }),
                );
                continue;
            }
        }
        map.insert(provider.to_string(), serde_json::json!({ "has": false }));
    }
    serde_json::Value::Object(map)
}

pub fn now_ms() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}
