-- ============================================================================
-- MIGRATION 011: KONTROL RILIS FITUR PER AKUN (FEATURE FLAGS)
-- Default semua fitur uji coba adalah nonaktif/tersembunyi ('{}'::jsonb)
-- untuk semua akun (termasuk Super Admin) hingga diaktifkan lewat Panel Admin.
-- Idempoten & aman dijalankan ulang.
-- ============================================================================

ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS enabled_features JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'users_enabled_features_is_object'
          AND conrelid = 'public.users'::regclass
    ) THEN
        ALTER TABLE public.users
            ADD CONSTRAINT users_enabled_features_is_object
            CHECK (jsonb_typeof(enabled_features) = 'object');
    END IF;
END $$;

-- Perketat trigger anti-privilege-escalation agar klien authenticated/anon
-- tidak dapat memodifikasi enabled_features miliknya sendiri lewat REST API.
-- Perubahan enabled_features hanya boleh melalui Edge Function admin-users (service_role).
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
        NEW.enabled_features := OLD.enabled_features;
    END IF;

    IF NEW.enabled_features IS NULL OR jsonb_typeof(NEW.enabled_features) <> 'object' THEN
        NEW.enabled_features := '{}'::jsonb;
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
