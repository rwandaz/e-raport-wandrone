-- ============================================================================
-- MIGRATION 016: HARDENING KEAMANAN, GEMBOK SEMESTER DB, IS_PROTECTED & INDEKS
-- Idempoten & aman dijalankan ulang pada database produksi (PostgreSQL 14+/17).
-- ============================================================================

-- 1. Kolom resmi is_protected untuk melindungi akun utama (menggantikan hardcoded username)
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS is_protected BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.users
SET is_protected = TRUE
WHERE lower(COALESCE(username, '')) = 'rwandaz'
  AND role = 'super_admin';

CREATE OR REPLACE FUNCTION private.prevent_user_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
    IF current_user IN ('authenticated', 'anon') OR jwt_role IN ('authenticated', 'anon') THEN
        NEW.role := OLD.role;
        NEW.is_active := OLD.is_active;
        NEW.is_protected := OLD.is_protected;
        NEW.email := OLD.email;
        NEW.username := OLD.username;
        NEW.enabled_features := OLD.enabled_features;
        NEW.created_at := OLD.created_at;
    END IF;

    IF NEW.enabled_features IS NULL OR jsonb_typeof(NEW.enabled_features) <> 'object' THEN
        NEW.enabled_features := '{}'::jsonb;
    END IF;

    IF NEW.username IS NOT NULL THEN
        NEW.username := NULLIF(lower(trim(NEW.username)), '');
    END IF;
    IF NEW.phone IS NOT NULL THEN
        NEW.phone := public.normalize_phone_id(NEW.phone);
    END IF;

    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_prevent_privilege_escalation
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION private.prevent_user_privilege_escalation();

-- 2. Tabel penanda migrasi satu-kali (mencegah backfill 010 merusak nilai SB saat dijalankan ulang)
CREATE TABLE IF NOT EXISTS private.one_time_migrations (
    key         TEXT PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO private.one_time_migrations (key)
VALUES ('010_dpl_sb_to_sab')
ON CONFLICT (key) DO NOTHING;

-- 3. Validasi isolasi FK lintas-tenant pada tabel-tabel akademik
CREATE OR REPLACE FUNCTION private.enforce_tp_school()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.academic_years ay
        WHERE ay.id = NEW.academic_year_id AND ay.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: academic_year_id pada TP bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.subjects sb
        WHERE sb.id = NEW.subject_id AND sb.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: subject_id pada TP bukan milik sekolah ini.';
    END IF;

    IF NEW.cp_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.capaian_pembelajaran cp
        WHERE cp.id = NEW.cp_id
          AND (cp.school_id IS NULL OR cp.school_id = NEW.school_id)
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: cp_id pada TP bukan CP nasional atau milik sekolah ini.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_tp_school
BEFORE INSERT OR UPDATE ON public.tujuan_pembelajaran
FOR EACH ROW EXECUTE FUNCTION private.enforce_tp_school();

CREATE OR REPLACE FUNCTION private.enforce_academic_year_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.academic_years ay
        WHERE ay.id = NEW.academic_year_id AND ay.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: academic_year_id bukan milik sekolah ini.';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_class_group_school
BEFORE INSERT OR UPDATE ON public.class_groups
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_owner();

CREATE OR REPLACE TRIGGER trg_enforce_p5_project_school
BEFORE INSERT OR UPDATE ON public.p5_projects
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_owner();

CREATE OR REPLACE TRIGGER trg_enforce_snapshot_year_school
BEFORE INSERT OR UPDATE ON public.report_card_snapshots
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_owner();

CREATE OR REPLACE FUNCTION private.enforce_p5_project_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.p5_projects p
        WHERE p.id = NEW.p5_project_id AND p.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: p5_project_id bukan milik sekolah ini.';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_p5_target_school
BEFORE INSERT OR UPDATE ON public.p5_project_targets
FOR EACH ROW EXECUTE FUNCTION private.enforce_p5_project_owner();

CREATE OR REPLACE TRIGGER trg_enforce_p5_assess_project_school
BEFORE INSERT OR UPDATE ON public.p5_student_assessments
FOR EACH ROW EXECUTE FUNCTION private.enforce_p5_project_owner();

CREATE OR REPLACE FUNCTION private.enforce_summary_school_fks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.academic_years ay
        WHERE ay.id = NEW.academic_year_id AND ay.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: academic_year_id pada nilai bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.subjects sb
        WHERE sb.id = NEW.subject_id AND sb.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: subject_id pada nilai bukan milik sekolah ini.';
    END IF;

    IF NEW.highest_tp_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tujuan_pembelajaran tp
        WHERE tp.id = NEW.highest_tp_id AND tp.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: highest_tp_id bukan milik sekolah ini.';
    END IF;

    IF NEW.lowest_tp_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tujuan_pembelajaran tp
        WHERE tp.id = NEW.lowest_tp_id AND tp.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: lowest_tp_id bukan milik sekolah ini.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_summary_school_fks
BEFORE INSERT OR UPDATE ON public.student_subject_summaries
FOR EACH ROW EXECUTE FUNCTION private.enforce_summary_school_fks();

CREATE OR REPLACE FUNCTION private.enforce_student_ekskul_school()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.extracurriculars ex
        WHERE ex.id = NEW.extracurricular_id AND ex.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: extracurricular_id bukan milik sekolah ini.';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_student_ekskul_school
BEFORE INSERT OR UPDATE ON public.student_extracurriculars
FOR EACH ROW EXECUTE FUNCTION private.enforce_student_ekskul_school();

-- 4. Gembok Semester Terkunci (is_final_locked) di Level Database
--    Hanya berlaku untuk klien authenticated/anon (service_role & migrasi tetap bisa menghapus akun/cascade).
CREATE OR REPLACE FUNCTION private.enforce_academic_year_unlocked()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
    v_year_id UUID;
    v_locked BOOLEAN := FALSE;
    v_label TEXT;
    v_sem SMALLINT;
    v_enr_id UUID;
    v_asm_id UUID;
    v_proj_id UUID;
BEGIN
    IF jwt_role = 'service_role' OR (jwt_role = '' AND current_user NOT IN ('authenticated', 'anon')) THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    IF TG_TABLE_NAME IN (
        'tujuan_pembelajaran',
        'student_enrollments',
        'student_subject_summaries',
        'p5_projects',
        'report_card_snapshots',
        'grade_weight_configs',
        'assessments'
    ) THEN
        v_year_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.academic_year_id ELSE NEW.academic_year_id END;
    ELSIF TG_TABLE_NAME IN (
        'p5_student_assessments',
        'student_extracurriculars',
        'student_attendance',
        'homeroom_notes'
    ) THEN
        v_enr_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.student_enrollment_id ELSE NEW.student_enrollment_id END;
        SELECT academic_year_id INTO v_year_id
        FROM public.student_enrollments
        WHERE id = v_enr_id;
    ELSIF TG_TABLE_NAME = 'assessment_scores' THEN
        v_asm_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.assessment_id ELSE NEW.assessment_id END;
        SELECT academic_year_id INTO v_year_id
        FROM public.assessments
        WHERE id = v_asm_id;
    ELSIF TG_TABLE_NAME = 'p5_project_targets' THEN
        v_proj_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.p5_project_id ELSE NEW.p5_project_id END;
        SELECT academic_year_id INTO v_year_id
        FROM public.p5_projects
        WHERE id = v_proj_id;
    END IF;

    IF v_year_id IS NOT NULL THEN
        SELECT is_final_locked, year_label, semester
        INTO v_locked, v_label, v_sem
        FROM public.academic_years
        WHERE id = v_year_id;

        IF COALESCE(v_locked, FALSE) THEN
            RAISE EXCEPTION 'Tahun Ajaran % Semester % berstatus TERKUNCI. Buka kunci nilai di menu Tahun Ajaran terlebih dahulu.', COALESCE(v_label, '-'), COALESCE(v_sem::TEXT, '-');
        END IF;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.tujuan_pembelajaran
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.student_enrollments
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.student_subject_summaries
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.p5_projects
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.p5_project_targets
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.p5_student_assessments
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.student_extracurriculars
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.student_attendance
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.homeroom_notes
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.report_card_snapshots
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.grade_weight_configs
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.assessments
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

CREATE OR REPLACE TRIGGER trg_enforce_semester_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.assessment_scores
FOR EACH ROW EXECUTE FUNCTION private.enforce_academic_year_unlocked();

-- 5. Kunci baris sekolah pada activate_academic_year agar aman dari race 23505
CREATE OR REPLACE FUNCTION public.activate_academic_year(p_academic_year_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_school_id UUID;
BEGIN
    SELECT school_id INTO v_school_id
    FROM public.academic_years
    WHERE id = p_academic_year_id;

    IF v_school_id IS NULL THEN
        RAISE EXCEPTION 'Tahun ajaran tidak ditemukan atau tidak memiliki akses.';
    END IF;

    PERFORM 1 FROM public.schools WHERE id = v_school_id FOR UPDATE;

    UPDATE public.academic_years
    SET is_active = FALSE
    WHERE school_id = v_school_id AND is_active = TRUE AND id <> p_academic_year_id;

    UPDATE public.academic_years
    SET is_active = TRUE
    WHERE id = p_academic_year_id;
END;
$$;

-- 6. Perketat handle_new_auth_user (clamping panjang VARCHAR & anti-duplikasi sekolah)
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_full_name   TEXT;
    v_username    TEXT;
    v_phone       TEXT;
    v_sch_name    TEXT;
    v_edu         TEXT := 'SD';
    v_grade_num   INTEGER;
    v_class_name  TEXT;
    v_school_id   UUID;
    v_ay1_id      UUID;
    v_ay2_id      UUID;
    v_grade_id    INTEGER;
    v_year_label  TEXT;
BEGIN
    v_full_name := left(COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)), 150);
    v_username  := left(NULLIF(lower(trim(COALESCE(NEW.raw_user_meta_data->>'username', ''))), ''), 60);
    v_phone     := left(public.normalize_phone_id(NEW.raw_user_meta_data->>'phone'), 30);
    v_sch_name  := left(COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'school_name'), ''), 'SD Negeri / Swasta'), 200);
    v_grade_num := NULLIF(regexp_replace(COALESCE(NEW.raw_user_meta_data->>'grade_number', ''), '[^0-9]', '', 'g'), '')::INTEGER;
    IF v_grade_num IS NULL OR v_grade_num < 1 OR v_grade_num > 6 THEN
        v_grade_num := 4;
    END IF;
    v_class_name := left(COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'class_name'), ''), 'Kelas ' || v_grade_num), 50);

    INSERT INTO public.users (id, email, username, phone, full_name, role, is_active)
    VALUES (NEW.id, left(NEW.email, 150), v_username, v_phone, v_full_name, 'user', TRUE)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        username = COALESCE(EXCLUDED.username, public.users.username),
        phone = COALESCE(EXCLUDED.phone, public.users.phone),
        full_name = EXCLUDED.full_name,
        updated_at = NOW();

    IF EXISTS (SELECT 1 FROM public.schools WHERE owner_user_id = NEW.id) THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.schools (owner_user_id, name, education_level_code, address, city, province)
    VALUES (NEW.id, v_sch_name, v_edu, '-', '-', '-')
    RETURNING id INTO v_school_id;

    INSERT INTO public.school_memberships (school_id, user_id, role, is_active)
    VALUES (v_school_id, NEW.id, 'school_operator', TRUE)
    ON CONFLICT (school_id, user_id) DO NOTHING;

    IF EXTRACT(MONTH FROM NOW()) >= 7 THEN
        v_year_label := EXTRACT(YEAR FROM NOW())::TEXT || '/' || (EXTRACT(YEAR FROM NOW())::INTEGER + 1)::TEXT;
    ELSE
        v_year_label := (EXTRACT(YEAR FROM NOW())::INTEGER - 1)::TEXT || '/' || EXTRACT(YEAR FROM NOW())::TEXT;
    END IF;

    INSERT INTO public.academic_years (school_id, year_label, semester, is_active)
    VALUES (v_school_id, v_year_label, 1, TRUE)
    RETURNING id INTO v_ay1_id;

    INSERT INTO public.academic_years (school_id, year_label, semester, is_active)
    VALUES (v_school_id, v_year_label, 2, FALSE)
    RETURNING id INTO v_ay2_id;

    SELECT id INTO v_grade_id
    FROM public.grade_levels
    WHERE education_level_code = 'SD' AND grade_number = v_grade_num
    LIMIT 1;

    IF v_grade_id IS NOT NULL THEN
        INSERT INTO public.class_groups (school_id, academic_year_id, grade_level_id, name, homeroom_teacher_id)
        VALUES
            (v_school_id, v_ay1_id, v_grade_id, v_class_name, NEW.id),
            (v_school_id, v_ay2_id, v_grade_id, v_class_name, NEW.id)
        ON CONFLICT (academic_year_id, name) DO NOTHING;
    END IF;

    INSERT INTO public.subjects (school_id, code, dapodik_code, name, short_name, subject_group, education_level_code, sort_order)
    SELECT v_school_id, s.code, s.dapodik_code, s.name, s.short_name, s.subject_group, s.education_level_code, s.sort_order
    FROM (VALUES
        ('PPKN', 'PPKN', 'Pendidikan Pancasila', 'Pancasila', 'WAJIB', 'SD', 2),
        ('BIND', 'BIND', 'Bahasa Indonesia', 'B. Indonesia', 'WAJIB', 'SD', 3),
        ('MTK',  'MTK',  'Matematika', 'Matematika', 'WAJIB', 'SD', 4),
        ('IPAS', 'IPAS', 'Ilmu Pengetahuan Alam dan Sosial (IPAS)', 'IPAS', 'WAJIB', 'SD', 5),
        ('SBD',  'SBD',  'Seni dan Budaya', 'Seni Budaya', 'WAJIB', 'SD', 7),
        ('MULOK','MULOK','Muatan Lokal', 'Mulok', 'MUATAN_LOKAL', 'SD', 10)
    ) AS s(code, dapodik_code, name, short_name, subject_group, education_level_code, sort_order)
    WHERE NOT (s.code = 'IPAS' AND v_grade_num <= 2)
    ON CONFLICT (school_id, code) DO NOTHING;

    INSERT INTO public.extracurriculars (school_id, name)
    VALUES (v_school_id, 'Pramuka')
    ON CONFLICT (school_id, name) DO NOTHING;

    RETURN NEW;
END;
$$;

-- 7. Indeks Performa FK, Array GIN, & Normalisasi Telepon
CREATE INDEX IF NOT EXISTS idx_tp_academic_year_id ON public.tujuan_pembelajaran (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_tp_subject_id ON public.tujuan_pembelajaran (subject_id);
CREATE INDEX IF NOT EXISTS idx_tp_grade_level_id ON public.tujuan_pembelajaran (grade_level_id);
CREATE INDEX IF NOT EXISTS idx_tp_cp_id ON public.tujuan_pembelajaran (cp_id) WHERE cp_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_class_groups_academic_year_id ON public.class_groups (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_class_groups_homeroom_teacher_id ON public.class_groups (homeroom_teacher_id) WHERE homeroom_teacher_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_enrollments_class_group_id ON public.student_enrollments (class_group_id);

CREATE INDEX IF NOT EXISTS idx_sss_academic_year_id ON public.student_subject_summaries (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_sss_subject_id ON public.student_subject_summaries (subject_id);
CREATE INDEX IF NOT EXISTS idx_sss_optimal_tp_ids_gin ON public.student_subject_summaries USING GIN (optimal_tp_ids);
CREATE INDEX IF NOT EXISTS idx_sss_improvement_tp_ids_gin ON public.student_subject_summaries USING GIN (improvement_tp_ids);

CREATE INDEX IF NOT EXISTS idx_p5_projects_academic_year_id ON public.p5_projects (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_p5_project_targets_school_id ON public.p5_project_targets (school_id);
CREATE INDEX IF NOT EXISTS idx_p5_student_assessments_project_id ON public.p5_student_assessments (p5_project_id);

CREATE INDEX IF NOT EXISTS idx_student_extracurriculars_ekskul_id ON public.student_extracurriculars (extracurricular_id);
CREATE INDEX IF NOT EXISTS idx_report_card_snapshots_academic_year_id ON public.report_card_snapshots (academic_year_id);

CREATE INDEX IF NOT EXISTS idx_gwc_academic_year_id ON public.grade_weight_configs (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_gwc_class_group_id ON public.grade_weight_configs (class_group_id);
CREATE INDEX IF NOT EXISTS idx_gwc_subject_id ON public.grade_weight_configs (subject_id);

CREATE INDEX IF NOT EXISTS idx_assessments_academic_year_id ON public.assessments (academic_year_id);
CREATE INDEX IF NOT EXISTS idx_assessments_class_group_id ON public.assessments (class_group_id);
CREATE INDEX IF NOT EXISTS idx_assessments_subject_id ON public.assessments (subject_id);

CREATE INDEX IF NOT EXISTS idx_users_phone_normalized
    ON public.users (public.normalize_phone_id(phone))
    WHERE phone IS NOT NULL;
