import { useEffect, useState, type ReactNode } from "react";
import { Download, FileSpreadsheet, FileText, Loader2, Printer, X } from "lucide-react";
import { triggerA4Print } from "./A4DocumentShell";
import { ActionButton } from "./LoadingButton";

interface ParsedSheetPreview {
  name: string;
  colCount: number;
  rows: {
    rowNumber: number;
    cells: string[];
    kind: "banner" | "subtitle" | "header" | "summary" | "data" | "empty";
  }[];
}

function cellToPreviewText(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val);
  }
  if (val instanceof Date) {
    return val.toLocaleDateString("id-ID");
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((r) => String((r as { text?: unknown }).text ?? "")).join("");
    }
    if ("result" in obj && obj.result !== undefined && obj.result !== null) {
      return String(obj.result);
    }
    if ("text" in obj && obj.text !== undefined && obj.text !== null) {
      return String(obj.text);
    }
  }
  return String(val);
}

async function parseExcelBufferForPreview(buffer: ArrayBuffer): Promise<ParsedSheetPreview[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const sheets: ParsedSheetPreview[] = [];
  wb.eachSheet((ws) => {
    let maxCol = 0;
    const rawRows: { rowNumber: number; cells: string[]; firstFillArgb?: string; bold?: boolean }[] = [];

    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const cells: string[] = [];
      const limit = Math.max(row.cellCount, ws.columnCount || 0);
      if (limit > maxCol) maxCol = limit;
      let firstFillArgb: string | undefined;
      let hasBold = false;

      for (let c = 1; c <= limit; c++) {
        const cell = row.getCell(c);
        const txt = cellToPreviewText(cell.value);
        cells.push(txt);
        if (!firstFillArgb && cell.fill && cell.fill.type === "pattern") {
          const fg = (cell.fill as { fgColor?: { argb?: string } }).fgColor?.argb;
          if (fg) firstFillArgb = fg.toUpperCase();
        }
        if (cell.font?.bold) hasBold = true;
      }

      if (cells.some((x) => x.trim() !== "")) {
        rawRows.push({ rowNumber, cells, firstFillArgb, bold: hasBold });
      }
    });

    const normalizedRows = rawRows.map((r) => {
      const padded = Array.from({ length: maxCol }, (_, i) => r.cells[i] ?? "");
      const fill = r.firstFillArgb ?? "";
      const kind: ParsedSheetPreview["rows"][number]["kind"] =
        fill === "FF0A0E16"
          ? "banner"
          : fill === "FFF0FDFA"
          ? "subtitle"
          : fill === "FF0F766E" || fill === "FF0284C7"
          ? "header"
          : fill === "FFE2E8F0"
          ? "summary"
          : "data";
      return {
        rowNumber: r.rowNumber,
        cells: padded,
        kind,
      };
    });

    sheets.push({
      name: ws.name,
      colCount: maxCol,
      rows: normalizedRows,
    });
  });

  return sheets;
}

export type DocumentPreviewState =
  | {
      kind: "a4";
      title: string;
      fileName: string;
      content: ReactNode;
      onDownloadPdf: () => Promise<void>;
    }
  | {
      kind: "static_pdf";
      title: string;
      fileName: string;
      publicUrl: string;
      onDownloadPdf: () => Promise<void>;
    }
  | {
      kind: "excel";
      title: string;
      fileName: string;
      buffer: ArrayBuffer;
      onDownloadExcel: () => Promise<void>;
    };

export function DocumentPreviewModal({
  preview,
  busyDownload,
  onClose,
}: {
  preview: DocumentPreviewState | null;
  busyDownload: boolean;
  onClose: () => void;
}) {
  const [excelSheets, setExcelSheets] = useState<ParsedSheetPreview[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [loadingExcel, setLoadingExcel] = useState(false);
  const [excelErr, setExcelErr] = useState<string | null>(null);

  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview, onClose]);

  useEffect(() => {
    if (!preview || preview.kind !== "excel") {
      setExcelSheets([]);
      setActiveSheetIdx(0);
      setExcelErr(null);
      return;
    }
    let cancelled = false;
    setLoadingExcel(true);
    setExcelErr(null);
    setActiveSheetIdx(0);
    parseExcelBufferForPreview(preview.buffer)
      .then((parsed) => {
        if (!cancelled) setExcelSheets(parsed);
      })
      .catch((e) => {
        if (!cancelled) {
          setExcelErr(e instanceof Error ? e.message : "Gagal membaca pratinjau Excel.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingExcel(false);
      });
    return () => {
      cancelled = true;
    };
  }, [preview]);

  if (!preview) return null;

  const isPdf = preview.kind === "a4" || preview.kind === "static_pdf";
  const currentSheet = excelSheets[activeSheetIdx] ?? excelSheets[0] ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2 sm:p-4 print:static print:bg-white print:p-0">
      <div className="w-full max-w-6xl max-h-[94vh] flex flex-col rounded-xl bg-white border border-slate-300 shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:border-none print:shadow-none print:rounded-none">
        {/* Header Modal */}
        <div className="no-print px-4 py-3 bg-[#0A0E16] text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              {isPdf ? (
                <FileText className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <h3 className="font-display font-bold text-sm sm:text-base text-white truncate">
                Pratinjau: {preview.title}
              </h3>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  isPdf ? "bg-rose-500/20 text-rose-200 border border-rose-400/40" : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                }`}
              >
                {isPdf ? "PDF" : "XLSX"}
              </span>
            </div>
            <div className="text-[11px] text-[#9FB0C4] truncate">
              Nama file unduhan:{" "}
              <code className="text-[#2DD4BF] font-mono">{preview.fileName}</code>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {preview.kind === "a4" && (
              <ActionButton
                variant="soft"
                size="sm"
                icon={<Printer className="w-3.5 h-3.5 text-[#0F766E]" />}
                onClick={() => void triggerA4Print(preview.fileName)}
              >
                Cetak A4
              </ActionButton>
            )}
            <ActionButton
              variant="primary"
              size="sm"
              loading={busyDownload}
              loadingText="Mengunduh..."
              icon={<Download className="w-3.5 h-3.5" />}
              onClick={() =>
                void (preview.kind === "excel"
                  ? preview.onDownloadExcel()
                  : preview.onDownloadPdf())
              }
            >
              Unduh {isPdf ? "PDF" : "XLSX"}
            </ActionButton>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              title="Tutup"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#161F2E] hover:bg-slate-700 text-slate-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Isi Pratinjau */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-4 print:bg-white print:p-0 print:overflow-visible">
          {preview.kind === "a4" && <div className="space-y-4">{preview.content}</div>}

          {preview.kind === "static_pdf" && (
            <div className="space-y-2">
              <div className="rounded-lg bg-white border border-slate-300 overflow-hidden">
                <iframe
                  src={`${preview.publicUrl}#view=FitH`}
                  title={preview.title}
                  className="w-full h-[74vh] bg-white"
                />
              </div>
              <p className="text-[11px] text-slate-600 text-center">
                Jika pratinjau PDF tidak tampil pada browser seluler, gunakan tombol{" "}
                <strong>Unduh PDF</strong> di kanan atas untuk membuka berkas secara langsung.
              </p>
            </div>
          )}

          {preview.kind === "excel" && (
            <div className="space-y-3">
              {loadingExcel ? (
                <div className="rounded-lg bg-white border border-wan-line p-10 flex items-center justify-center gap-2 text-xs font-semibold text-wan-slate">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                  <span>Membaca lembar kerja Excel...</span>
                </div>
              ) : excelErr ? (
                <div className="rounded-lg bg-rose-50 border border-rose-300 p-4 text-xs text-rose-900 font-medium">
                  {excelErr}
                </div>
              ) : excelSheets.length === 0 ? (
                <div className="rounded-lg bg-white border border-wan-line p-8 text-center text-xs text-slate-600">
                  Lembar kerja Excel kosong.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {excelSheets.map((sh, idx) => (
                        <button
                          key={sh.name}
                          type="button"
                          onClick={() => setActiveSheetIdx(idx)}
                          className={`h-8 px-3 rounded-lg text-xs font-bold border transition-colors ${
                            idx === activeSheetIdx
                              ? "bg-[#0A0E16] text-[#2DD4BF] border-[#0A0E16]"
                              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          {sh.name}
                        </button>
                      ))}
                    </div>
                    {currentSheet && (
                      <span className="text-[11px] font-semibold text-slate-600">
                        {currentSheet.rows.length} baris · {currentSheet.colCount} kolom
                      </span>
                    )}
                  </div>

                  {currentSheet && (
                    <div className="rounded-lg bg-white border border-slate-300 shadow-sm overflow-x-auto max-h-[68vh]">
                      <table className="min-w-full border-collapse text-[11px]">
                        <tbody>
                          {currentSheet.rows.map((r) => {
                            if (r.kind === "banner" || r.kind === "subtitle") {
                              const firstNonEmpty =
                                r.cells.find((c) => c.trim() !== "") ?? "";
                              return (
                                <tr
                                  key={r.rowNumber}
                                  className={
                                    r.kind === "banner"
                                      ? "bg-[#0A0E16] text-white"
                                      : "bg-[#F0FDFA] text-[#0F766E]"
                                  }
                                >
                                  <td
                                    colSpan={Math.max(1, currentSheet.colCount)}
                                    className={`border border-slate-300 px-3 py-1.5 ${
                                      r.kind === "banner" ? "font-bold text-xs" : "italic text-[11px]"
                                    }`}
                                  >
                                    {firstNonEmpty}
                                  </td>
                                </tr>
                              );
                            }
                            return (
                              <tr
                                key={r.rowNumber}
                                className={
                                  r.kind === "header"
                                    ? "bg-[#0F766E] text-white font-bold"
                                    : r.kind === "summary"
                                    ? "bg-slate-200 text-slate-900 font-bold"
                                    : "even:bg-slate-50 hover:bg-teal-50/40"
                                }
                              >
                                {r.cells.map((val, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`border border-slate-300 px-2.5 py-1.5 align-top whitespace-pre-wrap break-words max-w-[280px] ${
                                      r.kind === "header"
                                        ? "text-center text-white"
                                        : "text-slate-800"
                                    }`}
                                  >
                                    {val}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
