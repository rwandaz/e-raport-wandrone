import { appendActivity, loadConfig } from "./config.mjs";
import { checkOnlineAndManifest, runBackupFlow } from "./supabase-client.mjs";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForConnectivity(maxWaitMs = 25000) {
  const started = Date.now();
  while (Date.now() - started < maxWaitMs) {
    try {
      const check = await checkOnlineAndManifest(4000);
      if (check.online) return "online";
    } catch (err) {
      // Sesi kedaluwarsa bukan masalah internet: hentikan dan beri tahu pengguna.
      if (err?.code === "SESSION_EXPIRED") return "expired";
      // Belum terhubung, tunggu 3 detik lalu coba lagi
    }
    await sleep(3000);
  }
  return "offline";
}

async function main() {
  const arg = process.argv[2] || "--manual";
  const cfg = loadConfig();

  if (arg === "--startup") {
    if (!cfg.auto_startup) {
      console.log("Backup otomatis saat nyala dinonaktifkan.");
      return;
    }
    if (!cfg.refresh_token && !cfg.access_token) {
      console.log("Akun Utama belum dihubungkan; lewati backup startup.");
      return;
    }
    const conn = await waitForConnectivity(25000);
    if (conn === "expired") {
      console.log("Sesi Akun Utama kedaluwarsa; backup startup dilewati. Masuk ulang di Pengaturan.");
      return;
    }
    if (conn !== "online") {
      appendActivity("Laptop Dinyalakan (Offline)", "Tidak ada internet; backup dilewati aman.", "info");
      console.log("Offline saat startup, dilewati.");
      return;
    }
    const res = await runBackupFlow({
      triggerSource: "nyala-laptop",
      skipPinForDaemon: true,
      timeoutMs: 45000,
    });
    console.log("Backup startup selesai:", res.summary.file_name);
    return;
  }

  if (arg === "--shutdown") {
    if (!cfg.auto_shutdown) {
      console.log("Backup otomatis saat mati dinonaktifkan.");
      return;
    }
    if (!cfg.refresh_token && !cfg.access_token) {
      console.log("Akun Utama belum dihubungkan; lewati backup shutdown.");
      return;
    }
    try {
      const res = await runBackupFlow({
        triggerSource: "mati-laptop",
        skipPinForDaemon: true,
        timeoutMs: 18000,
      });
      console.log("Backup shutdown selesai:", res.summary.file_name);
    } catch (err) {
      if (err?.code !== "SESSION_EXPIRED") {
        appendActivity(
          "Laptop Akan Dimatikan (Dilewati)",
          "Internet tidak tersedia atau waktu habis (maks 18 detik), laptop dimatikan tanpa hambatan.",
          "info"
        );
      }
      console.log("Shutdown backup dilewati:", err instanceof Error ? err.message : String(err));
    }
    return;
  }

  if (arg === "--check-update") {
    const check = await checkOnlineAndManifest(8000);
    if (check.changed && cfg.auto_on_app_update) {
      const res = await runBackupFlow({
        triggerSource: "pembaruan-aplikasi",
        skipPinForDaemon: true,
        timeoutMs: 45000,
      });
      console.log("Pembaruan terdeteksi, backup baru dibuat:", res.summary.file_name);
    } else {
      console.log(`Versi v${check.manifest.app_version} sesuai, tidak ada perubahan.`);
    }
    return;
  }

  console.log("Gunakan argumen: --startup | --shutdown | --check-update");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(0); // Jangan pernah gagalkan proses boot/shutdown OS
});
