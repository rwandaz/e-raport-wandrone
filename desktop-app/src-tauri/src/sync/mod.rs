use crate::db::{now_iso, record_audit_log, DbState};
use crate::error::{AppError, AppResult};
use crate::models::{AuditLogItem, SyncConfig, SyncOutboxItem, SyncSummary};
use rusqlite::{params, Connection};
use serde_json::Value;
use tauri::State;

fn get_state_value(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM app_sync_state WHERE key = ?1",
        params![key],
        |r| r.get(0),
    )
    .ok()
}

fn set_state_value(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO app_sync_state (key, value, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![key, value, now_iso()],
    )?;
    Ok(())
}

#[tauri::command]
pub fn get_sync_config(state: State<'_, DbState>) -> AppResult<SyncConfig> {
    let _session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    Ok(SyncConfig {
        supabase_url: get_state_value(&conn, "supabase_url").unwrap_or_default(),
        supabase_anon_key: get_state_value(&conn, "supabase_anon_key").unwrap_or_default(),
        last_pulled_at: get_state_value(&conn, "last_pulled_at"),
        last_pushed_at: get_state_value(&conn, "last_pushed_at"),
        auto_sync_enabled: get_state_value(&conn, "auto_sync_enabled")
            .map(|v| v == "true")
            .unwrap_or(false),
    })
}

#[tauri::command]
pub fn save_sync_config(
    state: State<'_, DbState>,
    supabase_url: String,
    supabase_anon_key: String,
    auto_sync_enabled: bool,
) -> AppResult<SyncConfig> {
    let _session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    set_state_value(&conn, "supabase_url", supabase_url.trim().trim_end_matches('/'))?;
    set_state_value(&conn, "supabase_anon_key", supabase_anon_key.trim())?;
    set_state_value(
        &conn,
        "auto_sync_enabled",
        if auto_sync_enabled { "true" } else { "false" },
    )?;
    drop(conn);
    get_sync_config(state)
}

#[tauri::command]
pub fn list_sync_outbox(state: State<'_, DbState>) -> AppResult<Vec<SyncOutboxItem>> {
    let _session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, table_name, record_id, operation, created_at, attempts, last_error, synced_at
         FROM sync_outbox
         ORDER BY CASE WHEN synced_at IS NULL THEN 0 ELSE 1 END, created_at DESC
         LIMIT 200",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(SyncOutboxItem {
                id: r.get(0)?,
                table_name: r.get(1)?,
                record_id: r.get(2)?,
                operation: r.get(3)?,
                created_at: r.get(4)?,
                attempts: r.get(5)?,
                last_error: r.get(6)?,
                synced_at: r.get(7)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn list_audit_logs(state: State<'_, DbState>) -> AppResult<Vec<AuditLogItem>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT al.id, u.full_name, al.action, al.table_name, al.record_id, al.created_at
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         WHERE al.school_id = ?1 OR al.school_id IS NULL
         ORDER BY al.created_at DESC
         LIMIT 100",
    )?;
    let rows = stmt
        .query_map(params![session.school_id], |r| {
            Ok(AuditLogItem {
                id: r.get(0)?,
                user_name: r.get(1)?,
                action: r.get(2)?,
                table_name: r.get(3)?,
                record_id: r.get(4)?,
                created_at: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub async fn test_supabase_connection(state: State<'_, DbState>) -> AppResult<String> {
    let _session = state.require_session()?;
    let (url, key) = {
        let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
        (
            get_state_value(&conn, "supabase_url").unwrap_or_default(),
            get_state_value(&conn, "supabase_anon_key").unwrap_or_default(),
        )
    };
    if url.is_empty() || key.is_empty() {
        return Err(AppError::Validation(
            "URL Supabase dan Anon/Service Key belum diisi".into(),
        ));
    }

    let endpoint = format!("{}/rest/v1/education_levels?select=code&limit=1", url);
    let client = reqwest::Client::new();
    let resp = client
        .get(&endpoint)
        .header("apikey", &key)
        .header("Authorization", format!("Bearer {}", key))
        .send()
        .await
        .map_err(|e| AppError::Sync(format!("Gagal menghubungi Supabase: {e}")))?;

    if resp.status().is_success() {
        Ok("Koneksi ke Supabase berhasil (HTTP 200 OK)".into())
    } else {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        Err(AppError::Sync(format!(
            "Supabase merespons {}: {}",
            status, body
        )))
    }
}

#[tauri::command]
pub async fn push_outbox_to_supabase(state: State<'_, DbState>) -> AppResult<SyncSummary> {
    let _session = state.require_session()?;
    let (url, key, items) = {
        let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
        let url = get_state_value(&conn, "supabase_url").unwrap_or_default();
        let key = get_state_value(&conn, "supabase_anon_key").unwrap_or_default();
        let mut stmt = conn.prepare(
            "SELECT id, table_name, record_id, operation, payload_json
             FROM sync_outbox
             WHERE synced_at IS NULL
             ORDER BY created_at ASC",
        )?;
        let items = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        (url, key, items)
    };

    if url.is_empty() || key.is_empty() {
        return Err(AppError::Validation(
            "Isi URL Supabase dan API Key terlebih dahulu sebelum sinkronisasi".into(),
        ));
    }

    if items.is_empty() {
        return Ok(SyncSummary {
            pushed_count: 0,
            failed_count: 0,
            message: "Semua data lokal sudah tersinkron ke Supabase.".into(),
        });
    }

    let client = reqwest::Client::new();
    let mut pushed_count = 0usize;
    let mut failed_count = 0usize;

    for (outbox_id, table_name, record_id, operation, payload_json) in items {
        let result = if operation == "DELETE" {
            let endpoint = format!("{}/rest/v1/{}?id=eq.{}", url, table_name, record_id);
            client
                .delete(&endpoint)
                .header("apikey", &key)
                .header("Authorization", format!("Bearer {}", key))
                .send()
                .await
        } else {
            let endpoint = format!("{}/rest/v1/{}", url, table_name);
            let body: Value = serde_json::from_str(&payload_json)?;
            client
                .post(&endpoint)
                .header("apikey", &key)
                .header("Authorization", format!("Bearer {}", key))
                .header("Prefer", "resolution=merge-duplicates")
                .json(&body)
                .send()
                .await
        };

        enum Outcome {
            Ok,
            Err(String),
        }

        let outcome = match result {
            Ok(resp) if resp.status().is_success() => Outcome::Ok,
            Ok(resp) => {
                let status = resp.status();
                let body = resp.text().await.unwrap_or_default();
                Outcome::Err(format!("HTTP {}: {}", status, body))
            }
            Err(e) => Outcome::Err(e.to_string()),
        };

        let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
        match outcome {
            Outcome::Ok => {
                conn.execute(
                    "UPDATE sync_outbox SET synced_at = ?1, attempts = attempts + 1, last_error = NULL WHERE id = ?2",
                    params![now_iso(), outbox_id],
                )?;
                pushed_count += 1;
            }
            Outcome::Err(err_txt) => {
                conn.execute(
                    "UPDATE sync_outbox SET attempts = attempts + 1, last_error = ?1 WHERE id = ?2",
                    params![err_txt, outbox_id],
                )?;
                failed_count += 1;
            }
        }
    }

    if pushed_count > 0 {
        let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
        set_state_value(&conn, "last_pushed_at", &now_iso())?;
    }

    Ok(SyncSummary {
        pushed_count,
        failed_count,
        message: format!(
            "Sinkronisasi selesai: {} berhasil dikirim, {} gagal.",
            pushed_count, failed_count
        ),
    })
}

#[tauri::command]
pub fn backup_sqlite_db(state: State<'_, DbState>) -> AppResult<Option<String>> {
    let session = state.require_session()?;
    let picked = rfd::FileDialog::new()
        .add_filter("SQLite Database Backup", &["db", "sqlite"])
        .set_file_name("Backup_ERapor_Lokal.db")
        .save_file();
    let Some(dest) = picked else {
        return Ok(None);
    };

    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
    std::fs::copy(&state.db_path, &dest)?;
    record_audit_log(
        &conn,
        Some(&session.school_id),
        Some(&session.user_id),
        "EXPORT",
        "sqlite_backup",
        None,
        Some(&serde_json::json!({ "backup_path": dest.to_string_lossy() })),
    )?;
    Ok(Some(dest.to_string_lossy().to_string()))
}
