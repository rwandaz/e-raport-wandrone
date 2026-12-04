import { AlertTriangle, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "primary";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  tone = "danger",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const confirmStyle =
    tone === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : tone === "warning"
      ? "bg-amber-500 hover:bg-amber-600 text-wan-ink"
      : "bg-wan-teal hover:bg-wan-tealHover text-wan-ink";

  const iconStyle =
    tone === "danger"
      ? "bg-rose-50 text-rose-600 border-rose-200"
      : tone === "warning"
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-teal-50 text-wan-tealDeep border-teal-200";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-wan-ink/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-xl bg-white border border-wan-line shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-4 border-b border-wan-line flex items-center justify-between bg-wan-mist/60">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${iconStyle}`}>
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

        <div className="px-5 py-4">
          <p className="text-sm text-wan-slate leading-relaxed">{message}</p>
        </div>

        <div className="px-5 py-3.5 bg-wan-mist/40 border-t border-wan-line flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-wan-line bg-white hover:bg-wan-mist px-4 py-2 text-xs font-semibold text-wan-slate transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${confirmStyle}`}
          >
            {busy ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
