-- ============================================================================
-- MIGRATION 008: DUKUNGAN CP MANDIRI PER SEKOLAH (SIMPAN & HAPUS)
-- Memungkinkan guru menyimpan dan menghapus Capaian Pembelajaran (CP) Mandiri
-- secara terisolasi per school_id tanpa mengubah CP Resmi Nasional.
-- ============================================================================

ALTER TABLE public.capaian_pembelajaran
    ADD COLUMN IF NOT EXISTS school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

-- Ganti constraint unik global menjadi indeks unik parsial (nasional vs per sekolah)
ALTER TABLE public.capaian_pembelajaran
    DROP CONSTRAINT IF EXISTS capaian_pembelajaran_regulation_version_id_education_level__key;

CREATE UNIQUE INDEX IF NOT EXISTS uidx_cp_national
    ON public.capaian_pembelajaran (regulation_version_id, education_level_code, phase_code, cp_code)
    WHERE school_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uidx_cp_school_custom
    ON public.capaian_pembelajaran (school_id, education_level_code, phase_code, cp_code)
    WHERE school_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cp_school_id
    ON public.capaian_pembelajaran (school_id)
    WHERE school_id IS NOT NULL;

-- Hak akses tabel untuk pengguna terautentikasi (tetap dibatasi RLS per school_id)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.capaian_pembelajaran TO authenticated;

-- Kebijakan RLS: CP Nasional (school_id IS NULL) tetap read-only;
-- CP Mandiri (school_id = milik sekolah) bisa dilihat, ditambah, diubah, dan dihapus oleh pemiliknya.
DROP POLICY IF EXISTS ref_cp_select ON public.capaian_pembelajaran;
DROP POLICY IF EXISTS cp_select_national_or_own ON public.capaian_pembelajaran;
CREATE POLICY cp_select_national_or_own ON public.capaian_pembelajaran
    FOR SELECT TO authenticated
    USING (school_id IS NULL OR private.user_has_school_access(school_id));

DROP POLICY IF EXISTS cp_insert_own ON public.capaian_pembelajaran;
CREATE POLICY cp_insert_own ON public.capaian_pembelajaran
    FOR INSERT TO authenticated
    WITH CHECK (school_id IS NOT NULL AND private.user_has_school_access(school_id));

DROP POLICY IF EXISTS cp_update_own ON public.capaian_pembelajaran;
CREATE POLICY cp_update_own ON public.capaian_pembelajaran
    FOR UPDATE TO authenticated
    USING (school_id IS NOT NULL AND private.user_has_school_access(school_id))
    WITH CHECK (school_id IS NOT NULL AND private.user_has_school_access(school_id));

DROP POLICY IF EXISTS cp_delete_own ON public.capaian_pembelajaran;
CREATE POLICY cp_delete_own ON public.capaian_pembelajaran
    FOR DELETE TO authenticated
    USING (school_id IS NOT NULL AND private.user_has_school_access(school_id));
