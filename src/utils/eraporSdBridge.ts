import type {
  GradeLevel,
  P5AssessmentRow,
  P5Project,
  Student,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";
import {
  condenseGrammarSafe,
  stripAtpPrefix,
  stripTrailingIncompleteWords,
} from "./tpGenerator";

export const DAPODIK_SD_SUBJECT_DEFAULTS: Record<string, string> = {
  PAI: "100011070",
  PAK: "100021070",
  PAKAT: "100031070",
  PAH: "100041070",
  PAB: "100051070",
  PAKH: "100061070",
  PPKN: "200010000",
  PBP: "200040000",
  BIND: "300110000",
  BING: "300210000",
  MTK: "401000000",
  IPAS: "401900000",
  PJOK: "500010000",
  SBD: "843020100",
  SBD_RUPA: "843020100",
  SBD_MUSIK: "843020200",
  SBD_TARI: "843020300",
  SBD_TEATER: "843020400",
};

export function inferDapodikSubjectCode(
  subject: Pick<Subject, "code" | "name" | "dapodik_code">
): string {
  if (subject.dapodik_code?.trim()) return subject.dapodik_code.trim();
  const code = subject.code.trim().toUpperCase();
  const n = subject.name.trim().toLowerCase();

  // Pisahkan 6 agama berdasarkan nama/kode spesifik agar non-Islam tidak pernah mendapat kode Islam (100011070)
  if (code === "PAK" || n.includes("kristen") || n.includes("protestan")) return "100021070";
  if (code === "PAKAT" || n.includes("katolik")) return "100031070";
  if (code === "PAH" || n.includes("hindu")) return "100041070";
  if (code === "PAB" || n.includes("buddha") || n.includes("budha")) return "100051070";
  if (code === "PAKH" || n.includes("khonghucu") || n.includes("konghucu")) return "100061070";
  if (code === "PAI" || n.includes("agama islam")) return "100011070";

  // Pisahkan 4 cabang seni spesifik sebelum fallback generik SBD
  if (code === "SBD_MUSIK" || n.includes("seni musik")) return "843020200";
  if (code === "SBD_TARI" || n.includes("seni tari")) return "843020300";
  if (code === "SBD_TEATER" || n.includes("seni teater")) return "843020400";
  if (code === "SBD_RUPA" || n.includes("seni rupa")) return "843020100";

  if (DAPODIK_SD_SUBJECT_DEFAULTS[code]) return DAPODIK_SD_SUBJECT_DEFAULTS[code];

  if (n.includes("pancasila") || /\bppkn\b|\bpkn\b/.test(n)) return "200010000";
  if (n.includes("berbasis projek") || code === "PBP") return "200040000";
  if (n.includes("bahasa indonesia") || n.includes("b. indo")) return "300110000";
  if (n.includes("bahasa inggris") || n.includes("b. ing")) return "300210000";
  if (n.includes("matematika")) return "401000000";
  if (n.includes("ipas") || (n.includes("alam") && n.includes("sosial"))) return "401900000";
  if (n.includes("jasmani") || n.includes("pjok") || n.includes("penjas") || n.includes("olahraga")) {
    return "500010000";
  }
  if (n.includes("seni")) return "843020100";
  // Jangan paksa agama generik tanpa keterangan Islam/non-Islam ke kode Islam jika namanya merujuk agama lain
  if (code === "PABP" || n.includes("pendidikan agama dan budi pekerti")) return "100011070";
  return "";
}

/**
 * Menentukan apakah suatu mata pelajaran berlaku untuk agama siswa tertentu.
 * Mapel non-agama selalu true. Mapel agama generik ("Pendidikan Agama dan Budi Pekerti")
 * selalu true agar sekolah yang hanya membuat 1 mapel agama generik tetap tampil.
 */
export function subjectMatchesStudentReligion(
  subject: Pick<Subject, "code" | "name" | "subject_group">,
  studentReligion?: string | null
): boolean {
  const grp = (subject.subject_group || "").trim().toUpperCase();
  const code = subject.code.trim().toUpperCase();
  const name = subject.name.trim().toLowerCase();
  const isReligionSubject =
    grp === "AGAMA" ||
    ["PAI", "PAK", "PAKAT", "PAH", "PAB", "PAKH", "PABP"].includes(code) ||
    name.includes("pendidikan agama") ||
    name.startsWith("agama ");
  if (!isReligionSubject) return true;

  const stuRel = (studentReligion || "").trim().toLowerCase();
  if (!stuRel) return true;

  // Identifikasi agama spesifik pada nama/kode mapel
  const subjRel =
    code === "PAK" || name.includes("kristen") || name.includes("protestan")
      ? "kristen"
      : code === "PAKAT" || name.includes("katolik")
      ? "katolik"
      : code === "PAH" || name.includes("hindu")
      ? "hindu"
      : code === "PAB" || name.includes("buddha") || name.includes("budha")
      ? "buddha"
      : code === "PAKH" || name.includes("khonghucu") || name.includes("konghucu")
      ? "khonghucu"
      : name.includes("islam")
      ? "islam"
      : "generic";

  if (subjRel === "generic") return true;

  const normStuRel =
    stuRel.includes("kristen") || stuRel.includes("protestan")
      ? "kristen"
      : stuRel.includes("katolik")
      ? "katolik"
      : stuRel.includes("hindu")
      ? "hindu"
      : stuRel.includes("buddha") || stuRel.includes("budha")
      ? "buddha"
      : stuRel.includes("khonghucu") || stuRel.includes("konghucu")
      ? "khonghucu"
      : stuRel.includes("islam")
      ? "islam"
      : "";

  if (!normStuRel) return true;
  return subjRel === normStuRel;
}

/**
 * Urutan kanonik mata pelajaran SD Kurikulum Merdeka sesuai struktur Dapodik & e-Rapor SD.
 */
export function getDapodikSubjectRank(
  subject: Pick<Subject, "code" | "name" | "dapodik_code" | "subject_group" | "sort_order">
): number {
  const code = subject.code.trim().toUpperCase();
  const dap = inferDapodikSubjectCode(subject);
  const name = subject.name.trim().toLowerCase();
  const grp = (subject.subject_group || "").trim().toUpperCase();

  if (
    grp === "AGAMA" ||
    dap.startsWith("1000") ||
    ["PAI", "PAK", "PAKAT", "PAH", "PAB", "PAKH", "PABP"].includes(code) ||
    name.includes("pendidikan agama") ||
    name.startsWith("agama")
  ) {
    return 10;
  }
  if (dap === "200010000" || code === "PPKN" || code === "PKN" || name.includes("pancasila")) {
    return 20;
  }
  if (dap === "300110000" || code === "BIND" || name.includes("bahasa indonesia")) {
    return 30;
  }
  if (dap === "401000000" || code === "MTK" || name.includes("matematika")) {
    return 40;
  }
  if (
    dap === "401900000" ||
    code === "IPAS" ||
    (name.includes("alam") && name.includes("sosial"))
  ) {
    return 50;
  }
  if (
    dap === "500010000" ||
    code === "PJOK" ||
    code === "PENJAS" ||
    name.includes("jasmani") ||
    name.includes("olahraga")
  ) {
    return 60;
  }
  if (
    dap.startsWith("84302") ||
    code === "SBD" ||
    code === "SBDP" ||
    code.startsWith("SBD_") ||
    name.includes("seni")
  ) {
    return 70;
  }
  if (dap === "300210000" || code === "BING" || name.includes("bahasa inggris")) {
    return 80;
  }
  if (code === "KKA" || name.includes("koding") || name.includes("kecerdasan artifisial")) {
    return 85;
  }
  if (
    grp === "MUATAN_LOKAL" ||
    code === "MULOK" ||
    name.includes("muatan lokal") ||
    name.includes("bahasa daerah") ||
    name.includes("bahasa sunda") ||
    name.includes("bahasa jawa")
  ) {
    return 90;
  }
  if (dap === "200040000" || code === "PBP" || name.includes("berbasis projek")) {
    return 100;
  }
  if (grp === "PILIHAN") return 110;
  return 95;
}

export function sortSubjectsDapodikOrder<
  T extends Pick<Subject, "code" | "name" | "dapodik_code" | "subject_group" | "sort_order">
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const rankDiff = getDapodikSubjectRank(a) - getDapodikSubjectRank(b);
    if (rankDiff !== 0) return rankDiff;
    const dapA = inferDapodikSubjectCode(a);
    const dapB = inferDapodikSubjectCode(b);
    if (dapA && dapB && dapA !== dapB) return dapA.localeCompare(dapB);
    if (a.sort_order !== b.sort_order) return (a.sort_order || 999) - (b.sort_order || 999);
    return a.name.localeCompare(b.name, "id");
  });
}

export function condenseForEraporTp(desc: string, maxLen = 100): string {
  // Hapus awalan "Peserta didik mampu ..." agar format TP sesuai frasa kompetensi e-Rapor SD
  const withoutAtp = stripAtpPrefix(desc);
  const clean = stripTrailingIncompleteWords(withoutAtp.trim().replace(/\s+/g, " "));
  if (clean.length <= maxLen) return clean;
  const shortened = stripTrailingIncompleteWords(condenseGrammarSafe(clean, maxLen));
  if (shortened.length <= maxLen) return shortened;
  const hardSlice = shortened.slice(0, maxLen + 1);
  const spaceBreak = hardSlice.lastIndexOf(" ");
  const trimmed = spaceBreak > 20 ? hardSlice.slice(0, spaceBreak) : shortened.slice(0, maxLen);
  return stripTrailingIncompleteWords(trimmed);
}

/** Normalisasi NISN ke 10 digit (menjaga nol depan seperti 014xxxxxxx dan membuang akhiran desimal .0 dari Excel) */
export function normalizeNisn(raw: string | null | undefined): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/\.0+$/, "");
  const digits = cleaned.replace(/[^0-9]/g, "");
  if (!digits || /^0+$/.test(digits) || digits.length < 7) return "";
  return digits.length <= 10 ? digits.padStart(10, "0") : digits;
}

/** Normalisasi nama siswa (mendukung petik lengkung Dapodik ’‘ & tanda hubung) */
export function normalizeStudentName(name: string | null | undefined): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[.,'`’‘-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Mencegah formula injection (=, +, -, @) pada teks bebas di sel Excel */
export function sanitizeExcelText(text: string): string {
  const t = String(text ?? "");
  if (t.trim() === "-") return t;
  if (/^\s*[=+\-@\t\r\n]/.test(t)) return `'${t}`;
  return t;
}

/** Mengubah enum status kenaikan kelas DB ke label resmi Bahasa Indonesia */
export function formatPromotionLabel(
  status?: string | null,
  nextGradeLabel?: string | null
): string {
  const code = (status || "").trim().toUpperCase();
  if (!code) return "";
  const next = (nextGradeLabel || "").trim();
  if (code === "NAIK_KELAS") {
    return next ? `Naik ke ${next}` : "Naik Kelas";
  }
  if (code === "TINGGAL_KELAS") {
    return next ? `Tinggal di ${next}` : "Tinggal Kelas";
  }
  if (code === "LULUS") return "Lulus";
  if (code === "TIDAK_LULUS") return "Tidak Lulus";
  return status || "";
}

/** Normalisasi predikat ekstrakurikuler e-Rapor SD (angka 1-4 / huruf A-D / SB-K / case) ke 4 nilai standar DB */
export function normalizeEkskulPredicate(
  raw: string | null | undefined
): "Sangat Baik" | "Baik" | "Cukup" | "Kurang" | null {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return null;
  if (s === "4" || s === "sangat baik" || s === "sb" || s === "a" || s === "amat baik") {
    return "Sangat Baik";
  }
  if (s === "3" || s === "baik" || s === "b") return "Baik";
  if (s === "2" || s === "cukup" || s === "c") return "Cukup";
  if (s === "1" || s === "kurang" || s === "k" || s === "d") return "Kurang";
  if (s.includes("sangat baik") || s.includes("amat baik")) return "Sangat Baik";
  if (s.includes("kurang")) return "Kurang";
  if (s.includes("cukup")) return "Cukup";
  if (s.includes("baik")) return "Baik";
  return null;
}

/** Konversi predikat ekstrakurikuler WanDrone/teks ke kode angka wajib template Excel e-Rapor SD (1..4). */
export function ekskulPredicateToEraporCode(
  raw: string | null | undefined
): "" | "1" | "2" | "3" | "4" {
  const norm = normalizeEkskulPredicate(raw);
  if (norm === "Sangat Baik") return "4";
  if (norm === "Baik") return "3";
  if (norm === "Cukup") return "2";
  if (norm === "Kurang") return "1";
  return "";
}

const EKSKUL_ALIAS_GROUPS: string[][] = [
  ["pramuka", "kepramukaan", "pendidikan kepramukaan", "ekskul pramuka"],
  ["pmr", "palang merah remaja"],
  ["uks", "usaha kesehatan sekolah", "dokter kecil"],
  ["drumband", "drum band", "marching band"],
  ["btq", "baca tulis al quran", "baca tulis alquran", "bta"],
  ["tahfidz", "tahfiz", "tahfidz quran", "tahfidzul quran"],
  ["futsal"],
  ["sepak bola", "sepakbola"],
  ["pencak silat", "silat"],
  ["karate"],
  ["taekwondo"],
  ["tari", "seni tari", "menari"],
  ["lukis", "seni lukis", "menggambar"],
  ["kaligrafi"],
  ["hadroh", "hadrah", "rebana", "marawis", "qasidah"],
];

export function matchEkskulName(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeStudentName(a).replace(/^ekskul\s+|^ekstrakurikuler\s+/, "").trim();
  const nb = normalizeStudentName(b).replace(/^ekskul\s+|^ekstrakurikuler\s+/, "").trim();
  if (!na || !nb) return false;
  if (na === nb) return true;

  for (const grp of EKSKUL_ALIAS_GROUPS) {
    const hitA = grp.some((al) => na === al || na.includes(al));
    const hitB = grp.some((al) => nb === al || nb.includes(al));
    if (hitA && hitB) return true;
  }

  // Fallback overlap kata (min 1 kata kunci >= 3 huruf)
  const tokA = new Set(na.split(" ").filter((w) => w.length >= 3));
  const tokB = new Set(nb.split(" ").filter((w) => w.length >= 3));
  if (tokA.size > 0 && tokB.size > 0) {
    let common = 0;
    tokA.forEach((w) => {
      if (tokB.has(w)) common++;
    });
    if (common / Math.min(tokA.size, tokB.size) >= 0.75) return true;
  }
  return false;
}

export function cellText(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return "";
    // ExcelJS membangun Date pada UTC midnight; pakai UTC parts agar tidak mundur 1 hari di WIB
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const d = String(val.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "";
    // Hindari notasi ilmiah untuk bilangan bulat panjang (NIK 16 digit / NISN)
    if (Number.isInteger(val) && Math.abs(val) >= 1e9 && Math.abs(val) <= Number.MAX_SAFE_INTEGER) {
      return val.toFixed(0);
    }
    return String(val).trim();
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("result" in obj && obj.result !== undefined) return cellText(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => String((part as { text?: unknown }).text ?? ""))
        .join("")
        .trim();
    }
    if ("text" in obj && obj.text !== undefined) return String(obj.text).trim();
  }
  return String(val).trim();
}

const INDONESIAN_MONTHS: Record<string, string> = {
  jan: "01",
  januari: "01",
  feb: "02",
  februari: "02",
  peb: "02",
  mar: "03",
  maret: "03",
  apr: "04",
  april: "04",
  mei: "05",
  may: "05",
  jun: "06",
  juni: "06",
  jul: "07",
  juli: "07",
  agu: "08",
  agt: "08",
  agust: "08",
  agustus: "08",
  aug: "08",
  sep: "09",
  sept: "09",
  september: "09",
  okt: "10",
  oktober: "10",
  oct: "10",
  nov: "11",
  nop: "11",
  november: "11",
  nopember: "11",
  des: "12",
  desember: "12",
  dec: "12",
};

function isValidIsoCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2150 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseFlexibleDateToIso(raw: string | null | undefined): string | undefined {
  const txt = String(raw || "").replace(/\s+/g, " ").trim();
  if (!txt) return undefined;

  // Format ISO YYYY-MM-DD
  const iso = txt.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidIsoCalendarDate(y, m, d)) {
      return `${iso[1]}-${iso[2]}-${iso[3]}`;
    }
    return undefined;
  }

  // Serial angka tanggal Excel (mis. 42504 -> 2016-05-14)
  if (/^\d{5}(?:\.\d+)?$/.test(txt)) {
    const serial = Math.floor(Number(txt));
    if (serial >= 25000 && serial <= 65000) {
      const utcMs = (serial - 25569) * 86400 * 1000;
      const dt = new Date(utcMs);
      if (!Number.isNaN(dt.getTime())) {
        const y = dt.getUTCFullYear();
        const m = dt.getUTCMonth() + 1;
        const d = dt.getUTCDate();
        if (isValidIsoCalendarDate(y, m, d)) {
          return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        }
      }
    }
  }

  // Abaikan stempel waktu opsional di akhir (mis. "12/08/2015 00:00:00")
  const datePart = txt.replace(/\s+\d{1,2}:\d{2}(?::\d{2})?$/, "").trim();

  const dmy = datePart.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (isValidIsoCalendarDate(y, m, d)) {
      return `${dmy[3]}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return undefined;
  }

  const ENGLISH_MONTHS: Record<string, string> = {
    january: "01", jan: "01",
    february: "02", feb: "02",
    march: "03", mar: "03",
    april: "04", apr: "04",
    may: "05",
    june: "06", jun: "06",
    july: "07", jul: "07",
    august: "08", aug: "08",
    september: "09", sep: "09", sept: "09",
    october: "10", oct: "10",
    november: "11", nov: "11",
    december: "12", dec: "12",
  };

  // Mendukung "12 Agustus 2015", "12 Agt. 2015", "12-Agu-2015", maupun bulan Inggris
  const idMatch = datePart.match(/^(\d{1,2})[\s\-]+([A-Za-z]+\.?)[\s\-]+(\d{4})$/);
  if (idMatch) {
    const monthKey = idMatch[2].replace(/\.$/, "").toLowerCase();
    const mm = INDONESIAN_MONTHS[monthKey] ?? ENGLISH_MONTHS[monthKey];
    const d = Number(idMatch[1]);
    const y = Number(idMatch[3]);
    if (mm && isValidIsoCalendarDate(y, Number(mm), d)) {
      return `${idMatch[3]}-${mm}-${String(d).padStart(2, "0")}`;
    }
  }

  return undefined;
}

export function parseTtlField(ttlRaw: string | null | undefined): {
  birth_place?: string;
  birth_date?: string;
} {
  const txt = String(ttlRaw || "").replace(/\s+/g, " ").trim();
  if (!txt) return {};

  const directDate = parseFlexibleDateToIso(txt);
  if (directDate) return { birth_date: directDate };

  // Utamakan koma sebagai pemisah "Tempat, Tanggal"
  const commaMatch = txt.match(/^([^,]+?)\s*,\s*(.+)$/);
  if (commaMatch) {
    const place = commaMatch[1].trim() || undefined;
    const dateIso = parseFlexibleDateToIso(commaMatch[2].trim());
    return { birth_place: place, birth_date: dateIso };
  }

  // Tangani format tanpa koma: "Bandung 14/05/2016" atau "Bandung 14 Mei 2016"
  const trailingDateMatch = txt.match(
    /^(.+?)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}|\d{1,2}[\s\-]+[A-Za-z]+[\s\-]+\d{4})$/
  );
  if (trailingDateMatch) {
    const place = trailingDateMatch[1].replace(/[,\/\-]+$/, "").trim() || undefined;
    const dateIso = parseFlexibleDateToIso(trailingDateMatch[2].trim());
    if (dateIso) return { birth_place: place, birth_date: dateIso };
  }

  return { birth_place: txt };
}

function similarityScore(a: string, b: string): number {
  const ca = condenseForEraporTp(a, 100);
  const cb = condenseForEraporTp(b, 100);
  const wordsA = new Set(
    normalizeStudentName(ca)
      .split(" ")
      .filter((w) => w.length >= 2)
  );
  const wordsB = new Set(
    normalizeStudentName(cb)
      .split(" ")
      .filter((w) => w.length >= 2)
  );
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let hits = 0;
  wordsA.forEach((w) => {
    if (wordsB.has(w)) hits++;
  });
  const jaccardLike = hits / Math.max(wordsA.size, wordsB.size);
  const minSize = Math.min(wordsA.size, wordsB.size);
  const containment = hits / minSize;
  return hits >= 2 || (minSize === 1 && hits === 1)
    ? Math.max(jaccardLike, 0.85 * containment)
    : jaccardLike;
}

/**
 * Menghasilkan file Excel format Import TP resmi e-Rapor SD (f_tp_*.xlsx).
 * Jika templateBuffer diunggah, menyuntik langsung ke baris 4.. sambil mempertahankan metadata asli.
 */
export async function buildEraporTpExcel(params: {
  subject: Subject;
  tps: TujuanPembelajaran[];
  activeGrade: GradeLevel;
  templateBuffer?: ArrayBuffer | null;
  overrideDapodikCode?: string | null;
}): Promise<{
  buffer: ArrayBuffer;
  fileName: string;
  exportedCount: number;
  truncatedCount: number;
  droppedCount: number;
}> {
  const ExcelJS = (await import("exceljs")).default;
  let wb = new ExcelJS.Workbook();

  const sortedTps = [...params.tps].sort((a, b) => {
    if (a.target_semester !== b.target_semester) return a.target_semester - b.target_semester;
    return a.tp_code.localeCompare(b.tp_code, "id", { numeric: true });
  });

  const droppedCount = Math.max(0, sortedTps.length - 100);
  let truncatedCount = 0;
  const prepared = sortedTps.slice(0, 100).map((tp) => {
    const rawNoAtp = tp.description
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(?:tujuan\s+pembelajaran|tp)\s*\d*\s*[:.\-]\s*/i, "");
    const condensed = condenseForEraporTp(tp.description);
    let text = sanitizeExcelText(condensed);
    if (text.length > 100) {
      // Jaga total panjang <= 100 karakter setelah prefiks anti-formula "'" ditambahkan
      text = sanitizeExcelText(condenseForEraporTp(tp.description, 99)).slice(0, 100);
    }
    if (rawNoAtp.length > 100 && text.replace(/^'/, "").length < rawNoAtp.length) {
      truncatedCount++;
    }
    return {
      tingkat: params.activeGrade.grade_number,
      fase: params.activeGrade.phase_code,
      semester: tp.target_semester,
      text,
    };
  });

  const effectiveDapodikCode =
    params.overrideDapodikCode?.trim() || inferDapodikSubjectCode(params.subject);
  const effDigits = effectiveDapodikCode.replace(/[^0-9]/g, "");
  let wroteFromTemplate = false;

  if (params.templateBuffer) {
    await wb.xlsx.load(params.templateBuffer);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Sheet Worksheet pada template E-Raport Dapodik tidak ditemukan.");

    const tplCode = cellText(ws.getCell("C2").value).replace(/[^0-9]/g, "");
    const subjCodeUpper = params.subject.code.trim().toUpperCase();
    const isCompatSbd =
      (subjCodeUpper === "SBD" || subjCodeUpper === "SBDP") &&
      tplCode.startsWith("843020") &&
      effDigits.startsWith("843020");
    const hasConflict =
      tplCode.length >= 7 &&
      effDigits.length >= 7 &&
      tplCode !== effDigits &&
      !isCompatSbd;

    if (hasConflict) {
      throw new Error(
        `Template f_tp.xlsx yang dimuat berkode mapel Dapodik ${tplCode}, tidak cocok dengan ${params.subject.name} (${effDigits}).`
      );
    }
    const maxRows = Math.max(103, ws.rowCount, 3 + prepared.length);
    for (let i = 0; i < prepared.length; i++) {
      const r = 4 + i;
      const item = prepared[i];
      ws.getCell(r, 1).value = i + 1;
      ws.getCell(r, 2).value = item.tingkat;
      ws.getCell(r, 3).value = item.fase;
      ws.getCell(r, 4).value = item.semester;
      ws.getCell(r, 5).value = item.text;
    }
    for (let r = 4 + prepared.length; r <= maxRows; r++) {
      if (r > 103) ws.getCell(r, 1).value = null;
      ws.getCell(r, 2).value = null;
      ws.getCell(r, 3).value = null;
      ws.getCell(r, 4).value = null;
      ws.getCell(r, 5).value = null;
    }
    wroteFromTemplate = true;
  }

  if (!wroteFromTemplate) {
    if (!effectiveDapodikCode) {
      throw new Error(
        `Kode Mata Pelajaran Dapodik untuk "${params.subject.name}" belum tersedia. Atur Kode Dapodik mapel ini atau muat template f_tp_*.xlsx asli dari E-Raport Dapodik.`
      );
    }
    const ws = wb.addWorksheet("Worksheet");
    const dapodikCode = effectiveDapodikCode;
    const blackThinBorder = {
      top: { style: "thin" as const, color: { argb: "FF000000" } },
      left: { style: "thin" as const, color: { argb: "FF000000" } },
      bottom: { style: "thin" as const, color: { argb: "FF000000" } },
      right: { style: "thin" as const, color: { argb: "FF000000" } },
    };

    ws.getCell("A1").value = `FORMAT IMPORT TP  ${params.subject.name.toUpperCase()}  , JENJANG SD`;
    ws.getCell("A1").font = { name: "Calibri", bold: true, size: 13, color: { argb: "FF000000" } };
    if (dapodikCode) {
      const numCode = Number(dapodikCode);
      ws.getCell("C2").value =
        !dapodikCode.startsWith("0") && Number.isSafeInteger(numCode) ? numCode : dapodikCode;
      ws.getCell("C2").font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
    }
    ws.getCell("D2").value = "SD";
    ws.getCell("D2").font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };

    const headerRow = ws.getRow(3);
    const headers = [
      "NO",
      "TINGKAT",
      "FASE",
      "SEMESTER",
      "TUJUAN PEMBELAJARAN (Maximal 100 Karakter)",
    ];
    headerRow.height = 30;
    headers.forEach((h, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: "Calibri", bold: true, size: 12, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F81BD" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: false };
      cell.border = blackThinBorder;
    });

    for (let i = 0; i < 100; i++) {
      const r = 4 + i;
      const item = prepared[i];
      const row = ws.getRow(r);
      row.height = 22;
      row.getCell(1).value = i + 1;
      row.getCell(2).value = item ? item.tingkat : null;
      row.getCell(3).value = item ? item.fase : null;
      row.getCell(4).value = item ? item.semester : null;
      row.getCell(5).value = item ? item.text : null;

      for (let c = 1; c <= 5; c++) {
        const cell = row.getCell(c);
        cell.font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
        cell.border = blackThinBorder;
        cell.alignment =
          c === 5
            ? { vertical: "top", wrapText: true }
            : { vertical: "top", horizontal: "center", wrapText: true };
      }

      row.getCell(2).dataValidation = { type: "list", allowBlank: true, formulae: ['"1,2,3,4,5,6"'] };
      row.getCell(3).dataValidation = { type: "list", allowBlank: true, formulae: ['"A,B,C"'] };
      row.getCell(4).dataValidation = { type: "list", allowBlank: true, formulae: ['"1,2"'] };
      row.getCell(5).dataValidation = {
        type: "custom",
        allowBlank: true,
        formulae: [`LEN(E${r})<=100`],
        showErrorMessage: true,
        errorStyle: "stop",
        errorTitle: "Input Terlalu Panjang",
        error: "Isi tidak boleh lebih dari 100 karakter.",
      };
    }

    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 12;
    ws.getColumn(3).width = 12;
    ws.getColumn(4).width = 12;
    ws.getColumn(5).width = 100;
  }

  const out = await wb.xlsx.writeBuffer();
  const safeName = params.subject.name.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  return {
    buffer: out as ArrayBuffer,
    fileName: `f_tp__${safeName}_.xlsx`,
    exportedCount: prepared.length,
    truncatedCount,
    droppedCount,
  };
}

export async function parseEraporTpTemplateMeta(buffer: ArrayBuffer): Promise<{
  dapodikSubjectCode: string;
  levelText: string;
}> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada template TP tidak ditemukan.");
  const a3 = cellText(ws.getCell("A3").value).toUpperCase();
  const e3 = cellText(ws.getCell("E3").value).toUpperCase();
  if (a3 !== "NO" || !e3.includes("TUJUAN")) {
    throw new Error(
      "File yang diunggah bukan template Format Import TP E-Raport Dapodik (f_tp_*.xlsx)."
    );
  }
  return {
    dapodikSubjectCode: cellText(ws.getCell("C2").value).replace(/[^0-9]/g, ""),
    levelText: cellText(ws.getCell("D2").value).toUpperCase(),
  };
}

export interface ParsedEraporTpCol {
  colIndex: number; // 1-based column (H=8, ...)
  colLetter: string;
  tpUuid: string;
  tpText: string;
  tpCode: string;
}

export interface ParsedEraporNilaiStudent {
  rowIndex: number;
  no: number;
  nisn: string;
  studentName: string;
  existingScore: number | null;
  existingTpStatuses: Record<number, "" | "T" | "R">;
  existingHighestDescription?: string | null;
  existingLowestDescription?: string | null;
  existingDescription?: string | null;
}

export interface ParsedEraporNilaiTemplate {
  title: string;
  lastRow: number;
  rombelId: string;
  dapodikSubjectCode: string;
  hasStudentUuids?: boolean;
  tpColumns: ParsedEraporTpCol[];
  students: ParsedEraporNilaiStudent[];
}

export function validateEraporNilaiTemplateCompatibility(
  parsed: ParsedEraporNilaiTemplate
): { ok: boolean; reason?: string } {
  if (!parsed.rombelId.trim()) {
    return {
      ok: false,
      reason:
        "Template f_nilai_*.xlsx tidak memiliki ID Rombel/Pembelajaran asli dari server E-Raport Dapodik.",
    };
  }
  if (parsed.students.length === 0 || parsed.hasStudentUuids !== true) {
    return {
      ok: false,
      reason:
        "Template f_nilai_*.xlsx tidak memiliki UUID peserta didik (anggota_rombel_id / peserta_didik_id) dari E-Raport Dapodik.",
    };
  }
  if (parsed.tpColumns.length < 2) {
    return {
      ok: false,
      reason:
        "Template f_nilai_*.xlsx memiliki kurang dari 2 TP. Pastikan TP sudah di-import ke menu Tujuan Pembelajaran → Import TP di E-Raport Dapodik lalu unduh ulang template Nilai.",
    };
  }
  if (parsed.tpColumns.some((c) => !c.tpUuid.trim())) {
    return {
      ok: false,
      reason:
        "Kolom TP pada template f_nilai_*.xlsx belum membawa UUID TP asli dari E-Raport Dapodik.",
    };
  }
  return { ok: true };
}

export interface MatchedEraporNilaiRow {
  rowIndex: number;
  no: number;
  nisn: string;
  eraporName: string;
  matchedBy: "NISN" | "NAMA" | "TIDAK_COCOK";
  score: number | null;
  tpStatuses: Record<number, "" | "T" | "R">;
  validStatus: "Valid" | "Tidak Valid" | "Kosong";
  highestDescription?: string | null;
  lowestDescription?: string | null;
  description?: string | null;
}

function colNumberToLetter(col: number): string {
  let s = "";
  let c = col;
  while (c > 0) {
    const mod = (c - 1) % 26;
    s = String.fromCharCode(65 + mod) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s;
}

export function evaluateEraporValidation(
  score: number | null,
  tpStatuses: Record<number, "" | "T" | "R">,
  tpColCount: number
): "Valid" | "Tidak Valid" | "Kosong" {
  if (score === null || Number.isNaN(score) || score < 0 || score > 100) return "Kosong";
  const vals = Object.values(tpStatuses);
  const tr = vals.filter((v) => v === "R").length;
  const op = vals.filter((v) => v === "T").length;
  if (score === 100) {
    if (tpColCount === 1) return "Tidak Valid";
    return tr === 0 && (tpColCount === 0 || op > 0) ? "Valid" : "Tidak Valid";
  }
  if (tpColCount === 0) return "Valid";
  // Aturan wajib: tidak boleh hanya 1 TP yang terinput (minimal 2 TP agar bisa mengisi T & R)
  if (tpColCount === 1) return "Tidak Valid";
  return tr > 0 && op > 0 ? "Valid" : "Tidak Valid";
}

export async function parseEraporNilaiTemplate(
  buffer: ArrayBuffer
): Promise<ParsedEraporNilaiTemplate> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada template nilai tidak ditemukan.");

  const title = cellText(ws.getCell("A1").value);
  const endColNum = Number(cellText(ws.getCell("B1").value)) || 15;
  const rawLastRow = Number(ws.getCell("B2").value) || 0;
  const rombelId = cellText(ws.getCell("C2").value);
  const dapodikSubjectCode = cellText(ws.getCell("D2").value);

  const h3 = cellText(ws.getCell("A3").value).toUpperCase();
  const f3 = cellText(ws.getCell("F3").value).toUpperCase();
  if (h3 !== "NO" || !f3.includes("NAMA")) {
    throw new Error(
      "File yang diunggah bukan template Format Import Nilai Rapor E-Raport Dapodik (f_nilai_*.xlsx)."
    );
  }

  let tpEndCol = 7;
  for (let c = 8; c <= Math.max(endColNum, ws.columnCount); c++) {
    const headerVal = cellText(ws.getCell(3, c).value).toUpperCase();
    const subHeaderVal = cellText(ws.getCell(6, c).value).toUpperCase();
    if (headerVal === "VALIDASI" || subHeaderVal === "TR" || subHeaderVal === "OP") {
      break;
    }
    const uuid = cellText(ws.getCell(4, c).value);
    const tpText = cellText(ws.getCell(5, c).value);
    if (uuid || tpText) tpEndCol = c;
  }

  const tpColumns: ParsedEraporTpCol[] = [];
  for (let c = 8; c <= tpEndCol; c++) {
    const tpUuid = cellText(ws.getCell(4, c).value);
    const tpText = cellText(ws.getCell(5, c).value);
    const tpCode = cellText(ws.getCell(6, c).value);
    if (!tpUuid && !tpText && !tpCode) continue;
    tpColumns.push({
      colIndex: c,
      colLetter: colNumberToLetter(c),
      tpUuid,
      tpText,
      tpCode,
    });
  }

  const students: ParsedEraporNilaiStudent[] = [];
  let hasStudentUuids = true;
  const probeLimit = rawLastRow > 6 ? rawLastRow : ws.rowCount;
  for (let r = 7; r <= probeLimit; r++) {
    const noRaw = cellText(ws.getCell(r, 1).value);
    const anggotaRombelUuid = cellText(ws.getCell(r, 2).value);
    const pesertaDidikUuid = cellText(ws.getCell(r, 3).value);
    const name = cellText(ws.getCell(r, 6).value);
    const rawNisn = cellText(ws.getCell(r, 5).value);
    const nisn = normalizeNisn(rawNisn) || rawNisn.replace(/[^0-9]/g, "");
    if (name.toUpperCase().startsWith("KETERANGAN")) break;
    if (!name) continue;
    if (!anggotaRombelUuid || !pesertaDidikUuid) {
      hasStudentUuids = false;
    }

    const gVal = cellText(ws.getCell(r, 7).value).replace(",", ".");
    const parsedScore = gVal !== "" && !Number.isNaN(Number(gVal)) ? Number(gVal) : null;
    const statuses: Record<number, "" | "T" | "R"> = {};
    for (const col of tpColumns) {
      const v = cellText(ws.getCell(r, col.colIndex).value).toUpperCase();
      statuses[col.colIndex] = v === "T" || v === "R" ? v : "";
    }
    students.push({
      rowIndex: r,
      no: Number(noRaw) || students.length + 1,
      nisn,
      studentName: name,
      existingScore: parsedScore,
      existingTpStatuses: statuses,
    });
  }

  return {
    title,
    lastRow: students.length > 0 ? students[students.length - 1].rowIndex : rawLastRow,
    rombelId,
    dapodikSubjectCode,
    hasStudentUuids: students.length > 0 && hasStudentUuids,
    tpColumns,
    students,
  };
}

export function matchAndFillEraporNilai(params: {
  parsed: ParsedEraporNilaiTemplate;
  gradeRows: SubjectGradeRow[];
  tps: TujuanPembelajaran[];
  preserveRawTpFlags?: boolean;
}): MatchedEraporNilaiRow[] {
  const byNisn = new Map<string, SubjectGradeRow>();
  const byNameMulti = new Map<string, SubjectGradeRow[]>();
  for (const gr of params.gradeRows) {
    const normNisn = normalizeNisn(gr.nisn);
    if (normNisn) byNisn.set(normNisn, gr);
    const normName = normalizeStudentName(gr.student_name);
    if (normName) {
      const arr = byNameMulti.get(normName) ?? [];
      arr.push(gr);
      byNameMulti.set(normName, arr);
    }
  }

  const tpTextById = new Map(params.tps.map((t) => [t.id, t.description]));

  return params.parsed.students.map((st) => {
    let matched: SubjectGradeRow | undefined;
    let matchedBy: MatchedEraporNilaiRow["matchedBy"] = "TIDAK_COCOK";

    const stNisn = normalizeNisn(st.nisn);
    if (stNisn && byNisn.has(stNisn)) {
      matched = byNisn.get(stNisn);
      matchedBy = "NISN";
    } else {
      const candidates = byNameMulti.get(normalizeStudentName(st.studentName)) ?? [];
      // Hanya cocokkan berdasarkan nama jika unik dan tidak ada konflik NISN yang berbeda
      if (candidates.length === 1) {
        const candNisn = normalizeNisn(candidates[0].nisn);
        if (!stNisn || !candNisn || stNisn === candNisn) {
          matched = candidates[0];
          matchedBy = "NAMA";
        }
      }
    }

    const rawScore = matched?.final_score ?? null;
    const score =
      rawScore !== null && !Number.isNaN(rawScore)
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : null;

    const tpStatuses: Record<number, "" | "T" | "R"> = {};
    params.parsed.tpColumns.forEach((c) => {
      tpStatuses[c.colIndex] = "";
    });

    const cols = params.parsed.tpColumns;
    if (score !== null && cols.length > 0 && matched) {
      const optIds =
        matched.optimal_tp_ids.length > 0
          ? matched.optimal_tp_ids
          : matched.highest_tp_id
          ? [matched.highest_tp_id]
          : [];
      const impIds =
        matched.improvement_tp_ids.length > 0
          ? matched.improvement_tp_ids
          : matched.lowest_tp_id
          ? [matched.lowest_tp_id]
          : [];

      const findBestColForSingleTp = (
        tpId: string,
        excludeCols: Set<number>,
        minSim = 0.25
      ): number | null => {
        // Prioritaskan kecocokan UUID TP persis dari web e-Rapor sebelum fallback teks
        for (const col of cols) {
          if (excludeCols.has(col.colIndex)) continue;
          const colUuid = (col as { tpUuid?: string }).tpUuid;
          if (colUuid && colUuid === tpId) {
            return col.colIndex;
          }
        }
        const text = tpTextById.get(tpId);
        if (!text) return null;
        let bestCol: number | null = null;
        let bestScore = minSim;
        for (const col of cols) {
          if (excludeCols.has(col.colIndex)) continue;
          const sim = similarityScore(text, col.tpText);
          if (sim > bestScore) {
            bestScore = sim;
            bestCol = col.colIndex;
          }
        }
        return bestCol;
      };

      const used = new Set<number>();
      for (const id of optIds) {
        const hitCol = findBestColForSingleTp(id, used, 0.28);
        if (hitCol !== null) {
          tpStatuses[hitCol] = "T";
          used.add(hitCol);
        }
      }

      if (score === 100) {
        // Nilai 100 terlarang memiliki R, minimal 1 T (hanya disintesis bila bukan mode preserveRawTpFlags)
        if (!params.preserveRawTpFlags && used.size === 0) {
          tpStatuses[cols[0].colIndex] = "T";
        }
      } else {
        // Petakan SEMUA improvement_tp_ids (bukan hanya 1!)
        let assignedRCount = 0;
        for (const id of impIds) {
          const hitCol = findBestColForSingleTp(id, used, 0.22);
          if (hitCol !== null) {
            tpStatuses[hitCol] = "R";
            used.add(hitCol);
            assignedRCount++;
          }
        }

        if (!params.preserveRawTpFlags && cols.length >= 2) {
          if (assignedRCount === 0) {
            const unused = cols.find((c) => !used.has(c.colIndex));
            if (unused) {
              tpStatuses[unused.colIndex] = "R";
              used.add(unused.colIndex);
            } else {
              // Hanya ubah "T" terakhir ke "R" jika minimal masih tersisa 1 "T"
              const tCols = cols.filter((c) => tpStatuses[c.colIndex] === "T");
              if (tCols.length >= 2) {
                tpStatuses[tCols[tCols.length - 1].colIndex] = "R";
              }
            }
          }

          const hasT = Object.values(tpStatuses).some((v) => v === "T");
          if (!hasT) {
            const unused = cols.find((c) => !used.has(c.colIndex));
            const firstNonR = unused ?? cols.find((c) => tpStatuses[c.colIndex] !== "R");
            if (firstNonR) {
              tpStatuses[firstNonR.colIndex] = "T";
              used.add(firstNonR.colIndex);
            }
          }
        }
      }
    }

    return {
      rowIndex: st.rowIndex,
      no: st.no,
      nisn: st.nisn,
      eraporName: st.studentName,
      matchedBy,
      score,
      tpStatuses,
      validStatus: evaluateEraporValidation(score, tpStatuses, cols.length),
    };
  });
}

export async function injectEraporNilaiExcel(params: {
  templateBuffer: ArrayBuffer;
  rows: MatchedEraporNilaiRow[];
  tpColumns: ParsedEraporTpCol[];
}): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(params.templateBuffer);
  wb.calcProperties.fullCalcOnLoad = true;
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada template nilai tidak ditemukan.");

  // Temukan kolom TR, OP, dan VALIDASI (jika ada formula bawaan template) agar cache result ikut diperbarui
  let trColIdx = 0;
  let opColIdx = 0;
  let validColIdx = 0;
  let descColIdx = 0;
  const lastTpCol =
    params.tpColumns.length > 0 ? params.tpColumns[params.tpColumns.length - 1].colIndex : 7;
  for (let c = lastTpCol + 1; c <= Math.min(ws.columnCount + 5, lastTpCol + 12); c++) {
    const h3 = cellText(ws.getCell(3, c).value).toUpperCase();
    const h6 = cellText(ws.getCell(6, c).value).toUpperCase();
    if (h6 === "TR") trColIdx = c;
    else if (h6 === "OP") opColIdx = c;
    else if (h3 === "VALIDASI" || h6 === "VALIDASI") validColIdx = c;
    else if (
      !descColIdx &&
      (/DESKRIPSI|CAPAIAN|KETERANGAN/.test(h3) || /DESKRIPSI|CAPAIAN|KETERANGAN/.test(h6)) &&
      !/VALIDASI/.test(h3)
    ) {
      descColIdx = c;
    }
  }

  for (const row of params.rows) {
    ws.getCell(row.rowIndex, 7).value = row.score !== null ? row.score : null;
    let tCount = 0;
    let rCount = 0;
    for (const col of params.tpColumns) {
      const flag = row.tpStatuses[col.colIndex];
      ws.getCell(row.rowIndex, col.colIndex).value = flag || null;
      if (flag === "T") tCount++;
      if (flag === "R") rCount++;
    }
    if (descColIdx && typeof row.description === "string") {
      ws.getCell(row.rowIndex, descColIdx).value = row.description ? sanitizeExcelText(row.description) : null;
    }

    const updateFormulaCache = (colIdx: number, newResult: string | number) => {
      if (!colIdx) return;
      const cell = ws.getCell(row.rowIndex, colIdx);
      const val = cell.value;
      if (val && typeof val === "object" && ("formula" in val || "sharedFormula" in val)) {
        cell.value = {
          ...(val as unknown as Record<string, unknown>),
          result: newResult,
        } as typeof cell.value;
      }
    };

    const computedStatus = evaluateEraporValidation(
      row.score,
      row.tpStatuses,
      params.tpColumns.length
    );
    updateFormulaCache(trColIdx, rCount);
    updateFormulaCache(opColIdx, tCount);
    updateFormulaCache(validColIdx, computedStatus);
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export function buildSyntheticParsedNilaiTemplate(params: {
  subject: Subject;
  className: string;
  gradeNumber?: number;
  semester?: number;
  gradeRows: SubjectGradeRow[];
  tps: TujuanPembelajaran[];
}): ParsedEraporNilaiTemplate {
  const sortedTps = [...params.tps].sort((a, b) => {
    if (a.target_semester !== b.target_semester) return a.target_semester - b.target_semester;
    return a.tp_code.localeCompare(b.tp_code, "id", { numeric: true });
  });

  const tpColumns: ParsedEraporTpCol[] = sortedTps.map((tp, i) => {
    const colIndex = 8 + i;
    const fallbackCode = `TP.${params.gradeNumber ?? ""}${tp.target_semester ?? params.semester ?? 1}${i + 1}`;
    return {
      colIndex,
      colLetter: colNumberToLetter(colIndex),
      tpUuid: tp.id,
      tpText: condenseForEraporTp(tp.description),
      tpCode: tp.tp_code?.trim() || fallbackCode,
    };
  });

  const students: ParsedEraporNilaiStudent[] = params.gradeRows.map((gr, idx) => ({
    rowIndex: 7 + idx,
    no: gr.attendance_number ?? idx + 1,
    nisn: normalizeNisn(gr.nisn) || (gr.nisn || "").trim(),
    studentName: gr.student_name,
    existingScore:
      gr.final_score !== null && gr.final_score !== undefined ? Math.round(gr.final_score) : null,
    existingTpStatuses: {},
  }));

  return {
    title: `FORMAT IMPORT NILAI RAPOR ${params.subject.name.toUpperCase()}, KELAS  ${params.className.toUpperCase()} `,
    lastRow: 6 + students.length,
    rombelId: "",
    dapodikSubjectCode: inferDapodikSubjectCode(params.subject),
    tpColumns,
    students,
  };
}

export async function buildEraporNilaiExcel(params: {
  subject: Subject;
  className: string;
  parsed: ParsedEraporNilaiTemplate;
  rows: MatchedEraporNilaiRow[];
  templateBuffer?: ArrayBuffer | null;
}): Promise<{
  buffer: ArrayBuffer;
  fileName: string;
  usedTemplate: boolean;
}> {
  const slugClass = params.className.trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const slugSub = params.subject.name.trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const defaultName = `f_nilai__${slugClass || "Kelas"}__${slugSub || params.subject.code}.xlsx`;

  if (params.templateBuffer) {
    const buffer = await injectEraporNilaiExcel({
      templateBuffer: params.templateBuffer,
      rows: params.rows,
      tpColumns: params.parsed.tpColumns,
    });
    return {
      buffer,
      fileName: defaultName,
      usedTemplate: true,
    };
  }

  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "E-RAPORT By WanDrone APP";
  wb.calcProperties.fullCalcOnLoad = true;
  const ws = wb.addWorksheet("Worksheet");

  const tpCols = params.parsed.tpColumns;
  const tpCount = tpCols.length;
  const firstTpCol = 8;
  const lastTpCol = tpCount > 0 ? firstTpCol + tpCount - 1 : 7;
  const trCol = lastTpCol + 1;
  const opCol = lastTpCol + 2;
  const validCol = lastTpCol + 3;
  const lastRow = 6 + params.rows.length;

  ws.getCell("A1").value = sanitizeExcelText(
    `FORMAT IMPORT NILAI RAPOR ${params.subject.name.toUpperCase()}, KELAS  ${params.className.toUpperCase()} `
  );
  ws.getCell("A1").font = { name: "Calibri", bold: true, size: 14, color: { argb: "FF000000" } };
  ws.getCell("B1").value = validCol;
  ws.getCell("B1").font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
  ws.getCell("B2").value = lastRow;
  ws.getCell("B2").font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
  if (params.parsed.rombelId) {
    ws.getCell("C2").value = params.parsed.rombelId;
    ws.getCell("C2").font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
  }
  const dapCode = params.parsed.dapodikSubjectCode || inferDapodikSubjectCode(params.subject);
  if (dapCode) {
    const numCode = Number(dapCode);
    ws.getCell("D2").value =
      !dapCode.startsWith("0") && Number.isSafeInteger(numCode) ? numCode : dapCode;
    ws.getCell("D2").font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
  }

  const fixedHeaders: [number, string][] = [
    [1, "NO"],
    [2, "NILRPT"],
    [3, "NILRPT"],
    [4, "NILRPT"],
    [5, "NISN"],
    [6, "NAMA SISWA"],
    [7, "NILAI RAPOR"],
  ];

  const thinBorder = {
    top: { style: "thin" as const, color: { argb: "FF000000" } },
    left: { style: "thin" as const, color: { argb: "FF000000" } },
    bottom: { style: "thin" as const, color: { argb: "FF000000" } },
    right: { style: "thin" as const, color: { argb: "FF000000" } },
  };

  for (const [col, label] of fixedHeaders) {
    for (let r = 3; r <= 6; r++) {
      ws.getCell(r, col).value = label;
    }
    ws.mergeCells(3, col, 6, col);
  }

  if (tpCount > 0) {
    for (let i = 0; i < tpCount; i++) {
      const col = firstTpCol + i;
      const tpCol = tpCols[i];
      ws.getCell(3, col).value = "TINGKAT KETERCAPAIAN TP";
      ws.getCell(4, col).value = tpCol.tpUuid;
      ws.getCell(5, col).value = sanitizeExcelText(tpCol.tpText);
      ws.getCell(6, col).value = sanitizeExcelText(tpCol.tpCode);
    }
    if (tpCount > 1) {
      ws.mergeCells(3, firstTpCol, 3, lastTpCol);
    }
  }

  ws.getCell(3, trCol).value = "VALIDASI";
  ws.getCell(3, opCol).value = "VALIDASI";
  ws.getCell(3, validCol).value = "VALIDASI";
  ws.mergeCells(3, trCol, 3, validCol);
  ws.getCell(6, trCol).value = "TR";
  ws.getCell(6, opCol).value = "OP";
  ws.getCell(6, validCol).value = "NILAI";

  ws.getRow(3).height = 25;
  for (let r = 3; r <= 6; r++) {
    for (let c = 1; c <= validCol; c++) {
      const cell = ws.getCell(r, c);
      cell.font = {
        name: "Calibri",
        bold: true,
        size: r === 3 ? 12 : 11,
        color: { argb: "FFFFFFFF" },
      };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F81BD" } };
      cell.alignment = {
        vertical: r === 3 ? "middle" : "top",
        horizontal: "center",
        wrapText: r >= 4,
      };
      cell.border = thinBorder;
    }
  }

  const trLetter = colNumberToLetter(trCol);
  const opLetter = colNumberToLetter(opCol);
  const firstTpLetter = colNumberToLetter(firstTpCol);
  const lastTpLetter = colNumberToLetter(lastTpCol);

  params.rows.forEach((row, idx) => {
    const r = 7 + idx;
    ws.getRow(r).height = 20;
    ws.getCell(r, 1).value = row.no;
    ws.getCell(r, 4).value = 1;
    ws.getCell(r, 5).value = sanitizeExcelText(row.nisn);
    ws.getCell(r, 6).value = sanitizeExcelText(row.eraporName);
    ws.getCell(r, 7).value = row.score !== null ? row.score : null;

    let tCount = 0;
    let rCount = 0;
    for (const tpCol of tpCols) {
      const flag = row.tpStatuses[tpCol.colIndex];
      ws.getCell(r, tpCol.colIndex).value = flag || null;
      if (flag === "T") tCount++;
      if (flag === "R") rCount++;
    }

    const computedStatus = evaluateEraporValidation(row.score, row.tpStatuses, tpCount);
    if (tpCount > 0) {
      ws.getCell(r, trCol).value = {
        formula: `COUNTIF(${firstTpLetter}${r}:${lastTpLetter}${r},"R")`,
        result: rCount,
      };
      ws.getCell(r, opCol).value = {
        formula: `COUNTIF(${firstTpLetter}${r}:${lastTpLetter}${r},"T")`,
        result: tCount,
      };
      ws.getCell(r, validCol).value = {
        formula: `IF(G${r}="","",IF(G${r}=100,IF(${trLetter}${r}>0,"Tidak Valid",IF(${opLetter}${r}>0,"Valid","Tidak Valid")),IF(${trLetter}${r}=0,"Tidak Valid",IF(${opLetter}${r}>0,"Valid","Tidak Valid"))))`,
        result: row.score === null ? "" : computedStatus,
      };
    } else {
      ws.getCell(r, trCol).value = 0;
      ws.getCell(r, opCol).value = 0;
      ws.getCell(r, validCol).value = row.score === null ? "" : "Valid";
    }

    for (let c = 1; c <= validCol; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
      cell.border = thinBorder;
      cell.alignment =
        c === trCol || c === opCol
          ? { vertical: "top", horizontal: "center", wrapText: true }
          : { vertical: "top", wrapText: true };
    }
  });

  // Footer Keterangan & Catatan Validasi sesuai template e-Rapor SD
  let footerRow = lastRow + 2;
  ws.getCell(footerRow, 1).value = "KETERANGAN :";
  ws.getCell(footerRow, 1).font = { name: "Calibri", bold: true, size: 11 };
  footerRow++;
  for (const tpCol of tpCols) {
    ws.getCell(footerRow, 1).value = sanitizeExcelText(` > ${tpCol.tpCode} : ${tpCol.tpText}`);
    footerRow++;
  }
  ws.getCell(footerRow, 1).value = "Catatan Validasi:";
  ws.getCell(footerRow, 1).font = { name: "Calibri", bold: true, size: 11 };
  footerRow++;
  ws.getCell(footerRow, 1).value =
    " > Jika Nilai Rapor Siswa kurang dari 100, silahkah dipilih Tujuan Pembelajaran mana saja yang masih perlu peningkatan (minimal 1)";
  ws.getCell(footerRow + 1, 1).value =
    " > Selain memilih Tujuan Pembelajaran yang masih perlu peningkatan, pilih juga Tujuan Pembelajaran yang mana saja sudah dicapai dengan sangat optimal (minimal 1)";
  ws.getCell(footerRow + 2, 1).value =
    " > Tidak mesti semua Tujuan Pembelajaran yarus dipilih, minimal pilih satu yang paling optimal dan satu yang paling minimal";
  ws.getCell(footerRow + 3, 1).value =
    " > Pahami Konsep Pembelajaran dan Asesmen sebagaimana telah dimuat pada Buku Panduan PPA agar tidak keliru dalam memahami format nilai rapor ini.";

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 0;
  ws.getColumn(3).width = 0;
  ws.getColumn(4).width = 0;
  ws.getColumn(5).width = 13;
  ws.getColumn(6).width = 18.71;
  ws.getColumn(7).width = 17.71;
  for (let i = 0; i < tpCount; i++) {
    ws.getColumn(firstTpCol + i).width = 10;
  }
  ws.getColumn(trCol).width = 0;
  ws.getColumn(opCol).width = 0;
  ws.getColumn(validCol).width = 15;

  return {
    buffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    fileName: defaultName,
    usedTemplate: false,
  };
}

export async function buildEraporEkskulExcelFallback(params: {
  className: string;
  ekskulRows: StudentExtracurricularRow[];
}): Promise<{ buffer: ArrayBuffer; fileName: string }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "E-RAPORT By WanDrone APP";
  const ws = wb.addWorksheet("Worksheet");

  ws.getCell("A1").value = sanitizeExcelText(
    `FORMAT IMPORT NILAI EKTRA KURIKULER KELAS  ${params.className.toUpperCase()} `
  );
  ws.getCell("A1").font = { name: "Calibri", bold: true, size: 14, color: { argb: "FF000000" } };

  const blackThinBorder = {
    top: { style: "thin" as const, color: { argb: "FF000000" } },
    left: { style: "thin" as const, color: { argb: "FF000000" } },
    bottom: { style: "thin" as const, color: { argb: "FF000000" } },
    right: { style: "thin" as const, color: { argb: "FF000000" } },
  };

  const headers = [
    "NO",
    "NAMA SISWA",
    "kd_nilai_ekstra",
    "id_kelas_ekskul",
    "anggota_rombel_id",
    "peserta_didik_id",
    "ekskul_rombel_id",
    "id_ekskul",
    "NISN",
    "NIS",
    "NAMA EKSKUL",
    "NILAI",
    "DESKRIPSI",
  ];
  const headerRow = ws.getRow(3);
  headerRow.height = 30;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: "Calibri", bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F81BD" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: false };
    cell.border = blackThinBorder;
  });

  params.ekskulRows.forEach((row, idx) => {
    const r = 4 + idx;
    ws.getCell(r, 1).value = idx + 1;
    ws.getCell(r, 2).value = sanitizeExcelText(row.student_name);
    ws.getCell(r, 9).value = sanitizeExcelText(row.nisn ?? "");
    ws.getCell(r, 10).value = sanitizeExcelText(row.nis ?? "");
    ws.getCell(r, 11).value = sanitizeExcelText(row.extracurricular_name);
    const eksCode = ekskulPredicateToEraporCode(row.predicate);
    ws.getCell(r, 12).value = eksCode ? Number(eksCode) : sanitizeExcelText(row.predicate);
    ws.getCell(r, 13).value = sanitizeExcelText(row.description || "");
    for (let c = 1; c <= 13; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF000000" } };
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = blackThinBorder;
    }
  });

  ws.getColumn(1).width = 4;
  ws.getColumn(2).width = 16.425;
  for (let c = 3; c <= 8; c++) ws.getColumn(c).width = 0;
  ws.getColumn(9).width = 8.855;
  ws.getColumn(10).width = 7.427;
  ws.getColumn(11).width = 17.71;
  ws.getColumn(12).width = 10;
  ws.getColumn(13).width = 70;

  const slugClass = params.className.trim().replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return {
    buffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    fileName: `f_nilai_ekskulwalas__${slugClass || "Kelas"}_.xlsx`,
  };
}

export interface EraporImportedStudent {
  attendance_number?: number;
  nis?: string;
  nisn?: string;
  nik?: string;
  full_name: string;
  gender?: "L" | "P";
  birth_place?: string;
  birth_date?: string;
  religion?: string;
  address?: string;
  father_name?: string;
  mother_name?: string;
  guardian_phone?: string;
  rombel?: string;
}

export interface DetectedRombelSummary {
  name: string;
  count: number;
}

export interface ParsedStudentsExcelResult {
  students: EraporImportedStudent[];
  detectedRombels: DetectedRombelSummary[];
  hasRombelColumn: boolean;
  hasGlobalRowNumbers: boolean;
  sourceFormat: "erapor_nilai" | "dapodik_daftar_pd" | "template_wandrone" | "generic_excel";
  fileTitle?: string;
}

function normalizeRombelToken(raw: string): string {
  const romanMap: Record<string, string> = {
    vi: "6",
    iv: "4",
    v: "5",
    iii: "3",
    ii: "2",
    i: "1",
  };
  let s = String(raw || "")
    .toLowerCase()
    .replace(/\b(rombongan\s+belajar|kelas|kls|rombel)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  s = s.replace(/^(vi|iv|v|iii|ii|i)\b/, (m) => romanMap[m] ?? m);
  return s.replace(/\s+/g, "");
}

export function matchRombelToClassName(
  rombelNames: string[],
  activeClassName: string,
  gradeNumber?: number
): string | null {
  if (rombelNames.length === 0) return null;
  const targetNorm = normalizeRombelToken(activeClassName);
  if (targetNorm) {
    const exact = rombelNames.find((r) => normalizeRombelToken(r) === targetNorm);
    if (exact) return exact;
  }
  const targetGrade =
    gradeNumber && gradeNumber >= 1 && gradeNumber <= 6
      ? String(gradeNumber)
      : targetNorm.match(/^(\d+)/)?.[1];
  if (targetGrade) {
    const sameGrade = rombelNames.filter((r) => {
      const n = normalizeRombelToken(r);
      return n === targetGrade || n.startsWith(targetGrade);
    });
    if (sameGrade.length === 1) return sameGrade[0];
  }
  return null;
}

export async function parseStudentsExcelWithMeta(
  buffer: ArrayBuffer,
  options?: { allowPositionalFallback?: boolean }
): Promise<ParsedStudentsExcelResult> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Excel tidak ditemukan.");

  const out: EraporImportedStudent[] = [];
  const fileTitle = cellText(ws.getCell("A1").value) || undefined;

  // Format 1: f_nilai_*.xlsx (F3 = NAMA SISWA, E3 = NISN, mulai baris 7)
  const f3Upper = cellText(ws.getCell("F3").value).toUpperCase();
  if (
    ws.rowCount >= 4 &&
    cellText(ws.getCell("A3").value).toUpperCase() === "NO" &&
    cellText(ws.getCell("E3").value).toUpperCase() === "NISN" &&
    f3Upper.includes("NAMA") &&
    !f3Upper.includes("AYAH") &&
    !f3Upper.includes("IBU") &&
    !f3Upper.includes("WALI")
  ) {
    const rawLast = Number(cellText(ws.getCell("B2").value)) || ws.rowCount;
    for (let r = 7; r <= rawLast; r++) {
      const name = cellText(ws.getCell(r, 6).value);
      const rawNisn = cellText(ws.getCell(r, 5).value);
      const nisn = normalizeNisn(rawNisn) || rawNisn.replace(/[^0-9]/g, "");
      if (name.toUpperCase().startsWith("KETERANGAN")) break;
      if (!name) continue;
      const parsedNo = Number(cellText(ws.getCell(r, 1).value));
      out.push({
        attendance_number: Number.isFinite(parsedNo) && parsedNo > 0 ? parsedNo : undefined,
        nisn: nisn || undefined,
        full_name: name,
      });
    }
    return {
      students: out,
      detectedRombels: [],
      hasRombelColumn: false,
      hasGlobalRowNumbers: false,
      sourceFormat: "erapor_nilai",
      fileTitle,
    };
  }

  // Format 2: Ekspor Dapodik daftar_pd_*.xlsx, DataTables /data_siswa_walas, maupun template 13-kolom WanDrone
  const maxCols = Math.max(ws.columnCount, ws.actualColumnCount, 70);
  let headerRowIdx = -1;
  let hasSubHeaderRow = false;
  const colIdx = {
    no: 0,
    name: 0,
    nis: 0,
    nisn: 0,
    nik: 0,
    jk: 0,
    birthPlace: 0,
    birthDate: 0,
    ttl: 0,
    agama: 0,
    address: 0,
    father: 0,
    mother: 0,
    hp: 0,
    telepon: 0,
    rombel: 0,
    tingkat: 0,
  };

  for (let r = 1; r <= Math.min(25, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const rowScanCols = Math.max(maxCols, row.cellCount || 0);
    const texts: string[] = [];
    for (let c = 1; c <= rowScanCols; c++) {
      texts.push(cellText(row.getCell(c).value).toLowerCase().replace(/\s+/g, " ").trim());
    }
    const namePos = texts.findIndex(
      (t) =>
        t.includes("nama") &&
        !t.includes("ayah") &&
        !t.includes("ibu") &&
        !t.includes("wali") &&
        !t.includes("di kip") &&
        !t.includes("rekening") &&
        !t.includes("rombel") &&
        !t.includes("kelas") &&
        !t.includes("sekolah")
    );
    if (
      namePos !== -1 &&
      texts.some(
        (t) =>
          t.includes("nisn") ||
          t === "nis" ||
          t.includes("nis /") ||
          t.includes("nis ") ||
          /\bnipd\b/.test(t)
      )
    ) {
      headerRowIdx = r;
      colIdx.name = namePos + 1;

      const subTexts: string[] = [];
      if (r + 1 <= ws.rowCount) {
        const subRow = ws.getRow(r + 1);
        for (let c = 1; c <= rowScanCols; c++) {
          subTexts.push(cellText(subRow.getCell(c).value).toLowerCase().replace(/\s+/g, " ").trim());
        }
        const subNameCell = subRow.getCell(colIdx.name);
        const nameMergedWithHeader =
          !subTexts[namePos] ||
          (subNameCell.isMerged && Number(subNameCell.master.row) === r) ||
          subTexts[namePos] === texts[namePos];
        hasSubHeaderRow =
          nameMergedWithHeader &&
          subTexts.some(
            (st, idx) =>
              idx !== namePos &&
              (st === "nama" || st === "tahun lahir" || st === "jenjang pendidikan")
          );
      }

      const findCol = (pred: (t: string) => boolean) => {
        const idx = texts.findIndex(pred);
        if (idx !== -1) return idx + 1;
        if (subTexts.length > 0) {
          const subIdx = subTexts.findIndex(pred);
          if (subIdx !== -1) return subIdx + 1;
        }
        return 0;
      };
      const findGroupNameCol = (groupPred: (t: string) => boolean, directPred: (t: string) => boolean) => {
        if (hasSubHeaderRow) {
          const startIdx = texts.findIndex(groupPred);
          if (startIdx !== -1) {
            const groupVal = texts[startIdx];
            let endIdx = texts.length - 1;
            for (let k = startIdx + 1; k < texts.length; k++) {
              // Sel gabungan di ExcelJS sering mengulang nilai grup pada setiap kolomnya
              if (texts[k] && texts[k] !== groupVal) {
                endIdx = k - 1;
                break;
              }
            }
            for (let k = startIdx; k <= endIdx; k++) {
              if (subTexts[k] === "nama" || subTexts[k].startsWith("nama ")) {
                return k + 1;
              }
            }
            return startIdx + 1;
          }
        }
        return findCol(directPred);
      };

      colIdx.no = findCol((t) => t === "no" || t === "no." || t.includes("absen") || t.includes("urut"));
      colIdx.nisn = findCol((t) => t.includes("nisn"));
      colIdx.nis = findCol(
        (t) => (t === "nis" || /\bnis\b|\bnipd\b/.test(t)) && !t.includes("nisn")
      );
      colIdx.nik = findCol(
        (t) =>
          (t === "nik" ||
            t === "no nik" ||
            t === "no. nik" ||
            (t.includes("nik") && !t.includes("ayah") && !t.includes("ibu") && !t.includes("wali"))) &&
          !t.includes("tanggal") &&
          !t.includes("diterima")
      );
      colIdx.jk = findCol((t) => t === "jk" || t === "l/p" || t.includes("kelamin"));
      colIdx.birthPlace = findCol((t) => t.includes("tempat lahir") || t === "tmp lahir");
      colIdx.birthDate = findCol((t) => t.includes("tanggal lahir") || t.includes("tgl lahir"));
      colIdx.ttl = findCol((t) => t === "ttl" || t.includes("tempat, tgl") || t.includes("tempat, tanggal"));
      colIdx.agama = findCol((t) => t.includes("agama"));
      colIdx.address = findCol((t) => t === "alamat" || t.startsWith("alamat "));
      colIdx.father = findGroupNameCol(
        (t) => t === "data ayah" || t.includes("data ayah"),
        (t) => t.includes("ayah") && !t.includes("nik") && !t.includes("pekerjaan") && !t.includes("penghasilan")
      );
      colIdx.mother = findGroupNameCol(
        (t) => t === "data ibu" || t.includes("data ibu"),
        (t) => t.includes("ibu") && !t.includes("nik") && !t.includes("pekerjaan") && !t.includes("penghasilan")
      );
      colIdx.hp = findCol(
        (t) => t === "hp" || t === "no hp" || t === "no. hp" || t.includes("hp wali") || t.includes("no hp")
      );
      colIdx.telepon = findCol((t) => t === "telepon" || t === "telp" || t.includes("telepon"));
      colIdx.rombel = findCol(
        (t) =>
          t === "rombel saat ini" ||
          t === "rombel" ||
          t === "rombongan belajar" ||
          t === "nama rombel" ||
          t === "kelas" ||
          t === "nama kelas" ||
          t === "kelas saat ini" ||
          ((t.includes("rombel") ||
            t.includes("rombongan belajar") ||
            (t.includes("kelas") &&
              !t.includes("wali") &&
              !t.includes("ketua") &&
              !t.includes("ruang") &&
              !t.includes("jarak") &&
              !t.includes("tinggal"))) &&
            !t.includes("jumlah"))
      );
      colIdx.tingkat = findCol(
        (t) =>
          t === "tingkat" ||
          t === "tingkat pendidikan" ||
          t === "tingkat kelas" ||
          t === "kelas/tingkat"
      );
      break;
    }
  }

  if (headerRowIdx === -1) {
    if (options?.allowPositionalFallback) {
      let is13ColLayout = false;
      for (let probe = 2; probe <= Math.min(8, ws.rowCount); probe++) {
        const c6 = cellText(ws.getRow(probe).getCell(6).value).toUpperCase();
        const c5 = cellText(ws.getRow(probe).getCell(5).value).toUpperCase();
        if (["L", "P", "LAKI-LAKI", "PEREMPUAN"].includes(c6) && !["L", "P"].includes(c5)) {
          is13ColLayout = true;
          break;
        }
      }
      for (let r = 2; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const absenRaw = cellText(row.getCell(1).value);
        const nis = cellText(row.getCell(2).value);
        const nisnRaw = cellText(row.getCell(3).value);
        const nisn = normalizeNisn(nisnRaw) || nisnRaw.replace(/[^0-9]/g, "");
        const nik = is13ColLayout ? cellText(row.getCell(4).value) : "";
        const fullNameRaw = cellText(row.getCell(is13ColLayout ? 5 : 4).value);
        const genderRaw = cellText(row.getCell(is13ColLayout ? 6 : 5).value).toUpperCase();

        if (!fullNameRaw && !nis && !nisn && !absenRaw) continue;
        if (fullNameRaw.startsWith("Contoh:") || /^keterangan\b/i.test(fullNameRaw)) continue;
        if (!fullNameRaw) continue;

        const gender: "L" | "P" | undefined =
          genderRaw === "P" || genderRaw === "PEREMPUAN" || genderRaw === "WANITA"
            ? "P"
            : genderRaw === "L" || genderRaw === "LAKI-LAKI" || genderRaw === "PRIA"
            ? "L"
            : undefined;
        const attendanceNumber =
          absenRaw && !Number.isNaN(Number(absenRaw)) ? Number(absenRaw) : undefined;
        const offset = is13ColLayout ? 1 : 0;
        const birthDate = parseFlexibleDateToIso(cellText(row.getCell(7 + offset).value));
        out.push({
          attendance_number: attendanceNumber,
          nis: nis || undefined,
          nisn: nisn || undefined,
          nik: nik || undefined,
          full_name: fullNameRaw,
          gender,
          birth_place: cellText(row.getCell(6 + offset).value) || undefined,
          birth_date: birthDate,
          religion: cellText(row.getCell(8 + offset).value) || undefined,
          address: cellText(row.getCell(9 + offset).value) || undefined,
          father_name: cellText(row.getCell(10 + offset).value) || undefined,
          mother_name: cellText(row.getCell(11 + offset).value) || undefined,
          guardian_phone: cellText(row.getCell(12 + offset).value) || undefined,
        });
      }
      return {
        students: out,
        detectedRombels: [],
        hasRombelColumn: false,
        hasGlobalRowNumbers: false,
        sourceFormat: "template_wandrone",
        fileTitle,
      };
    }

    throw new Error(
      "Format Excel E-Raport Dapodik tidak dikenali. Unggah file daftar_pd_*.xlsx, f_nilai_*.xlsx, atau ekspor Excel dari menu Data Siswa E-Raport Dapodik."
    );
  }

  const dataStartRow = hasSubHeaderRow ? headerRowIdx + 2 : headerRowIdx + 1;
  const rombelCountMap = new Map<string, number>();

  for (let r = dataStartRow; r <= ws.rowCount; r++) {
    const name = cellText(ws.getCell(r, colIdx.name).value);
    if (!name || name.startsWith("Contoh:") || /^keterangan\b/i.test(name)) continue;

    const jkRaw = colIdx.jk ? cellText(ws.getCell(r, colIdx.jk).value).toUpperCase().trim() : "";
    // Cek LAKI/PRIA terlebih dahulu sebelum startsWith("P") agar "PRIA" tidak salah menjadi "P" (Perempuan)!
    const gender: "L" | "P" | undefined =
      jkRaw === "L" || jkRaw === "PRIA" || jkRaw === "LK" || jkRaw.startsWith("LAKI")
        ? "L"
        : jkRaw === "P" || jkRaw === "WANITA" || jkRaw === "PR" || jkRaw.startsWith("PEREMPUAN")
        ? "P"
        : undefined;

    const ttlParsed = colIdx.ttl ? parseTtlField(cellText(ws.getCell(r, colIdx.ttl).value)) : {};
    const birthPlace =
      (colIdx.birthPlace ? cellText(ws.getCell(r, colIdx.birthPlace).value) : "") ||
      ttlParsed.birth_place ||
      undefined;
    const birthDate =
      (colIdx.birthDate ? parseFlexibleDateToIso(cellText(ws.getCell(r, colIdx.birthDate).value)) : undefined) ||
      ttlParsed.birth_date;

    const nisRaw = colIdx.nis ? cellText(ws.getCell(r, colIdx.nis).value) : "";
    const nisnCell = colIdx.nisn ? cellText(ws.getCell(r, colIdx.nisn).value) : "";
    const nisnRaw = normalizeNisn(nisnCell) || nisnCell.replace(/[^0-9]/g, "");
    const nikCell = colIdx.nik ? cellText(ws.getCell(r, colIdx.nik).value) : "";
    const nikRaw = /e\+/i.test(nikCell) ? "" : nikCell.replace(/[^0-9]/g, "");
    const noRaw = colIdx.no ? Number(cellText(ws.getCell(r, colIdx.no).value)) : NaN;
    const hpRaw = colIdx.hp ? cellText(ws.getCell(r, colIdx.hp).value) : "";
    const telpRaw = colIdx.telepon ? cellText(ws.getCell(r, colIdx.telepon).value) : "";
    const rawRombelCol = colIdx.rombel ? cellText(ws.getCell(r, colIdx.rombel).value).trim() : "";
    const rawTingkatCol =
      !rawRombelCol && colIdx.tingkat
        ? cellText(ws.getCell(r, colIdx.tingkat).value).trim()
        : "";
    const rombelRaw =
      rawRombelCol ||
      (rawTingkatCol
        ? /^[1-6]$/.test(rawTingkatCol)
          ? `Kelas ${rawTingkatCol}`
          : rawTingkatCol
        : "");

    if (rombelRaw) {
      rombelCountMap.set(rombelRaw, (rombelCountMap.get(rombelRaw) ?? 0) + 1);
    }

    out.push({
      attendance_number: colIdx.no && Number.isFinite(noRaw) && noRaw > 0 ? noRaw : undefined,
      nis: nisRaw || undefined,
      nisn: nisnRaw || undefined,
      nik: nikRaw || undefined,
      full_name: name,
      gender,
      birth_place: birthPlace,
      birth_date: birthDate,
      religion: (colIdx.agama ? cellText(ws.getCell(r, colIdx.agama).value) : "") || undefined,
      address: (colIdx.address ? cellText(ws.getCell(r, colIdx.address).value) : "") || undefined,
      father_name: (colIdx.father ? cellText(ws.getCell(r, colIdx.father).value) : "") || undefined,
      mother_name: (colIdx.mother ? cellText(ws.getCell(r, colIdx.mother).value) : "") || undefined,
      guardian_phone: hpRaw || telpRaw || undefined,
      rombel: rombelRaw || undefined,
    });
  }

  if (rombelCountMap.size > 0) {
    let emptyRombelCount = 0;
    for (const s of out) {
      if (!s.rombel) {
        s.rombel = "(Tanpa Keterangan Rombel)";
        emptyRombelCount++;
      }
    }
    if (emptyRombelCount > 0) {
      rombelCountMap.set("(Tanpa Keterangan Rombel)", emptyRombelCount);
    }
  }

  const detectedRombels = Array.from(rombelCountMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true }));

  const sourceFormat: ParsedStudentsExcelResult["sourceFormat"] =
    hasSubHeaderRow || ((colIdx.rombel > 0 || colIdx.tingkat > 0) && /daftar peserta didik/i.test(fileTitle || ""))
      ? "dapodik_daftar_pd"
      : headerRowIdx === 1 && colIdx.nik > 0
      ? "template_wandrone"
      : "generic_excel";

  return {
    students: out,
    detectedRombels,
    hasRombelColumn: (colIdx.rombel > 0 || colIdx.tingkat > 0) && detectedRombels.length > 0,
    hasGlobalRowNumbers: detectedRombels.length > 1,
    sourceFormat,
    fileTitle,
  };
}

export async function parseStudentsFromEraporExcel(
  buffer: ArrayBuffer
): Promise<EraporImportedStudent[]> {
  const res = await parseStudentsExcelWithMeta(buffer);
  return res.students;
}

export interface ParsedEraporTpImportRow {
  tingkat?: number;
  fase?: string;
  semester: 1 | 2;
  description: string;
}

export async function parseTpsFromEraporExcel(
  buffer: ArrayBuffer,
  defaultSemester: 1 | 2 = 1
): Promise<ParsedEraporTpImportRow[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada file TP tidak ditemukan.");

  let headerRow = 3;
  let colTingkat = 0;
  let colFase = 0;
  let colSemester = 0;
  let colDesc = 5;
  let foundHeader = false;

  for (let r = 1; r <= Math.min(8, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const texts: string[] = [];
    for (let c = 1; c <= Math.min(10, ws.columnCount); c++) {
      texts.push(cellText(row.getCell(c).value).toLowerCase());
    }
    const descIdx = texts.findIndex(
      (t) => t.includes("tujuan pembelajaran") || t.includes("deskripsi") || t === "tp"
    );
    const nonEmptyCount = texts.filter(Boolean).length;
    const hasSiblingHeader = texts.some(
      (t, idx) =>
        idx !== descIdx &&
        (t === "no" ||
          t.includes("tingkat") ||
          t.includes("fase") ||
          t.includes("semester") ||
          t.includes("kode") ||
          t.includes("status") ||
          t.includes("jenis"))
    );
    if (descIdx !== -1 && (hasSiblingHeader || (descIdx > 0 && nonEmptyCount >= 2))) {
      headerRow = r;
      colDesc = descIdx + 1;
      const tIdx = texts.findIndex((t) => t.includes("tingkat") || t.includes("kelas"));
      const fIdx = texts.findIndex((t) => t.includes("fase"));
      const sIdx = texts.findIndex((t) => t.includes("semester"));
      if (tIdx !== -1) colTingkat = tIdx + 1;
      if (fIdx !== -1) colFase = fIdx + 1;
      if (sIdx !== -1) colSemester = sIdx + 1;
      foundHeader = true;
      break;
    }
  }

  if (!foundHeader) {
    throw new Error(
      "Format Excel TP tidak dikenali. Gunakan file f_tp_*.xlsx resmi E-Raport Dapodik atau hasil ekspor TP E-Raport WanDrone."
    );
  }

  const out: ParsedEraporTpImportRow[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const desc = cellText(ws.getCell(r, colDesc).value);
    if (!desc || desc.length < 4 || /^keterangan\b/i.test(desc)) continue;
    const tVal = colTingkat > 0 ? Number(cellText(ws.getCell(r, colTingkat).value)) : NaN;
    const fVal = colFase > 0 ? cellText(ws.getCell(r, colFase).value).toUpperCase() : "";
    const sRaw = colSemester > 0 ? cellText(ws.getCell(r, colSemester).value).toLowerCase() : "";
    const sem: 1 | 2 = !sRaw
      ? defaultSemester
      : sRaw.includes("2") || sRaw.includes("genap")
      ? 2
      : sRaw.includes("1") || sRaw.includes("ganjil")
      ? 1
      : defaultSemester;
    out.push({
      tingkat: Number.isFinite(tVal) && tVal >= 1 && tVal <= 6 ? tVal : undefined,
      fase: fVal || undefined,
      semester: sem,
      description: desc,
    });
  }
  return out;
}

export interface MatchedEraporEkskulRow {
  rowIndex: number;
  no: number;
  studentName: string;
  nisn: string;
  ekskulName: string;
  predicate: string;
  description: string;
  eraporPredicate?: string;
  eraporDescription?: string;
  matched: boolean;
}

export async function previewAndInjectEraporEkskul(params: {
  templateBuffer: ArrayBuffer;
  ekskulRows: StudentExtracurricularRow[];
  writeFile?: boolean;
  overwriteMode?: "fill_empty" | "overwrite_all";
}): Promise<{
  rows: MatchedEraporEkskulRow[];
  outputBuffer?: ArrayBuffer;
}> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(params.templateBuffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada template ekstrakurikuler tidak ditemukan.");

  const c3 = cellText(ws.getCell("C3").value).toLowerCase();
  const k3 = cellText(ws.getCell("K3").value).toUpperCase();
  if (!c3.includes("ekstra") || !k3.includes("EKSKUL")) {
    throw new Error(
      "File yang diunggah bukan template Format Nilai Ekstrakurikuler E-Raport Dapodik (f_nilai_ekskulwalas_*.xlsx / f_nilai_ekskulguru_*.xlsx)."
    );
  }

  const outRows: MatchedEraporEkskulRow[] = [];
  let missingDapodikIdsCount = 0;
  for (let r = 4; r <= ws.rowCount; r++) {
    const stuName = cellText(ws.getCell(r, 2).value);
    const anggotaRombelUuid = cellText(ws.getCell(r, 5).value);
    const pesertaDidikUuid = cellText(ws.getCell(r, 6).value);
    const rawNisn = cellText(ws.getCell(r, 9).value);
    const nisn = normalizeNisn(rawNisn) || rawNisn.replace(/[^0-9]/g, "");
    const eksName = cellText(ws.getCell(r, 11).value);
    if (stuName.toUpperCase().startsWith("KETERANGAN")) break;
    if (!stuName && !eksName) continue;
    if (!anggotaRombelUuid || !pesertaDidikUuid) {
      missingDapodikIdsCount++;
    }

    const eksMatches = params.ekskulRows.filter(
      (e) => !eksName || matchEkskulName(e.extracurricular_name, eksName)
    );
    const normStuName = normalizeStudentName(stuName);
    let found = nisn
      ? eksMatches.find((e) => {
          const eNisn = normalizeNisn(e.nisn);
          return Boolean(eNisn && eNisn === nisn);
        })
      : undefined;
    if (!found && normStuName) {
      const nameHits = eksMatches.filter((e) => {
        if (normalizeStudentName(e.student_name) !== normStuName) return false;
        const eNisn = normalizeNisn(e.nisn);
        return !nisn || !eNisn || eNisn === nisn;
      });
      if (nameHits.length === 1) found = nameHits[0];
    }

    const rawEraporPred = cellText(ws.getCell(r, 12).value);
    const eraporPred = normalizeEkskulPredicate(rawEraporPred) ?? rawEraporPred;
    const eraporDesc = cellText(ws.getCell(r, 13).value);
    const pred =
      params.overwriteMode === "fill_empty" && eraporPred
        ? eraporPred
        : found?.predicate || eraporPred || "";
    const desc =
      params.overwriteMode === "fill_empty" && eraporDesc
        ? eraporDesc
        : found?.description || eraporDesc || "";
    if (params.writeFile && found) {
      // Template resmi e-Rapor SD 2025.1 (f_nilai_ekskulwalas & f_nilai_ekskulguru)
      // memakai validasi daftar "1,2,3,4" pada kolom L (NILAI).
      const eksCode = ekskulPredicateToEraporCode(pred);
      ws.getCell(r, 12).value = eksCode ? Number(eksCode) : sanitizeExcelText(pred);
      ws.getCell(r, 13).value = sanitizeExcelText(desc);
    }

    outRows.push({
      rowIndex: r,
      no: Number(cellText(ws.getCell(r, 1).value)) || outRows.length + 1,
      studentName: stuName || "-",
      nisn,
      ekskulName: eksName || found?.extracurricular_name || "-",
      predicate: pred,
      description: desc,
      eraporPredicate: eraporPred,
      eraporDescription: eraporDesc,
      matched: Boolean(found),
    });
  }

  if (outRows.length > 0 && missingDapodikIdsCount === outRows.length) {
    throw new Error(
      "Template ekstrakurikuler tidak membawa UUID peserta didik asli dari E-Raport Dapodik. Unduh template f_nilai_ekskulwalas_*.xlsx / f_nilai_ekskulguru_*.xlsx langsung dari menu Input Nilai Ekskul di E-Raport Dapodik."
    );
  }

  if (params.writeFile) {
    wb.calcProperties.fullCalcOnLoad = true;
    return {
      rows: outRows,
      outputBuffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    };
  }
  return { rows: outRows };
}

export interface EraporKokurikulerDimensionCol {
  colIndex: number;
  colLetter: string;
  dimensionUuid: string;
  subdimensionUuid: string;
  dimensionName: string;
  subdimensionName: string;
}

export interface MatchedEraporKokurikulerCell {
  colIndex: number;
  dimensionName: string;
  subdimensionName: string;
  code: "" | "1" | "2" | "3";
  wandroneLevel: string;
  matched: boolean;
}

export interface MatchedEraporKokurikulerRow {
  rowIndex: number;
  no: number;
  studentName: string;
  nisn: string;
  matched: boolean;
  studentEnrollmentId: string | null;
  cells: MatchedEraporKokurikulerCell[];
}

export interface ParsedEraporKokurikulerTemplate {
  groupLabel: string;
  activityTitle: string;
  goalText: string;
  kelasUuid: string;
  kegiatanUuid: string;
  dimensions: EraporKokurikulerDimensionCol[];
  rows: MatchedEraporKokurikulerRow[];
  matchedProjectId: string | null;
  matchedProjectTitle: string | null;
}

/** Konversi capaian Kokurikuler WanDrone/e-Rapor ke kode angka resmi template f_nilko_*.xlsx (1=Berkembang, 2=Cakap, 3=Mahir). */
export function kokurikulerLevelToEraporCode(raw: string | null | undefined): "" | "1" | "2" | "3" {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "";
  if (
    s === "1" ||
    s === "mb" ||
    s === "sb" ||
    s === "berkembang" ||
    s === "mulai berkembang" ||
    s === "sedang berkembang"
  ) {
    return "1";
  }
  if (s === "2" || s === "bsh" || s === "cakap" || s === "berkembang sesuai harapan") {
    return "2";
  }
  if (s === "3" || s === "sab" || s === "mahir" || s === "sangat berkembang") {
    return "3";
  }
  return "";
}

function normalizeKokurikulerToken(text: string | null | undefined): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Mencocokkan nama dimensi pada template f_nilko_*.xlsx dengan nama dimensi DPL di WanDrone. */
export function matchKokurikulerDimensionName(
  eraporDimName: string | null | undefined,
  eraporSubdimName: string | null | undefined,
  localDimName: string | null | undefined
): boolean {
  const a = normalizeKokurikulerToken(eraporDimName);
  const sub = normalizeKokurikulerToken(eraporSubdimName);
  const b = normalizeKokurikulerToken(localDimName);
  if (!b || (!a && !sub)) return false;
  if (a && (a === b || a.includes(b) || b.includes(a))) return true;
  if (
    a &&
    ((a.includes("iman") && b.includes("iman")) ||
      (a.includes("takwa") && b.includes("takwa")) ||
      (a.includes("nalar") && b.includes("nalar")) ||
      (a.includes("kritis") && b.includes("kritis")))
  ) {
    return true;
  }
  if (sub && (sub === b || b.includes(sub))) return true;
  return false;
}

function matchKokurikulerProject(
  activityTitle: string,
  projects: P5Project[],
  selectedProjectId?: string | null
): P5Project | null {
  if (selectedProjectId) {
    const picked = projects.find((p) => p.id === selectedProjectId);
    if (picked) return picked;
  }
  if (projects.length === 0) return null;
  const target = normalizeKokurikulerToken(activityTitle);
  if (target) {
    const exact = projects.find((p) => normalizeKokurikulerToken(p.project_title) === target);
    if (exact) return exact;
    const incl = projects.find((p) => {
      const pt = normalizeKokurikulerToken(p.project_title);
      return Boolean(pt && (pt.includes(target) || target.includes(pt)));
    });
    if (incl) return incl;
    const tTokens = new Set(target.split(" ").filter((w) => w.length >= 3));
    if (tTokens.size > 0) {
      let best: { proj: P5Project; score: number } | null = null;
      for (const p of projects) {
        const pTokens = new Set(
          normalizeKokurikulerToken(p.project_title)
            .split(" ")
            .filter((w) => w.length >= 3)
        );
        if (pTokens.size === 0) continue;
        let common = 0;
        tTokens.forEach((w) => {
          if (pTokens.has(w)) common++;
        });
        const ratio = common / Math.min(tTokens.size, pTokens.size);
        if (ratio >= 0.5 && (!best || ratio > best.score)) {
          best = { proj: p, score: ratio };
        }
      }
      if (best) return best.proj;
    }
  }
  return projects.length === 1 ? projects[0] : null;
}

/**
 * Mem-parse dan (opsional) mengisi template resmi Import Nilai Kokurikuler e-Rapor SD 2025.1
 * (`f_nilko_*.xlsx`, marker `B3 = F_KOIMPORT`).
 */
export async function previewAndInjectEraporKokurikuler(params: {
  templateBuffer: ArrayBuffer;
  students: Student[];
  projects: P5Project[];
  assessmentsByProject: Record<string, P5AssessmentRow[]>;
  selectedProjectId?: string | null;
  writeFile?: boolean;
  overwriteMode?: "fill_empty" | "overwrite_all";
}): Promise<{
  parsed: ParsedEraporKokurikulerTemplate;
  outputBuffer?: ArrayBuffer;
}> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(params.templateBuffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada template kokurikuler tidak ditemukan.");

  const a1 = cellText(ws.getCell("A1").value);
  const b3 = cellText(ws.getCell("B3").value).toUpperCase();
  if (b3 !== "F_KOIMPORT" && !a1.toUpperCase().includes("FORMAT IMPORT NILAI KOKURIKULER")) {
    throw new Error(
      "File yang diunggah bukan template resmi Format Import Nilai Kokurikuler E-Raport Dapodik (f_nilko_*.xlsx)."
    );
  }

  const a2 = cellText(ws.getCell("A2").value);
  const a3 = cellText(ws.getCell("A3").value);
  const activityTitle = a2.replace(/^Kegiatan\s+Kokurikuler\s*:\s*/i, "").trim() || a2 || "Kegiatan Kokurikuler";
  const goalText = a3.replace(/^Tujuan\s+Akhir\s*:\s*/i, "").trim();
  const groupLabel = a1.replace(/^FORMAT\s+IMPORT\s+NILAI\s+KOKURIKULER\s*,?\s*/i, "").trim();
  const kelasUuid = cellText(ws.getCell("B4").value);
  const kegiatanUuid = cellText(ws.getCell("C4").value);

  const declaredCols = Number(cellText(ws.getCell("B1").value)) || 0;
  const maxColScan = Math.max(declaredCols, Math.min(ws.columnCount || 20, 30));
  const dimensions: EraporKokurikulerDimensionCol[] = [];
  for (let c = 6; c <= maxColScan; c++) {
    const dimUuid = cellText(ws.getCell(6, c).value);
    const subdimUuid = cellText(ws.getCell(7, c).value);
    const dimName = cellText(ws.getCell(8, c).value);
    const subdimName = cellText(ws.getCell(9, c).value);
    if (!dimUuid && !dimName && !subdimName) {
      if (dimensions.length > 0 && c > declaredCols) break;
      continue;
    }
    dimensions.push({
      colIndex: c,
      colLetter: ws.getColumn(c).letter || String(c),
      dimensionUuid: dimUuid,
      subdimensionUuid: subdimUuid,
      dimensionName: dimName || subdimName || `Dimensi ${dimensions.length + 1}`,
      subdimensionName: subdimName,
    });
  }

  if (dimensions.length === 0) {
    throw new Error(
      "Kolom Dimensi Profil Lulusan tidak ditemukan pada baris 6–9 template f_nilko_*.xlsx."
    );
  }

  const matchedProject = matchKokurikulerProject(
    activityTitle,
    params.projects,
    params.selectedProjectId
  );
  const projectAssessments = matchedProject
    ? params.assessmentsByProject[matchedProject.id] ?? []
    : [];

  const studentByNisn = new Map<string, Student>();
  const studentByName = new Map<string, Student[]>();
  for (const s of params.students) {
    if (!s.enrollment_id) continue;
    const n = normalizeNisn(s.nisn);
    if (n) studentByNisn.set(n, s);
    const nm = normalizeStudentName(s.full_name);
    if (nm) {
      const arr = studentByName.get(nm) ?? [];
      arr.push(s);
      studentByName.set(nm, arr);
    }
  }

  const declaredLastRow = Number(cellText(ws.getCell("B2").value)) || 0;
  const maxRowScan = declaredLastRow >= 10 ? declaredLastRow : ws.rowCount;
  const outRows: MatchedEraporKokurikulerRow[] = [];
  let missingUuidCount = 0;

  for (let r = 10; r <= maxRowScan; r++) {
    const col1Text = cellText(ws.getCell(r, 1).value).toUpperCase();
    const pesertaDidikUuid = cellText(ws.getCell(r, 2).value);
    const nilrptUuid = cellText(ws.getCell(r, 3).value);
    const rawNisn = cellText(ws.getCell(r, 4).value);
    const nisn = normalizeNisn(rawNisn) || rawNisn.replace(/[^0-9]/g, "");
    const stuName = cellText(ws.getCell(r, 5).value);
    if (col1Text.startsWith("ALUR PERKEMBANGAN") || stuName.toUpperCase().startsWith("ALUR PERKEMBANGAN")) {
      break;
    }
    if (!stuName && !nisn) continue;
    if (!pesertaDidikUuid || !nilrptUuid) {
      missingUuidCount++;
    }

    const normName = normalizeStudentName(stuName);
    let matchedStudent = nisn ? studentByNisn.get(nisn) : undefined;
    if (!matchedStudent && normName) {
      const nameHits = (studentByName.get(normName) ?? []).filter((s) => {
        const sNisn = normalizeNisn(s.nisn);
        return !nisn || !sNisn || sNisn === nisn;
      });
      if (nameHits.length === 1) matchedStudent = nameHits[0];
    }

    const stuAssessments = matchedStudent?.enrollment_id
      ? projectAssessments.filter((a) => a.student_enrollment_id === matchedStudent?.enrollment_id)
      : [];

    const cells: MatchedEraporKokurikulerCell[] = dimensions.map((dim) => {
      const existingRaw = cellText(ws.getCell(r, dim.colIndex).value);
      const existingCode = kokurikulerLevelToEraporCode(existingRaw);
      const foundAssess = stuAssessments.find((a) =>
        matchKokurikulerDimensionName(dim.dimensionName, dim.subdimensionName, a.dimension_name)
      );
      const wandroneCode = foundAssess
        ? kokurikulerLevelToEraporCode(foundAssess.achievement_level)
        : "";
      const nextCode =
        params.overwriteMode === "fill_empty" && existingCode
          ? existingCode
          : wandroneCode || existingCode || "";

      if (params.writeFile && nextCode) {
        // Template f_nilko_*.xlsx mewajibkan angka bulat 1, 2, atau 3 (tanpa formula).
        ws.getCell(r, dim.colIndex).value = Number(nextCode);
      }

      return {
        colIndex: dim.colIndex,
        dimensionName: dim.dimensionName,
        subdimensionName: dim.subdimensionName,
        code: nextCode,
        wandroneLevel: foundAssess?.achievement_level ?? "",
        matched: Boolean(foundAssess && wandroneCode),
      };
    });

    outRows.push({
      rowIndex: r,
      no: Number(cellText(ws.getCell(r, 1).value)) || outRows.length + 1,
      studentName: stuName || "-",
      nisn,
      matched: Boolean(matchedStudent),
      studentEnrollmentId: matchedStudent?.enrollment_id ?? null,
      cells,
    });
  }

  if (outRows.length > 0 && missingUuidCount === outRows.length) {
    throw new Error(
      "Template kokurikuler tidak membawa UUID NILRPT asli dari E-Raport Dapodik. Unduh template f_nilko_*.xlsx langsung dari menu Nilai Kokurikuler → Import Nilai Kokurikuler di E-Raport Dapodik."
    );
  }

  const parsed: ParsedEraporKokurikulerTemplate = {
    groupLabel,
    activityTitle,
    goalText,
    kelasUuid,
    kegiatanUuid,
    dimensions,
    rows: outRows,
    matchedProjectId: matchedProject?.id ?? null,
    matchedProjectTitle: matchedProject?.project_title ?? null,
  };

  if (params.writeFile) {
    wb.calcProperties.fullCalcOnLoad = true;
    return {
      parsed,
      outputBuffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    };
  }
  return { parsed };
}
