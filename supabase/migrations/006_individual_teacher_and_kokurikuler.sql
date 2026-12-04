-- Migration 006: Individual Teacher SD Defaults & Kokurikuler 8 Dimensi Profil Lulusan (Panduan 2025/2026)

-- 1. Tambah kolom is_active pada p5_dimensions agar 8 Dimensi Profil Lulusan terbaru aktif tanpa merusak FK data lama
ALTER TABLE public.p5_dimensions
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.p5_dimensions
SET is_active = FALSE
WHERE id ILIKE 'p5-b-%' OR code LIKE 'P5-B-%';

INSERT INTO public.p5_dimensions (id, code, dimension_name, element_name, sub_element_name, phase_code, target_description, is_active)
VALUES
    ('DPL-01', 'DPL-01', 'Keimanan dan Ketakwaan', 'Akhlak & Spiritualitas', 'Menunjukkan rasa syukur, doa, dan menjaga ciptaan Tuhan', 'B', 'Menunjukkan rasa syukur, kebiasaan beribadah, dan kepedulian terhadap sesama serta ciptaan Tuhan dalam kegiatan sehari-hari.', TRUE),
    ('DPL-02', 'DPL-02', 'Kewargaan', 'Peduli Lingkungan & Sosial', 'Peduli terhadap lingkungan, gotong royong, dan kebinekaan', 'B', 'Berpartisipasi aktif menjaga lingkungan, bergotong royong, serta menghargai keberagaman dan aturan bersama.', TRUE),
    ('DPL-03', 'DPL-03', 'Penalaran Kritis', 'Analisis & Pemecahan Masalah', 'Mengamati, menjelaskan masalah, dan memberi solusi sederhana', 'B', 'Mampu mengamati fenomena nyata, mengidentifikasi dan menjelaskan permasalahan, serta mengusulkan solusi sederhana.', TRUE),
    ('DPL-04', 'DPL-04', 'Kreativitas', 'Gagasan & Karya Orisinal', 'Memiliki ide orisinal dan menghasilkan karya bermanfaat', 'B', 'Menghasilkan ide atau gagasan baru serta menuangkannya ke dalam karya, proyek, atau tindakan nyata yang bermanfaat.', TRUE),
    ('DPL-05', 'DPL-05', 'Kolaborasi', 'Kerja Sama Kelompok', 'Bekerja sama, berbagi tugas, dan aktif membantu teman', 'B', 'Mampu bekerja sama secara positif dalam kelompok, berbagi peran, dan membantu teman mencapai tujuan bersama.', TRUE),
    ('DPL-06', 'DPL-06', 'Kemandirian', 'Tanggung Jawab & Inisiatif', 'Melaksanakan tugas dengan tanggung jawab dan mengambil inisiatif', 'B', 'Menunjukkan inisiatif, disiplin, dan tanggung jawab pribadi dalam menyelesaikan tugas kegiatan tanpa bergantung penuh pada arahan.', TRUE),
    ('DPL-07', 'DPL-07', 'Kesehatan', 'Hidup Bersih, Sehat & Aman', 'Menjaga kebersihan, kebugaran fisik, dan keselamatan diri', 'B', 'Membiasakan pola hidup bersih dan sehat, menjaga kebugaran jasmani, serta memperhatikan keselamatan diri dan lingkungan.', TRUE),
    ('DPL-08', 'DPL-08', 'Komunikasi', 'Penyampaian Gagasan', 'Menyampaikan pendapat dan hasil kegiatan secara lisan/tertulis', 'B', 'Mampu menyampaikan pendapat, pengalaman belajar, dan hasil kegiatan secara santun, runtut, dan jelas baik lisan maupun tertulis.', TRUE)
ON CONFLICT (id) DO UPDATE SET
    code = EXCLUDED.code,
    dimension_name = EXCLUDED.dimension_name,
    element_name = EXCLUDED.element_name,
    sub_element_name = EXCLUDED.sub_element_name,
    phase_code = EXCLUDED.phase_code,
    target_description = EXCLUDED.target_description,
    is_active = TRUE;

-- 2. Tambah kolom activity_form (Bentuk Kegiatan Kokurikuler) pada p5_projects
ALTER TABLE public.p5_projects
    ADD COLUMN IF NOT EXISTS activity_form VARCHAR(120) NOT NULL DEFAULT 'Pembelajaran Kolaboratif Lintas Disiplin Ilmu';

-- 3. Perbarui trigger handle_new_auth_user agar khusus SD (individu guru) + langsung membuat 1 kelas aktif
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

    INSERT INTO public.subjects (school_id, code, name, short_name, subject_group, education_level_code, sort_order)
    VALUES
        (v_school_id, 'PAI', 'Pendidikan Agama dan Budi Pekerti', 'Agama', 'AGAMA', 'SD', 1),
        (v_school_id, 'PPKN', 'Pendidikan Pancasila', 'Pancasila', 'UMUM', 'SD', 2),
        (v_school_id, 'BIND', 'Bahasa Indonesia', 'B. Indo', 'UMUM', 'SD', 3),
        (v_school_id, 'MTK', 'Matematika', 'MTK', 'UMUM', 'SD', 4),
        (v_school_id, 'IPAS', 'Ilmu Pengetahuan Alam dan Sosial', 'IPAS', 'UMUM', 'SD', 5),
        (v_school_id, 'PJOK', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'PJOK', 'UMUM', 'SD', 6),
        (v_school_id, 'SBD', 'Seni dan Budaya', 'Seni', 'UMUM', 'SD', 7),
        (v_school_id, 'BING', 'Bahasa Inggris', 'B. Ing', 'UMUM', 'SD', 8);

    INSERT INTO public.extracurriculars (school_id, name, is_active)
    VALUES
        (v_school_id, 'Pramuka', TRUE),
        (v_school_id, 'PMR / UKS', TRUE);

    RETURN NEW;
END;
$$;

-- 4. Pastikan semua school yang sudah ada berada di jenjang SD dan memiliki minimal 1 kelas pada tahun ajaran aktif
UPDATE public.schools
SET education_level_code = 'SD'
WHERE education_level_code <> 'SD';

INSERT INTO public.class_groups (school_id, academic_year_id, grade_level_id, name, homeroom_teacher_id, capacity)
SELECT
    ay.school_id,
    ay.id,
    (SELECT id FROM public.grade_levels WHERE education_level_code = 'SD' AND grade_number = 4 LIMIT 1),
    'Kelas 4',
    s.owner_user_id,
    36
FROM public.academic_years ay
JOIN public.schools s ON s.id = ay.school_id
WHERE ay.is_active = TRUE
  AND NOT EXISTS (
      SELECT 1 FROM public.class_groups cg
      WHERE cg.school_id = ay.school_id AND cg.academic_year_id = ay.id
  )
  AND EXISTS (SELECT 1 FROM public.grade_levels WHERE education_level_code = 'SD' AND grade_number = 4);
