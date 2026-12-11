import type {
  AttendanceAndNoteRow,
  P5AssessmentRow,
  P5Project,
  StudentExtracurricularRow,
} from "../types";
import { formatPromotionLabel, sanitizeExcelText } from "./eraporSdBridge";

export interface ZipEntryInput {
  path: string;
  data: ArrayBuffer | Uint8Array | string;
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function createZipBlob(entries: ZipEntryInput[]): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const entry of entries) {
    zip.file(entry.path, entry.data);
  }
  return zip.generateAsync({ type: "blob" });
}

export async function downloadEntriesAsZip(
  entries: ZipEntryInput[],
  zipFileName: string
): Promise<void> {
  const blob = await createZipBlob(entries);
  triggerBlobDownload(blob, zipFileName);
}

const EXCEL_THIN_BORDER = {
  top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
  left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
  right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
};

function estimateWrappedRowHeight(texts: Array<{ text: string; width: number }>): number {
  let maxLines = 1;
  for (const item of texts) {
    const clean = (item.text ?? "").trim();
    if (!clean) continue;
    const charsPerLine = Math.max(12, Math.floor(item.width * 0.92));
    const lines = clean
      .split(/\r?\n/)
      .reduce((sum, seg) => sum + Math.max(1, Math.ceil(seg.length / charsPerLine)), 0);
    if (lines > maxLines) maxLines = lines;
  }
  return Math.max(22, maxLines * 15 + 8);
}

export async function buildAttendanceAndNotesExcel(params: {
  className: string;
  gradeLabel: string;
  rows: AttendanceAndNoteRow[];
  nisnByEnrollmentId?: Record<string, string>;
}): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "E-RAPORT By WanDrone APP";
  const ws = wb.addWorksheet("Absensi & Catatan Wali Kelas", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
  });

  ws.mergeCells("A1:H1");
  ws.getCell("A1").value = sanitizeExcelText(
    `REKAP KEHADIRAN & CATATAN WALI KELAS — ${params.className} (${params.gradeLabel})`
  );
  ws.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
  ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 26;

  ws.getRow(2).height = 8;

  const header = ws.addRow([
    "NO",
    "NISN",
    "NAMA SISWA",
    "SAKIT",
    "IZIN",
    "TANPA KETERANGAN",
    "STATUS KENAIKAN",
    "CATATAN WALI KELAS",
  ]);
  header.height = 26;
  header.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = EXCEL_THIN_BORDER;
  });

  params.rows.forEach((r, idx) => {
    const nisn = params.nisnByEnrollmentId?.[r.student_enrollment_id] ?? "";
    const promo = formatPromotionLabel(r.promotion_status, r.next_grade_label);
    const note = r.teacher_note ?? "";
    const dataRow = ws.addRow([
      r.attendance_number ?? idx + 1,
      sanitizeExcelText(nisn),
      sanitizeExcelText(r.student_name),
      r.sick_days,
      r.permission_days,
      r.absent_days,
      sanitizeExcelText(promo),
      sanitizeExcelText(note),
    ]);
    dataRow.height = estimateWrappedRowHeight([
      { text: r.student_name, width: 30 },
      { text: promo, width: 24 },
      { text: note, width: 58 },
    ]);
    const zebra = idx % 2 === 1;
    dataRow.eachCell((cell, colIdx) => {
      cell.border = EXCEL_THIN_BORDER;
      if (zebra) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
      cell.alignment = {
        vertical: "middle",
        horizontal: colIdx === 1 || colIdx === 2 || (colIdx >= 4 && colIdx <= 6) ? "center" : "left",
        wrapText: colIdx === 3 || colIdx >= 7,
      };
    });
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 30;
  ws.getColumn(4).width = 10;
  ws.getColumn(5).width = 10;
  ws.getColumn(6).width = 20;
  ws.getColumn(7).width = 24;
  ws.getColumn(8).width = 58;

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export function buildAttendanceNotesPlainText(params: {
  className: string;
  rows: AttendanceAndNoteRow[];
}): string {
  const lines: string[] = [
    `CATATAN WALI KELAS & KEHADIRAN - ${params.className}`,
    "=".repeat(60),
    "",
  ];
  params.rows.forEach((r, idx) => {
    const no = r.attendance_number ?? idx + 1;
    const note = (r.teacher_note || "").trim() || "(Belum diisi)";
    const promo = formatPromotionLabel(r.promotion_status, r.next_grade_label);
    lines.push(
      `${no}. ${r.student_name} | Sakit: ${r.sick_days}, Izin: ${r.permission_days}, Tanpa Keterangan: ${r.absent_days}${
        promo ? ` | Keputusan: ${promo}` : ""
      }`
    );
    lines.push(`   Catatan: ${note}`);
    lines.push("");
  });
  return lines.join("\n");
}

export async function buildEkskulRecapExcel(params: {
  className: string;
  gradeLabel: string;
  rows: StudentExtracurricularRow[];
}): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "E-RAPORT By WanDrone APP";
  const ws = wb.addWorksheet("Rekap Ekstrakurikuler", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
  });

  ws.mergeCells("A1:F1");
  ws.getCell("A1").value = sanitizeExcelText(
    `REKAP NILAI EKSTRAKURIKULER — ${params.className} (${params.gradeLabel})`
  );
  ws.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
  ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 26;

  ws.getRow(2).height = 8;

  const header = ws.addRow([
    "NO",
    "NISN",
    "NAMA SISWA",
    "EKSTRAKURIKULER",
    "PREDIKAT",
    "DESKRIPSI",
  ]);
  header.height = 26;
  header.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = EXCEL_THIN_BORDER;
  });

  params.rows.forEach((r, idx) => {
    const desc = r.description || "-";
    const dataRow = ws.addRow([
      idx + 1,
      sanitizeExcelText(r.nisn ?? ""),
      sanitizeExcelText(r.student_name),
      sanitizeExcelText(r.extracurricular_name),
      sanitizeExcelText(r.predicate),
      sanitizeExcelText(desc),
    ]);
    dataRow.height = estimateWrappedRowHeight([
      { text: r.student_name, width: 30 },
      { text: r.extracurricular_name, width: 24 },
      { text: desc, width: 52 },
    ]);
    const zebra = idx % 2 === 1;
    dataRow.eachCell((cell, colIdx) => {
      cell.border = EXCEL_THIN_BORDER;
      if (zebra) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
      cell.alignment = {
        vertical: "middle",
        horizontal: colIdx === 1 || colIdx === 2 || colIdx === 5 ? "center" : "left",
        wrapText: colIdx === 3 || colIdx === 4 || colIdx === 6,
      };
    });
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 30;
  ws.getColumn(4).width = 24;
  ws.getColumn(5).width = 18;
  ws.getColumn(6).width = 52;

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

const KOKURIKULER_RUBRIC_LABEL: Record<string, string> = {
  Berkembang: "1 (Berkembang)",
  Cakap: "2 (Cakap)",
  Mahir: "3 (Mahir)",
  MB: "MB — Berkembang (Manual jika belum tercapai)",
  SB: "SB — 1 (Berkembang)",
  BSH: "BSH — 2 (Cakap)",
  SAB: "SAB — 3 (Mahir)",
};

export async function buildKokurikulerRecapExcel(params: {
  className: string;
  gradeLabel: string;
  projects: P5Project[];
  assessmentsByProject: Record<string, P5AssessmentRow[]>;
  nisnByEnrollmentId?: Record<string, string>;
}): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "E-RAPORT By WanDrone APP";
  const ws = wb.addWorksheet("Rekap Kokurikuler SD", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
  });

  ws.mergeCells("A1:I1");
  ws.getCell("A1").value = sanitizeExcelText(
    `REKAP ASESMEN KOKURIKULER (8 DIMENSI PROFIL LULUSAN) — ${params.className} (${params.gradeLabel})`
  );
  ws.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
  ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 26;

  ws.getRow(2).height = 8;

  const header = ws.addRow([
    "NO",
    "NISN",
    "NAMA SISWA",
    "KEGIATAN / PROYEK",
    "TEMA",
    "DIMENSI PROFIL LULUSAN",
    "KODE",
    "CAPAIAN RUBRIK",
    "CATATAN PERKEMBANGAN",
  ]);
  header.height = 26;
  header.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = EXCEL_THIN_BORDER;
  });

  let no = 1;
  for (const proj of params.projects) {
    const rows = params.assessmentsByProject[proj.id] ?? [];
    for (const r of rows) {
      const nisn = params.nisnByEnrollmentId?.[r.student_enrollment_id] ?? "";
      const rubricLbl = KOKURIKULER_RUBRIC_LABEL[r.achievement_level] ?? r.achievement_level;
      const note = r.process_note ?? "";
      const dataRow = ws.addRow([
        no,
        sanitizeExcelText(nisn),
        sanitizeExcelText(r.student_name),
        sanitizeExcelText(proj.project_title),
        sanitizeExcelText(proj.theme_name),
        sanitizeExcelText(r.dimension_name),
        r.achievement_level,
        rubricLbl,
        sanitizeExcelText(note),
      ]);
      dataRow.height = estimateWrappedRowHeight([
        { text: r.student_name, width: 28 },
        { text: proj.project_title, width: 28 },
        { text: r.dimension_name, width: 34 },
        { text: note, width: 48 },
      ]);
      const zebra = no % 2 === 0;
      dataRow.eachCell((cell, colIdx) => {
        cell.border = EXCEL_THIN_BORDER;
        if (zebra) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
        cell.alignment = {
          vertical: "middle",
          horizontal: colIdx === 1 || colIdx === 2 || colIdx === 7 ? "center" : "left",
          wrapText: colIdx >= 3 && colIdx !== 7,
        };
      });
      no++;
    }
  }

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 28;
  ws.getColumn(4).width = 28;
  ws.getColumn(5).width = 24;
  ws.getColumn(6).width = 34;
  ws.getColumn(7).width = 8;
  ws.getColumn(8).width = 26;
  ws.getColumn(9).width = 48;

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export function buildKokurikulerNotesPlainText(params: {
  className: string;
  projects: P5Project[];
  assessmentsByProject: Record<string, P5AssessmentRow[]>;
}): string {
  const lines: string[] = [
    `REKAP KOKURIKULER SD (8 DIMENSI PROFIL LULUSAN) - ${params.className}`,
    "=".repeat(64),
    "",
  ];
  for (const proj of params.projects) {
    lines.push(`Kegiatan: ${proj.project_title} | Tema: ${proj.theme_name}`);
    if (proj.activity_form) lines.push(`Bentuk  : ${proj.activity_form}`);
    lines.push("-".repeat(64));
    const rows = params.assessmentsByProject[proj.id] ?? [];
    for (const r of rows) {
      const lbl = KOKURIKULER_RUBRIC_LABEL[r.achievement_level] ?? r.achievement_level;
      lines.push(
        `- ${r.student_name} | ${r.dimension_name}: ${r.achievement_level} (${lbl})${
          r.process_note ? ` — ${r.process_note}` : ""
        }`
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}
