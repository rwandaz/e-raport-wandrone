pub mod seed;

use crate::error::{AppError, AppResult};
use crate::models::UserSession;
use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use chrono::Utc;
use rand_core::OsRng;
use rusqlite::{params, Connection};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Mutex;
use uuid::Uuid;

pub struct DbState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
    pub session: Mutex<Option<UserSession>>,
}

impl DbState {
    pub fn open(db_path: PathBuf) -> AppResult<Self> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(&db_path)?;
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;",
        )?;
        conn.execute_batch(include_str!("schema.sql"))?;
        seed::seed_master_and_defaults(&conn)?;
        let default_session = load_default_session(&conn);

        Ok(Self {
            conn: Mutex::new(conn),
            db_path,
            session: Mutex::new(default_session),
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        conn.execute_batch(include_str!("schema.sql"))?;
        seed::seed_master_and_defaults(&conn)?;
        let default_session = load_default_session(&conn);
        Ok(Self {
            conn: Mutex::new(conn),
            db_path: PathBuf::from(":memory:"),
            session: Mutex::new(default_session),
        })
    }

    pub fn require_session(&self) -> AppResult<UserSession> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| AppError::Auth("Session lock error".into()))?;
        if let Some(s) = guard.clone() {
            return Ok(s);
        }
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Auth("DB lock error".into()))?;
        if let Some(s) = load_default_session(&conn) {
            *guard = Some(s.clone());
            return Ok(s);
        }
        Err(AppError::Auth("Profil sekolah lokal belum tersedia".into()))
    }
}

pub fn load_default_session(conn: &Connection) -> Option<UserSession> {
    conn.query_row(
        "SELECT u.id, u.username, u.email, u.full_name, u.nip,
                sm.role, s.id, s.name, s.education_level_code
         FROM schools s
         JOIN school_memberships sm ON sm.school_id = s.id AND sm.is_active = 1
         JOIN users u ON u.id = sm.user_id AND u.is_active = 1
         WHERE s.is_active = 1
         ORDER BY CASE WHEN sm.role IN ('school_operator', 'super_admin') THEN 0 ELSE 1 END,
                  u.created_at ASC
         LIMIT 1",
        [],
        |r| {
            Ok(UserSession {
                user_id: r.get(0)?,
                username: r.get(1)?,
                email: r.get(2)?,
                full_name: r.get(3)?,
                nip: r.get(4)?,
                role: r.get(5)?,
                school_id: r.get(6)?,
                school_name: r.get(7)?,
                education_level_code: r.get(8)?,
                is_demo: false,
            })
        },
    )
    .ok()
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn new_uuid() -> String {
    Uuid::new_v4().to_string()
}

pub fn hash_password(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    argon2
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Auth(format!("Gagal hash password: {e}")))
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

pub fn enqueue_outbox(
    conn: &Connection,
    table_name: &str,
    record_id: &str,
    operation: &str,
    payload: &Value,
) -> AppResult<()> {
    let id = new_uuid();
    let payload_str = serde_json::to_string(payload)?;
    conn.execute(
        "INSERT INTO sync_outbox (id, table_name, record_id, operation, payload_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, table_name, record_id, operation, payload_str, now_iso()],
    )?;
    Ok(())
}

pub fn record_audit_log(
    conn: &Connection,
    school_id: Option<&str>,
    user_id: Option<&str>,
    action: &str,
    table_name: &str,
    record_id: Option<&str>,
    new_values: Option<&Value>,
) -> AppResult<()> {
    let id = new_uuid();
    let new_str = new_values.map(serde_json::to_string).transpose()?;
    conn.execute(
        "INSERT INTO audit_logs (id, school_id, user_id, action, table_name, record_id, new_values, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            id,
            school_id,
            user_id,
            action,
            table_name,
            record_id,
            new_str,
            now_iso()
        ],
    )?;
    Ok(())
}
