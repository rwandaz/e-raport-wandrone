use crate::db::{enqueue_outbox, new_uuid, now_iso, record_audit_log, DbState};
use crate::error::{AppError, AppResult};
use crate::models::{
    AcademicYear, BukuIndukHistory, BukuIndukRecord, ClassRecapRow, ReportExtracurricularLine,
    ReportP5Line, ReportSubjectLine, School, Student, StudentReportCard,
};
use rusqlite::params;
use serde_json::json;
use std::collections::HashMap;
use tauri::State;

fn fetch_school(conn: &rusqlite::Connection, school_id: &str) -> AppResult<School> {
    conn.query_row(
        "SELECT id, npsn, nss, name, education_level_code, email, phone, website,
                address, village, district, city, province, postal_code, logo_url,
                principal_name, principal_nip, is_demo, is_active
         FROM schools WHERE id = ?1",
        params![school_id],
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

#[tauri::command]
pub fn get_student_report_card(
    state: State<'_, DbState>,
    student_enrollment_id: String,
    period_type: String,
) -> AppResult<StudentReportCard> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let school = fetch_school(&conn, &session.school_id)?;

    let (ay, class_name, grade_label, phase_code, homeroom_name, homeroom_nip, student) =
        conn.query_row(
            "SELECT ay.id, ay.school_id, ay.year_label, ay.semester, ay.start_date, ay.end_date,
                    ay.midterm_report_date, ay.final_report_date, ay.is_active, ay.is_midterm_locked, ay.is_final_locked,
                    cg.name, gl.label, gl.phase_code, u.full_name, u.nip,
                    st.id, st.school_id, st.nis, st.nisn, st.nik, st.full_name, st.gender,
                    st.birth_place, st.birth_date, st.religion, st.family_status, st.child_order,
                    st.address, st.phone, st.previous_school, st.accepted_date, st.accepted_grade,
                    st.father_name, st.father_job, st.mother_name, st.mother_job,
                    st.guardian_name, st.guardian_job, st.guardian_phone, st.parent_address, st.status,
                    se.class_group_id, se.attendance_number
             FROM student_enrollments se
             JOIN academic_years ay ON ay.id = se.academic_year_id
             JOIN class_groups cg ON cg.id = se.class_group_id
             JOIN grade_levels gl ON gl.id = cg.grade_level_id
             JOIN students st ON st.id = se.student_id
             LEFT JOIN users u ON u.id = cg.homeroom_teacher_id
             WHERE se.id = ?1 AND se.school_id = ?2",
            params![student_enrollment_id, session.school_id],
            |r| {
                let ay = AcademicYear {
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
                };
                let student = Student {
                    id: r.get(16)?,
                    school_id: r.get(17)?,
                    nis: r.get(18)?,
                    nisn: r.get(19)?,
                    nik: r.get(20)?,
                    full_name: r.get(21)?,
                    gender: r.get(22)?,
                    birth_place: r.get(23)?,
                    birth_date: r.get(24)?,
                    religion: r.get(25)?,
                    family_status: r.get(26)?,
                    child_order: r.get(27)?,
                    address: r.get(28)?,
                    phone: r.get(29)?,
                    previous_school: r.get(30)?,
                    accepted_date: r.get(31)?,
                    accepted_grade: r.get(32)?,
                    father_name: r.get(33)?,
                    father_job: r.get(34)?,
                    mother_name: r.get(35)?,
                    mother_job: r.get(36)?,
                    guardian_name: r.get(37)?,
                    guardian_job: r.get(38)?,
                    guardian_phone: r.get(39)?,
                    parent_address: r.get(40)?,
                    status: r.get(41)?,
                    enrollment_id: Some(student_enrollment_id.clone()),
                    class_group_id: r.get(42)?,
                    class_name: r.get(11)?,
                    attendance_number: r.get(43)?,
                };
                Ok((
                    ay,
                    r.get::<_, String>(11)?,
                    r.get::<_, String>(12)?,
                    r.get::<_, String>(13)?,
                    r.get::<_, Option<String>>(14)?,
                    r.get::<_, Option<String>>(15)?,
                    student,
                ))
            },
        )?;

    let mut sub_stmt = conn.prepare(
        "SELECT sb.code, sb.name, sb.subject_group, sss.final_score, sss.predicate, sss.final_description
         FROM subjects sb
         LEFT JOIN student_subject_summaries sss
                ON sss.subject_id = sb.id
               AND sss.student_enrollment_id = ?2
               AND sss.period_type = ?3
         WHERE sb.school_id = ?1 AND sb.is_active = 1
         ORDER BY sb.sort_order, sb.name",
    )?;
    let subjects = sub_stmt
        .query_map(
            params![session.school_id, student_enrollment_id, period_type],
            |r| {
                Ok(ReportSubjectLine {
                    subject_code: r.get(0)?,
                    subject_name: r.get(1)?,
                    subject_group: r.get(2)?,
                    final_score: r.get(3)?,
                    predicate: r.get(4)?,
                    final_description: r.get(5)?,
                })
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;

    let mut p5_stmt = conn.prepare(
        "SELECT p.project_title, p.theme_name, pd.dimension_name, pd.sub_element_name,
                psa.achievement_level, psa.process_note
         FROM p5_student_assessments psa
         JOIN p5_projects p ON p.id = psa.p5_project_id
         JOIN p5_dimensions pd ON pd.id = psa.p5_dimension_id
         WHERE psa.student_enrollment_id = ?1
         ORDER BY p.project_title, pd.code",
    )?;
    let p5_assessments = p5_stmt
        .query_map(params![student_enrollment_id], |r| {
            Ok(ReportP5Line {
                project_title: r.get(0)?,
                theme_name: r.get(1)?,
                dimension_name: r.get(2)?,
                sub_element_name: r.get(3)?,
                achievement_level: r.get(4)?,
                process_note: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut eks_stmt = conn.prepare(
        "SELECT ex.name, sx.predicate, sx.description
         FROM student_extracurriculars sx
         JOIN extracurriculars ex ON ex.id = sx.extracurricular_id
         WHERE sx.student_enrollment_id = ?1
         ORDER BY ex.name",
    )?;
    let extracurriculars = eks_stmt
        .query_map(params![student_enrollment_id], |r| {
            Ok(ReportExtracurricularLine {
                name: r.get(0)?,
                predicate: r.get(1)?,
                description: r.get(2)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let (sick_days, permission_days, absent_days) = conn
        .query_row(
            "SELECT sick_days, permission_days, absent_days FROM student_attendance
             WHERE student_enrollment_id = ?1 AND period_type = ?2",
            params![student_enrollment_id, period_type],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap_or((0, 0, 0));

    let (teacher_note, promotion_status, next_grade_label) = conn
        .query_row(
            "SELECT teacher_note, promotion_status, next_grade_label FROM homeroom_notes
             WHERE student_enrollment_id = ?1 AND period_type = ?2",
            params![student_enrollment_id, period_type],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap_or((None, None, None));

    let (is_finalized, finalized_at): (bool, Option<String>) = conn
        .query_row(
            "SELECT is_finalized, finalized_at FROM report_card_snapshots
             WHERE student_enrollment_id = ?1 AND report_type = ?2",
            params![student_enrollment_id, period_type],
            |r| Ok((r.get::<_, i64>(0)? != 0, r.get(1)?)),
        )
        .unwrap_or((false, None));

    Ok(StudentReportCard {
        school,
        academic_year: ay,
        class_name,
        grade_label,
        phase_code,
        homeroom_teacher_name: homeroom_name,
        homeroom_teacher_nip: homeroom_nip,
        student,
        student_enrollment_id,
        period_type,
        subjects,
        p5_assessments,
        extracurriculars,
        sick_days,
        permission_days,
        absent_days,
        teacher_note,
        promotion_status,
        next_grade_label,
        is_finalized,
        finalized_at,
    })
}

#[tauri::command]
pub fn finalize_report_card_snapshot(
    state: State<'_, DbState>,
    student_enrollment_id: String,
    report_type: String,
) -> AppResult<StudentReportCard> {
    let session = state.require_session()?;
    let card = get_student_report_card(state.clone(), student_enrollment_id.clone(), report_type.clone())?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let now = now_iso();
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT id FROM report_card_snapshots WHERE student_enrollment_id = ?1 AND report_type = ?2",
            params![student_enrollment_id, report_type],
            |r| r.get(0),
        )
        .ok();
    let id = existing_id.unwrap_or_else(new_uuid);
    let school_json = serde_json::to_string(&card.school)?;
    let student_json = serde_json::to_string(&card.student)?;
    let scores_json = serde_json::to_string(&card.subjects)?;
    let p5_json = serde_json::to_string(&card.p5_assessments)?;
    let att_json = serde_json::to_string(&json!({
        "sick_days": card.sick_days,
        "permission_days": card.permission_days,
        "absent_days": card.absent_days,
        "extracurriculars": card.extracurriculars,
        "teacher_note": card.teacher_note,
        "promotion_status": card.promotion_status,
        "next_grade_label": card.next_grade_label,
    }))?;
    let report_date = if report_type == "TENGAH_SEMESTER" {
        card.academic_year.midterm_report_date.clone()
    } else {
        card.academic_year.final_report_date.clone()
    };

    conn.execute(
        "INSERT INTO report_card_snapshots
         (id, school_id, academic_year_id, student_enrollment_id, report_type,
          school_snapshot, student_snapshot, scores_snapshot, p5_snapshot, attendance_snapshot,
          principal_name, principal_nip, homeroom_teacher_name, homeroom_teacher_nip,
          report_place, report_date, is_finalized, finalized_by_user_id, finalized_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, 1, ?17, ?18)
         ON CONFLICT(student_enrollment_id, report_type) DO UPDATE SET
            school_snapshot = excluded.school_snapshot,
            student_snapshot = excluded.student_snapshot,
            scores_snapshot = excluded.scores_snapshot,
            p5_snapshot = excluded.p5_snapshot,
            attendance_snapshot = excluded.attendance_snapshot,
            principal_name = excluded.principal_name,
            principal_nip = excluded.principal_nip,
            homeroom_teacher_name = excluded.homeroom_teacher_name,
            homeroom_teacher_nip = excluded.homeroom_teacher_nip,
            report_place = excluded.report_place,
            report_date = excluded.report_date,
            is_finalized = 1,
            finalized_by_user_id = excluded.finalized_by_user_id,
            finalized_at = excluded.finalized_at",
        params![
            id,
            session.school_id,
            card.academic_year.id,
            student_enrollment_id,
            report_type,
            school_json,
            student_json,
            scores_json,
            p5_json,
            att_json,
            card.school.principal_name,
            card.school.principal_nip,
            card.homeroom_teacher_name,
            card.homeroom_teacher_nip,
            card.school.city,
            report_date,
            session.user_id,
            now,
        ],
    )?;

    enqueue_outbox(
        &conn,
        "report_card_snapshots",
        &id,
        "UPSERT",
        &json!({
            "id": id,
            "school_id": session.school_id,
            "academic_year_id": card.academic_year.id,
            "student_enrollment_id": student_enrollment_id,
            "report_type": report_type,
            "school_snapshot": card.school,
            "student_snapshot": card.student,
            "scores_snapshot": card.subjects,
            "p5_snapshot": card.p5_assessments,
            "principal_name": card.school.principal_name,
            "principal_nip": card.school.principal_nip,
            "homeroom_teacher_name": card.homeroom_teacher_name,
            "homeroom_teacher_nip": card.homeroom_teacher_nip,
            "report_place": card.school.city,
            "report_date": report_date,
            "is_finalized": true,
            "finalized_by_user_id": session.user_id,
            "finalized_at": now,
        }),
    )?;

    record_audit_log(
        &conn,
        Some(&session.school_id),
        Some(&session.user_id),
        "LOCK",
        "report_card_snapshots",
        Some(&id),
        Some(&json!({ "report_type": report_type, "student_enrollment_id": student_enrollment_id })),
    )?;

    drop(conn);
    get_student_report_card(state, student_enrollment_id, report_type)
}

#[tauri::command]
pub fn get_class_recap(
    state: State<'_, DbState>,
    academic_year_id: String,
    class_group_id: String,
    period_type: String,
) -> AppResult<Vec<ClassRecapRow>> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let mut stmt = conn.prepare(
        "SELECT se.id, se.attendance_number, st.nis, st.nisn, st.full_name
         FROM student_enrollments se
         JOIN students st ON st.id = se.student_id
         WHERE se.school_id = ?1 AND se.academic_year_id = ?2 AND se.class_group_id = ?3
         ORDER BY se.attendance_number, st.full_name",
    )?;
    let mut rows = stmt
        .query_map(
            params![session.school_id, academic_year_id, class_group_id],
            |r| {
                Ok(ClassRecapRow {
                    student_enrollment_id: r.get(0)?,
                    attendance_number: r.get(1)?,
                    nis: r.get(2)?,
                    nisn: r.get(3)?,
                    student_name: r.get(4)?,
                    scores: HashMap::new(),
                    average_score: 0.0,
                    rank: 0,
                })
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;

    for row in &mut rows {
        let mut s_stmt = conn.prepare(
            "SELECT sb.code, sss.final_score
             FROM student_subject_summaries sss
             JOIN subjects sb ON sb.id = sss.subject_id
             WHERE sss.student_enrollment_id = ?1 AND sss.period_type = ?2 AND sss.final_score IS NOT NULL",
        )?;
        let pairs = s_stmt
            .query_map(params![row.student_enrollment_id, period_type], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, f64>(1)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        if !pairs.is_empty() {
            let sum: f64 = pairs.iter().map(|(_, v)| *v).sum();
            row.average_score = ((sum / pairs.len() as f64) * 100.0).round() / 100.0;
            for (code, val) in pairs {
                row.scores.insert(code, val);
            }
        }
    }

    // Compute rank based on average_score descending
    let mut order: Vec<(usize, f64)> = rows
        .iter()
        .enumerate()
        .map(|(i, r)| (i, r.average_score))
        .collect();
    order.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    for (rank_idx, (row_idx, _)) in order.into_iter().enumerate() {
        rows[row_idx].rank = (rank_idx + 1) as i64;
    }

    Ok(rows)
}

#[tauri::command]
pub fn get_buku_induk(state: State<'_, DbState>, student_id: String) -> AppResult<BukuIndukRecord> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let student = conn.query_row(
        "SELECT id, school_id, nis, nisn, nik, full_name, gender,
                birth_place, birth_date, religion, family_status, child_order,
                address, phone, previous_school, accepted_date, accepted_grade,
                father_name, father_job, mother_name, mother_job,
                guardian_name, guardian_job, guardian_phone, parent_address, status
         FROM students WHERE id = ?1 AND school_id = ?2",
        params![student_id, session.school_id],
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
                enrollment_id: None,
                class_group_id: None,
                class_name: None,
                attendance_number: None,
            })
        },
    )?;

    let mut stmt = conn.prepare(
        "SELECT ay.year_label, ay.semester, gl.label, cg.name, se.enrollment_status,
                COALESCE(rcs.is_finalized, 0), rcs.finalized_at,
                (SELECT ROUND(AVG(sss.final_score), 2) FROM student_subject_summaries sss
                 WHERE sss.student_enrollment_id = se.id AND sss.period_type = 'AKHIR_SEMESTER'),
                COALESCE(att.sick_days, 0), COALESCE(att.permission_days, 0), COALESCE(att.absent_days, 0)
         FROM student_enrollments se
         JOIN academic_years ay ON ay.id = se.academic_year_id
         JOIN class_groups cg ON cg.id = se.class_group_id
         JOIN grade_levels gl ON gl.id = cg.grade_level_id
         LEFT JOIN report_card_snapshots rcs
                ON rcs.student_enrollment_id = se.id AND rcs.report_type = 'AKHIR_SEMESTER'
         LEFT JOIN student_attendance att
                ON att.student_enrollment_id = se.id AND att.period_type = 'AKHIR_SEMESTER'
         WHERE se.student_id = ?1
         ORDER BY ay.year_label, ay.semester",
    )?;
    let history = stmt
        .query_map(params![student_id], |r| {
            Ok(BukuIndukHistory {
                year_label: r.get(0)?,
                semester: r.get(1)?,
                grade_label: r.get(2)?,
                class_name: r.get(3)?,
                enrollment_status: r.get(4)?,
                is_finalized: r.get::<_, i64>(5)? != 0,
                finalized_at: r.get(6)?,
                average_score: r.get(7)?,
                sick_days: r.get(8)?,
                permission_days: r.get(9)?,
                absent_days: r.get(10)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(BukuIndukRecord { student, history })
}
