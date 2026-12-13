-- ============================================================================
-- MIGRATION 025: STATISTIK PENGUNJUNG & PENGGUNA APLIKASI (KHUSUS ADMIN)
-- Idempoten & aman dijalankan ulang.
-- Menyediakan:
--   1. Tabel public.app_visit_sessions (1 baris per sesi kunjungan browser)
--   2. Tabel public.app_daily_page_views (agregat harian menu/halaman dikunjungi)
--   3. RPC publik aman public.record_app_visit(...) untuk mencatat kunjungan
--      (termasuk halaman login maupun halaman setelah login, tanpa membuka SELECT)
--   4. RPC service_role public.admin_get_visitor_stats(p_days) untuk agregasi cepat
--   5. Pembaruan get_backup_schema_catalog() agar tabel analitik tidak membebani backup
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_visit_sessions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_key      VARCHAR(80) NOT NULL UNIQUE,
    visitor_key      VARCHAR(80) NOT NULL,
    user_id          UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    is_authenticated BOOLEAN NOT NULL DEFAULT FALSE,
    first_page       VARCHAR(64) NOT NULL DEFAULT 'login',
    last_page        VARCHAR(64) NOT NULL DEFAULT 'login',
    page_views       INTEGER NOT NULL DEFAULT 1 CHECK (page_views >= 1),
    device_type      VARCHAR(20) NOT NULL DEFAULT 'desktop' CHECK (device_type IN ('desktop', 'mobile', 'tablet')),
    browser_name     VARCHAR(40) NOT NULL DEFAULT 'Lainnya',
    os_name          VARCHAR(40) NOT NULL DEFAULT 'Lainnya',
    referrer_host    VARCHAR(120),
    visit_date       DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Asia/Jakarta')::date,
    started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_visit_sessions_visit_date
    ON public.app_visit_sessions (visit_date DESC);

CREATE INDEX IF NOT EXISTS idx_app_visit_sessions_visitor_key
    ON public.app_visit_sessions (visitor_key, started_at);

CREATE INDEX IF NOT EXISTS idx_app_visit_sessions_user_id
    ON public.app_visit_sessions (user_id, last_seen_at DESC)
    WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_app_visit_sessions_last_seen
    ON public.app_visit_sessions (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS public.app_daily_page_views (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visit_date      DATE NOT NULL,
    page_id         VARCHAR(64) NOT NULL,
    view_count      INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
    auth_view_count INTEGER NOT NULL DEFAULT 0 CHECK (auth_view_count >= 0),
    anon_view_count INTEGER NOT NULL DEFAULT 0 CHECK (anon_view_count >= 0),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (visit_date, page_id)
);

CREATE INDEX IF NOT EXISTS idx_app_daily_page_views_date
    ON public.app_daily_page_views (visit_date DESC);

-- RLS aktif penuh tanpa policy SELECT/INSERT/UPDATE/DELETE untuk anon/authenticated:
-- hanya RPC SECURITY DEFINER (write) & service_role Edge Function (read) yang bisa mengakses.
ALTER TABLE public.app_visit_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_daily_page_views ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.app_visit_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.app_daily_page_views FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.app_visit_sessions TO service_role;
GRANT ALL ON TABLE public.app_daily_page_views TO service_role;

-- RPC aman untuk mencatat kunjungan/navigasi halaman dari client web
CREATE OR REPLACE FUNCTION public.record_app_visit(
    p_visitor_key    TEXT,
    p_session_key    TEXT,
    p_page_id        TEXT DEFAULT 'login',
    p_device_type    TEXT DEFAULT 'desktop',
    p_browser_name   TEXT DEFAULT 'Lainnya',
    p_os_name        TEXT DEFAULT 'Lainnya',
    p_referrer_host  TEXT DEFAULT NULL,
    p_is_page_change BOOLEAN DEFAULT TRUE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_visitor    TEXT;
    v_session    TEXT;
    v_uid        UUID;
    v_is_auth    BOOLEAN;
    v_page       TEXT;
    v_device     TEXT;
    v_browser    TEXT;
    v_os         TEXT;
    v_referrer   TEXT;
    v_today      DATE;
    v_inc_view   INTEGER;
BEGIN
    v_visitor := left(regexp_replace(trim(COALESCE(p_visitor_key, '')), '[^A-Za-z0-9_-]', '', 'g'), 80);
    v_session := left(regexp_replace(trim(COALESCE(p_session_key, '')), '[^A-Za-z0-9_-]', '', 'g'), 80);
    IF length(v_visitor) < 8 OR length(v_session) < 8 THEN
        RETURN FALSE;
    END IF;

    v_uid := auth.uid();
    v_is_auth := (v_uid IS NOT NULL);
    v_today := (NOW() AT TIME ZONE 'Asia/Jakarta')::date;

    v_page := left(
        COALESCE(NULLIF(regexp_replace(lower(trim(COALESCE(p_page_id, ''))), '[^a-z0-9_-]', '', 'g'), ''), 'login'),
        64
    );
    v_device := CASE lower(trim(COALESCE(p_device_type, '')))
        WHEN 'mobile' THEN 'mobile'
        WHEN 'tablet' THEN 'tablet'
        ELSE 'desktop'
    END;
    v_browser := left(COALESCE(NULLIF(trim(p_browser_name), ''), 'Lainnya'), 40);
    v_os := left(COALESCE(NULLIF(trim(p_os_name), ''), 'Lainnya'), 40);
    v_referrer := NULLIF(left(lower(trim(COALESCE(p_referrer_host, ''))), 120), '');
    v_inc_view := CASE WHEN COALESCE(p_is_page_change, TRUE) THEN 1 ELSE 0 END;

    INSERT INTO public.app_visit_sessions (
        session_key,
        visitor_key,
        user_id,
        is_authenticated,
        first_page,
        last_page,
        page_views,
        device_type,
        browser_name,
        os_name,
        referrer_host,
        visit_date,
        started_at,
        last_seen_at
    )
    VALUES (
        v_session,
        v_visitor,
        v_uid,
        v_is_auth,
        v_page,
        v_page,
        1,
        v_device,
        v_browser,
        v_os,
        v_referrer,
        v_today,
        NOW(),
        NOW()
    )
    ON CONFLICT (session_key) DO UPDATE SET
        user_id = COALESCE(public.app_visit_sessions.user_id, EXCLUDED.user_id),
        is_authenticated = public.app_visit_sessions.is_authenticated OR EXCLUDED.is_authenticated,
        last_page = EXCLUDED.last_page,
        page_views = LEAST(public.app_visit_sessions.page_views + v_inc_view, 100000),
        device_type = COALESCE(NULLIF(EXCLUDED.device_type, ''), public.app_visit_sessions.device_type),
        browser_name = COALESCE(NULLIF(EXCLUDED.browser_name, ''), public.app_visit_sessions.browser_name),
        os_name = COALESCE(NULLIF(EXCLUDED.os_name, ''), public.app_visit_sessions.os_name),
        referrer_host = COALESCE(public.app_visit_sessions.referrer_host, EXCLUDED.referrer_host),
        last_seen_at = NOW();

    IF v_inc_view > 0 THEN
        INSERT INTO public.app_daily_page_views (
            visit_date,
            page_id,
            view_count,
            auth_view_count,
            anon_view_count,
            updated_at
        )
        VALUES (
            v_today,
            v_page,
            1,
            CASE WHEN v_is_auth THEN 1 ELSE 0 END,
            CASE WHEN v_is_auth THEN 0 ELSE 1 END,
            NOW()
        )
        ON CONFLICT (visit_date, page_id) DO UPDATE SET
            view_count = public.app_daily_page_views.view_count + 1,
            auth_view_count = public.app_daily_page_views.auth_view_count + (CASE WHEN v_is_auth THEN 1 ELSE 0 END),
            anon_view_count = public.app_daily_page_views.anon_view_count + (CASE WHEN v_is_auth THEN 0 ELSE 1 END),
            updated_at = NOW();
    END IF;

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.record_app_visit(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_app_visit(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

-- RPC agregasi khusus service_role (dipanggil oleh Edge Function admin-users)
CREATE OR REPLACE FUNCTION public.admin_get_visitor_stats(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_days       INTEGER := GREATEST(1, LEAST(COALESCE(p_days, 30), 365));
    v_today      DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::date;
    v_start_date DATE := ((NOW() AT TIME ZONE 'Asia/Jakarta')::date - (GREATEST(1, LEAST(COALESCE(p_days, 30), 365)) - 1));
    v_res        JSONB;
BEGIN
    WITH first_seen AS (
        SELECT visitor_key, MIN(visit_date) AS first_date
        FROM public.app_visit_sessions
        GROUP BY visitor_key
    ),
    period_sessions AS (
        SELECT s.*
        FROM public.app_visit_sessions s
        WHERE s.visit_date >= v_start_date
          AND s.visit_date <= v_today
    ),
    daily_series AS (
        SELECT gs::date AS d
        FROM generate_series(v_start_date, v_today, INTERVAL '1 day') AS gs
    ),
    daily_agg AS (
        SELECT
            ds.d AS visit_date,
            COUNT(ps.id)::INTEGER AS visits,
            COUNT(DISTINCT ps.visitor_key)::INTEGER AS unique_visitors,
            COALESCE(SUM(ps.page_views), 0)::INTEGER AS page_views,
            COUNT(DISTINCT ps.user_id) FILTER (WHERE ps.user_id IS NOT NULL)::INTEGER AS active_users,
            COUNT(ps.id) FILTER (WHERE ps.is_authenticated)::INTEGER AS auth_visits,
            COUNT(ps.id) FILTER (WHERE NOT ps.is_authenticated)::INTEGER AS guest_visits
        FROM daily_series ds
        LEFT JOIN period_sessions ps ON ps.visit_date = ds.d
        GROUP BY ds.d
        ORDER BY ds.d ASC
    ),
    device_agg AS (
        SELECT
            CASE device_type
                WHEN 'mobile' THEN 'Mobile'
                WHEN 'tablet' THEN 'Tablet'
                ELSE 'Desktop'
            END AS label,
            COUNT(*)::INTEGER AS count
        FROM period_sessions
        GROUP BY 1
        ORDER BY count DESC
    ),
    browser_agg AS (
        SELECT browser_name AS label, COUNT(*)::INTEGER AS count
        FROM period_sessions
        GROUP BY browser_name
        ORDER BY count DESC
        LIMIT 6
    ),
    os_agg AS (
        SELECT os_name AS label, COUNT(*)::INTEGER AS count
        FROM period_sessions
        GROUP BY os_name
        ORDER BY count DESC
        LIMIT 6
    ),
    referrer_agg AS (
        SELECT COALESCE(NULLIF(referrer_host, ''), 'Langsung / Direct') AS label, COUNT(*)::INTEGER AS count
        FROM period_sessions
        GROUP BY 1
        ORDER BY count DESC
        LIMIT 6
    ),
    page_agg AS (
        SELECT
            p.page_id,
            SUM(p.view_count)::INTEGER AS views,
            SUM(p.auth_view_count)::INTEGER AS auth_views,
            SUM(p.anon_view_count)::INTEGER AS anon_views
        FROM public.app_daily_page_views p
        WHERE p.visit_date >= v_start_date
          AND p.visit_date <= v_today
        GROUP BY p.page_id
        ORDER BY views DESC
        LIMIT 12
    ),
    user_period_visits AS (
        SELECT
            user_id,
            COUNT(*)::INTEGER AS visit_count,
            COALESCE(SUM(page_views), 0)::INTEGER AS page_views,
            MAX(last_seen_at) AS last_seen_at
        FROM period_sessions
        WHERE user_id IS NOT NULL
        GROUP BY user_id
        ORDER BY last_seen_at DESC
        LIMIT 100
    )
    SELECT jsonb_build_object(
        'today_date', v_today::text,
        'start_date', v_start_date::text,
        'period_days', v_days,
        'online_visitors_15m', (
            SELECT COUNT(DISTINCT visitor_key)::INTEGER
            FROM public.app_visit_sessions
            WHERE last_seen_at >= NOW() - INTERVAL '15 minutes'
        ),
        'online_users_15m', (
            SELECT COUNT(DISTINCT user_id)::INTEGER
            FROM public.app_visit_sessions
            WHERE user_id IS NOT NULL
              AND last_seen_at >= NOW() - INTERVAL '15 minutes'
        ),
        'today_visits', (
            SELECT COUNT(*)::INTEGER FROM period_sessions WHERE visit_date = v_today
        ),
        'today_unique_visitors', (
            SELECT COUNT(DISTINCT visitor_key)::INTEGER FROM period_sessions WHERE visit_date = v_today
        ),
        'today_page_views', (
            SELECT COALESCE(SUM(page_views), 0)::INTEGER FROM period_sessions WHERE visit_date = v_today
        ),
        'period_visits', (
            SELECT COUNT(*)::INTEGER FROM period_sessions
        ),
        'period_unique_visitors', (
            SELECT COUNT(DISTINCT visitor_key)::INTEGER FROM period_sessions
        ),
        'period_new_visitors', (
            SELECT COUNT(DISTINCT ps.visitor_key)::INTEGER
            FROM period_sessions ps
            JOIN first_seen fs ON fs.visitor_key = ps.visitor_key
            WHERE fs.first_date >= v_start_date
        ),
        'period_page_views', (
            SELECT COALESCE(SUM(page_views), 0)::INTEGER FROM period_sessions
        ),
        'period_auth_sessions', (
            SELECT COUNT(*)::INTEGER FROM period_sessions WHERE is_authenticated
        ),
        'period_guest_sessions', (
            SELECT COUNT(*)::INTEGER FROM period_sessions WHERE NOT is_authenticated
        ),
        'total_visits_all_time', (
            SELECT COUNT(*)::INTEGER FROM public.app_visit_sessions
        ),
        'total_unique_visitors_all_time', (
            SELECT COUNT(DISTINCT visitor_key)::INTEGER FROM public.app_visit_sessions
        ),
        'total_page_views_all_time', (
            SELECT COALESCE(SUM(page_views), 0)::INTEGER FROM public.app_visit_sessions
        ),
        'daily_traffic', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'date', to_char(visit_date, 'YYYY-MM-DD'),
                    'visits', visits,
                    'unique_visitors', unique_visitors,
                    'page_views', page_views,
                    'active_users', active_users,
                    'auth_visits', auth_visits,
                    'guest_visits', guest_visits
                )
                ORDER BY visit_date ASC
            )
            FROM daily_agg
        ), '[]'::jsonb),
        'device_breakdown', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM device_agg
        ), '[]'::jsonb),
        'browser_breakdown', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM browser_agg
        ), '[]'::jsonb),
        'os_breakdown', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM os_agg
        ), '[]'::jsonb),
        'referrer_breakdown', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('label', label, 'count', count)) FROM referrer_agg
        ), '[]'::jsonb),
        'top_pages', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'page_id', page_id,
                    'views', views,
                    'auth_views', auth_views,
                    'anon_views', anon_views
                )
            )
            FROM page_agg
        ), '[]'::jsonb),
        'user_period_visits', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'user_id', user_id,
                    'visit_count', visit_count,
                    'page_views', page_views,
                    'last_seen_at', last_seen_at
                )
            )
            FROM user_period_visits
        ), '[]'::jsonb)
    ) INTO v_res;

    RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_visitor_stats(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_visitor_stats(INTEGER) TO service_role;

-- Kecualikan tabel analitik kunjungan dari katalog backup agar file .db tetap ringkas & kompatibel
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
          AND c.table_name NOT IN (
              'app_backup_manifest',
              'app_visit_sessions',
              'app_daily_page_views'
          )
        GROUP BY c.table_name
        ORDER BY c.table_name
    ) t;
$$;

REVOKE ALL ON FUNCTION public.get_backup_schema_catalog() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_backup_schema_catalog() TO service_role;
