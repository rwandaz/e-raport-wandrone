-- ============================================================================
-- SQL VIEWS UNTUK 4 OUTPUT UTAMA LAPORAN E-RAPOR
-- 1. Rapor Tengah Semester   (vw_rapor_tengah_semester)
-- 2. Rapor Semester          (vw_rapor_semester)
-- 3. Buku Induk Siswa        (vw_buku_induk_siswa)
-- 4. Rekap Nilai Kelas       (vw_rekap_nilai_kelas)
-- ============================================================================

-- 1. VIEW RAPOR TENGAH SEMESTER
CREATE OR REPLACE VIEW vw_rapor_tengah_semester AS
SELECT
    sc.id                    AS school_id,
    sc.name                  AS school_name,
    ay.year_label,
    ay.semester,
    ay.midterm_report_date   AS report_date,
    cg.id                    AS class_group_id,
    cg.name                  AS class_name,
    gl.label                 AS grade_label,
    gl.phase_code,
    st.id                    AS student_id,
    st.nis,
    st.nisn,
    st.full_name             AS student_name,
    se.attendance_number,
    sb.code                  AS subject_code,
    sb.name                  AS subject_name,
    sb.subject_group,
    sb.sort_order            AS subject_order,
    sss.final_score,
    sss.predicate,
    sss.final_description,
    att.sick_days,
    att.permission_days,
    att.absent_days,
    hn.teacher_note          AS homeroom_note
FROM student_enrollments se
JOIN schools sc            ON sc.id = se.school_id
JOIN academic_years ay     ON ay.id = se.academic_year_id
JOIN class_groups cg       ON cg.id = se.class_group_id
JOIN grade_levels gl       ON gl.id = cg.grade_level_id
JOIN students st           ON st.id = se.student_id
LEFT JOIN student_subject_summaries sss
       ON sss.student_enrollment_id = se.id
      AND sss.period_type = 'TENGAH_SEMESTER'
LEFT JOIN subjects sb      ON sb.id = sss.subject_id
LEFT JOIN student_attendance att
       ON att.student_enrollment_id = se.id
      AND att.period_type = 'TENGAH_SEMESTER'
LEFT JOIN homeroom_notes hn
       ON hn.student_enrollment_id = se.id
      AND hn.period_type = 'TENGAH_SEMESTER';

-- 2. VIEW RAPOR SEMESTER (SEMESTER 1 & SEMESTER 2)
CREATE OR REPLACE VIEW vw_rapor_semester AS
SELECT
    sc.id                    AS school_id,
    sc.name                  AS school_name,
    sc.principal_name,
    sc.principal_nip,
    ay.year_label,
    ay.semester,
    ay.final_report_date     AS report_date,
    cg.id                    AS class_group_id,
    cg.name                  AS class_name,
    u_wali.full_name         AS homeroom_teacher_name,
    u_wali.nip               AS homeroom_teacher_nip,
    gl.label                 AS grade_label,
    gl.phase_code,
    st.id                    AS student_id,
    st.nis,
    st.nisn,
    st.full_name             AS student_name,
    se.id                    AS student_enrollment_id,
    se.attendance_number,
    sb.code                  AS subject_code,
    sb.name                  AS subject_name,
    sb.subject_group,
    sb.sort_order            AS subject_order,
    sss.final_score,
    sss.predicate,
    sss.final_description,
    att.sick_days,
    att.permission_days,
    att.absent_days,
    hn.teacher_note          AS homeroom_note,
    hn.promotion_status,
    hn.next_grade_label
FROM student_enrollments se
JOIN schools sc            ON sc.id = se.school_id
JOIN academic_years ay     ON ay.id = se.academic_year_id
JOIN class_groups cg       ON cg.id = se.class_group_id
JOIN grade_levels gl       ON gl.id = cg.grade_level_id
JOIN students st           ON st.id = se.student_id
LEFT JOIN users u_wali     ON u_wali.id = cg.homeroom_teacher_id
LEFT JOIN student_subject_summaries sss
       ON sss.student_enrollment_id = se.id
      AND sss.period_type = 'AKHIR_SEMESTER'
LEFT JOIN subjects sb      ON sb.id = sss.subject_id
LEFT JOIN student_attendance att
       ON att.student_enrollment_id = se.id
      AND att.period_type = 'AKHIR_SEMESTER'
LEFT JOIN homeroom_notes hn
       ON hn.student_enrollment_id = se.id
      AND hn.period_type = 'AKHIR_SEMESTER';

-- 3. VIEW BUKU INDUK SISWA (HISTORI LINTAS TAHUN AJARAN & SEMESTER)
CREATE OR REPLACE VIEW vw_buku_induk_siswa AS
SELECT
    st.school_id,
    st.id                    AS student_id,
    st.nis,
    st.nisn,
    st.nik,
    st.full_name,
    st.gender,
    st.birth_place,
    st.birth_date,
    st.religion,
    st.father_name,
    st.mother_name,
    st.previous_school,
    st.accepted_date,
    st.accepted_grade,
    st.status                AS student_status,
    st.graduated_date,
    ay.year_label,
    ay.semester,
    gl.grade_number,
    gl.label                 AS grade_label,
    cg.name                  AS class_name,
    se.enrollment_status,
    rcs.is_finalized,
    rcs.finalized_at,
    rcs.scores_snapshot,
    rcs.p5_snapshot,
    rcs.attendance_snapshot,
    rcs.principal_name       AS archived_principal_name,
    rcs.homeroom_teacher_name AS archived_homeroom_name
FROM students st
JOIN student_enrollments se       ON se.student_id = st.id
JOIN academic_years ay            ON ay.id = se.academic_year_id
JOIN class_groups cg              ON cg.id = se.class_group_id
JOIN grade_levels gl              ON gl.id = cg.grade_level_id
LEFT JOIN report_card_snapshots rcs
       ON rcs.student_enrollment_id = se.id
      AND rcs.report_type = 'AKHIR_SEMESTER'
ORDER BY st.full_name, ay.year_label, ay.semester;

-- 4. VIEW REKAP NILAI KELAS (MATRIKS RINGKAS PER ROMBEL)
CREATE OR REPLACE VIEW vw_rekap_nilai_kelas AS
SELECT
    se.school_id,
    ay.year_label,
    ay.semester,
    cg.id                    AS class_group_id,
    cg.name                  AS class_name,
    se.attendance_number,
    st.nis,
    st.nisn,
    st.full_name             AS student_name,
    sb.id                    AS subject_id,
    sb.code                  AS subject_code,
    sb.name                  AS subject_name,
    sss.period_type,
    sss.final_score,
    sss.predicate,
    ROUND(AVG(sss.final_score) OVER (PARTITION BY se.id, sss.period_type), 2) AS student_average_score
FROM student_enrollments se
JOIN academic_years ay     ON ay.id = se.academic_year_id
JOIN class_groups cg       ON cg.id = se.class_group_id
JOIN students st           ON st.id = se.student_id
JOIN student_subject_summaries sss ON sss.student_enrollment_id = se.id
JOIN subjects sb           ON sb.id = sss.subject_id
ORDER BY cg.name, se.attendance_number, st.full_name, sb.sort_order;
