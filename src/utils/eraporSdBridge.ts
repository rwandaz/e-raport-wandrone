import type {
  GradeLevel,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";
import { condenseGrammarSafe, stripTrailingIncompleteWords } from "./tpGenerator";

export const DAPODIK_SD_SUBJECT_DEFAULTS: Record<string, string> = {
  PAI: "100011070",
  PPKN: "200010000",
  PBP: "200040000",
  BIND: "300110000",
  MTK: "401000000",
  IPAS: "401900000",
  PJOK: "500010000",
  SBD: "843020100",
};

export function inferDapodikSubjectCode(subject: Pick<Subject, "code" | "name" | "dapodik_code">): string {
  if (subject.dapodik_code?.trim()) return subject.dapodik_code.trim();
  const code = subject.code.toUpperCase();
  if (DAPODIK_SD_SUBJECT_DEFAULTS[code]) return DAPODIK_SD_SUBJECT_DEFAULTS[code];
  const n = subject.name.toLowerCase();
  if (n.includes("agama") || code === "PAI" || code === "PABP") return "100011070";
  if (n.includes("pancasila") || n.includes("ppkn")) return "200010000";
  if (n.includes("projek")) return "200040000";
  if (n.includes("indonesia")) return "300110000";
  if (n.includes("matematika")) return "401000000";
  if (n.includes("ipas") || (n.includes("alam") && n.includes("sosial"))) return "401900000";
  if (n.includes("jasmani") || n.includes("pjok") || n.includes("penjas") || n.includes("olahraga")) {
    return "500010000";
  }
  if (n.includes("seni")) return "843020100";
  return "";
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
    dap === "100011070" ||
    code === "PAI" ||
    code === "PABP" ||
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
    dap === "843020100" ||
    code === "SBD" ||
    code === "SBDP" ||
    name.includes("seni")
  ) {
    return 70;
  }
  if (code === "BING" || name.includes("bahasa inggris")) {
    return 80;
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

export function condenseForEraporTp(desc: string): string {
  const clean = stripTrailingIncompleteWords(desc.trim().replace(/\s+/g, " "));
  if (clean.length <= 100) return clean;
  const shortened = stripTrailingIncompleteWords(condenseGrammarSafe(clean, 100));
  if (shortened.length <= 100) return shortened;
  const hardSlice = shortened.slice(0, 101);
  const spaceBreak = hardSlice.lastIndexOf(" ");
  const trimmed = spaceBreak > 20 ? hardSlice.slice(0, spaceBreak) : shortened.slice(0, 100);
  return stripTrailingIncompleteWords(trimmed);
}

export function cellText(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("result" in obj && obj.result !== undefined) return cellText(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part) => String((part as { text?: unknown }).text ?? "")).join("").trim();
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

export function parseFlexibleDateToIso(raw: string | null | undefined): string | undefined {
  const txt = String(raw || "").replace(/\s+/g, " ").trim();
  if (!txt) return undefined;

  if (/^\d{4}-\d{2}-\d{2}/.test(txt)) {
    return txt.slice(0, 10);
  }

  const dmy = txt.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${dmy[3]}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  const idMatch = txt.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (idMatch) {
    const mm = INDONESIAN_MONTHS[idMatch[2].toLowerCase()];
    const d = Number(idMatch[1]);
    if (mm && d >= 1 && d <= 31) {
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

  const sepMatch = txt.match(/^([^,\/]+?)\s*[,\/]\s*(.+)$/);
  if (sepMatch) {
    const place = sepMatch[1].trim() || undefined;
    const dateIso = parseFlexibleDateToIso(sepMatch[2].trim());
    return {
      birth_place: place,
      birth_date: dateIso,
    };
  }

  return { birth_place: txt };
}

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function similarityScore(a: string, b: string): number {
  const wordsA = new Set(
    normalizeName(a)
      .split(" ")
      .filter((w) => w.length >= 3)
  );
  const wordsB = new Set(
    normalizeName(b)
      .split(" ")
      .filter((w) => w.length >= 3)
  );
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let hits = 0;
  wordsA.forEach((w) => {
    if (wordsB.has(w)) hits++;
  });
  return hits / Math.max(wordsA.size, wordsB.size);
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
}): Promise<{ buffer: ArrayBuffer; fileName: string; exportedCount: number; truncatedCount: number }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();

  const sortedTps = [...params.tps].sort((a, b) => {
    if (a.target_semester !== b.target_semester) return a.target_semester - b.target_semester;
    return a.tp_code.localeCompare(b.tp_code);
  });

  let truncatedCount = 0;
  const prepared = sortedTps.slice(0, 100).map((tp) => {
    const condensed = condenseForEraporTp(tp.description);
    if (tp.description.trim().length > 100) truncatedCount++;
    return {
      tingkat: params.activeGrade.grade_number,
      fase: params.activeGrade.phase_code,
      semester: tp.target_semester,
      text: condensed,
    };
  });

  if (params.templateBuffer) {
    await wb.xlsx.load(params.templateBuffer);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Sheet Worksheet pada template e-Rapor SD tidak ditemukan.");

    const maxRows = Math.max(103, 3 + prepared.length);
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
      ws.getCell(r, 2).value = null;
      ws.getCell(r, 3).value = null;
      ws.getCell(r, 4).value = null;
      ws.getCell(r, 5).value = null;
    }
  } else {
    const ws = wb.addWorksheet("Worksheet");
    const dapodikCode = inferDapodikSubjectCode(params.subject);

    ws.getCell("A1").value = `FORMAT IMPORT TP  ${params.subject.name.toUpperCase()}  , JENJANG SD`;
    ws.getCell("A1").font = { bold: true, size: 12 };
    if (dapodikCode) {
      const numCode = Number(dapodikCode);
      ws.getCell("C2").value = Number.isFinite(numCode) ? numCode : dapodikCode;
    }
    ws.getCell("D2").value = "SD";
    ws.getRow(2).height = 4;

    const headerRow = ws.getRow(3);
    const headers = [
      "NO",
      "TINGKAT",
      "FASE",
      "SEMESTER",
      "TUJUAN PEMBELAJARAN (Maximal 100 Karakter)",
    ];
    headerRow.height = 24;
    headers.forEach((h, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
      cell.alignment = { vertical: "middle", horizontal: idx === 4 ? "left" : "center" };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });

    for (let i = 0; i < 100; i++) {
      const r = 4 + i;
      const item = prepared[i];
      const row = ws.getRow(r);
      row.getCell(1).value = i + 1;
      row.getCell(2).value = item ? item.tingkat : null;
      row.getCell(3).value = item ? item.fase : null;
      row.getCell(4).value = item ? item.semester : null;
      row.getCell(5).value = item ? item.text : null;

      for (let c = 1; c <= 5; c++) {
        const cell = row.getCell(c);
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: c === 5 ? "left" : "center",
          wrapText: c === 5,
        };
      }

      row.getCell(2).dataValidation = { type: "list", allowBlank: true, formulae: ['"1, 2, 3, 4, 5, 6"'] };
      row.getCell(3).dataValidation = { type: "list", allowBlank: true, formulae: ['"A, B, C"'] };
      row.getCell(4).dataValidation = { type: "list", allowBlank: true, formulae: ['"1, 2"'] };
      row.getCell(5).dataValidation = { type: "custom", allowBlank: true, formulae: [`LEN(E${r})<=100`] };
    }

    ws.getColumn(1).width = 6;
    ws.getColumn(2).width = 11;
    ws.getColumn(3).width = 9;
    ws.getColumn(4).width = 12;
    ws.getColumn(5).width = 76;
  }

  const out = await wb.xlsx.writeBuffer();
  const safeName = params.subject.name.replace(/[^a-zA-Z0-9]+/g, "_");
  return {
    buffer: out as ArrayBuffer,
    fileName: `f_tp__${safeName}_siap_import.xlsx`,
    exportedCount: prepared.length,
    truncatedCount,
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
}

export interface ParsedEraporNilaiTemplate {
  title: string;
  lastRow: number;
  rombelId: string;
  dapodikSubjectCode: string;
  tpColumns: ParsedEraporTpCol[];
  students: ParsedEraporNilaiStudent[];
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
  if (score === null || Number.isNaN(score) || score < 1 || score > 100) return "Kosong";
  const vals = Object.values(tpStatuses);
  const tr = vals.filter((v) => v === "R").length;
  const op = vals.filter((v) => v === "T").length;
  if (score === 100) {
    return tr === 0 && (tpColCount === 0 || op > 0) ? "Valid" : "Tidak Valid";
  }
  if (tpColCount === 0) return "Valid";
  return tr > 0 && tr + op > 0 ? "Valid" : "Tidak Valid";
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
  const endColNum = Number(ws.getCell("B1").value) || 15;
  const rawLastRow = Number(ws.getCell("B2").value) || 0;
  const rombelId = cellText(ws.getCell("C2").value);
  const dapodikSubjectCode = cellText(ws.getCell("D2").value);

  const h3 = cellText(ws.getCell("A3").value).toUpperCase();
  const f3 = cellText(ws.getCell("F3").value).toUpperCase();
  if (h3 !== "NO" || !f3.includes("NAMA")) {
    throw new Error(
      "File yang diunggah bukan template Format Import Nilai Rapor e-Rapor SD (f_nilai_*.xlsx)."
    );
  }

  // Temukan kolom VALIDASI atau akhir kolom TP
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
    tpColumns.push({
      colIndex: c,
      colLetter: colNumberToLetter(c),
      tpUuid: cellText(ws.getCell(4, c).value),
      tpText: cellText(ws.getCell(5, c).value),
      tpCode: cellText(ws.getCell(6, c).value),
    });
  }

  const students: ParsedEraporNilaiStudent[] = [];
  const probeLimit = rawLastRow > 6 ? rawLastRow : ws.rowCount;
  for (let r = 7; r <= probeLimit; r++) {
    const noRaw = cellText(ws.getCell(r, 1).value);
    const name = cellText(ws.getCell(r, 6).value);
    const nisn = cellText(ws.getCell(r, 5).value);
    if (!name || name.toUpperCase().startsWith("KETERANGAN")) break;

    const gVal = cellText(ws.getCell(r, 7).value);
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
    tpColumns,
    students,
  };
}

export function matchAndFillEraporNilai(params: {
  parsed: ParsedEraporNilaiTemplate;
  gradeRows: SubjectGradeRow[];
  tps: TujuanPembelajaran[];
}): MatchedEraporNilaiRow[] {
  const byNisn = new Map<string, SubjectGradeRow>();
  const byName = new Map<string, SubjectGradeRow>();
  for (const gr of params.gradeRows) {
    if (gr.nisn?.trim()) byNisn.set(gr.nisn.trim(), gr);
    byName.set(normalizeName(gr.student_name), gr);
  }

  const tpTextById = new Map(params.tps.map((t) => [t.id, t.description]));

  return params.parsed.students.map((st) => {
    let matched: SubjectGradeRow | undefined;
    let matchedBy: MatchedEraporNilaiRow["matchedBy"] = "TIDAK_COCOK";

    if (st.nisn && byNisn.has(st.nisn)) {
      matched = byNisn.get(st.nisn);
      matchedBy = "NISN";
    } else if (byName.has(normalizeName(st.studentName))) {
      matched = byName.get(normalizeName(st.studentName));
      matchedBy = "NAMA";
    }

    const rawScore = matched?.final_score ?? null;
    const score =
      rawScore !== null && !Number.isNaN(rawScore)
        ? Math.max(1, Math.min(100, Math.round(rawScore)))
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

      const findBestCol = (tpIds: string[], excludeCols: Set<number>): number | null => {
        let bestCol: number | null = null;
        let bestScore = 0.2;
        for (const id of tpIds) {
          const text = tpTextById.get(id);
          if (!text) continue;
          for (const col of cols) {
            if (excludeCols.has(col.colIndex)) continue;
            const sim = similarityScore(text, col.tpText);
            if (sim > bestScore) {
              bestScore = sim;
              bestCol = col.colIndex;
            }
          }
        }
        return bestCol;
      };

      const used = new Set<number>();
      for (const id of optIds) {
        const text = tpTextById.get(id);
        if (!text) continue;
        let hitCol: number | null = null;
        let best = 0.3;
        for (const col of cols) {
          const s = similarityScore(text, col.tpText);
          if (s > best) {
            best = s;
            hitCol = col.colIndex;
          }
        }
        if (hitCol !== null) {
          tpStatuses[hitCol] = "T";
          used.add(hitCol);
        }
      }

      if (score === 100) {
        // Nilai 100 terlarang memiliki R, minimal 1 T
        if (used.size === 0) {
          tpStatuses[cols[0].colIndex] = "T";
        }
      } else {
        // Nilai 1-99 wajib >= 1 R (dan >= 1 T jika tersedia >= 2 TP)
        let rCol = findBestCol(impIds, used);
        if (rCol === null) {
          const unused = cols.find((c) => !used.has(c.colIndex));
          rCol = unused ? unused.colIndex : cols[cols.length - 1].colIndex;
        }
        tpStatuses[rCol] = "R";

        if (cols.length >= 2) {
          const hasT = Object.values(tpStatuses).some((v) => v === "T");
          if (!hasT) {
            const firstOther = cols.find((c) => c.colIndex !== rCol);
            if (firstOther) tpStatuses[firstOther.colIndex] = "T";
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
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada template nilai tidak ditemukan.");

  for (const row of params.rows) {
    ws.getCell(row.rowIndex, 7).value = row.score !== null ? row.score : null;
    for (const col of params.tpColumns) {
      const flag = row.tpStatuses[col.colIndex];
      ws.getCell(row.rowIndex, col.colIndex).value = flag || null;
    }
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export interface EraporImportedStudent {
  attendance_number: number;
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
}

export async function parseStudentsFromEraporExcel(
  buffer: ArrayBuffer
): Promise<EraporImportedStudent[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Excel tidak ditemukan.");

  const out: EraporImportedStudent[] = [];

  // Format 1: f_nilai_*.xlsx (F3 = NAMA SISWA, E3 = NISN, mulai baris 7)
  if (
    cellText(ws.getCell("A3").value).toUpperCase() === "NO" &&
    cellText(ws.getCell("E3").value).toUpperCase() === "NISN" &&
    cellText(ws.getCell("F3").value).toUpperCase().includes("NAMA")
  ) {
    const rawLast = Number(ws.getCell("B2").value) || ws.rowCount;
    for (let r = 7; r <= rawLast; r++) {
      const name = cellText(ws.getCell(r, 6).value);
      const nisn = cellText(ws.getCell(r, 5).value).replace(/[^0-9]/g, "");
      if (!name || name.toUpperCase().startsWith("KETERANGAN")) break;
      out.push({
        attendance_number: Number(cellText(ws.getCell(r, 1).value)) || out.length + 1,
        nisn: nisn || undefined,
        full_name: name,
      });
    }
    return out;
  }

  // Format 2: Export DataTables /data_siswa_walas maupun template 13-kolom WanDrone
  let headerRowIdx = -1;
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
    phone: 0,
  };
  for (let r = 1; r <= Math.min(12, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const texts: string[] = [];
    for (let c = 1; c <= Math.min(20, ws.columnCount); c++) {
      texts.push(cellText(row.getCell(c).value).toLowerCase());
    }
    const namePos = texts.findIndex((t) => t.includes("nama") && !t.includes("ayah") && !t.includes("ibu") && !t.includes("wali"));
    if (namePos !== -1 && texts.some((t) => t.includes("nisn") || t === "nis" || t.includes("nis /") || t.includes("nis "))) {
      headerRowIdx = r;
      colIdx.name = namePos + 1;
      const findCol = (pred: (t: string) => boolean) => {
        const idx = texts.findIndex(pred);
        return idx !== -1 ? idx + 1 : 0;
      };
      colIdx.no = findCol((t) => t === "no" || t === "no." || t.includes("absen") || t.includes("urut"));
      colIdx.nisn = findCol((t) => t.includes("nisn"));
      colIdx.nis = findCol((t) => t === "nis" || (t.includes("nis") && !t.includes("nisn")));
      colIdx.nik = findCol((t) => t === "nik" || t.includes("nik "));
      colIdx.jk = findCol((t) => t === "jk" || t === "l/p" || t.includes("kelamin"));
      colIdx.birthPlace = findCol((t) => t.includes("tempat lahir") || t === "tmp lahir");
      colIdx.birthDate = findCol((t) => t.includes("tanggal lahir") || t.includes("tgl lahir"));
      colIdx.ttl = findCol((t) => t === "ttl" || t.includes("tempat, tgl") || t.includes("tempat, tanggal"));
      colIdx.agama = findCol((t) => t.includes("agama"));
      colIdx.address = findCol((t) => t.includes("alamat"));
      colIdx.father = findCol((t) => t.includes("ayah"));
      colIdx.mother = findCol((t) => t.includes("ibu"));
      colIdx.phone = findCol((t) => t.includes("hp") || t.includes("telp") || t.includes("telepon"));
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      "Format Excel e-Rapor SD tidak dikenali. Unggah file f_nilai_*.xlsx atau ekspor Excel dari menu Data Siswa e-Rapor SD."
    );
  }

  for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
    const name = cellText(ws.getCell(r, colIdx.name).value);
    if (!name || name.startsWith("Contoh:") || /^keterangan\b/i.test(name)) continue;

    const jkRaw = colIdx.jk ? cellText(ws.getCell(r, colIdx.jk).value).toUpperCase() : "";
    const gender: "L" | "P" | undefined =
      jkRaw.startsWith("P") || jkRaw === "PEREMPUAN" || jkRaw === "WANITA"
        ? "P"
        : jkRaw.startsWith("L") || jkRaw === "LAKI-LAKI" || jkRaw === "LAKI"
        ? "L"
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
    const nisnRaw = colIdx.nisn ? cellText(ws.getCell(r, colIdx.nisn).value).replace(/[^0-9]/g, "") : "";
    const nikRaw = colIdx.nik ? cellText(ws.getCell(r, colIdx.nik).value).replace(/[^0-9]/g, "") : "";
    const noRaw = colIdx.no ? Number(cellText(ws.getCell(r, colIdx.no).value)) : NaN;

    out.push({
      attendance_number: Number.isFinite(noRaw) && noRaw > 0 ? noRaw : out.length + 1,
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
      guardian_phone: (colIdx.phone ? cellText(ws.getCell(r, colIdx.phone).value) : "") || undefined,
    });
  }
  return out;
}

export interface ParsedEraporTpImportRow {
  tingkat?: number;
  fase?: string;
  semester: 1 | 2;
  description: string;
}

export async function parseTpsFromEraporExcel(
  buffer: ArrayBuffer
): Promise<ParsedEraporTpImportRow[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Sheet Worksheet pada file TP tidak ditemukan.");

  let headerRow = 3;
  let colTingkat = 2;
  let colFase = 3;
  let colSemester = 4;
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
    if (descIdx !== -1) {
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
      "Format Excel TP tidak dikenali. Gunakan file f_tp_*.xlsx resmi e-Rapor SD atau hasil ekspor TP WanDrone."
    );
  }

  const out: ParsedEraporTpImportRow[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const desc = cellText(ws.getCell(r, colDesc).value);
    if (!desc || desc.length < 4 || /^keterangan\b/i.test(desc)) continue;
    const tVal = Number(cellText(ws.getCell(r, colTingkat).value));
    const fVal = cellText(ws.getCell(r, colFase).value).toUpperCase();
    const sRaw = cellText(ws.getCell(r, colSemester).value).toLowerCase();
    const sem: 1 | 2 = sRaw.includes("2") || sRaw.includes("genap") ? 2 : 1;
    out.push({
      tingkat: Number.isFinite(tVal) && tVal >= 1 && tVal <= 6 ? tVal : undefined,
      fase: fVal || undefined,
      semester: sem,
      description: desc,
    });
  }
  return out;
}

export function mapTpFlagsFromColumns(
  statuses: Record<number, "" | "T" | "R">,
  tpColumns: ParsedEraporTpCol[],
  wandroneTps: TujuanPembelajaran[]
): { optimalTpIds: string[]; improvementTpIds: string[] } {
  const optimalTpIds: string[] = [];
  const improvementTpIds: string[] = [];

  for (const col of tpColumns) {
    const flag = statuses[col.colIndex];
    if (flag !== "T" && flag !== "R") continue;
    let bestTp: TujuanPembelajaran | null = null;
    let bestScore = 0.25;
    for (const tp of wandroneTps) {
      const sim = similarityScore(col.tpText || col.tpCode, tp.description);
      if (sim > bestScore) {
        bestScore = sim;
        bestTp = tp;
      }
    }
    if (!bestTp) continue;
    if (flag === "T" && !optimalTpIds.includes(bestTp.id)) optimalTpIds.push(bestTp.id);
    if (flag === "R" && !improvementTpIds.includes(bestTp.id)) improvementTpIds.push(bestTp.id);
  }

  return { optimalTpIds, improvementTpIds };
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
      "File yang diunggah bukan template Format Nilai Ekstrakurikuler e-Rapor SD (f_nilai_ekskulwalas_*.xlsx)."
    );
  }

  const outRows: MatchedEraporEkskulRow[] = [];
  for (let r = 4; r <= ws.rowCount; r++) {
    const stuName = cellText(ws.getCell(r, 2).value);
    const nisn = cellText(ws.getCell(r, 9).value);
    const eksName = cellText(ws.getCell(r, 11).value);
    if (!stuName && !eksName) continue;

    const found = params.ekskulRows.find((e) => {
      const sameStu =
        (nisn && (e.nisn === nisn || e.nis === nisn)) ||
        normalizeName(e.student_name) === normalizeName(stuName);
      const sameEks = !eksName || normalizeName(e.extracurricular_name) === normalizeName(eksName);
      return sameStu && sameEks;
    });

    const eraporPred = cellText(ws.getCell(r, 12).value);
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
      ws.getCell(r, 12).value = pred;
      ws.getCell(r, 13).value = desc;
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

  if (params.writeFile) {
    return {
      rows: outRows,
      outputBuffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    };
  }
  return { rows: outRows };
}
