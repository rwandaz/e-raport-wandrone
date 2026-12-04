-- ============================================================================
-- SISTEM DATABASE E-RAPOR KURIKULUM MERDEKA (MULTI-JENJANG & MULTI-TENANT)
-- Target DBMS : PostgreSQL 15+ (Kompatibel dengan Supabase / Cloud SQL)
-- Referensi   : SK Kepala BSKAP No. 046/H/KR/2025 (Mapel Umum)
--               SK Kepala BKPDM No. 020 Tahun 2026 (Mapel Agama)
--               SK Dirjen Pendis No. 9941 Tahun 2025 (Madrasah - Opsional)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- DOMAIN 1: MULTI-TENANCY, AUTENTIKASI, RBAC & AUDIT LOG
-- ============================================================================

CREATE TABLE schools (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    npsn                 VARCHAR(16) UNIQUE,
    nss                  VARCHAR(32),
    name                 VARCHAR(200) NOT NULL,
    education_level_code VARCHAR(10) NOT NULL,
    email                VARCHAR(150),
    phone                VARCHAR(30),
    website              VARCHAR(200),
    address              TEXT NOT NULL,
    village              VARCHAR(100),
    district             VARCHAR(100),
    city                 VARCHAR(100) NOT NULL,
    province             VARCHAR(100) NOT NULL,
    postal_code          VARCHAR(10),
    logo_url             TEXT,
    principal_name       VARCHAR(150),
    principal_nip        VARCHAR(30),
    is_demo              BOOLEAN NOT NULL DEFAULT FALSE,
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name     VARCHAR(150) NOT NULL,
    nip           VARCHAR(30),
    nuptk         VARCHAR(30),
    phone         VARCHAR(30),
    avatar_url    TEXT,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE school_memberships (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id  UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role       VARCHAR(30) NOT NULL CHECK (role IN ('super_admin', 'school_operator', 'principal', 'teacher')),
    is_active  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, user_id, role)
);

CREATE TABLE audit_logs (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id  UUID REFERENCES schools(id) ON DELETE SET NULL,
    user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    action     VARCHAR(30) NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'LOCK', 'UNLOCK', 'EXPORT', 'IMPORT', 'LOGIN')),
    table_name VARCHAR(80) NOT NULL,
    record_id  UUID,
    old_values JSONB,
    new_values JSONB,
    ip_address VARCHAR(45),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- DOMAIN 2: STRUKTUR JENJANG, FASE, TAHUN AJARAN & MATA PELAJARAN
-- ============================================================================

CREATE TABLE education_levels (
    code      VARCHAR(10) PRIMARY KEY,
    name      VARCHAR(100) NOT NULL,
    min_grade SMALLINT NOT NULL CHECK (min_grade >= 0),
    max_grade SMALLINT NOT NULL CHECK (max_grade <= 12),
    ministry  VARCHAR(20) NOT NULL CHECK (ministry IN ('KEMENDIKDASMEN', 'KEMENAG'))
);

ALTER TABLE schools
    ADD CONSTRAINT fk_schools_education_level
    FOREIGN KEY (education_level_code) REFERENCES education_levels(code) ON UPDATE CASCADE;

CREATE TABLE phases (
    code        VARCHAR(10) PRIMARY KEY,
    name        VARCHAR(60) NOT NULL,
    description TEXT
);

CREATE TABLE grade_levels (
    id                   SERIAL PRIMARY KEY,
    education_level_code VARCHAR(10) NOT NULL REFERENCES education_levels(code) ON DELETE RESTRICT,
    phase_code           VARCHAR(10) NOT NULL REFERENCES phases(code) ON DELETE RESTRICT,
    grade_number         SMALLINT NOT NULL CHECK (grade_number BETWEEN 0 AND 12),
    label                VARCHAR(30) NOT NULL,
    UNIQUE (education_level_code, grade_number)
);

CREATE TABLE academic_years (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id            UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    year_label           VARCHAR(20) NOT NULL, -- contoh: '2026/2027'
    semester             SMALLINT NOT NULL CHECK (semester IN (1, 2)),
    start_date           DATE,
    end_date             DATE,
    midterm_report_date  DATE,
    final_report_date    DATE,
    is_active            BOOLEAN NOT NULL DEFAULT FALSE,
    is_midterm_locked    BOOLEAN NOT NULL DEFAULT FALSE,
    is_final_locked      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, year_label, semester)
);

CREATE TABLE subjects (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id            UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    code                 VARCHAR(30) NOT NULL,
    name                 VARCHAR(150) NOT NULL,
    short_name           VARCHAR(40),
    subject_group        VARCHAR(20) NOT NULL CHECK (subject_group IN ('UMUM', 'AGAMA', 'PILIHAN', 'MUATAN_LOKAL', 'KEJURUAN')),
    education_level_code VARCHAR(10) NOT NULL REFERENCES education_levels(code),
    sort_order           SMALLINT NOT NULL DEFAULT 1,
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, code)
);

-- ============================================================================
-- DOMAIN 3: REGULASI CAPAIAN PEMBELAJARAN (CP) & TUJUAN PEMBELAJARAN (TP)
-- ============================================================================

CREATE TABLE regulation_versions (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code           VARCHAR(40) NOT NULL UNIQUE, -- contoh: 'BSKAP-046-2025', 'BKPDM-020-2026'
    title          VARCHAR(250) NOT NULL,
    issuing_body   VARCHAR(150) NOT NULL,
    effective_date DATE NOT NULL,
    scope_note     TEXT,
    document_url   TEXT,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE capaian_pembelajaran (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    regulation_version_id UUID NOT NULL REFERENCES regulation_versions(id) ON DELETE RESTRICT,
    education_level_code  VARCHAR(10) NOT NULL REFERENCES education_levels(code),
    phase_code            VARCHAR(10) NOT NULL REFERENCES phases(code),
    subject_code          VARCHAR(30) NOT NULL,
    subject_name          VARCHAR(150) NOT NULL,
    element_name          VARCHAR(150) NOT NULL,
    cp_code               VARCHAR(50) NOT NULL,
    description           TEXT NOT NULL,
    sort_order            SMALLINT NOT NULL DEFAULT 1,
    UNIQUE (regulation_version_id, education_level_code, phase_code, cp_code)
);

CREATE TABLE tujuan_pembelajaran (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id          UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id   UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    subject_id         UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    grade_level_id     INTEGER NOT NULL REFERENCES grade_levels(id),
    cp_id              UUID REFERENCES capaian_pembelajaran(id) ON DELETE SET NULL,
    tp_code            VARCHAR(40) NOT NULL,
    description        TEXT NOT NULL,
    target_semester    SMALLINT NOT NULL CHECK (target_semester IN (1, 2)),
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, academic_year_id, subject_id, grade_level_id, tp_code)
);

-- ============================================================================
-- DOMAIN 4: ROMBONGAN BELAJAR, PENUGASAN GURU & PESERTA DIDIK (BUKU INDUK)
-- ============================================================================

CREATE TABLE class_groups (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id           UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id    UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    grade_level_id      INTEGER NOT NULL REFERENCES grade_levels(id),
    name                VARCHAR(50) NOT NULL, -- contoh: '4A', 'VII-B', 'XI IPA 1'
    homeroom_teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
    capacity            SMALLINT DEFAULT 36,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, academic_year_id, name)
);

CREATE TABLE class_tp_plans (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_group_id         UUID NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    subject_id             UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    tujuan_pembelajaran_id UUID NOT NULL REFERENCES tujuan_pembelajaran(id) ON DELETE CASCADE,
    is_midterm_target      BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order             SMALLINT NOT NULL DEFAULT 1,
    UNIQUE (class_group_id, subject_id, tujuan_pembelajaran_id)
);

CREATE TABLE teaching_assignments (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id        UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    class_group_id   UUID NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    subject_id       UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    teacher_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (class_group_id, subject_id, teacher_id)
);

CREATE TABLE students (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id       UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    nis             VARCHAR(30),
    nisn            VARCHAR(20),
    nik             VARCHAR(20),
    full_name       VARCHAR(150) NOT NULL,
    gender          CHAR(1) NOT NULL CHECK (gender IN ('L', 'P')),
    birth_place     VARCHAR(100),
    birth_date      DATE,
    religion        VARCHAR(30),
    family_status   VARCHAR(50), -- contoh: 'Anak Kandung'
    child_order     SMALLINT,
    address         TEXT,
    phone           VARCHAR(30),
    previous_school VARCHAR(150),
    accepted_date   DATE,
    accepted_grade  VARCHAR(20),
    father_name     VARCHAR(150),
    father_job      VARCHAR(100),
    mother_name     VARCHAR(150),
    mother_job      VARCHAR(100),
    guardian_name   VARCHAR(150),
    guardian_job    VARCHAR(100),
    guardian_phone  VARCHAR(30),
    parent_address  TEXT,
    photo_url       TEXT,
    status          VARCHAR(20) NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'LULUS', 'PINDAH', 'KELUAR')),
    graduated_date  DATE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, nis),
    UNIQUE (school_id, nisn)
);

CREATE TABLE student_enrollments (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id         UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id  UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    class_group_id    UUID NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    student_id        UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    attendance_number SMALLINT,
    enrollment_status VARCHAR(20) NOT NULL DEFAULT 'AKTIF' CHECK (enrollment_status IN ('AKTIF', 'MUTASI_MASUK', 'MUTASI_KELUAR', 'NAIK_KELAS', 'TINGGAL_KELAS', 'LULUS')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (academic_year_id, student_id)
);

-- ============================================================================
-- DOMAIN 5: PENILAIAN INTRAKURIKULER & EKSPOR/IMPOR EXCEL
-- ============================================================================

CREATE TABLE assessments (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id          UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id   UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    class_group_id     UUID NOT NULL REFERENCES class_groups(id) ON DELETE CASCADE,
    subject_id         UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    assessment_type    VARCHAR(30) NOT NULL CHECK (assessment_type IN ('FORMATIF', 'SUMATIF_LINGKUP', 'SUMATIF_TENGAH_SEMESTER', 'SUMATIF_AKHIR_SEMESTER')),
    title              VARCHAR(150) NOT NULL,
    assessment_date    DATE,
    weight             NUMERIC(5,2) NOT NULL DEFAULT 1.00 CHECK (weight >= 0),
    max_score          NUMERIC(5,2) NOT NULL DEFAULT 100.00 CHECK (max_score > 0),
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE student_tp_scores (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id              UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id  UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    assessment_id          UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    tujuan_pembelajaran_id UUID NOT NULL REFERENCES tujuan_pembelajaran(id) ON DELETE CASCADE,
    score                  NUMERIC(5,2) CHECK (score BETWEEN 0 AND 100),
    is_achieved            BOOLEAN,
    note                   TEXT,
    updated_by_user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, assessment_id, tujuan_pembelajaran_id)
);

CREATE TABLE student_subject_summaries (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id      UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    subject_id            UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    period_type           VARCHAR(20) NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    final_score           NUMERIC(5,2) CHECK (final_score BETWEEN 0 AND 100),
    predicate             VARCHAR(5),
    highest_tp_id         UUID REFERENCES tujuan_pembelajaran(id) ON DELETE SET NULL,
    lowest_tp_id          UUID REFERENCES tujuan_pembelajaran(id) ON DELETE SET NULL,
    auto_description      TEXT,
    final_description     TEXT,
    is_manual_override    BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by_user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, subject_id, period_type)
);

CREATE TABLE excel_import_logs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id        UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id UUID REFERENCES academic_years(id) ON DELETE SET NULL,
    user_id          UUID REFERENCES users(id) ON DELETE SET NULL,
    import_type      VARCHAR(30) NOT NULL CHECK (import_type IN ('SISWA', 'GURU', 'TP', 'NILAI_MAPEL', 'KEHADIRAN', 'EKSKUL', 'P5')),
    file_name        VARCHAR(255) NOT NULL,
    total_rows       INTEGER NOT NULL DEFAULT 0,
    success_rows     INTEGER NOT NULL DEFAULT 0,
    failed_rows      INTEGER NOT NULL DEFAULT 0,
    error_details    JSONB,
    status           VARCHAR(20) NOT NULL CHECK (status IN ('PENDING', 'SUCCESS', 'PARTIAL', 'FAILED')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- DOMAIN 6: KOKURIKULER (P5), EKSTRAKURIKULER, KEHADIRAN & CATATAN WALI KELAS
-- ============================================================================

CREATE TABLE p5_dimensions (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code               VARCHAR(30) NOT NULL UNIQUE,
    dimension_name     VARCHAR(120) NOT NULL,
    element_name       VARCHAR(150) NOT NULL,
    sub_element_name   VARCHAR(200) NOT NULL,
    phase_code         VARCHAR(10) NOT NULL REFERENCES phases(code),
    target_description TEXT NOT NULL
);

CREATE TABLE p5_projects (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id        UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    grade_level_id   INTEGER NOT NULL REFERENCES grade_levels(id),
    theme_name       VARCHAR(150) NOT NULL,
    project_title    VARCHAR(200) NOT NULL,
    description      TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE p5_project_targets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    p5_project_id   UUID NOT NULL REFERENCES p5_projects(id) ON DELETE CASCADE,
    p5_dimension_id UUID NOT NULL REFERENCES p5_dimensions(id) ON DELETE RESTRICT,
    UNIQUE (p5_project_id, p5_dimension_id)
);

CREATE TABLE p5_student_assessments (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    p5_project_id         UUID NOT NULL REFERENCES p5_projects(id) ON DELETE CASCADE,
    p5_dimension_id       UUID NOT NULL REFERENCES p5_dimensions(id) ON DELETE RESTRICT,
    achievement_level     VARCHAR(5) NOT NULL CHECK (achievement_level IN ('MB', 'SB', 'BSH', 'SAB')), -- Mulai/Sedang/Berkembang Sesuai Harapan/Sangat Berkembang
    process_note          TEXT,
    updated_by_user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, p5_project_id, p5_dimension_id)
);

CREATE TABLE extracurriculars (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id     UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name          VARCHAR(120) NOT NULL,
    coach_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (school_id, name)
);

CREATE TABLE student_extracurriculars (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    extracurricular_id    UUID NOT NULL REFERENCES extracurriculars(id) ON DELETE CASCADE,
    predicate             VARCHAR(20) NOT NULL CHECK (predicate IN ('Sangat Baik', 'Baik', 'Cukup', 'Kurang')),
    description           TEXT,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, extracurricular_id)
);

CREATE TABLE student_attendance (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    period_type           VARCHAR(20) NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    sick_days             SMALLINT NOT NULL DEFAULT 0 CHECK (sick_days >= 0),
    permission_days       SMALLINT NOT NULL DEFAULT 0 CHECK (permission_days >= 0),
    absent_days           SMALLINT NOT NULL DEFAULT 0 CHECK (absent_days >= 0),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, period_type)
);

CREATE TABLE homeroom_notes (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
    period_type           VARCHAR(20) NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    teacher_note          TEXT,
    promotion_status      VARCHAR(20) CHECK (promotion_status IN ('NAIK_KELAS', 'TINGGAL_KELAS', 'LULUS', 'TIDAK_LULUS')),
    next_grade_label      VARCHAR(30),
    updated_by_user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, period_type)
);

-- ============================================================================
-- DOMAIN 7: FINALISASI & SNAPSHOT CETAK RAPOR / BUKU INDUK (IMMUTABLE ARCHIVE)
-- ============================================================================

CREATE TABLE report_card_snapshots (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    academic_year_id      UUID NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
    student_enrollment_id UUID NOT NULL REFERENCES student_enrollments(id) ON DELETE RESTRICT,
    report_type           VARCHAR(20) NOT NULL CHECK (report_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    school_snapshot       JSONB NOT NULL,
    student_snapshot      JSONB NOT NULL,
    scores_snapshot       JSONB NOT NULL,
    p5_snapshot           JSONB,
    attendance_snapshot   JSONB,
    principal_name        VARCHAR(150),
    principal_nip         VARCHAR(30),
    homeroom_teacher_name VARCHAR(150),
    homeroom_teacher_nip  VARCHAR(30),
    report_place          VARCHAR(100),
    report_date           DATE,
    pdf_url               TEXT,
    is_finalized          BOOLEAN NOT NULL DEFAULT FALSE,
    finalized_by_user_id  UUID REFERENCES users(id) ON DELETE SET NULL,
    finalized_at          TIMESTAMPTZ,
    UNIQUE (student_enrollment_id, report_type)
);

-- ============================================================================
-- INDEKS PERFORMA (OPTIMASI BEBAN PUNCAK MUSIM RAPOR)
-- ============================================================================

CREATE INDEX idx_memberships_user           ON school_memberships(user_id);
CREATE INDEX idx_academic_years_active      ON academic_years(school_id, is_active);
CREATE INDEX idx_cp_lookup                  ON capaian_pembelajaran(regulation_version_id, education_level_code, phase_code, subject_code);
CREATE INDEX idx_tp_lookup                  ON tujuan_pembelajaran(school_id, academic_year_id, subject_id, grade_level_id);
CREATE INDEX idx_students_school_name       ON students(school_id, full_name);
CREATE INDEX idx_enrollments_class          ON student_enrollments(class_group_id, student_id);
CREATE INDEX idx_assessments_class_subject  ON assessments(class_group_id, subject_id);
CREATE INDEX idx_tp_scores_enrollment       ON student_tp_scores(student_enrollment_id, tujuan_pembelajaran_id);
CREATE INDEX idx_summaries_enrollment       ON student_subject_summaries(student_enrollment_id, period_type);
CREATE INDEX idx_p5_assessments_enrollment  ON p5_student_assessments(student_enrollment_id);
CREATE INDEX idx_snapshots_year_type        ON report_card_snapshots(school_id, academic_year_id, report_type);
CREATE INDEX idx_audit_logs_school_time     ON audit_logs(school_id, created_at DESC);
