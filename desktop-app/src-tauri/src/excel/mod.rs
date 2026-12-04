use crate::commands::grading::{compute_predicate, generate_auto_description};
use crate::db::{enqueue_outbox, new_uuid, now_iso, record_audit_log, DbState};
use crate::error::{AppError, AppResult};
use crate::models::ExcelImportResult;
use calamine::{open_workbook, Data, Reader, Xlsx};
use rusqlite::{params, Connection};
use rust_xlsxwriter::{Format, Workbook};
use serde_json::json;
use std::path::Path;
use tauri::State;

pub fn write_grades_template_to_path(
    conn: &Connection,
    school_id: &str,
    academic_year_id: &str,
    class_group_id: &str,
    subject_id: &str,
    period_type: &str,
    out_path: &Path,
) -> AppResult<usize> {
    let (class_name, subject_name): (String, String) = conn.query_row(
        "SELECT cg.name, sb.name
         FROM class_groups cg, subjects sb
         WHERE cg.id = ?1 AND sb.id = ?2",
        params![class_group_id, subject_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let mut stmt = conn.prepare(
        "SELECT se.id, se.attendance_number, st.nis, st.nisn, st.full_name,
                sss.final_score, sss.final_description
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
                school_id,
                academic_year_id,
                class_group_id,
                subject_id,
                period_type
            ],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<i64>>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, Option<f64>>(5)?,
                    r.get::<_, Option<String>>(6)?,
                ))
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;

    let mut workbook = Workbook::new();
    let sheet = workbook.add_worksheet();
    sheet
        .set_name("Nilai_Mapel")
        .map_err(|e| AppError::Excel(e.to_string()))?;

    let header_fmt = Format::new().set_bold();
    let title_fmt = Format::new().set_bold().set_font_size(12);

    sheet
        .write_string_with_format(
            0,
            0,
            format!("TEMPLATE NILAI {} - KELAS {} ({})", subject_name, class_name, period_type),
            &title_fmt,
        )
        .map_err(|e| AppError::Excel(e.to_string()))?;

    let headers = [
        "ENROLLMENT_ID",
        "NO_ABSEN",
        "NIS",
        "NISN",
        "NAMA_SISWA",
        "NILAI_AKHIR",
        "DESKRIPSI_OPSIONAL",
    ];
    for (col, h) in headers.iter().enumerate() {
        sheet
            .write_string_with_format(2, col as u16, *h, &header_fmt)
            .map_err(|e| AppError::Excel(e.to_string()))?;
    }

    for (idx, (enr_id, absen, nis, nisn, name, score, desc)) in rows.iter().enumerate() {
        let r = (idx + 3) as u32;
        sheet
            .write_string(r, 0, enr_id)
            .map_err(|e| AppError::Excel(e.to_string()))?;
        if let Some(n) = absen {
            sheet
                .write_number(r, 1, *n as f64)
                .map_err(|e| AppError::Excel(e.to_string()))?;
        }
        sheet
            .write_string(r, 2, nis.as_deref().unwrap_or(""))
            .map_err(|e| AppError::Excel(e.to_string()))?;
        sheet
            .write_string(r, 3, nisn.as_deref().unwrap_or(""))
            .map_err(|e| AppError::Excel(e.to_string()))?;
        sheet
            .write_string(r, 4, name)
            .map_err(|e| AppError::Excel(e.to_string()))?;
        if let Some(sc) = score {
            sheet
                .write_number(r, 5, *sc)
                .map_err(|e| AppError::Excel(e.to_string()))?;
        }
        if let Some(d) = desc {
            sheet
                .write_string(r, 6, d)
                .map_err(|e| AppError::Excel(e.to_string()))?;
        }
    }

    sheet
        .set_column_width(0, 22)
        .map_err(|e| AppError::Excel(e.to_string()))?;
    sheet
        .set_column_width(4, 28)
        .map_err(|e| AppError::Excel(e.to_string()))?;
    sheet
        .set_column_width(6, 48)
        .map_err(|e| AppError::Excel(e.to_string()))?;

    workbook
        .save(out_path)
        .map_err(|e| AppError::Excel(e.to_string()))?;

    Ok(rows.len())
}

fn cell_to_string(cell: Option<&Data>) -> String {
    match cell {
        Some(Data::String(s)) => s.trim().to_string(),
        Some(Data::Int(i)) => i.to_string(),
        Some(Data::Float(f)) => {
            if (f.fract()).abs() < 1e-9 {
                (*f as i64).to_string()
            } else {
                f.to_string()
            }
        }
        _ => String::new(),
    }
}

fn cell_to_f64(cell: Option<&Data>) -> Option<f64> {
    match cell {
        Some(Data::Float(f)) => Some(*f),
        Some(Data::Int(i)) => Some(*i as f64),
        Some(Data::String(s)) => s.trim().replace(',', ".").parse::<f64>().ok(),
        _ => None,
    }
}

pub fn import_grades_from_path(
    conn: &Connection,
    school_id: &str,
    user_id: &str,
    academic_year_id: &str,
    subject_id: &str,
    period_type: &str,
    in_path: &Path,
) -> AppResult<ExcelImportResult> {
    let mut wb: Xlsx<_> =
        open_workbook(in_path).map_err(|e: calamine::XlsxError| AppError::Excel(e.to_string()))?;
    let sheet_name = wb
        .sheet_names()
        .first()
        .cloned()
        .ok_or_else(|| AppError::Excel("File Excel tidak memiliki worksheet".into()))?;
    let range = wb
        .worksheet_range(&sheet_name)
        .map_err(|e| AppError::Excel(e.to_string()))?;

    let mut total_rows = 0usize;
    let mut success_rows = 0usize;
    let mut failed_rows = 0usize;
    let mut errors = Vec::new();
    let now = now_iso();

    for (idx, row) in range.rows().enumerate() {
        if idx < 3 {
            continue;
        }
        let enr_id = cell_to_string(row.first());
        if enr_id.is_empty() {
            continue;
        }
        total_rows += 1;
        let Some(score) = cell_to_f64(row.get(5)) else {
            failed_rows += 1;
            errors.push(format!("Baris {}: Nilai kosong atau bukan angka", idx + 1));
            continue;
        };
        if !(0.0..=100.0).contains(&score) {
            failed_rows += 1;
            errors.push(format!("Baris {}: Nilai {} di luar 0-100", idx + 1, score));
            continue;
        }

        let student_name: Result<String, _> = conn.query_row(
            "SELECT st.full_name FROM student_enrollments se
             JOIN students st ON st.id = se.student_id
             WHERE se.id = ?1 AND se.school_id = ?2",
            params![enr_id, school_id],
            |r| r.get(0),
        );
        let Ok(student_name) = student_name else {
            failed_rows += 1;
            errors.push(format!("Baris {}: ENROLLMENT_ID {} tidak ditemukan", idx + 1, enr_id));
            continue;
        };

        let custom_desc = cell_to_string(row.get(6));
        let auto_desc = generate_auto_description(&student_name, None, None, score);
        let is_override = !custom_desc.is_empty();
        let final_desc = if is_override {
            custom_desc
        } else {
            auto_desc.clone()
        };
        let predicate = compute_predicate(score).to_string();

        let id: String = conn
            .query_row(
                "SELECT id FROM student_subject_summaries
                 WHERE student_enrollment_id = ?1 AND subject_id = ?2 AND period_type = ?3",
                params![enr_id, subject_id, period_type],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| new_uuid());

        conn.execute(
            "INSERT INTO student_subject_summaries
             (id, school_id, academic_year_id, student_enrollment_id, subject_id, period_type,
              final_score, predicate, auto_description, final_description, is_manual_override, updated_by_user_id, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(student_enrollment_id, subject_id, period_type) DO UPDATE SET
                final_score = excluded.final_score,
                predicate = excluded.predicate,
                auto_description = excluded.auto_description,
                final_description = excluded.final_description,
                is_manual_override = excluded.is_manual_override,
                updated_by_user_id = excluded.updated_by_user_id,
                updated_at = excluded.updated_at",
            params![
                id,
                school_id,
                academic_year_id,
                enr_id,
                subject_id,
                period_type,
                score,
                predicate,
                auto_desc,
                final_desc,
                if is_override { 1 } else { 0 },
                user_id,
                now,
            ],
        )?;
        enqueue_outbox(
            conn,
            "student_subject_summaries",
            &id,
            "UPSERT",
            &json!({
                "id": id, "school_id": school_id, "academic_year_id": academic_year_id,
                "student_enrollment_id": enr_id, "subject_id": subject_id,
                "period_type": period_type, "final_score": score, "predicate": predicate,
                "auto_description": auto_desc, "final_description": final_desc,
                "is_manual_override": is_override, "updated_by_user_id": user_id, "updated_at": now
            }),
        )?;
        success_rows += 1;
    }

    let log_id = new_uuid();
    let status = if failed_rows == 0 {
        "SUCCESS"
    } else if success_rows > 0 {
        "PARTIAL"
    } else {
        "FAILED"
    };
    let file_name = in_path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "import.xlsx".into());
    conn.execute(
        "INSERT INTO excel_import_logs
         (id, school_id, academic_year_id, user_id, import_type, file_name, total_rows, success_rows, failed_rows, error_details, status, created_at)
         VALUES (?1, ?2, ?3, ?4, 'NILAI_MAPEL', ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            log_id,
            school_id,
            academic_year_id,
            user_id,
            file_name,
            total_rows as i64,
            success_rows as i64,
            failed_rows as i64,
            serde_json::to_string(&errors)?,
            status,
            now,
        ],
    )?;
    record_audit_log(
        conn,
        Some(school_id),
        Some(user_id),
        "IMPORT",
        "student_subject_summaries",
        Some(&log_id),
        Some(&json!({ "file_name": file_name, "success": success_rows, "failed": failed_rows })),
    )?;

    Ok(ExcelImportResult {
        total_rows,
        success_rows,
        failed_rows,
        errors,
    })
}

#[tauri::command]
pub fn export_grades_excel(
    state: State<'_, DbState>,
    academic_year_id: String,
    class_group_id: String,
    subject_id: String,
    period_type: String,
) -> AppResult<Option<String>> {
    let session = state.require_session()?;
    let picked = rfd::FileDialog::new()
        .add_filter("Excel Workbook", &["xlsx"])
        .set_file_name("Template_Nilai_E-Rapor.xlsx")
        .save_file();
    let Some(path) = picked else {
        return Ok(None);
    };
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    write_grades_template_to_path(
        &conn,
        &session.school_id,
        &academic_year_id,
        &class_group_id,
        &subject_id,
        &period_type,
        &path,
    )?;
    record_audit_log(
        &conn,
        Some(&session.school_id),
        Some(&session.user_id),
        "EXPORT",
        "student_subject_summaries",
        None,
        Some(&json!({ "path": path.to_string_lossy() })),
    )?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn import_grades_excel(
    state: State<'_, DbState>,
    academic_year_id: String,
    subject_id: String,
    period_type: String,
) -> AppResult<Option<ExcelImportResult>> {
    let session = state.require_session()?;
    let picked = rfd::FileDialog::new()
        .add_filter("Excel Workbook", &["xlsx"])
        .pick_file();
    let Some(path) = picked else {
        return Ok(None);
    };
    let conn = state.conn.lock().map_err(|_| AppError::Sync("DB lock".into()))?;
    let res = import_grades_from_path(
        &conn,
        &session.school_id,
        &session.user_id,
        &academic_year_id,
        &subject_id,
        &period_type,
        &path,
    )?;
    Ok(Some(res))
}
