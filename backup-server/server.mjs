import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  appendActivity,
  isPathInsideRepo,
  loadConfig,
  loadLocalVersionInfo,
  loadState,
  REPO_ROOT,
  saveConfig,
  saveState,
} from "./config.mjs";
import { inspectSqliteBackupFile } from "./db-engine.mjs";
import {
  getLatestOfflineData,
  getOfflineStatusSummary,
  getOfflineTenantBundle,
  resolveDistAsset,
} from "./offline-handler.mjs";
import { getLatestValidBackup, listBackupFiles } from "./retention.mjs";
import {
  checkOnlineAndManifest,
  checkSessionHealth,
  loginSuperAdmin,
  runBackupFlow,
  runRestoreFlow,
  verifyLocalPin,
} from "./supabase-client.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const DIST_DIR = path.join(REPO_ROOT, "dist");

const consoleState = {
  status: "Menunggu Perintah",
  busy: false,
  progressLabel: "",
  progressPct: 0,
  logs: [
    {
      time: new Date().toTimeString().slice(0, 8),
      text: "E-Raport WanDrone APP Database Backup Server aktif.",
      tone: "info",
    },
  ],
};

function pushLog(text, tone = "info", progressLabel = "", progressPct = null) {
  consoleState.logs.push({
    time: new Date().toTimeString().slice(0, 8),
    text,
    tone,
  });
  if (consoleState.logs.length > 200) {
    consoleState.logs = consoleState.logs.slice(-200);
  }
  if (progressLabel) consoleState.progressLabel = progressLabel;
  if (typeof progressPct === "number") consoleState.progressPct = progressPct;
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Ukuran payload terlalu besar."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Format JSON tidak valid."));
      }
    });
    req.on("error", reject);
  });
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
};

function serveStaticFile(res, filePath, injectOfflineFlag = false) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";
  if (injectOfflineFlag && ext === ".html") {
    let html = fs.readFileSync(filePath, "utf8");
    const script = `<script>window.__ERAPORT_OFFLINE__ = true; window.__ERAPORT_OFFLINE_API__ = "/api/offline";</script>`;
    html = html.replace("</head>", `${script}</head>`);
    res.writeHead(200, { "Content-Type": mime });
    res.end(html);
    return;
  }
  res.writeHead(200, { "Content-Type": mime });
  fs.createReadStream(filePath).pipe(res);
}

async function handleApi(req, res, url) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    });
    res.end();
    return;
  }

  const pathname = url.pathname;

  if (pathname === "/api/server/status" && req.method === "GET") {
    const cfg = loadConfig();
    const st = loadState();
    const verInfo = loadLocalVersionInfo();
    const files = listBackupFiles(cfg.backup_dir);
    const totalSizeBytes = files.reduce((sum, f) => sum + (Number(f.size_bytes) || 0), 0);
    const latest = getLatestValidBackup(cfg.backup_dir);
    sendJson(res, {
      ok: true,
      platform: process.platform,
      connected: Boolean(cfg.refresh_token || cfg.access_token),
      session_expired: Boolean((cfg.refresh_token || cfg.access_token) && st.session_expired),
      session_expired_at: st.session_expired_at || null,
      user_email: cfg.user_email,
      user_name: cfg.user_name,
      has_supabase_env: Boolean(cfg.supabase_url && cfg.supabase_anon_key),
      backup_dir: cfg.backup_dir,
      is_inside_repo: isPathInsideRepo(cfg.backup_dir),
      auto_startup: cfg.auto_startup,
      auto_shutdown: cfg.auto_shutdown,
      auto_on_app_update: cfg.auto_on_app_update,
      app_version: st.last_known_app_version || verInfo.app_version,
      schema_version: st.last_known_schema_version || verInfo.schema_version,
      last_backup_at: st.last_backup_at,
      last_backup_trigger: st.last_backup_trigger,
      latest_backup: latest,
      total_size_bytes: totalSizeBytes,
      backups: files,
      activities: st.activities || [],
      console: consoleState,
    });
    return;
  }

  if (pathname === "/api/server/console/clear" && req.method === "POST") {
    consoleState.logs = [
      {
        time: new Date().toTimeString().slice(0, 8),
        text: "Konsol dibersihkan.",
        tone: "info",
      },
    ];
    if (!consoleState.busy) {
      consoleState.status = "Menunggu Perintah";
      consoleState.progressPct = 0;
      consoleState.progressLabel = "";
    }
    sendJson(res, { ok: true, console: consoleState });
    return;
  }

  if (pathname === "/api/server/login" && req.method === "POST") {
    const body = await readJsonBody(req);
    const result = await loginSuperAdmin(body.identifier, body.password);
    pushLog(`Akun Utama terhubung: ${result.full_name} (v${result.manifest.app_version}).`, "success");
    sendJson(res, { ok: true, ...result });
    return;
  }

  if (pathname === "/api/server/pick-folder" && req.method === "POST") {
    const cfg = loadConfig();
    const startDir = fs.existsSync(cfg.backup_dir) ? cfg.backup_dir : os.homedir();
    const pickWithCmd = (cmd, args) =>
      new Promise((resolve) => {
        execFile(cmd, args, { timeout: 60000 }, (err, stdout) => {
          if (err) {
            if (err.code === 1) resolve({ canceled: true });
            else resolve({ unavailable: true });
            return;
          }
          const selected = String(stdout || "").trim();
          resolve(selected ? { path: selected } : { canceled: true });
        });
      });

    let result;
    if (process.platform === "win32") {
      const ps = `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.SelectedPath = '${startDir.replace(/'/g, "''")}'; if($d.ShowDialog() -eq 'OK'){ Write-Output $d.SelectedPath }`;
      result = await pickWithCmd("powershell.exe", ["-NoProfile", "-Command", ps]);
    } else {
      result = await pickWithCmd("zenity", [
        "--file-selection",
        "--directory",
        "--title=Pilih Folder Penyimpanan Backup E-Raport",
        `--filename=${startDir.endsWith("/") ? startDir : `${startDir}/`}`,
      ]);
      if (result.unavailable) {
        result = await pickWithCmd("kdialog", ["--getexistingdirectory", startDir]);
      }
    }

    sendJson(res, { ok: true, ...result });
    return;
  }

  if (pathname === "/api/server/browse-dirs" && req.method === "GET") {
    const cfg = loadConfig();
    const reqDir = url.searchParams.get("path") || (fs.existsSync(cfg.backup_dir) ? cfg.backup_dir : os.homedir());
    const targetDir = path.resolve(reqDir);
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      sendJson(res, { error: "Folder tidak ditemukan." }, 404);
      return;
    }
    const entries = fs.readdirSync(targetDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => ({ name: e.name, path: path.join(targetDir, e.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const parent = path.dirname(targetDir);
    sendJson(res, {
      ok: true,
      current: targetDir,
      parent: parent !== targetDir ? parent : null,
      is_inside_repo: isPathInsideRepo(targetDir),
      dirs: entries,
    });
    return;
  }

  if (pathname === "/api/server/settings" && req.method === "POST") {
    const body = await readJsonBody(req);
    const oldCfg = loadConfig();
    const oldDir = path.resolve(oldCfg.backup_dir);
    const requestedDir = typeof body.backup_dir === "string" && body.backup_dir.trim()
      ? path.resolve(body.backup_dir.trim())
      : oldDir;

    if (isPathInsideRepo(requestedDir)) {
      sendJson(
        res,
        {
          error:
            "Folder backup tidak boleh di dalam folder proyek GitHub (E-RAPORT). Pilih folder lain di komputer atau partisi data agar tidak pernah ter-upload ke GitHub.",
        },
        400
      );
      return;
    }

    fs.mkdirSync(requestedDir, { recursive: true });

    let movedCount = 0;
    if (body.move_existing_files !== false && oldDir !== requestedDir && fs.existsSync(oldDir)) {
      for (const entry of fs.readdirSync(oldDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(".db")) continue;
        if (!entry.name.startsWith("eraport_") && !entry.name.startsWith("darurat_")) continue;
        const srcPath = path.join(oldDir, entry.name);
        const dstPath = path.join(requestedDir, entry.name);
        if (!fs.existsSync(dstPath)) {
          fs.copyFileSync(srcPath, dstPath);
          fs.unlinkSync(srcPath);
          movedCount += 1;
        }
      }
    }

    const next = saveConfig({
      backup_dir: requestedDir,
      auto_startup: typeof body.auto_startup === "boolean" ? body.auto_startup : undefined,
      auto_shutdown: typeof body.auto_shutdown === "boolean" ? body.auto_shutdown : undefined,
      auto_on_app_update:
        typeof body.auto_on_app_update === "boolean" ? body.auto_on_app_update : undefined,
    });
    pushLog(
      `Pengaturan diperbarui. Folder backup: ${next.backup_dir}${movedCount > 0 ? ` (${movedCount} file dipindahkan)` : ""}`,
      "info"
    );
    sendJson(res, { ok: true, backup_dir: next.backup_dir, moved_count: movedCount });
    return;
  }

  if (pathname === "/api/server/check-update" && req.method === "POST") {
    if (consoleState.busy) {
      sendJson(res, { error: "Masih ada proses yang sedang berjalan." }, 409);
      return;
    }
    consoleState.busy = true;
    consoleState.status = "Sedang Berjalan";
    pushLog("Memeriksa versi dan struktur aplikasi utama di Supabase...", "info", "Memeriksa aplikasi utama...", 35);
    try {
      const check = await checkOnlineAndManifest(10000);
      if (check.changed) {
        pushLog(
          `Aplikasi utama diperbarui ke v${check.manifest.app_version}. Memulai backup penyesuaian otomatis...`,
          "info",
          "Menyesuaikan pembaruan...",
          65
        );
        const resBackup = await runBackupFlow({
          triggerSource: "pembaruan-aplikasi",
          skipPinForDaemon: true,
          onStep: (label, text) => pushLog(text, "info", label, 85),
        });
        consoleState.status = "Selesai";
        consoleState.progressPct = 100;
        pushLog(`Selesai. File baru: ${resBackup.summary.file_name}`, "success", "Selesai", 100);
        sendJson(res, { ok: true, changed: true, ...resBackup });
      } else {
        saveState({
          last_known_app_version: check.manifest.app_version,
          last_known_schema_version: check.manifest.schema_version,
          last_known_schema_hash: check.manifest.schema_hash,
        });
        consoleState.status = "Selesai";
        consoleState.progressPct = 100;
        pushLog(`Struktur database sesuai (v${check.manifest.app_version}).`, "success", "Selesai", 100);
        sendJson(res, { ok: true, changed: false, manifest: check.manifest });
      }
    } finally {
      consoleState.busy = false;
    }
    return;
  }

  if (pathname === "/api/server/backup" && req.method === "POST") {
    if (consoleState.busy) {
      sendJson(res, { error: "Masih ada proses yang sedang berjalan." }, 409);
      return;
    }
    const body = await readJsonBody(req);
    if (!verifyLocalPin(body.pin)) {
      sendJson(res, { error: "PIN keamanan salah." }, 403);
      return;
    }

    consoleState.busy = true;
    consoleState.status = "Sedang Berjalan";
    consoleState.progressPct = 10;
    consoleState.progressLabel = "Memulai backup...";
    let stepIndex = 0;
    try {
      const result = await runBackupFlow({
        triggerSource: "manual",
        pin: body.pin,
        onStep: (label, text) => {
          stepIndex += 1;
          const pct = Math.min(95, stepIndex * 20);
          pushLog(text, "info", label, pct);
        },
      });
      consoleState.status = "Selesai";
      consoleState.progressPct = 100;
      consoleState.progressLabel = "Selesai";
      pushLog(`Backup manual selesai: ${result.summary.file_name}`, "success", "Selesai", 100);
      sendJson(res, { ok: true, ...result });
    } catch (err) {
      consoleState.status = "Gagal";
      pushLog(err instanceof Error ? err.message : String(err), "error", "Gagal", 0);
      throw err;
    } finally {
      consoleState.busy = false;
    }
    return;
  }

  if (pathname === "/api/server/inspect" && req.method === "POST") {
    const body = await readJsonBody(req);
    const cfg = loadConfig();
    const filePath = path.join(cfg.backup_dir, path.basename(String(body.file_name || "")));
    if (!fs.existsSync(filePath)) {
      sendJson(res, { error: "File backup tidak ditemukan." }, 404);
      return;
    }
    const info = inspectSqliteBackupFile(filePath);
    const schools = (info.accounts || []).map((a) => ({
      id: a.school_id,
      name: a.school_name,
      npsn: a.npsn,
      owner_name: a.full_name,
      username: a.username,
      email: a.email,
      role: a.role,
    }));
    sendJson(res, { ok: true, info, schools });
    return;
  }

  if (pathname === "/api/server/restore" && req.method === "POST") {
    if (consoleState.busy) {
      sendJson(res, { error: "Masih ada proses yang sedang berjalan." }, 409);
      return;
    }
    const body = await readJsonBody(req);
    const cfg = loadConfig();
    const filePath = path.join(cfg.backup_dir, path.basename(String(body.file_name || "")));
    if (!fs.existsSync(filePath)) {
      sendJson(res, { error: "File backup tidak ditemukan." }, 404);
      return;
    }

    consoleState.busy = true;
    consoleState.status = "Sedang Berjalan";
    let stepIndex = 0;
    try {
      const result = await runRestoreFlow({
        filePath,
        scope: body.scope === "all" ? "all" : "school",
        schoolId: String(body.school_id || ""),
        pin: body.pin,
        confirmPhrase: body.confirm_phrase,
        createEmergencySnapshot: body.create_emergency_snapshot !== false,
        onStep: (label, text) => {
          stepIndex += 1;
          const pct = Math.min(95, stepIndex * 22);
          pushLog(text, "info", label, pct);
        },
      });
      consoleState.status = "Selesai";
      consoleState.progressPct = 100;
      pushLog(`Restore selesai (${result.restored_rows} baris dipulihkan).`, "success", "Selesai", 100);
      sendJson(res, { ok: true, ...result });
    } catch (err) {
      consoleState.status = "Gagal";
      pushLog(err instanceof Error ? err.message : String(err), "error", "Gagal", 0);
      throw err;
    } finally {
      consoleState.busy = false;
    }
    return;
  }

  if (pathname === "/api/server/download" && req.method === "GET") {
    const cfg = loadConfig();
    const name = path.basename(url.searchParams.get("file") || "");
    const filePath = path.join(cfg.backup_dir, name);
    if (!name || !fs.existsSync(filePath)) {
      sendJson(res, { error: "File database tidak ditemukan." }, 404);
      return;
    }
    const stat = fs.statSync(filePath);
    pushLog(`Download file database: ${name}`, "info");
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Content-Length": stat.size,
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  if (pathname === "/api/server/delete" && req.method === "POST") {
    if (consoleState.busy) {
      sendJson(res, { error: "Masih ada proses yang sedang berjalan." }, 409);
      return;
    }
    const body = await readJsonBody(req);
    if (!verifyLocalPin(body.pin)) {
      sendJson(res, { error: "PIN keamanan salah." }, 403);
      return;
    }
    const cfg = loadConfig();
    const name = path.basename(String(body.file_name || ""));
    const filePath = path.join(cfg.backup_dir, name);
    if (!name || !name.endsWith(".db") || !fs.existsSync(filePath)) {
      sendJson(res, { error: "File backup tidak ditemukan." }, 404);
      return;
    }
    fs.unlinkSync(filePath);
    appendActivity("Hapus Backup", `File ${name} dihapus secara manual.`, "rose");
    pushLog(`File backup dihapus: ${name}`, "info");
    sendJson(res, { ok: true, deleted: name });
    return;
  }

  // API untuk E-Raport Versi Offline
  if (pathname === "/api/offline/status" && req.method === "GET") {
    sendJson(res, getOfflineStatusSummary());
    return;
  }

  if (pathname === "/api/offline/bundle" && req.method === "GET") {
    const schoolId = url.searchParams.get("school_id") || "";
    sendJson(res, getOfflineTenantBundle(schoolId));
    return;
  }

  sendJson(res, { error: "Endpoint tidak ditemukan." }, 404);
}

export function startBackupServer(portOverride) {
  const cfg = loadConfig();
  const port = Number(portOverride || cfg.port || 4820);
  fs.mkdirSync(cfg.backup_dir, { recursive: true });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
      if (url.pathname.startsWith("/api/")) {
        await handleApi(req, res, url);
        return;
      }

      if (url.pathname.startsWith("/offline")) {
        const asset = resolveDistAsset(DIST_DIR, url.pathname);
        if (!asset) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Hasil build web (dist/) belum tersedia. Jalankan npm run build terlebih dahulu.");
          return;
        }
        serveStaticFile(res, asset, path.basename(asset) === "index.html");
        return;
      }

      // Sajikan aset web dari dist/ atau public/ jika meminta /assets/*, /dokumen/*, /favicon*
      if (
        url.pathname.startsWith("/assets/") ||
        url.pathname.startsWith("/dokumen/") ||
        url.pathname === "/favicon.png" ||
        url.pathname === "/favicon.ico" ||
        url.pathname === "/sql-wasm.wasm"
      ) {
        const rel = url.pathname.replace(/^\/+/, "");
        const distAsset = path.join(DIST_DIR, rel);
        const pubAsset = path.join(REPO_ROOT, "public", rel);
        const chosen = fs.existsSync(distAsset) && fs.statSync(distAsset).isFile() ? distAsset : pubAsset;
        if (fs.existsSync(chosen) && fs.statSync(chosen).isFile()) {
          serveStaticFile(res, chosen);
          return;
        }
      }

      // Sajikan UI Desktop Backup Server
      const reqFile = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
      const pubFile = path.join(PUBLIC_DIR, reqFile);
      if (fs.existsSync(pubFile) && fs.statSync(pubFile).isFile()) {
        serveStaticFile(res, pubFile);
        return;
      }

      serveStaticFile(res, path.join(PUBLIC_DIR, "index.html"));
    } catch (err) {
      sendJson(
        res,
        {
          error: err instanceof Error ? err.message : "Terjadi kesalahan server.",
          code: err?.code || undefined,
        },
        err?.code === "SESSION_EXPIRED" ? 401 : err?.code === "NETWORK" ? 503 : 500
      );
    }
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`E-Raport WanDrone APP Database Backup Server berjalan di http://127.0.0.1:${port}`);
  });

  // Pengecekan berkala perubahan aplikasi utama tiap 15 menit
  const interval = setInterval(async () => {
    const current = loadConfig();
    if (!current.auto_on_app_update || (!current.refresh_token && !current.access_token)) return;
    if (consoleState.busy) return;
    try {
      const check = await checkOnlineAndManifest(8000);
      if (check.changed) {
        pushLog(
          `Aplikasi utama berubah ke v${check.manifest.app_version}. Menjalankan backup otomatis...`,
          "info"
        );
        await runBackupFlow({
          triggerSource: "pembaruan-aplikasi",
          skipPinForDaemon: true,
        });
        appendActivity("Sinkron Otomatis", `Menyesuaikan pembaruan v${check.manifest.app_version}.`, "teal");
      }
    } catch {
      // Lewati diam-diam saat sedang offline
    }
  }, 15 * 60 * 1000);
  interval.unref();

  // Pengecekan sesi Akun Utama: saat server nyala lalu tiap 5 menit,
  // supaya peringatan "perlu login ulang" langsung tampil di aplikasi.
  let lastSessionHealth = "";
  const runSessionCheck = async () => {
    if (consoleState.busy) return;
    const health = await checkSessionHealth(8000);
    if (health === "expired" && lastSessionHealth !== "expired") {
      pushLog("Sesi Akun Utama kedaluwarsa. Silakan masuk ulang di menu Pengaturan.", "error");
    }
    lastSessionHealth = health;
  };
  setTimeout(runSessionCheck, 5000).unref();
  setInterval(runSessionCheck, 5 * 60 * 1000).unref();

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startBackupServer();
}
