-- ============================================================================
-- MIGRATION 019: MODE PENENTUAN R PADA KONFIGURASI KKTP (grade_weight_configs)
-- Menambah kolom require_min_one_r (default TRUE agar tetap kompatibel dengan
-- template Excel f_nilai E-Raport Dapodik, dan dapat dimatikan jika R boleh kosong).
-- ============================================================================

ALTER TABLE public.grade_weight_configs
    ADD COLUMN IF NOT EXISTS require_min_one_r BOOLEAN NOT NULL DEFAULT TRUE;

NOTIFY pgrst, 'reload schema';
