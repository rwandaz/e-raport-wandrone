import fs from "node:fs";
import path from "node:path";
import { inspectSqliteBackupFile } from "./db-engine.mjs";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/** Pemicu yang dikecualikan dari jatah harian (tidak pernah dihapus oleh aturan harian). */
const DAILY_QUOTA_EXEMPT_TRIGGERS = new Set(["manual"]);

function localDayKey(isoString) {
  const d = new Date(isoString);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Jatah Harian Backup Otomatis:
 * - Setiap hari hanya boleh ada 2 file backup OTOMATIS (nyala/mati laptop, pembaruan aplikasi).
 * - Yang disimpan: backup TERLAMA dan TERBARU pada hari itu; sisanya di tengah dihapus.
 * - Backup MANUAL dikecualikan: tidak dihitung dan tidak pernah dihapus oleh aturan ini.
 * - File cadangan darurat (darurat_*) tidak disentuh.
 * - File yang baru dibuat (protectedFilePath) tidak pernah dihapus.
 */
export function applyDailyQuota(backupDir, protectedFilePath = "", { dryRun = false } = {}) {
  const protectedResolved = protectedFilePath ? path.resolve(protectedFilePath) : "";
  const autoBackups = listBackupFiles(backupDir).filter(
    (item) => !item.is_emergency && !DAILY_QUOTA_EXEMPT_TRIGGERS.has(String(item.trigger_source || "manual"))
  );

  const byDay = new Map();
  for (const item of autoBackups) {
    const key = localDayKey(item.exported_at);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(item);
  }

  const deleted = [];
  for (const items of byDay.values()) {
    if (items.length <= 2) continue;
    items.sort((a, b) => new Date(a.exported_at).getTime() - new Date(b.exported_at).getTime());
    // Simpan index 0 (terlama) dan index terakhir (terbaru); hapus yang di tengah.
    for (const item of items.slice(1, -1)) {
      if (protectedResolved && path.resolve(item.file_path) === protectedResolved) continue;
      if (!dryRun) fs.unlinkSync(item.file_path);
      deleted.push(item.file_name);
    }
  }
  return { deleted };
}

export function listBackupFiles(backupDir) {
  if (!fs.existsSync(backupDir)) return [];
  const entries = fs.readdirSync(backupDir, { withFileTypes: true });
  const results = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith(".db")) continue;
    if (!entry.name.startsWith("eraport_") && !entry.name.startsWith("darurat_")) continue;

    const fullPath = path.join(backupDir, entry.name);
    try {
      const info = inspectSqliteBackupFile(fullPath);
      results.push({
        ...info,
        is_emergency: entry.name.startsWith("darurat_"),
      });
    } catch {
      // Abaikan file rusak/tidak valid agar tidak dipakai untuk restore maupun offline
    }
  }

  results.sort((a, b) => new Date(b.exported_at).getTime() - new Date(a.exported_at).getTime());
  return results;
}

export function getLatestValidBackup(backupDir) {
  const list = listBackupFiles(backupDir).filter((item) => !item.is_emergency);
  if (list.length > 0) return list[0];
  const anyList = listBackupFiles(backupDir);
  return anyList[0] ?? null;
}

/**
 * Aturan Penyimpanan 1 Minggu:
 * - Hanya dijalankan SETELAH file backup baru dipastikan berhasil dan valid.
 * - Jika ada file reguler berusia > 7 hari, file terlama dihapus otomatis.
 * - Selalu sisakan minimal 1 file reguler terbaru agar tidak pernah kosong.
 * - Jika tidak ada data backup baru (misal saat offline), fungsi ini tidak dipanggil sehingga data lama tetap utuh.
 */
export function applySevenDayRetention(backupDir, newlyCreatedFilePath, nowMs = Date.now()) {
  if (!newlyCreatedFilePath || !fs.existsSync(newlyCreatedFilePath)) {
    return { deleted: [], kept: listBackupFiles(backupDir).length };
  }

  // Pastikan file baru benar-benar valid sebelum menyentuh file lama
  inspectSqliteBackupFile(newlyCreatedFilePath);

  // Jatah harian: maks 2 backup otomatis per hari (terlama & terbaru), backup manual dikecualikan
  const daily = applyDailyQuota(backupDir, newlyCreatedFilePath);

  const regularBackups = listBackupFiles(backupDir).filter((item) => !item.is_emergency);
  const emergencyBackups = listBackupFiles(backupDir).filter((item) => item.is_emergency);
  const deleted = [...daily.deleted];

  // Jaga minimal 1 file terbaru; hapus yang > 7 hari dari urutan lama
  for (let i = 1; i < regularBackups.length; i++) {
    const item = regularBackups[i];
    if (path.resolve(item.file_path) === path.resolve(newlyCreatedFilePath)) continue;
    const itemAgeMs = nowMs - new Date(item.exported_at).getTime();
    if (itemAgeMs > SEVEN_DAYS_MS) {
      fs.unlinkSync(item.file_path);
      deleted.push(item.file_name);
    }
  }

  // Batasi cadangan darurat maksimal 5 file terakhir atau <= 7 hari (sisakan min 1)
  for (let i = 1; i < emergencyBackups.length; i++) {
    const item = emergencyBackups[i];
    const itemAgeMs = nowMs - new Date(item.exported_at).getTime();
    if (itemAgeMs > SEVEN_DAYS_MS || i >= 5) {
      fs.unlinkSync(item.file_path);
      deleted.push(item.file_name);
    }
  }

  return {
    deleted,
    kept: listBackupFiles(backupDir).length,
  };
}
