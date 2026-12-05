import { useEffect, useId } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { ActionLoadingBar } from "./LoadingScreen";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  altLabel?: string;
  altTone?: "danger" | "warning" | "primary";
  tone?: "danger" | "warning" | "primary";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onAlt?: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  details,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  altLabel,
  altTone = "warning",
  tone = "danger",
  busy = false,
  onConfirm,
  onAlt,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const confirmStyle =
    tone === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : tone === "warning"
      ? "bg-amber-500 hover:bg-amber-600 text-white"
      : "bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16]";

  const altStyle =
    altTone === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : altTone === "warning"
      ? "bg-amber-500 hover:bg-amber-600 text-white"
      : "bg-[#0F766E] hover:bg-[#0D625B] text-white";

  const detailBoxStyle =
    tone === "danger"
      ? "bg-rose-100 border-rose-300 text-rose-950"
      : tone === "warning"
      ? "bg-amber-100 border-amber-300 text-amber-950"
      : "bg-[#CCFBF1] border-[#2DD4BF] text-[#0A0E16]";

  const iconStyle =
    tone === "danger"
      ? "bg-rose-100 text-rose-700 border-rose-300"
      : tone === "warning"
      ? "bg-amber-100 text-amber-700 border-amber-300"
      : "bg-[#0A0E16] text-[#2DD4BF] border-[#0F766E]";

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0A0E16]/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-xl bg-white border border-[#D6DCE5] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D6DCE5] flex items-center justify-between bg-[#F3F5F8] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded border flex items-center justify-center ${iconStyle}`}>
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 id={titleId} className="font-display font-bold text-base text-wan-ink">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="text-slate-400 hover:text-wan-ink p-1 rounded-md transition-colors"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3 overflow-y-auto flex-1">
          <p className="text-sm text-wan-slate leading-relaxed">{message}</p>
          {details && details.length > 0 && (
            <div className={`rounded border px-3.5 py-2.5 text-xs space-y-1.5 ${detailBoxStyle}`}>
              <p className="font-semibold">Dampak & Keterangan Tindakan:</p>
              <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                {details.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <ActionLoadingBar active={busy} label="Sedang memproses permintaan..." compact />
        </div>

        <div className="px-4 sm:px-5 py-3.5 bg-slate-100 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-10 sm:h-9 rounded-lg border border-slate-300 bg-white hover:bg-slate-200 px-4 text-xs font-semibold text-slate-700 transition-colors disabled:bg-slate-200 disabled:text-slate-500"
          >
            {cancelLabel}
          </button>
          {altLabel && onAlt && (
            <button
              type="button"
              onClick={onAlt}
              disabled={busy}
              className={`h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors disabled:bg-slate-300 disabled:text-slate-600 ${altStyle}`}
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />}
              <span>{busy ? "Memproses..." : altLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors disabled:bg-slate-300 disabled:text-slate-600 ${confirmStyle}`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />}
            <span>{busy ? "Memproses..." : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
