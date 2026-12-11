-- Tambah pilihan sumber nama tempat penanggalan pada seluruh dokumen sekolah
-- Pilihan: 'village' (Desa/Kelurahan), 'district' (Kecamatan), 'city' (Kabupaten/Kota)

ALTER TABLE public.schools
ADD COLUMN IF NOT EXISTS report_place_mode VARCHAR(20) NOT NULL DEFAULT 'city';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'schools_report_place_mode_check'
      AND conrelid = 'public.schools'::regclass
  ) THEN
    ALTER TABLE public.schools
      ADD CONSTRAINT schools_report_place_mode_check
      CHECK (report_place_mode IN ('village', 'district', 'city'));
  END IF;
END $$;
