import { X } from "lucide-react";

interface AlertBannerProps {
  tone: "success" | "error";
  message: string;
  onClose: () => void;
  className?: string;
}

export function AlertBanner({ tone, message, onClose, className = "" }: AlertBannerProps) {
  const style =
    tone === "success"
      ? "bg-[#CCFBF1] border-[#2DD4BF] text-[#0A0E16]"
      : "bg-rose-100 border-rose-300 text-rose-900";

  return (
    <div
      className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2.5 ${style} ${className}`}
    >
      <span className="leading-relaxed">{message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup pemberitahuan"
        title="Tutup"
        className="p-0.5 rounded hover:bg-white text-current shrink-0 transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
