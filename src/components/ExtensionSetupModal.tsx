import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderOpen,
  Puzzle,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  EXTENSION_DOWNLOAD_URL,
  reloadReturningToPage,
  REQUIRED_EXTENSION_VERSION,
  type ExtensionStatus,
} from "../utils/eraporExtensionBridge";
import { isExtensionVersionOlder } from "../utils/eraporSyncProtections";

interface ExtensionSetupModalProps {
  open: boolean;
  extStatus: ExtensionStatus;
  checking?: boolean;
  onRecheck: () => void | Promise<void>;
  onClose: () => void;
}

export function ExtensionSetupModal({
  open,
  extStatus,
  checking = false,
  onRecheck,
  onClose,
}: ExtensionSetupModalProps) {
  const [browserTab, setBrowserTab] = useState<"chrome" | "edge">("chrome");
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  const extensionsUrl =
    browserTab === "chrome" ? "chrome://extensions" : "edge://extensions";

  async function handleCopyExtensionsUrl() {
    try {
      await navigator.clipboard.writeText(extensionsUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0E16]/80 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl bg-white border border-[#D6DCE5] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#232B38] bg-[#0A0E16] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2DD4BF] text-[#0A0E16] flex items-center justify-center shrink-0">
              <Puzzle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-[#E8EEF4] truncate">
                Panduan Pasang Ekstensi Sinkronisasi 2-Tab
              </h3>
              <div className="mt-0.5 flex items-center gap-2">
                {extStatus.installed ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <CheckCircle2 className="w-3 h-3" />
                    Ekstensi Terhubung (v{extStatus.version || "1.0.0"})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-950 border border-rose-500/40 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                    Ekstensi Belum Terdeteksi di Browser Ini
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
          {/* Browser selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-2.5">
            <span className="font-semibold text-wan-ink">
              Pilih browser yang Anda pakai:
            </span>
            <div className="inline-flex rounded-lg bg-white border border-[#D6DCE5] p-0.5">
              <button
                type="button"
                onClick={() => setBrowserTab("chrome")}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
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
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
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
          <div className="rounded-lg border border-[#D6DCE5] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-wan-ink text-sm">
                1. Unduh Paket Ekstensi (.zip)
              </div>
              <a
                href={EXTENSION_DOWNLOAD_URL}
                download="wandrone-erapor-bridge.zip"
                className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-3.5 text-xs font-bold transition-colors shadow-xs"
              >
                <Download className="w-4 h-4" />
                Download Ekstensi (.zip)
              </a>
            </div>
            <p className="leading-relaxed">
              Klik tombol di atas untuk mengunduh file <code>wandrone-erapor-bridge.zip</code> (ringan,
              aman dari antivirus, dan hanya dipasang 1 kali saja).
            </p>
          </div>

          {/* Step 2 */}
          <div className="rounded-lg border border-[#D6DCE5] p-3.5 space-y-1.5">
            <div className="font-bold text-wan-ink text-sm flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4 text-[#0F766E]" />
              2. Ekstrak File ZIP ke Folder Tetap
            </div>
            <p className="leading-relaxed">
              Klik kanan file <code>wandrone-erapor-bridge.zip</code> → pilih{" "}
              <strong>Extract All / Ekstrak Semua</strong> ke folder yang aman (misalnya{" "}
              <code>Documents\Wandrone-Extension</code>).{" "}
              <span className="font-semibold text-rose-700">
                Jangan hapus folder hasil ekstrak ini setelah dipasang.
              </span>
            </p>
          </div>

          {/* Step 3 */}
          <div className="rounded-lg border border-[#D6DCE5] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-wan-ink text-sm">
                3. Buka Halaman Pengelola Ekstensi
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
              Karena aturan keamanan browser tidak mengizinkan website membuka halaman pengaturan
              secara langsung, klik tombol <strong>Salin</strong> di atas, buka{" "}
              <strong>Tab Baru</strong>, lalu tempel (<code>Ctrl+V</code>) dan tekan{" "}
              <strong>Enter</strong>.
            </p>
          </div>

          {/* Step 4 */}
          <div className="rounded-lg border border-[#D6DCE5] p-3.5 space-y-1.5">
            <div className="font-bold text-wan-ink text-sm">
              4. Nyalakan Mode Pengembang &amp; Muat Folder
            </div>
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
                Klik tombol <strong>Load unpacked</strong> (Muat yang belum dikemas).
              </li>
              <li>
                Pilih folder <code>wandrone-erapor-bridge</code> hasil ekstrak pada Langkah 2.
              </li>
            </ol>
          </div>

          {/* Step 5 - Daily usage */}
          <div className="rounded-lg bg-[#CCFBF1]/45 border border-[#2DD4BF] p-3.5 space-y-1.5">
            <div className="font-bold text-[#0F766E] text-sm flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              Cara Pakai Harian (Setelah Terpasang)
            </div>
            <ol className="list-decimal list-inside space-y-1 text-wan-ink leading-relaxed">
              <li>
                Buka <strong>e-Rapor Dapodik</strong> (<code>localhost</code> atau IP{" "}
                <strong>Radmin VPN</strong>) di <strong>Tab Sebelah</strong> lalu{" "}
                <strong>Login sebagai Guru</strong>. Setelah login, biarkan saja tab tersebut—tidak
                perlu bolak-balik pindah tab lagi.
              </li>
              <li>
                Kembali ke tab <strong>e-Rapor WanDrone</strong>, pastikan semua{" "}
                <strong>5 Lampu Indikator Kesiapan</strong> berwarna hijau.
              </li>
              <li>
                Klik <strong>Ambil Data</strong> atau <strong>Kirim TP → Nilai → Ekskul</strong>{" "}
                langsung dari sini.
              </li>
            </ol>
            {extStatus.installed &&
              isExtensionVersionOlder(extStatus.version, REQUIRED_EXTENSION_VERSION) && (
                <div className="mt-2 rounded bg-amber-100 border border-amber-300 px-2.5 py-1.5 text-[11px] text-amber-950 font-semibold">
                  Versi ekstensi Anda (v{extStatus.version}) lebih lama dari v
                  {REQUIRED_EXTENSION_VERSION}. Unduh ulang .zip di atas, timpa folder lama, lalu
                  klik Refresh (↻) di halaman ekstensi browser.
                </div>
              )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-[#F3F5F8] border-t border-[#D6DCE5] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => reloadReturningToPage("erapor_live_sync")}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 text-xs font-bold transition-colors shadow-xs"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Refresh Halaman Sekarang
            </button>
            <button
              type="button"
              onClick={onRecheck}
              disabled={checking}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#0F766E] bg-white hover:bg-[#CCFBF1] text-[#0F766E] px-3.5 text-xs font-bold transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
              {checking ? "Memeriksa..." : "Cek Ulang Koneksi"}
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
