import { Loader2 } from "lucide-react";

interface LoadingScreenProps {
  title?: string;
  subtitle?: string;
}

/**
 * Full-screen solid WanDrone loading splash (tanpa transparansi & tanpa bingkai logo).
 * Selaras dengan boot splash di index.html agar transisi dari muat awal ke aplikasi mulus.
 */
export function LoadingScreen({
  title = "E-RAPORT",
  subtitle = "Menyiapkan ruang kerja dan sesi akun Anda...",
}: LoadingScreenProps) {
  return (
    <div
      className="min-h-screen w-full bg-[#0A0E16] text-[#E8EEF4] flex flex-col items-center justify-center p-6"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-sm flex flex-col items-center text-center gap-5">
        <img
          src="/favicon.png"
          alt="Logo E-RAPORT WanDrone"
          className="w-16 h-16 object-contain shrink-0"
        />

        <div className="space-y-1">
          <h1 className="font-display font-bold text-2xl tracking-tight text-[#E8EEF4]">
            {title}
          </h1>
          <p className="text-xs font-bold tracking-wider uppercase text-[#2DD4BF]">
            By WanDrone APP · Sekolah Dasar
          </p>
        </div>

        <div className="w-56 h-1.5 rounded-full bg-[#232B38] overflow-hidden">
          <div className="wan-loading-bar-fill h-full w-2/5 rounded-full bg-[#2DD4BF]" />
        </div>

        <div className="inline-flex items-center gap-2 rounded-lg bg-[#131B29] border border-[#232B38] px-4 py-2 text-xs text-[#CBD5E1]">
          <Loader2 className="w-3.5 h-3.5 text-[#2DD4BF] animate-spin shrink-0" />
          <span>{subtitle}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Kartu loading inline solid untuk halaman di dalam workspace.
 */
export function PageLoadingCard({
  title = "Memuat data halaman...",
  subtitle = "Mohon tunggu sebentar, sedang mengambil data terbaru.",
}: {
  title?: string;
  subtitle?: string;
}) {
  return (
    <div
      className="bg-white rounded-lg border border-wan-line p-8 flex flex-col items-center justify-center text-center gap-3"
      role="status"
      aria-live="polite"
    >
      <div className="w-10 h-10 rounded-lg bg-[#0A0E16] flex items-center justify-center">
        <Loader2 className="w-5 h-5 text-[#2DD4BF] animate-spin" />
      </div>
      <div className="space-y-1">
        <div className="font-display font-bold text-sm text-wan-ink">{title}</div>
        <div className="text-xs text-wan-slate">{subtitle}</div>
      </div>
      <div className="w-44 h-1.5 rounded-full bg-slate-200 overflow-hidden mt-1">
        <div className="wan-loading-bar-fill h-full w-2/5 rounded-full bg-[#0F766E]" />
      </div>
    </div>
  );
}

/**
 * Loading bar interaktif seragam untuk setiap tindakan async (simpan, muat, impor, ekspor, sync).
 */
export function ActionLoadingBar({
  active = true,
  label = "Sedang memproses...",
  tone = "teal",
  percent,
  compact = false,
}: {
  active?: boolean;
  label?: string;
  tone?: "teal" | "dark" | "amber";
  percent?: number;
  compact?: boolean;
}) {
  if (!active) return null;

  const isDeterminate =
    typeof percent === "number" && Number.isFinite(percent) && percent >= 0 && percent <= 100;

  const boxClass =
    tone === "dark"
      ? "bg-[#0A0E16] border-[#1E293B] text-[#E8EEF4]"
      : tone === "amber"
      ? "bg-amber-50 border-amber-300 text-amber-950"
      : "bg-[#F0FDFA] border-[#2DD4BF] text-[#0F766E]";

  const trackClass =
    tone === "dark"
      ? "bg-[#232B38]"
      : tone === "amber"
      ? "bg-amber-200"
      : "bg-[#CCFBF1]";

  const fillClass =
    tone === "dark"
      ? "bg-[#2DD4BF]"
      : tone === "amber"
      ? "bg-amber-600"
      : "bg-[#0F766E]";

  const iconClass =
    tone === "dark"
      ? "text-[#2DD4BF]"
      : tone === "amber"
      ? "text-amber-700"
      : "text-[#0F766E]";

  return (
    <div
      className={`rounded-lg border ${boxClass} ${
        compact ? "px-3 py-2 space-y-1.5" : "px-3.5 py-2.5 space-y-2"
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
        <span className="inline-flex items-center gap-2 min-w-0">
          <Loader2 className={`w-3.5 h-3.5 animate-spin shrink-0 ${iconClass}`} />
          <span className="truncate">{label}</span>
        </span>
        {isDeterminate && (
          <span className="font-mono text-[11px] font-bold shrink-0">
            {Math.round(percent)}%
          </span>
        )}
      </div>
      <div className={`w-full h-1.5 rounded-full overflow-hidden ${trackClass}`}>
        {isDeterminate ? (
          <div
            className={`h-full rounded-full transition-all duration-200 ${fillClass}`}
            style={{ width: `${Math.max(4, Math.round(percent))}%` }}
          />
        ) : (
          <div className={`wan-loading-bar-fill h-full w-2/5 rounded-full ${fillClass}`} />
        )}
      </div>
    </div>
  );
}
