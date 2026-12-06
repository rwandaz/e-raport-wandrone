-- ============================================================================
-- MIGRATION 013: MODUL PENGOLAHAN NILAI SUMATIF & FORMATIF (OPSI PENDAMPING)
-- Idempoten & aman dijalankan ulang. Menambah 3 tabel additive tanpa mengubah
-- alur inti student_subject_summaries maupun kompatibilitas E-Daport Dapodik.
-- ============================================================================

-- 1. Konfigurasi Rumus Nilai Akhir & Acuan Interval KKTP per Kelas & Mapel
CREATE TABLE IF NOT EXISTS public.grade_weight_configs (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id          UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id   UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    class_group_id     UUID NOT NULL REFERENCES public.class_groups(id) ON DELETE CASCADE,
    subject_id         UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    calculation_mode   VARCHAR(30) NOT NULL DEFAULT 'AVERAGE_SUMATIF'
                       CHECK (calculation_mode IN ('AVERAGE_SUMATIF', 'WEIGHTED_COMPONENTS')),
    weight_slm         SMALLINT NOT NULL DEFAULT 60 CHECK (weight_slm BETWEEN 0 AND 100),
    weight_sts         SMALLINT NOT NULL DEFAULT 20 CHECK (weight_sts BETWEEN 0 AND 100),
    weight_sas         SMALLINT NOT NULL DEFAULT 20 CHECK (weight_sas BETWEEN 0 AND 100),
    kktp_threshold     SMALLINT NOT NULL DEFAULT 75 CHECK (kktp_threshold BETWEEN 0 AND 100),
    rounding_mode      VARCHAR(10) NOT NULL DEFAULT 'ROUND'
                       CHECK (rounding_mode IN ('ROUND', 'CEIL', 'FLOOR')),
    updated_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (school_id, academic_year_id, class_group_id, subject_id)
);

-- 2. Daftar Kolom Penilaian (Sumatif Lingkup Materi per TP, STS, SAS, Formatif)
CREATE TABLE IF NOT EXISTS public.assessments (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id          UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    academic_year_id   UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    class_group_id     UUID NOT NULL REFERENCES public.class_groups(id) ON DELETE CASCADE,
    subject_id         UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    tp_id              UUID REFERENCES public.tujuan_pembelajaran(id) ON DELETE SET NULL,
    category           VARCHAR(20) NOT NULL
                       CHECK (category IN ('FORMATIF', 'SUMATIF_TP', 'STS', 'SAS')),
    title              VARCHAR(120) NOT NULL,
    assessment_date    DATE,
    sort_order         SMALLINT NOT NULL DEFAULT 1,
    created_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Skor Mentah Siswa per Kolom Penilaian (NULL = belum ada nilai / susulan)
CREATE TABLE IF NOT EXISTS public.assessment_scores (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id             UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    assessment_id         UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
    student_enrollment_id UUID NOT NULL REFERENCES public.student_enrollments(id) ON DELETE CASCADE,
    score                 NUMERIC(5,2) CHECK (score BETWEEN 0 AND 100),
    is_remedial           BOOLEAN NOT NULL DEFAULT FALSE,
    note                  TEXT,
    updated_by_user_id    UUID REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (assessment_id, student_enrollment_id)
);

-- 4. Indeks Performa & Foreign Key
CREATE INDEX IF NOT EXISTS idx_gwc_lookup
    ON public.grade_weight_configs(school_id, academic_year_id, class_group_id, subject_id);

CREATE INDEX IF NOT EXISTS idx_assessments_lookup
    ON public.assessments(school_id, academic_year_id, class_group_id, subject_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_assessments_tp
    ON public.assessments(tp_id);

CREATE INDEX IF NOT EXISTS idx_assessment_scores_asm
    ON public.assessment_scores(assessment_id);

CREATE INDEX IF NOT EXISTS idx_assessment_scores_enr
    ON public.assessment_scores(student_enrollment_id);

CREATE INDEX IF NOT EXISTS idx_assessment_scores_school
    ON public.assessment_scores(school_id);

-- 5. Aktifkan Row Level Security (RLS) Multi-Tenant
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'grade_weight_configs',
        'assessments',
        'assessment_scores'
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

-- 6. Hak Akses API Supabase (Data API & Edge Functions)
GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.grade_weight_configs,
    public.assessments,
    public.assessment_scores
TO authenticated;

GRANT ALL PRIVILEGES ON
    public.grade_weight_configs,
    public.assessments,
    public.assessment_scores
TO service_role;

-- Segarkan schema cache PostgREST agar tabel langsung terbaca oleh API
NOTIFY pgrst, 'reload schema';

