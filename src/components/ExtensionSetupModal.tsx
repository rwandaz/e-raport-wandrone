import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  Puzzle,
  Radio,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  EXTENSION_DOWNLOAD_URL,
  focusEraporTab,
  formatHostTypeLabel,
  pingExtension,
  reloadReturningToPage,
  REQUIRED_EXTENSION_VERSION,
  scanEraporTabs,
  type EraporTabInfo,
  type ExtensionStatus,
} from "../utils/eraporExtensionBridge";
import { isExtensionVersionMismatch } from "../utils/eraporSyncProtections";
import type { PageId } from "../types";

interface ExtensionSetupModalProps {
  open: boolean;
  extStatus: ExtensionStatus;
  checking?: boolean;
  returnPage?: PageId;
  onRecheck: () => void | Promise<void>;
  onDetected?: (status: ExtensionStatus) => void;
  onClose: () => void;
}

export function ExtensionSetupModal({
  open,
  extStatus,
  checking = false,
  returnPage = "erapor_live_sync",
  onRecheck,
  onDetected,
  onClose,
}: ExtensionSetupModalProps) {
  const [browserTab, setBrowserTab] = useState<"chrome" | "edge">("chrome");
  const [downloadedZip, setDownloadedZip] = useState(false);
  const [extractedConfirmed, setExtractedConfirmed] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [testingConn, setTestingConn] = useState(false);
  const [lastPingMs, setLastPingMs] = useState<number | null>(null);
  const [detectedTabs, setDetectedTabs] = useState<EraporTabInfo[] | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  const mountedRef = useRef(true);
  const inFlightDiagRef = useRef(false);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isOutdated =
    extStatus.installed &&
    isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION);
  const isReadyLatest = extStatus.installed && !isOutdated;

  const runLiveDiagnostic = useCallback(async (alsoScanTabs = false) => {
    if (inFlightDiagRef.current) return { installed: false };
    inFlightDiagRef.current = true;
    try {
      const started = performance.now();
      const status = await pingExtension(900);
      const elapsed = Math.max(1, Math.round(performance.now() - started));
      if (!mountedRef.current) return status;
      if (status.installed) {
        setLastPingMs(elapsed);
        onDetectedRef.current?.(status);
        if (alsoScanTabs) {
          try {
            const tabs = await scanEraporTabs();
            if (mountedRef.current) setDetectedTabs(tabs);
          } catch {
            if (mountedRef.current) setDetectedTabs([]);
          }
        }
      } else {
        setLastPingMs(null);
        setDetectedTabs(null);
      }
      return status;
    } finally {
      inFlightDiagRef.current = false;
    }
  }, []);

  // Interactive heartbeat while modal is open and extension isn't up-to-date yet
  useEffect(() => {
    if (!open) return;
    runLiveDiagnostic(isReadyLatest);

    let focusDebounce: number | null = null;
    const onFocusOrVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (focusDebounce) window.clearTimeout(focusDebounce);
      focusDebounce = window.setTimeout(() => runLiveDiagnostic(true), 250);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("keydown", onKeyDown);

    const timer = window.setInterval(() => {
      if (!isReadyLatest) {
        runLiveDiagnostic(false);
      }
    }, 2500);

    return () => {
      if (focusDebounce) window.clearTimeout(focusDebounce);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("keydown", onKeyDown);
      window.clearInterval(timer);
    };
  }, [open, isReadyLatest, runLiveDiagnostic]);

  if (!open) return null;

  const extensionsUrl =
    browserTab === "chrome" ? "chrome://extensions" : "edge://extensions";

  async function handleCopyExtensionsUrl() {
    setCopyFeedback(null);
    try {
      await navigator.clipboard.writeText(extensionsUrl);
      setCopiedUrl(true);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = extensionsUrl;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopiedUrl(true);
      } catch {
        setCopyFeedback(`Salin manual alamat: ${extensionsUrl}`);
      }
    }
  }

  async function handleFullDiagnosticTest() {
    setTestingConn(true);
    try {
      await onRecheck();
      await runLiveDiagnostic(true);
    } finally {
      setTestingConn(false);
    }
  }

  const firstEraporTab = detectedTabs?.[0] ?? null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0A0E16]/80 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ext-setup-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl bg-white border border-[#D6DCE5] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#232B38] bg-[#0A0E16] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2DD4BF] text-[#0A0E16] flex items-center justify-center shrink-0">
              <Puzzle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="ext-setup-modal-title"
                className="font-display font-bold text-sm sm:text-base text-[#E8EEF4] truncate"
              >
                {isOutdated
                  ? `Samakan Ekstensi ke v${REQUIRED_EXTENSION_VERSION}`
                  : "Detektor & Panduan Pasang Ekstensi 2-Tab"}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                {isReadyLatest ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <CheckCircle2 className="w-3 h-3" />
                    Ekstensi v{extStatus.version} Terdeteksi &amp; Siap
                    {lastPingMs ? ` (${lastPingMs} ms)` : ""}
                  </span>
                ) : isOutdated ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-950 border border-amber-500/50 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    <AlertTriangle className="w-3 h-3" />
                    Terpasang v{extStatus.version} → Samakan ke v{REQUIRED_EXTENSION_VERSION}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-950 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-bold text-rose-300">
                    <Radio className="w-3 h-3 animate-pulse" />
                    Deteksi Otomatis Aktif · Menunggu Ekstensi Dipasang...
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[#9FB0C4] hover:text-[#E8EEF4] hover:bg-[#1E293B] transition-colors shrink-0"
            aria-label="Tutup panduan ekstensi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs text-wan-slate">
          {/* Live Interactive Status Card */}
          {isReadyLatest ? (
            <div className="rounded-xl bg-emerald-50 border-2 border-emerald-400 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-sm text-emerald-950">
                    Ekstensi v{extStatus.version} Berhasil Terdeteksi!
                  </div>
                  <div className="text-[11px] text-emerald-900 mt-0.5">
                    Penghubung aktif (respons {lastPingMs ?? 1} ms). Koneksi ke tab E-Raport Dapodik
                    siap digunakan.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleFullDiagnosticTest}
                disabled={testingConn}
                className="shrink-0 h-8 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 text-xs font-bold disabled:opacity-60"
              >
                {testingConn && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                <span>{testingConn ? "Menguji..." : "Tes Koneksi Lengkap"}</span>
              </button>
            </div>
          ) : isOutdated ? (
            <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm text-amber-950 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  Versi Tidak Sesuai: v{extStatus.version} → Wajib v{REQUIRED_EXTENSION_VERSION}
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  <Radio className="w-3 h-3 animate-pulse text-amber-600" />
                  Menunggu Refresh (↻) Ekstensi...
                </span>
              </div>
              <p className="text-[11px] text-amber-900 leading-relaxed">
                Pembaruan <strong>v{REQUIRED_EXTENSION_VERSION}</strong> meningkatkan akurasi
                deteksi tab, nama sekolah, dan sinkronisasi dengan E-Raport Dapodik.
                Data nilai Anda di E-Raport WanDrone maupun di E-Raport Dapodik{" "}
                <strong>tetap aman</strong> saat memperbarui ekstensi.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0A0E16]/5 border border-[#D6DCE5] p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-wan-ink">
                <Radio className="w-4 h-4 text-[#0F766E] animate-pulse shrink-0" />
                <span>
                  <strong>Detektor Live Aktif:</strong> Begitu Anda selesai memuat folder ekstensi
                  dan kembali ke tab ini, status di atas akan otomatis berubah hijau.
                </span>
              </div>
            </div>
          )}

          {/* Browser selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-2.5">
            <span className="font-semibold text-wan-ink">
              Browser yang Anda pakai:
            </span>
            <div className="h-9 inline-flex items-center gap-0.5 rounded-lg bg-white border border-[#D6DCE5] p-0.5">
              <button
                type="button"
                onClick={() => setBrowserTab("chrome")}
                className={`h-full inline-flex items-center px-3 rounded-md text-xs font-bold transition-colors ${
                  browserTab === "chrome"
                    ? "bg-[#0A0E16] text-[#2DD4BF]"
                    : "text-wan-slate hover:bg-slate-100"
                }`}
              >
                Google Chrome
              </button>
              <button
                type="button"
                onClick={() => setBrowserTab("edge")}
                className={`h-full inline-flex items-center px-3 rounded-md text-xs font-bold transition-colors ${
                  browserTab === "edge"
                    ? "bg-[#0A0E16] text-[#2DD4BF]"
                    : "text-wan-slate hover:bg-slate-100"
                }`}
              >
                Microsoft Edge
              </button>
            </div>
          </div>

          {/* Step 1 */}
          <div
            className={`rounded-lg border p-3.5 space-y-2 transition-colors ${
              downloadedZip ? "border-emerald-300 bg-emerald-50/40" : "border-[#D6DCE5]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-wan-ink text-sm flex items-center gap-2">
                <span>1. Unduh Paket Ekstensi (.zip)</span>
                {downloadedZip && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                    <Check className="w-3 h-3" /> Sudah Diunduh
                  </span>
                )}
              </div>
              <a
                href={EXTENSION_DOWNLOAD_URL}
                download="wandrone-erapor-bridge.zip"
                onClick={() => setDownloadedZip(true)}
                className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-3.5 text-xs font-bold transition-colors shadow-sm"
              >
                <Download className="w-4 h-4" />
                Download v{REQUIRED_EXTENSION_VERSION} (.zip)
              </a>
            </div>
            <p className="leading-relaxed">
              {isOutdated
                ? "Unduh file .zip terbaru di atas. Nanti ekstrak menimpa folder ekstensi yang lama."
                : "Unduh file wandrone-erapor-bridge.zip (ringan, aman dari antivirus, cukup pasang 1 kali)."}
            </p>
          </div>

          {/* Step 2 */}
          <div
            className={`rounded-lg border p-3.5 space-y-1.5 transition-colors ${
              extractedConfirmed ? "border-emerald-300 bg-emerald-50/40" : "border-[#D6DCE5]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-wan-ink text-sm flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-[#0F766E]" />
                <span>
                  {isOutdated
                    ? "2. Ekstrak & Timpa Folder Lama (atau Buat Folder Baru)"
                    : "2. Ekstrak File ZIP ke Folder Tetap"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExtractedConfirmed((v) => !v)}
                className={`inline-flex items-center gap-1 h-7 rounded-full border px-2.5 text-[11px] font-bold transition-colors ${
                  extractedConfirmed
                    ? "border-emerald-400 bg-emerald-100 text-emerald-900"
                    : "border-[#D6DCE5] bg-[#F3F5F8] hover:bg-slate-200 text-wan-ink"
                }`}
              >
                <Check className="w-3 h-3" />
                {extractedConfirmed ? "Sudah Diekstrak" : "Tandai Sudah Ekstrak"}
              </button>
            </div>
            <p className="leading-relaxed">
              {isOutdated ? (
                <>
                  <strong>Cara Cepat:</strong> Karena isi ZIP sudah memiliki folder{" "}
                  <code>wandrone-erapor-bridge</code> di dalamnya, ekstrak ke{" "}
                  <strong>folder induk</strong> tempat folder lama berada lalu pilih{" "}
                  <strong>Replace/Timpa</strong> (jangan ekstrak ke dalam folder{" "}
                  <code>wandrone-erapor-bridge</code> agar tidak menjadi folder ganda).{" "}
                  <span className="text-wan-ink">
                    (Jika lupa lokasi folder lama, cukup ekstrak ke folder baru lalu pilih folder{" "}
                    <code>wandrone-erapor-bridge</code> yang berisi <code>manifest.json</code>.)
                  </span>
                </>
              ) : (
                <>
                  Klik kanan file <code>wandrone-erapor-bridge.zip</code> → pilih{" "}
                  <strong>Extract All / Ekstrak Semua</strong> ke folder aman (misalnya{" "}
                  <code>Documents\Wandrone-Extension</code>). Saat memuat di Langkah 4, pilih folder{" "}
                  <code>wandrone-erapor-bridge</code> yang berisi file <code>manifest.json</code>.{" "}
                  <span className="font-semibold text-rose-700">
                    Jangan hapus folder ini setelah dipasang.
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Step 3 */}
          <div
            className={`rounded-lg border p-3.5 space-y-2 transition-colors ${
              copiedUrl ? "border-emerald-300 bg-emerald-50/40" : "border-[#D6DCE5]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-wan-ink text-sm flex items-center gap-2">
                <span>3. Buka Halaman Pengelola Ekstensi</span>
                {copiedUrl && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                    <Check className="w-3 h-3" /> Tersalin
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCopyExtensionsUrl}
                className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0F766E] px-3 text-xs font-bold transition-colors"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Tersalin! Tempel di Tab Baru
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin {extensionsUrl}
                  </>
                )}
              </button>
            </div>
            <p className="leading-relaxed">
              Klik <strong>Salin</strong> di atas, buka <strong>Tab Baru</strong>, tempel (
              <code>Ctrl+V</code>), lalu tekan <strong>Enter</strong>.
            </p>
            {copyFeedback && (
              <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                {copyFeedback}
              </p>
            )}
          </div>

          {/* Step 4 */}
          <div className="rounded-lg border border-[#D6DCE5] p-3.5 space-y-1.5">
            <div className="font-bold text-wan-ink text-sm">
              {isOutdated
                ? "4. Muat Ulang Ekstensi (Klik Ikon Refresh ↻)"
                : "4. Nyalakan Mode Pengembang & Muat Folder"}
            </div>
            {isOutdated ? (
              <ul className="list-disc list-inside space-y-1 leading-relaxed">
                <li>
                  <strong>Jika menimpa folder lama:</strong> Cari kartu{" "}
                  <strong>WanDrone Bridge (E-Raport ↔ E-Raport Dapodik)</strong> → klik ikon{" "}
                  <strong>Refresh (↻)</strong>.
                </li>
                <li>
                  <strong>Jika memakai folder baru:</strong> Klik <strong>Remove / Hapus</strong>{" "}
                  pada ekstensi lama → klik <strong>Load unpacked</strong> → pilih folder baru.
                </li>
              </ul>
            ) : (
              <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                <li>
                  Aktifkan sakelar{" "}
                  <strong>
                    {browserTab === "chrome"
                      ? "Developer mode (pojok kanan atas)"
                      : "Developer mode (panel kiri / atas)"}
                  </strong>
                  .
                </li>
                <li>
                  Klik tombol <strong>Load unpacked</strong> → pilih folder hasil ekstrak Langkah 2.
                </li>
              </ol>
            )}
          </div>

          {/* Interactive 3-Check Diagnostic Result */}
          <div className="rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-wan-ink text-xs flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                Hasil Uji Detektor Interaktif
              </div>
              <button
                type="button"
                onClick={handleFullDiagnosticTest}
                disabled={testingConn || checking}
                className="inline-flex items-center gap-1 h-7 rounded border border-[#0F766E] bg-white hover:bg-[#CCFBF1] px-2.5 text-[11px] font-bold text-[#0F766E] disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3 h-3 ${testingConn || checking ? "animate-spin" : ""}`}
                />
                Tes Koneksi Lengkap
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="rounded border border-[#D6DCE5] bg-white p-2">
                <div className="font-bold text-wan-ink">1. Sinyal Ekstensi</div>
                <div className={extStatus.installed ? "text-emerald-700 font-semibold" : "text-rose-700"}>
                  {extStatus.installed
                    ? `Terhubung (${lastPingMs ?? 1} ms)`
                    : "Belum terhubung"}
                </div>
              </div>
              <div className="rounded border border-[#D6DCE5] bg-white p-2">
                <div className="font-bold text-wan-ink">2. Versi Ekstensi</div>
                <div
                  className={
                    isReadyLatest
                      ? "text-emerald-700 font-semibold"
                      : isOutdated
                      ? "text-amber-700 font-semibold"
                      : "text-slate-500"
                  }
                >
                  {extStatus.installed
                    ? isOutdated
                      ? `v${extStatus.version} (butuh v${REQUIRED_EXTENSION_VERSION})`
                      : `v${extStatus.version} (Terbaru)`
                    : "-"}
                </div>
              </div>
              <div className="rounded border border-[#D6DCE5] bg-white p-2">
                <div className="font-bold text-wan-ink">3. Tab E-Raport Dapodik</div>
                {firstEraporTab ? (
                  <div className="flex items-center justify-between gap-1 text-emerald-700 font-semibold">
                    <span className="truncate">
                      {formatHostTypeLabel(firstEraporTab.hostType)} ·{" "}
                      {firstEraporTab.loggedIn ? "Login" : "Belum Login"}
                    </span>
                    <button
                      type="button"
                      onClick={() => focusEraporTab(firstEraporTab.tabId)}
                      title="Lihat Tab E-Raport Dapodik"
                      className="text-[#0F766E] hover:underline shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="text-slate-500">
                    {extStatus.installed ? "Klik Tes Koneksi Lengkap" : "-"}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Daily usage */}
          <div className="rounded-lg bg-[#CCFBF1]/45 border border-[#2DD4BF] p-3.5 space-y-1.5">
            <div className="font-bold text-[#0F766E] text-sm flex items-center gap-1.5">
              <ArrowRight className="w-4 h-4" />
              Cara Pakai Harian
            </div>
            <ol className="list-decimal list-inside space-y-1 text-wan-ink leading-relaxed">
              <li>
                Buka <strong>E-Raport Dapodik</strong> (<code>localhost</code>, <code>LAN</code>,{" "}
                <strong>Radmin VPN</strong>, atau <code>HTTPS</code>) di tab browser sebelah lalu{" "}
                <strong>Login sebagai Guru</strong>.
              </li>
              <li>
                Kembali ke tab <strong>E-Raport WanDrone</strong>, pastikan semua{" "}
                <strong>6 Lampu Indikator Kesiapan</strong> berwarna hijau.
              </li>
              <li>
                Jalankan <strong>Ambil Data</strong> atau{" "}
                <strong>Kirim TP → Nilai → Ekskul → Kehadiran &amp; Catatan</strong>.
              </li>
            </ol>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-[#F3F5F8] border-t border-[#D6DCE5] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => reloadReturningToPage(returnPage)}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 text-xs font-bold transition-colors shadow-sm"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Refresh Halaman Sekarang
            </button>
            <button
              type="button"
              onClick={handleFullDiagnosticTest}
              disabled={checking || testingConn}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#0F766E] bg-white hover:bg-[#CCFBF1] text-[#0F766E] px-3.5 text-xs font-bold transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking || testingConn ? "animate-spin" : ""}`} />
              {checking || testingConn ? "Memeriksa..." : "Cek Ulang Koneksi"}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#E8EEF4] px-4 text-xs font-bold transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
