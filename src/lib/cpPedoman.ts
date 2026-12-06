import type { CapaianPembelajaran } from "../types";

/**
 * Ringkasan dua pedoman resmi Kemendikdasmen yang dipakai database CP aplikasi.
 */
export const CP_PEDOMAN_SUMMARY =
  "Pedoman Database CP: Kep. Kepala BSKAP No. 046/H/KR/2025 (Mapel Umum) & Kep. Kepala BKPDM No. 020 Tahun 2026 (Pendidikan Agama & Budi Pekerti) · serta CP Mandiri Sekolah.";

const REGULATION_SHORT_LABELS: Record<string, string> = {
  "BSKAP-046-2025": "Kep. Kepala BSKAP No. 046/H/KR/2025",
  "BKPDM-020-2026": "Kep. Kepala BKPDM No. 020 Tahun 2026",
  "PENDIS-9941-2025": "Kep. Dirjen Pendis No. 9941 Tahun 2025",
};

/**
 * Mengembalikan label sumber regulasi yang ramah dibaca untuk satu butir CP.
 */
export function formatCpRegulationLabel(
  cp: Pick<CapaianPembelajaran, "is_custom" | "regulation_code" | "regulation_title">
): string {
  if (cp.is_custom) return "CP Mandiri Sekolah";
  if (cp.regulation_code && REGULATION_SHORT_LABELS[cp.regulation_code]) {
    return REGULATION_SHORT_LABELS[cp.regulation_code];
  }
  return cp.regulation_title || cp.regulation_code || "Kurikulum Merdeka SD";
}
