-- ============================================================================
-- E-RAPORT By WanDrone APP — SUPABASE MULTI-TENANT SCHEMA & STRICT RLS
-- Setiap akun memiliki ruang data (school) terisolasi sendiri via RLS.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS private;

-- ============================================================================
-- 1. TABEL REFERENSI NASIONAL (READ-ONLY)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.education_levels (
    code      VARCHAR(10) PRIMARY KEY,
    name      VARCHAR(100) NOT NULL,
    min_grade SMALLINT NOT NULL CHECK (min_grade >= 0),
    max_grade SMALLINT NOT NULL CHECK (max_grade <= 12),
    ministry  VARCHAR(20) NOT NULL CHECK (ministry IN ('KEMENDIKDASMEN', 'KEMENAG'))
);

CREATE TABLE IF NOT EXISTS public.phases (
    code        VARCHAR(10) PRIMARY KEY,
    name        VARCHAR(60) NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS public.grade_levels (
    id                   SERIAL PRIMARY KEY,
    education_level_code VARCHAR(10) NOT NULL REFERENCES public.education_levels(code) ON DELETE RESTRICT,
    phase_code           VARCHAR(10) NOT NULL REFERENCES public.phases(code) ON DELETE RESTRICT,
    grade_number         SMALLINT NOT NULL CHECK (grade_number BETWEEN 0 AND 12),
    label                VARCHAR(30) NOT NULL,
    UNIQUE (education_level_code, grade_number)
);

CREATE TABLE IF NOT EXISTS public.regulation_versions (
    id             TEXT PRIMARY KEY,
    code           VARCHAR(40) NOT NULL UNIQUE,
    title          VARCHAR(250) NOT NULL,
    issuing_body   VARCHAR(150) NOT NULL,
    effective_date DATE NOT NULL,
    scope_note     TEXT,
    document_url   TEXT,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.capaian_pembelajaran (
    id                    TEXT PRIMARY KEY,
    regulation_version_id TEXT NOT NULL REFERENCES public.regulation_versions(id) ON DELETE RESTRICT,
    education_level_code  VARCHAR(10) NOT NULL REFERENCES public.education_levels(code),
    phase_code            VARCHAR(10) NOT NULL REFERENCES public.phases(code),
    subject_code          VARCHAR(30) NOT NULL,
    subject_name          VARCHAR(150) NOT NULL,
    element_name          VARCHAR(150) NOT NULL,
    cp_code               VARCHAR(50) NOT NULL,
    description           TEXT NOT NULL,
    sort_order            SMALLINT NOT NULL DEFAULT 1,
    UNIQUE (regulation_version_id, education_level_code, phase_code, cp_code)
);

CREATE TABLE IF NOT EXISTS public.p5_dimensions (
    id                 TEXT PRIMARY KEY,
    code               VARCHAR(30) NOT NULL UNIQUE,
    dimension_name     VARCHAR(150) NOT NULL,
    element_name       VARCHAR(150) NOT NULL,
    sub_element_name   VARCHAR(200) NOT NULL,
    phase_code         VARCHAR(10) NOT NULL REFERENCES public.phases(code),
    target_description TEXT NOT NULL
);

-- ============================================================================
-- 2. PENGGUNA, SEKOLAH & MULTI-TENANCY
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.users (
    id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email         VARCHAR(150) NOT NULL UNIQUE,
    phone         VARCHAR(30) UNIQUE,
    full_name     VARCHAR(150) NOT NULL,
    nip           VARCHAR(30),
    role          VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('super_admin', 'user')),
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.schools (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id        UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    npsn                 VARCHAR(16),
    nss                  VARCHAR(32),
    name                 VARCHAR(200) NOT NULL,
    education_level_code VARCHAR(10) NOT NULL REFERENCES public.education_levels(code) ON UPDATE CASCADE,
    email                VARCHAR(150),
    phone                VARCHAR(30),
    website              VARCHAR(200),
    address              TEXT NOT NULL DEFAULT '-',
    village              VARCHAR(100),
    district             VARCHAR(100),
    city                 VARCHAR(100) NOT NULL DEFAULT '-',
    province             VARCHAR(100) NOT NULL DEFAULT '-',
    postal_code          VARCHAR(10),
    logo_url             TEXT,
    principal_name       VARCHAR(150),
    principal_nip        VARCHAR(30),
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.school_memberships (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id  UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role       VARCHAR(30) NOT NULL CHECK (role IN ('super_admin', 'school_operator', 'principal', 'teacher')),
    is_active  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, user_id, role)
);

-- ============================================================================
-- 3. DATA AKADEMIK & RAPOR TERISOLASI PER SCHOOL_ID
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.academic_years (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id            UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    year_label           VARCHAR(20) NOT NULL,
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

CREATE TABLE IF NOT EXISTS public.subjects (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id            UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    code                 VARCHAR(30) NOT NULL,
    name                 VARCHAR(150) NOT NULL,
    short_name           VARCHAR(40),
    subject_group        VARCHAR(20) NOT NULL CHECK (subject_group IN ('UMUM', 'AGAMA', 'PILIHAN', 'MUATAN_LOKAL', 'KEJURUAN')),
    education_level_code VARCHAR(10) NOT NULL REFERENCES public.education_levels(code),
    sort_order           SMALLINT NOT NULL DEFAULT 1,
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, code)
);

CREATE TABLE IF NOT EXISTS public.tujuan_pembelajaran (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id          UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id   UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    subject_id         UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    grade_level_id     INTEGER NOT NULL REFERENCES public.grade_levels(id),
    cp_id              TEXT REFERENCES public.capaian_pembelajaran(id) ON DELETE SET NULL,
    tp_code            VARCHAR(40) NOT NULL,
    description        TEXT NOT NULL,
    target_semester    SMALLINT NOT NULL CHECK (target_semester IN (1, 2)),
    created_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, academic_year_id, subject_id, grade_level_id, tp_code)
);

CREATE TABLE IF NOT EXISTS public.class_groups (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id           UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id    UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    grade_level_id      INTEGER NOT NULL REFERENCES public.grade_levels(id),
    name                VARCHAR(50) NOT NULL,
    homeroom_teacher_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    capacity            SMALLINT DEFAULT 36,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, academic_year_id, name)
);

CREATE TABLE IF NOT EXISTS public.students (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id       UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    nis             VARCHAR(30),
    nisn            VARCHAR(20),
    nik             VARCHAR(20),
    full_name       VARCHAR(150) NOT NULL,
    gender          CHAR(1) NOT NULL CHECK (gender IN ('L', 'P')),
    birth_place     VARCHAR(100),
    birth_date      DATE,
    religion        VARCHAR(30),
    address         TEXT,
    father_name     VARCHAR(150),
    mother_name     VARCHAR(150),
    guardian_phone  VARCHAR(30),
    status          VARCHAR(20) NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'LULUS', 'PINDAH', 'KELUAR')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, nis),
    UNIQUE (school_id, nisn)
);

CREATE TABLE IF NOT EXISTS public.student_enrollments (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id         UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id  UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    class_group_id    UUID NOT NULL REFERENCES public.class_groups(id) ON DELETE CASCADE,
    student_id        UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    attendance_number SMALLINT,
    enrollment_status VARCHAR(20) NOT NULL DEFAULT 'AKTIF',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (academic_year_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.student_subject_summaries (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id      UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES public.student_enrollments(id) ON DELETE CASCADE,
    subject_id            UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    period_type           VARCHAR(20) NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    final_score           NUMERIC(5,2) CHECK (final_score BETWEEN 0 AND 100),
    predicate             VARCHAR(10),
    highest_tp_id         UUID REFERENCES public.tujuan_pembelajaran(id) ON DELETE SET NULL,
    lowest_tp_id          UUID REFERENCES public.tujuan_pembelajaran(id) ON DELETE SET NULL,
    auto_description      TEXT,
    final_description     TEXT,
    is_manual_override    BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by_user_id    UUID REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, subject_id, period_type)
);

CREATE TABLE IF NOT EXISTS public.p5_projects (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id        UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    grade_level_id   INTEGER NOT NULL REFERENCES public.grade_levels(id),
    theme_name       VARCHAR(150) NOT NULL,
    project_title    VARCHAR(200) NOT NULL,
    description      TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.p5_project_targets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id       UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    p5_project_id   UUID NOT NULL REFERENCES public.p5_projects(id) ON DELETE CASCADE,
    p5_dimension_id TEXT NOT NULL REFERENCES public.p5_dimensions(id) ON DELETE RESTRICT,
    UNIQUE (p5_project_id, p5_dimension_id)
);

CREATE TABLE IF NOT EXISTS public.p5_student_assessments (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES public.student_enrollments(id) ON DELETE CASCADE,
    p5_project_id         UUID NOT NULL REFERENCES public.p5_projects(id) ON DELETE CASCADE,
    p5_dimension_id       TEXT NOT NULL REFERENCES public.p5_dimensions(id) ON DELETE RESTRICT,
    achievement_level     VARCHAR(10) NOT NULL CHECK (achievement_level IN ('MB', 'SB', 'BSH', 'SAB')),
    process_note          TEXT,
    updated_by_user_id    UUID REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, p5_project_id, p5_dimension_id)
);

CREATE TABLE IF NOT EXISTS public.extracurriculars (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id     UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    name          VARCHAR(120) NOT NULL,
    coach_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS public.student_extracurriculars (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES public.student_enrollments(id) ON DELETE CASCADE,
    extracurricular_id    UUID NOT NULL REFERENCES public.extracurriculars(id) ON DELETE CASCADE,
    predicate             VARCHAR(20) NOT NULL CHECK (predicate IN ('Sangat Baik', 'Baik', 'Cukup', 'Kurang')),
    description           TEXT,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, extracurricular_id)
);

CREATE TABLE IF NOT EXISTS public.student_attendance (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES public.student_enrollments(id) ON DELETE CASCADE,
    period_type           VARCHAR(20) NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    sick_days             SMALLINT NOT NULL DEFAULT 0 CHECK (sick_days >= 0),
    permission_days       SMALLINT NOT NULL DEFAULT 0 CHECK (permission_days >= 0),
    absent_days           SMALLINT NOT NULL DEFAULT 0 CHECK (absent_days >= 0),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, period_type)
);

CREATE TABLE IF NOT EXISTS public.homeroom_notes (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES public.student_enrollments(id) ON DELETE CASCADE,
    period_type           VARCHAR(20) NOT NULL CHECK (period_type IN ('TENGAH_SEMESTER', 'AKHIR_SEMESTER')),
    teacher_note          TEXT,
    promotion_status      VARCHAR(20) CHECK (promotion_status IN ('NAIK_KELAS', 'TINGGAL_KELAS', 'LULUS', 'TIDAK_LULUS')),
    next_grade_label      VARCHAR(30),
    updated_by_user_id    UUID REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_enrollment_id, period_type)
);

CREATE TABLE IF NOT EXISTS public.report_card_snapshots (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id      UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
    student_enrollment_id UUID NOT NULL REFERENCES public.student_enrollments(id) ON DELETE RESTRICT,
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
    is_finalized          BOOLEAN NOT NULL DEFAULT FALSE,
    finalized_by_user_id  UUID REFERENCES public.users(id) ON DELETE SET NULL,
    finalized_at          TIMESTAMPTZ,
    UNIQUE (student_enrollment_id, report_type)
);

-- ============================================================================
-- 4. INDEKS PERFORMA
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_schools_owner          ON public.schools(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_user_sch   ON public.school_memberships(user_id, school_id);
CREATE INDEX IF NOT EXISTS idx_ay_school              ON public.academic_years(school_id);
CREATE INDEX IF NOT EXISTS idx_subjects_school        ON public.subjects(school_id);
CREATE INDEX IF NOT EXISTS idx_tp_school_ay           ON public.tujuan_pembelajaran(school_id, academic_year_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_classes_school_ay      ON public.class_groups(school_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_students_school        ON public.students(school_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_school_ay  ON public.student_enrollments(school_id, academic_year_id, class_group_id);
CREATE INDEX IF NOT EXISTS idx_summaries_school_ay    ON public.student_subject_summaries(school_id, academic_year_id, period_type);
CREATE INDEX IF NOT EXISTS idx_p5_proj_school         ON public.p5_projects(school_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_p5_ass_school          ON public.p5_student_assessments(school_id, p5_project_id);
CREATE INDEX IF NOT EXISTS idx_ekskul_school          ON public.extracurriculars(school_id);
CREATE INDEX IF NOT EXISTS idx_stu_ekskul_school      ON public.student_extracurriculars(school_id);
CREATE INDEX IF NOT EXISTS idx_att_school             ON public.student_attendance(school_id);
CREATE INDEX IF NOT EXISTS idx_notes_school           ON public.homeroom_notes(school_id);
CREATE INDEX IF NOT EXISTS idx_snap_school            ON public.report_card_snapshots(school_id, academic_year_id);

-- ============================================================================
-- 5. HELPER KEAMANAN, NORMALISASI NO. TELEPON, & TRIGGER AUTO-PROVISIONING
-- ============================================================================

CREATE OR REPLACE FUNCTION public.normalize_phone_id(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    digits TEXT;
BEGIN
    IF p_phone IS NULL THEN
        RETURN NULL;
    END IF;
    digits := regexp_replace(p_phone, '[^0-9]', '', 'g');
    IF digits = '' THEN
        RETURN NULL;
    END IF;
    IF left(digits, 1) = '0' THEN
        digits := '62' || substr(digits, 2);
    ELSIF left(digits, 1) = '8' THEN
        digits := '62' || digits;
    END IF;
    RETURN digits;
END;
$$;

-- Fungsi aman untuk cek kepemilikan school_id oleh user yang sedang login
CREATE OR REPLACE FUNCTION private.user_has_school_access(p_school_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.school_memberships sm
        JOIN public.users u ON u.id = sm.user_id
        WHERE sm.school_id = p_school_id
          AND sm.user_id = (SELECT auth.uid())
          AND sm.is_active = TRUE
          AND u.is_active = TRUE
    );
$$;

GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.user_has_school_access(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.user_has_school_access(UUID) TO authenticated;

-- Cegah user mengubah role atau is_active miliknya sendiri melalui API client
CREATE OR REPLACE FUNCTION private.prevent_user_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') THEN
        NEW.role := OLD.role;
        NEW.is_active := OLD.is_active;
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_privilege_escalation ON public.users;
CREATE TRIGGER trg_prevent_privilege_escalation
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION private.prevent_user_privilege_escalation();

-- RPC publik aman untuk login menggunakan nomor telepon + sandi (tanpa SMS OTP)
CREATE OR REPLACE FUNCTION public.resolve_login_email_by_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    norm TEXT;
    found_email TEXT;
BEGIN
    norm := public.normalize_phone_id(p_phone);
    IF norm IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT u.email INTO found_email
    FROM public.users u
    WHERE public.normalize_phone_id(u.phone) = norm
      AND u.is_active = TRUE
    LIMIT 1;
    RETURN found_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_login_email_by_phone(TEXT) TO anon, authenticated;

-- Trigger otomatis saat pengguna mendaftar sendiri (Sign-Up) atau dibuat admin
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_full_name TEXT;
    v_phone     TEXT;
    v_sch_name  TEXT;
    v_edu       TEXT;
    v_school_id UUID;
    v_ay_id     UUID;
BEGIN
    v_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));
    v_phone     := public.normalize_phone_id(NEW.raw_user_meta_data ->> 'phone');
    v_sch_name  := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'school_name'), ''), 'Satuan Pendidikan');
    v_edu       := COALESCE(NULLIF(upper(trim(NEW.raw_user_meta_data ->> 'education_level_code')), ''), 'SD');

    IF NOT EXISTS (SELECT 1 FROM public.education_levels WHERE code = v_edu) THEN
        v_edu := 'SD';
    END IF;

    -- Selalu buat akun sebagai 'user' standar dari jalur pendaftaran mandiri
    INSERT INTO public.users (id, email, phone, full_name, role, is_active)
    VALUES (NEW.id, NEW.email, v_phone, v_full_name, 'user', TRUE)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        phone = COALESCE(EXCLUDED.phone, public.users.phone),
        full_name = EXCLUDED.full_name;

    INSERT INTO public.schools (owner_user_id, name, education_level_code, email, phone)
    VALUES (NEW.id, v_sch_name, v_edu, NEW.email, v_phone)
    RETURNING id INTO v_school_id;

    INSERT INTO public.school_memberships (school_id, user_id, role, is_active)
    VALUES (v_school_id, NEW.id, 'school_operator', TRUE);

    INSERT INTO public.academic_years (school_id, year_label, semester, start_date, end_date, midterm_report_date, final_report_date, is_active)
    VALUES (v_school_id, '2026/2027', 1, '2026-07-13', '2026-12-18', '2026-10-09', '2026-12-18', TRUE)
    RETURNING id INTO v_ay_id;

    -- Mata pelajaran awal sesuai jenjang
    INSERT INTO public.subjects (school_id, code, name, short_name, subject_group, education_level_code, sort_order)
    VALUES
        (v_school_id, 'PAI', 'Pendidikan Agama dan Budi Pekerti', 'Agama', 'AGAMA', v_edu, 1),
        (v_school_id, 'PPKN', 'Pendidikan Pancasila', 'Pancasila', 'UMUM', v_edu, 2),
        (v_school_id, 'BIND', 'Bahasa Indonesia', 'B. Indo', 'UMUM', v_edu, 3),
        (v_school_id, 'MTK', 'Matematika', 'MTK', 'UMUM', v_edu, 4),
        (v_school_id, CASE WHEN v_edu IN ('SD','MI') THEN 'IPAS' ELSE 'IPA' END,
                      CASE WHEN v_edu IN ('SD','MI') THEN 'Ilmu Pengetahuan Alam dan Sosial' ELSE 'Ilmu Pengetahuan Alam (IPA)' END,
                      CASE WHEN v_edu IN ('SD','MI') THEN 'IPAS' ELSE 'IPA' END, 'UMUM', v_edu, 5),
        (v_school_id, 'PJOK', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'PJOK', 'UMUM', v_edu, 6),
        (v_school_id, 'SBD', 'Seni dan Budaya', 'Seni', 'UMUM', v_edu, 7),
        (v_school_id, 'BING', 'Bahasa Inggris', 'B. Ing', 'UMUM', v_edu, 8);

    INSERT INTO public.extracurriculars (school_id, name, is_active)
    VALUES
        (v_school_id, 'Pramuka', TRUE),
        (v_school_id, 'PMR / UKS', TRUE);

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.handle_new_auth_user();

-- ============================================================================
-- 6. AKTIFKAN ROW LEVEL SECURITY (RLS) DI SEMUA TABEL
-- ============================================================================

-- Tabel referensi nasional (read-only)
ALTER TABLE public.education_levels     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phases               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_levels         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regulation_versions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capaian_pembelajaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p5_dimensions        ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ref_edu_select ON public.education_levels;
CREATE POLICY ref_edu_select ON public.education_levels FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS ref_phases_select ON public.phases;
CREATE POLICY ref_phases_select ON public.phases FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS ref_grades_select ON public.grade_levels;
CREATE POLICY ref_grades_select ON public.grade_levels FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS ref_reg_select ON public.regulation_versions;
CREATE POLICY ref_reg_select ON public.regulation_versions FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS ref_cp_select ON public.capaian_pembelajaran;
CREATE POLICY ref_cp_select ON public.capaian_pembelajaran FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS ref_p5_select ON public.p5_dimensions;
CREATE POLICY ref_p5_select ON public.p5_dimensions FOR SELECT TO authenticated USING (TRUE);

-- Tabel pengguna
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS users_select_own ON public.users;
CREATE POLICY users_select_own ON public.users FOR SELECT TO authenticated
    USING ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS users_update_own ON public.users;
CREATE POLICY users_update_own ON public.users FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = id)
    WITH CHECK ((SELECT auth.uid()) = id);

-- Tabel sekolah
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS schools_select ON public.schools;
CREATE POLICY schools_select ON public.schools FOR SELECT TO authenticated
    USING (private.user_has_school_access(id));
DROP POLICY IF EXISTS schools_update ON public.schools;
CREATE POLICY schools_update ON public.schools FOR UPDATE TO authenticated
    USING (private.user_has_school_access(id))
    WITH CHECK (private.user_has_school_access(id));

-- Tabel membership
ALTER TABLE public.school_memberships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS memberships_select_own ON public.school_memberships;
CREATE POLICY memberships_select_own ON public.school_memberships FOR SELECT TO authenticated
    USING ((SELECT auth.uid()) = user_id);

-- Macro kebijakan RLS untuk semua tabel berbasis school_id
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'academic_years',
        'subjects',
        'tujuan_pembelajaran',
        'class_groups',
        'students',
        'student_enrollments',
        'student_subject_summaries',
        'p5_projects',
        'p5_project_targets',
        'p5_student_assessments',
        'extracurriculars',
        'student_extracurriculars',
        'student_attendance',
        'homeroom_notes',
        'report_card_snapshots'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_select ON public.%I', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_insert ON public.%I', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_update ON public.%I', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_delete ON public.%I', tbl);

        EXECUTE format(
            'CREATE POLICY tenant_select ON public.%I FOR SELECT TO authenticated USING (private.user_has_school_access(school_id))',
            tbl
        );
        EXECUTE format(
            'CREATE POLICY tenant_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (private.user_has_school_access(school_id))',
            tbl
        );
        EXECUTE format(
            'CREATE POLICY tenant_update ON public.%I FOR UPDATE TO authenticated USING (private.user_has_school_access(school_id)) WITH CHECK (private.user_has_school_access(school_id))',
            tbl
        );
        EXECUTE format(
            'CREATE POLICY tenant_delete ON public.%I FOR DELETE TO authenticated USING (private.user_has_school_access(school_id))',
            tbl
        );
    END LOOP;
END $$;
