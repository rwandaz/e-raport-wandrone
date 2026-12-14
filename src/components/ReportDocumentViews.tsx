import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type {
  AcademicYear,
  BukuIndukRecord,
  ClassGroup,
  ClassRecapRow,
  School,
  StudentReportCard,
  Subject,
  UserSession,
} from "../types";
import { formatDateId, formatDateShortId } from "../utils/dateFormat";
import { formatPromotionLabel } from "../utils/eraporSdBridge";
import {
  formatClassPhaseLabel,
  formatSubjectShortLabel,
  resolveSchoolReportPlace,
  toTitleCase,
} from "../utils/textFormat";

const KOKURIKULER_LABEL: Record<string, string> = {
  MB: "Berkembang",
  SB: "Berkembang",
  BSH: "Cakap",
  SAB: "Mahir",
  Berkembang: "Berkembang",
  Cakap: "Cakap",
  Mahir: "Mahir",
};

interface ReportPageMetrics {
  bodyFontPx: number;
  headerFontPx: number;
  titleFontPx: number;
  footerFontPx: number;
  bodyLineHeight: number;
  cellPadYPx: number;
  thPadYPx: number;
  kokuPadYPx: number;
  sectionGapPx: number;
  headerPadYPx: number;
}

const METRICS_RANGE: Record<
  "normal" | "compact",
  { min: ReportPageMetrics; max: ReportPageMetrics }
> = {
  normal: {
    min: {
      bodyFontPx: 8.4,
      headerFontPx: 9,
      titleFontPx: 11.2,
      footerFontPx: 7.8,
      bodyLineHeight: 1.22,
      cellPadYPx: 2.2,
      thPadYPx: 3,
      kokuPadYPx: 4,
      sectionGapPx: 7,
      headerPadYPx: 1,
    },
    max: {
      bodyFontPx: 10.8,
      headerFontPx: 11,
      titleFontPx: 13.5,
      footerFontPx: 8.8,
      bodyLineHeight: 1.32,
      cellPadYPx: 4.5,
      thPadYPx: 5,
      kokuPadYPx: 7,
      sectionGapPx: 14,
      headerPadYPx: 1.5,
    },
  },
  compact: {
    min: {
      bodyFontPx: 7.8,
      headerFontPx: 8.4,
      titleFontPx: 10.6,
      footerFontPx: 7.4,
      bodyLineHeight: 1.18,
      cellPadYPx: 1.8,
      thPadYPx: 2.5,
      kokuPadYPx: 3,
      sectionGapPx: 5,
      headerPadYPx: 0.75,
    },
    max: {
      bodyFontPx: 9.8,
      headerFontPx: 10,
      titleFontPx: 12.2,
      footerFontPx: 8.2,
      bodyLineHeight: 1.26,
      cellPadYPx: 3.5,
      thPadYPx: 4,
      kokuPadYPx: 5.5,
      sectionGapPx: 10,
      headerPadYPx: 1.2,
    },
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function interpolateReportMetrics(t: number, compact: boolean): ReportPageMetrics {
  const { min, max } = compact ? METRICS_RANGE.compact : METRICS_RANGE.normal;
  return {
    bodyFontPx: lerp(min.bodyFontPx, max.bodyFontPx, t),
    headerFontPx: lerp(min.headerFontPx, max.headerFontPx, t),
    titleFontPx: lerp(min.titleFontPx, max.titleFontPx, t),
    footerFontPx: lerp(min.footerFontPx, max.footerFontPx, t),
    bodyLineHeight: lerp(min.bodyLineHeight, max.bodyLineHeight, t),
    cellPadYPx: lerp(min.cellPadYPx, max.cellPadYPx, t),
    thPadYPx: lerp(min.thPadYPx, max.thPadYPx, t),
    kokuPadYPx: lerp(min.kokuPadYPx, max.kokuPadYPx, t),
    sectionGapPx: lerp(min.sectionGapPx, max.sectionGapPx, t),
    headerPadYPx: lerp(min.headerPadYPx, max.headerPadYPx, t),
  };
}

function toMetricsCssVars(m: ReportPageMetrics): Record<string, string> {
  return {
    "--r-body-fs": `${m.bodyFontPx.toFixed(2)}px`,
    "--r-header-fs": `${m.headerFontPx.toFixed(2)}px`,
    "--r-title-fs": `${m.titleFontPx.toFixed(2)}px`,
    "--r-footer-fs": `${m.footerFontPx.toFixed(2)}px`,
    "--r-body-lh": m.bodyLineHeight.toFixed(3),
    "--r-cell-py": `${m.cellPadYPx.toFixed(2)}px`,
    "--r-th-py": `${m.thPadYPx.toFixed(2)}px`,
    "--r-koku-py": `${m.kokuPadYPx.toFixed(2)}px`,
    "--r-gap": `${m.sectionGapPx.toFixed(2)}px`,
    "--r-hdr-py": `${m.headerPadYPx.toFixed(2)}px`,
  };
}

function applyMetricsToElement(el: HTMLElement, m: ReportPageMetrics): void {
  const vars = toMetricsCssVars(m);
  for (const [k, v] of Object.entries(vars)) {
    el.style.setProperty(k, v);
  }
}

function clampPage2Metrics(m: ReportPageMetrics): ReportPageMetrics {
  return {
    ...m,
    bodyFontPx: Math.min(10.8, Math.max(9.8, m.bodyFontPx)),
    headerFontPx: Math.min(11, Math.max(10, m.headerFontPx)),
    footerFontPx: Math.min(8.8, Math.max(8, m.footerFontPx)),
    bodyLineHeight: Math.min(1.34, Math.max(1.28, m.bodyLineHeight)),
    cellPadYPx: Math.min(5, Math.max(4, m.cellPadYPx)),
    thPadYPx: Math.min(5.2, Math.max(4.5, m.thPadYPx)),
    headerPadYPx: Math.min(1.8, Math.max(1.2, m.headerPadYPx)),
  };
}

function isSameMetrics(a: ReportPageMetrics, b: ReportPageMetrics): boolean {
  return (
    Math.abs(a.bodyFontPx - b.bodyFontPx) < 0.03 &&
    Math.abs(a.headerFontPx - b.headerFontPx) < 0.03 &&
    Math.abs(a.bodyLineHeight - b.bodyLineHeight) < 0.005 &&
    Math.abs(a.cellPadYPx - b.cellPadYPx) < 0.05 &&
    Math.abs(a.kokuPadYPx - b.kokuPadYPx) < 0.05 &&
    Math.abs(a.sectionGapPx - b.sectionGapPx) < 0.05
  );
}

export function ReportCardDocumentBody({
  card,
  compact = false,
}: {
  card: StudentReportCard;
  compact?: boolean;
}) {
  const promotionText =
    card.academic_year.semester === 2 && card.promotion_status
      ? formatPromotionLabel(card.promotion_status, card.next_grade_label)
      : "";
  const signSpacerClass = compact ? "h-[14mm]" : "h-[17mm]";

  const page1InnerRef = useRef<HTMLDivElement>(null);
  const page1ProbeRef = useRef<HTMLDivElement>(null);
  const page1ContentRef = useRef<HTMLDivElement>(null);
  const page1FooterRef = useRef<HTMLDivElement>(null);

  const [layoutMetrics, setLayoutMetrics] = useState<{
    page1: ReportPageMetrics;
    page2: ReportPageMetrics;
  }>(() => {
    const initial = interpolateReportMetrics(1, compact);
    return {
      page1: initial,
      page2: clampPage2Metrics(initial),
    };
  });

  useLayoutEffect(() => {
    let cancelled = false;

    const fitPage1 = () => {
      if (cancelled) return;
      const pageEl = page1InnerRef.current;
      const probeEl = page1ProbeRef.current;
      const contentEl = page1ContentRef.current;
      const footerEl = page1FooterRef.current;
      if (!pageEl || !probeEl || !contentEl || !footerEl) return;

      const targetPx = probeEl.offsetHeight;
      const footerPx = footerEl.offsetHeight;
      if (targetPx <= 0) return;

      const minFooterGapPx = 10;
      const maxContentPx = Math.max(120, targetPx - footerPx - minFooterGapPx);

      // Cari skala font & spasi paling mendekati standar yang tetap muat di Halaman 1
      let lo = 0;
      let hi = 1;
      applyMetricsToElement(pageEl, interpolateReportMetrics(1, compact));
      if (contentEl.offsetHeight <= maxContentPx) {
        lo = 1;
      } else {
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2;
          applyMetricsToElement(pageEl, interpolateReportMetrics(mid, compact));
          if (contentEl.offsetHeight <= maxContentPx) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
      }

      const fitted = interpolateReportMetrics(lo, compact);
      applyMetricsToElement(pageEl, fitted);

      // 2. Serap sisa ruang kosong di Halaman 1 ke line-height, padding baris & jarak antar bagian (untuk A4 maupun F4)
      const initialSlack = maxContentPx - contentEl.offsetHeight;
      if (initialSlack > 20) {
        const prevLh = fitted.bodyLineHeight;
        const targetLh = Math.min(1.5, prevLh + Math.min(0.18, initialSlack / 1100));
        fitted.bodyLineHeight = targetLh;
        applyMetricsToElement(pageEl, fitted);
        if (contentEl.offsetHeight > maxContentPx) {
          fitted.bodyLineHeight = prevLh;
          applyMetricsToElement(pageEl, fitted);
        }
      }

      const slack = maxContentPx - contentEl.offsetHeight;
      if (slack > 2) {
        const bodyRowCount = Math.max(
          1,
          card.subjects.length + Math.max(1, card.extracurriculars.length) + 1,
        );
        const padBudget = slack * 0.65;
        const extraCellPad = Math.min(32, padBudget / (bodyRowCount * 2));
        const prevCellPad = fitted.cellPadYPx;
        const prevKokuPad = fitted.kokuPadYPx;
        const prevThPad = fitted.thPadYPx;
        const prevGap = fitted.sectionGapPx;

        fitted.cellPadYPx += extraCellPad;
        fitted.kokuPadYPx += extraCellPad;
        fitted.thPadYPx += Math.min(7, extraCellPad * 0.45);
        fitted.sectionGapPx += Math.min(48, (slack * 0.35) / 3);
        applyMetricsToElement(pageEl, fitted);

        let remaining = maxContentPx - contentEl.offsetHeight;
        if (remaining > 2) {
          fitted.sectionGapPx += remaining / 3;
          applyMetricsToElement(pageEl, fitted);
          remaining = maxContentPx - contentEl.offsetHeight;
        }
        if (remaining < 0) {
          const minGap = (compact ? METRICS_RANGE.compact : METRICS_RANGE.normal).min.sectionGapPx;
          fitted.sectionGapPx = Math.max(minGap, fitted.sectionGapPx + remaining / 3 - 1);
          applyMetricsToElement(pageEl, fitted);
          if (contentEl.offsetHeight > maxContentPx) {
            fitted.cellPadYPx = prevCellPad;
            fitted.kokuPadYPx = prevKokuPad;
            fitted.thPadYPx = prevThPad;
            fitted.sectionGapPx = prevGap;
            applyMetricsToElement(pageEl, fitted);
          }
        }
      }

      const nextP2 = clampPage2Metrics(fitted);
      setLayoutMetrics((prev) =>
        isSameMetrics(prev.page1, fitted) && isSameMetrics(prev.page2, nextP2)
          ? prev
          : { page1: fitted, page2: nextP2 },
      );
    };

    fitPage1();
    const ro =
      typeof ResizeObserver !== "undefined" && page1ProbeRef.current
        ? new ResizeObserver(() => {
            if (!cancelled) fitPage1();
          })
        : null;
    if (ro && page1ProbeRef.current) {
      ro.observe(page1ProbeRef.current);
    }
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) fitPage1();
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [card, compact]);

  const headerCellStyle: CSSProperties = {
    paddingTop: "var(--r-hdr-py, 1.5px)",
    paddingBottom: "var(--r-hdr-py, 1.5px)",
  };
  const bodyCellStyle: CSSProperties = {
    paddingTop: "var(--r-cell-py, 4px)",
    paddingBottom: "var(--r-cell-py, 4px)",
  };
  const thCellStyle: CSSProperties = {
    paddingTop: "var(--r-th-py, 4.5px)",
    paddingBottom: "var(--r-th-py, 4.5px)",
  };
  const kokuCellStyle: CSSProperties = {
    paddingTop: "var(--r-koku-py, 7px)",
    paddingBottom: "var(--r-koku-py, 7px)",
  };
  const bodyTableStyle: CSSProperties = {
    fontSize: "var(--r-body-fs, 10px)",
    lineHeight: "var(--r-body-lh, 1.34)",
  };

  const pageClass =
    "print-container print-a4-paper rapor-doc-font bg-white ring-1 ring-slate-300 shadow-md a4-paper-portrait-15mm print-page-break text-black";

  const identityHeader = (
    <div>
      <table
        className="w-full table-fixed border-collapse leading-[1.35]"
        style={{ fontSize: "var(--r-header-fs, 11px)" }}
      >
        <colgroup>
          <col className="w-[16%]" />
          <col className="w-[2%]" />
          <col className="w-[46%]" />
          <col className="w-[14%]" />
          <col className="w-[2%]" />
          <col className="w-[20%]" />
        </colgroup>
        <tbody>
          <tr>
            <td style={headerCellStyle} className="align-top">Nama Murid</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 pr-3 uppercase align-top">{card.student.full_name}</td>
            <td style={headerCellStyle} className="align-top">Kelas</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 align-top">
              {card.class_name || `Kelas ${card.grade_label}`}
            </td>
          </tr>
          <tr>
            <td style={headerCellStyle} className="align-top">NIS/NISN</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 pr-3 align-top">
              {card.student.nis || "-"} / {card.student.nisn || "-"}
            </td>
            <td style={headerCellStyle} className="align-top">Fase</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 align-top">{card.phase_code || "-"}</td>
          </tr>
          <tr>
            <td style={headerCellStyle} className="align-top">Sekolah</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 pr-3 uppercase align-top">{card.school.name}</td>
            <td style={headerCellStyle} className="align-top">Semester</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 align-top">{card.academic_year.semester}</td>
          </tr>
          <tr>
            <td style={headerCellStyle} className="align-top">Alamat</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 pr-3 align-top">{card.school.address || "-"}</td>
            <td style={headerCellStyle} className="align-top">Tahun Ajaran</td>
            <td style={headerCellStyle} className="text-center align-top">:</td>
            <td style={headerCellStyle} className="pl-1.5 align-top">{card.academic_year.year_label}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  const pageFooter = (pageNumber: number) => (
    <div
      className="pt-1 border-t border-black flex items-center justify-between italic text-black"
      style={{ fontSize: "var(--r-footer-fs, 8.8px)" }}
    >
      <span>
        {card.class_name || `Kelas ${card.grade_label}`} | {card.student.full_name.toUpperCase()} |{" "}
        {card.student.nis || "-"}
      </span>
      <span>Halaman : {pageNumber}</span>
    </div>
  );

  const uniqueProjects = Array.from(
    new Set(card.p5_assessments.map((p) => p.project_title).filter(Boolean)),
  );

  return (
    <>
      {/* HALAMAN 1 */}
      <div data-a4-sheet="true" className={pageClass}>
        <div
          ref={page1InnerRef}
          className="relative flex flex-col justify-between"
          style={{
            ...(toMetricsCssVars(layoutMetrics.page1) as CSSProperties),
            minHeight: "var(--paper-printable-h, 264mm)",
          }}
        >
          <div
            ref={page1ProbeRef}
            aria-hidden="true"
            className="absolute top-0 left-0 w-0 pointer-events-none"
            style={{ height: "var(--paper-printable-h, 264mm)" }}
          />
          <div
            ref={page1ContentRef}
            className="flex flex-col"
            style={{ gap: "var(--r-gap, 14px)" }}
          >
            <div className="space-y-3">
              {identityHeader}

              <div className="text-center pt-1">
                <h2
                  className="font-bold uppercase tracking-normal text-black"
                  style={{ fontSize: "var(--r-title-fs, 13.5px)" }}
                >
                  LAPORAN HASIL BELAJAR
                </h2>
              </div>
            </div>

            {/* Tabel Mata Pelajaran Wajib */}
            <table
              className="w-full table-fixed border-collapse border border-black"
              style={bodyTableStyle}
            >
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[23%]" />
                <col className="w-[12%]" />
                <col className="w-[60%]" />
              </colgroup>
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th style={thCellStyle} className="border border-black px-1.5 text-center font-bold">
                    No
                  </th>
                  <th style={thCellStyle} className="border border-black px-2 text-center font-bold">
                    Mata Pelajaran
                  </th>
                  <th style={thCellStyle} className="border border-black px-1.5 text-center font-bold">
                    Nilai Akhir
                  </th>
                  <th style={thCellStyle} className="border border-black px-2 text-center font-bold">
                    Capaian Kompetensi
                  </th>
                </tr>
                <tr>
                  <th
                    colSpan={4}
                    style={bodyCellStyle}
                    className="border border-black px-1.5 text-left font-bold bg-white"
                  >
                    Mata Pelajaran Wajib
                  </th>
                </tr>
              </thead>
              <tbody>
                {card.subjects.map((sub, idx) => (
                  <tr key={sub.subject_code}>
                    <td
                      style={bodyCellStyle}
                      className="border border-black px-1.5 text-center align-middle"
                    >
                      {idx + 1}
                    </td>
                    <td
                      style={bodyCellStyle}
                      className="border border-black px-2 align-middle break-words [overflow-wrap:anywhere]"
                    >
                      {toTitleCase(sub.subject_name)}
                    </td>
                    <td
                      style={bodyCellStyle}
                      className="border border-black px-1.5 text-center align-middle"
                    >
                      {sub.final_score ?? "-"}
                    </td>
                    <td
                      style={bodyCellStyle}
                      className="border border-black px-2 align-middle whitespace-pre-line break-words [overflow-wrap:anywhere]"
                    >
                      {sub.final_description || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Kokurikuler */}
            <table
              className="w-full table-fixed border-collapse border border-black"
              style={bodyTableStyle}
            >
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th style={thCellStyle} className="border border-black px-2 text-center font-bold">
                    Kokurikuler
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={kokuCellStyle} className="border border-black px-2.5 align-top">
                    {card.p5_assessments.length === 0 ? (
                      <span className="text-neutral-700">
                        Belum ada asesmen kegiatan kokurikuler pada semester ini.
                      </span>
                    ) : (() => {
                      const nonEmptyNotes = card.p5_assessments
                        .map((p) => (p.process_note ?? "").trim())
                        .filter(Boolean);
                      const allNarratives =
                        nonEmptyNotes.length > 0 &&
                        nonEmptyNotes.every((n) => /^pada semester ini\b/i.test(n));
                      if (allNarratives) {
                        // Catatan sudah berupa paragraf lengkap (dari e-Rapor/auto-generate), tampilkan unik tanpa duplikasi pembuka
                        const uniqueNarratives = Array.from(new Set(nonEmptyNotes));
                        return (
                          <div className="space-y-1">
                            {uniqueNarratives.map((text, idx) => (
                              <p key={idx} className="whitespace-pre-line">
                                {text}
                              </p>
                            ))}
                          </div>
                        );
                      }
                      return (
                        <div className="space-y-0.5">
                          <p>
                            Pada semester ini, ananda menunjukkan capaian yang baik dalam penguatan
                            profil lulusan, yang ditunjukkan melalui kegiatan kokurikuler{" "}
                            {uniqueProjects.map((t) => toTitleCase(t)).join(", ")}.
                          </p>
                          {card.p5_assessments.map((p, idx) => (
                            <p key={idx}>
                              Pada dimensi {p.dimension_name.toLowerCase()}, ananda{" "}
                              {(KOKURIKULER_LABEL[p.achievement_level] ?? p.achievement_level).toLowerCase()}
                              {p.process_note ? ` dalam ${p.process_note}` : "."}
                            </p>
                          ))}
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Ekstrakurikuler */}
            <table
              className="w-full table-fixed border-collapse border border-black"
              style={bodyTableStyle}
            >
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[32%]" />
                <col className="w-[63%]" />
              </colgroup>
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th style={thCellStyle} className="border border-black px-1.5 text-center font-bold">
                    No
                  </th>
                  <th style={thCellStyle} className="border border-black px-2 text-center font-bold">
                    Ekstrakurikuler
                  </th>
                  <th style={thCellStyle} className="border border-black px-2 text-center font-bold">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {card.extracurriculars.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      style={bodyCellStyle}
                      className="border border-black px-2 text-center text-neutral-600"
                    >
                      Tidak mengikuti kegiatan ekstrakurikuler tercatat
                    </td>
                  </tr>
                ) : (
                  card.extracurriculars.map((e, i) => (
                    <tr key={i}>
                      <td
                        style={bodyCellStyle}
                        className="border border-black px-1.5 text-center align-middle"
                      >
                        {i + 1}
                      </td>
                      <td
                        style={bodyCellStyle}
                        className="border border-black px-2 align-middle break-words [overflow-wrap:anywhere]"
                      >
                        {toTitleCase(e.name)}
                      </td>
                      <td
                        style={bodyCellStyle}
                        className="border border-black px-2 align-middle break-words [overflow-wrap:anywhere]"
                      >
                        {e.description || (e.predicate ? toTitleCase(e.predicate) : "-")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div ref={page1FooterRef}>{pageFooter(1)}</div>
        </div>
      </div>

      {/* HALAMAN 2 */}
      <div data-a4-sheet="true" className={pageClass}>
        <div
          className="flex flex-col justify-between"
          style={{
            ...(toMetricsCssVars(layoutMetrics.page2) as CSSProperties),
            minHeight: "var(--paper-printable-h, 264mm)",
          }}
        >
          <div className={compact ? "space-y-3" : "space-y-4"}>
            {identityHeader}

            {/* Ketidakhadiran & Catatan Wali Kelas */}
            <div
              className="print-avoid-break grid grid-cols-12 gap-4 items-stretch pt-1"
              style={bodyTableStyle}
            >
              <div className="col-span-4 flex flex-col">
                <table className="w-full flex-1 border-collapse border border-black">
                  <thead>
                    <tr className="bg-[#f2f2f2]">
                      <th
                        colSpan={2}
                        style={thCellStyle}
                        className="border border-black px-2 text-center font-bold"
                      >
                        Ketidakhadiran
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={bodyCellStyle} className="border border-black px-2 align-middle">
                        Sakit
                      </td>
                      <td
                        style={bodyCellStyle}
                        className="border border-black px-2 w-[22mm] whitespace-nowrap text-left align-middle"
                      >
                        : {card.sick_days} hari
                      </td>
                    </tr>
                    <tr>
                      <td style={bodyCellStyle} className="border border-black px-2 align-middle">
                        Izin
                      </td>
                      <td
                        style={bodyCellStyle}
                        className="border border-black px-2 w-[22mm] whitespace-nowrap text-left align-middle"
                      >
                        : {card.permission_days} hari
                      </td>
                    </tr>
                    <tr>
                      <td style={bodyCellStyle} className="border border-black px-2 align-middle">
                        Tanpa Keterangan
                      </td>
                      <td
                        style={bodyCellStyle}
                        className="border border-black px-2 w-[22mm] whitespace-nowrap text-left align-middle"
                      >
                        : {card.absent_days} hari
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="col-span-8 flex flex-col">
                <table className="w-full flex-1 border-collapse border border-black">
                  <thead>
                    <tr className="bg-[#f2f2f2]">
                      <th
                        style={thCellStyle}
                        className="border border-black px-2 text-center font-bold"
                      >
                        Catatan Wali Kelas
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-black px-2.5 py-2.5 align-middle whitespace-pre-line break-words [overflow-wrap:anywhere]">
                        {card.teacher_note?.trim() || "-"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tanggapan Orang Tua/Wali Murid */}
            <table
              className="print-avoid-break w-full table-fixed border-collapse border border-black"
              style={bodyTableStyle}
            >
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th
                    style={thCellStyle}
                    className="border border-black px-2 text-center font-bold"
                  >
                    Tanggapan Orang Tua/Wali Murid
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td
                    className="border border-black px-2.5"
                    style={{
                      height: compact
                        ? "calc(var(--paper-printable-h, 264mm) * 0.072)"
                        : "calc(var(--paper-printable-h, 264mm) * 0.088)",
                    }}
                  />
                </tr>
              </tbody>
            </table>

            {/* Keputusan Kenaikan Kelas / Kelulusan (Semester Genap) */}
            {promotionText && (
              <div
                className="print-avoid-break border border-black px-2.5 py-1.5 bg-neutral-50 text-black"
                style={bodyTableStyle}
              >
                <span className="font-bold uppercase">Keputusan: </span>
                <span>
                  Berdasarkan hasil pencapaian kompetensi semester ganjil dan genap, peserta didik
                  dinyatakan <strong className="uppercase">{promotionText}</strong>.
                </span>
              </div>
            )}
          </div>

          <div className={compact ? "mt-auto pt-4 space-y-4" : "mt-auto pt-6 space-y-6"}>
            {/* Tanda Tangan 3 Pihak */}
            <div
              className="print-avoid-break leading-[1.35] text-left space-y-4 pb-2"
              style={{ fontSize: "var(--r-header-fs, 11px)" }}
            >
              <div className="flex justify-between items-start gap-6 pr-10">
                <div className="w-fit max-w-[44%] min-w-0 text-left break-words">
                  <div aria-hidden="true">&nbsp;</div>
                  <div>Orang Tua Murid</div>
                  <div className={signSpacerClass} />
                  <div className="font-bold">....................................</div>
                </div>
                <div className="w-fit max-w-[44%] min-w-0 text-left break-words">
                  <div>
                    {resolveSchoolReportPlace(card.school, "Kota")},{" "}
                    {formatDateId(card.academic_year.final_report_date ?? new Date())}
                  </div>
                  <div>Wali Kelas</div>
                  <div className={signSpacerClass} />
                  <div className="font-bold">
                    {card.homeroom_teacher_name || "Guru Kelas"}
                  </div>
                  <div>NIP. {card.homeroom_teacher_nip || "-"}</div>
                </div>
              </div>

              <div className="flex justify-center pt-2">
                <div className="w-fit max-w-[46%] text-center break-words">
                  <div>Kepala Sekolah</div>
                  <div className={signSpacerClass} />
                  <div className="font-bold">
                    {card.school.principal_name || "Kepala Sekolah"}
                  </div>
                  <div>NIP. {card.school.principal_nip || "-"}</div>
                </div>
              </div>
            </div>

            <div>{pageFooter(2)}</div>
          </div>
        </div>
      </div>
    </>
  );
}

export function computeLegerSubjectStats(rows: ClassRecapRow[], subjects: Subject[]) {
  const byCode: Record<string, { avg: string; max: string; min: string }> = {};
  for (const s of subjects) {
    const vals = rows
      .map((r) => r.scores[s.code])
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (vals.length === 0) {
      byCode[s.code] = { avg: "-", max: "-", min: "-" };
    } else {
      const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
      byCode[s.code] = {
        avg: String(avg),
        max: String(Math.max(...vals)),
        min: String(Math.min(...vals)),
      };
    }
  }
  const rowAvgs = rows
    .filter((r) => Object.keys(r.scores).length > 0)
    .map((r) => r.average_score);
  const classAvg =
    rowAvgs.length > 0
      ? String(Math.round((rowAvgs.reduce((a, b) => a + b, 0) / rowAvgs.length) * 10) / 10)
      : "-";
  return { byCode, classAvg };
}

export function LegerDocumentBody({
  activeClass,
  activeYear,
  school,
  session,
  subjects,
  rows,
}: {
  activeClass: ClassGroup;
  activeYear?: AcademicYear | null;
  school: School | null;
  session?: UserSession | null;
  subjects: Subject[];
  rows: ClassRecapRow[];
}) {
  const subjectStats = computeLegerSubjectStats(rows, subjects);
  const homeroomName = activeClass.homeroom_teacher_name || session?.full_name || "Guru Kelas";
  const homeroomNip = activeClass.homeroom_teacher_nip || session?.nip || "-";
  const yearDesc = activeYear
    ? `Tahun Ajaran ${activeYear.year_label} · Semester ${activeYear.semester} (${
        activeYear.semester === 1 ? "Ganjil" : "Genap"
      })`
    : "";

  const nSub = subjects.length;
  const subColPx =
    nSub === 0 ? 0 : nSub <= 8 ? 44 : nSub <= 10 ? 38 : Math.max(30, Math.floor(380 / nSub));
  const nisColPx = 64;
  const nisnColPx = 70;
  const dobColPx = 64;
  const fixedSmallPx = 24 + nisColPx + nisnColPx + 36 + dobColPx + 36 + 30;
  const hasParentData = rows.some(
    (r) => Boolean(r.father_name?.trim()) || Boolean(r.mother_name?.trim())
  );
  const remainingTextPx = Math.max(280, 1040 - fixedSmallPx - subColPx * nSub);
  let nameColPx: number;
  let birthPlaceColPx: number;
  let fatherColPx: number;
  let motherColPx: number;
  if (!hasParentData) {
    fatherColPx = 58;
    motherColPx = 58;
    const remNamePlace = Math.max(160, remainingTextPx - fatherColPx - motherColPx);
    nameColPx = Math.round(remNamePlace * 0.68);
    birthPlaceColPx = remNamePlace - nameColPx;
  } else {
    nameColPx = Math.round(remainingTextPx * 0.36);
    birthPlaceColPx = Math.round(remainingTextPx * 0.18);
    fatherColPx = Math.round(remainingTextPx * 0.23);
    motherColPx = remainingTextPx - nameColPx - birthPlaceColPx - fatherColPx;
  }
  const totalTablePx =
    fixedSmallPx + nameColPx + birthPlaceColPx + fatherColPx + motherColPx + subColPx * nSub;
  const colPct = (px: number) => `${((px / totalTablePx) * 100).toFixed(3)}%`;

  return (
    <div className="space-y-1.5 text-slate-900">
      <div className="text-center space-y-0.5 pb-0.5">
        <h2 className="text-[12.5px] font-bold uppercase tracking-wide text-slate-900">
          LEGER NILAI AKHIR SEMESTER
        </h2>
        <div className="text-[11px] font-bold uppercase text-slate-900">
          {school?.name || session?.school_name || "-"}
        </div>
        {yearDesc && (
          <div className="text-[9.5px] font-medium text-slate-700">{yearDesc}</div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[9.5px] border border-slate-800 bg-slate-50 px-2.5 py-1">
        <span>
          <strong>Kelas / Fase:</strong>{" "}
          {formatClassPhaseLabel(
            activeClass.name,
            activeClass.grade_label,
            activeClass.phase_code
          )}
        </span>
        <span>
          <strong>Wali Kelas:</strong> {toTitleCase(homeroomName)}
        </span>
        <span>
          <strong>Jumlah Peserta Didik:</strong> {rows.length} Siswa
        </span>
      </div>

      <table
        className={`w-full table-fixed border-collapse border border-slate-800 ${
          nSub >= 10 ? "text-[7.5px]" : "text-[8px]"
        }`}
      >
        <colgroup>
          <col style={{ width: colPct(24) }} />
          <col style={{ width: colPct(nisColPx) }} />
          <col style={{ width: colPct(nisnColPx) }} />
          <col style={{ width: colPct(nameColPx) }} />
          <col style={{ width: colPct(36) }} />
          <col style={{ width: colPct(birthPlaceColPx) }} />
          <col style={{ width: colPct(dobColPx) }} />
          <col style={{ width: colPct(fatherColPx) }} />
          <col style={{ width: colPct(motherColPx) }} />
          {subjects.map((s) => (
            <col key={s.id} style={{ width: colPct(subColPx) }} />
          ))}
          <col style={{ width: colPct(36) }} />
          <col style={{ width: colPct(30) }} />
        </colgroup>
        <thead>
          <tr className="bg-slate-100">
            <th
              rowSpan={2}
              className="border border-slate-800 px-0.5 py-1 text-center align-middle"
            >
              No
            </th>
            <th
              rowSpan={2}
              className="border border-slate-800 px-1 py-1 text-center align-middle"
            >
              NIS
            </th>
            <th
              rowSpan={2}
              className="border border-slate-800 px-1 py-1 text-center align-middle"
            >
              NISN
            </th>
            <th
              rowSpan={2}
              className="border border-slate-800 px-1.5 py-1 text-left align-middle"
            >
              Nama Peserta Didik
            </th>
            <th
              rowSpan={2}
              className="border border-slate-800 px-0.5 py-1 text-center align-middle leading-tight"
            >
              Jenis Kelamin
            </th>
            <th
              rowSpan={2}
              className="border border-slate-800 px-1 py-1 text-left align-middle leading-tight"
            >
              Tempat Lahir
            </th>
            <th
              rowSpan={2}
              className="border border-slate-800 px-1 py-1 text-center align-middle leading-tight"
            >
              Tanggal Lahir
            </th>
            <th
              colSpan={2}
              className="border border-slate-800 px-1 py-1 text-center font-bold bg-slate-200/80"
            >
              Orang Tua
            </th>
            {subjects.length > 0 && (
              <th
                colSpan={subjects.length}
                className="border border-slate-800 px-1 py-1 text-center font-bold bg-slate-200/80"
              >
                Nilai
              </th>
            )}
            <th
              rowSpan={2}
              className="border border-slate-800 px-0.5 py-1 text-center align-middle bg-[#CCFBF1] text-[#0F766E]"
            >
              Rata²
            </th>
            <th
              rowSpan={2}
              className="border border-slate-800 px-0.5 py-1 text-center align-middle bg-[#CCFBF1] text-[#0F766E]"
            >
              Rank
            </th>
          </tr>
          <tr className="bg-slate-100">
            <th className="border border-slate-800 px-1 py-1 text-center font-bold">Ayah</th>
            <th className="border border-slate-800 px-1 py-1 text-center font-bold">Ibu</th>
            {subjects.map((s) => (
              <th
                key={s.id}
                title={toTitleCase(s.name)}
                className="border border-slate-800 px-0.5 py-1 text-center font-bold break-words [overflow-wrap:anywhere] leading-tight"
              >
                {formatSubjectShortLabel(s)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.student_enrollment_id} className="even:bg-slate-50/50">
              <td className="border border-slate-800 px-0.5 py-[2px] text-center font-mono">
                {r.attendance_number ?? i + 1}
              </td>
              <td className="border border-slate-800 px-1 py-[2px] text-center font-mono break-all">
                {r.nis || "-"}
              </td>
              <td className="border border-slate-800 px-1 py-[2px] text-center font-mono break-all">
                {r.nisn || "-"}
              </td>
              <td className="border border-slate-800 px-1.5 py-[2px] font-semibold leading-tight break-words [overflow-wrap:anywhere]">
                {toTitleCase(r.student_name)}
              </td>
              <td className="border border-slate-800 px-0.5 py-[2px] text-center font-semibold">
                {r.gender === "L" || r.gender === "P" ? r.gender : "-"}
              </td>
              <td className="border border-slate-800 px-1 py-[2px] leading-tight break-words [overflow-wrap:anywhere]">
                {toTitleCase(r.birth_place)}
              </td>
              <td className="border border-slate-800 px-1 py-[2px] text-center font-mono whitespace-nowrap">
                {formatDateShortId(r.birth_date)}
              </td>
              <td
                className={`border border-slate-800 px-1 py-[2px] leading-tight break-words [overflow-wrap:anywhere] ${
                  r.father_name?.trim() ? "text-left" : "text-center text-slate-400"
                }`}
              >
                {toTitleCase(r.father_name)}
              </td>
              <td
                className={`border border-slate-800 px-1 py-[2px] leading-tight break-words [overflow-wrap:anywhere] ${
                  r.mother_name?.trim() ? "text-left" : "text-center text-slate-400"
                }`}
              >
                {toTitleCase(r.mother_name)}
              </td>
              {subjects.map((s) => (
                <td key={s.id} className="border border-slate-800 px-0.5 py-[2px] text-center font-mono">
                  {r.scores[s.code] ?? "-"}
                </td>
              ))}
              <td className="border border-slate-800 px-0.5 py-[2px] text-center font-mono font-bold text-[#0F766E]">
                {Object.keys(r.scores).length > 0 ? r.average_score : "-"}
              </td>
              <td className="border border-slate-800 px-0.5 py-[2px] text-center font-bold">
                {r.rank > 0 ? r.rank : "-"}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-100 font-semibold">
          <tr>
            <td colSpan={9} className="border border-slate-800 px-2 py-[2px] text-left">
              Rata-Rata Kelas
            </td>
            {subjects.map((s) => (
              <td key={s.id} className="border border-slate-800 px-0.5 py-[2px] text-center font-mono">
                {subjectStats.byCode[s.code]?.avg ?? "-"}
              </td>
            ))}
            <td className="border border-slate-800 px-0.5 py-[2px] text-center font-mono font-bold text-[#0F766E]">
              {subjectStats.classAvg}
            </td>
            <td className="border border-slate-800 px-0.5 py-[2px] text-center">-</td>
          </tr>
          <tr>
            <td colSpan={9} className="border border-slate-800 px-2 py-[2px] text-left">
              Nilai Tertinggi
            </td>
            {subjects.map((s) => (
              <td key={s.id} className="border border-slate-800 px-0.5 py-[2px] text-center font-mono">
                {subjectStats.byCode[s.code]?.max ?? "-"}
              </td>
            ))}
            <td className="border border-slate-800 px-0.5 py-[2px] text-center">-</td>
            <td className="border border-slate-800 px-0.5 py-[2px] text-center">-</td>
          </tr>
          <tr>
            <td colSpan={9} className="border border-slate-800 px-2 py-[2px] text-left">
              Nilai Terendah
            </td>
            {subjects.map((s) => (
              <td key={s.id} className="border border-slate-800 px-0.5 py-[2px] text-center font-mono">
                {subjectStats.byCode[s.code]?.min ?? "-"}
              </td>
            ))}
            <td className="border border-slate-800 px-0.5 py-[2px] text-center">-</td>
            <td className="border border-slate-800 px-0.5 py-[2px] text-center">-</td>
          </tr>
        </tfoot>
      </table>

      {/* Tanda tangan pengesahan leger */}
      <div className="print-avoid-break pt-1.5 grid grid-cols-2 gap-10 text-[9.5px] text-center">
        <div>
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div className="h-[11mm]" />
          <div className="font-bold underline">{school?.principal_name || "Kepala Sekolah"}</div>
          <div>NIP. {school?.principal_nip || "-"}</div>
        </div>
        <div>
          <div>
            {resolveSchoolReportPlace(school, "Kota")},{" "}
            {formatDateId(activeYear?.final_report_date ?? new Date())}
          </div>
          <div>Wali Kelas {activeClass.name}</div>
          <div className="h-[11mm]" />
          <div className="font-bold underline">{homeroomName}</div>
          <div>NIP. {homeroomNip}</div>
        </div>
      </div>
    </div>
  );
}

export function buildBukuIndukSubjectMatrix(record: BukuIndukRecord) {
  const seen = new Map<string, string>();
  for (const h of record.history) {
    for (const s of h.subjects ?? []) {
      if (!seen.has(s.subject_code)) {
        seen.set(s.subject_code, s.subject_name);
      }
    }
  }
  const subjects = Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
  const chunks: BukuIndukRecord["history"][] = [];
  for (let i = 0; i < record.history.length; i += 6) {
    chunks.push(record.history.slice(i, i + 6));
  }
  return { subjects, chunks };
}

export function BukuIndukDocumentBody({ record }: { record: BukuIndukRecord }) {
  const subjectMatrix = buildBukuIndukSubjectMatrix(record);

  return (
    <div className="space-y-2.5 text-slate-900">
      <div className="text-center space-y-0.5 pb-1">
        <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-900">
          BUKU INDUK &amp; RIWAYAT HASIL BELAJAR PESERTA DIDIK
        </h2>
        <div className="text-[11.5px] font-bold uppercase text-slate-900">
          {record.school?.name || "-"}
        </div>
      </div>

      {/* I. Biodata Tetap 2 Pasang Kolom */}
      <div>
        <h3 className="text-[11px] font-bold uppercase mb-1.5 text-slate-900">
          I. Identitas Peserta Didik
        </h3>
        <table className="w-full table-fixed border-collapse border border-slate-800 text-[10px]">
          <colgroup>
            <col className="w-[18%]" />
            <col className="w-[32%]" />
            <col className="w-[18%]" />
            <col className="w-[32%]" />
          </colgroup>
          <tbody>
            <tr>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Nama Lengkap
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px] font-bold uppercase break-words [overflow-wrap:anywhere]">
                {record.student.full_name}
              </td>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                NIS / NISN
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px] font-mono">
                {record.student.nis || "-"} / {record.student.nisn || "-"}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                NIK
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px] font-mono">
                {record.student.nik || "-"}
              </td>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Status Siswa
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px] font-bold">
                {record.student.status}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Jenis Kelamin
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px]">
                {record.student.gender === "L" ? "Laki-laki" : "Perempuan"}
              </td>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Agama
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px]">
                {record.student.religion || "-"}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Tempat, Tgl Lahir
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px]">
                {record.student.birth_place || "-"}
                {record.student.birth_date
                  ? `, ${formatDateId(record.student.birth_date)}`
                  : ""}
              </td>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                HP Orang Tua/Wali
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px] font-mono">
                {record.student.guardian_phone || "-"}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Nama Ayah
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px]">
                {record.student.father_name || "-"}
              </td>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Nama Ibu
              </td>
              <td className="border border-slate-800 px-2 py-[2.5px]">
                {record.student.mother_name || "-"}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-800 bg-slate-50 px-2 py-[2.5px] font-semibold">
                Alamat
              </td>
              <td colSpan={3} className="border border-slate-800 px-2 py-[2.5px] break-words [overflow-wrap:anywhere]">
                {record.student.address || "-"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* II. Ringkasan Riwayat Lintas Semester */}
      <div>
        <h3 className="text-[11px] font-bold uppercase mb-1.5 text-slate-900">
          II. Ringkasan Riwayat Rapor Lintas Semester
        </h3>
        <table className="w-full table-fixed border-collapse border border-slate-800 text-[10px]">
          <colgroup>
            <col className="w-[14%]" />
            <col className="w-[11%]" />
            <col className="w-[19%]" />
            <col className="w-[10%]" />
            <col className="w-[11%]" />
            <col className="w-[19%]" />
            <col className="w-[16%]" />
          </colgroup>
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-800 px-1.5 py-1.5 text-left">Tahun Ajaran</th>
              <th className="border border-slate-800 px-1.5 py-1.5 text-center">Semester</th>
              <th className="border border-slate-800 px-2 py-1.5 text-left">Kelas</th>
              <th className="border border-slate-800 px-1 py-1.5 text-center">Rata-rata</th>
              <th className="border border-slate-800 px-1 py-1.5 text-center">S / I / A</th>
              <th className="border border-slate-800 px-2 py-1.5 text-left">Keputusan</th>
              <th className="border border-slate-800 px-1.5 py-1.5 text-left">Arsip Rapor</th>
            </tr>
          </thead>
          <tbody>
            {record.history.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="border border-slate-800 px-3 py-4 text-center text-slate-500"
                >
                  Belum ada riwayat pendaftaran kelas/semester untuk peserta didik ini.
                </td>
              </tr>
            ) : (
              record.history.map((h, i) => (
                <tr key={i}>
                  <td className="border border-slate-800 px-1.5 py-[2.5px] font-semibold align-middle">
                    {h.year_label}
                  </td>
                  <td className="border border-slate-800 px-1.5 py-[2.5px] text-center align-middle">
                    Smt {h.semester}
                  </td>
                  <td className="border border-slate-800 px-2 py-[2.5px] align-middle leading-snug">
                    {h.class_name} ({h.grade_label})
                  </td>
                  <td className="border border-slate-800 px-1 py-[2.5px] text-center font-mono font-bold text-[#0F766E] align-middle">
                    {h.average_score ?? "-"}
                  </td>
                  <td className="border border-slate-800 px-1 py-[2.5px] text-center font-mono align-middle">
                    {h.sick_days}/{h.permission_days}/{h.absent_days}
                  </td>
                  <td className="border border-slate-800 px-2 py-[2.5px] align-middle leading-snug">
                    {h.promotion_status
                      ? formatPromotionLabel(h.promotion_status, h.next_grade_label)
                      : "-"}
                  </td>
                  <td className="border border-slate-800 px-1.5 py-[2.5px] align-middle leading-snug">
                    {h.is_finalized ? (
                      <span className="font-semibold text-emerald-800">
                        Final ({formatDateShortId(h.finalized_at)})
                      </span>
                    ) : (
                      <span className="text-slate-500">Draf</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* III. Matriks Nilai Per Mata Pelajaran Lintas Semester */}
      {subjectMatrix.subjects.length > 0 && subjectMatrix.chunks.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-[11px] font-bold uppercase text-slate-900">
            III. Rekap Nilai Mata Pelajaran Lintas Semester
          </h3>
          {subjectMatrix.chunks.map((chunk, chunkIdx) => (
            <table
              key={chunkIdx}
              className="w-full table-fixed border-collapse border border-slate-800 text-[9.5px]"
            >
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[35%]" />
                {chunk.map((_, ci) => (
                  <col key={ci} style={{ width: `${60 / chunk.length}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-800 px-1 py-1.5 text-center">No</th>
                  <th className="border border-slate-800 px-2 py-1.5 text-left">
                    Mata Pelajaran
                  </th>
                  {chunk.map((h, ci) => (
                    <th
                      key={ci}
                      className="border border-slate-800 px-1 py-1 text-center leading-tight"
                    >
                      <div>{h.class_name}</div>
                      <div className="text-[8.5px] font-normal text-slate-700">
                        {h.year_label} · S{h.semester}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {subjectMatrix.subjects.map((sub, sIdx) => (
                  <tr key={sub.code}>
                    <td className="border border-slate-800 px-1 py-[2.5px] text-center">
                      {sIdx + 1}
                    </td>
                    <td className="border border-slate-800 px-2 py-[2.5px] font-medium leading-snug break-words [overflow-wrap:anywhere]">
                      {sub.name}
                    </td>
                    {chunk.map((h, ci) => {
                      const found = h.subjects?.find((x) => x.subject_code === sub.code);
                      return (
                        <td
                          key={ci}
                          className="border border-slate-800 px-1 py-[2.5px] text-center font-mono"
                        >
                          {found?.final_score ?? "-"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      )}

      {/* Pengesahan Kepala Sekolah */}
      <div className="print-avoid-break pt-2 flex justify-end text-[10px]">
        <div className="min-w-[230px] text-center">
          <div>
            {resolveSchoolReportPlace(record.school, "Kota")}, {formatDateId(new Date())}
          </div>
          <div>Mengetahui, Kepala Sekolah</div>
          <div className="h-[13mm]" />
          <div className="font-bold underline">
            {record.school?.principal_name || "Kepala Sekolah"}
          </div>
          <div>NIP. {record.school?.principal_nip || "-"}</div>
        </div>
      </div>
    </div>
  );
}
