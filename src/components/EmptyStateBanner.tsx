import { AlertCircle, ArrowRight } from "lucide-react";
import type { PageId } from "../types";

interface EmptyStateBannerProps {
  title: string;
  description: string;
  actionLabel?: string;
  targetPage?: PageId;
  onNavigate?: (page: PageId) => void;
  onAction?: () => void;
  actionDisabled?: boolean;
  tone?: "info" | "warning";
}

export function EmptyStateBanner({
  title,
  description,
  actionLabel,
  targetPage,
  onNavigate,
  onAction,
  actionDisabled = false,
  tone = "warning",
}: EmptyStateBannerProps) {
  const boxClass =
    tone === "warning"
      ? "bg-amber-100 border-amber-400 text-amber-950"
      : "bg-[#CCFBF1] border-[#0F766E] text-[#0A0E16]";
  const iconClass = tone === "warning" ? "text-amber-700" : "text-[#0F766E]";
  const canInvokeAction = Boolean(actionLabel && (onAction || (targetPage && onNavigate)));

  return (
    <div className={`w-full rounded-lg border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${boxClass}`}>
      <div className="flex items-start gap-2.5">
        <AlertCircle className={`w-5 h-5 mt-0.5 shrink-0 ${iconClass}`} />
        <div>
          <h4 className="font-display font-bold text-sm">{title}</h4>
          <p className={`text-xs mt-0.5 leading-relaxed ${tone === "warning" ? "text-amber-900" : "text-[#3A4657]"}`}>{description}</p>
        </div>
      </div>
      {canInvokeAction && (
        <button
          type="button"
          disabled={actionDisabled}
          onClick={() => {
            if (onAction) {
              onAction();
            } else if (targetPage && onNavigate) {
              onNavigate(targetPage);
            }
          }}
          className="inline-flex items-center justify-center gap-1.5 shrink-0 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 py-2 text-xs font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
        >
          <span>{actionLabel}</span>
          {!onAction && <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
}
