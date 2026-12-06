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

export async function buildAttendanceAndNotesExcel(params: {
  className: string;
  gradeLabel: string;
  rows: AttendanceAndNoteRow[];
  nisnByEnrollmentId?: Record<string, string>;
}): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Absensi & Catatan Wali Kelas");

  ws.addRow([
    sanitizeExcelText(
      `REKAP KEHADIRAN & CATATAN WALI KELAS - ${params.className} (${params.gradeLabel})`
    ),
  ]);
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.addRow([]);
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
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  params.rows.forEach((r, idx) => {
    const nisn = params.nisnByEnrollmentId?.[r.student_enrollment_id] ?? "";
    ws.addRow([
      r.attendance_number ?? idx + 1,
      sanitizeExcelText(nisn),
      sanitizeExcelText(r.student_name),
      r.sick_days,
      r.permission_days,
      r.absent_days,
      sanitizeExcelText(formatPromotionLabel(r.promotion_status, r.next_grade_label)),
      sanitizeExcelText(r.teacher_note ?? ""),
    ]);
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 30;
  ws.getColumn(4).width = 9;
  ws.getColumn(5).width = 9;
  ws.getColumn(6).width = 20;
  ws.getColumn(7).width = 22;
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
  const ws = wb.addWorksheet("Rekap Ekstrakurikuler");

  ws.addRow([
    sanitizeExcelText(`REKAP NILAI EKSTRAKURIKULER - ${params.className} (${params.gradeLabel})`),
  ]);
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.addRow([]);
  const header = ws.addRow([
    "NO",
    "NISN",
    "NAMA SISWA",
    "EKSTRAKURIKULER",
    "PREDIKAT",
    "DESKRIPSI",
  ]);
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0284C7" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  params.rows.forEach((r, idx) => {
    ws.addRow([
      idx + 1,
      sanitizeExcelText(r.nisn ?? ""),
      sanitizeExcelText(r.student_name),
      sanitizeExcelText(r.extracurricular_name),
      sanitizeExcelText(r.predicate),
      sanitizeExcelText(r.description || "-"),
    ]);
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 30;
  ws.getColumn(4).width = 24;
  ws.getColumn(5).width = 16;
  ws.getColumn(6).width = 52;

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

const KOKURIKULER_RUBRIC_LABEL: Record<string, string> = {
  MB: "Mulai Berkembang",
  SB: "Sedang Berkembang",
  BSH: "Berkembang Sesuai Harapan",
  SAB: "Sangat Berkembang",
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
  const ws = wb.addWorksheet("Rekap Kokurikuler SD");

  ws.addRow([
    sanitizeExcelText(
      `REKAP ASESMEN KOKURIKULER (8 DIMENSI PROFIL LULUSAN) - ${params.className} (${params.gradeLabel})`
    ),
  ]);
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.addRow([]);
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
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F766E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  let no = 1;
  for (const proj of params.projects) {
    const rows = params.assessmentsByProject[proj.id] ?? [];
    for (const r of rows) {
      const nisn = params.nisnByEnrollmentId?.[r.student_enrollment_id] ?? "";
      ws.addRow([
        no++,
        sanitizeExcelText(nisn),
        sanitizeExcelText(r.student_name),
        sanitizeExcelText(proj.project_title),
        sanitizeExcelText(proj.theme_name),
        sanitizeExcelText(r.dimension_name),
        r.achievement_level,
        KOKURIKULER_RUBRIC_LABEL[r.achievement_level] ?? r.achievement_level,
        sanitizeExcelText(r.process_note ?? ""),
      ]);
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
