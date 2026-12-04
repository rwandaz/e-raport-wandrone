import { AlertTriangle, X } from "lucide-react";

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
  if (!open) return null;

  const confirmStyle =
    tone === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : tone === "warning"
      ? "bg-amber-500 hover:bg-amber-600 text-white"
      : "bg-[#0072BC] hover:bg-[#005A9C] text-white";

  const altStyle =
    altTone === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : altTone === "warning"
      ? "bg-amber-500 hover:bg-amber-600 text-white"
      : "bg-[#0072BC] hover:bg-[#005A9C] text-white";

  const detailBoxStyle =
    tone === "danger"
      ? "bg-rose-50/70 border-rose-200 text-rose-900"
      : tone === "warning"
      ? "bg-amber-50/70 border-amber-200 text-amber-900"
      : "bg-sky-50/70 border-sky-200 text-sky-900";

  const iconStyle =
    tone === "danger"
      ? "bg-rose-50 text-rose-600 border-rose-200"
      : tone === "warning"
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-sky-50 text-[#0072BC] border-sky-200";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-wan-ink/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded bg-white border border-wan-line shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-4 border-b border-wan-line flex items-center justify-between bg-wan-mist/60">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded border flex items-center justify-center ${iconStyle}`}>
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 className="font-display font-bold text-base text-wan-ink">{title}</h3>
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

        <div className="px-5 py-4 space-y-3">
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
        </div>

        <div className="px-5 py-3.5 bg-wan-mist/40 border-t border-wan-line flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded border border-wan-line bg-white hover:bg-wan-mist px-4 py-2 text-xs font-semibold text-wan-slate transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          {altLabel && onAlt && (
            <button
              type="button"
              onClick={onAlt}
              disabled={busy}
              className={`rounded px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${altStyle}`}
            >
              {busy ? "Memproses..." : altLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${confirmStyle}`}
          >
            {busy ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
