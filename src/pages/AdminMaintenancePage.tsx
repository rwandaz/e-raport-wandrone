import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Puzzle,
  RefreshCw,
  RotateCw,
  SearchCode,
  Wrench,
} from "lucide-react";
import { AlertBanner } from "../components/AlertBanner";
import { ExtensionSetupModal } from "../components/ExtensionSetupModal";
import { ActionLoadingBar } from "../components/LoadingScreen";
import {
  diagnoseEraporStructure,
  EXTENSION_DOWNLOAD_URL,
  focusEraporTab,
  formatHostTypeLabel,
  onExtensionReady,
  pingExtension,
  reloadReturningToPage,
  REQUIRED_EXTENSION_VERSION,
  scanEraporTabs,
  type EraporStructureDiagnostics,
  type EraporTabInfo,
  type ExtensionStatus,
} from "../utils/eraporExtensionBridge";
import { isExtensionVersionMismatch } from "../utils/eraporSyncProtections";

export function AdminMaintenancePage() {
  const [extStatus, setExtStatus] = useState<ExtensionStatus>({ installed: false });
  const [tabs, setTabs] = useState<EraporTabInfo[]>([]);
  const [selectedTabId, setSelectedTabId] = useState<number | null>(null);
  const [scanning, setScanning] = useState(false);
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagReport, setDiagReport] = useState<EraporStructureDiagnostics | null>(null);
  const [diagCopied, setDiagCopied] = useState(false);
  const [classNameHint, setClassNameHint] = useState("");
  const [subjectNameHint, setSubjectNameHint] = useState("");
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);
  const scanSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshTabs = useCallback(async () => {
    const seq = ++scanSeqRef.current;
    setScanning(true);
    setBannerErr(null);
    try {
      const st = await pingExtension(1400);
      if (!mountedRef.current || seq !== scanSeqRef.current) return;
      setExtStatus(st);
      if (st.installed) {
        const found = await scanEraporTabs();
        if (!mountedRef.current || seq !== scanSeqRef.current) return;
        setTabs(found);
        setSelectedTabId((prev) =>
          prev !== null && found.some((t) => t.tabId === prev) ? prev : found[0]?.tabId ?? null
        );
      } else {
        setTabs([]);
        setSelectedTabId(null);
      }
    } catch (e) {
      if (!mountedRef.current || seq !== scanSeqRef.current) return;
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current && seq === scanSeqRef.current) {
        setScanning(false);
      }
    }
  }, []);

  useEffect(() => {
    void refreshTabs();
    const unsub = onExtensionReady((st) => {
      setExtStatus(st);
      void refreshTabs();
    });
    return () => unsub();
  }, [refreshTabs]);

  const selectedTab = tabs.find((t) => t.tabId === selectedTabId) ?? tabs[0] ?? null;

  async function handleRunDiagnostics() {
    if (!selectedTab) {
      setBannerErr("Pilih atau buka Tab E-Raport Dapodik terlebih dahulu sebelum menjalankan diagnosa.");
      return;
    }
    if (!selectedTab.loggedIn) {
      setBannerErr(
        "Tab E-Raport Dapodik terpilih masih belum login (/login). Silakan login terlebih dahulu lalu klik Scan Ulang Tab."
      );
      return;
    }
    setDiagBusy(true);
    setDiagCopied(false);
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const res = await diagnoseEraporStructure(selectedTab.tabId, {
        className: classNameHint.trim(),
        subjectName: subjectNameHint.trim(),
      });
      if (!res?.ok) {
        throw new Error(res?.error || "Gagal membaca struktur halaman E-Raport Dapodik.");
      }
      setDiagReport(res);
      setBannerMsg(
        `Diagnostik selesai: ${res.menuLinks.length} link menu dan ${res.pages.length} halaman E-Raport Dapodik berhasil dipetakan.`
      );
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDiagBusy(false);
    }
  }

  async function handleCopyDiagnostics() {
    if (!diagReport) return;
    const text = JSON.stringify(diagReport, null, 2);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setDiagCopied(true);
    window.setTimeout(() => setDiagCopied(false), 2500);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0A0E16] border border-[#232B38] p-5 text-[#E8EEF4] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#161F2E] border border-[#232B38] px-2.5 py-0.5 text-[11px] font-bold text-[#2DD4BF]">
            <Wrench className="w-3.5 h-3.5" />
            PEMELIHARAAN SISTEM · KHUSUS SUPER ADMIN
          </div>
          <h2 className="font-display font-bold text-lg text-white">
            Diagnostik Struktur E-Raport Dapodik
          </h2>
          <p className="text-xs text-[#9FB0C4] leading-relaxed">
            Alat teknis untuk memetakan rute menu, dropdown, kolom tabel, form input, serta endpoint AJAX pada server E-Raport Dapodik tanpa mengambil password atau data nilai sensitif siswa.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold border ${
              extStatus.installed && !isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION)
                ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300"
                : "bg-amber-950/60 border-amber-500/40 text-amber-300"
            }`}
          >
            <Puzzle className="w-3.5 h-3.5" />
            {extStatus.installed ? `Ekstensi v${extStatus.version || "?"}` : "Ekstensi Belum Aktif"}
          </span>
        </div>
      </div>

      {bannerMsg && <AlertBanner tone="success" message={bannerMsg} onClose={() => setBannerMsg(null)} />}
      {bannerErr && <AlertBanner tone="error" message={bannerErr} onClose={() => setBannerErr(null)} />}
      <ActionLoadingBar
        active={scanning || diagBusy}
        label={
          diagBusy
            ? "Memetakan struktur menu, form, dan kolom E-Raport Dapodik lewat Tab Bayangan..."
            : "Memindai tab E-Raport Dapodik aktif..."
        }
        tone="dark"
      />

      {!extStatus.installed ? (
        <div className="rounded-xl bg-white border border-amber-300 p-5 space-y-3">
          <p className="text-xs text-wan-slate leading-relaxed">
            Pasang atau aktifkan Ekstensi Bridge (<strong>v{REQUIRED_EXTENSION_VERSION}</strong>) terlebih dahulu agar menu Pemeliharaan dapat memindai struktur Tab E-Raport Dapodik.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={EXTENSION_DOWNLOAD_URL}
              download="wandrone-erapor-bridge.zip"
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-3.5 text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Ekstensi v{REQUIRED_EXTENSION_VERSION}
            </a>
            <button
              type="button"
              onClick={() => setSetupModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#D6DCE5] bg-white hover:bg-slate-100 px-3.5 text-xs font-bold text-wan-ink"
            >
              <Puzzle className="w-3.5 h-3.5 text-[#0F766E]" />
              Panduan Pasang
            </button>
            <button
              type="button"
              onClick={() => reloadReturningToPage("admin_maintenance")}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#0A0E16] text-[#2DD4BF] px-3.5 text-xs font-bold"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Refresh Halaman
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-4">
          {isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION) && (
            <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Wajib Samakan Versi Ekstensi (v{REQUIRED_EXTENSION_VERSION}):</strong>{" "}
                Versi aktif saat ini v{extStatus.version}. Pasang atau reload ekstensi v{REQUIRED_EXTENSION_VERSION} agar diagnosa berjalan sesuai.
              </span>
              <a
                href={EXTENSION_DOWNLOAD_URL}
                download="wandrone-erapor-bridge.zip"
                className="h-8 inline-flex items-center rounded-lg border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 px-3 font-bold"
              >
                Download v{REQUIRED_EXTENSION_VERSION}
              </a>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-wan-slate uppercase">
                Tab Target E-Raport Dapodik
              </label>
              <select
                value={selectedTab?.tabId ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedTabId(val === "" ? null : Number(val));
                }}
                disabled={tabs.length === 0 || scanning || diagBusy}
                className="w-full h-9 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold text-wan-ink"
              >
                {tabs.length === 0 ? (
                  <option value="">Belum ada tab E-Raport Dapodik terbuka</option>
                ) : (
                  tabs.map((t) => (
                    <option key={t.tabId} value={t.tabId}>
                      [{formatHostTypeLabel(t.hostType)}] {t.loggedIn ? "[Login Aktif]" : "[Belum Login]"}{" "}
                      {t.teacherName || t.title || t.origin}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-wan-slate uppercase">
                Filter Nama Kelas (Opsional)
              </label>
              <input
                type="text"
                value={classNameHint}
                onChange={(e) => setClassNameHint(e.target.value)}
                placeholder="Mis. Kelas 6B atau 6B"
                disabled={diagBusy}
                className="w-full h-9 rounded-lg border border-[#D6DCE5] px-3 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-wan-slate uppercase">
                Filter Nama Mapel (Opsional)
              </label>
              <input
                type="text"
                value={subjectNameHint}
                onChange={(e) => setSubjectNameHint(e.target.value)}
                placeholder="Mis. Matematika"
                disabled={diagBusy}
                className="w-full h-9 rounded-lg border border-[#D6DCE5] px-3 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunDiagnostics}
              disabled={!selectedTab || scanning || diagBusy}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 text-xs font-bold disabled:opacity-60"
            >
              {diagBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <SearchCode className="w-3.5 h-3.5" />
              )}
              {diagBusy ? "Memetakan Struktur..." : "Jalankan Diagnosa E-Raport Dapodik"}
            </button>
            <button
              type="button"
              onClick={refreshTabs}
              disabled={scanning || diagBusy}
              className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-3.5 text-xs font-bold text-[#0F766E] disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
              Pindai Tab
            </button>
            {selectedTab && (
              <button
                type="button"
                onClick={() => focusEraporTab(selectedTab.tabId)}
                className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#D6DCE5] bg-[#F3F5F8] hover:bg-slate-200 px-3 text-xs font-semibold text-wan-ink"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Lihat Tab E-Raport Dapodik
              </button>
            )}
          </div>
        </div>
      )}

      {diagReport && (
        <div className="rounded-xl bg-white border border-indigo-300 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm text-indigo-950 flex items-center gap-2">
                <SearchCode className="w-4 h-4 text-indigo-600" />
                Hasil Diagnostik Struktur E-Raport Dapodik ({diagReport.menuLinks.length} menu ·{" "}
                {diagReport.pages.length} halaman)
              </h3>
              <p className="text-xs text-wan-slate">
                Salin JSON di bawah untuk pemeliharaan atau penyesuaian integrasi E-Raport Dapodik.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyDiagnostics}
                className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 text-xs font-bold"
              >
                {diagCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {diagCopied ? "Tersalin!" : "Salin Laporan Diagnostik"}
              </button>
              <button
                type="button"
                onClick={() => setDiagReport(null)}
                className="inline-flex items-center h-8 rounded-lg border border-[#D6DCE5] bg-white hover:bg-slate-100 px-3 text-xs font-semibold text-wan-slate"
              >
                Tutup
              </button>
            </div>
          </div>
          <pre className="max-h-96 overflow-auto rounded-lg bg-slate-950 text-slate-100 p-3 text-[11px] leading-relaxed font-mono">
            {JSON.stringify(diagReport, null, 2)}
          </pre>
        </div>
      )}

      <ExtensionSetupModal
        open={setupModalOpen}
        extStatus={extStatus}
        checking={scanning}
        returnPage="admin_maintenance"
        onRecheck={refreshTabs}
        onClose={() => setSetupModalOpen(false)}
        onDetected={(st) => {
          setExtStatus(st);
          void refreshTabs();
        }}
      />
    </div>
  );
}
