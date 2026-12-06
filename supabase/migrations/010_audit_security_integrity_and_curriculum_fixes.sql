-- ============================================================================
-- MIGRATION 010: AUDIT MENYELURUH — KEAMANAN RLS, INTEGRITAS DATA,
-- KOMPATIBILITAS e-RAPOR SD DAPODIK, KOKURIKULER, & KELENGKAPAN CP 2025/2026
-- Idempoten & aman dijalankan ulang pada database produksi maupun instalasi baru.
-- ============================================================================

-- 1. PERBAIKAN KRITIS (SEC-01): Cegah Privilege Escalation pada public.users
--    Sebelumnya fungsi memakai SECURITY DEFINER sehingga current_user = 'postgres'
--    dan blok IF current_user IN ('authenticated','anon') SELALU FALSE!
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
        NEW.email := OLD.email;
        NEW.username := OLD.username;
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

DROP TRIGGER IF EXISTS trg_prevent_privilege_escalation ON public.users;
CREATE TRIGGER trg_prevent_privilege_escalation
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION private.prevent_user_privilege_escalation();

-- Perketat policy users_update_own agar akun nonaktif tidak dapat mengubah profil
DROP POLICY IF EXISTS users_update_own ON public.users;
CREATE POLICY users_update_own ON public.users
    FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = id AND is_active = TRUE)
    WITH CHECK ((SELECT auth.uid()) = id AND is_active = TRUE);

-- Cegah mutasi owner_user_id / is_active pada public.schools melalui API klien
CREATE OR REPLACE FUNCTION private.prevent_school_ownership_hijack()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    jwt_role TEXT := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
BEGIN
    IF current_user IN ('authenticated', 'anon') OR jwt_role IN ('authenticated', 'anon') THEN
        NEW.owner_user_id := OLD.owner_user_id;
        NEW.is_active := OLD.is_active;
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_school_ownership_hijack ON public.schools;
CREATE TRIGGER trg_prevent_school_ownership_hijack
BEFORE UPDATE ON public.schools
FOR EACH ROW EXECUTE FUNCTION private.prevent_school_ownership_hijack();

-- 2. PERBAIKAN KRITIS (SEC-02): Indeks Unik Case-Insensitive untuk username
--    Normalisasi data eksisting terlebih dahulu secara aman.
UPDATE public.users
SET username = lower(trim(username))
WHERE username IS NOT NULL
  AND username <> lower(trim(username))
  AND NOT EXISTS (
      SELECT 1 FROM public.users u2
      WHERE u2.id <> public.users.id
        AND lower(trim(u2.username)) = lower(trim(public.users.username))
  );

DROP INDEX IF EXISTS public.idx_users_username_lower;
CREATE UNIQUE INDEX IF NOT EXISTS uidx_users_username_lower
    ON public.users (lower(username))
    WHERE username IS NOT NULL;

-- Hapus RPC warisan resolve_login_email_by_phone (duplikat tidak terpakai)
REVOKE ALL ON FUNCTION public.resolve_login_email_by_phone(TEXT) FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.resolve_login_email_by_phone(TEXT);

-- Perbaiki resolve_login_email agar deterministik dan hanya mengembalikan akun aktif
CREATE OR REPLACE FUNCTION public.resolve_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    raw_id   TEXT := trim(COALESCE(p_identifier, ''));
    norm_ph  TEXT;
    found_em TEXT;
BEGIN
    IF raw_id = '' THEN
        RETURN NULL;
    END IF;

    -- 1. Cocokkan username (case-insensitive, deterministik)
    SELECT u.email INTO found_em
    FROM public.users u
    WHERE u.username IS NOT NULL
      AND lower(u.username) = lower(raw_id)
      AND u.is_active = TRUE
    ORDER BY u.created_at ASC
    LIMIT 1;

    IF found_em IS NOT NULL THEN
        RETURN found_em;
    END IF;

    -- 2. Cocokkan email
    IF position('@' IN raw_id) > 1 THEN
        SELECT u.email INTO found_em
        FROM public.users u
        WHERE lower(u.email) = lower(raw_id)
          AND u.is_active = TRUE
        ORDER BY u.created_at ASC
        LIMIT 1;
        RETURN found_em;
    END IF;

    -- 3. Cocokkan nomor telepon
    norm_ph := public.normalize_phone_id(raw_id);
    IF norm_ph IS NOT NULL AND length(norm_ph) >= 8 THEN
        SELECT u.email INTO found_em
        FROM public.users u
        WHERE u.phone IS NOT NULL
          AND public.normalize_phone_id(u.phone) = norm_ph
          AND u.is_active = TRUE
        ORDER BY u.created_at ASC
        LIMIT 1;
        RETURN found_em;
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_login_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_login_email(TEXT) TO anon, authenticated;

-- 3. PERBAIKAN KRITIS (ALG-01 / C-3): Bersihkan UUID Hantu di optimal_tp_ids & improvement_tp_ids
--    saat Tujuan Pembelajaran dihapus agar simpan nilai tidak pernah crash FK violation.
CREATE OR REPLACE FUNCTION private.cleanup_deleted_tp_from_summaries()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.student_subject_summaries
    SET
        optimal_tp_ids = array_remove(optimal_tp_ids, OLD.id),
        improvement_tp_ids = array_remove(improvement_tp_ids, OLD.id),
        highest_tp_id = CASE WHEN highest_tp_id = OLD.id THEN NULL ELSE highest_tp_id END,
        lowest_tp_id = CASE WHEN lowest_tp_id = OLD.id THEN NULL ELSE lowest_tp_id END,
        updated_at = NOW()
    WHERE school_id = OLD.school_id
      AND (
          OLD.id = ANY(optimal_tp_ids)
          OR OLD.id = ANY(improvement_tp_ids)
          OR highest_tp_id = OLD.id
          OR lowest_tp_id = OLD.id
      );
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_deleted_tp_from_summaries ON public.tujuan_pembelajaran;
CREATE TRIGGER trg_cleanup_deleted_tp_from_summaries
AFTER DELETE ON public.tujuan_pembelajaran
FOR EACH ROW EXECUTE FUNCTION private.cleanup_deleted_tp_from_summaries();

-- Pembersihan satu kali untuk UUID TP hantu yang sudah terlanjur ada di tabel
UPDATE public.student_subject_summaries s
SET
    optimal_tp_ids = COALESCE(
        (SELECT array_agg(u.tp_uid) FROM unnest(s.optimal_tp_ids) AS u(tp_uid)
         WHERE EXISTS (SELECT 1 FROM public.tujuan_pembelajaran tp WHERE tp.id = u.tp_uid)),
        '{}'::UUID[]
    ),
    improvement_tp_ids = COALESCE(
        (SELECT array_agg(u.tp_uid) FROM unnest(s.improvement_tp_ids) AS u(tp_uid)
         WHERE EXISTS (SELECT 1 FROM public.tujuan_pembelajaran tp WHERE tp.id = u.tp_uid)),
        '{}'::UUID[]
    )
WHERE COALESCE(array_length(s.optimal_tp_ids, 1), 0) > 0
   OR COALESCE(array_length(s.improvement_tp_ids, 1), 0) > 0;

-- 4. PERBAIKAN TINGGI (SEC-05 / H-1): Integritas FK Lintas-Tenant pada Tabel Enrollment & Anak
CREATE OR REPLACE FUNCTION private.enforce_student_enrollment_school()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.students st
        WHERE st.id = NEW.student_id AND st.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: student_id bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.class_groups cg
        WHERE cg.id = NEW.class_group_id AND cg.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: class_group_id bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.academic_years ay
        WHERE ay.id = NEW.academic_year_id AND ay.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: academic_year_id bukan milik sekolah ini.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_enrollment_school ON public.student_enrollments;
CREATE TRIGGER trg_enforce_enrollment_school
BEFORE INSERT OR UPDATE ON public.student_enrollments
FOR EACH ROW EXECUTE FUNCTION private.enforce_student_enrollment_school();

CREATE OR REPLACE FUNCTION private.enforce_same_school_enrollment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.student_enrollments enr
        WHERE enr.id = NEW.student_enrollment_id AND enr.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: student_enrollment_id bukan milik sekolah ini.';
    END IF;
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    tbl TEXT;
    enr_tables TEXT[] := ARRAY[
        'student_subject_summaries',
        'p5_student_assessments',
        'student_extracurriculars',
        'student_attendance',
        'homeroom_notes',
        'report_card_snapshots'
    ];
BEGIN
    FOREACH tbl IN ARRAY enr_tables LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_enforce_same_school_enr ON public.%I', tbl);
        EXECUTE format(
            'CREATE TRIGGER trg_enforce_same_school_enr BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.enforce_same_school_enrollment()',
            tbl
        );
    END LOOP;
END $$;

-- 5. PERBAIKAN (DB-05 / M-5): Pastikan Maksimal 1 Tahun Ajaran Aktif per Sekolah + RPC Atomik
WITH ranked_active AS (
    SELECT id, school_id,
           ROW_NUMBER() OVER (PARTITION BY school_id ORDER BY year_label DESC, semester DESC, created_at DESC) AS rn
    FROM public.academic_years
    WHERE is_active = TRUE
)
UPDATE public.academic_years ay
SET is_active = FALSE
FROM ranked_active ra
WHERE ay.id = ra.id AND ra.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uidx_academic_years_single_active
    ON public.academic_years (school_id)
    WHERE is_active = TRUE;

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

    UPDATE public.academic_years
    SET is_active = FALSE
    WHERE school_id = v_school_id AND is_active = TRUE AND id <> p_academic_year_id;

    UPDATE public.academic_years
    SET is_active = TRUE
    WHERE id = p_academic_year_id;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_academic_year(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_academic_year(UUID) TO authenticated;

-- Indeks performa tambahan
CREATE INDEX IF NOT EXISTS idx_student_enrollments_student_id
    ON public.student_enrollments (student_id);
CREATE INDEX IF NOT EXISTS idx_cp_edu_phase_subj
    ON public.capaian_pembelajaran (education_level_code, phase_code, subject_code);

-- 6. PERBAIKAN ISTILAH & RUBRIK KOKURIKULER (Panduan Kokurikuler SD 2025/2026)
--    a) Samakan nama lengkap resmi Dimensi 1: "Keimanan dan Ketakwaan terhadap Tuhan Yang Maha Esa"
UPDATE public.p5_dimensions
SET dimension_name = 'Keimanan dan Ketakwaan terhadap Tuhan Yang Maha Esa'
WHERE id = 'DPL-01';

--    b) Migrasi aman satu-kali data asesmen DPL lama: UI sebelumnya hanya menyediakan (MB, BSH, SB=Sangat Berkembang)
--       sehingga nilai 'SB' pada dimensi DPL-* bermakna 'SAB' (Sangat Berkembang).
--       Dibungkus penanda satu-kali agar aman dijalankan ulang tanpa merusak nilai 'SB' baru.
CREATE TABLE IF NOT EXISTS private.one_time_migrations (
    key         TEXT PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM private.one_time_migrations WHERE key = '010_dpl_sb_to_sab'
    ) THEN
        UPDATE public.p5_student_assessments
        SET achievement_level = 'SAB'
        WHERE achievement_level = 'SB'
          AND p5_dimension_id LIKE 'DPL-%';

        INSERT INTO private.one_time_migrations (key)
        VALUES ('010_dpl_sb_to_sab')
        ON CONFLICT (key) DO NOTHING;
    END IF;
END $$;

-- 7. PERBAIKAN TRIGGER DAFTAR BARU: Jangan Auto-Seed IPAS untuk Kelas 1 & 2 (Fase A)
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

    IF v_phone IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.users u WHERE u.id <> NEW.id AND public.normalize_phone_id(u.phone) = v_phone
    ) THEN
        RAISE EXCEPTION 'Nomor telepon sudah terdaftar pada akun lain.';
    END IF;

    IF v_username IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.users u WHERE u.id <> NEW.id AND lower(u.username) = v_username
    ) THEN
        RAISE EXCEPTION 'Username sudah digunakan oleh akun lain.';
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

    -- Mapel inti Guru Kelas SD: PPKN, BIND, MTK, SBD (dan IPAS khusus Kelas 3-6 / Fase B-C)
    INSERT INTO public.subjects (school_id, code, dapodik_code, name, short_name, subject_group, education_level_code, sort_order)
    VALUES
        (v_school_id, 'PPKN', '200010000', 'Pendidikan Pancasila', 'Pancasila', 'UMUM', 'SD', 20),
        (v_school_id, 'BIND', '300110000', 'Bahasa Indonesia', 'B. Indo', 'UMUM', 'SD', 30),
        (v_school_id, 'MTK',  '401000000', 'Matematika', 'MTK', 'UMUM', 'SD', 40),
        (v_school_id, 'SBD',  '843020100', 'Seni dan Budaya', 'Seni', 'UMUM', 'SD', 70);

    IF v_grade_num >= 3 THEN
        INSERT INTO public.subjects (school_id, code, dapodik_code, name, short_name, subject_group, education_level_code, sort_order)
        VALUES
            (v_school_id, 'IPAS', '401900000', 'Ilmu Pengetahuan Alam dan Sosial', 'IPAS', 'UMUM', 'SD', 50);
    END IF;

    INSERT INTO public.extracurriculars (school_id, name, is_active)
    VALUES
        (v_school_id, 'Pramuka', TRUE),
        (v_school_id, 'PMR / UKS', TRUE);

    RETURN NEW;
END;
$$;

-- 8. PERBAIKAN SEED CP RESMI (SK BSKAP 046/2025):
--    a) Bersihkan artefak scrape PDF pada seed 002
UPDATE public.capaian_pembelajaran
SET description = regexp_replace(description, '\.\s+[0-9]+\.\s*$', '.')
WHERE school_id IS NULL
  AND subject_code = 'PAK'
  AND description ~ '\.\s+[0-9]+\.\s*$';

UPDATE public.capaian_pembelajaran
SET description = replace(description, '( Listening - Writing )', '( Listening - Speaking )')
WHERE id IN ('cp-046-sd-c-bing-01', 'cp-046-mi-c-bing-01')
  AND description LIKE '%Listening - Writing%';

UPDATE public.capaian_pembelajaran
SET description = replace(description, 'radisi suci', 'tradisi suci')
WHERE school_id IS NULL AND description LIKE '%radisi suci%';

UPDATE public.capaian_pembelajaran
SET description = replace(description, 'me-nubuat-kan', 'menubuatkan')
WHERE school_id IS NULL AND description LIKE '%me-nubuat-kan%';

--    b) Lengkapi elemen resmi SD/MI yang hilang pada seed 002 (verbatim SK BSKAP 046/2025):
--       1. PAI Elemen 1 (Al-Qur'an Hadis) Fase A, B, C
--       2. Koding dan Kecerdasan Artifisial (KKA) Fase C (4 elemen)
--       3. Seni Musik Elemen 3 (Berpikir dan Bekerja Artistik) Fase A, B, C
--       4. Seni Tari Elemen 3 & 5 (Fase A, B, C) dan Elemen 4 (Fase C)
--       5. Seni Teater Elemen 2 (Merefleksikan) Fase C
INSERT INTO public.capaian_pembelajaran (
    id, regulation_version_id, education_level_code, phase_code,
    subject_code, subject_name, element_name, cp_code, description, sort_order
) VALUES
    -- PAI Al-Qur'an Hadis (SD & MI Fase A, B, C)
    ('cp-046-sd-a-pai-01', 'reg-bskap-046-2025', 'SD', 'A', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-A-PAI-01', 'Memahami huruf hijaiah berharakat, huruf hijaiah bersambung, Surah al-Fātiḥah, beberapa surah pendek Al-Qur''an, dan hadis tentang kebersihan.', 0),
    ('cp-046-mi-a-pai-01', 'reg-bskap-046-2025', 'MI', 'A', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-A-PAI-01', 'Memahami huruf hijaiah berharakat, huruf hijaiah bersambung, Surah al-Fātiḥah, beberapa surah pendek Al-Qur''an, dan hadis tentang kebersihan.', 0),
    ('cp-046-sd-b-pai-01', 'reg-bskap-046-2025', 'SD', 'B', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-B-PAI-01', 'Memahami beberapa surah pendek, ayat Al-Qur''an dan hadis tentang kewajiban salat dan menjaga hubungan baik dengan sesama.', 8),
    ('cp-046-mi-b-pai-01', 'reg-bskap-046-2025', 'MI', 'B', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-B-PAI-01', 'Memahami beberapa surah pendek, ayat Al-Qur''an dan hadis tentang kewajiban salat dan menjaga hubungan baik dengan sesama.', 8),
    ('cp-046-sd-c-pai-01', 'reg-bskap-046-2025', 'SD', 'C', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-C-PAI-01', 'Memahami beberapa surah pendek dan ayat Al-Qur''an serta hadis tentang keragaman.', 16),
    ('cp-046-mi-c-pai-01', 'reg-bskap-046-2025', 'MI', 'C', 'PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 'Al-Qur''an Hadis', 'CP-C-PAI-01', 'Memahami beberapa surah pendek dan ayat Al-Qur''an serta hadis tentang keragaman.', 16),

    -- Koding dan Kecerdasan Artifisial (KKA) SD & MI Fase C
    ('cp-046-sd-c-kka-01', 'reg-bskap-046-2025', 'SD', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Berpikir Komputasional', 'CP-C-KKA-01', 'Memahami permasalahan sederhana dalam kehidupan sehari-hari, menerapkan pemecahan masalah secara sistematis, serta menuliskan instruksi logis dan terstruktur menggunakan sekumpulan kosakata atau simbol.', 901),
    ('cp-046-mi-c-kka-01', 'reg-bskap-046-2025', 'MI', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Berpikir Komputasional', 'CP-C-KKA-01', 'Memahami permasalahan sederhana dalam kehidupan sehari-hari, menerapkan pemecahan masalah secara sistematis, serta menuliskan instruksi logis dan terstruktur menggunakan sekumpulan kosakata atau simbol.', 901),
    ('cp-046-sd-c-kka-02', 'reg-bskap-046-2025', 'SD', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Literasi Digital', 'CP-C-KKA-02', 'Memahami konsep dasar, manfaat, dan dampak teknologi digital, memahami sistem komputer tingkat pradasar, menerapkan pengamanan informasi pribadi dalam komunikasi daring, memanfaatkan internet, dan memproduksi serta mendiseminasi konten digital dalam bentuk teks dan gambar.', 902),
    ('cp-046-mi-c-kka-02', 'reg-bskap-046-2025', 'MI', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Literasi Digital', 'CP-C-KKA-02', 'Memahami konsep dasar, manfaat, dan dampak teknologi digital, memahami sistem komputer tingkat pradasar, menerapkan pengamanan informasi pribadi dalam komunikasi daring, memanfaatkan internet, dan memproduksi serta mendiseminasi konten digital dalam bentuk teks dan gambar.', 902),
    ('cp-046-sd-c-kka-03', 'reg-bskap-046-2025', 'SD', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Literasi dan Etika Kecerdasan Artifisial', 'CP-C-KKA-03', 'Memahami konsep KA sederhana, manfaat dan dampak KA pada kehidupan sehari-hari, prinsip bahwa KA dikembangkan untuk meningkatkan kesejahteraan manusia dan tidak boleh merugikan manusia, mengetahui perbedaan manusia dan komputer dalam melakukan penginderaan, dan mengetahui perbedaan antara mesin cerdas dan mesin non-cerdas. Memahami etika dasar penggunaan KA seperti empati dan tidak menyakiti orang lain.', 903),
    ('cp-046-mi-c-kka-03', 'reg-bskap-046-2025', 'MI', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Literasi dan Etika Kecerdasan Artifisial', 'CP-C-KKA-03', 'Memahami konsep KA sederhana, manfaat dan dampak KA pada kehidupan sehari-hari, prinsip bahwa KA dikembangkan untuk meningkatkan kesejahteraan manusia dan tidak boleh merugikan manusia, mengetahui perbedaan manusia dan komputer dalam melakukan penginderaan, dan mengetahui perbedaan antara mesin cerdas dan mesin non-cerdas. Memahami etika dasar penggunaan KA seperti empati dan tidak menyakiti orang lain.', 903),
    ('cp-046-sd-c-kka-04', 'reg-bskap-046-2025', 'SD', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Pemanfaatan dan Pengembangan Kecerdasan Artifisial', 'CP-C-KKA-04', 'Menyimulasikan secara sederhana kerja KA saat mengenali pola, mengklasifikasi benda konkret berdasarkan sifatnya, dan mengetahui bagaimana prediksi sistem KA dipengaruhi input benda konkret.', 904),
    ('cp-046-mi-c-kka-04', 'reg-bskap-046-2025', 'MI', 'C', 'KKA', 'Koding dan Kecerdasan Artifisial', 'Pemanfaatan dan Pengembangan Kecerdasan Artifisial', 'CP-C-KKA-04', 'Menyimulasikan secara sederhana kerja KA saat mengenali pola, mengklasifikasi benda konkret berdasarkan sifatnya, dan mengetahui bagaimana prediksi sistem KA dipengaruhi input benda konkret.', 904),

    -- Seni Musik Elemen 3 (Berpikir dan Bekerja Artistik) Fase A, B, C
    ('cp-046-sd-a-sbd_musik-03', 'reg-bskap-046-2025', 'SD', 'A', 'SBD_MUSIK', 'Seni Musik', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-A-SBD_MUSIK-03', 'Menirukan pola irama dan nada menggunakan alat musik ritmis atau melodis; mengenali ragam alat musik dan bunyi yang dihasilkan; mengenali cara memainkan dan membersihkan instrumen/alat musik.', 617),
    ('cp-046-mi-a-sbd_musik-03', 'reg-bskap-046-2025', 'MI', 'A', 'SBD_MUSIK', 'Seni Musik', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-A-SBD_MUSIK-03', 'Menirukan pola irama dan nada menggunakan alat musik ritmis atau melodis; mengenali ragam alat musik dan bunyi yang dihasilkan; mengenali cara memainkan dan membersihkan instrumen/alat musik.', 617),
    ('cp-046-sd-b-sbd_musik-03', 'reg-bskap-046-2025', 'SD', 'B', 'SBD_MUSIK', 'Seni Musik', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-B-SBD_MUSIK-03', 'Menirukan pola irama dan melodi menggunakan alat musik ritmis atau melodis; menyebutkan karakteristik ragam alat musik dan bunyi yang dihasilkan; mengetahui cara memainkan dan merawat alat musik.', 625),
    ('cp-046-mi-b-sbd_musik-03', 'reg-bskap-046-2025', 'MI', 'B', 'SBD_MUSIK', 'Seni Musik', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-B-SBD_MUSIK-03', 'Menirukan pola irama dan melodi menggunakan alat musik ritmis atau melodis; menyebutkan karakteristik ragam alat musik dan bunyi yang dihasilkan; mengetahui cara memainkan dan merawat alat musik.', 625),
    ('cp-046-sd-c-sbd_musik-03', 'reg-bskap-046-2025', 'SD', 'C', 'SBD_MUSIK', 'Seni Musik', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-C-SBD_MUSIK-03', 'Mengeksplorasi variasi pola irama, tempo dan melodi dengan alat musik ritmis dan melodis menggunakan notasi musik dan teknik dasar yang telah dipelajari; menemukan alternatif untuk menghasilkan bunyi musik sederhana melalui eksplorasi material yang tersedia di lingkungan sekitar dan menerapkan cara memainkan dan merawat alat musik dengan teknik yang tepat sesuai dengan spesifikasi bahan alat musik.', 633),
    ('cp-046-mi-c-sbd_musik-03', 'reg-bskap-046-2025', 'MI', 'C', 'SBD_MUSIK', 'Seni Musik', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-C-SBD_MUSIK-03', 'Mengeksplorasi variasi pola irama, tempo dan melodi dengan alat musik ritmis dan melodis menggunakan notasi musik dan teknik dasar yang telah dipelajari; menemukan alternatif untuk menghasilkan bunyi musik sederhana melalui eksplorasi material yang tersedia di lingkungan sekitar dan menerapkan cara memainkan dan merawat alat musik dengan teknik yang tepat sesuai dengan spesifikasi bahan alat musik.', 633),

    -- Seni Tari Elemen hilang (Fase A, B, C)
    ('cp-046-sd-a-sbd_tari-03', 'reg-bskap-046-2025', 'SD', 'A', 'SBD_TARI', 'Seni Tari', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-A-SBD_TARI-03', 'Meragakan hasil gerak berdasarkan etika sebagai penampil dan penonton dengan keyakinan dan percaya diri saat mengekspresikan ide, perasaan kepada penonton atau lingkungan sekitar.', 727),
    ('cp-046-mi-a-sbd_tari-03', 'reg-bskap-046-2025', 'MI', 'A', 'SBD_TARI', 'Seni Tari', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-A-SBD_TARI-03', 'Meragakan hasil gerak berdasarkan etika sebagai penampil dan penonton dengan keyakinan dan percaya diri saat mengekspresikan ide, perasaan kepada penonton atau lingkungan sekitar.', 727),
    ('cp-046-sd-a-sbd_tari-05', 'reg-bskap-046-2025', 'SD', 'A', 'SBD_TARI', 'Seni Tari', 'Berdampak (Impacting)', 'CP-A-SBD_TARI-05', 'Menerima proses pembelajaran sehingga tumbuh rasa ingin tahu dan dapat menunjukkan antusiasme yang berdampak pada kemampuan diri dalam menyelesaikan aktivitas pembelajaran tari.', 729),
    ('cp-046-mi-a-sbd_tari-05', 'reg-bskap-046-2025', 'MI', 'A', 'SBD_TARI', 'Seni Tari', 'Berdampak (Impacting)', 'CP-A-SBD_TARI-05', 'Menerima proses pembelajaran sehingga tumbuh rasa ingin tahu dan dapat menunjukkan antusiasme yang berdampak pada kemampuan diri dalam menyelesaikan aktivitas pembelajaran tari.', 729),
    ('cp-046-sd-b-sbd_tari-03', 'reg-bskap-046-2025', 'SD', 'B', 'SBD_TARI', 'Seni Tari', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-B-SBD_TARI-03', 'Meragakan hasil tari dengan bekerja secara kooperatif untuk mengembangkan kemampuan bekerja sama dan saling menghargai demi tercapainya tujuan bersama.', 733),
    ('cp-046-mi-b-sbd_tari-03', 'reg-bskap-046-2025', 'MI', 'B', 'SBD_TARI', 'Seni Tari', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-B-SBD_TARI-03', 'Meragakan hasil tari dengan bekerja secara kooperatif untuk mengembangkan kemampuan bekerja sama dan saling menghargai demi tercapainya tujuan bersama.', 733),
    ('cp-046-sd-b-sbd_tari-05', 'reg-bskap-046-2025', 'SD', 'B', 'SBD_TARI', 'Seni Tari', 'Berdampak (Impacting)', 'CP-B-SBD_TARI-05', 'Menerima proses pembelajaran sehingga tumbuh rasa ingin tahu dan dapat menunjukkan usaha yang berdampak pada kemampuan diri dalam menyelesaikan aktivitas pembelajaran tari.', 735),
    ('cp-046-mi-b-sbd_tari-05', 'reg-bskap-046-2025', 'MI', 'B', 'SBD_TARI', 'Seni Tari', 'Berdampak (Impacting)', 'CP-B-SBD_TARI-05', 'Menerima proses pembelajaran sehingga tumbuh rasa ingin tahu dan dapat menunjukkan usaha yang berdampak pada kemampuan diri dalam menyelesaikan aktivitas pembelajaran tari.', 735),
    ('cp-046-sd-c-sbd_tari-03', 'reg-bskap-046-2025', 'SD', 'C', 'SBD_TARI', 'Seni Tari', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-C-SBD_TARI-03', 'Meragakan hasil rangkaian gerak tari menggunakan unsur pendukung tari dengan menunjukan kerja sama dan berperan aktif dalam kelompok.', 739),
    ('cp-046-mi-c-sbd_tari-03', 'reg-bskap-046-2025', 'MI', 'C', 'SBD_TARI', 'Seni Tari', 'Berpikir dan Bekerja Artistik (Thinking and Working Artistically)', 'CP-C-SBD_TARI-03', 'Meragakan hasil rangkaian gerak tari menggunakan unsur pendukung tari dengan menunjukan kerja sama dan berperan aktif dalam kelompok.', 739),
    ('cp-046-sd-c-sbd_tari-04', 'reg-bskap-046-2025', 'SD', 'C', 'SBD_TARI', 'Seni Tari', 'Menciptakan (Creating)', 'CP-C-SBD_TARI-04', 'Merangkai gerak tari yang berpijak pada tradisi/kreasi dengan menerapkan desain kelompok.', 740),
    ('cp-046-mi-c-sbd_tari-04', 'reg-bskap-046-2025', 'MI', 'C', 'SBD_TARI', 'Seni Tari', 'Menciptakan (Creating)', 'CP-C-SBD_TARI-04', 'Merangkai gerak tari yang berpijak pada tradisi/kreasi dengan menerapkan desain kelompok.', 740),
    ('cp-046-sd-c-sbd_tari-05', 'reg-bskap-046-2025', 'SD', 'C', 'SBD_TARI', 'Seni Tari', 'Berdampak (Impacting)', 'CP-C-SBD_TARI-05', 'Menanggapi kejadian-kejadian di lingkungan sekitar melalui tari yang disajikan kepada penonton atau masyarakat sekitar.', 741),
    ('cp-046-mi-c-sbd_tari-05', 'reg-bskap-046-2025', 'MI', 'C', 'SBD_TARI', 'Seni Tari', 'Berdampak (Impacting)', 'CP-C-SBD_TARI-05', 'Menanggapi kejadian-kejadian di lingkungan sekitar melalui tari yang disajikan kepada penonton atau masyarakat sekitar.', 741),

    -- Seni Teater Elemen 2 Fase C
    ('cp-046-sd-c-sbd_teater-02', 'reg-bskap-046-2025', 'SD', 'C', 'SBD_TEATER', 'Seni Teater', 'Merefleksikan (Reflection)', 'CP-C-SBD_TEATER-02', 'Menceritakan pendapatnya tentang sebuah cerita sederhana (penokohan, perwatakan).', 809),
    ('cp-046-mi-c-sbd_teater-02', 'reg-bskap-046-2025', 'MI', 'C', 'SBD_TEATER', 'Seni Teater', 'Merefleksikan (Reflection)', 'CP-C-SBD_TEATER-02', 'Menceritakan pendapatnya tentang sebuah cerita sederhana (penokohan, perwatakan).', 809)
ON CONFLICT DO NOTHING;
