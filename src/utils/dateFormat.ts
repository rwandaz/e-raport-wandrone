const BULAN_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function parseDateSafe(input: string | Date | null | undefined): {
  year: number;
  month: number; // 0-indexed
  day: number;
} | null {
  if (!input) return null;
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return { year: input.getFullYear(), month: input.getMonth(), day: input.getDate() };
  }
  const s = String(input).trim();
  if (!s) return null;

  // Match YYYY-MM-DD directly first to avoid UTC timezone off-by-one shifts
  const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month = Number(isoDateOnly[2]) - 1;
    const day = Number(isoDateOnly[3]);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth(),
    day: parsed.getDate(),
  };
}

/** Format menjadi: "18 Desember 2026" */
export function formatDateId(
  input: string | Date | null | undefined,
  fallback = "-"
): string {
  const d = parseDateSafe(input);
  if (!d) return fallback;
  return `${d.day} ${BULAN_ID[d.month]} ${d.year}`;
}

/** Format menjadi: "18/12/2026" (dd/mm/yyyy) */
export function formatDateShortId(
  input: string | Date | null | undefined,
  fallback = "-"
): string {
  const d = parseDateSafe(input);
  if (!d) return fallback;
  const dd = String(d.day).padStart(2, "0");
  const mm = String(d.month + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.year}`;
}
