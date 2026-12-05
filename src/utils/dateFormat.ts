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

function isValidCalendarDate(year: number, monthIndex: number, day: number): boolean {
  if (year < 1900 || year > 2150 || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(year, monthIndex, day);
  return d.getFullYear() === year && d.getMonth() === monthIndex && d.getDate() === day;
}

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

  // Match YYYY-MM-DD (atau awalan ISO YYYY-MM-DDT...) langsung agar terhindar dari geser zona waktu UTC
  const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month = Number(isoDateOnly[2]) - 1;
    const day = Number(isoDateOnly[3]);
    if (isValidCalendarDate(year, month, day)) {
      return { year, month, day };
    }
    return null;
  }

  // Match format Indonesia DD/MM/YYYY atau DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    const year = Number(dmy[3]);
    if (isValidCalendarDate(year, month, day)) {
      return { year, month, day };
    }
    return null;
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
