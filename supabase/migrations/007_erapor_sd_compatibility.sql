-- Migration 007: Kompatibilitas Penuh dengan e-Rapor SD Resmi (Versi 2025.1 / Dapodik)

-- 1. Tambah kolom dapodik_code pada tabel subjects & isi mapping kode e-Rapor SD bawaan
ALTER TABLE public.subjects
    ADD COLUMN IF NOT EXISTS dapodik_code VARCHAR(30);

UPDATE public.subjects
SET dapodik_code = CASE upper(code)
    WHEN 'PPKN' THEN '200010000'
    WHEN 'PBP'  THEN '200040000'
    WHEN 'BIND' THEN '300110000'
    WHEN 'MTK'  THEN '401000000'
    WHEN 'IPAS' THEN '401900000'
    WHEN 'SBD'  THEN '843020100'
    ELSE dapodik_code
END
WHERE upper(code) IN ('PPKN', 'PBP', 'BIND', 'MTK', 'IPAS', 'SBD')
  AND dapodik_code IS NULL;

-- 2. Tambah kolom Multi-TP (Optimal T & Perlu Peningkatan R) serta 2 deskripsi terpisah sesuai e-Rapor SD 2025.1
ALTER TABLE public.student_subject_summaries
    ADD COLUMN IF NOT EXISTS optimal_tp_ids UUID[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS improvement_tp_ids UUID[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS highest_description TEXT,
    ADD COLUMN IF NOT EXISTS lowest_description TEXT;

-- Sinkronisasi aman data lama (jika ada highest_tp_id / lowest_tp_id sebelumnya)
UPDATE public.student_subject_summaries
SET
    optimal_tp_ids = CASE
        WHEN COALESCE(array_length(optimal_tp_ids, 1), 0) = 0 AND highest_tp_id IS NOT NULL
            THEN ARRAY[highest_tp_id]
        ELSE optimal_tp_ids
    END,
    improvement_tp_ids = CASE
        WHEN COALESCE(array_length(improvement_tp_ids, 1), 0) = 0 AND lowest_tp_id IS NOT NULL
            THEN ARRAY[lowest_tp_id]
        ELSE improvement_tp_ids
    END
WHERE highest_tp_id IS NOT NULL OR lowest_tp_id IS NOT NULL;

-- 3. Perbarui trigger pendaftaran guru baru agar otomatis menyertakan dapodik_code bawaan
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
        (v_school_id, 'PAI',  NULL,        'Pendidikan Agama dan Budi Pekerti', 'Agama', 'AGAMA', 'SD', 1),
        (v_school_id, 'PPKN', '200010000', 'Pendidikan Pancasila', 'Pancasila', 'UMUM', 'SD', 2),
        (v_school_id, 'BIND', '300110000', 'Bahasa Indonesia', 'B. Indo', 'UMUM', 'SD', 3),
        (v_school_id, 'MTK',  '401000000', 'Matematika', 'MTK', 'UMUM', 'SD', 4),
        (v_school_id, 'IPAS', '401900000', 'Ilmu Pengetahuan Alam dan Sosial', 'IPAS', 'UMUM', 'SD', 5),
        (v_school_id, 'PJOK', NULL,        'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'PJOK', 'UMUM', 'SD', 6),
        (v_school_id, 'SBD',  '843020100', 'Seni dan Budaya', 'Seni', 'UMUM', 'SD', 7),
        (v_school_id, 'BING', NULL,        'Bahasa Inggris', 'B. Ing', 'UMUM', 'SD', 8);

    INSERT INTO public.extracurriculars (school_id, name, is_active)
    VALUES
        (v_school_id, 'Pramuka', TRUE),
        (v_school_id, 'PMR / UKS', TRUE);

    RETURN NEW;
END;
$$;
