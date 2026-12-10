import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createOfflineSupabaseClient } from "./offlineSupabaseShim";

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";

export function isOfflineMode(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { __ERAPORT_OFFLINE__?: boolean };
  return Boolean(w.__ERAPORT_OFFLINE__) || window.location.pathname.startsWith("/offline");
}

export const hasSupabaseEnv = isOfflineMode() || Boolean(supabaseUrl && supabaseAnonKey);

let cachedClient: SupabaseClient | null = null;

function getSupabaseAuthStorageKeys(): string[] {
  if (!supabaseUrl) return [];
  try {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
    if (!projectRef) return [];
    return [
      `sb-${projectRef}-auth-token`,
      `sb-${projectRef}-auth-token-user`,
      `sb-${projectRef}-auth-token-code-verifier`,
    ];
  } catch {
    return [];
  }
}

function normalizeSessionExpiresAt(obj: Record<string, unknown>, nowSec: number): boolean {
  if (
    typeof obj.expires_in === "number" &&
    Number.isFinite(obj.expires_in) &&
    obj.expires_in > 0 &&
    typeof obj.expires_at === "number" &&
    Number.isFinite(obj.expires_at)
  ) {
    const localExpiresAt = nowSec + Math.floor(obj.expires_in);
    if (Math.abs(obj.expires_at - localExpiresAt) > 60) {
      obj.expires_at = localExpiresAt;
      return true;
    }
  }
  return false;
}

const clockSkewSafeFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();

  if (
    res.ok &&
    /\/auth\/v1\/(token|signup)(?:\?|$)/.test(url) &&
    contentType.includes("application/json")
  ) {
    try {
      const payload = (await res.clone().json()) as Record<string, unknown> | null;
      if (payload && typeof payload === "object") {
        const nowSec = Math.floor(Date.now() / 1000);
        let changed = normalizeSessionExpiresAt(payload, nowSec);
        if (
          payload.session &&
          typeof payload.session === "object" &&
          !Array.isArray(payload.session)
        ) {
          changed =
            normalizeSessionExpiresAt(
              payload.session as Record<string, unknown>,
              nowSec
            ) || changed;
        }
        if (changed) {
          const headers = new Headers(res.headers);
          headers.delete("content-length");
          headers.delete("content-encoding");
          return new Response(JSON.stringify(payload), {
            status: res.status,
            statusText: res.statusText,
            headers,
          });
        }
      }
    } catch {
      // Fallback ke respons asli jika payload JSON gagal diparsing
    }
  }

  return res;
};

export function getSupabase(): SupabaseClient {
  if (isOfflineMode()) {
    if (!cachedClient) {
      cachedClient = createOfflineSupabaseClient();
    }
    return cachedClient;
  }
  if (!hasSupabaseEnv) {
    throw new Error(
      "Konfigurasi Supabase Web belum disetel (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY)."
    );
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: clockSkewSafeFetch,
      },
    });
  }
  return cachedClient;
}

export async function clearLocalSupabaseSession(): Promise<void> {
  if (hasSupabaseEnv) {
    await getSupabase()
      .auth.signOut({ scope: "local" })
      .catch(() => {});
  }
  if (typeof window !== "undefined") {
    try {
      for (const key of getSupabaseAuthStorageKeys()) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Abaikan kegagalan akses storage browser
    }
  }
}
