import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const CONFIG_PATH = path.join(__dirname, "config.json");
export const STATE_PATH = path.join(__dirname, "state.json");
export const VERSION_PATH = path.join(__dirname, "version.json");
export const LEGACY_REPO_BACKUP_DIR = path.join(REPO_ROOT, "backups");
export const DEFAULT_BACKUP_DIR = path.resolve(REPO_ROOT, "..", "ERAPORT-BACKUP-DATA");
export const DEFAULT_PORT = 4820;

export function isPathInsideRepo(targetDir) {
  if (!targetDir) return false;
  const rel = path.relative(path.resolve(REPO_ROOT), path.resolve(targetDir));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  const out = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function loadLocalVersionInfo() {
  try {
    return JSON.parse(fs.readFileSync(VERSION_PATH, "utf8"));
  } catch {
    return { app_version: "0.1.0", schema_version: 22 };
  }
}

export function loadConfig() {
  const envLocal = parseEnvFile(path.join(REPO_ROOT, ".env.local"));
  const envFile = parseEnvFile(path.join(REPO_ROOT, ".env"));
  let saved = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      saved = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    } catch {
      saved = {};
    }
  }

  const rawDir = saved.backup_dir || DEFAULT_BACKUP_DIR;
  const resolvedBackupDir =
    path.resolve(rawDir) === path.resolve(LEGACY_REPO_BACKUP_DIR)
      ? DEFAULT_BACKUP_DIR
      : rawDir;

  return {
    supabase_url: saved.supabase_url || process.env.VITE_SUPABASE_URL || envLocal.VITE_SUPABASE_URL || envFile.VITE_SUPABASE_URL || "",
    supabase_anon_key: saved.supabase_anon_key || process.env.VITE_SUPABASE_ANON_KEY || envLocal.VITE_SUPABASE_ANON_KEY || envFile.VITE_SUPABASE_ANON_KEY || "",
    backup_dir: resolvedBackupDir,
    port: Number(saved.port || DEFAULT_PORT),
    auto_startup: saved.auto_startup !== false,
    auto_shutdown: saved.auto_shutdown !== false,
    auto_on_app_update: saved.auto_on_app_update !== false,
    access_token: saved.access_token || "",
    refresh_token: saved.refresh_token || "",
    user_email: saved.user_email || "",
    user_name: saved.user_name || "",
  };
}

export function saveConfig(partial) {
  const current = loadConfig();
  const next = { ...current, ...partial };
  fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export function loadState() {
  if (!fs.existsSync(STATE_PATH)) {
    return {
      last_known_app_version: "0.1.0",
      last_known_schema_version: 22,
      last_known_schema_hash: "",
      last_backup_at: null,
      last_backup_trigger: null,
      last_backup_status: null,
      activities: [],
    };
  }
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
  } catch {
    return {
      last_known_app_version: "0.1.0",
      last_known_schema_version: 22,
      last_known_schema_hash: "",
      last_backup_at: null,
      last_backup_trigger: null,
      last_backup_status: null,
      activities: [],
    };
  }
}

export function saveState(partial) {
  const current = loadState();
  const next = { ...current, ...partial };
  if (Array.isArray(next.activities) && next.activities.length > 30) {
    next.activities = next.activities.slice(0, 30);
  }
  fs.writeFileSync(STATE_PATH, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export function appendActivity(title, detail, tone = "info") {
  const st = loadState();
  const activities = [
    {
      time: new Date().toISOString(),
      title,
      detail,
      tone,
    },
    ...(Array.isArray(st.activities) ? st.activities : []),
  ];
  return saveState({ activities });
}
