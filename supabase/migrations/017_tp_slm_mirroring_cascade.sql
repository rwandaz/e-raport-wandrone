-- ============================================================================
-- MIGRATION 017: MIRRORING TP -> KOLOM SLM (ON DELETE CASCADE)
-- Idempoten & aman dijalankan ulang.
-- Mengubah FK public.assessments(tp_id) dari ON DELETE SET NULL menjadi
-- ON DELETE CASCADE agar saat Tujuan Pembelajaran (TP) dihapus di menu CP & TP,
-- kolom SUMATIF_TP (SLM) beserta skor siswa terkait ikut terhapus otomatis.
-- ============================================================================

-- 1. Bersihkan kolom SLM yatim (tp_id NULL) yang sempat tersisa akibat ON DELETE SET NULL
DELETE FROM public.assessments
WHERE category = 'SUMATIF_TP'
  AND tp_id IS NULL;

-- 2. Ganti constraint FK tp_id pada public.assessments menjadi ON DELETE CASCADE
DO $$
DECLARE
    fk_name TEXT;
BEGIN
    SELECT c.conname INTO fk_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(c.conkey)
    WHERE n.nspname = 'public'
      AND t.relname = 'assessments'
      AND c.contype = 'f'
      AND a.attname = 'tp_id'
    LIMIT 1;

    IF fk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.assessments DROP CONSTRAINT %I', fk_name);
    END IF;
END $$;

ALTER TABLE public.assessments
    ADD CONSTRAINT assessments_tp_id_fkey
    FOREIGN KEY (tp_id)
    REFERENCES public.tujuan_pembelajaran(id)
    ON DELETE CASCADE;

-- Segarkan schema cache PostgREST
NOTIFY pgrst, 'reload schema';
