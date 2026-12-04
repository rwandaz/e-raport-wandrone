pub mod commands;
pub mod db;
pub mod error;
pub mod excel;
pub mod models;
pub mod sync;

use db::DbState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app_data_dir");
            let db_path = app_data_dir.join("erapor_offline.db");
            let state = DbState::open(db_path).expect("failed to initialize SQLite database");
            app.manage(state);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.maximize();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::auth::login_offline,
            commands::auth::get_current_session,
            commands::auth::logout,
            commands::dashboard::get_dashboard_stats,
            commands::master::list_education_levels,
            commands::master::list_grade_levels,
            commands::master::get_school_profile,
            commands::master::update_school_profile,
            commands::master::list_academic_years,
            commands::master::create_academic_year,
            commands::master::set_active_academic_year,
            commands::master::toggle_academic_year_lock,
            commands::master::list_subjects,
            commands::master::upsert_subject,
            commands::master::list_regulation_versions,
            commands::master::list_capaian_pembelajaran,
            commands::master::list_tujuan_pembelajaran,
            commands::master::upsert_tujuan_pembelajaran,
            commands::master::delete_tujuan_pembelajaran,
            commands::tp_generator::generate_tp_from_cp,
            commands::tp_generator::batch_upsert_tujuan_pembelajaran,
            commands::master::list_staff_members,
            commands::master::create_staff_member,
            commands::master::list_class_groups,
            commands::master::upsert_class_group,
            commands::master::list_students,
            commands::master::upsert_student,
            commands::master::delete_student,
            commands::grading::list_subject_grades,
            commands::grading::save_subject_grades,
            commands::grading::list_p5_dimensions,
            commands::grading::list_p5_projects,
            commands::grading::create_p5_project,
            commands::grading::list_p5_assessments,
            commands::grading::save_p5_assessments,
            commands::grading::list_extracurriculars,
            commands::grading::create_extracurricular,
            commands::grading::list_student_extracurriculars,
            commands::grading::save_student_extracurricular,
            commands::grading::delete_student_extracurricular,
            commands::grading::list_attendance_and_notes,
            commands::grading::save_attendance_and_notes,
            commands::reports::get_student_report_card,
            commands::reports::finalize_report_card_snapshot,
            commands::reports::get_class_recap,
            commands::reports::get_buku_induk,
            excel::export_grades_excel,
            excel::import_grades_excel,
            sync::get_sync_config,
            sync::save_sync_config,
            sync::list_sync_outbox,
            sync::list_audit_logs,
            sync::test_supabase_connection,
            sync::push_outbox_to_supabase,
            sync::backup_sqlite_db,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::commands::grading::{compute_predicate, generate_auto_description};
    use super::commands::tp_generator::generate_tp_items_from_text;
    use super::db::DbState;
    use super::excel::{import_grades_from_path, write_grades_template_to_path};
    use rusqlite::params;
    use std::collections::HashMap;

    #[test]
    fn default_offline_session_and_cp_catalog_work() {
        let state = DbState::open_in_memory().expect("open in-memory db");
        let session = state.require_session().expect("auto session available without login");
        assert!(!session.is_demo);
        assert_eq!(session.education_level_code, "SD");

        let conn = state.conn.lock().unwrap();
        let cp_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM capaian_pembelajaran", [], |r| r.get(0))
            .expect("count cp");
        assert!(cp_count > 100);
    }

    #[test]
    fn offline_tp_generator_splits_cp_into_competency_and_scope() {
        let cp_text = "Memiliki pemahaman dan intuisi bilangan (number sense) pada bilangan cacah sampai 10.000; membaca, menulis, membandingkan, dan mengurutkan bilangan; serta menyelesaikan operasi perkalian dan pembagian.";
        let grades = vec![(3, 3, "Kelas 3".to_string()), (4, 4, "Kelas 4".to_string())];
        let mut existing = HashMap::new();
        existing.insert(4, 2);

        let items = generate_tp_items_from_text(
            cp_text,
            "MTK",
            &grades,
            &existing,
            "AUTO_SPLIT",
            140,
            "RAPOR",
        );

        assert_eq!(items.len(), 3);
        assert_eq!(items[0].tp_code, "TP.MTK.3.1");
        assert_eq!(items[1].tp_code, "TP.MTK.3.2");
        assert_eq!(items[2].tp_code, "TP.MTK.4.3");
        assert!(items.iter().all(|i| i.description.chars().count() <= 140));
        assert!(items[1].competency.contains("Membaca"));
    }

    #[test]
    fn grading_predicate_and_description_work() {
        assert_eq!(compute_predicate(95.0), "A");
        assert_eq!(compute_predicate(84.5), "B");
        assert_eq!(compute_predicate(72.0), "C");
        assert_eq!(compute_predicate(60.0), "D");

        let desc = generate_auto_description(
            "Ahmad Fauzi",
            Some("membaca bilangan cacah"),
            Some("pembagian bersusun"),
            88.0,
        );
        assert!(desc.contains("Ahmad"));
        assert!(desc.contains("baik"));
        assert!(desc.contains("membaca bilangan cacah"));
        assert!(desc.contains("pembagian bersusun"));
    }

    #[test]
    fn excel_roundtrip_and_outbox_work() {
        let state = DbState::open_in_memory().expect("open in-memory db");
        let conn = state.conn.lock().unwrap();
        let grade4_id: i64 = conn
            .query_row(
                "SELECT id FROM grade_levels WHERE education_level_code = 'SD' AND grade_number = 4",
                [],
                |r| r.get(0),
            )
            .expect("grade 4");
        let class_id = "44444444-4444-4444-4444-444444444441";
        conn.execute(
            "INSERT INTO class_groups (id, school_id, academic_year_id, grade_level_id, name, capacity)
             VALUES (?1, '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', ?2, '4A', 32)",
            params![class_id, grade4_id],
        )
        .expect("insert class");
        for i in 1..=3 {
            let sid = format!("stu-test-0{i}");
            let eid = format!("enr-test-0{i}");
            conn.execute(
                "INSERT INTO students (id, school_id, nis, nisn, full_name, gender, status)
                 VALUES (?1, '11111111-1111-1111-1111-111111111111', ?2, ?3, ?4, 'L', 'AKTIF')",
                params![sid, format!("20260{i}"), format!("0150000{i}"), format!("Siswa Uji {i}")],
            )
            .expect("insert student");
            conn.execute(
                "INSERT INTO student_enrollments (id, school_id, academic_year_id, class_group_id, student_id, attendance_number, enrollment_status)
                 VALUES (?1, '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', ?2, ?3, ?4, 'AKTIF')",
                params![eid, class_id, sid, i],
            )
            .expect("insert enrollment");
        }

        let tmp_dir = std::env::temp_dir();
        let xlsx_path = tmp_dir.join("test_erapor_roundtrip.xlsx");

        let count = write_grades_template_to_path(
            &conn,
            "11111111-1111-1111-1111-111111111111",
            "33333333-3333-3333-3333-333333333333",
            class_id,
            "sub-sd-mtk",
            "AKHIR_SEMESTER",
            &xlsx_path,
        )
        .expect("write excel template");
        assert_eq!(count, 3);
        assert!(xlsx_path.exists());

        let res = import_grades_from_path(
            &conn,
            "11111111-1111-1111-1111-111111111111",
            "22222222-2222-2222-2222-222222222222",
            "33333333-3333-3333-3333-333333333333",
            "sub-sd-mtk",
            "AKHIR_SEMESTER",
            &xlsx_path,
        )
        .expect("import excel");
        assert_eq!(res.total_rows, 3);
        assert_eq!(res.failed_rows, 3);

        let _ = std::fs::remove_file(&xlsx_path);
    }
}
