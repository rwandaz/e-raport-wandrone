import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export interface LoadingButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  loadingText?: ReactNode;
  icon?: ReactNode;
  spinnerClassName?: string;
}

/**
 * Tombol aksi yang otomatis menonaktifkan klik ganda dan menampilkan
 * animasi loading berputar langsung di dalam tombol saat proses berjalan.
 */
export function LoadingButton({
  loading = false,
  loadingText,
  icon,
  spinnerClassName = "w-3.5 h-3.5 animate-spin shrink-0",
  disabled,
  type = "button",
  className = "",
  children,
  ...rest
}: LoadingButtonProps) {
  return (
    <button
      type={type}
      disabled={Boolean(disabled || loading)}
      aria-busy={loading || undefined}
      className={className}
      {...rest}
    >
      {loading ? <Loader2 className={spinnerClassName} aria-hidden="true" /> : icon}
      {loading && loadingText !== undefined ? loadingText : children}
    </button>
  );
}
