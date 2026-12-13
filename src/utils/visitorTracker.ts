import { getSupabase, hasSupabaseEnv, isOfflineMode } from "../api/supabaseClient";

const VISITOR_KEY_STORAGE = "wandrone_visitor_key";
const SESSION_KEY_STORAGE = "wandrone_visit_session_key";

let memoryVisitorKey: string | null = null;
let memorySessionKey: string | null = null;
let lastTrackedSignature = "";
let lastTrackedAtMs = 0;

function generateRandomId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  const rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${rand}`;
}

function getOrCreateVisitorKey(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_KEY_STORAGE);
    if (existing && existing.length >= 8) return existing;
    const created = generateRandomId("v");
    window.localStorage.setItem(VISITOR_KEY_STORAGE, created);
    return created;
  } catch {
    if (!memoryVisitorKey) memoryVisitorKey = generateRandomId("v");
    return memoryVisitorKey;
  }
}

function getOrCreateSessionKey(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY_STORAGE);
    if (existing && existing.length >= 8) return existing;
    const created = generateRandomId("s");
    window.sessionStorage.setItem(SESSION_KEY_STORAGE, created);
    return created;
  } catch {
    if (!memorySessionKey) memorySessionKey = generateRandomId("s");
    return memorySessionKey;
  }
}

function detectDeviceType(): "desktop" | "mobile" | "tablet" {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    return "tablet";
  }
  if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) {
    return "mobile";
  }
  if (typeof window !== "undefined" && window.innerWidth > 0 && window.innerWidth < 768) {
    return "mobile";
  }
  return "desktop";
}

function detectBrowserName(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Edg\//i.test(ua)) return "Edge";
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return "Opera";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Internet";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Chrome\//i.test(ua) || /CriOS/i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua)) return "Safari";
  return "Lainnya";
}

function detectOsName(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Windows NT/i.test(ua)) return "Windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "Lainnya";
}

function detectReferrerHost(): string | null {
  try {
    if (typeof document === "undefined" || !document.referrer) return null;
    const refUrl = new URL(document.referrer);
    if (typeof window !== "undefined" && refUrl.hostname === window.location.hostname) {
      return null;
    }
    return refUrl.hostname || null;
  } catch {
    return null;
  }
}

/**
 * Mencatat kunjungan / navigasi halaman ke RPC `record_app_visit`.
 * Selalu fail-safe (fire-and-forget) agar tidak pernah mengganggu UX pengguna.
 */
export async function trackAppVisit(options: {
  pageId: string;
  userId?: string | null;
  isPageChange?: boolean;
  force?: boolean;
}): Promise<void> {
  if (typeof window === "undefined" || isOfflineMode() || !hasSupabaseEnv) {
    return;
  }

  const pageId = (options.pageId || "login").trim().toLowerCase();
  const isPageChange = options.isPageChange !== false;
  const sig = `${options.userId ?? "anon"}:${pageId}:${isPageChange ? "nav" : "hb"}`;
  const now = Date.now();

  if (!options.force && sig === lastTrackedSignature && now - lastTrackedAtMs < 30_000) {
    return;
  }
  lastTrackedSignature = sig;
  lastTrackedAtMs = now;

  try {
    const sb = getSupabase();
    await sb.rpc("record_app_visit", {
      p_visitor_key: getOrCreateVisitorKey(),
      p_session_key: getOrCreateSessionKey(),
      p_page_id: pageId,
      p_device_type: detectDeviceType(),
      p_browser_name: detectBrowserName(),
      p_os_name: detectOsName(),
      p_referrer_host: detectReferrerHost(),
      p_is_page_change: isPageChange,
    });
  } catch {
    // Abaikan kesalahan pelacakan (misal offline sementara atau migrasi belum diterapkan)
  }
}
