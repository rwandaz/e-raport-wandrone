-- Support login with Username, Email, or Phone Number + Password

ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS username VARCHAR(60) UNIQUE;

CREATE INDEX IF NOT EXISTS idx_users_username_lower
    ON public.users (LOWER(username));

CREATE OR REPLACE FUNCTION public.resolve_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    raw_id TEXT;
    norm_phone TEXT;
    found_email TEXT;
BEGIN
    raw_id := trim(COALESCE(p_identifier, ''));
    IF raw_id = '' THEN
        RETURN NULL;
    END IF;

    -- 1. Cek kecocokan username (case-insensitive)
    SELECT u.email INTO found_email
    FROM public.users u
    WHERE LOWER(u.username) = LOWER(raw_id)
      AND u.is_active = TRUE
    LIMIT 1;

    IF found_email IS NOT NULL THEN
        RETURN found_email;
    END IF;

    -- 2. Cek kecocokan nomor telepon ternormalisasi
    norm_phone := public.normalize_phone_id(raw_id);
    IF norm_phone IS NOT NULL THEN
        SELECT u.email INTO found_email
        FROM public.users u
        WHERE public.normalize_phone_id(u.phone) = norm_phone
          AND u.is_active = TRUE
        LIMIT 1;
        IF found_email IS NOT NULL THEN
            RETURN found_email;
        END IF;
    END IF;

    -- 3. Cek kecocokan email (hanya jika akun aktif)
    IF position('@' IN raw_id) > 0 THEN
        SELECT u.email INTO found_email
        FROM public.users u
        WHERE LOWER(u.email) = LOWER(raw_id)
          AND u.is_active = TRUE
        LIMIT 1;
        RETURN found_email;
    END IF;

    RETURN NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_login_email(TEXT) TO anon, authenticated;

-- Update trigger agar menyimpan username jika disertakan saat pendaftaran/pembuatan user
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_full_name TEXT;
    v_username  TEXT;
    v_phone     TEXT;
    v_sch_name  TEXT;
    v_edu       TEXT;
    v_school_id UUID;
BEGIN
    v_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));
    v_username  := NULLIF(lower(trim(NEW.raw_user_meta_data ->> 'username')), '');
    v_phone     := public.normalize_phone_id(NEW.raw_user_meta_data ->> 'phone');
    v_sch_name  := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'school_name'), ''), 'Satuan Pendidikan');
    v_edu       := COALESCE(NULLIF(upper(trim(NEW.raw_user_meta_data ->> 'education_level_code')), ''), 'SD');

    IF NOT EXISTS (SELECT 1 FROM public.education_levels WHERE code = v_edu) THEN
        v_edu := 'SD';
    END IF;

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

    INSERT INTO public.academic_years (school_id, year_label, semester, start_date, end_date, midterm_report_date, final_report_date, is_active)
    VALUES (v_school_id, '2026/2027', 1, '2026-07-13', '2026-12-18', '2026-10-09', '2026-12-18', TRUE);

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
