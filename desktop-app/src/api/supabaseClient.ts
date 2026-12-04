import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" &&
  Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__);

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";

export const hasSupabaseEnv = Boolean(supabaseUrl && supabaseAnonKey);

let cachedClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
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
    });
  }
  return cachedClient;
}
