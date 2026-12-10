import { useRef, useState } from "react";
import {
  AlertTriangle,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileUp,
  RotateCcw,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ActionButton } from "../components/LoadingButton";
import { ModalDialog } from "../components/ModalDialog";
import { PageHeaderCard } from "../components/PageHeaderCard";
import { APP_VERSION } from "../version";
import {
  buildSqliteBytesFromBackupPayload,
  parseSqliteBackupBytes,
  type BackupPayload,
} from "../utils/sqliteBrowser";

interface ProcessLogItem {
  time: string;
  text: string;
  tone: "info" | "success" | "error";
}

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

function buildFileTag(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

export function AdminBackupPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);

  // Konsol Proses
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleState, setConsoleState] = useState<"Menunggu Perintah" | "Sedang Berjalan" | "Selesai" | "Gagal">("Menunggu Perintah");
  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [logs, setLogs] = useState<ProcessLogItem[]>([
    {
      time: nowStamp(),
      text: `Konsol Backup & Restore (v${APP_VERSION}).`,
      tone: "info",
    },
  ]);

  // Modal Backup Manual
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupAgree, setBackupAgree] = useState(false);
  const [backupPin, setBackupPin] = useState("");
  const [backupPinVisible, setBackupPinVisible] = useState(false);
  const [backupErr, setBackupErr] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  // Modal Restore Manual (3 Langkah)
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoreStep, setRestoreStep] = useState<1 | 2 | 3>(1);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreErr, setRestoreErr] = useState<string | null>(null);
  const [restoreFileName, setRestoreFileName] = useState("");
  const [restorePayload, setRestorePayload] = useState<BackupPayload | null>(null);
  const [restorePreview, setRestorePreview] = useState<{
    backup_app_version: string;
    live_app_version: string;
    schema_match: boolean;
    exported_at: string | null;
    counts: { schools: number; users: number; students: number; summaries: number };
    schools: {
      id: string;
      name: string;
      npsn: string | null;
      owner_name?: string | null;
      username?: string | null;
      email?: string | null;
      role?: string | null;
    }[];
  } | null>(null);
  const [restoreScope, setRestoreScope] = useState<"school" | "all">("school");
  const [restoreSchoolId, setRestoreSchoolId] = useState("");
  const [restoreSchoolFilter, setRestoreSchoolFilter] = useState("");
  const [restoreCreateEmergency, setRestoreCreateEmergency] = useState(true);
  const [restoreAgree, setRestoreAgree] = useState(false);
  const [restorePin, setRestorePin] = useState("");
  const [restorePinVisible, setRestorePinVisible] = useState(false);
  const [restorePhrase, setRestorePhrase] = useState("");

  function appendLog(text: string, tone: ProcessLogItem["tone"] = "info", label?: string, pct?: number) {
    setConsoleOpen(true);
    setLogs((prev) => [...prev.slice(-150), { time: nowStamp(), text, tone }]);
    if (label !== undefined) setProgressLabel(label);
    if (pct !== undefined) setProgressPct(pct);
  }

  function clearLogs() {
    setLogs([{ time: nowStamp(), text: "Konsol dibersihkan.", tone: "info" }]);
    if (consoleState !== "Sedang Berjalan") {
      setConsoleState("Menunggu Perintah");
      setProgressPct(0);
      setProgressLabel("");
    }
  }

  function openBackupDialog() {
    setBackupAgree(false);
    setBackupPin("");
    setBackupPinVisible(false);
    setBackupErr(null);
    setBackupModalOpen(true);
  }

  async function handleRunBackup() {
    if (!backupAgree) {
      setBackupErr("Centang persetujuan Lapis 1 terlebih dahulu.");
      return;
    }
    if (!backupPin.trim()) {
      setBackupErr("PIN keamanan wajib diisi.");
      return;
    }

    setBackupErr(null);
    setBackupBusy(true);
    setBackupModalOpen(false);
    setBannerErr(null);
    setBannerMsg(null);
    setConsoleState("Sedang Berjalan");

    try {
      appendLog("Menghubungkan ke Supabase dan memverifikasi PIN...", "info", "Memeriksa akses...", 20);
      const exported = await api.adminBackupExportPayload(backupPin.trim());
      appendLog(
        `Menyalin seluruh tabel (Versi v${exported.app_version}, ${exported.tables.schools?.length ?? 0} sekolah, ${exported.tables.students?.length ?? 0} siswa)...`,
        "info",
        "Menyusun database .db...",
        60
      );

      const bytes = await buildSqliteBytesFromBackupPayload(exported, "web-manual");
      const fileName = `eraport_${buildFileTag()}_v${exported.app_version}.db`;
      appendLog(`Memulai download file ${fileName}...`, "info", "Mengunduh file...", 90);
      api.downloadUint8File(bytes, fileName);

      setConsoleState("Selesai");
      setProgressPct(100);
      setProgressLabel("Selesai");
      appendLog(`Backup & download selesai: ${fileName}`, "success");
      setBannerMsg(`Backup lengkap berhasil dibuat dan di-download: ${fileName}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setConsoleState("Gagal");
      setProgressPct(0);
      appendLog(msg, "error");
      setBannerErr(msg);
    } finally {
      setBackupBusy(false);
    }
  }

  async function handlePickRestoreFile(file: File | undefined) {
    if (!file) return;
    setBannerErr(null);
    setBannerMsg(null);
    setRestoreErr(null);
    setConsoleState("Sedang Berjalan");
    appendLog(`Membaca file backup: ${file.name}...`, "info", "Memeriksa file .db...", 30);

    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const parsed = await parseSqliteBackupBytes(buf);
      appendLog("Memeriksa kecocokan struktur dan isi data di Supabase...", "info", "Memeriksa isi data...", 70);
      const preview = await api.adminBackupPreviewPayload(parsed);

      setRestoreFileName(file.name);
      setRestorePayload(parsed);
      setRestorePreview(preview);
      setRestoreScope("school");
      setRestoreSchoolId(preview.schools[0]?.id ?? "");
      setRestoreSchoolFilter("");
      setRestoreCreateEmergency(true);
      setRestoreAgree(false);
      setRestorePin("");
      setRestorePinVisible(false);
      setRestorePhrase("");
      setRestoreStep(1);

      setConsoleState("Menunggu Perintah");
      setProgressPct(0);
      appendLog(
        `File valid (${preview.counts.schools} sekolah, ${preview.counts.students} siswa, v${preview.backup_app_version}).`,
        "success"
      );
      setRestoreModalOpen(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setConsoleState("Gagal");
      setProgressPct(0);
      appendLog(msg, "error");
      setBannerErr(msg);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleExecuteRestore() {
    if (!restorePayload) return;
    if (!restorePin.trim()) {
      setRestoreErr("PIN keamanan wajib diisi.");
      return;
    }
    if (restorePhrase.trim().toUpperCase() !== "PULIHKAN") {
      setRestoreErr('Ketik kata "PULIHKAN" dengan benar.');
      return;
    }

    setRestoreErr(null);
    setRestoreBusy(true);
    setRestoreModalOpen(false);
    setBannerErr(null);
    setBannerMsg(null);
    setConsoleState("Sedang Berjalan");

    try {
      let emergencyName: string | null = null;
      if (restoreCreateEmergency) {
        appendLog(
          "Membuat dan men-download cadangan darurat kondisi saat ini sebelum menimpa...",
          "info",
          "Membuat cadangan darurat...",
          25
        );
        const emExport = await api.adminBackupExportPayload(restorePin.trim());
        const emBytes = await buildSqliteBytesFromBackupPayload(emExport, "darurat-sebelum-restore");
        emergencyName = `darurat_${buildFileTag()}_v${emExport.app_version}.db`;
        api.downloadUint8File(emBytes, emergencyName);
        appendLog(`Cadangan darurat tersimpan: ${emergencyName}`, "info", "Cadangan darurat selesai", 50);
      }

      const targetLabel =
        restoreScope === "school"
          ? restorePreview?.schools.find((s) => s.id === restoreSchoolId)?.name || restoreSchoolId
          : "seluruh database (semua pengguna)";
      appendLog(`Memulihkan data untuk ${targetLabel} ke Supabase...`, "info", "Memulihkan database...", 80);

      const res = await api.adminBackupRestorePayload({
        pin: restorePin.trim(),
        confirm_phrase: restorePhrase.trim().toUpperCase(),
        scope: restoreScope,
        school_id: restoreScope === "school" ? restoreSchoolId : undefined,
        payload: restorePayload,
      });

      setConsoleState("Selesai");
      setProgressPct(100);
      setProgressLabel("Selesai");
      const okMsg = `Restore selesai (${res.restored_rows} baris data dipulihkan untuk ${targetLabel}).${
        emergencyName ? ` Cadangan darurat: ${emergencyName}.` : ""
      }`;
      appendLog(okMsg, "success");
      setBannerMsg(okMsg);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setConsoleState("Gagal");
      setProgressPct(0);
      appendLog(msg, "error");
      setBannerErr(msg);
    } finally {
      setRestoreBusy(false);
    }
  }

  const busy = backupBusy || restoreBusy;

  return (
    <div className="space-y-4">
      <PageHeaderCard
        tone="dark"
        title="Backup & Restore Database"
        subtitle="Buat dan unduh salinan penuh database (.db) atau pulihkan data dari file backup."
        icon={<DatabaseBackup className="w-5 h-5" />}
      />

      {bannerMsg && <AlertBanner tone="success" message={bannerMsg} onClose={() => setBannerMsg(null)} />}
      {bannerErr && <AlertBanner tone="error" message={bannerErr} onClose={() => setBannerErr(null)} />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-[#D6DCE5] shadow-sm p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-1.5">
            <h3 className="font-display font-bold text-sm text-[#0A0E16] flex items-center gap-2">
              <Download className="w-4 h-4 text-[#0F766E]" />
              <span>Backup Manual</span>
            </h3>
            <p className="text-xs text-[#3A4657] leading-relaxed">
              Membuat dan men-download salinan penuh seluruh data sekolah, akun guru, siswa, nilai, dan rapor ke dalam 1 file database (`.db`). File ini kompatibel dengan Aplikasi Backup Server maupun E-Raport Offline.
            </p>
          </div>
          <ActionButton
            variant="primary"
            loading={backupBusy}
            loadingText="Membuat Backup..."
            disabled={busy}
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={openBackupDialog}
            className="w-full"
          >
            Backup &amp; Download Database (.db)
          </ActionButton>
        </div>

        <div className="bg-white rounded-lg border border-rose-300 shadow-sm p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-1.5">
            <h3 className="font-display font-bold text-sm text-rose-950 flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-rose-600" />
              <span>Restore Manual (Konfirmasi Berlapis)</span>
            </h3>
            <p className="text-xs text-[#3A4657] leading-relaxed">
              Pilih file backup (`.db`) untuk memulihkan 1 sekolah saja atau seluruh database. Dilengkapi pemeriksaan file, cadangan darurat otomatis, dan verifikasi PIN keamanan.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".db,.sqlite"
            className="hidden"
            onChange={(e) => void handlePickRestoreFile(e.target.files?.[0])}
          />
          <ActionButton
            variant="danger"
            loading={restoreBusy}
            loadingText="Memulihkan..."
            disabled={busy}
            icon={<FileUp className="w-3.5 h-3.5" />}
            onClick={() => fileInputRef.current?.click()}
            className="w-full bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
          >
            Pilih File &amp; Restore Database
          </ActionButton>
        </div>
      </div>

      {/* KONSOL PROSES (Collapsible) */}
      <section className="bg-white rounded-lg border border-[#D6DCE5] shadow-sm overflow-hidden">
        <div
          onClick={() => setConsoleOpen((v) => !v)}
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 cursor-pointer hover:bg-[#F8FAFC]"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-7 h-7 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0">
              <Terminal className="w-3.5 h-3.5" />
            </div>
            <span className="font-display font-bold text-xs text-[#0A0E16]">Konsol Proses</span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                consoleState === "Sedang Berjalan"
                  ? "bg-amber-100 border-amber-300 text-amber-950"
                  : consoleState === "Selesai"
                  ? "bg-emerald-100 border-emerald-300 text-emerald-900"
                  : consoleState === "Gagal"
                  ? "bg-rose-100 border-rose-300 text-rose-900"
                  : "bg-[#F3F5F8] border-[#D6DCE5] text-[#3A4657]"
              }`}
            >
              {consoleState}
            </span>
          </div>
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <ActionButton
              variant="secondary-white"
              size="sm"
              disabled={busy}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={clearLogs}
            >
              Bersihkan
            </ActionButton>
            <ActionButton
              variant="secondary-white"
              size="sm"
              onClick={() => setConsoleOpen((v) => !v)}
            >
              {consoleOpen ? "Sembunyikan" : "Tampilkan"}
            </ActionButton>
          </div>
        </div>

        {consoleOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-[#E2E8F0] space-y-2.5 bg-[#F8FAFC]">
            {(consoleState === "Sedang Berjalan" || progressPct > 0) && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-[#0A0E16]">
                  <span>{progressLabel || "Memproses..."}</span>
                  <span>{progressPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-[#2DD4BF] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="rounded-lg bg-[#0A0E16] border border-[#232B38] p-3 font-mono text-xs text-[#E8EEF4] space-y-1 max-h-48 overflow-y-auto">
              {logs.map((item, idx) => (
                <div
                  key={idx}
                  className={
                    item.tone === "success"
                      ? "text-emerald-300"
                      : item.tone === "error"
                      ? "text-rose-300"
                      : "text-[#E8EEF4]"
                  }
                >
                  [{item.time}] {item.text}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Modal Backup Manual (Konfirmasi Berlapis + PIN) */}
      <ModalDialog
        open={backupModalOpen}
        title="Konfirmasi Backup Manual"
        subtitle="Konfirmasi berlapis sebelum membuat dan men-download database (.db)"
        maxWidthClass="max-w-md"
        busy={backupBusy}
        onClose={() => !backupBusy && setBackupModalOpen(false)}
      >
        <div className="space-y-3.5 text-xs">
          {backupErr && (
            <AlertBanner tone="error" message={backupErr} onClose={() => setBackupErr(null)} />
          )}

          <div className="rounded border border-[#2DD4BF] bg-[#CCFBF1]/60 p-3 text-[#0A0E16] space-y-1">
            <div className="font-bold">Dampak &amp; Keterangan Tindakan:</div>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>Menyalin seluruh data Supabase saat ini (akun, sekolah, siswa, nilai, dan rapor).</li>
              <li>Data online tetap aman dan tidak berubah.</li>
            </ul>
          </div>

          <label className="flex items-start gap-2 p-2.5 rounded-lg border border-[#D6DCE5] bg-white cursor-pointer">
            <input
              type="checkbox"
              checked={backupAgree}
              onChange={(e) => setBackupAgree(e.target.checked)}
              className="mt-0.5 accent-[#0F766E]"
            />
            <span className="text-[#0A0E16]">Lapis 1: Saya yakin ingin membuat backup sekarang.</span>
          </label>

          <div>
            <label htmlFor="web-bk-pin" className="block font-bold text-[#0A0E16] mb-1">
              Lapis 2: PIN Keamanan (Wajib)
            </label>
            <div className="relative">
              <input
                id="web-bk-pin"
                type={backupPinVisible ? "text" : "password"}
                value={backupPin}
                onChange={(e) => setBackupPin(e.target.value)}
                data-empty={backupPin ? "false" : "true"}
                placeholder="Masukkan PIN keamanan"
                className="w-full h-10 rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-xs focus:border-[#0F766E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setBackupPinVisible((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-wan-ink"
                aria-label="Tampilkan PIN"
              >
                {backupPinVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <ActionButton
              variant="secondary-white"
              onClick={() => setBackupModalOpen(false)}
            >
              Batal
            </ActionButton>
            <ActionButton variant="primary" onClick={() => void handleRunBackup()}>
              Mulai Backup &amp; Download
            </ActionButton>
          </div>
        </div>
      </ModalDialog>

      {/* Modal Restore Manual (3 Langkah Konfirmasi Berlapis) */}
      <ModalDialog
        open={restoreModalOpen}
        title={`Restore Database · Langkah ${restoreStep} dari 3`}
        subtitle="Konfirmasi berlapis sebelum memulihkan database"
        maxWidthClass="max-w-lg"
        busy={restoreBusy}
        onClose={() => !restoreBusy && setRestoreModalOpen(false)}
      >
        <div className="space-y-3.5 text-xs">
          {/* Indikator langkah interaktif */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { step: 1 as const, label: "1. Cakupan" },
              { step: 2 as const, label: "2. Dampak" },
              { step: 3 as const, label: "3. PIN & Eksekusi" },
            ].map((item) => {
              const active = restoreStep === item.step;
              const done = restoreStep > item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  disabled={item.step > restoreStep}
                  onClick={() => item.step < restoreStep && setRestoreStep(item.step)}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold text-center transition-colors ${
                    active
                      ? "bg-[#0A0E16] border-[#0A0E16] text-[#2DD4BF]"
                      : done
                      ? "bg-[#CCFBF1] border-[#0F766E] text-[#0A0E16] cursor-pointer"
                      : "bg-[#F3F5F8] border-[#D6DCE5] text-slate-400 cursor-default"
                  }`}
                >
                  {done ? `✓ ${item.label}` : item.label}
                </button>
              );
            })}
          </div>

          {restoreErr && (
            <AlertBanner tone="error" message={restoreErr} onClose={() => setRestoreErr(null)} />
          )}

          {restoreStep === 1 && restorePreview && (
            <>
              <div className="rounded-lg border border-[#D6DCE5] bg-[#F3F5F8] p-3 space-y-1">
                <div className="font-bold text-[#0A0E16]">
                  File Dipilih: <span className="font-mono">{restoreFileName}</span>
                </div>
                <div>• Jumlah Sekolah: <strong>{restorePreview.counts.schools}</strong> · Siswa: <strong>{restorePreview.counts.students}</strong> · Nilai: <strong>{restorePreview.counts.summaries}</strong></div>
                <div>
                  • Versi File: <strong>v{restorePreview.backup_app_version}</strong> (Aplikasi Saat Ini: <strong>v{restorePreview.live_app_version}</strong>)
                  {!restorePreview.schema_match && (
                    <span className="ml-1.5 text-amber-800 font-semibold">· Struktur akan disesuaikan otomatis</span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-[#0A0E16]">Pilih Cakupan Restore:</div>
                <label className="flex items-start gap-2 p-2.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1]/40 cursor-pointer">
                  <input
                    type="radio"
                    name="web_restore_scope"
                    checked={restoreScope === "school"}
                    onChange={() => setRestoreScope("school")}
                    className="mt-0.5 accent-[#0F766E]"
                  />
                  <div>
                    <div className="font-bold text-[#0A0E16]">1 Akun / Sekolah Saja</div>
                    <div className="text-[#3A4657]">Akun guru dan sekolah lain tetap aman.</div>
                  </div>
                </label>

                {restoreScope === "school" && (
                  <div className="pl-5 space-y-2">
                    <input
                      type="text"
                      value={restoreSchoolFilter}
                      onChange={(e) => {
                        const q = e.target.value;
                        setRestoreSchoolFilter(q);
                        const ql = q.trim().toLowerCase();
                        const firstMatch = restorePreview.schools.find(
                          (sch) =>
                            !ql ||
                            sch.name.toLowerCase().includes(ql) ||
                            (sch.owner_name ?? "").toLowerCase().includes(ql) ||
                            (sch.username ?? "").toLowerCase().includes(ql)
                        );
                        if (firstMatch) setRestoreSchoolId(firstMatch.id);
                      }}
                      placeholder="Filter nama sekolah atau nama akun..."
                      className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs focus:border-[#0F766E] focus:outline-none"
                    />
                    <select
                      value={restoreSchoolId}
                      onChange={(e) => setRestoreSchoolId(e.target.value)}
                      className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs"
                    >
                      {restorePreview.schools
                        .filter((sch) => {
                          const ql = restoreSchoolFilter.trim().toLowerCase();
                          if (!ql) return true;
                          return (
                            sch.name.toLowerCase().includes(ql) ||
                            (sch.owner_name ?? "").toLowerCase().includes(ql) ||
                            (sch.username ?? "").toLowerCase().includes(ql)
                          );
                        })
                        .map((sch) => (
                          <option key={sch.id} value={sch.id}>
                            {sch.name} — {sch.owner_name || "-"}
                            {sch.username ? ` (@${sch.username})` : ""}
                            {sch.npsn ? ` · NPSN ${sch.npsn}` : ""}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <label className="flex items-start gap-2 p-2.5 rounded-lg border border-rose-300 bg-rose-50/70 cursor-pointer">
                  <input
                    type="radio"
                    name="web_restore_scope"
                    checked={restoreScope === "all"}
                    onChange={() => setRestoreScope("all")}
                    className="mt-0.5 accent-rose-600"
                  />
                  <div>
                    <div className="font-bold text-rose-950">Seluruh Database (Semua Pengguna)</div>
                    <div className="text-rose-900">Semua akun dan sekolah kembali ke tanggal backup.</div>
                  </div>
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <ActionButton variant="secondary-white" onClick={() => setRestoreModalOpen(false)}>
                  Batal
                </ActionButton>
                <ActionButton
                  variant="primary"
                  onClick={() => {
                    if (restoreScope === "school" && !restoreSchoolId) {
                      setRestoreErr("Pilih sekolah terlebih dahulu.");
                      return;
                    }
                    setRestoreErr(null);
                    setRestoreStep(2);
                  }}
                >
                  Lanjut
                </ActionButton>
              </div>
            </>
          )}

          {restoreStep === 2 && restorePreview && (
            <>
              <div className="rounded border border-amber-300 bg-amber-100 text-amber-950 p-3 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Dampak &amp; Keterangan Tindakan:</span>
                </div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    {restoreScope === "school" ? (
                      <>
                        Hanya data milik{" "}
                        <strong>
                          {restorePreview.schools.find((s) => s.id === restoreSchoolId)?.name || restoreSchoolId}
                        </strong>{" "}
                        yang dikembalikan ke isi file backup.
                      </>
                    ) : (
                      <>
                        <strong>Seluruh database</strong> (semua sekolah dan guru) akan diganti dengan isi file backup.
                      </>
                    )}
                  </li>
                  <li>Perubahan setelah tanggal backup pada cakupan tersebut akan digantikan.</li>
                </ul>
              </div>

              <label className="flex items-start gap-2 p-2.5 rounded-lg border border-[#D6DCE5] bg-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreCreateEmergency}
                  onChange={(e) => setRestoreCreateEmergency(e.target.checked)}
                  className="mt-0.5 accent-[#0F766E]"
                />
                <span className="text-[#0A0E16]">
                  <strong>Otomatis buat &amp; download cadangan darurat</strong> kondisi hari ini sebelum menimpa data.
                </span>
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-lg border border-rose-300 bg-rose-50/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreAgree}
                  onChange={(e) => setRestoreAgree(e.target.checked)}
                  className="mt-0.5 accent-rose-600"
                />
                <span className="text-[#0A0E16]">Saya paham dan setuju melanjutkan restore.</span>
              </label>

              <div className="pt-2 flex justify-end gap-2">
                <ActionButton variant="secondary-white" onClick={() => setRestoreStep(1)}>
                  Kembali
                </ActionButton>
                <ActionButton
                  variant="primary"
                  onClick={() => {
                    if (!restoreAgree) {
                      setRestoreErr("Centang persetujuan terlebih dahulu.");
                      return;
                    }
                    setRestoreErr(null);
                    setRestoreStep(3);
                  }}
                >
                  Lanjut
                </ActionButton>
              </div>
            </>
          )}

          {restoreStep === 3 && (
            <>
              <div className="rounded border border-rose-300 bg-rose-50 text-rose-950 p-3 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>Masukkan PIN keamanan dan ketik kata konfirmasi untuk mengeksekusi restore.</span>
              </div>

              <div>
                <label htmlFor="web-res-pin" className="block font-bold text-[#0A0E16] mb-1">
                  PIN Keamanan (Wajib)
                </label>
                <div className="relative">
                  <input
                    id="web-res-pin"
                    type={restorePinVisible ? "text" : "password"}
                    value={restorePin}
                    onChange={(e) => setRestorePin(e.target.value)}
                    data-empty={restorePin ? "false" : "true"}
                    placeholder="Masukkan PIN keamanan"
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setRestorePinVisible((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-wan-ink"
                    aria-label="Tampilkan PIN"
                  >
                    {restorePinVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="web-res-phrase" className="block font-bold text-[#0A0E16] mb-1">
                  Ketik <span className="font-mono text-rose-700">PULIHKAN</span>
                </label>
                <input
                  id="web-res-phrase"
                  type="text"
                  value={restorePhrase}
                  onChange={(e) => setRestorePhrase(e.target.value)}
                  data-empty={restorePhrase ? "false" : "true"}
                  placeholder="PULIHKAN"
                  className="w-full h-10 rounded-lg border border-rose-300 bg-white px-3 text-xs font-mono uppercase focus:border-rose-600 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <ActionButton variant="secondary-white" onClick={() => setRestoreStep(2)}>
                  Kembali
                </ActionButton>
                <ActionButton
                  variant="danger"
                  onClick={() => void handleExecuteRestore()}
                  className="bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                >
                  Pulihkan Sekarang
                </ActionButton>
              </div>
            </>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
