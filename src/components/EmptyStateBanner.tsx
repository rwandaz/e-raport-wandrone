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
      ? "bg-amber-100 border-amber-400 text-amber-950"
      : "bg-sky-100 border-sky-400 text-sky-950";
  const iconClass = tone === "warning" ? "text-amber-700" : "text-[#0284C7]";

  return (
    <div className={`w-full rounded-lg border-2 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${boxClass}`}>
      <div className="flex items-start gap-2.5">
        <AlertCircle className={`w-5 h-5 mt-0.5 shrink-0 ${iconClass}`} />
        <div>
          <h4 className="font-display font-bold text-sm">{title}</h4>
          <p className={`text-xs mt-0.5 leading-relaxed ${tone === "warning" ? "text-amber-900" : "text-sky-900"}`}>{description}</p>
        </div>
      </div>
      {actionLabel && targetPage && onNavigate && (
        <button
          type="button"
          onClick={() => onNavigate(targetPage)}
          className="inline-flex items-center justify-center gap-1.5 shrink-0 rounded-lg bg-[#0072BC] hover:bg-[#005A9C] text-white px-4 py-2 text-xs font-semibold transition-colors"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
