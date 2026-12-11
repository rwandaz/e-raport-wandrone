import crypto from "node:crypto";
import path from "node:path";
import { appendActivity, loadConfig, loadState, saveConfig, saveState } from "./config.mjs";
import { readSqliteBackupFile, writeSqliteBackupFile } from "./db-engine.mjs";
import { applySevenDayRetention } from "./retention.mjs";

const DEFAULT_PIN_SHA256 = "4921598236faea47c3d8491b7fe66cbbcb1341ff029c56e79e2cdb75b05496c5";

export function verifyLocalPin(pin) {
  const hash = crypto.createHash("sha256").update(String(pin ?? "").trim()).digest("hex");
  return hash === DEFAULT_PIN_SHA256;
}

function buildTimestampTag(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

export const SESSION_EXPIRED_MESSAGE =
  "Sesi Akun Utama sudah kedaluwarsa. Silakan masuk ulang di menu Otomatis & Pengaturan → Akun Utama, lalu jalankan backup lagi.";

export class SessionExpiredError extends Error {
  constructor(message = SESSION_EXPIRED_MESSAGE) {
    super(message);
    this.name = "SessionExpiredError";
    this.code = "SESSION_EXPIRED";
  }
}

export class NetworkError extends Error {
  constructor(message) {
    super(message);
    this.name = "NetworkError";
    this.code = "NETWORK";
  }
}

function markSessionExpired(reason) {
  const st = loadState();
  if (st.session_expired) return;
  saveState({
    session_expired: true,
    session_expired_at: new Date().toISOString(),
    session_expired_reason: reason || "",
  });
  appendActivity(
    "Sesi Akun Utama Kedaluwarsa",
    "Backup otomatis & manual berhenti sampai Anda masuk ulang di menu Pengaturan.",
    "warning"
  );
}

function markSessionValid() {
  const st = loadState();
  if (!st.session_expired) return;
  saveState({ session_expired: false, session_expired_at: null, session_expired_reason: null });
}

function decodeJwtExp(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return 0;
    const json = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return Number(json.exp) || 0;
  } catch {
    return 0;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new NetworkError(
        `Server Supabase tidak merespons dalam ${Math.round(timeoutMs / 1000)} detik. Periksa koneksi internet lalu coba lagi.`
      );
    }
    throw new NetworkError("Tidak bisa terhubung ke internet / server Supabase. Periksa koneksi internet lalu coba lagi.");
  } finally {
    clearTimeout(timer);
  }
}

export async function loginSuperAdmin(identifier, password) {
  const cfg = loadConfig();
  if (!cfg.supabase_url || !cfg.supabase_anon_key) {
    throw new Error("URL dan kunci Supabase belum disetel.");
  }

  let email = String(identifier || "").trim().toLowerCase();
  if (!email.includes("@")) {
    // Gunakan RPC resolve_login_email jika user masuk pakai username/HP
    const rpcRes = await fetchWithTimeout(
      `${cfg.supabase_url}/rest/v1/rpc/resolve_login_email`,
      {
        method: "POST",
        headers: {
          apikey: cfg.supabase_anon_key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_identifier: email }),
      },
      10000
    );
    if (!rpcRes.ok) {
      throw new Error("Gagal mencari akun dengan username/No. HP tersebut.");
    }
    const resolved = await rpcRes.json();
    if (!resolved) {
      throw new Error("Akun tidak ditemukan.");
    }
    email = String(resolved);
  }

  const authRes = await fetchWithTimeout(
    `${cfg.supabase_url}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        apikey: cfg.supabase_anon_key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    },
    12000
  );

  const authData = await authRes.json();
  if (!authRes.ok || !authData?.access_token) {
    throw new Error(authData?.error_description || authData?.msg || "Login Akun Utama gagal.");
  }

  // Verifikasi bahwa akun memang super_admin lewat panggilan manifest
  const manifestRes = await fetchWithTimeout(
    `${cfg.supabase_url}/functions/v1/admin-backup`,
    {
      method: "POST",
      headers: {
        apikey: cfg.supabase_anon_key,
        Authorization: `Bearer ${authData.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "manifest" }),
    },
    12000
  );
  const manifestData = await manifestRes.json();
  if (!manifestRes.ok || !manifestData?.ok) {
    throw new Error(manifestData?.error || "Akun ini bukan Super Admin / Akun Utama.");
  }

  const fullName = authData.user?.user_metadata?.full_name || email;
  markSessionValid();
  saveConfig({
    access_token: authData.access_token,
    refresh_token: authData.refresh_token || "",
    user_email: email,
    user_name: fullName,
  });

  saveState({
    last_known_app_version: manifestData.app_version,
    last_known_schema_version: manifestData.schema_version,
    last_known_schema_hash: manifestData.schema_hash,
  });

  appendActivity("Akun Utama Terhubung", `Masuk sebagai ${fullName} (v${manifestData.app_version}).`, "success");
  return { email, full_name: fullName, manifest: manifestData };
}

async function ensureValidAccessToken(timeoutMs = 10000) {
  const cfg = loadConfig();
  if (!cfg.supabase_url || !cfg.supabase_anon_key) {
    throw new Error("Konfigurasi Supabase belum disetel.");
  }
  if (!cfg.refresh_token && !cfg.access_token) {
    throw new Error("Akun Utama belum dihubungkan di Pengaturan.");
  }

  // Pakai access token yang masih berlaku (> 2 menit) agar refresh token tidak sering dirotasi.
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = decodeJwtExp(cfg.access_token);
  if (cfg.access_token && exp - nowSec > 120) {
    return cfg.access_token;
  }

  if (!cfg.refresh_token) {
    markSessionExpired("access_token_expired");
    throw new SessionExpiredError();
  }

  {
    const res = await fetchWithTimeout(
      `${cfg.supabase_url}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          apikey: cfg.supabase_anon_key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh_token: cfg.refresh_token }),
      },
      timeoutMs
    );
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.access_token) {
      saveConfig({
        access_token: data.access_token,
        refresh_token: data.refresh_token || cfg.refresh_token,
      });
      markSessionValid();
      return data.access_token;
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      markSessionExpired(data?.error_code || data?.msg || `HTTP ${res.status}`);
      throw new SessionExpiredError();
    }
    throw new NetworkError(`Server login Supabase sedang bermasalah (HTTP ${res.status}). Coba lagi beberapa saat.`);
  }
}

/**
 * Cek kesehatan sesi tanpa menjalankan backup.
 * @returns {Promise<"ok"|"expired"|"offline"|"no_account">}
 */
export async function checkSessionHealth(timeoutMs = 8000) {
  const cfg = loadConfig();
  if (!cfg.refresh_token && !cfg.access_token) return "no_account";
  try {
    await ensureValidAccessToken(timeoutMs);
    return "ok";
  } catch (err) {
    if (err?.code === "SESSION_EXPIRED") return "expired";
    return "offline";
  }
}

export async function callAdminBackupEdge(payload, timeoutMs = 45000) {
  const cfg = loadConfig();
  const token = await ensureValidAccessToken(Math.min(timeoutMs, 10000));
  const headers = {
    apikey: cfg.supabase_anon_key,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  if (payload?.pin) {
    headers["x-backup-pin"] = String(payload.pin);
  }

  const res = await fetchWithTimeout(
    `${cfg.supabase_url}/functions/v1/admin-backup`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    },
    timeoutMs
  );
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    markSessionExpired(data?.error || "edge_401");
    throw new SessionExpiredError();
  }
  if (!res.ok || data?.error) {
    throw new Error(data?.error || `Permintaan backup gagal (HTTP ${res.status}).`);
  }
  markSessionValid();
  return data;
}

export async function checkOnlineAndManifest(timeoutMs = 8000) {
  const manifest = await callAdminBackupEdge({ action: "manifest" }, timeoutMs);
  const st = loadState();
  const changed =
    Boolean(st.last_known_schema_hash) &&
    (st.last_known_schema_hash !== manifest.schema_hash ||
      st.last_known_app_version !== manifest.app_version);

  return {
    online: true,
    manifest,
    changed,
    previous_version: st.last_known_app_version,
  };
}

export async function runBackupFlow({
  triggerSource = "manual",
  pin = "",
  skipPinForDaemon = false,
  timeoutMs = 60000,
  onStep = () => {},
} = {}) {
  const cfg = loadConfig();
  if (!skipPinForDaemon && !verifyLocalPin(pin)) {
    throw new Error("PIN keamanan salah.");
  }

  onStep("Menghubungkan ke Supabase...", "Memeriksa koneksi dan sesi Akun Utama...");
  const check = await checkOnlineAndManifest(Math.min(timeoutMs, 10000));

  if (check.changed) {
    onStep(
      "Menyesuaikan pembaruan...",
      `Aplikasi utama diperbarui (${check.previous_version} -> v${check.manifest.app_version}). Menyesuaikan struktur database...`
    );
    appendActivity(
      `Pembaruan Aplikasi (${check.manifest.app_version})`,
      "Struktur database disesuaikan otomatis dan langsung mengambil backup baru.",
      "teal"
    );
  } else {
    onStep("Memeriksa versi...", `Versi aplikasi utama v${check.manifest.app_version} sesuai.`);
  }

  onStep("Menyalin data...", "Mengambil seluruh tabel sekolah, guru, siswa, nilai, dan rapor dari Supabase...");
  const exported = await callAdminBackupEdge(
    {
      action: "export",
      pin,
      skip_pin_for_daemon: skipPinForDaemon,
    },
    timeoutMs
  );

  const prefix = triggerSource === "emergency" ? "darurat" : "eraport";
  const tag = buildTimestampTag();
  const fileName = `${prefix}_${tag}_v${exported.app_version}.db`;
  const filePath = path.join(cfg.backup_dir, fileName);

  onStep("Menyimpan file...", `Menulis database lokal ${fileName}...`);
  const summary = writeSqliteBackupFile(filePath, exported, { trigger_source: triggerSource });

  let retention = { deleted: [], kept: 0 };
  if (triggerSource !== "emergency") {
    onStep("Memeriksa ruang 1 minggu...", "Mengecek file lama > 7 hari...");
    retention = applySevenDayRetention(cfg.backup_dir, filePath);
  }

  saveState({
    last_known_app_version: exported.app_version,
    last_known_schema_version: exported.schema_version,
    last_known_schema_hash: exported.schema_hash,
    last_backup_at: summary.exported_at,
    last_backup_trigger: triggerSource,
    last_backup_status: "success",
  });

  if (triggerSource !== "emergency") {
    const retNote =
      retention.deleted.length > 0
        ? ` (${retention.deleted.length} file lama dirapikan otomatis: jatah harian 2 backup otomatis / batas 7 hari)`
        : "";
    appendActivity(
      `Backup ${triggerSource}`,
      `${fileName} tersimpan${retNote}.`,
      "success"
    );
  }

  onStep("Selesai", `Backup selesai: ${fileName}`);
  return { summary, retention, changed: check.changed };
}

export async function runRestoreFlow({
  filePath,
  scope = "school",
  schoolId = "",
  pin = "",
  confirmPhrase = "",
  createEmergencySnapshot = true,
  onStep = () => {},
} = {}) {
  if (!verifyLocalPin(pin)) {
    throw new Error("PIN keamanan salah.");
  }
  if (String(confirmPhrase || "").trim().toUpperCase() !== "PULIHKAN") {
    throw new Error('Ketik kata konfirmasi "PULIHKAN" dengan benar.');
  }

  onStep("Memeriksa file backup...", `Memvalidasi keutuhan file ${path.basename(filePath)}...`);
  const payload = readSqliteBackupFile(filePath);

  let emergencyFile = null;
  if (createEmergencySnapshot) {
    onStep("Membuat cadangan darurat...", "Menyimpan kondisi data hari ini sebelum menimpa...");
    const emRes = await runBackupFlow({
      triggerSource: "emergency",
      pin,
      skipPinForDaemon: false,
      timeoutMs: 60000,
    });
    emergencyFile = emRes.summary.file_name;
  }

  const scopeLabel = scope === "school" ? "1 sekolah terpilih" : "seluruh database";
  onStep("Memulihkan data...", `Menulis ulang data ${scopeLabel} ke Supabase...`);
  const res = await callAdminBackupEdge(
    {
      action: "restore",
      pin,
      confirm_phrase: confirmPhrase,
      scope,
      school_id: schoolId,
      payload,
    },
    120000
  );

  appendActivity(
    `Restore (${scope === "school" ? "1 Sekolah" : "Semua Data"})`,
    `Dipulihkan dari ${path.basename(filePath)}${emergencyFile ? ` · Darurat: ${emergencyFile}` : ""}.`,
    "warning"
  );

  onStep("Selesai", `Pemulihan selesai (${res.restored_rows} baris dipulihkan).`);
  return { ...res, emergency_file: emergencyFile };
}
