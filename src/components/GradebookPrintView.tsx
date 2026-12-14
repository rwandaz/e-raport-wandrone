import { useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import type { PaperSize } from "../utils/pdfExport";
import type {
  AcademicYear,
  AssessmentColumn,
  ClassGroup,
  GradeWeightConfig,
  GradebookStudentRow,
  School,
  Subject,
  TujuanPembelajaran,
} from "../types";
import { formatDateId } from "../utils/dateFormat";
import { buildDaftarNilaiPdfFileName } from "../utils/downloadFilename";
import {
  buildSplitDescriptions,
  computeGradePredicate,
  computeGradebookRow,
  computeGradebookStats,
} from "../utils/gradeProcessing";
import { resolveSchoolReportPlace, toTitleCase } from "../utils/textFormat";
import { A4PreviewCanvas, triggerA4Print } from "./A4DocumentShell";

export function GradebookDocumentBody({
  school,
  activeClass,
  activeYear,
  subject,
  assessments,
  rows,
  tps,
  allTps,
  config,
  includeFormatif,
}: {
  school: School | null;
  activeClass: ClassGroup;
  activeYear?: AcademicYear | null;
  subject?: Subject | null;
  assessments: AssessmentColumn[];
  rows: GradebookStudentRow[];
  tps: TujuanPembelajaran[];
  allTps?: TujuanPembelajaran[];
  config: GradeWeightConfig;
  includeFormatif: boolean;
}) {
  const printCols = assessments.filter(
    (c) => includeFormatif || c.category !== "FORMATIF"
  );
  const calcTps = allTps && allTps.length > 0 ? allTps : tps;
  const tpMap = new Map(calcTps.map((t) => [t.id, t]));
  const validTpIds = new Set(calcTps.map((t) => t.id));
  const stats = computeGradebookStats(assessments, rows, config, validTpIds);

  const formulaLabel =
    config.calculation_mode === "WEIGHTED_COMPONENTS"
      ? `Pembobotan (${config.weight_slm}% SLM + ${config.weight_sts}% STS + ${config.weight_sas}% SAS)`
      : "Rata-rata Sumatif (SLM per TP + STS + SAS)";

  const yearSubtitle = activeYear
    ? `Tahun Ajaran ${activeYear.year_label} · Semester ${activeYear.semester} (${
        activeYear.semester === 1 ? "Ganjil" : "Genap"
      })`
    : "";

  const reportDateLabel = formatDateId(
    activeYear?.final_report_date || new Date(),
    formatDateId(new Date())
  );
  const placeCity = resolveSchoolReportPlace(school, "Tempat");

  // Proporsi lebar kolom A4 Landscape (~1040px area cetak): kolom angka dibuat ramping,
  // sedangkan kolom TP Optimal (T) & Perlu Peningkatan (R) mendapat ruang lebar untuk deskripsi.
  const noPx = 22;
  const nisnPx = 62;
  const namePx = 126;
  const scoreColPx = printCols.length >= 8 ? 30 : 34;
  const finalPx = 38;
  const predPx = 38;
  const fixedUsed = noPx + nisnPx + namePx + printCols.length * scoreColPx + finalPx + predPx;
  const descBudget = Math.max(360, 1040 - fixedUsed);
  const tColPx = Math.floor(descBudget / 2);
  const rColPx = descBudget - tColPx;
  const totalPx = fixedUsed + tColPx + rColPx;
  const colPct = (px: number) => `${((px / totalPx) * 100).toFixed(2)}%`;

  return (
    <div className="space-y-1.5 text-slate-900">
          <div className="text-center border-b border-slate-800 pb-1 space-y-0.5">
            <h2 className="font-bold text-[11.5px] tracking-wide uppercase text-slate-900">
              DAFTAR NILAI &amp; PENGOLAHAN ASESMEN SUMATIF
            </h2>
            <div className="font-bold text-[10.5px] text-slate-900 uppercase">
              {school?.name?.trim() || "-"}
            </div>
            {yearSubtitle && (
              <div className="text-[9px] font-medium text-slate-700">{yearSubtitle}</div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 text-[9px] border border-slate-800 bg-slate-50 px-2.5 py-1">
            <div>
              <strong>Mata Pelajaran:</strong> {subject?.name ?? "-"}
            </div>
            <div>
              <strong>Kelas / Fase:</strong> {activeClass.name}
              {activeClass.phase_code ? ` (Fase ${activeClass.phase_code})` : ""}
            </div>
            <div>
              <strong>Wali Kelas:</strong>{" "}
              {toTitleCase(activeClass.homeroom_teacher_name || "-")}
            </div>
            <div className="col-span-2">
              <strong>Rumus Pengolahan:</strong> {formulaLabel}
            </div>
            <div>
              <strong>Acuan Interval KKTP:</strong> {config.kktp_threshold}–{config.kktp_high_threshold} ·{" "}
              <strong>Siswa:</strong> {rows.length}
            </div>
          </div>

          <table className="w-full table-fixed border-collapse border border-slate-800 text-[8px]">
            <colgroup>
              <col style={{ width: colPct(noPx) }} />
              <col style={{ width: colPct(nisnPx) }} />
              <col style={{ width: colPct(namePx) }} />
              {printCols.map((col) => (
                <col key={col.id} style={{ width: colPct(scoreColPx) }} />
              ))}
              <col style={{ width: colPct(finalPx) }} />
              <col style={{ width: colPct(predPx) }} />
              <col style={{ width: colPct(tColPx) }} />
              <col style={{ width: colPct(rColPx) }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-800 px-0.5 py-1 text-center">No</th>
                <th className="border border-slate-800 px-1 py-1 text-center">NISN</th>
                <th className="border border-slate-800 px-1.5 py-1 text-left">
                  Nama Peserta Didik
                </th>
                {printCols.map((col) => {
                  const tpCode = col.tp_id
                    ? tpMap.get(col.tp_id)?.tp_code ?? col.tp_code
                    : null;
                  return (
                    <th
                      key={col.id}
                      className="border border-slate-800 px-0.5 py-0.5 text-center leading-tight break-words [overflow-wrap:anywhere]"
                    >
                      <div className="font-bold">{col.title}</div>
                      <div className="font-normal text-[7px] text-slate-600">
                        {tpCode || col.category}
                      </div>
                    </th>
                  );
                })}
                <th className="border border-slate-800 px-0.5 py-1 text-center bg-[#CCFBF1] text-[#0F766E] leading-tight">
                  Nilai Akhir
                </th>
                <th className="border border-slate-800 px-0.5 py-1 text-center leading-tight">
                  Pred
                </th>
                <th className="border border-slate-800 px-1.5 py-1 text-left bg-emerald-50 text-emerald-950">
                  Deskripsi Capaian Optimal (T)
                </th>
                <th className="border border-slate-800 px-1.5 py-1 text-left bg-amber-50 text-amber-950">
                  Deskripsi Perlu Peningkatan (R)
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const comp = computeGradebookRow(
                  assessments,
                  r.scores,
                  config,
                  validTpIds
                );
                const optDescs = comp.optimalTpIds
                  .map((id) => tpMap.get(id)?.description)
                  .filter((x): x is string => Boolean(x));
                const impDescs = comp.improvementTpIds
                  .map((id) => tpMap.get(id)?.description)
                  .filter((x): x is string => Boolean(x));
                const split =
                  comp.finalScore !== null
                    ? buildSplitDescriptions(optDescs, impDescs, comp.finalScore)
                    : { highest: null, lowest: null };
                const pred = computeGradePredicate(comp.finalScore) ?? "-";
                return (
                  <tr key={r.student_enrollment_id} className="even:bg-slate-50/70 align-top">
                    <td className="border border-slate-800 px-0.5 py-[2px] text-center font-mono">
                      {r.attendance_number ?? i + 1}
                    </td>
                    <td className="border border-slate-800 px-1 py-[2px] text-center font-mono break-all">
                      {r.nisn || "-"}
                    </td>
                    <td className="border border-slate-800 px-1.5 py-[2px] font-semibold leading-tight break-words [overflow-wrap:anywhere]">
                      {toTitleCase(r.student_name)}
                    </td>
                    {printCols.map((col) => {
                      const v = r.scores[col.id];
                      return (
                        <td
                          key={col.id}
                          className="border border-slate-800 px-0.5 py-[2px] text-center font-mono"
                        >
                          {v !== null && v !== undefined ? v : "-"}
                        </td>
                      );
                    })}
                    <td className="border border-slate-800 px-0.5 py-[2px] text-center font-mono font-bold bg-[#CCFBF1]/50">
                      {comp.finalScore ?? "-"}
                    </td>
                    <td className="border border-slate-800 px-0.5 py-[2px] text-center font-bold">
                      {pred}
                    </td>
                    <td className="border border-slate-800 px-1.5 py-[2px] text-left leading-snug break-words [overflow-wrap:anywhere]">
                      {split.highest || "-"}
                    </td>
                    <td className="border border-slate-800 px-1.5 py-[2px] text-left leading-snug break-words [overflow-wrap:anywhere]">
                      {split.lowest || "-"}
                    </td>
                  </tr>
                );
              })}

              <tr className="bg-slate-100 font-semibold">
                <td colSpan={3} className="border border-slate-800 px-2 py-1 text-right">
                  Rata-rata Kelas
                </td>
                {printCols.map((col) => {
                  const s = stats.colStats[col.id];
                  return (
                    <td
                      key={col.id}
                      className="border border-slate-800 px-1 py-1 text-center font-mono"
                    >
                      {s?.avg !== null && s?.avg !== undefined ? s.avg.toFixed(1) : "-"}
                    </td>
                  );
                })}
                <td className="border border-slate-800 px-1.5 py-1 text-center font-mono bg-[#CCFBF1]/60">
                  {stats.finalStats.avg !== null ? stats.finalStats.avg.toFixed(1) : "-"}
                </td>
                <td colSpan={3} className="border border-slate-800 px-1.5 py-1" />
              </tr>

              <tr className="bg-slate-50">
                <td
                  colSpan={3}
                  className="border border-slate-800 px-2 py-1 text-right font-semibold"
                >
                  Nilai Tertinggi / Terendah
                </td>
                {printCols.map((col) => {
                  const s = stats.colStats[col.id];
                  return (
                    <td
                      key={col.id}
                      className="border border-slate-800 px-1 py-1 text-center font-mono"
                    >
                      {s?.max !== null && s?.min !== null ? `${s.max} / ${s.min}` : "-"}
                    </td>
                  );
                })}
                <td className="border border-slate-800 px-1.5 py-1 text-center font-mono font-semibold bg-[#CCFBF1]/60">
                  {stats.finalStats.max !== null && stats.finalStats.min !== null
                    ? `${stats.finalStats.max} / ${stats.finalStats.min}`
                    : "-"}
                </td>
                <td colSpan={3} className="border border-slate-800 px-1.5 py-1" />
              </tr>
            </tbody>
          </table>

          <div className="grid grid-cols-12 gap-4 pt-1 items-start">
            <div className="col-span-7 print-avoid-break border border-slate-400 rounded p-2 bg-slate-50 text-[8px] space-y-1.5 leading-snug">
              <div className="space-y-0.5">
                <div className="font-bold text-slate-900">Uraian Tujuan Pembelajaran (TP):</div>
                {tps.length === 0 ? (
                  <div className="text-slate-600">Belum ada TP terdaftar.</div>
                ) : (
                  tps.map((tp) => (
                    <div key={tp.id}>
                      <strong className="font-mono">{tp.tp_code}:</strong> {tp.description}
                    </div>
                  ))
                )}
              </div>
              <div className="border-t border-slate-300 pt-1 space-y-0.5">
                <div className="font-bold text-slate-900">Keterangan Singkatan:</div>
                <div>
                  <strong>SLM:</strong> Sumatif Lingkup Materi · <strong>STS:</strong> Sumatif Tengah
                  Semester · <strong>SAS:</strong> Sumatif Akhir Semester
                </div>
                <div>
                  <strong>KKTP:</strong> Kriteria Ketercapaian TP · <strong>T:</strong> TP Tercapai
                  Optimal · <strong>R:</strong> TP Perlu Peningkatan
                </div>
                <div>
                  <strong>NISN:</strong> Nomor Induk Siswa Nasional ·{" "}
                  <em>Asesmen Formatif hanya pantauan proses dan tidak dihitung ke Nilai Akhir.</em>
                </div>
              </div>
            </div>

            <div className="col-span-5 print-avoid-break grid grid-cols-2 gap-4 pt-0.5 text-[9px]">
              <div className="text-center space-y-8">
                <div>
                  <div>Mengetahui,</div>
                  <div className="font-semibold">Kepala Sekolah</div>
                </div>
                <div>
                  <div className="font-bold underline">
                    {school?.principal_name?.trim() || "...................................."}
                  </div>
                  <div className="font-mono text-[8px]">
                    NIP. {school?.principal_nip?.trim() || "-"}
                  </div>
                </div>
              </div>
              <div className="text-center space-y-8">
                <div>
                  <div>
                    {placeCity}, {reportDateLabel}
                  </div>
                  <div className="font-semibold">Wali Kelas / Guru Mata Pelajaran</div>
                </div>
                <div>
                  <div className="font-bold underline">
                    {toTitleCase(activeClass.homeroom_teacher_name || "") ||
                      "...................................."}
                  </div>
                  <div className="font-mono text-[8px]">
                    NIP. {activeClass.homeroom_teacher_nip?.trim() || "-"}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
  );
}

export function GradebookPrintView({
  school,
  activeClass,
  activeYear,
  subject,
  assessments,
  rows,
  tps,
  allTps,
  config,
  includeFormatif,
  onToggleIncludeFormatif,
  onBack,
}: {
  school: School | null;
  activeClass: ClassGroup;
  activeYear?: AcademicYear | null;
  subject?: Subject | null;
  assessments: AssessmentColumn[];
  rows: GradebookStudentRow[];
  tps: TujuanPembelajaran[];
  allTps?: TujuanPembelajaran[];
  config: GradeWeightConfig;
  includeFormatif: boolean;
  onToggleIncludeFormatif: (checked: boolean) => void;
  onBack: () => void;
}) {
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const printFileName = buildDaftarNilaiPdfFileName({
    subjectName: subject?.name ?? "Mata_Pelajaran",
    className: activeClass.name,
    academicYear: activeYear,
  });

  return (
    <div className="space-y-3 w-full print:space-y-0">
      <div className="no-print bg-white rounded-lg border border-wan-line shadow-sm p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 px-3 text-xs font-bold text-wan-ink"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Olah Nilai
          </button>
          <label className="h-9 inline-flex items-center gap-1.5 text-xs font-semibold text-wan-slate cursor-pointer select-none bg-wan-mist border border-wan-line rounded-lg px-3">
            <input
              type="checkbox"
              checked={includeFormatif}
              onChange={(e) => onToggleIncludeFormatif(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Sertakan Kolom Asesmen Formatif</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => void triggerA4Print(printFileName)}
          className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-white px-4 text-xs font-bold shadow-sm"
        >
          <Printer className="w-3.5 h-3.5 text-[#2DD4BF]" /> Cetak / Simpan PDF {paperSize}
        </button>
      </div>

      <A4PreviewCanvas
        orientation="landscape"
        paperSize={paperSize}
        onPaperSizeChange={setPaperSize}
        label={`${subject?.name ?? "Mata Pelajaran"} · ${activeClass.name} · ${rows.length} Siswa`}
      >
        <GradebookDocumentBody
          school={school}
          activeClass={activeClass}
          activeYear={activeYear}
          subject={subject}
          assessments={assessments}
          rows={rows}
          tps={tps}
          allTps={allTps}
          config={config}
          includeFormatif={includeFormatif}
        />
      </A4PreviewCanvas>
    </div>
  );
}
