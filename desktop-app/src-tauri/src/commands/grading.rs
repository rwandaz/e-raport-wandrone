use crate::db::{enqueue_outbox, new_uuid, now_iso, record_audit_log, DbState};
use crate::error::{AppError, AppResult};
use crate::models::{
    AttendanceAndNoteRow, Extracurricular, P5AssessmentRow, P5Dimension, P5Project,
    StudentExtracurricularRow, SubjectGradeRow,
};
use rusqlite::params;
use serde::Deserialize;
use serde_json::json;
use tauri::State;

pub fn compute_predicate(score: f64) -> &'static str {
    if score >= 90.0 {
        "A"
    } else if score >= 80.0 {
        "B"
    } else if score >= 70.0 {
        "C"
    } else {
        "D"
    }
}

pub fn generate_auto_description(
    student_name: &str,
    highest_tp_desc: Option<&str>,
    lowest_tp_desc: Option<&str>,
    score: f64,
) -> String {
    let first_name = student_name.split_whitespace().next().unwrap_or(student_name);
    let level_phrase = if score >= 90.0 {
        "sangat baik"
    } else if score >= 80.0 {
        "baik"
    } else if score >= 70.0 {
        "cukup baik"
    } else {
        "perlu penguatan"
    };

    match (highest_tp_desc, lowest_tp_desc) {
        (Some(high), Some(low)) if high != low => format!(
            "Ananda {} menunjukkan penguasaan {} dalam {}. Perlu bimbingan lebih lanjut dalam {}.",
            first_name,
            level_phrase,
            high.trim_end_matches('.'),
            low.trim_end_matches('.')
        ),
        (Some(high), _) => format!(
            "Ananda {} menunjukkan penguasaan {} dalam {}.",
            first_name,
            level_phrase,
            high.trim_end_matches('.')
        ),
        _ => format!(
            "Ananda {} menunjukkan capaian {} pada mata pelajaran ini di semester berjalan.",
            first_name, level_phrase
        ),
    }
}

fn check_period_unlocked(
    conn: &rusqlite::Connection,
    academic_year_id: &str,
    period_type: &str,
) -> AppResult<()> {
    let (mid_locked, fin_locked): (i64, i64) = conn.query_row(
        "SELECT is_midterm_locked, is_final_locked FROM academic_years WHERE id = ?1",
        params![academic_year_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if period_type == "TENGAH_SEMESTER" && mid_locked != 0 {
        return Err(AppError::Validation(
            "Periode Rapor Tengah Semester sudah dikunci".into(),
        ));
    }
    if period_type == "AKHIR_SEMESTER" && fin_locked != 0 {
        return Err(AppError::Validation(
            "Periode Rapor Akhir Semester sudah dikunci".into(),
        ));
    }
    Ok(())
}

#[tauri::command]
pub fn list_subject_grades(
    state: State<'_, DbState>,
    academic_year_id: String,
    class_group_id: String,
    subject_id: String,
    period_type: String,
) -> AppResult<Vec<SubjectGradeRow>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT se.id, se.attendance_number, st.nis, st.nisn, st.full_name,
                sss.id, sss.final_score, sss.predicate, sss.highest_tp_id, sss.lowest_tp_id,
                sss.auto_description, sss.final_description, COALESCE(sss.is_manual_override, 0)
         FROM student_enrollments se
         JOIN students st ON st.id = se.student_id
         LEFT JOIN student_subject_summaries sss
                ON sss.student_enrollment_id = se.id
               AND sss.subject_id = ?4
               AND sss.period_type = ?5
         WHERE se.school_id = ?1 AND se.academic_year_id = ?2 AND se.class_group_id = ?3
         ORDER BY se.attendance_number, st.full_name",
    )?;
    let rows = stmt
        .query_map(
            params![
                session.school_id,
                academic_year_id,
                class_group_id,
                subject_id,
                period_type
            ],
            |r| {
                Ok(SubjectGradeRow {
                    student_enrollment_id: r.get(0)?,
                    attendance_number: r.get(1)?,
                    nis: r.get(2)?,
                    nisn: r.get(3)?,
                    student_name: r.get(4)?,
                    summary_id: r.get(5)?,
                    final_score: r.get(6)?,
                    predicate: r.get(7)?,
                    highest_tp_id: r.get(8)?,
                    lowest_tp_id: r.get(9)?,
                    auto_description: r.get(10)?,
                    final_description: r.get(11)?,
                    is_manual_override: r.get::<_, i64>(12)? != 0,
                })
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct SubjectGradeInput {
    pub student_enrollment_id: String,
    pub final_score: Option<f64>,
    pub highest_tp_id: Option<String>,
    pub lowest_tp_id: Option<String>,
    pub final_description: Option<String>,
    pub is_manual_override: bool,
}

#[tauri::command]
pub fn save_subject_grades(
    state: State<'_, DbState>,
    academic_year_id: String,
    subject_id: String,
    period_type: String,
    rows: Vec<SubjectGradeInput>,
) -> AppResult<usize> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    check_period_unlocked(&conn, &academic_year_id, &period_type)?;

    let mut saved = 0usize;
    let now = now_iso();
    for row in rows {
        let Some(score) = row.final_score else {
            continue;
        };
        if !(0.0..=100.0).contains(&score) {
            return Err(AppError::Validation(
                "Nilai harus berada pada rentang 0 sampai 100".into(),
            ));
        }

        let student_name: String = conn.query_row(
            "SELECT st.full_name FROM student_enrollments se
             JOIN students st ON st.id = se.student_id
             WHERE se.id = ?1 AND se.school_id = ?2",
            params![row.student_enrollment_id, session.school_id],
            |r| r.get(0),
        )?;

        let high_desc: Option<String> = row
            .highest_tp_id
            .as_ref()
            .and_then(|id| {
                conn.query_row(
                    "SELECT description FROM tujuan_pembelajaran WHERE id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .ok()
            });
        let low_desc: Option<String> = row
            .lowest_tp_id
            .as_ref()
            .and_then(|id| {
                conn.query_row(
                    "SELECT description FROM tujuan_pembelajaran WHERE id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .ok()
            });

        let auto_desc = generate_auto_description(
            &student_name,
            high_desc.as_deref(),
            low_desc.as_deref(),
            score,
        );
        let final_desc = if row.is_manual_override {
            row.final_description
                .clone()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| auto_desc.clone())
        } else {
            auto_desc.clone()
        };
        let predicate = compute_predicate(score).to_string();

        let existing_id: Option<String> = conn
            .query_row(
                "SELECT id FROM student_subject_summaries
                 WHERE student_enrollment_id = ?1 AND subject_id = ?2 AND period_type = ?3",
                params![row.student_enrollment_id, subject_id, period_type],
                |r| r.get(0),
            )
            .ok();
        let id = existing_id.unwrap_or_else(new_uuid);

        conn.execute(
            "INSERT INTO student_subject_summaries
             (id, school_id, academic_year_id, student_enrollment_id, subject_id, period_type,
              final_score, predicate, highest_tp_id, lowest_tp_id, auto_description, final_description,
              is_manual_override, updated_by_user_id, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
             ON CONFLICT(student_enrollment_id, subject_id, period_type) DO UPDATE SET
                final_score = excluded.final_score,
                predicate = excluded.predicate,
                highest_tp_id = excluded.highest_tp_id,
                lowest_tp_id = excluded.lowest_tp_id,
                auto_description = excluded.auto_description,
                final_description = excluded.final_description,
                is_manual_override = excluded.is_manual_override,
                updated_by_user_id = excluded.updated_by_user_id,
                updated_at = excluded.updated_at",
            params![
                id,
                session.school_id,
                academic_year_id,
                row.student_enrollment_id,
                subject_id,
                period_type,
                score,
                predicate,
                row.highest_tp_id,
                row.lowest_tp_id,
                auto_desc,
                final_desc,
                if row.is_manual_override { 1 } else { 0 },
                session.user_id,
                now,
            ],
        )?;

        enqueue_outbox(
            &conn,
            "student_subject_summaries",
            &id,
            "UPSERT",
            &json!({
                "id": id,
                "school_id": session.school_id,
                "academic_year_id": academic_year_id,
                "student_enrollment_id": row.student_enrollment_id,
                "subject_id": subject_id,
                "period_type": period_type,
                "final_score": score,
                "predicate": predicate,
                "highest_tp_id": row.highest_tp_id,
                "lowest_tp_id": row.lowest_tp_id,
                "auto_description": auto_desc,
                "final_description": final_desc,
                "is_manual_override": row.is_manual_override,
                "updated_by_user_id": session.user_id,
                "updated_at": now,
            }),
        )?;
        saved += 1;
    }

    if saved > 0 {
        record_audit_log(
            &conn,
            Some(&session.school_id),
            Some(&session.user_id),
            "UPDATE",
            "student_subject_summaries",
            None,
            Some(&json!({ "subject_id": subject_id, "period_type": period_type, "count": saved })),
        )?;
    }

    Ok(saved)
}

#[tauri::command]
pub fn list_p5_dimensions(state: State<'_, DbState>) -> AppResult<Vec<P5Dimension>> {
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, code, dimension_name, element_name, sub_element_name, phase_code, target_description
         FROM p5_dimensions ORDER BY code",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(P5Dimension {
                id: r.get(0)?,
                code: r.get(1)?,
                dimension_name: r.get(2)?,
                element_name: r.get(3)?,
                sub_element_name: r.get(4)?,
                phase_code: r.get(5)?,
                target_description: r.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn list_p5_projects(
    state: State<'_, DbState>,
    academic_year_id: String,
) -> AppResult<Vec<P5Project>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT p.id, p.school_id, p.academic_year_id, p.grade_level_id, gl.label,
                p.theme_name, p.project_title, p.description
         FROM p5_projects p
         JOIN grade_levels gl ON gl.id = p.grade_level_id
         WHERE p.school_id = ?1 AND p.academic_year_id = ?2
         ORDER BY p.created_at DESC",
    )?;
    let mut projects = stmt
        .query_map(params![session.school_id, academic_year_id], |r| {
            Ok(P5Project {
                id: r.get(0)?,
                school_id: r.get(1)?,
                academic_year_id: r.get(2)?,
                grade_level_id: r.get(3)?,
                grade_label: r.get(4)?,
                theme_name: r.get(5)?,
                project_title: r.get(6)?,
                description: r.get(7)?,
                target_dimension_ids: Vec::new(),
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    for proj in &mut projects {
        let mut t_stmt = conn.prepare(
            "SELECT p5_dimension_id FROM p5_project_targets WHERE p5_project_id = ?1",
        )?;
        proj.target_dimension_ids = t_stmt
            .query_map(params![proj.id], |r| r.get(0))?
            .collect::<Result<Vec<_>, _>>()?;
    }
    Ok(projects)
}

#[derive(Debug, Deserialize)]
pub struct P5ProjectInput {
    pub academic_year_id: String,
    pub grade_level_id: i64,
    pub theme_name: String,
    pub project_title: String,
    pub description: Option<String>,
    pub target_dimension_ids: Vec<String>,
}

#[tauri::command]
pub fn create_p5_project(state: State<'_, DbState>, input: P5ProjectInput) -> AppResult<P5Project> {
    let session = state.require_session()?;
    if input.project_title.trim().is_empty() || input.target_dimension_ids.is_empty() {
        return Err(AppError::Validation(
            "Judul projek dan minimal 1 dimensi P5 wajib diisi".into(),
        ));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let id = new_uuid();
    let now = now_iso();
    conn.execute(
        "INSERT INTO p5_projects (id, school_id, academic_year_id, grade_level_id, theme_name, project_title, description, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            id,
            session.school_id,
            input.academic_year_id,
            input.grade_level_id,
            input.theme_name.trim(),
            input.project_title.trim(),
            input.description,
            now,
        ],
    )?;
    enqueue_outbox(
        &conn,
        "p5_projects",
        &id,
        "UPSERT",
        &json!({
            "id": id, "school_id": session.school_id, "academic_year_id": input.academic_year_id,
            "grade_level_id": input.grade_level_id, "theme_name": input.theme_name.trim(),
            "project_title": input.project_title.trim(), "description": input.description
        }),
    )?;

    for dim_id in &input.target_dimension_ids {
        let tid = new_uuid();
        conn.execute(
            "INSERT INTO p5_project_targets (id, p5_project_id, p5_dimension_id) VALUES (?1, ?2, ?3)",
            params![tid, id, dim_id],
        )?;
        enqueue_outbox(
            &conn,
            "p5_project_targets",
            &tid,
            "UPSERT",
            &json!({ "id": tid, "p5_project_id": id, "p5_dimension_id": dim_id }),
        )?;
    }

    Ok(P5Project {
        id,
        school_id: session.school_id,
        academic_year_id: input.academic_year_id,
        grade_level_id: input.grade_level_id,
        grade_label: None,
        theme_name: input.theme_name,
        project_title: input.project_title,
        description: input.description,
        target_dimension_ids: input.target_dimension_ids,
    })
}

#[tauri::command]
pub fn list_p5_assessments(
    state: State<'_, DbState>,
    class_group_id: String,
    p5_project_id: String,
) -> AppResult<Vec<P5AssessmentRow>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT se.id, st.full_name, st.nis, pt.p5_project_id, pd.id, pd.dimension_name,
                COALESCE(psa.achievement_level, 'BSH'), psa.process_note
         FROM student_enrollments se
         JOIN students st ON st.id = se.student_id
         JOIN p5_project_targets pt ON pt.p5_project_id = ?3
         JOIN p5_dimensions pd ON pd.id = pt.p5_dimension_id
         LEFT JOIN p5_student_assessments psa
                ON psa.student_enrollment_id = se.id
               AND psa.p5_project_id = pt.p5_project_id
               AND psa.p5_dimension_id = pd.id
         WHERE se.school_id = ?1 AND se.class_group_id = ?2
         ORDER BY se.attendance_number, st.full_name, pd.code",
    )?;
    let rows = stmt
        .query_map(
            params![session.school_id, class_group_id, p5_project_id],
            |r| {
                Ok(P5AssessmentRow {
                    student_enrollment_id: r.get(0)?,
                    student_name: r.get(1)?,
                    nis: r.get(2)?,
                    p5_project_id: r.get(3)?,
                    p5_dimension_id: r.get(4)?,
                    dimension_name: r.get(5)?,
                    achievement_level: r.get(6)?,
                    process_note: r.get(7)?,
                })
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct P5AssessmentInput {
    pub student_enrollment_id: String,
    pub p5_project_id: String,
    pub p5_dimension_id: String,
    pub achievement_level: String,
    pub process_note: Option<String>,
}

#[tauri::command]
pub fn save_p5_assessments(
    state: State<'_, DbState>,
    rows: Vec<P5AssessmentInput>,
) -> AppResult<usize> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let now = now_iso();
    let mut count = 0usize;
    for r in rows {
        let existing_id: Option<String> = conn
            .query_row(
                "SELECT id FROM p5_student_assessments
                 WHERE student_enrollment_id = ?1 AND p5_project_id = ?2 AND p5_dimension_id = ?3",
                params![r.student_enrollment_id, r.p5_project_id, r.p5_dimension_id],
                |row| row.get(0),
            )
            .ok();
        let id = existing_id.unwrap_or_else(new_uuid);
        conn.execute(
            "INSERT INTO p5_student_assessments
             (id, school_id, student_enrollment_id, p5_project_id, p5_dimension_id, achievement_level, process_note, updated_by_user_id, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(student_enrollment_id, p5_project_id, p5_dimension_id) DO UPDATE SET
                achievement_level = excluded.achievement_level,
                process_note = excluded.process_note,
                updated_by_user_id = excluded.updated_by_user_id,
                updated_at = excluded.updated_at",
            params![
                id,
                session.school_id,
                r.student_enrollment_id,
                r.p5_project_id,
                r.p5_dimension_id,
                r.achievement_level,
                r.process_note,
                session.user_id,
                now,
            ],
        )?;
        enqueue_outbox(
            &conn,
            "p5_student_assessments",
            &id,
            "UPSERT",
            &json!({
                "id": id, "school_id": session.school_id,
                "student_enrollment_id": r.student_enrollment_id,
                "p5_project_id": r.p5_project_id, "p5_dimension_id": r.p5_dimension_id,
                "achievement_level": r.achievement_level, "process_note": r.process_note,
                "updated_by_user_id": session.user_id, "updated_at": now
            }),
        )?;
        count += 1;
    }
    Ok(count)
}

#[tauri::command]
pub fn list_extracurriculars(state: State<'_, DbState>) -> AppResult<Vec<Extracurricular>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT id, school_id, name, coach_user_id, is_active FROM extracurriculars
         WHERE school_id = ?1 ORDER BY name",
    )?;
    let rows = stmt
        .query_map(params![session.school_id], |r| {
            Ok(Extracurricular {
                id: r.get(0)?,
                school_id: r.get(1)?,
                name: r.get(2)?,
                coach_user_id: r.get(3)?,
                is_active: r.get::<_, i64>(4)? != 0,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn create_extracurricular(state: State<'_, DbState>, name: String) -> AppResult<Extracurricular> {
    let session = state.require_session()?;
    let trimmed = name.trim().to_string();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Nama ekstrakurikuler wajib diisi".into()));
    }
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let id = new_uuid();
    conn.execute(
        "INSERT INTO extracurriculars (id, school_id, name, is_active) VALUES (?1, ?2, ?3, 1)",
        params![id, session.school_id, trimmed],
    )?;
    enqueue_outbox(
        &conn,
        "extracurriculars",
        &id,
        "UPSERT",
        &json!({ "id": id, "school_id": session.school_id, "name": trimmed, "is_active": true }),
    )?;
    Ok(Extracurricular {
        id,
        school_id: session.school_id,
        name: trimmed,
        coach_user_id: None,
        is_active: true,
    })
}

#[tauri::command]
pub fn list_student_extracurriculars(
    state: State<'_, DbState>,
    class_group_id: String,
) -> AppResult<Vec<StudentExtracurricularRow>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT sx.id, se.id, st.full_name, st.nis, ex.id, ex.name, sx.predicate, sx.description
         FROM student_extracurriculars sx
         JOIN student_enrollments se ON se.id = sx.student_enrollment_id
         JOIN students st ON st.id = se.student_id
         JOIN extracurriculars ex ON ex.id = sx.extracurricular_id
         WHERE se.school_id = ?1 AND se.class_group_id = ?2
         ORDER BY st.full_name, ex.name",
    )?;
    let rows = stmt
        .query_map(params![session.school_id, class_group_id], |r| {
            Ok(StudentExtracurricularRow {
                id: r.get(0)?,
                student_enrollment_id: r.get(1)?,
                student_name: r.get(2)?,
                nis: r.get(3)?,
                extracurricular_id: r.get(4)?,
                extracurricular_name: r.get(5)?,
                predicate: r.get(6)?,
                description: r.get(7)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct StudentExtracurricularInput {
    pub student_enrollment_id: String,
    pub extracurricular_id: String,
    pub predicate: String,
    pub description: Option<String>,
}

#[tauri::command]
pub fn save_student_extracurricular(
    state: State<'_, DbState>,
    input: StudentExtracurricularInput,
) -> AppResult<()> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT id FROM student_extracurriculars
             WHERE student_enrollment_id = ?1 AND extracurricular_id = ?2",
            params![input.student_enrollment_id, input.extracurricular_id],
            |r| r.get(0),
        )
        .ok();
    let id = existing_id.unwrap_or_else(new_uuid);
    let now = now_iso();
    conn.execute(
        "INSERT INTO student_extracurriculars (id, school_id, student_enrollment_id, extracurricular_id, predicate, description, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(student_enrollment_id, extracurricular_id) DO UPDATE SET
            predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at",
        params![
            id,
            session.school_id,
            input.student_enrollment_id,
            input.extracurricular_id,
            input.predicate,
            input.description,
            now,
        ],
    )?;
    enqueue_outbox(
        &conn,
        "student_extracurriculars",
        &id,
        "UPSERT",
        &json!({
            "id": id, "school_id": session.school_id,
            "student_enrollment_id": input.student_enrollment_id,
            "extracurricular_id": input.extracurricular_id,
            "predicate": input.predicate, "description": input.description, "updated_at": now
        }),
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_student_extracurricular(state: State<'_, DbState>, id: String) -> AppResult<()> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    conn.execute(
        "DELETE FROM student_extracurriculars WHERE id = ?1 AND school_id = ?2",
        params![id, session.school_id],
    )?;
    enqueue_outbox(&conn, "student_extracurriculars", &id, "DELETE", &json!({ "id": id }))?;
    Ok(())
}

#[tauri::command]
pub fn list_attendance_and_notes(
    state: State<'_, DbState>,
    class_group_id: String,
    period_type: String,
) -> AppResult<Vec<AttendanceAndNoteRow>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT se.id, se.attendance_number, st.nis, st.full_name,
                COALESCE(sa.sick_days, 0), COALESCE(sa.permission_days, 0), COALESCE(sa.absent_days, 0),
                hn.teacher_note, hn.promotion_status, hn.next_grade_label
         FROM student_enrollments se
         JOIN students st ON st.id = se.student_id
         LEFT JOIN student_attendance sa
                ON sa.student_enrollment_id = se.id AND sa.period_type = ?3
         LEFT JOIN homeroom_notes hn
                ON hn.student_enrollment_id = se.id AND hn.period_type = ?3
         WHERE se.school_id = ?1 AND se.class_group_id = ?2
         ORDER BY se.attendance_number, st.full_name",
    )?;
    let rows = stmt
        .query_map(params![session.school_id, class_group_id, period_type], |r| {
            Ok(AttendanceAndNoteRow {
                student_enrollment_id: r.get(0)?,
                attendance_number: r.get(1)?,
                nis: r.get(2)?,
                student_name: r.get(3)?,
                sick_days: r.get(4)?,
                permission_days: r.get(5)?,
                absent_days: r.get(6)?,
                teacher_note: r.get(7)?,
                promotion_status: r.get(8)?,
                next_grade_label: r.get(9)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

#[derive(Debug, Deserialize)]
pub struct AttendanceNoteInput {
    pub student_enrollment_id: String,
    pub sick_days: i64,
    pub permission_days: i64,
    pub absent_days: i64,
    pub teacher_note: Option<String>,
    pub promotion_status: Option<String>,
    pub next_grade_label: Option<String>,
}

#[tauri::command]
pub fn save_attendance_and_notes(
    state: State<'_, DbState>,
    academic_year_id: String,
    period_type: String,
    rows: Vec<AttendanceNoteInput>,
) -> AppResult<usize> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    check_period_unlocked(&conn, &academic_year_id, &period_type)?;
    let now = now_iso();
    let mut saved = 0usize;

    for row in rows {
        let att_id: String = conn
            .query_row(
                "SELECT id FROM student_attendance WHERE student_enrollment_id = ?1 AND period_type = ?2",
                params![row.student_enrollment_id, period_type],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| new_uuid());
        conn.execute(
            "INSERT INTO student_attendance (id, school_id, student_enrollment_id, period_type, sick_days, permission_days, absent_days, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(student_enrollment_id, period_type) DO UPDATE SET
                sick_days = excluded.sick_days, permission_days = excluded.permission_days,
                absent_days = excluded.absent_days, updated_at = excluded.updated_at",
            params![
                att_id,
                session.school_id,
                row.student_enrollment_id,
                period_type,
                row.sick_days.max(0),
                row.permission_days.max(0),
                row.absent_days.max(0),
                now,
            ],
        )?;
        enqueue_outbox(
            &conn,
            "student_attendance",
            &att_id,
            "UPSERT",
            &json!({
                "id": att_id, "school_id": session.school_id,
                "student_enrollment_id": row.student_enrollment_id,
                "period_type": period_type, "sick_days": row.sick_days.max(0),
                "permission_days": row.permission_days.max(0),
                "absent_days": row.absent_days.max(0), "updated_at": now
            }),
        )?;

        let note_id: String = conn
            .query_row(
                "SELECT id FROM homeroom_notes WHERE student_enrollment_id = ?1 AND period_type = ?2",
                params![row.student_enrollment_id, period_type],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| new_uuid());
        conn.execute(
            "INSERT INTO homeroom_notes (id, school_id, student_enrollment_id, period_type, teacher_note, promotion_status, next_grade_label, updated_by_user_id, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(student_enrollment_id, period_type) DO UPDATE SET
                teacher_note = excluded.teacher_note, promotion_status = excluded.promotion_status,
                next_grade_label = excluded.next_grade_label, updated_by_user_id = excluded.updated_by_user_id,
                updated_at = excluded.updated_at",
            params![
                note_id,
                session.school_id,
                row.student_enrollment_id,
                period_type,
                row.teacher_note,
                row.promotion_status,
                row.next_grade_label,
                session.user_id,
                now,
            ],
        )?;
        enqueue_outbox(
            &conn,
            "homeroom_notes",
            &note_id,
            "UPSERT",
            &json!({
                "id": note_id, "school_id": session.school_id,
                "student_enrollment_id": row.student_enrollment_id,
                "period_type": period_type, "teacher_note": row.teacher_note,
                "promotion_status": row.promotion_status, "next_grade_label": row.next_grade_label,
                "updated_by_user_id": session.user_id, "updated_at": now
            }),
        )?;
        saved += 1;
    }

    Ok(saved)
}
