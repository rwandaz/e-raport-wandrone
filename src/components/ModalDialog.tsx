import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Jendela dialog modal standar untuk form pembuatan/penambahan atau pilihan data.
 */
export function ModalDialog({
  open,
  title,
  subtitle,
  maxWidthClass = "max-w-2xl",
  busy = false,
  onClose,
  children,
}: ModalDialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        className={`bg-white rounded-xl border border-wan-line shadow-2xl w-full ${maxWidthClass} max-h-[92vh] flex flex-col overflow-hidden`}
      >
        <div className="bg-[#0A0E16] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h4 id={titleId} className="font-display font-bold text-sm truncate">
              {title}
            </h4>
            {subtitle && (
              <p className="text-[11px] text-slate-300 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
