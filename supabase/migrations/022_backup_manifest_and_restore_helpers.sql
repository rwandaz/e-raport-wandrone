-- ============================================================================
-- MIGRATION 022: BACKUP MANIFEST, DYNAMIC SCHEMA CATALOG & RESTORE HELPERS
-- Idempoten & aman dijalankan ulang.
-- Menyediakan katalog tabel & kolom dinamis agar Backup Server selalu cocok
-- setiap kali aplikasi utama mengalami pembaruan struktur database.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_backup_manifest (
    id             TEXT PRIMARY KEY,
    app_version    VARCHAR(30) NOT NULL DEFAULT '0.1.0',
    schema_version INTEGER NOT NULL DEFAULT 22,
    schema_hash    TEXT NOT NULL DEFAULT '',
    tables_catalog JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_backup_manifest ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_backup_manifest_read_authenticated" ON public.app_backup_manifest;
CREATE POLICY "app_backup_manifest_read_authenticated"
    ON public.app_backup_manifest
    FOR SELECT
    TO authenticated
    USING (TRUE);

-- Fungsi dinamis membaca seluruh tabel & kolom di schema public (urutan stabil)
CREATE OR REPLACE FUNCTION public.get_backup_schema_catalog()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, information_schema
AS $$
    SELECT COALESCE(
        jsonb_object_agg(t.table_name, t.columns),
        '{}'::jsonb
    )
    FROM (
        SELECT
            c.table_name,
            jsonb_agg(
                jsonb_build_object(
                    'name', c.column_name,
                    'data_type', c.data_type,
                    'udt_name', c.udt_name,
                    'is_nullable', (c.is_nullable = 'YES'),
                    'column_default', c.column_default
                )
                ORDER BY c.ordinal_position
            ) AS columns
        FROM information_schema.columns c
        JOIN information_schema.tables tbl
          ON tbl.table_schema = c.table_schema
         AND tbl.table_name = c.table_name
        WHERE c.table_schema = 'public'
          AND tbl.table_type = 'BASE TABLE'
          AND c.table_name NOT IN ('app_backup_manifest')
        GROUP BY c.table_name
        ORDER BY c.table_name
    ) t;
$$;

REVOKE ALL ON FUNCTION public.get_backup_schema_catalog() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_backup_schema_catalog() TO service_role;

-- Fungsi sinkronisasi manifest versi aplikasi & hash skema terbaru
CREATE OR REPLACE FUNCTION public.sync_backup_manifest(
    p_app_version TEXT DEFAULT NULL,
    p_schema_version INTEGER DEFAULT NULL
)
RETURNS public.app_backup_manifest
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_catalog JSONB;
    v_hash TEXT;
    v_row public.app_backup_manifest;
BEGIN
    v_catalog := public.get_backup_schema_catalog();
    v_hash := encode(extensions.digest(v_catalog::text, 'sha256'), 'hex');

    INSERT INTO public.app_backup_manifest (
        id,
        app_version,
        schema_version,
        schema_hash,
        tables_catalog,
        updated_at
    )
    VALUES (
        'primary',
        COALESCE(NULLIF(TRIM(p_app_version), ''), '0.1.0'),
        COALESCE(p_schema_version, 22),
        v_hash,
        v_catalog,
        NOW()
    )
    ON CONFLICT (id) DO UPDATE
    SET app_version = COALESCE(NULLIF(TRIM(p_app_version), ''), public.app_backup_manifest.app_version),
        schema_version = COALESCE(p_schema_version, public.app_backup_manifest.schema_version),
        schema_hash = v_hash,
        tables_catalog = v_catalog,
        updated_at = NOW()
    RETURNING * INTO v_row;

    RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_backup_manifest(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_backup_manifest(TEXT, INTEGER) TO service_role;

-- Inisialisasi manifest awal pada versi 0.1.0 (skema 22)
SELECT public.sync_backup_manifest('0.1.0', 22);
