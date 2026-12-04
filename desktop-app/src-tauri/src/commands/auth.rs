use crate::db::{now_iso, record_audit_log, verify_password, DbState};
use crate::error::{AppError, AppResult};
use crate::models::UserSession;
use rusqlite::params;
use tauri::State;

#[tauri::command]
pub fn login_offline(
    state: State<'_, DbState>,
    identifier: String,
    password: String,
) -> AppResult<UserSession> {
    let identifier_trimmed = identifier.trim();
    if identifier_trimmed.is_empty() || password.is_empty() {
        return Err(AppError::Validation(
            "Username/email dan password wajib diisi".into(),
        ));
    }

    let conn = state.conn.lock().map_err(|_| AppError::Auth("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT u.id, u.username, u.email, u.password_hash, u.full_name, u.nip,
                sm.role, s.id, s.name, s.education_level_code, s.is_demo
         FROM users u
         JOIN school_memberships sm ON sm.user_id = u.id AND sm.is_active = 1
         JOIN schools s ON s.id = sm.school_id AND s.is_active = 1
         WHERE (LOWER(u.username) = LOWER(?1) OR LOWER(u.email) = LOWER(?1))
           AND u.is_active = 1
         LIMIT 1",
    )?;

    let row = stmt
        .query_row(params![identifier_trimmed], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<String>>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, i64>(10)? != 0,
            ))
        })
        .map_err(|_| AppError::Auth("Username/email atau password salah".into()))?;

    if !verify_password(&password, &row.3) {
        return Err(AppError::Auth("Username/email atau password salah".into()));
    }

    let now = now_iso();
    conn.execute(
        "UPDATE users SET last_login_at = ?1, updated_at = ?1 WHERE id = ?2",
        params![now, row.0],
    )?;

    let session = UserSession {
        user_id: row.0.clone(),
        username: row.1,
        email: row.2,
        full_name: row.4,
        nip: row.5,
        role: row.6,
        school_id: row.7.clone(),
        school_name: row.8,
        education_level_code: row.9,
        is_demo: row.10,
    };

    record_audit_log(
        &conn,
        Some(&session.school_id),
        Some(&session.user_id),
        "LOGIN",
        "users",
        Some(&session.user_id),
        None,
    )?;

    *state
        .session
        .lock()
        .map_err(|_| AppError::Auth("Session lock".into()))? = Some(session.clone());

    Ok(session)
}

#[tauri::command]
pub fn get_current_session(state: State<'_, DbState>) -> AppResult<Option<UserSession>> {
    let mut guard = state
        .session
        .lock()
        .map_err(|_| AppError::Auth("Session lock".into()))?;
    if guard.is_none() {
        let conn = state.conn.lock().map_err(|_| AppError::Auth("DB lock".into()))?;
        *guard = crate::db::load_default_session(&conn);
    }
    Ok(guard.clone())
}

#[tauri::command]
pub fn logout(state: State<'_, DbState>) -> AppResult<()> {
    let mut guard = state
        .session
        .lock()
        .map_err(|_| AppError::Auth("Session lock".into()))?;
    *guard = None;
    Ok(())
}
