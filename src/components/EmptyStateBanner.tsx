import { AlertCircle, ArrowRight } from "lucide-react";
import type { PageId } from "../types";

interface EmptyStateBannerProps {
  title: string;
  description: string;
  actionLabel?: string;
  targetPage?: PageId;
  onNavigate?: (page: PageId) => void;
  tone?: "info" | "warning";
}

export function EmptyStateBanner({
  title,
  description,
  actionLabel,
  targetPage,
  onNavigate,
  tone = "warning",
}: EmptyStateBannerProps) {
  const boxClass =
    tone === "warning"
      ? "bg-amber-50/90 border-amber-200 text-amber-950"
      : "bg-teal-50/90 border-teal-200 text-teal-950";
  const iconClass = tone === "warning" ? "text-amber-600" : "text-wan-tealDeep";

  return (
    <div className={`w-full rounded-xl border px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${boxClass}`}>
      <div className="flex items-start gap-3">
        <AlertCircle className={`w-5 h-5 mt-0.5 shrink-0 ${iconClass}`} />
        <div>
          <h4 className="font-display font-bold text-sm">{title}</h4>
          <p className="text-xs opacity-85 mt-0.5 leading-relaxed">{description}</p>
        </div>
      </div>
      {actionLabel && targetPage && onNavigate && (
        <button
          type="button"
          onClick={() => onNavigate(targetPage)}
          className="inline-flex items-center justify-center gap-1.5 shrink-0 rounded-lg bg-wan-ink hover:bg-slate-800 text-wan-teal px-4 py-2 text-xs font-semibold transition-colors"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
