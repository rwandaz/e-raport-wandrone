PRAGMA foreign_keys = ON;

-- ============================================================================
-- DOMAIN 1: MULTI-TENANCY, AUTENTIKASI, RBAC & AUDIT LOG
-- ============================================================================

CREATE TABLE IF NOT EXISTS education_levels (
    code      TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    min_grade INTEGER NOT NULL CHECK (min_grade >= 0),
    max_grade INTEGER NOT NULL CHECK (max_grade <= 12),
    ministry  TEXT NOT NULL CHECK (ministry IN ('KEMENDIKDASMEN', 'KEMENAG'))
);

CREATE TABLE IF NOT EXISTS schools (
    id                   TEXT PRIMARY KEY,
    npsn                 TEXT UNIQUE,
    nss                  TEXT,
    name                 TEXT NOT NULL,
    education_level_code TEXT NOT NULL REFERENCES education_levels(code) ON UPDATE CASCADE,
    email                TEXT,
    phone                TEXT,
    website              TEXT,
    address              TEXT NOT NULL,
    village              TEXT,
    district             TEXT,
    city                 TEXT NOT NULL,
    province             TEXT NOT NULL,
    postal_code          TEXT,
    logo_url             TEXT,
    principal_name       TEXT,
    principal_nip        TEXT,
    is_demo              INTEGER NOT NULL DEFAULT 0,
    is_active            INTEGER NOT NULL DEFAULT 1,
    created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    username      TEXT UNIQUE,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name     TEXT NOT NULL,
    nip           TEXT,
    nuptk         TEXT,
    phone         TEXT,
    avatar_url    TEXT,
    is_active     INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS school_memberships (
    id         TEXT PRIMARY KEY,
    school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role       TEXT NOT NULL CHECK (role IN ('super_admin', 'school_operator', 'principal', 'teacher')),
    is_active  INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (school_id, user_id, role)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id         TEXT PRIMARY KEY,
    school_id  TEXT REFERENCES schools(id) ON DELETE SET NULL,
    user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    action     TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'LOCK', 'UNLOCK', 'EXPORT', 'IMPORT', 'LOGIN')),
    table_name TEXT NOT NULL,
    record_id  TEXT,
    old_values TEXT,
    new_values TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ============================================================================
-- DOMAIN 2: STRUKTUR JENJANG, FASE, TAHUN AJARAN & MATA PELAJARAN
-- ============================================================================

CREATE TABLE IF NOT EXISTS phases (
    code        TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS grade_levels (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    education_level_code TEXT NOT NULL REFERENCES education_levels(code) ON DELETE RESTRICT,
    phase_code           TEXT NOT NULL REFERENCES phases(code) ON DELETE RESTRICT,
    grade_number         INTEGER NOT NULL CHECK (grade_number BETWEEN 0 AND 12),
    label                TEXT NOT NULL,
    UNIQUE (education_level_code, grade_number)
);

CREATE TABLE IF NOT EXISTS academic_years (
    id                  TEXT PRIMARY KEY,
    school_id           TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    year_label          TEXT NOT NULL,
    semester            INTEGER NOT NULL CHECK (semester IN (1, 2)),
    start_date          TEXT,
    end_date            TEXT,
    midterm_report_date TEXT,
    final_report_date   TEXT,
    is_active           INTEGER NOT NULL DEFAULT 0,
    is_midterm_locked   INTEGER NOT NULL DEFAULT 0,
    is_final_locked     INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (school_id, year_label, semester)
);

CREATE TABLE IF NOT EXISTS subjects (
    id                   TEXT PRIMARY KEY,
    school_id            TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    code                 TEXT NOT NULL,
    name                 TEXT NOT NULL,
    short_name           TEXT,
    subject_group        TEXT NOT NULL CHECK (subject_group IN ('UMUM', 'AGAMA', 'PILIHAN', 'MUATAN_LOKAL', 'KEJURUAN')),
    education_level_code TEXT NOT NULL REFERENCES education_levels(code),
    sort_order           INTEGER NOT NULL DEFAULT 1,
    is_active            INTEGER NOT NULL DEFAULT 1,
    created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (school_id, code)
);

-- ============================================================================
-- DOMAIN 3: REGULASI CAPAIAN PEMBELAJARAN (CP) & TUJUAN PEMBELAJARAN (TP)
-- ============================================================================

CREATE TABLE IF NOT EXISTS regulation_versions (
    id             TEXT PRIMARY KEY,
    code           TEXT NOT NULL UNIQUE,
    title          TEXT NOT NULL,
    issuing_body   TEXT NOT NULL,
    effective_date TEXT NOT NULL,
    scope_note     TEXT,
    document_url   TEXT,
    is_active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS capaian_pembelajaran (
    id                    TEXT PRIMARY KEY,
    regulation_version_id TEXT NOT NULL REFERENCES regulation_versions(id) ON DELETE RESTRICT,
    education_level_code  TEXT NOT NULL REFERENCES education_levels(code),
    phase_code            TEXT NOT NULL REFERENCES phases(code),
    subject_code          TEXT NOT NULL,
    subject_name          TEXT NOT NULL,
    element_name          TEXT NOT NULL,
    cp_code               TEXT NOT NULL,
    description           TEXT NOT NULL,
    sort_order            INTEGER NOT NULL DEFAULT 1,
    UNIQUE (regulation_version_id, education_level_code, phase_code, cp_code)
);

CREATE TABLE IF NOT EXISTS tujuan_pembelajaran (
    id                 TEXT PRIMARY KEY,
    school_id          TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id   TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    subject_id         TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    grade_level_id     INTEGER NOT NULL REFERENCES grade_levels(id),
    cp_id              TEXT REFERENCES capaian_pembelajaran(id) ON DELETE SET NULL,
    tp_code            TEXT NOT NULL,
    description        TEXT NOT NULL,
    target_semester    INTEGER NOT NULL CHECK (target_semester IN (1, 2)),
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    is_active          INTEGER NOT NULL DEFAULT 1,
    created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (school_id, academic_year_id, subject_id, grade_level_id, tp_code)
);

-- ============================================================================
-- DOMAIN 4: ROMBONGAN BELAJAR, PENUGASAN GURU & PESERTA DIDIK (BUKU INDUK)
-- ============================================================================

CREATE TABLE IF NOT EXISTS class_groups (
    id                  TEXT PRIMARY KEY,
    school_id           TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id    TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    grade_level_id      INTEGER NOT NULL REFERENCES grade_levels(id),
    name                TEXT NOT NULL,
    homeroom_teacher_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    capacity            INTEGER DEFAULT 36,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (school_id, academic_year_id, name)
);

CREATE TABLE IF NOT EXISTS class_tp_plans (
    id                     TEXT PRIMARY KEY,
    class_group_id         TEXT NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    subject_id             TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    tujuan_pembelajaran_id TEXT NOT NULL REFERENCES tujuan_pembelajaran(id) ON DELETE CASCADE,
    is_midterm_target      INTEGER NOT NULL DEFAULT 0,
    sort_order             INTEGER NOT NULL DEFAULT 1,
    UNIQUE (class_group_id, subject_id, tujuan_pembelajaran_id)
);

CREATE TABLE IF NOT EXISTS teaching_assignments (
    id               TEXT PRIMARY KEY,
    school_id        TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    class_group_id   TEXT NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    subject_id       TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    teacher_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (class_group_id, subject_id, teacher_id)
);

CREATE TABLE IF NOT EXISTS students (
    id              TEXT PRIMARY KEY,
    school_id       TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    nis             TEXT,
    nisn            TEXT,
    nik             TEXT,
    full_name       TEXT NOT NULL,
    gender          TEXT NOT NULL CHECK (gender IN ('L', 'P')),
    birth_place     TEXT,
    birth_date      TEXT,
    religion        TEXT,
    family_status   TEXT,
    child_order     INTEGER,
    address         TEXT,
    phone           TEXT,
    previous_school TEXT,
    accepted_date   TEXT,
    accepted_grade  TEXT,
    father_name     TEXT,
    father_job      TEXT,
    mother_name     TEXT,
    mother_job      TEXT,
    guardian_name   TEXT,
    guardian_job    TEXT,
    guardian_phone  TEXT,
    parent_address  TEXT,
    photo_url       TEXT,
    status          TEXT NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'LULUS', 'PINDAH', 'KELUAR')),
    graduated_date  TEXT,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (school_id, nis),
    UNIQUE (school_id, nisn)
);

CREATE TABLE IF NOT EXISTS student_enrollments (
    id                TEXT PRIMARY KEY,
    school_id         TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id  TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    class_group_id    TEXT NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    student_id        TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    attendance_number INTEGER,
    enrollment_status TEXT NOT NULL DEFAULT 'AKTIF' CHECK (enrollment_status IN ('AKTIF', 'MUTASI_MASUK', 'MUTASI_KELUAR', 'NAIK_KELAS', 'TINGGAL_KELAS', 'LULUS')),
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (academic_year_id, student_id)
);

-- ============================================================================
-- DOMAIN 5: PENILAIAN INTRAKURIKULER & EKSPOR/IMPOR EXCEL
-- ============================================================================

CREATE TABLE IF NOT EXISTS assessments (
    id                 TEXT PRIMARY KEY,
    school_id          TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id   TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    class_group_id     TEXT NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    subject_id         TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    assessment_type    TEXT NOT NULL CHECK (assessment_type IN ('FORMATIF', 'SUMATIF_LINGKUP', 'SUMATIF_TENGAH_SEMESTER', 'SUMATIF_AKHIR_SEMESTER')),
    title              TEXT NOT NULL,
    assessment_date    TEXT,
    weight             REAL NOT NULL DEFAULT 1.0 CHECK (weight >= 0),
    max_score          REAL NOT NULL DEFAULT 100.0 CHECK (max_score > 0),
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS student_tp_scores (
    id                     TEXT PRIMARY KEY,
    school_id              TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id  TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    assessment_id          TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    tujuan_pembelajaran_id TEXT NOT NULL REFERENCES tujuan_pembelajaran(id) ON DELETE CASCADE,
    score                  REAL CHECK (score BETWEEN 0 AND 100),
    is_achieved            INTEGER,
    note                   TEXT,
    updated_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (student_enrollment_id, assessment_id, tujuan_pembelajaran_id)
);

CREATE TABLE IF NOT EXISTS student_subject_summaries (
    id                    TEXT PRIMARY KEY,
    school_id             TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id      TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    student_enrollment_id TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    subject_id            TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    period_type           TEXT NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    final_score           REAL CHECK (final_score BETWEEN 0 AND 100),
    predicate             TEXT,
    highest_tp_id         TEXT REFERENCES tujuan_pembelajaran(id) ON DELETE SET NULL,
    lowest_tp_id          TEXT REFERENCES tujuan_pembelajaran(id) ON DELETE SET NULL,
    auto_description      TEXT,
    final_description     TEXT,
    is_manual_override    INTEGER NOT NULL DEFAULT 0,
    updated_by_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (student_enrollment_id, subject_id, period_type)
);

CREATE TABLE IF NOT EXISTS excel_import_logs (
    id               TEXT PRIMARY KEY,
    school_id        TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id TEXT REFERENCES academic_years(id) ON DELETE SET NULL,
    user_id          TEXT REFERENCES users(id) ON DELETE SET NULL,
    import_type      TEXT NOT NULL CHECK (import_type IN ('SISWA', 'GURU', 'TP', 'NILAI_MAPEL', 'KEHADIRAN', 'EKSKUL', 'P5')),
    file_name        TEXT NOT NULL,
    total_rows       INTEGER NOT NULL DEFAULT 0,
    success_rows     INTEGER NOT NULL DEFAULT 0,
    failed_rows      INTEGER NOT NULL DEFAULT 0,
    error_details    TEXT,
    status           TEXT NOT NULL CHECK (status IN ('PENDING', 'SUCCESS', 'PARTIAL', 'FAILED')),
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ============================================================================
-- DOMAIN 6: KOKURIKULER (P5), EKSTRAKURIKULER, KEHADIRAN & CATATAN WALI KELAS
-- ============================================================================

CREATE TABLE IF NOT EXISTS p5_dimensions (
    id                 TEXT PRIMARY KEY,
    code               TEXT NOT NULL UNIQUE,
    dimension_name     TEXT NOT NULL,
    element_name       TEXT NOT NULL,
    sub_element_name   TEXT NOT NULL,
    phase_code         TEXT NOT NULL REFERENCES phases(code),
    target_description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS p5_projects (
    id               TEXT PRIMARY KEY,
    school_id        TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    grade_level_id   INTEGER NOT NULL REFERENCES grade_levels(id),
    theme_name       TEXT NOT NULL,
    project_title    TEXT NOT NULL,
    description      TEXT,
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS p5_project_targets (
    id              TEXT PRIMARY KEY,
    p5_project_id   TEXT NOT NULL REFERENCES p5_projects(id) ON DELETE CASCADE,
    p5_dimension_id TEXT NOT NULL REFERENCES p5_dimensions(id) ON DELETE RESTRICT,
    UNIQUE (p5_project_id, p5_dimension_id)
);

CREATE TABLE IF NOT EXISTS p5_student_assessments (
    id                    TEXT PRIMARY KEY,
    school_id             TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    p5_project_id         TEXT NOT NULL REFERENCES p5_projects(id) ON DELETE CASCADE,
    p5_dimension_id       TEXT NOT NULL REFERENCES p5_dimensions(id) ON DELETE RESTRICT,
    achievement_level     TEXT NOT NULL CHECK (achievement_level IN ('MB', 'SB', 'BSH', 'SAB')),
    process_note          TEXT,
    updated_by_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (student_enrollment_id, p5_project_id, p5_dimension_id)
);

CREATE TABLE IF NOT EXISTS extracurriculars (
    id            TEXT PRIMARY KEY,
    school_id     TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    coach_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    is_active     INTEGER NOT NULL DEFAULT 1,
    UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS student_extracurriculars (
    id                    TEXT PRIMARY KEY,
    school_id             TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    extracurricular_id    TEXT NOT NULL REFERENCES extracurriculars(id) ON DELETE CASCADE,
    predicate             TEXT NOT NULL CHECK (predicate IN ('Sangat Baik', 'Baik', 'Cukup', 'Kurang')),
    description           TEXT,
    updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (student_enrollment_id, extracurricular_id)
);

CREATE TABLE IF NOT EXISTS student_attendance (
    id                    TEXT PRIMARY KEY,
    school_id             TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    period_type           TEXT NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    sick_days             INTEGER NOT NULL DEFAULT 0 CHECK (sick_days >= 0),
    permission_days       INTEGER NOT NULL DEFAULT 0 CHECK (permission_days >= 0),
    absent_days           INTEGER NOT NULL DEFAULT 0 CHECK (absent_days >= 0),
    updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (student_enrollment_id, period_type)
);

CREATE TABLE IF NOT EXISTS homeroom_notes (
    id                    TEXT PRIMARY KEY,
    school_id             TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    period_type           TEXT NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    teacher_note          TEXT,
    promotion_status      TEXT CHECK (promotion_status IN ('NAIK_KELAS', 'TINGGAL_KELAS', 'LULUS', 'TIDAK_LULUS')),
    next_grade_label      TEXT,
    updated_by_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (student_enrollment_id, period_type)
);

-- ============================================================================
-- DOMAIN 7: FINALISASI & SNAPSHOT CETAK RAPOR / BUKU INDUK (IMMUTABLE ARCHIVE)
-- ============================================================================

CREATE TABLE IF NOT EXISTS report_card_snapshots (
    id                    TEXT PRIMARY KEY,
    school_id             TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id      TEXT NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
    student_enrollment_id TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE RESTRICT,
    report_type           TEXT NOT NULL CHECK (report_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    school_snapshot       TEXT NOT NULL,
    student_snapshot      TEXT NOT NULL,
    scores_snapshot       TEXT NOT NULL,
    p5_snapshot           TEXT,
    attendance_snapshot   TEXT,
    principal_name        TEXT,
    principal_nip         TEXT,
    homeroom_teacher_name TEXT,
    homeroom_teacher_nip  TEXT,
    report_place          TEXT,
    report_date           TEXT,
    pdf_url               TEXT,
    is_finalized          INTEGER NOT NULL DEFAULT 0,
    finalized_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
    finalized_at          TEXT,
    UNIQUE (student_enrollment_id, report_type)
);

-- ============================================================================
-- OFFLINE-FIRST SYNC ENGINE (OUTBOX & KONFIGURASI SUPABASE)
-- ============================================================================

CREATE TABLE IF NOT EXISTS sync_outbox (
    id           TEXT PRIMARY KEY,
    table_name   TEXT NOT NULL,
    record_id    TEXT NOT NULL,
    operation    TEXT NOT NULL CHECK (operation IN ('UPSERT', 'DELETE')),
    payload_json TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    attempts     INTEGER NOT NULL DEFAULT 0,
    last_error   TEXT,
    synced_at    TEXT
);

CREATE TABLE IF NOT EXISTS app_sync_state (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ============================================================================
-- INDEKS PERFORMA
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_memberships_user          ON school_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_academic_years_active     ON academic_years(school_id, is_active);
CREATE INDEX IF NOT EXISTS idx_cp_lookup                 ON capaian_pembelajaran(regulation_version_id, education_level_code, phase_code, subject_code);
CREATE INDEX IF NOT EXISTS idx_tp_lookup                 ON tujuan_pembelajaran(school_id, academic_year_id, subject_id, grade_level_id);
CREATE INDEX IF NOT EXISTS idx_students_school_name      ON students(school_id, full_name);
CREATE INDEX IF NOT EXISTS idx_enrollments_class         ON student_enrollments(class_group_id, student_id);
CREATE INDEX IF NOT EXISTS idx_assessments_class_subject ON assessments(class_group_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_tp_scores_enrollment      ON student_tp_scores(student_enrollment_id, tujuan_pembelajaran_id);
CREATE INDEX IF NOT EXISTS idx_summaries_enrollment      ON student_subject_summaries(student_enrollment_id, period_type);
CREATE INDEX IF NOT EXISTS idx_p5_assessments_enrollment ON p5_student_assessments(student_enrollment_id);
CREATE INDEX IF NOT EXISTS idx_snapshots_year_type       ON report_card_snapshots(school_id, academic_year_id, report_type);
CREATE INDEX IF NOT EXISTS idx_audit_logs_school_time    ON audit_logs(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_outbox_pending            ON sync_outbox(synced_at, created_at);
