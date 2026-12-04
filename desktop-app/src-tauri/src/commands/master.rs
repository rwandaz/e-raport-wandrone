use crate::db::{enqueue_outbox, hash_password, new_uuid, now_iso, record_audit_log, DbState};
use crate::error::{AppError, AppResult};
use crate::models::{
    AcademicYear, CapaianPembelajaran, ClassGroup, EducationLevel, GradeLevel, RegulationVersion,
    School, StaffMember, Student, Subject, TujuanPembelajaran,
};
use rusqlite::params;
use serde::Deserialize;
use serde_json::json;
use tauri::State;

#[tauri::command]
pub fn list_education_levels(state: State<'_, DbState>) -> AppResult<Vec<EducationLevel>> {
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT code, name, min_grade, max_grade, ministry FROM education_levels ORDER BY min_grade, code",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(EducationLevel {
                code: r.get(0)?,
                name: r.get(1)?,
                min_grade: r.get(2)?,
                max_grade: r.get(3)?,
                ministry: r.get(4)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn list_grade_levels(
    state: State<'_, DbState>,
    education_level_code: Option<String>,
) -> AppResult<Vec<GradeLevel>> {
    let session = state.require_session()?;
    let edu = education_level_code.unwrap_or(session.education_level_code);
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, education_level_code, phase_code, grade_number, label
         FROM grade_levels WHERE education_level_code = ?1 ORDER BY grade_number",
    )?;
    let rows = stmt
        .query_map(params![edu], |r| {
            Ok(GradeLevel {
                id: r.get(0)?,
                education_level_code: r.get(1)?,
                phase_code: r.get(2)?,
                grade_number: r.get(3)?,
                label: r.get(4)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn get_school_profile(state: State<'_, DbState>) -> AppResult<School> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    conn.query_row(
        "SELECT id, npsn, nss, name, education_level_code, email, phone, website,
                address, village, district, city, province, postal_code, logo_url,
                principal_name, principal_nip, is_demo, is_active
         FROM schools WHERE id = ?1",
        params![session.school_id],
        |r| {
            Ok(School {
                id: r.get(0)?,
                npsn: r.get(1)?,
                nss: r.get(2)?,
                name: r.get(3)?,
                education_level_code: r.get(4)?,
                email: r.get(5)?,
                phone: r.get(6)?,
                website: r.get(7)?,
                address: r.get(8)?,
                village: r.get(9)?,
                district: r.get(10)?,
                city: r.get(11)?,
                province: r.get(12)?,
                postal_code: r.get(13)?,
                logo_url: r.get(14)?,
                principal_name: r.get(15)?,
                principal_nip: r.get(16)?,
                is_demo: r.get::<_, i64>(17)? != 0,
                is_active: r.get::<_, i64>(18)? != 0,
            })
        },
    )
    .map_err(AppError::from)
}

#[derive(Debug, Deserialize)]
pub struct UpdateSchoolPayload {
    pub npsn: Option<String>,
    pub nss: Option<String>,
    pub name: String,
    pub education_level_code: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub website: Option<String>,
    pub address: String,
    pub village: Option<String>,
    pub district: Option<String>,
    pub city: String,
    pub province: String,
    pub postal_code: Option<String>,
    pub principal_name: Option<String>,
    pub principal_nip: Option<String>,
}

#[tauri::command]
pub fn update_school_profile(
    state: State<'_, DbState>,
    payload: UpdateSchoolPayload,
) -> AppResult<School> {
    let session = state.require_session()?;
    if payload.name.trim().is_empty() || payload.address.trim().is_empty() {
        return Err(AppError::Validation("Nama dan alamat sekolah wajib diisi".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let now = now_iso();
    conn.execute(
        "UPDATE schools SET npsn = ?1, nss = ?2, name = ?3, education_level_code = ?4,
            email = ?5, phone = ?6, website = ?7, address = ?8, village = ?9,
            district = ?10, city = ?11, province = ?12, postal_code = ?13,
            principal_name = ?14, principal_nip = ?15, updated_at = ?16
         WHERE id = ?17",
        params![
            payload.npsn,
            payload.nss,
            payload.name.trim(),
            payload.education_level_code,
            payload.email,
            payload.phone,
            payload.website,
            payload.address.trim(),
            payload.village,
            payload.district,
            payload.city.trim(),
            payload.province.trim(),
            payload.postal_code,
            payload.principal_name,
            payload.principal_nip,
            now,
            session.school_id,
        ],
    )?;

    let outbox_payload = json!({
        "id": session.school_id,
        "npsn": payload.npsn,
        "nss": payload.nss,
        "name": payload.name.trim(),
        "education_level_code": payload.education_level_code,
        "email": payload.email,
        "phone": payload.phone,
        "website": payload.website,
        "address": payload.address.trim(),
        "village": payload.village,
        "district": payload.district,
        "city": payload.city.trim(),
        "province": payload.province.trim(),
        "postal_code": payload.postal_code,
        "principal_name": payload.principal_name,
        "principal_nip": payload.principal_nip,
        "updated_at": now,
    });
    enqueue_outbox(&conn, "schools", &session.school_id, "UPSERT", &outbox_payload)?;
    record_audit_log(
        &conn,
        Some(&session.school_id),
        Some(&session.user_id),
        "UPDATE",
        "schools",
        Some(&session.school_id),
        Some(&outbox_payload),
    )?;
    drop(conn);
    if let Ok(mut guard) = state.session.lock() {
        if let Some(ref mut sess) = *guard {
            sess.school_name = payload.name.trim().to_string();
            sess.education_level_code = payload.education_level_code;
        }
    }
    get_school_profile(state)
}

#[tauri::command]
pub fn list_academic_years(state: State<'_, DbState>) -> AppResult<Vec<AcademicYear>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, school_id, year_label, semester, start_date, end_date,
                midterm_report_date, final_report_date, is_active, is_midterm_locked, is_final_locked
         FROM academic_years WHERE school_id = ?1 ORDER BY year_label DESC, semester DESC",
    )?;
    let rows = stmt
        .query_map(params![session.school_id], |r| {
            Ok(AcademicYear {
                id: r.get(0)?,
                school_id: r.get(1)?,
                year_label: r.get(2)?,
                semester: r.get(3)?,
                start_date: r.get(4)?,
                end_date: r.get(5)?,
                midterm_report_date: r.get(6)?,
                final_report_date: r.get(7)?,
                is_active: r.get::<_, i64>(8)? != 0,
                is_midterm_locked: r.get::<_, i64>(9)? != 0,
                is_final_locked: r.get::<_, i64>(10)? != 0,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct AcademicYearInput {
    pub year_label: String,
    pub semester: i64,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub midterm_report_date: Option<String>,
    pub final_report_date: Option<String>,
    pub set_active: bool,
}

#[tauri::command]
pub fn create_academic_year(
    state: State<'_, DbState>,
    input: AcademicYearInput,
) -> AppResult<AcademicYear> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let id = new_uuid();
    let now = now_iso();
    if input.set_active {
        conn.execute(
            "UPDATE academic_years SET is_active = 0 WHERE school_id = ?1",
            params![session.school_id],
        )?;
    }
    conn.execute(
        "INSERT INTO academic_years (id, school_id, year_label, semester, start_date, end_date, midterm_report_date, final_report_date, is_active, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
        params![
            id,
            session.school_id,
            input.year_label.trim(),
            input.semester,
            input.start_date,
            input.end_date,
            input.midterm_report_date,
            input.final_report_date,
            if input.set_active { 1 } else { 0 },
            now,
        ],
    )?;
    let outbox = json!({
        "id": id,
        "school_id": session.school_id,
        "year_label": input.year_label.trim(),
        "semester": input.semester,
        "start_date": input.start_date,
        "end_date": input.end_date,
        "midterm_report_date": input.midterm_report_date,
        "final_report_date": input.final_report_date,
        "is_active": input.set_active,
        "updated_at": now,
    });
    enqueue_outbox(&conn, "academic_years", &id, "UPSERT", &outbox)?;
    Ok(AcademicYear {
        id,
        school_id: session.school_id,
        year_label: input.year_label,
        semester: input.semester,
        start_date: input.start_date,
        end_date: input.end_date,
        midterm_report_date: input.midterm_report_date,
        final_report_date: input.final_report_date,
        is_active: input.set_active,
        is_midterm_locked: false,
        is_final_locked: false,
    })
}

#[tauri::command]
pub fn set_active_academic_year(state: State<'_, DbState>, academic_year_id: String) -> AppResult<()> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let now = now_iso();
    conn.execute(
        "UPDATE academic_years SET is_active = 0, updated_at = ?1 WHERE school_id = ?2",
        params![now, session.school_id],
    )?;
    conn.execute(
        "UPDATE academic_years SET is_active = 1, updated_at = ?1 WHERE id = ?2 AND school_id = ?3",
        params![now, academic_year_id, session.school_id],
    )?;
    enqueue_outbox(
        &conn,
        "academic_years",
        &academic_year_id,
        "UPSERT",
        &json!({ "id": academic_year_id, "school_id": session.school_id, "is_active": true, "updated_at": now }),
    )?;
    Ok(())
}

#[tauri::command]
pub fn toggle_academic_year_lock(
    state: State<'_, DbState>,
    academic_year_id: String,
    lock_type: String,
    locked: bool,
) -> AppResult<()> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let col = match lock_type.as_str() {
        "midterm" => "is_midterm_locked",
        "final" => "is_final_locked",
        _ => return Err(AppError::Validation("lock_type tidak valid".into())),
    };
    let sql = format!(
        "UPDATE academic_years SET {} = ?1, updated_at = ?2 WHERE id = ?3 AND school_id = ?4",
        col
    );
    conn.execute(
        &sql,
        params![if locked { 1 } else { 0 }, now_iso(), academic_year_id, session.school_id],
    )?;
    record_audit_log(
        &conn,
        Some(&session.school_id),
        Some(&session.user_id),
        if locked { "LOCK" } else { "UNLOCK" },
        "academic_years",
        Some(&academic_year_id),
        Some(&json!({ "lock_type": lock_type, "locked": locked })),
    )?;
    Ok(())
}

#[tauri::command]
pub fn list_subjects(state: State<'_, DbState>) -> AppResult<Vec<Subject>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, school_id, code, name, short_name, subject_group, education_level_code, sort_order, is_active
         FROM subjects WHERE school_id = ?1 ORDER BY sort_order, name",
    )?;
    let rows = stmt
        .query_map(params![session.school_id], |r| {
            Ok(Subject {
                id: r.get(0)?,
                school_id: r.get(1)?,
                code: r.get(2)?,
                name: r.get(3)?,
                short_name: r.get(4)?,
                subject_group: r.get(5)?,
                education_level_code: r.get(6)?,
                sort_order: r.get(7)?,
                is_active: r.get::<_, i64>(8)? != 0,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct SubjectInput {
    pub id: Option<String>,
    pub code: String,
    pub name: String,
    pub short_name: Option<String>,
    pub subject_group: String,
    pub sort_order: i64,
    pub is_active: bool,
}

#[tauri::command]
pub fn upsert_subject(state: State<'_, DbState>, input: SubjectInput) -> AppResult<Subject> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let id = input.id.unwrap_or_else(new_uuid);
    let code = input.code.trim().to_uppercase();
    let name = input.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::Validation("Kode dan nama mapel wajib diisi".into()));
    }
    conn.execute(
        "INSERT INTO subjects (id, school_id, code, name, short_name, subject_group, education_level_code, sort_order, is_active)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET
            code = excluded.code, name = excluded.name, short_name = excluded.short_name,
            subject_group = excluded.subject_group, sort_order = excluded.sort_order, is_active = excluded.is_active",
        params![
            id,
            session.school_id,
            code,
            name,
            input.short_name,
            input.subject_group,
            session.education_level_code,
            input.sort_order,
            if input.is_active { 1 } else { 0 },
        ],
    )?;
    enqueue_outbox(
        &conn,
        "subjects",
        &id,
        "UPSERT",
        &json!({
            "id": id, "school_id": session.school_id, "code": code, "name": name,
            "short_name": input.short_name, "subject_group": input.subject_group,
            "education_level_code": session.education_level_code, "sort_order": input.sort_order,
            "is_active": input.is_active
        }),
    )?;
    Ok(Subject {
        id,
        school_id: session.school_id,
        code,
        name,
        short_name: input.short_name,
        subject_group: input.subject_group,
        education_level_code: session.education_level_code,
        sort_order: input.sort_order,
        is_active: input.is_active,
    })
}

#[tauri::command]
pub fn list_regulation_versions(state: State<'_, DbState>) -> AppResult<Vec<RegulationVersion>> {
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, code, title, issuing_body, effective_date, scope_note, is_active
         FROM regulation_versions ORDER BY effective_date DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(RegulationVersion {
                id: r.get(0)?,
                code: r.get(1)?,
                title: r.get(2)?,
                issuing_body: r.get(3)?,
                effective_date: r.get(4)?,
                scope_note: r.get(5)?,
                is_active: r.get::<_, i64>(6)? != 0,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn list_capaian_pembelajaran(
    state: State<'_, DbState>,
    phase_code: Option<String>,
    education_level_code: Option<String>,
) -> AppResult<Vec<CapaianPembelajaran>> {
    let session = state.require_session()?;
    let edu = education_level_code.unwrap_or(session.education_level_code);
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT cp.id, cp.regulation_version_id, rv.code, cp.education_level_code, cp.phase_code,
                cp.subject_code, cp.subject_name, cp.element_name, cp.cp_code, cp.description, cp.sort_order
         FROM capaian_pembelajaran cp
         JOIN regulation_versions rv ON rv.id = cp.regulation_version_id
         WHERE cp.education_level_code = ?1
           AND (?2 IS NULL OR cp.phase_code = ?2)
         ORDER BY cp.sort_order, cp.cp_code",
    )?;
    let rows = stmt
        .query_map(params![edu, phase_code], |r| {
            Ok(CapaianPembelajaran {
                id: r.get(0)?,
                regulation_version_id: r.get(1)?,
                regulation_code: r.get(2)?,
                education_level_code: r.get(3)?,
                phase_code: r.get(4)?,
                subject_code: r.get(5)?,
                subject_name: r.get(6)?,
                element_name: r.get(7)?,
                cp_code: r.get(8)?,
                description: r.get(9)?,
                sort_order: r.get(10)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn list_tujuan_pembelajaran(
    state: State<'_, DbState>,
    academic_year_id: String,
    subject_id: Option<String>,
    grade_level_id: Option<i64>,
) -> AppResult<Vec<TujuanPembelajaran>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT tp.id, tp.school_id, tp.academic_year_id, tp.subject_id, sb.name,
                tp.grade_level_id, gl.label, tp.cp_id, tp.tp_code, tp.description,
                tp.target_semester, tp.is_active
         FROM tujuan_pembelajaran tp
         JOIN subjects sb ON sb.id = tp.subject_id
         JOIN grade_levels gl ON gl.id = tp.grade_level_id
         WHERE tp.school_id = ?1 AND tp.academic_year_id = ?2
           AND (?3 IS NULL OR tp.subject_id = ?3)
           AND (?4 IS NULL OR tp.grade_level_id = ?4)
         ORDER BY sb.sort_order, tp.tp_code",
    )?;
    let rows = stmt
        .query_map(
            params![session.school_id, academic_year_id, subject_id, grade_level_id],
            |r| {
                Ok(TujuanPembelajaran {
                    id: r.get(0)?,
                    school_id: r.get(1)?,
                    academic_year_id: r.get(2)?,
                    subject_id: r.get(3)?,
                    subject_name: r.get(4)?,
                    grade_level_id: r.get(5)?,
                    grade_label: r.get(6)?,
                    cp_id: r.get(7)?,
                    tp_code: r.get(8)?,
                    description: r.get(9)?,
                    target_semester: r.get(10)?,
                    is_active: r.get::<_, i64>(11)? != 0,
                })
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct TpInput {
    pub id: Option<String>,
    pub academic_year_id: String,
    pub subject_id: String,
    pub grade_level_id: i64,
    pub cp_id: Option<String>,
    pub tp_code: String,
    pub description: String,
    pub target_semester: i64,
}

#[tauri::command]
pub fn upsert_tujuan_pembelajaran(
    state: State<'_, DbState>,
    input: TpInput,
) -> AppResult<TujuanPembelajaran> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let id = input.id.unwrap_or_else(new_uuid);
    let now = now_iso();
    if input.tp_code.trim().is_empty() || input.description.trim().is_empty() {
        return Err(AppError::Validation("Kode TP dan deskripsi wajib diisi".into()));
    }
    conn.execute(
        "INSERT INTO tujuan_pembelajaran
         (id, school_id, academic_year_id, subject_id, grade_level_id, cp_id, tp_code, description, target_semester, created_by_user_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
         ON CONFLICT(id) DO UPDATE SET
            subject_id = excluded.subject_id, grade_level_id = excluded.grade_level_id,
            cp_id = excluded.cp_id, tp_code = excluded.tp_code, description = excluded.description,
            target_semester = excluded.target_semester, updated_at = excluded.updated_at",
        params![
            id,
            session.school_id,
            input.academic_year_id,
            input.subject_id,
            input.grade_level_id,
            input.cp_id,
            input.tp_code.trim(),
            input.description.trim(),
            input.target_semester,
            session.user_id,
            now,
        ],
    )?;
    enqueue_outbox(
        &conn,
        "tujuan_pembelajaran",
        &id,
        "UPSERT",
        &json!({
            "id": id, "school_id": session.school_id, "academic_year_id": input.academic_year_id,
            "subject_id": input.subject_id, "grade_level_id": input.grade_level_id,
            "cp_id": input.cp_id, "tp_code": input.tp_code.trim(),
            "description": input.description.trim(), "target_semester": input.target_semester,
            "updated_at": now
        }),
    )?;
    Ok(TujuanPembelajaran {
        id,
        school_id: session.school_id,
        academic_year_id: input.academic_year_id,
        subject_id: input.subject_id,
        subject_name: None,
        grade_level_id: input.grade_level_id,
        grade_label: None,
        cp_id: input.cp_id,
        tp_code: input.tp_code,
        description: input.description,
        target_semester: input.target_semester,
        is_active: true,
    })
}

#[tauri::command]
pub fn delete_tujuan_pembelajaran(state: State<'_, DbState>, tp_id: String) -> AppResult<()> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    conn.execute(
        "DELETE FROM tujuan_pembelajaran WHERE id = ?1 AND school_id = ?2",
        params![tp_id, session.school_id],
    )?;
    enqueue_outbox(
        &conn,
        "tujuan_pembelajaran",
        &tp_id,
        "DELETE",
        &json!({ "id": tp_id }),
    )?;
    Ok(())
}

#[tauri::command]
pub fn list_staff_members(state: State<'_, DbState>) -> AppResult<Vec<StaffMember>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT u.id, u.username, u.email, u.full_name, u.nip, u.nuptk, u.phone, sm.role, sm.is_active
         FROM users u
         JOIN school_memberships sm ON sm.user_id = u.id
         WHERE sm.school_id = ?1
         ORDER BY u.full_name",
    )?;
    let rows = stmt
        .query_map(params![session.school_id], |r| {
            Ok(StaffMember {
                user_id: r.get(0)?,
                username: r.get(1)?,
                email: r.get(2)?,
                full_name: r.get(3)?,
                nip: r.get(4)?,
                nuptk: r.get(5)?,
                phone: r.get(6)?,
                role: r.get(7)?,
                is_active: r.get::<_, i64>(8)? != 0,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct StaffInput {
    pub username: String,
    pub email: String,
    pub password: String,
    pub full_name: String,
    pub nip: Option<String>,
    pub nuptk: Option<String>,
    pub phone: Option<String>,
    pub role: String,
}

#[tauri::command]
pub fn create_staff_member(state: State<'_, DbState>, input: StaffInput) -> AppResult<StaffMember> {
    let session = state.require_session()?;
    if input.full_name.trim().is_empty() || input.email.trim().is_empty() || input.password.is_empty() {
        return Err(AppError::Validation("Nama, email, dan password wajib diisi".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let user_id = new_uuid();
    let membership_id = new_uuid();
    let hash = hash_password(&input.password)?;
    let now = now_iso();

    conn.execute(
        "INSERT INTO users (id, username, email, password_hash, full_name, nip, nuptk, phone, is_active, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?9)",
        params![
            user_id,
            input.username.trim(),
            input.email.trim(),
            hash,
            input.full_name.trim(),
            input.nip,
            input.nuptk,
            input.phone,
            now,
        ],
    )?;
    conn.execute(
        "INSERT INTO school_memberships (id, school_id, user_id, role, is_active, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)",
        params![membership_id, session.school_id, user_id, input.role, now],
    )?;
    enqueue_outbox(
        &conn,
        "users",
        &user_id,
        "UPSERT",
        &json!({
            "id": user_id, "email": input.email.trim(), "password_hash": hash,
            "full_name": input.full_name.trim(), "nip": input.nip, "nuptk": input.nuptk,
            "phone": input.phone, "is_active": true, "updated_at": now
        }),
    )?;
    enqueue_outbox(
        &conn,
        "school_memberships",
        &membership_id,
        "UPSERT",
        &json!({
            "id": membership_id, "school_id": session.school_id, "user_id": user_id,
            "role": input.role, "is_active": true, "updated_at": now
        }),
    )?;
    Ok(StaffMember {
        user_id,
        username: Some(input.username),
        email: input.email,
        full_name: input.full_name,
        nip: input.nip,
        nuptk: input.nuptk,
        phone: input.phone,
        role: input.role,
        is_active: true,
    })
}

#[tauri::command]
pub fn list_class_groups(
    state: State<'_, DbState>,
    academic_year_id: String,
) -> AppResult<Vec<ClassGroup>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT cg.id, cg.school_id, cg.academic_year_id, cg.grade_level_id, gl.label, gl.phase_code,
                cg.name, cg.homeroom_teacher_id, u.full_name, COALESCE(cg.capacity, 36),
                (SELECT COUNT(*) FROM student_enrollments se WHERE se.class_group_id = cg.id) AS student_count
         FROM class_groups cg
         JOIN grade_levels gl ON gl.id = cg.grade_level_id
         LEFT JOIN users u ON u.id = cg.homeroom_teacher_id
         WHERE cg.school_id = ?1 AND cg.academic_year_id = ?2
         ORDER BY gl.grade_number, cg.name",
    )?;
    let rows = stmt
        .query_map(params![session.school_id, academic_year_id], |r| {
            Ok(ClassGroup {
                id: r.get(0)?,
                school_id: r.get(1)?,
                academic_year_id: r.get(2)?,
                grade_level_id: r.get(3)?,
                grade_label: r.get(4)?,
                phase_code: r.get(5)?,
                name: r.get(6)?,
                homeroom_teacher_id: r.get(7)?,
                homeroom_teacher_name: r.get(8)?,
                capacity: r.get(9)?,
                student_count: r.get(10)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct ClassGroupInput {
    pub id: Option<String>,
    pub academic_year_id: String,
    pub grade_level_id: i64,
    pub name: String,
    pub homeroom_teacher_id: Option<String>,
    pub capacity: i64,
}

#[tauri::command]
pub fn upsert_class_group(state: State<'_, DbState>, input: ClassGroupInput) -> AppResult<ClassGroup> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let id = input.id.unwrap_or_else(new_uuid);
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::Validation("Nama rombel wajib diisi".into()));
    }
    conn.execute(
        "INSERT INTO class_groups (id, school_id, academic_year_id, grade_level_id, name, homeroom_teacher_id, capacity)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
            grade_level_id = excluded.grade_level_id, name = excluded.name,
            homeroom_teacher_id = excluded.homeroom_teacher_id, capacity = excluded.capacity",
        params![
            id,
            session.school_id,
            input.academic_year_id,
            input.grade_level_id,
            name,
            input.homeroom_teacher_id,
            input.capacity,
        ],
    )?;
    enqueue_outbox(
        &conn,
        "class_groups",
        &id,
        "UPSERT",
        &json!({
            "id": id, "school_id": session.school_id, "academic_year_id": input.academic_year_id,
            "grade_level_id": input.grade_level_id, "name": name,
            "homeroom_teacher_id": input.homeroom_teacher_id, "capacity": input.capacity
        }),
    )?;
    Ok(ClassGroup {
        id,
        school_id: session.school_id,
        academic_year_id: input.academic_year_id,
        grade_level_id: input.grade_level_id,
        grade_label: None,
        phase_code: None,
        name,
        homeroom_teacher_id: input.homeroom_teacher_id,
        homeroom_teacher_name: None,
        capacity: input.capacity,
        student_count: 0,
    })
}

#[tauri::command]
pub fn list_students(
    state: State<'_, DbState>,
    academic_year_id: String,
    class_group_id: Option<String>,
) -> AppResult<Vec<Student>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT st.id, st.school_id, st.nis, st.nisn, st.nik, st.full_name, st.gender,
                st.birth_place, st.birth_date, st.religion, st.family_status, st.child_order,
                st.address, st.phone, st.previous_school, st.accepted_date, st.accepted_grade,
                st.father_name, st.father_job, st.mother_name, st.mother_job,
                st.guardian_name, st.guardian_job, st.guardian_phone, st.parent_address, st.status,
                se.id, se.class_group_id, cg.name, se.attendance_number
         FROM students st
         LEFT JOIN student_enrollments se
                ON se.student_id = st.id AND se.academic_year_id = ?2
         LEFT JOIN class_groups cg ON cg.id = se.class_group_id
         WHERE st.school_id = ?1
           AND (?3 IS NULL OR se.class_group_id = ?3)
         ORDER BY cg.name, se.attendance_number, st.full_name",
    )?;
    let rows = stmt
        .query_map(
            params![session.school_id, academic_year_id, class_group_id],
            |r| {
                Ok(Student {
                    id: r.get(0)?,
                    school_id: r.get(1)?,
                    nis: r.get(2)?,
                    nisn: r.get(3)?,
                    nik: r.get(4)?,
                    full_name: r.get(5)?,
                    gender: r.get(6)?,
                    birth_place: r.get(7)?,
                    birth_date: r.get(8)?,
                    religion: r.get(9)?,
                    family_status: r.get(10)?,
                    child_order: r.get(11)?,
                    address: r.get(12)?,
                    phone: r.get(13)?,
                    previous_school: r.get(14)?,
                    accepted_date: r.get(15)?,
                    accepted_grade: r.get(16)?,
                    father_name: r.get(17)?,
                    father_job: r.get(18)?,
                    mother_name: r.get(19)?,
                    mother_job: r.get(20)?,
                    guardian_name: r.get(21)?,
                    guardian_job: r.get(22)?,
                    guardian_phone: r.get(23)?,
                    parent_address: r.get(24)?,
                    status: r.get(25)?,
                    enrollment_id: r.get(26)?,
                    class_group_id: r.get(27)?,
                    class_name: r.get(28)?,
                    attendance_number: r.get(29)?,
                })
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct StudentUpsertInput {
    pub id: Option<String>,
    pub academic_year_id: String,
    pub class_group_id: Option<String>,
    pub attendance_number: Option<i64>,
    pub nis: Option<String>,
    pub nisn: Option<String>,
    pub nik: Option<String>,
    pub full_name: String,
    pub gender: String,
    pub birth_place: Option<String>,
    pub birth_date: Option<String>,
    pub religion: Option<String>,
    pub address: Option<String>,
    pub father_name: Option<String>,
    pub mother_name: Option<String>,
    pub guardian_phone: Option<String>,
}

#[tauri::command]
pub fn upsert_student(state: State<'_, DbState>, input: StudentUpsertInput) -> AppResult<Student> {
    let session = state.require_session()?;
    if input.full_name.trim().is_empty() {
        return Err(AppError::Validation("Nama lengkap siswa wajib diisi".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let student_id = input.id.unwrap_or_else(new_uuid);
    let now = now_iso();
    let full_name = input.full_name.trim().to_string();
    let nis = input.nis.filter(|s| !s.trim().is_empty());
    let nisn = input.nisn.filter(|s| !s.trim().is_empty());

    conn.execute(
        "INSERT INTO students
         (id, school_id, nis, nisn, nik, full_name, gender, birth_place, birth_date, religion, address, father_name, mother_name, guardian_phone, status, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 'AKTIF', ?15, ?15)
         ON CONFLICT(id) DO UPDATE SET
            nis = excluded.nis, nisn = excluded.nisn, nik = excluded.nik, full_name = excluded.full_name,
            gender = excluded.gender, birth_place = excluded.birth_place, birth_date = excluded.birth_date,
            religion = excluded.religion, address = excluded.address, father_name = excluded.father_name,
            mother_name = excluded.mother_name, guardian_phone = excluded.guardian_phone, updated_at = excluded.updated_at",
        params![
            student_id,
            session.school_id,
            nis,
            nisn,
            input.nik,
            full_name,
            input.gender,
            input.birth_place,
            input.birth_date,
            input.religion,
            input.address,
            input.father_name,
            input.mother_name,
            input.guardian_phone,
            now,
        ],
    )?;

    enqueue_outbox(
        &conn,
        "students",
        &student_id,
        "UPSERT",
        &json!({
            "id": student_id, "school_id": session.school_id, "nis": nis, "nisn": nisn,
            "nik": input.nik, "full_name": full_name, "gender": input.gender,
            "birth_place": input.birth_place, "birth_date": input.birth_date,
            "religion": input.religion, "address": input.address,
            "father_name": input.father_name, "mother_name": input.mother_name,
            "guardian_phone": input.guardian_phone, "status": "AKTIF", "updated_at": now
        }),
    )?;

    let mut enrollment_id: Option<String> = None;
    if let Some(ref cg_id) = input.class_group_id {
        if !cg_id.trim().is_empty() {
            let existing: Option<String> = conn
                .query_row(
                    "SELECT id FROM student_enrollments WHERE academic_year_id = ?1 AND student_id = ?2",
                    params![input.academic_year_id, student_id],
                    |r| r.get(0),
                )
                .ok();
            let enr_id = existing.unwrap_or_else(new_uuid);
            conn.execute(
                "INSERT INTO student_enrollments (id, school_id, academic_year_id, class_group_id, student_id, attendance_number, enrollment_status)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'AKTIF')
                 ON CONFLICT(academic_year_id, student_id) DO UPDATE SET
                    class_group_id = excluded.class_group_id,
                    attendance_number = excluded.attendance_number",
                params![
                    enr_id,
                    session.school_id,
                    input.academic_year_id,
                    cg_id,
                    student_id,
                    input.attendance_number,
                ],
            )?;
            enqueue_outbox(
                &conn,
                "student_enrollments",
                &enr_id,
                "UPSERT",
                &json!({
                    "id": enr_id, "school_id": session.school_id,
                    "academic_year_id": input.academic_year_id, "class_group_id": cg_id,
                    "student_id": student_id, "attendance_number": input.attendance_number,
                    "enrollment_status": "AKTIF"
                }),
            )?;
            enrollment_id = Some(enr_id);
        }
    }

    Ok(Student {
        id: student_id,
        school_id: session.school_id,
        nis,
        nisn,
        nik: input.nik,
        full_name,
        gender: input.gender,
        birth_place: input.birth_place,
        birth_date: input.birth_date,
        religion: input.religion,
        family_status: None,
        child_order: None,
        address: input.address,
        phone: None,
        previous_school: None,
        accepted_date: None,
        accepted_grade: None,
        father_name: input.father_name,
        father_job: None,
        mother_name: input.mother_name,
        mother_job: None,
        guardian_name: None,
        guardian_job: None,
        guardian_phone: input.guardian_phone,
        parent_address: None,
        status: "AKTIF".into(),
        enrollment_id,
        class_group_id: input.class_group_id,
        class_name: None,
        attendance_number: input.attendance_number,
    })
}

#[tauri::command]
pub fn delete_student(state: State<'_, DbState>, student_id: String) -> AppResult<()> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    conn.execute(
        "DELETE FROM students WHERE id = ?1 AND school_id = ?2",
        params![student_id, session.school_id],
    )?;
    enqueue_outbox(&conn, "students", &student_id, "DELETE", &json!({ "id": student_id }))?;
    Ok(())
}
