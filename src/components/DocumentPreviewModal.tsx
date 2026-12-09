import { useEffect, useState, type ReactNode } from "react";
import { Download, Eye, FileSpreadsheet, FileText, Loader2, Printer, X } from "lucide-react";
import { triggerA4Print } from "./A4DocumentShell";
import { ActionButton } from "./LoadingButton";

interface ParsedCellPreview {
  col: number;
  text: string;
  colSpan: number;
  rowSpan: number;
  hiddenByMerge: boolean;
  align: "left" | "center" | "right";
  bold: boolean;
  italic: boolean;
  fillArgb?: string;
  textArgb?: string;
  isUuid?: boolean;
}

interface ParsedRowPreview {
  rowNumber: number;
  cells: ParsedCellPreview[];
  isBlankSpacer: boolean;
}

interface ParsedSheetPreview {
  name: string;
  colCount: number;
  colLetters: string[];
  colWidthsPx: number[];
  rows: ParsedRowPreview[];
  truncatedEmptyRowsCount: number;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function colIndexToLetters(idx1Based: number): string {
  let n = idx1Based;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseCellRef(ref: string): { col: number; row: number } | null {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  let col = 0;
  for (const ch of m[1].toUpperCase()) {
    col = col * 26 + (ch.charCodeAt(0) - 64);
  }
  return { col, row: Number(m[2]) };
}

function argbToCssHex(argb?: string): string | undefined {
  if (!argb) return undefined;
  const clean = argb.trim().toUpperCase();
  if (/^[0-9A-F]{8}$/.test(clean)) {
    return `#${clean.slice(2)}`;
  }
  if (/^[0-9A-F]{6}$/.test(clean)) {
    return `#${clean}`;
  }
  return undefined;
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function parseExcelBufferForPreview(buffer: ArrayBuffer): Promise<ParsedSheetPreview[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const sheets: ParsedSheetPreview[] = [];
  wb.eachSheet((ws) => {
    const merges: { startRow: number; startCol: number; endRow: number; endCol: number }[] = [];
    const rawMerges = (ws.model as { merges?: string[] } | undefined)?.merges ?? [];
    for (const range of rawMerges) {
      const [a, b] = range.split(":");
      if (!a || !b) continue;
      const p1 = parseCellRef(a);
      const p2 = parseCellRef(b);
      if (p1 && p2) {
        merges.push({
          startRow: Math.min(p1.row, p2.row),
          startCol: Math.min(p1.col, p2.col),
          endRow: Math.max(p1.row, p2.row),
          endCol: Math.max(p1.col, p2.col),
        });
      }
    }

    const mergeMasterMap = new Map<string, { rowSpan: number; colSpan: number }>();
    const mergedSlaveSet = new Set<string>();
    for (const m of merges) {
      mergeMasterMap.set(`${m.startRow}:${m.startCol}`, {
        rowSpan: m.endRow - m.startRow + 1,
        colSpan: m.endCol - m.startCol + 1,
      });
      for (let r = m.startRow; r <= m.endRow; r++) {
        for (let c = m.startCol; c <= m.endCol; c++) {
          if (r !== m.startRow || c !== m.startCol) {
            mergedSlaveSet.add(`${r}:${c}`);
          }
        }
      }
    }

    let maxCol = ws.columnCount || 0;
    const visibleRowNumbers: number[] = [];
    ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      if (row.hidden) return;
      if (row.cellCount > maxCol) maxCol = row.cellCount;
      visibleRowNumbers.push(rowNumber);
    });
    for (const m of merges) {
      if (m.endCol > maxCol) maxCol = m.endCol;
    }
    maxCol = Math.max(1, maxCol);

    // Pangkas baris kosong di ekor & deteksi baris template kosong bernomor (mis. f_tp 1..100)
    const isRowContentMeaningful = (rowNum: number): boolean => {
      const row = ws.getRow(rowNum);
      for (let c = 1; c <= maxCol; c++) {
        const txt = cellToPreviewText(row.getCell(c).value).trim();
        if (txt !== "") return true;
      }
      return false;
    };

    let lastMeaningfulIdx = visibleRowNumbers.length - 1;
    while (lastMeaningfulIdx >= 0 && !isRowContentMeaningful(visibleRowNumbers[lastMeaningfulIdx])) {
      lastMeaningfulIdx--;
    }
    const trimmedRowNums = visibleRowNumbers.slice(0, lastMeaningfulIdx + 1);

    // Deteksi baris template yang hanya berisi nomor urut di kolom A (kolom B..maxCol kosong)
    const isNumberOnlyTemplateRow = (rowNum: number): boolean => {
      if (maxCol < 2) return false;
      const row = ws.getRow(rowNum);
      const c1 = cellToPreviewText(row.getCell(1).value).trim();
      if (!/^\d+$/.test(c1)) return false;
      for (let c = 2; c <= maxCol; c++) {
        if (cellToPreviewText(row.getCell(c).value).trim() !== "") return false;
      }
      return true;
    };

    let lastRealDataIdx = trimmedRowNums.length - 1;
    while (lastRealDataIdx >= 0 && isNumberOnlyTemplateRow(trimmedRowNums[lastRealDataIdx])) {
      lastRealDataIdx--;
    }
    const trailingNumberedCount = trimmedRowNums.length - 1 - lastRealDataIdx;
    let truncatedEmptyRowsCount = 0;
    const finalRowNums =
      trailingNumberedCount > 5
        ? (() => {
            truncatedEmptyRowsCount = trailingNumberedCount - 3;
            return trimmedRowNums.slice(0, lastRealDataIdx + 4);
          })()
        : trimmedRowNums;

    const colLetters = Array.from({ length: maxCol }, (_, i) => colIndexToLetters(i + 1));
    const colWidthsPx = Array.from({ length: maxCol }, (_, i) => {
      const w = ws.getColumn(i + 1).width;
      if (!w) return 110;
      return Math.min(340, Math.max(48, Math.round(w * 7.5)));
    });

    const rows: ParsedRowPreview[] = finalRowNums.map((rowNumber) => {
      const row = ws.getRow(rowNumber);
      const cells: ParsedCellPreview[] = [];
      let hasAnyText = false;

      for (let c = 1; c <= maxCol; c++) {
        const key = `${rowNumber}:${c}`;
        const hiddenByMerge = mergedSlaveSet.has(key);
        const span = mergeMasterMap.get(key) ?? { rowSpan: 1, colSpan: 1 };
        const cell = row.getCell(c);
        const text = hiddenByMerge ? "" : cellToPreviewText(cell.value);
        if (text.trim() !== "") hasAnyText = true;

        const fillArgb =
          cell.fill && cell.fill.type === "pattern"
            ? (cell.fill as { fgColor?: { argb?: string } }).fgColor?.argb
            : undefined;
        const textArgb =
          cell.font?.color && typeof cell.font.color === "object"
            ? (cell.font.color as { argb?: string }).argb
            : undefined;

        const hAlign = cell.alignment?.horizontal;
        const align: "left" | "center" | "right" =
          hAlign === "center" ? "center" : hAlign === "right" ? "right" : "left";

        cells.push({
          col: c,
          text,
          colSpan: span.colSpan,
          rowSpan: span.rowSpan,
          hiddenByMerge,
          align,
          bold: Boolean(cell.font?.bold),
          italic: Boolean(cell.font?.italic),
          fillArgb,
          textArgb,
          isUuid: UUID_RE.test(text.trim()),
        });
      }

      return {
        rowNumber,
        cells,
        isBlankSpacer: !hasAnyText,
      };
    });

    sheets.push({
      name: ws.name,
      colCount: maxCol,
      colLetters,
      colWidthsPx,
      rows,
      truncatedEmptyRowsCount,
    });
  });

  return sheets;
}

export type DocumentPreviewState =
  | {
      kind: "generated_pdf";
      title: string;
      fileName: string;
      blob: Blob;
      pageCount: number;
      fallbackA4Content: ReactNode;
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
  const [pdfTab, setPdfTab] = useState<"pdf_blob" | "a4_layout">("pdf_blob");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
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
    if (!preview || preview.kind !== "generated_pdf") {
      setPdfBlobUrl(null);
      return;
    }
    setPdfTab("pdf_blob");
    const url = URL.createObjectURL(preview.blob);
    setPdfBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [preview]);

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

  const isPdf = preview.kind === "generated_pdf" || preview.kind === "static_pdf";
  const currentSheet = excelSheets[activeSheetIdx] ?? excelSheets[0] ?? null;

  return (
    <div className="fixed inset-0 z-50 w-screen h-screen flex flex-col bg-white print:static print:w-auto print:h-auto">
      {/* Header Fullscreen */}
      <div className="no-print px-4 sm:px-5 py-3 bg-[#0A0E16] text-white flex flex-wrap items-center justify-between gap-2.5 shrink-0 border-b border-[#232B38]">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            {isPdf ? (
              <FileText className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <h3 className="font-display font-bold text-sm sm:text-base text-white truncate">
              Pratinjau Berkas: {preview.title}
            </h3>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                isPdf
                  ? "bg-rose-500/20 text-rose-200 border border-rose-400/40"
                  : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
              }`}
            >
              {isPdf ? "PDF" : "XLSX"}
            </span>
            {preview.kind === "generated_pdf" && (
              <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#161F2E] text-[#CBD5E1] border border-[#232B38]">
                {preview.pageCount} Halaman · {formatBytes(preview.blob.size)}
              </span>
            )}
            {preview.kind === "excel" && (
              <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#161F2E] text-[#CBD5E1] border border-[#232B38]">
                {formatBytes(preview.buffer.byteLength)}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#9FB0C4] truncate">
            Nama file saat diunduh:{" "}
            <code className="text-[#2DD4BF] font-mono">{preview.fileName}</code>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {preview.kind === "generated_pdf" && pdfTab === "a4_layout" && (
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
            title="Tutup (Esc)"
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#161F2E] hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Tutup</span>
          </button>
        </div>
      </div>

      {/* Sub-bar Pemilih Mode Pratinjau untuk PDF Hasil Generate */}
      {preview.kind === "generated_pdf" && (
        <div className="no-print px-4 sm:px-5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-lg bg-white p-0.5 border border-slate-300">
            <button
              type="button"
              onClick={() => setPdfTab("pdf_blob")}
              className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md text-[11px] font-bold transition-colors ${
                pdfTab === "pdf_blob"
                  ? "bg-[#0A0E16] text-[#2DD4BF]"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> File PDF Asli (.pdf)
            </button>
            <button
              type="button"
              onClick={() => setPdfTab("a4_layout")}
              className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md text-[11px] font-bold transition-colors ${
                pdfTab === "a4_layout"
                  ? "bg-[#0A0E16] text-[#2DD4BF]"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Pratinjau Lembar A4
            </button>
          </div>
          <span className="text-[11px] text-slate-600">
            {pdfTab === "pdf_blob"
              ? "Menampilkan berkas PDF asli yang akan tersimpan saat Anda klik Unduh PDF."
              : "Mode pratinjau lembar A4 (direkomendasikan untuk perangkat seluler atau cetak langsung)."}
          </span>
        </div>
      )}

      {/* Isi Pratinjau Mengisi Penuh Sisa Layar */}
      <div className="flex-1 min-h-0 flex flex-col bg-slate-100 print:bg-white print:block print:overflow-visible">
        {preview.kind === "generated_pdf" && (
          <>
            {pdfTab === "pdf_blob" ? (
              <div className="flex-1 min-h-0 flex flex-col p-2 sm:p-3 gap-1.5">
                {pdfBlobUrl && (
                  <iframe
                    src={`${pdfBlobUrl}#view=FitH`}
                    title={preview.title}
                    className="w-full flex-1 min-h-0 rounded-lg border border-slate-300 bg-white shadow-sm"
                  />
                )}
                <p className="text-[11px] text-slate-600 text-center shrink-0">
                  Jika tampilan PDF tertahan di browser seluler, beralih ke tab{" "}
                  <button
                    type="button"
                    onClick={() => setPdfTab("a4_layout")}
                    className="font-bold text-[#0F766E] underline"
                  >
                    Pratinjau Lembar A4
                  </button>{" "}
                  atau langsung klik <strong>Unduh PDF</strong> di kanan atas.
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-4 print:p-0 print:overflow-visible">
                {preview.fallbackA4Content}
              </div>
            )}
          </>
        )}

        {preview.kind === "static_pdf" && (
          <div className="flex-1 min-h-0 flex flex-col p-2 sm:p-3 gap-1.5">
            <iframe
              src={`${preview.publicUrl}#view=FitH`}
              title={preview.title}
              className="w-full flex-1 min-h-0 rounded-lg border border-slate-300 bg-white shadow-sm"
            />
            <p className="text-[11px] text-slate-600 text-center shrink-0">
              Jika pratinjau PDF tidak tampil pada browser seluler, gunakan tombol{" "}
              <strong>Unduh PDF</strong> di kanan atas untuk membuka berkas secara langsung.
            </p>
          </div>
        )}

        {preview.kind === "excel" && (
          <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-4 gap-2.5">
            {loadingExcel ? (
              <div className="flex-1 rounded-lg bg-white border border-wan-line flex items-center justify-center gap-2 text-xs font-semibold text-wan-slate">
                <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                <span>Membaca lembar kerja Excel...</span>
              </div>
            ) : excelErr ? (
              <div className="rounded-lg bg-rose-50 border border-rose-300 p-4 text-xs text-rose-900 font-medium">
                {excelErr}
              </div>
            ) : excelSheets.length === 0 ? (
              <div className="flex-1 rounded-lg bg-white border border-wan-line flex items-center justify-center text-xs text-slate-600">
                Lembar kerja Excel kosong.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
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
                      Menampilkan {currentSheet.rows.length} baris · {currentSheet.colCount} kolom
                      {currentSheet.truncatedEmptyRowsCount > 0
                        ? ` (+${currentSheet.truncatedEmptyRowsCount} baris kosong template)`
                        : ""}
                    </span>
                  )}
                </div>

                {currentSheet && (
                  <div className="flex-1 min-h-0 rounded-lg bg-white border border-slate-300 shadow-sm overflow-auto">
                    <table className="min-w-full border-collapse text-[11px] bg-white">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-slate-200 text-slate-700">
                          <th className="sticky left-0 z-20 w-10 min-w-[40px] border border-slate-300 bg-slate-200 px-1.5 py-1 text-center font-mono text-[10px] font-bold">
                            #
                          </th>
                          {currentSheet.colLetters.map((letter, idx) => (
                            <th
                              key={letter}
                              style={{ minWidth: `${currentSheet.colWidthsPx[idx]}px` }}
                              className="border border-slate-300 bg-slate-200 px-2 py-1 text-center font-mono text-[10px] font-bold"
                            >
                              {letter}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {currentSheet.rows.map((r) => {
                          if (r.isBlankSpacer) {
                            return (
                              <tr key={r.rowNumber} className="h-2 bg-slate-50">
                                <td className="sticky left-0 z-10 border border-slate-200 bg-slate-100 text-center font-mono text-[9px] text-slate-400 px-1">
                                  {r.rowNumber}
                                </td>
                                <td
                                  colSpan={currentSheet.colCount}
                                  className="border border-slate-200 bg-slate-50"
                                />
                              </tr>
                            );
                          }
                          return (
                            <tr key={r.rowNumber} className="hover:bg-teal-50/30">
                              <td className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-1.5 py-1.5 text-center font-mono text-[10px] font-semibold text-slate-500">
                                {r.rowNumber}
                              </td>
                              {r.cells.map((cell) => {
                                if (cell.hiddenByMerge) return null;
                                const bgHex = argbToCssHex(cell.fillArgb);
                                const fgHex = argbToCssHex(cell.textArgb);
                                const isDarkBg =
                                  cell.fillArgb?.toUpperCase() === "FF0A0E16" ||
                                  cell.fillArgb?.toUpperCase() === "FF0F766E" ||
                                  cell.fillArgb?.toUpperCase() === "FF0284C7" ||
                                  cell.fillArgb?.toUpperCase() === "FF4F81BD";
                                return (
                                  <td
                                    key={cell.col}
                                    colSpan={cell.colSpan}
                                    rowSpan={cell.rowSpan}
                                    title={cell.isUuid ? cell.text : undefined}
                                    style={{
                                      backgroundColor: bgHex ?? "#ffffff",
                                      color: fgHex ?? (isDarkBg ? "#ffffff" : "#0f172a"),
                                    }}
                                    className={`border border-slate-300 px-2.5 py-1.5 align-middle whitespace-pre-wrap break-words ${
                                      cell.align === "center"
                                        ? "text-center"
                                        : cell.align === "right"
                                        ? "text-right"
                                        : "text-left"
                                    } ${cell.bold ? "font-bold" : "font-normal"} ${
                                      cell.italic ? "italic" : ""
                                    } ${
                                      cell.isUuid
                                        ? "max-w-[115px] truncate font-mono text-[10px] opacity-60 whitespace-nowrap"
                                        : "max-w-[360px]"
                                    }`}
                                  >
                                    {cell.text}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                        {currentSheet.truncatedEmptyRowsCount > 0 && (
                          <tr className="bg-slate-50">
                            <td className="sticky left-0 border border-slate-300 bg-slate-100 px-1 py-2 text-center font-mono text-[10px] text-slate-400">
                              …
                            </td>
                            <td
                              colSpan={currentSheet.colCount}
                              className="border border-slate-300 px-3 py-2 text-center text-[11px] italic text-slate-500"
                            >
                              {currentSheet.truncatedEmptyRowsCount} baris kosong template berikutnya disembunyikan di pratinjau (tetap ada pada file Excel unduhan).
                            </td>
                          </tr>
                        )}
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
  );
}
