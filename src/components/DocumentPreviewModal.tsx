import { useEffect, useState, type ReactNode } from "react";
import { Download, Eye, FileSpreadsheet, FileText, Loader2, Printer, X } from "lucide-react";
import { triggerA4Print } from "./A4DocumentShell";
import { ActionButton } from "./LoadingButton";
import type { PaperSize } from "../utils/pdfExport";

interface ParsedCellPreview {
  col: number;
  text: string;
  colSpan: number;
  rowSpan: number;
  hiddenByMerge: boolean;
  align: "left" | "center" | "right";
  vAlign: "top" | "middle" | "bottom";
  wrapText: boolean;
  bold: boolean;
  italic: boolean;
  fontSizePx: number;
  fillArgb?: string;
  textArgb?: string;
  isUuid?: boolean;
}

interface ParsedRowPreview {
  rowNumber: number;
  heightPx: number;
  cells: ParsedCellPreview[];
  isBlankSpacer: boolean;
}

interface ParsedSheetPreview {
  name: string;
  colCount: number;
  colLetters: string[];
  colWidthsPx: number[];
  totalWidthPx: number;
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
const PT_TO_PX = 96 / 72;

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

    // Sesuaikan lebar kolom persis dengan lebar kolom Excel asli (1 char width ≈ 7.5px + padding)
    const defaultColW = ws.properties?.defaultColWidth ?? 11;
    const colWidthsPx = Array.from({ length: maxCol }, (_, i) => {
      const col = ws.getColumn(i + 1);
      if (col.hidden) return 0;
      const rawW = typeof col.width === "number" && col.width > 0 ? col.width : defaultColW;
      return Math.max(44, Math.round(rawW * 7.5 + 10));
    });
    const totalWidthPx = 42 + colWidthsPx.reduce((acc, w) => acc + w, 0);

    const defaultRowPt = ws.properties?.defaultRowHeight ?? 16;

    const rows: ParsedRowPreview[] = finalRowNums.map((rowNumber) => {
      const row = ws.getRow(rowNumber);
      const rawPt = typeof row.height === "number" && row.height > 0 ? row.height : defaultRowPt;
      const heightPx = Math.max(10, Math.round(rawPt * PT_TO_PX));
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

        const vAlignRaw = cell.alignment?.vertical;
        const vAlign: "top" | "middle" | "bottom" =
          vAlignRaw === "top" ? "top" : vAlignRaw === "bottom" ? "bottom" : "middle";

        const rawSize = typeof cell.font?.size === "number" ? cell.font.size : 10;
        const fontSizePx = Math.min(16, Math.max(10, Math.round(rawSize * 1.15)));

        cells.push({
          col: c,
          text,
          colSpan: span.colSpan,
          rowSpan: span.rowSpan,
          hiddenByMerge,
          align,
          vAlign,
          wrapText: Boolean(cell.alignment?.wrapText) || span.colSpan > 1,
          bold: Boolean(cell.font?.bold),
          italic: Boolean(cell.font?.italic),
          fontSizePx,
          fillArgb,
          textArgb,
          isUuid: UUID_RE.test(text.trim()),
        });
      }

      return {
        rowNumber,
        heightPx,
        cells,
        isBlankSpacer: !hasAnyText,
      };
    });

    sheets.push({
      name: ws.name,
      colCount: maxCol,
      colLetters,
      colWidthsPx,
      totalWidthPx,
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
  loadingPreview = false,
  loadingLabel,
  contextControl,
  paperSize,
  onPaperSizeChange,
  closeLabel = "Tutup",
  onClose,
}: {
  preview: DocumentPreviewState | null;
  busyDownload: boolean;
  loadingPreview?: boolean;
  loadingLabel?: string;
  contextControl?: ReactNode;
  paperSize?: PaperSize;
  onPaperSizeChange?: (size: PaperSize) => void;
  closeLabel?: string;
  onClose: () => void;
}) {
  const [pdfTab, setPdfTab] = useState<"pdf_blob" | "a4_layout">("a4_layout");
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
    setPdfTab("a4_layout");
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

  if (!preview && !loadingPreview) return null;

  const isPdf = preview?.kind === "generated_pdf" || preview?.kind === "static_pdf";
  const currentSheet = excelSheets[activeSheetIdx] ?? excelSheets[0] ?? null;

  return (
    <div className="fixed inset-0 z-50 w-screen h-screen flex flex-col bg-white print-root-unlock print:static print:inset-auto print:block print:w-full print:h-auto print:bg-white">
      {/* Toolbar Tunggal Ramping Fullscreen */}
      <div className="no-print px-3 sm:px-4 py-2 bg-[#0A0E16] text-white flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-[#232B38]">
        {/* Kiri: Identitas File */}
        <div className="min-w-0 flex items-center gap-2 flex-1">
          {preview ? (
            isPdf ? (
              <FileText className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
            )
          ) : (
            <Loader2 className="w-4 h-4 text-[#2DD4BF] animate-spin shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-display font-bold text-xs sm:text-sm text-white truncate max-w-[260px] sm:max-w-[420px]">
                {preview ? preview.title : "Menyiapkan Pratinjau..."}
              </h3>
              {preview && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                    isPdf
                      ? "bg-rose-500/20 text-rose-200 border border-rose-400/40"
                      : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                  }`}
                >
                  {isPdf ? "PDF" : "XLSX"}
                </span>
              )}
              {preview?.kind === "generated_pdf" && (
                <span className="hidden md:inline rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#161F2E] text-[#CBD5E1] border border-[#232B38]">
                  {preview.pageCount} Hal · {formatBytes(preview.blob.size)}
                </span>
              )}
              {preview?.kind === "excel" && (
                <span className="hidden md:inline rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#161F2E] text-[#CBD5E1] border border-[#232B38]">
                  {formatBytes(preview.buffer.byteLength)}
                </span>
              )}
            </div>
            {preview && (
              <div className="text-[10.5px] text-[#9FB0C4] font-mono truncate max-w-[320px] sm:max-w-[520px]">
                {preview.fileName}
              </div>
            )}
          </div>
        </div>

        {/* Tengah & Kanan: Dropdown Kontekstual, Sheet Tabs, Toggle Ringkas, Unduh, Tutup */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {contextControl}

          {preview?.kind === "excel" && excelSheets.length > 1 && (
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#161F2E] p-0.5 border border-[#232B38]">
              {excelSheets.map((sh, idx) => (
                <button
                  key={sh.name}
                  type="button"
                  onClick={() => setActiveSheetIdx(idx)}
                  className={`h-7 px-2 rounded-md text-[10.5px] font-bold transition-colors ${
                    idx === activeSheetIdx
                      ? "bg-[#2DD4BF] text-[#0A0E16]"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {sh.name}
                </button>
              ))}
            </div>
          )}

          {preview?.kind === "generated_pdf" && onPaperSizeChange && (
            <div
              role="group"
              aria-label="Pilih ukuran kertas PDF"
              className="inline-flex items-center gap-0.5 rounded-lg bg-[#161F2E] p-0.5 border border-[#232B38]"
            >
              {(["A4", "F4"] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onPaperSizeChange(sz)}
                  title={sz === "F4" ? "Ukuran F4 / Folio (215 × 330 mm)" : "Ukuran A4 (210 × 297 mm)"}
                  className={`h-7 px-2 rounded-md text-[10.5px] font-bold transition-colors ${
                    (paperSize ?? "A4") === sz
                      ? "bg-[#2DD4BF] text-[#0A0E16]"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          )}

          {preview?.kind === "generated_pdf" && (
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#161F2E] p-0.5 border border-[#232B38]">
              <button
                type="button"
                onClick={() => setPdfTab("a4_layout")}
                title="Tampilkan pratinjau lembar siap cetak"
                className={`h-7 inline-flex items-center gap-1 px-2 rounded-md text-[10.5px] font-bold transition-colors ${
                  pdfTab === "a4_layout"
                    ? "bg-[#2DD4BF] text-[#0A0E16]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Eye className="w-3 h-3" /> {paperSize ?? "A4"}
              </button>
              <button
                type="button"
                onClick={() => setPdfTab("pdf_blob")}
                title="Tampilkan file PDF asli"
                className={`h-7 inline-flex items-center gap-1 px-2 rounded-md text-[10.5px] font-bold transition-colors ${
                  pdfTab === "pdf_blob"
                    ? "bg-[#2DD4BF] text-[#0A0E16]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileText className="w-3 h-3" /> PDF
              </button>
            </div>
          )}

          {preview?.kind === "generated_pdf" && pdfTab === "a4_layout" && (
            <button
              type="button"
              onClick={() => void triggerA4Print(preview.fileName)}
              title={`Cetak / Simpan PDF (${paperSize ?? "A4"})`}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#161F2E] hover:bg-slate-700 border border-[#334155] text-slate-100 text-xs font-semibold transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[#2DD4BF]" />
              <span className="hidden sm:inline">Cetak ({paperSize ?? "A4"})</span>
            </button>
          )}

          {preview && (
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
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title={`${closeLabel} (Esc)`}
            className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg bg-[#161F2E] hover:bg-rose-600 border border-[#334155] hover:border-rose-600 text-slate-200 hover:text-white text-xs font-semibold transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{closeLabel}</span>
          </button>
        </div>
      </div>

      {/* Area Pratinjau Edge-to-Edge 100% Layar */}
      <div className="flex-1 min-h-0 flex flex-col bg-slate-200 print-root-unlock print:bg-white print:block print:overflow-visible">
        {loadingPreview ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2.5 bg-slate-50 text-xs font-semibold text-wan-slate">
            <Loader2 className="w-6 h-6 animate-spin text-[#0F766E]" />
            <span>{loadingLabel || "Menyiapkan pratinjau dokumen..."}</span>
          </div>
        ) : preview?.kind === "generated_pdf" ? (
          pdfTab === "pdf_blob" ? (
            pdfBlobUrl ? (
              <iframe
                key={pdfBlobUrl}
                src={`${pdfBlobUrl}#zoom=100`}
                title={preview.title}
                className="w-full flex-1 min-h-0 border-0 bg-white"
              />
            ) : null
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto p-2 sm:p-4 space-y-4 bg-slate-100 print-root-unlock print:bg-white print:p-0 print:space-y-0 print:overflow-visible">
              {preview.fallbackA4Content}
            </div>
          )
        ) : preview?.kind === "static_pdf" ? (
          <iframe
            key={preview.publicUrl}
            src={`${preview.publicUrl}#zoom=100`}
            title={preview.title}
            className="w-full flex-1 min-h-0 border-0 bg-white"
          />
        ) : preview?.kind === "excel" ? (
          loadingExcel ? (
            <div className="flex-1 flex items-center justify-center gap-2 bg-white text-xs font-semibold text-wan-slate">
              <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
              <span>Membaca lembar kerja Excel...</span>
            </div>
          ) : excelErr ? (
            <div className="m-4 rounded-lg bg-rose-50 border border-rose-300 p-4 text-xs text-rose-900 font-medium">
              {excelErr}
            </div>
          ) : !currentSheet ? (
            <div className="flex-1 flex items-center justify-center bg-white text-xs text-slate-600">
              Lembar kerja Excel kosong.
            </div>
          ) : (
            <div className="flex-1 min-h-0 w-full overflow-auto bg-[#F8FAFC]">
              <table
                style={{ width: `${currentSheet.totalWidthPx}px` }}
                className="table-fixed border-collapse bg-white select-text"
              >
                <colgroup>
                  <col style={{ width: "42px" }} />
                  {currentSheet.colWidthsPx.map((wPx, idx) => (
                    <col key={idx} style={{ width: `${wPx}px` }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-200 text-slate-700" style={{ height: "24px" }}>
                    <th className="sticky left-0 z-20 border border-slate-300 bg-slate-200 px-1 text-center font-mono text-[10px] font-bold">
                      #
                    </th>
                    {currentSheet.colLetters.map((letter) => (
                      <th
                        key={letter}
                        className="border border-slate-300 bg-slate-200 px-1 text-center font-mono text-[10px] font-bold"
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
                        <tr key={r.rowNumber} style={{ height: `${r.heightPx}px` }}>
                          <td className="sticky left-0 z-10 border border-slate-200 bg-slate-100 text-center font-mono text-[9px] text-slate-400">
                            {r.rowNumber}
                          </td>
                          <td
                            colSpan={currentSheet.colCount}
                            className="border border-slate-200 bg-slate-50/70"
                          />
                        </tr>
                      );
                    }
                    return (
                      <tr
                        key={r.rowNumber}
                        style={{ height: `${r.heightPx}px` }}
                        className="hover:bg-teal-50/30"
                      >
                        <td className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-1 text-center font-mono text-[10px] font-semibold text-slate-500">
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
                              title={cell.text || undefined}
                              style={{
                                backgroundColor: bgHex ?? "#ffffff",
                                color: fgHex ?? (isDarkBg ? "#ffffff" : "#0f172a"),
                                fontSize: `${cell.fontSizePx}px`,
                                height: cell.rowSpan === 1 ? `${r.heightPx}px` : undefined,
                              }}
                              className={`border border-slate-300 px-2 py-0.5 leading-snug ${
                                cell.align === "center"
                                  ? "text-center"
                                  : cell.align === "right"
                                  ? "text-right"
                                  : "text-left"
                              } ${
                                cell.vAlign === "top"
                                  ? "align-top"
                                  : cell.vAlign === "bottom"
                                  ? "align-bottom"
                                  : "align-middle"
                              } ${cell.bold ? "font-bold" : "font-normal"} ${
                                cell.italic ? "italic" : ""
                              } ${
                                cell.isUuid
                                  ? "truncate font-mono text-[10px] opacity-60 whitespace-nowrap"
                                  : cell.wrapText
                                  ? "whitespace-pre-wrap break-words"
                                  : "truncate whitespace-nowrap"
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
                    <tr className="bg-slate-50" style={{ height: "28px" }}>
                      <td className="sticky left-0 border border-slate-300 bg-slate-100 px-1 text-center font-mono text-[10px] text-slate-400">
                        …
                      </td>
                      <td
                        colSpan={currentSheet.colCount}
                        className="border border-slate-300 px-3 text-center text-[11px] italic text-slate-500"
                      >
                        {currentSheet.truncatedEmptyRowsCount} baris kosong template berikutnya disembunyikan di pratinjau (tetap ada pada file Excel unduhan).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
