-- ============================================================================
-- MIGRATION 023: PENYELARASAN NAMA MATA PELAJARAN 1:1 DENGAN E-RAPOR SD DAPODIK
-- Idempoten & aman dijalankan ulang.
-- Menyelaraskan nama mata pelajaran pada:
--   1. Data existing di public.subjects (PPKN, BIND, MTK, IPAS, PJOK, SBD, PAI)
--   2. Trigger private.handle_new_auth_user() untuk pendaftaran sekolah/guru baru
-- ============================================================================

UPDATE public.subjects
SET name = 'Pendidikan Pancasila dan Kewarganegaraan'
WHERE (upper(trim(code)) = 'PPKN' OR trim(COALESCE(dapodik_code, '')) = '200010000')
  AND name IS DISTINCT FROM 'Pendidikan Pancasila dan Kewarganegaraan';

UPDATE public.subjects
SET name = 'Bahasa Indonesia'
WHERE (upper(trim(code)) = 'BIND' OR trim(COALESCE(dapodik_code, '')) = '300110000')
  AND name IS DISTINCT FROM 'Bahasa Indonesia';

UPDATE public.subjects
SET name = 'Matematika (Umum)'
WHERE (upper(trim(code)) = 'MTK' OR trim(COALESCE(dapodik_code, '')) = '401000000')
  AND name IS DISTINCT FROM 'Matematika (Umum)';

UPDATE public.subjects
SET name = 'Ilmu Pengetahuan Alam dan Sosial (IPAS)'
WHERE (upper(trim(code)) = 'IPAS' OR trim(COALESCE(dapodik_code, '')) = '401900000')
  AND name IS DISTINCT FROM 'Ilmu Pengetahuan Alam dan Sosial (IPAS)';

UPDATE public.subjects
SET name = 'Seni Budaya'
WHERE upper(trim(code)) = 'SBD'
  AND name IS DISTINCT FROM 'Seni Budaya';

UPDATE public.subjects
SET name = 'Pendidikan Agama Islam dan Budi Pekerti'
WHERE (upper(trim(code)) IN ('PAI', 'PAI DAN BP') OR trim(COALESCE(dapodik_code, '')) = '100011070')
  AND name IS DISTINCT FROM 'Pendidikan Agama Islam dan Budi Pekerti';

UPDATE public.subjects
SET name = 'Pendidikan Jasmani, Olahraga, dan Kesehatan'
WHERE (upper(trim(code)) = 'PJOK' OR trim(COALESCE(dapodik_code, '')) = '500010000')
  AND name IS DISTINCT FROM 'Pendidikan Jasmani, Olahraga, dan Kesehatan';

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
    v_email       TEXT;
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
    v_email     := left(lower(trim(COALESCE(NEW.email, ''))), 150);
    v_full_name := left(COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(v_email, '@', 1)), 150);
    v_username  := left(NULLIF(lower(trim(COALESCE(NEW.raw_user_meta_data->>'username', ''))), ''), 60);
    v_phone     := left(public.normalize_phone_id(NEW.raw_user_meta_data->>'phone'), 30);
    v_sch_name  := left(COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'school_name'), ''), 'SDN Nusantara'), 200);
    v_grade_num := NULLIF(regexp_replace(COALESCE(NEW.raw_user_meta_data->>'grade_number', ''), '[^0-9]', '', 'g'), '')::INTEGER;
    IF v_grade_num IS NULL OR v_grade_num < 1 OR v_grade_num > 6 THEN
        v_grade_num := 4;
    END IF;
    v_class_name := left(COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'class_name'), ''), 'Kelas ' || v_grade_num::TEXT), 50);

    IF v_username IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id <> NEW.id AND u.username IS NOT NULL AND lower(u.username) = v_username
    ) THEN
        RAISE EXCEPTION 'Username sudah digunakan oleh akun lain.' USING ERRCODE = '23505';
    END IF;

    IF v_phone IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id <> NEW.id AND u.phone IS NOT NULL AND public.normalize_phone_id(u.phone) = v_phone
    ) THEN
        RAISE EXCEPTION 'Nomor telepon sudah terdaftar pada akun lain.' USING ERRCODE = '23505';
    END IF;

    IF v_email <> '' AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id <> NEW.id AND lower(u.email) = v_email
    ) THEN
        RAISE EXCEPTION 'Email sudah terdaftar pada akun lain.' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.users (id, email, username, phone, full_name, role, is_active)
    VALUES (NEW.id, v_email, v_username, v_phone, v_full_name, 'user', TRUE)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        username = COALESCE(EXCLUDED.username, public.users.username),
        phone = COALESCE(EXCLUDED.phone, public.users.phone),
        full_name = EXCLUDED.full_name,
        updated_at = NOW();

    IF EXISTS (SELECT 1 FROM public.schools WHERE owner_user_id = NEW.id) THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.schools (owner_user_id, name, education_level_code, email, phone, address, city, province)
    VALUES (NEW.id, v_sch_name, v_edu, v_email, v_phone, '-', '-', '-')
    RETURNING id INTO v_school_id;

    INSERT INTO public.school_memberships (school_id, user_id, role, is_active)
    VALUES (v_school_id, NEW.id, 'school_operator', TRUE)
    ON CONFLICT (school_id, user_id, role) DO NOTHING;

    IF EXTRACT(MONTH FROM NOW()) >= 7 THEN
        v_year_label := EXTRACT(YEAR FROM NOW())::TEXT || '/' || (EXTRACT(YEAR FROM NOW())::INTEGER + 1)::TEXT;
    ELSE
        v_year_label := (EXTRACT(YEAR FROM NOW())::INTEGER - 1)::TEXT || '/' || EXTRACT(YEAR FROM NOW())::TEXT;
    END IF;

    INSERT INTO public.academic_years (school_id, year_label, semester, is_active)
    VALUES (v_school_id, v_year_label, 1, TRUE)
    ON CONFLICT (school_id, year_label, semester) DO NOTHING
    RETURNING id INTO v_ay1_id;

    IF v_ay1_id IS NULL THEN
        SELECT id INTO v_ay1_id
        FROM public.academic_years
        WHERE school_id = v_school_id AND year_label = v_year_label AND semester = 1
        LIMIT 1;
    END IF;

    INSERT INTO public.academic_years (school_id, year_label, semester, is_active)
    VALUES (v_school_id, v_year_label, 2, FALSE)
    ON CONFLICT (school_id, year_label, semester) DO NOTHING
    RETURNING id INTO v_ay2_id;

    IF v_ay2_id IS NULL THEN
        SELECT id INTO v_ay2_id
        FROM public.academic_years
        WHERE school_id = v_school_id AND year_label = v_year_label AND semester = 2
        LIMIT 1;
    END IF;

    SELECT id INTO v_grade_id
    FROM public.grade_levels
    WHERE education_level_code = 'SD' AND grade_number = v_grade_num
    LIMIT 1;

    IF v_grade_id IS NOT NULL THEN
        INSERT INTO public.class_groups (school_id, academic_year_id, grade_level_id, name, homeroom_teacher_id, capacity)
        VALUES
            (v_school_id, v_ay1_id, v_grade_id, v_class_name, NEW.id, 36),
            (v_school_id, v_ay2_id, v_grade_id, v_class_name, NEW.id, 36)
        ON CONFLICT (school_id, academic_year_id, name) DO NOTHING;
    END IF;

    INSERT INTO public.subjects (school_id, code, dapodik_code, name, short_name, subject_group, education_level_code, sort_order)
    SELECT v_school_id, s.code, s.dapodik_code, s.name, s.short_name, s.subject_group, s.education_level_code, s.sort_order
    FROM (VALUES
        ('PPKN',  '200010000', 'Pendidikan Pancasila dan Kewarganegaraan', 'Pancasila', 'UMUM',         'SD', 2),
        ('BIND',  '300110000', 'Bahasa Indonesia',                         'B. Indo',   'UMUM',         'SD', 3),
        ('MTK',   '401000000', 'Matematika (Umum)',                        'MTK',       'UMUM',         'SD', 4),
        ('IPAS',  '401900000', 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',  'IPAS',      'UMUM',         'SD', 5),
        ('SBD',   '843020100', 'Seni Budaya',                              'Seni',      'UMUM',         'SD', 7),
        ('MULOK', NULL,        'Muatan Lokal',                             'Mulok',     'MUATAN_LOKAL', 'SD', 10)
    ) AS s(code, dapodik_code, name, short_name, subject_group, education_level_code, sort_order)
    WHERE NOT (s.code = 'IPAS' AND v_grade_num <= 2)
    ON CONFLICT (school_id, code) DO NOTHING;

    INSERT INTO public.extracurriculars (school_id, name, is_active)
    VALUES
        (v_school_id, 'Pramuka', TRUE),
        (v_school_id, 'PMR / UKS', TRUE)
    ON CONFLICT (school_id, name) DO NOTHING;

    RETURN NEW;
END;
$$;
