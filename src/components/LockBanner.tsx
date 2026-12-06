import { Lock } from "lucide-react";
import type { AcademicYear } from "../types";

interface LockBannerProps {
  activeYear?: AcademicYear | null;
  subjectLabel?: string;
  className?: string;
}

/**
 * Banner peringatan standar ketika semester aktif berstatus terkunci (final locked).
 */
export function LockBanner({
  activeYear,
  subjectLabel = "Perubahan data pada menu ini",
  className = "",
}: LockBannerProps) {
  return (
    <div
      className={`rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center gap-2 font-medium ${className}`}
    >
      <Lock className="w-4 h-4 text-rose-600 shrink-0" />
      <span>
        <strong>Semester Terkunci:</strong> {subjectLabel} dikunci pada{" "}
        {activeYear?.year_label ?? "-"} Semester {activeYear?.semester ?? "-"}. Buka kunci di menu
        Tahun Ajaran bila perlu mengedit.
      </span>
    </div>
  );
}
