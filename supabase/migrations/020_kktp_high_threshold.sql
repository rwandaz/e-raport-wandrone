-- ============================================================================
-- MIGRATION 020: BATAS ATAS INTERVAL KKTP (kktp_high_threshold)
-- Mendukung slider 1-track dengan 2 bulatan (batas rendah R & batas tinggi T).
-- ============================================================================

ALTER TABLE public.grade_weight_configs
    ADD COLUMN IF NOT EXISTS kktp_high_threshold SMALLINT NOT NULL DEFAULT 85
    CHECK (kktp_high_threshold BETWEEN 0 AND 100);

NOTIFY pgrst, 'reload schema';
