import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Maximize2, ZoomIn } from "lucide-react";
import type { School } from "../types";
import { stripFileExtension } from "../utils/downloadFilename";

type ZoomMode = "fit" | "75" | "100";

const MM_TO_PX = 96 / 25.4;

const PAPER_MM_WIDTH = {
  portrait: 210,
  landscape: 297,
} as const;

const PAPER_PX_WIDTH = {
  portrait: 794, // 210mm @ 96dpi
  landscape: 1123, // 297mm @ 96dpi
} as const;

const PAPER_MM_HEIGHT = {
  portrait: 297,
  landscape: 210,
} as const;

interface PageSlice {
  start: number;
  end: number;
  repeatedTheadHtml?: string;
}

/**
 * Menghitung potongan halaman A4 ukuran asli sesuai perilaku browser print:
 * menjaga `tr` dan `.print-avoid-break` tetap utuh, mencegah judul/thead yatim di dasar halaman,
 * dan memperhitungkan `thead` berulang ketika tabel terbelah ke halaman berikutnya.
 */
function computePageSlices(container: HTMLElement, budgetPx: number): PageSlice[] {
  const totalHeight = Math.ceil(container.scrollHeight);
  if (totalHeight <= 0 || budgetPx <= 0) {
    return [{ start: 0, end: Math.max(0, totalHeight) }];
  }
  if (totalHeight <= budgetPx + 1) {
    return [{ start: 0, end: totalHeight }];
  }

  const baseTop = container.getBoundingClientRect().top;
  const tables = Array.from(container.querySelectorAll("table")).map((tbl) => {
    const r = tbl.getBoundingClientRect();
    const thead = tbl.querySelector("thead");
    const theadRect = thead ? thead.getBoundingClientRect() : null;
    const prevEl = tbl.previousElementSibling;
    const headingTop =
      prevEl && /^H[1-6]$/.test(prevEl.tagName)
        ? prevEl.getBoundingClientRect().top - baseTop
        : null;
    return {
      el: tbl,
      top: r.top - baseTop,
      bottom: r.bottom - baseTop,
      theadH: theadRect ? theadRect.height : 0,
      theadHtml: thead ? thead.outerHTML : "",
      tableClassName: tbl.className,
      colgroupHtml: tbl.querySelector("colgroup")?.outerHTML ?? "",
      headingTop,
    };
  });

  const atomicEls = Array.from(
    container.querySelectorAll<HTMLElement>("tr, .print-avoid-break, .break-inside-avoid")
  );
  const boxes = atomicEls
    .map((el) => {
      const r = el.getBoundingClientRect();
      const top = r.top - baseTop;
      const bottom = r.bottom - baseTop;
      const isRow = el.tagName === "TR";
      const parentTbody = isRow ? el.closest("tbody") : null;
      const isFirstBodyRow = Boolean(
        parentTbody && parentTbody.querySelector("tr") === el
      );
      const ownerTable = isFirstBodyRow ? el.closest("table") : null;
      const tblMeta = ownerTable ? tables.find((t) => t.el === ownerTable) : undefined;
      return {
        top,
        bottom,
        height: bottom - top,
        snapTop: tblMeta
          ? tblMeta.headingTop !== null
            ? tblMeta.headingTop
            : tblMeta.top
          : null,
      };
    })
    .filter((b) => b.height > 0)
    .sort((a, b) => a.top - b.top);

  const headings = Array.from(container.querySelectorAll<HTMLElement>("h2, h3"))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top - baseTop, bottom: r.bottom - baseTop };
    })
    .sort((a, b) => a.top - b.top);

  const slices: PageSlice[] = [];
  let start = 0;

  for (let guard = 0; guard < 50 && start < totalHeight - 1; guard++) {
    const activeTable = tables.find(
      (t) => start > t.top + 4 && start < t.bottom - 4 && t.theadH > 0
    );
    const repeatedTheadH = activeTable ? activeTable.theadH : 0;
    const repeatedTheadHtml = activeTable
      ? `<table class="${activeTable.tableClassName}">${activeTable.colgroupHtml}${activeTable.theadHtml}</table>`
      : undefined;

    const effectiveBudget = Math.max(80, budgetPx - repeatedTheadH);
    const limit = start + effectiveBudget;

    if (totalHeight - start <= effectiveBudget + 1) {
      slices.push({ start, end: totalHeight, repeatedTheadHtml });
      break;
    }

    const crossing = boxes.find(
      (b) =>
        b.top >= start + 4 &&
        b.top < limit &&
        b.bottom > limit &&
        b.height <= effectiveBudget
    );

    let cut = limit;
    if (crossing) {
      const rawCut =
        crossing.snapTop !== null && crossing.snapTop >= start + 4
          ? crossing.snapTop
          : crossing.top;
      cut = Math.floor(rawCut);
    } else {
      const orphanHeading = headings.find(
        (h) => h.top >= start + 4 && h.top >= limit - 28 && h.top < limit
      );
      if (orphanHeading) {
        cut = Math.floor(orphanHeading.top);
      }
    }

    if (cut <= start + 8) {
      cut = Math.floor(limit);
    }

    slices.push({ start, end: cut, repeatedTheadHtml });
    start = cut;
  }

  return slices.length > 0 ? slices : [{ start: 0, end: totalHeight }];
}

function parseMarginMm(
  orientation: "portrait" | "landscape",
  portraitMargin: "1cm" | "1.5cm" | "2cm" | "2.5cm"
): number {
  if (orientation === "landscape") return 10;
  if (portraitMargin === "2.5cm") return 25;
  if (portraitMargin === "2cm") return 20;
  if (portraitMargin === "1.5cm") return 15;
  return 10;
}

/**
 * Menunggu font web, gambar di dalam kertas A4, dan dua animation frame selesai dirender
 * sebelum memicu dialog cetak browser (`window.print()`).
 * Jika `printTitle` diberikan, `document.title` diubah sementara agar hasil Save as PDF
 * menggunakan nama file yang sesuai dokumen.
 */
export async function triggerA4Print(printTitle?: string): Promise<void> {
  try {
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => window.setTimeout(r, 400)),
      ]);
    }
  } catch {
    // Abaikan jika browser tidak mendukung FontFaceSet
  }

  const imgs = Array.from(
    document.querySelectorAll<HTMLImageElement>(
      ".print-a4-paper img, .print-canonical-source img"
    )
  );
  if (imgs.length > 0) {
    await Promise.race([
      Promise.all(
        imgs.map((img) => {
          if (img.complete) {
            return typeof img.decode === "function"
              ? img.decode().catch(() => undefined)
              : Promise.resolve();
          }
          return new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          });
        })
      ),
      new Promise((r) => window.setTimeout(r, 800)),
    ]);
  }

  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });

  const cleanTitle = printTitle ? stripFileExtension(printTitle).trim() : "";
  if (!cleanTitle) {
    window.print();
    return;
  }

  const prevTitle = document.title;
  document.title = cleanTitle;
  let restored = false;
  const restoreTitle = () => {
    if (restored) return;
    restored = true;
    document.title = prevTitle;
    window.removeEventListener("afterprint", restoreTitle);
  };
  window.addEventListener("afterprint", restoreTitle, { once: true });
  window.addEventListener("focus", () => window.setTimeout(restoreTitle, 300), { once: true });
  window.setTimeout(restoreTitle, 60000);
  window.print();
}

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
  forceScaleOne = false,
}: {
  orientation: "portrait" | "landscape";
  label?: string;
  children: ReactNode;
  multiPage?: boolean;
  portraitMargin?: "1cm" | "1.5cm" | "2cm" | "2.5cm";
  forceScaleOne?: boolean;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const budgetProbeRef = useRef<HTMLDivElement | null>(null);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");
  const [availWidth, setAvailWidth] = useState<number>(PAPER_PX_WIDTH[orientation]);
  const [contentHeight, setContentHeight] = useState<number>(0);
  const [slices, setSlices] = useState<PageSlice[]>([{ start: 0, end: 0 }]);
  const [totalContentHeight, setTotalContentHeight] = useState<number>(0);
  const [measuredBudgetPx, setMeasuredBudgetPx] = useState<number>(0);
  const [multiStats, setMultiStats] = useState<{ total: number; overflow: number }>({
    total: 0,
    overflow: 0,
  });

  const paperPx = PAPER_PX_WIDTH[orientation];
  const paperMmW = PAPER_MM_WIDTH[orientation];
  const marginMm = parseMarginMm(orientation, portraitMargin);
  const paperMmH = PAPER_MM_HEIGHT[orientation];
  const printableMmW = paperMmW - marginMm * 2;
  const printableMmH = paperMmH - marginMm * 2;
  const pageHeightPx = paperMmH * MM_TO_PX;
  const printableHeightPx =
    measuredBudgetPx > 0 ? measuredBudgetPx : printableMmH * MM_TO_PX;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const cs = window.getComputedStyle(el);
      const padX =
        (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const w = Math.max(260, el.clientWidth - padX - 2);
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
    const update = () => {
      setContentHeight(el.offsetHeight);
      if (multiPage) {
        const sheets = Array.from(el.querySelectorAll<HTMLElement>(".print-a4-paper"));
        const overflow = sheets.filter((s) => s.scrollHeight > pageHeightPx + 4).length;
        setMultiStats({ total: sheets.length, overflow });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children, orientation, multiPage, pageHeightPx, slices.length]);

  useEffect(() => {
    if (multiPage) {
      setSlices([{ start: 0, end: 0 }]);
      setTotalContentHeight(0);
      return;
    }
    const el = measureRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const recompute = () => {
      const probeH = budgetProbeRef.current?.getBoundingClientRect().height ?? 0;
      const rawBudget = probeH > 0 ? probeH : printableMmH * MM_TO_PX;
      const budget = Math.max(120, rawBudget - 4);
      if (probeH > 0) setMeasuredBudgetPx(rawBudget);
      setTotalContentHeight(el.scrollHeight);
      setSlices(computePageSlices(el, budget));
    };

    recompute();
    let cancelled = false;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) recompute();
      });
    }
    const ro = new ResizeObserver(recompute);
    ro.observe(el);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [children, orientation, portraitMargin, multiPage, printableMmH]);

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

  const scale = forceScaleOne
    ? 1
    : zoomMode === "100"
    ? 1
    : zoomMode === "75"
    ? 0.75
    : Math.min(1, availWidth / paperPx);

  const scaledWidth = Math.round(paperPx * scale);
  const scaledHeight = contentHeight > 0 ? Math.round(contentHeight * scale) : undefined;

  const pageCount = !multiPage ? Math.max(1, slices.length) : 1;
  const fillRatio =
    !multiPage && totalContentHeight > 0 && printableHeightPx > 0
      ? totalContentHeight / printableHeightPx
      : 0;
  const isNearFull = !multiPage && pageCount === 1 && fillRatio >= 0.94;
  const fillPct = Math.min(999, Math.round(fillRatio * 100));

  return (
    <div className="space-y-2 print:space-y-0">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-wan-line bg-white px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-wan-slate font-medium">
          <span className="h-8 inline-flex items-center rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-2.5 text-[11px] font-bold text-[#0F766E]">
            {orientation === "portrait" ? "A4 Portrait (210 × 297 mm)" : "A4 Landscape (297 × 210 mm)"}
          </span>
          {!multiPage && totalContentHeight > 0 && (
            <span
              title={
                pageCount > 1
                  ? `Pratinjau dibagi ${pageCount} lembar A4 sama persis dengan hasil cetak.`
                  : isNearFull
                  ? `Pengisian area cetak mencapai ${fillPct}%. Mendekati batas bawah halaman 1.`
                  : `Isi dokumen muat dalam 1 lembar A4 (${fillPct}% area cetak terpakai).`
              }
              className={`h-8 inline-flex items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold ${
                pageCount > 1
                  ? "bg-rose-50 border-rose-300 text-rose-800"
                  : isNearFull
                  ? "bg-amber-50 border-amber-300 text-amber-900"
                  : "bg-emerald-50 border-emerald-300 text-emerald-800"
              }`}
            >
              {pageCount > 1 ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{pageCount} Halaman A4 ({fillPct}%)</span>
                </>
              ) : isNearFull ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>1 Halaman A4 ({fillPct}% · Hampir Penuh)</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>1 Halaman A4 ({fillPct}%)</span>
                </>
              )}
            </span>
          )}
          {multiPage && multiStats.total > 0 && (
            <span
              className={`h-8 inline-flex items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold ${
                multiStats.overflow > 0
                  ? "bg-amber-50 border-amber-300 text-amber-900"
                  : "bg-emerald-50 border-emerald-300 text-emerald-800"
              }`}
            >
              {multiStats.overflow > 0 ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {multiStats.overflow}/{multiStats.total} Lembar Melebihi 1 A4
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{multiStats.total} Lembar A4</span>
                </>
              )}
            </span>
          )}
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
            <ZoomIn className="w-3 h-3" /> 100% (Ukuran Asli)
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
              width: `${paperMmW}mm`,
              transform: scale !== 1 ? `scale(${scale})` : undefined,
            }}
          >
            {multiPage ? (
              <div className="space-y-6 print:space-y-0">{children}</div>
            ) : (
              <>
                {/* Sumber kanonik: dipakai ukur ukuran asli di layar & dicetak utuh satu kali saat @media print */}
                <div
                  className="print-canonical-source relative a4-doc-font"
                  style={{ width: `${printableMmW}mm` }}
                >
                  <div
                    ref={budgetProbeRef}
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      height: `${printableMmH}mm`,
                      width: 0,
                      pointerEvents: "none",
                    }}
                  />
                  <div ref={measureRef}>{children}</div>
                </div>

                {/* Lembar preview layar ukuran asli sesuai hasil paginasi cetak */}
                <div className="no-print space-y-6">
                  {slices.map((slice, idx) => {
                    const sliceHeight =
                      slice.end > slice.start
                        ? Math.max(0, slice.end - slice.start)
                        : undefined;
                    return (
                      <div key={idx} className="space-y-1.5">
                        {slices.length > 1 && (
                          <div className="flex items-center justify-between px-1 text-[11px] font-bold text-slate-700">
                            <span>
                              Halaman {idx + 1} dari {slices.length}
                            </span>
                            <span className="text-[10px] font-medium text-slate-500">
                              {orientation === "portrait" ? "A4 Portrait" : "A4 Landscape"} · Margin{" "}
                              {orientation === "landscape" ? "1 cm" : portraitMargin}
                            </span>
                          </div>
                        )}
                        <div
                          data-a4-sheet="true"
                          className={`a4-doc-font bg-white shadow-md ring-1 ring-slate-300 ${
                            orientation === "portrait" ? portraitPaperClass : "a4-paper-landscape"
                          }`}
                          style={{
                            height: `${paperMmH}mm`,
                            minHeight: `${paperMmH}mm`,
                            overflow: "hidden",
                          }}
                        >
                          {slice.repeatedTheadHtml && (
                            <div
                              className="pointer-events-none"
                              dangerouslySetInnerHTML={{ __html: slice.repeatedTheadHtml }}
                            />
                          )}
                          <div
                            style={{
                              height:
                                slices.length > 1 && sliceHeight !== undefined
                                  ? `${sliceHeight}px`
                                  : undefined,
                              overflow: slices.length > 1 ? "hidden" : "visible",
                            }}
                          >
                            <div style={{ marginTop: slice.start > 0 ? `-${slice.start}px` : undefined }}>
                              {children}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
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
