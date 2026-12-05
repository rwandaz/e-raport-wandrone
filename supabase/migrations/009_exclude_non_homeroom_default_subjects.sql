-- ============================================================================
-- MIGRATION 009: KECUALIKAN MAPEL GURU MAPEL (PAI, PJOK, BING) DARI AUTO-INPUT
-- Saat pendaftaran akun/sekolah baru, hanya 5 mata pelajaran inti guru kelas SD
-- yang dibuat otomatis: PPKN, BIND, MTK, IPAS, dan SBD.
-- PAI, PJOK, dan BING tetap tersedia di Template Cepat (klik + manual),
-- dan data akun yang sudah terlanjur dibuat sebelumnya tidak diubah.
-- ============================================================================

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
    v_grade_id    INTEGER;
    v_school_id   UUID;
    v_year_id     UUID;
BEGIN
    v_full_name  := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));
    v_username   := NULLIF(lower(trim(NEW.raw_user_meta_data ->> 'username')), '');
    v_phone      := public.normalize_phone_id(NEW.raw_user_meta_data ->> 'phone');
    v_sch_name   := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'school_name'), ''), 'SDN Nusantara');
    v_grade_num  := COALESCE(NULLIF(regexp_replace(COALESCE(NEW.raw_user_meta_data ->> 'grade_number', ''), '[^0-9]', '', 'g'), '')::INTEGER, 4);
    IF v_grade_num < 1 OR v_grade_num > 6 THEN
        v_grade_num := 4;
    END IF;
    v_class_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'class_name'), ''), 'Kelas ' || v_grade_num::TEXT);

    INSERT INTO public.users (id, email, username, phone, full_name, role, is_active)
    VALUES (NEW.id, NEW.email, v_username, v_phone, v_full_name, 'user', TRUE)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        username = COALESCE(EXCLUDED.username, public.users.username),
        phone = COALESCE(EXCLUDED.phone, public.users.phone),
        full_name = EXCLUDED.full_name;

    INSERT INTO public.schools (owner_user_id, name, education_level_code, email, phone)
    VALUES (NEW.id, v_sch_name, v_edu, NEW.email, v_phone)
    RETURNING id INTO v_school_id;

    INSERT INTO public.school_memberships (school_id, user_id, role, is_active)
    VALUES (v_school_id, NEW.id, 'school_operator', TRUE);

    INSERT INTO public.academic_years (school_id, year_label, semester, start_date, end_date, final_report_date, is_active)
    VALUES (v_school_id, '2026/2027', 1, '2026-07-13', '2026-12-18', '2026-12-18', TRUE)
    RETURNING id INTO v_year_id;

    SELECT id INTO v_grade_id
    FROM public.grade_levels
    WHERE education_level_code = 'SD' AND grade_number = v_grade_num
    LIMIT 1;

    IF v_grade_id IS NOT NULL THEN
        INSERT INTO public.class_groups (school_id, academic_year_id, grade_level_id, name, homeroom_teacher_id, capacity)
        VALUES (v_school_id, v_year_id, v_grade_id, v_class_name, NEW.id, 36)
        ON CONFLICT DO NOTHING;
    END IF;

    INSERT INTO public.subjects (school_id, code, dapodik_code, name, short_name, subject_group, education_level_code, sort_order)
    VALUES
        (v_school_id, 'PPKN', '200010000', 'Pendidikan Pancasila', 'Pancasila', 'UMUM', 'SD', 2),
        (v_school_id, 'BIND', '300110000', 'Bahasa Indonesia', 'B. Indo', 'UMUM', 'SD', 3),
        (v_school_id, 'MTK',  '401000000', 'Matematika', 'MTK', 'UMUM', 'SD', 4),
        (v_school_id, 'IPAS', '401900000', 'Ilmu Pengetahuan Alam dan Sosial', 'IPAS', 'UMUM', 'SD', 5),
        (v_school_id, 'SBD',  '843020100', 'Seni dan Budaya', 'Seni', 'UMUM', 'SD', 7);

    INSERT INTO public.extracurriculars (school_id, name, is_active)
    VALUES
        (v_school_id, 'Pramuka', TRUE),
        (v_school_id, 'PMR / UKS', TRUE);

    RETURN NEW;
END;
$$;
