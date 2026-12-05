import type {
  AttendanceAndNoteRow,
  StudentExtracurricularRow,
} from "../types";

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
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
}): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Absensi & Catatan Wali Kelas");

  ws.addRow([
    `REKAP KEHADIRAN & CATATAN WALI KELAS - ${params.className} (${params.gradeLabel})`,
  ]);
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.addRow([]);
  const header = ws.addRow([
    "NO",
    "NAMA SISWA",
    "SAKIT",
    "IZIN",
    "ALPA",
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
    ws.addRow([
      r.attendance_number ?? idx + 1,
      r.student_name,
      r.sick_days,
      r.permission_days,
      r.absent_days,
      r.promotion_status ?? "",
      r.teacher_note || "Pertahankan semangat belajar dan kedisiplinan.",
    ]);
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 30;
  ws.getColumn(3).width = 9;
  ws.getColumn(4).width = 9;
  ws.getColumn(5).width = 9;
  ws.getColumn(6).width = 18;
  ws.getColumn(7).width = 58;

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
    const note = r.teacher_note || "Pertahankan semangat belajar dan kedisiplinan.";
    lines.push(
      `${no}. ${r.student_name} | Sakit: ${r.sick_days}, Izin: ${r.permission_days}, Alpa: ${r.absent_days}`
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
    `REKAP NILAI EKSTRAKURIKULER - ${params.className} (${params.gradeLabel})`,
  ]);
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.addRow([]);
  const header = ws.addRow([
    "NO",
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
      r.student_name,
      r.extracurricular_name,
      r.predicate,
      r.description || "-",
    ]);
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 30;
  ws.getColumn(3).width = 24;
  ws.getColumn(4).width = 16;
  ws.getColumn(5).width = 52;

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
