import type { ReactNode } from "react";

interface PageHeaderCardProps {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  badges?: ReactNode;
  actions?: ReactNode;
  tone?: "light" | "dark";
  className?: string;
}

/**
 * Kartu header standar untuk setiap halaman agar ukuran judul, subjudul, badge status,
 * radius, border, dan tata letak tombol kanan seragam di seluruh aplikasi.
 */
export function PageHeaderCard({
  title,
  subtitle,
  icon,
  badges,
  actions,
  tone = "light",
  className = "",
}: PageHeaderCardProps) {
  const isDark = tone === "dark";

  return (
    <div
      className={`rounded-lg border shadow-sm px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 ${
        isDark
          ? "bg-[#0A0E16] border-[#232B38] text-[#E8EEF4]"
          : "bg-white border-wan-line text-wan-ink"
      } ${className}`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
        {icon && (
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              isDark ? "bg-[#161F2E] border border-[#232B38] text-[#2DD4BF]" : "bg-[#0A0E16] text-[#2DD4BF]"
            }`}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              className={`font-display font-bold text-sm sm:text-base leading-tight ${
                isDark ? "text-white" : "text-wan-ink"
              }`}
            >
              {title}
            </h3>
            {badges}
          </div>
          {subtitle && (
            <p className={`text-xs mt-0.5 leading-relaxed ${isDark ? "text-[#9FB0C4]" : "text-wan-slate"}`}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-start sm:justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}
