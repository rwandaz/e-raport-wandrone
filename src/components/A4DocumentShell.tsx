import { useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, ZoomIn } from "lucide-react";
import type { School } from "../types";

type ZoomMode = "fit" | "75" | "100";

const PAPER_PX_WIDTH = {
  portrait: 794, // 210mm @ 96dpi
  landscape: 1123, // 297mm @ 96dpi
} as const;

export function formatSchoolAddressLine(school?: Partial<School> | null): string {
  if (!school) return "";
  return [school.address, school.village, school.district, school.city, school.province]
    .map((v) => (v ?? "").trim())
    .filter((v) => Boolean(v) && v !== "-")
    .join(", ");
}

/**
 * Wrapper pratinjau kertas A4 WYSIWYG.
 * Di layar: menampilkan lembar kertas putih berskala A4 (210mm / 297mm) di atas kanvas abu-abu,
 * dengan auto-fit untuk layar sempit agar preview tetap utuh dan proporsional.
 * Saat dicetak (@media print): seluruh skala & padding layar di-reset sehingga @page A4 mengambil alih penuh.
 */
export function A4PreviewCanvas({
  orientation,
  label,
  children,
  multiPage = false,
  portraitMargin = "1cm",
}: {
  orientation: "portrait" | "landscape";
  label?: string;
  children: ReactNode;
  multiPage?: boolean;
  portraitMargin?: "1cm" | "1.5cm" | "2cm" | "2.5cm";
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");
  const [availWidth, setAvailWidth] = useState<number>(PAPER_PX_WIDTH[orientation]);
  const [contentHeight, setContentHeight] = useState<number>(0);

  const paperPx = PAPER_PX_WIDTH[orientation];

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const w = Math.max(260, el.clientWidth - 24);
      setAvailWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = contentRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => setContentHeight(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children, orientation]);

  useEffect(() => {
    if (orientation !== "landscape" && portraitMargin === "1cm") return;
    const styleEl = document.createElement("style");
    styleEl.setAttribute("data-a4-orientation", orientation);
    styleEl.media = "print";
    styleEl.textContent =
      orientation === "landscape"
        ? "@page { size: A4 landscape; margin: 1cm; }"
        : `@page { size: A4 portrait; margin: ${portraitMargin}; }`;
    document.head.appendChild(styleEl);
    return () => {
      styleEl.remove();
    };
  }, [orientation, portraitMargin]);

  const portraitPaperClass =
    portraitMargin === "2.5cm"
      ? "a4-paper-portrait-25mm"
      : portraitMargin === "2cm"
      ? "a4-paper-portrait-20mm"
      : portraitMargin === "1.5cm"
      ? "a4-paper-portrait-15mm"
      : "a4-paper-portrait";

  const scale =
    zoomMode === "100"
      ? 1
      : zoomMode === "75"
      ? 0.75
      : Math.min(1, availWidth / paperPx);

  const scaledWidth = Math.round(paperPx * scale);
  const scaledHeight = contentHeight > 0 ? Math.round(contentHeight * scale) : undefined;

  return (
    <div className="space-y-2 print:space-y-0">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-wan-line bg-white px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-wan-slate font-medium">
          <span className="h-8 inline-flex items-center rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-2.5 text-[11px] font-bold text-[#0F766E]">
            {orientation === "portrait" ? "A4 Portrait (210 × 297 mm)" : "A4 Landscape (297 × 210 mm)"}
          </span>
          {label && <span className="hidden sm:inline text-[11px]">{label}</span>}
        </div>
        <div className="h-8 inline-flex items-center gap-0.5 rounded-lg bg-wan-mist p-0.5 border border-wan-line">
          <button
            type="button"
            onClick={() => setZoomMode("fit")}
            className={`h-full inline-flex items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
              zoomMode === "fit"
                ? "bg-[#0A0E16] text-[#2DD4BF]"
                : "text-wan-slate hover:text-wan-ink"
            }`}
          >
            <Maximize2 className="w-3 h-3" /> Pas Layar
          </button>
          <button
            type="button"
            onClick={() => setZoomMode("75")}
            className={`h-full inline-flex items-center rounded-md px-2 text-[11px] font-semibold transition-colors ${
              zoomMode === "75"
                ? "bg-[#0A0E16] text-[#2DD4BF]"
                : "text-wan-slate hover:text-wan-ink"
            }`}
          >
            75%
          </button>
          <button
            type="button"
            onClick={() => setZoomMode("100")}
            className={`h-full inline-flex items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors ${
              zoomMode === "100"
                ? "bg-[#0A0E16] text-[#2DD4BF]"
                : "text-wan-slate hover:text-wan-ink"
            }`}
          >
            <ZoomIn className="w-3 h-3" /> 100%
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="print-sheet-viewport rounded-lg border border-slate-300 bg-slate-200/80 p-3 sm:p-5 overflow-x-auto"
      >
        <div
          className="print-sheet-scaler mx-auto"
          style={{
            width: `${scaledWidth}px`,
            height: scaledHeight ? `${scaledHeight}px` : undefined,
          }}
        >
          <div
            ref={contentRef}
            className="print-sheet-scaler origin-top-left"
            style={{
              width: `${paperPx}px`,
              transform: scale !== 1 ? `scale(${scale})` : undefined,
            }}
          >
            {multiPage ? (
              <div className="space-y-6 print:space-y-0">{children}</div>
            ) : (
              <div
                className={`print-container print-a4-paper a4-doc-font bg-white border border-slate-300 shadow-md ${
                  orientation === "portrait" ? portraitPaperClass : "a4-paper-landscape"
                }`}
              >
                {children}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Kop resmi satuan pendidikan untuk dokumen cetak (Rapor, Leger, Buku Induk).
 * Logo sekolah hanya ditampilkan jika school.logo_url tersedia; jika kosong, kop tetap simetris.
 */
export function DocumentSchoolKop({
  school,
  documentTitle,
  documentSubtitle,
  compact = false,
}: {
  school?: Partial<School> | null;
  documentTitle: string;
  documentSubtitle?: string;
  compact?: boolean;
}) {
  const addressLine = formatSchoolAddressLine(school);
  const logoUrl = school?.logo_url?.trim() || "";
  const hasLogo = Boolean(logoUrl);
  const schoolName = school?.name?.trim() || "Satuan Pendidikan";
  const npsn = school?.npsn?.trim();
  const contactLine = [
    npsn ? `NPSN: ${npsn}` : "",
    school?.phone?.trim() ? `Telp: ${school.phone.trim()}` : "",
    school?.email?.trim() ? `Email: ${school.email.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={compact ? "mb-3" : "mb-4"}>
      <div
        className={`border-b-[3px] border-double border-slate-900 ${
          compact ? "pb-2" : "pb-2.5"
        }`}
      >
        <div className={`flex items-center gap-3 ${hasLogo ? "justify-between" : "justify-center"}`}>
          {hasLogo && (
            <div className={`${compact ? "w-12 h-12" : "w-14 h-14"} shrink-0 flex items-center justify-center`}>
              <img
                src={logoUrl}
                alt={`Logo ${schoolName}`}
                className="max-w-full max-h-full object-contain"
              />
            </div>
          )}
          <div className="flex-1 text-center min-w-0">
            <div
              className={`font-bold uppercase tracking-wide text-slate-900 leading-tight ${
                compact ? "text-[13px]" : "text-[14px]"
              }`}
            >
              {schoolName}
            </div>
            {addressLine && (
              <div className="text-[10px] text-slate-700 leading-snug mt-0.5">{addressLine}</div>
            )}
            {contactLine && (
              <div className="text-[9.5px] text-slate-600 leading-snug">{contactLine}</div>
            )}
          </div>
          {hasLogo && <div className={`${compact ? "w-12" : "w-14"} shrink-0`} aria-hidden="true" />}
        </div>
      </div>

      <div className={`text-center ${compact ? "mt-2" : "mt-2.5"}`}>
        <h2
          className={`font-bold uppercase tracking-wide text-slate-950 ${
            compact ? "text-[12.5px]" : "text-[13.5px]"
          }`}
        >
          {documentTitle}
        </h2>
        {documentSubtitle && (
          <div className="text-[10.5px] font-medium text-slate-700 mt-0.5">{documentSubtitle}</div>
        )}
      </div>
    </div>
  );
}
