use crate::db::DbState;
use crate::error::{AppError, AppResult};
use crate::models::{DashboardStats, ProgressMetric, WorkflowStepStatus};
use rusqlite::params;
use tauri::State;

fn make_metric(filled: i64, total: i64) -> ProgressMetric {
    let percent = if total > 0 {
        ((filled as f64 / total as f64) * 100.0).min(100.0)
    } else {
        0.0
    };
    ProgressMetric {
        filled,
        total,
        percent: (percent * 10.0).round() / 10.0,
    }
}

#[tauri::command]
pub fn get_dashboard_stats(
    state: State<'_, DbState>,
    academic_year_id: String,
    period_type: String,
) -> AppResult<DashboardStats> {
    let session = state.require_session()?;
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let school_id = &session.school_id;

    let student_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM student_enrollments
         WHERE school_id = ?1 AND academic_year_id = ?2",
        params![school_id, academic_year_id],
        |r| r.get(0),
    )?;

    let class_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM class_groups
         WHERE school_id = ?1 AND academic_year_id = ?2",
        params![school_id, academic_year_id],
        |r| r.get(0),
    )?;

    let subject_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM subjects WHERE school_id = ?1 AND is_active = 1",
        params![school_id],
        |r| r.get(0),
    )?;

    let tp_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM tujuan_pembelajaran
         WHERE school_id = ?1 AND academic_year_id = ?2 AND is_active = 1",
        params![school_id, academic_year_id],
        |r| r.get(0),
    )?;

    let intra_total = student_count * subject_count;
    let intra_filled: i64 = conn.query_row(
        "SELECT COUNT(*) FROM student_subject_summaries
         WHERE school_id = ?1 AND academic_year_id = ?2 AND period_type = ?3
           AND final_score IS NOT NULL",
        params![school_id, academic_year_id, period_type],
        |r| r.get(0),
    )?;

    let p5_filled: i64 = conn.query_row(
        "SELECT COUNT(DISTINCT se.id)
         FROM student_enrollments se
         JOIN p5_student_assessments psa ON psa.student_enrollment_id = se.id
         WHERE se.school_id = ?1 AND se.academic_year_id = ?2",
        params![school_id, academic_year_id],
        |r| r.get(0),
    )?;

    let ekskul_filled: i64 = conn.query_row(
        "SELECT COUNT(DISTINCT se.id)
         FROM student_enrollments se
         JOIN student_extracurriculars sx ON sx.student_enrollment_id = se.id
         WHERE se.school_id = ?1 AND se.academic_year_id = ?2",
        params![school_id, academic_year_id],
        |r| r.get(0),
    )?;

    let hadir_filled: i64 = conn.query_row(
        "SELECT COUNT(DISTINCT se.id)
         FROM student_enrollments se
         JOIN student_attendance sa ON sa.student_enrollment_id = se.id
         WHERE se.school_id = ?1 AND se.academic_year_id = ?2 AND sa.period_type = ?3",
        params![school_id, academic_year_id, period_type],
        |r| r.get(0),
    )?;

    let school_filled: i64 = conn.query_row(
        "SELECT CASE WHEN COALESCE(TRIM(npsn), '') <> '' AND COALESCE(TRIM(principal_name), '') <> '' THEN 1 ELSE 0 END
         FROM schools WHERE id = ?1",
        params![school_id],
        |r| r.get(0),
    )?;

    let rapor_finalized: i64 = conn.query_row(
        "SELECT COUNT(*) FROM report_card_snapshots
         WHERE school_id = ?1 AND academic_year_id = ?2 AND is_finalized = 1",
        params![school_id, academic_year_id],
        |r| r.get(0),
    )?;

    let pending_sync_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sync_outbox WHERE synced_at IS NULL",
        [],
        |r| r.get(0),
    )?;

    let db_size_bytes = std::fs::metadata(&state.db_path)
        .map(|m| m.len())
        .unwrap_or(0);

    let workflow_steps = vec![
        WorkflowStepStatus {
            key: "school_students".into(),
            title: "Isi Data Sekolah & cek kelengkapan Data Siswa".into(),
            description: format!("{} rombel, {} siswa terdaftar", class_count, student_count),
            completed: school_filled == 1 && student_count > 0,
            target_page: "students".into(),
        },
        WorkflowStepStatus {
            key: "subjects_tp".into(),
            title: "Atur Mata Pelajaran lalu isi deskripsi CP & TP".into(),
            description: format!("{} mapel aktif, {} tujuan pembelajaran", subject_count, tp_count),
            completed: subject_count > 0 && tp_count > 0,
            target_page: "cp_tp".into(),
        },
        WorkflowStepStatus {
            key: "grades".into(),
            title: "Lakukan pengisian di Input Nilai (manual atau Import Excel)".into(),
            description: format!("{} dari {} data nilai terisi", intra_filled, intra_total),
            completed: intra_total > 0 && intra_filled >= intra_total,
            target_page: "input_nilai".into(),
        },
        WorkflowStepStatus {
            key: "extras".into(),
            title: "Lengkapi Kokurikuler (P5), Ekstrakurikuler & Kehadiran".into(),
            description: format!("P5: {}/{}, Ekskul: {}/{}, Kehadiran: {}/{}", p5_filled, student_count, ekskul_filled, student_count, hadir_filled, student_count),
            completed: student_count > 0 && hadir_filled >= student_count && p5_filled > 0,
            target_page: "kehadiran".into(),
        },
        WorkflowStepStatus {
            key: "reports".into(),
            title: "Finalisasi & Cetak Rapor / Buku Induk Siswa".into(),
            description: format!("{} arsip rapor telah difinalisasi", rapor_finalized),
            completed: rapor_finalized > 0,
            target_page: "rapor_semester".into(),
        },
    ];

    Ok(DashboardStats {
        intrakurikuler: make_metric(intra_filled, intra_total),
        kokurikuler: make_metric(p5_filled, student_count),
        ekstrakurikuler: make_metric(ekskul_filled, student_count),
        kehadiran: make_metric(hadir_filled, student_count),
        student_count,
        class_count,
        subject_count,
        tp_count,
        pending_sync_count,
        db_path: state.db_path.to_string_lossy().to_string(),
        db_size_bytes,
        workflow_steps,
    })
}
