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
  toTitleCase,
} from "../utils/textFormat";

const KOKURIKULER_LABEL: Record<string, string> = {
  MB: "Mulai Berkembang",
  SB: "Sedang Berkembang",
  BSH: "Berkembang Sesuai Harapan",
  SAB: "Sangat Berkembang",
};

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
  const bodyTextClass = compact ? "text-[8.5px]" : "text-[9px]";
  const headerTextClass = compact ? "text-[9px]" : "text-[9.5px]";
  const signSpacerClass = compact ? "h-[12mm]" : "h-[14mm]";
  const cellPadClass = compact ? "py-[2.5px]" : "py-[3px]";

  const pageClass =
    "print-container print-a4-paper a4-doc-font bg-white ring-1 ring-slate-300 shadow-md a4-paper-portrait-15mm print-page-break text-slate-900";

  const identityHeader = (
    <table className={`w-full table-fixed border-collapse ${headerTextClass} leading-[1.35]`}>
      <colgroup>
        <col className="w-[15%]" />
        <col className="w-[2%]" />
        <col className="w-[41%]" />
        <col className="w-[15%]" />
        <col className="w-[2%]" />
        <col className="w-[25%]" />
      </colgroup>
      <tbody>
        <tr>
          <td className="py-[1px] align-top">Nama Murid</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] pr-3 uppercase align-top">{card.student.full_name}</td>
          <td className="py-[1px] align-top">Kelas</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] align-top">
            {card.class_name || `Kelas ${card.grade_label}`}
          </td>
        </tr>
        <tr>
          <td className="py-[1px] align-top">NIS/NISN</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] pr-3 align-top">
            {card.student.nis || "-"} / {card.student.nisn || "-"}
          </td>
          <td className="py-[1px] align-top">Fase</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] align-top">{card.phase_code || "-"}</td>
        </tr>
        <tr>
          <td className="py-[1px] align-top">Sekolah</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] pr-3 uppercase align-top">{card.school.name}</td>
          <td className="py-[1px] align-top">Semester</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] align-top">{card.academic_year.semester}</td>
        </tr>
        <tr>
          <td className="py-[1px] align-top">Alamat</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] pr-3 align-top">{card.school.address || "-"}</td>
          <td className="py-[1px] align-top">Tahun Ajaran</td>
          <td className="py-[1px] text-center align-top">:</td>
          <td className="py-[1px] align-top">{card.academic_year.year_label}</td>
        </tr>
      </tbody>
    </table>
  );

  const pageFooter = (pageNumber: number) => (
    <div
      className={`pt-1 border-t border-slate-700 flex items-center justify-between italic ${
        compact ? "text-[7.5px]" : "text-[8px]"
      } text-slate-800`}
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
        <div className="min-h-[264mm] flex flex-col justify-between">
          <div className={compact ? "space-y-2" : "space-y-2.5"}>
            {identityHeader}

            <div className="text-center pt-1">
              <h2
                className={`${
                  compact ? "text-[11px]" : "text-[12px]"
                } font-bold uppercase tracking-wide text-slate-950`}
              >
                LAPORAN HASIL BELAJAR
              </h2>
            </div>

            {/* Tabel Mata Pelajaran Wajib */}
            <table
              className={`w-full table-fixed border-collapse border border-slate-800 ${bodyTextClass} leading-[1.28]`}
            >
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[24%]" />
                <col className="w-[11%]" />
                <col className="w-[60%]" />
              </colgroup>
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th className="border border-slate-800 px-1.5 py-[4px] text-center font-bold">
                    No
                  </th>
                  <th className="border border-slate-800 px-2 py-[4px] text-center font-bold">
                    Mata Pelajaran
                  </th>
                  <th className="border border-slate-800 px-1.5 py-[4px] text-center font-bold">
                    Nilai Akhir
                  </th>
                  <th className="border border-slate-800 px-2 py-[4px] text-center font-bold">
                    Capaian Kompetensi
                  </th>
                </tr>
                <tr>
                  <th
                    colSpan={4}
                    className="border border-slate-800 px-2 py-[3px] text-left font-bold bg-white"
                  >
                    Mata Pelajaran Wajib
                  </th>
                </tr>
              </thead>
              <tbody>
                {card.subjects.map((sub, idx) => (
                  <tr key={sub.subject_code}>
                    <td
                      className={`border border-slate-800 px-1.5 ${cellPadClass} text-center align-middle`}
                    >
                      {idx + 1}
                    </td>
                    <td
                      className={`border border-slate-800 px-2 ${cellPadClass} align-middle break-words [overflow-wrap:anywhere]`}
                    >
                      {toTitleCase(sub.subject_name)}
                    </td>
                    <td
                      className={`border border-slate-800 px-1.5 ${cellPadClass} text-center align-middle`}
                    >
                      {sub.final_score ?? "-"}
                    </td>
                    <td
                      className={`border border-slate-800 px-2 ${cellPadClass} leading-[1.28] align-middle whitespace-pre-line break-words [overflow-wrap:anywhere]`}
                    >
                      {sub.final_description || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Kokurikuler */}
            <table
              className={`w-full table-fixed border-collapse border border-slate-800 ${bodyTextClass} leading-[1.35]`}
            >
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th className="border border-slate-800 px-2 py-[4px] text-center font-bold">
                    Kokurikuler
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-800 px-2.5 py-2 align-top">
                    {card.p5_assessments.length === 0 ? (
                      <span className="text-slate-600">
                        Belum ada asesmen kegiatan kokurikuler pada semester ini.
                      </span>
                    ) : (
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
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Ekstrakurikuler */}
            <table
              className={`w-full table-fixed border-collapse border border-slate-800 ${bodyTextClass} leading-[1.28]`}
            >
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[33%]" />
                <col className="w-[62%]" />
              </colgroup>
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th className="border border-slate-800 px-1.5 py-[4px] text-center font-bold">
                    No
                  </th>
                  <th className="border border-slate-800 px-2 py-[4px] text-center font-bold">
                    Ekstrakurikuler
                  </th>
                  <th className="border border-slate-800 px-2 py-[4px] text-center font-bold">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {card.extracurriculars.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="border border-slate-800 px-2 py-[3px] text-center text-slate-500"
                    >
                      Tidak mengikuti kegiatan ekstrakurikuler tercatat
                    </td>
                  </tr>
                ) : (
                  card.extracurriculars.map((e, i) => (
                    <tr key={i}>
                      <td
                        className={`border border-slate-800 px-1.5 ${cellPadClass} text-center align-middle`}
                      >
                        {i + 1}
                      </td>
                      <td
                        className={`border border-slate-800 px-2 ${cellPadClass} align-middle break-words [overflow-wrap:anywhere]`}
                      >
                        {toTitleCase(e.name)}
                      </td>
                      <td
                        className={`border border-slate-800 px-2 ${cellPadClass} align-middle leading-[1.28] break-words [overflow-wrap:anywhere]`}
                      >
                        {e.description || (e.predicate ? toTitleCase(e.predicate) : "-")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {pageFooter(1)}
        </div>
      </div>

      {/* HALAMAN 2 */}
      <div data-a4-sheet="true" className={pageClass}>
        <div className="min-h-[264mm] flex flex-col justify-between">
          <div className={compact ? "space-y-3" : "space-y-3.5"}>
            {identityHeader}

            {/* Ketidakhadiran & Catatan Wali Kelas */}
            <div
              className={`print-avoid-break grid grid-cols-12 gap-4 items-stretch ${bodyTextClass} leading-[1.3] pt-1`}
            >
              <div className="col-span-4 flex flex-col">
                <table className="w-full flex-1 border-collapse border border-slate-800">
                  <thead>
                    <tr className="bg-[#f2f2f2]">
                      <th
                        colSpan={2}
                        className="border border-slate-800 px-2 py-[4px] text-center font-bold"
                      >
                        Ketidakhadiran
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-800 px-2 py-[4px] align-middle">
                        Sakit
                      </td>
                      <td className="border border-slate-800 px-2 py-[4px] w-20 text-left align-middle">
                        : {card.sick_days} hari
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-800 px-2 py-[4px] align-middle">
                        Izin
                      </td>
                      <td className="border border-slate-800 px-2 py-[4px] w-20 text-left align-middle">
                        : {card.permission_days} hari
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-800 px-2 py-[4px] align-middle">
                        Tanpa Keterangan
                      </td>
                      <td className="border border-slate-800 px-2 py-[4px] w-20 text-left align-middle">
                        : {card.absent_days} hari
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="col-span-8 flex flex-col">
                <table className="w-full flex-1 border-collapse border border-slate-800">
                  <thead>
                    <tr className="bg-[#f2f2f2]">
                      <th className="border border-slate-800 px-2 py-[4px] text-center font-bold">
                        Catatan Wali Kelas
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-800 px-2.5 py-2.5 align-middle whitespace-pre-line break-words [overflow-wrap:anywhere]">
                        {card.teacher_note?.trim() || "-"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tanggapan Orang Tua/Wali Murid */}
            <table
              className={`print-avoid-break w-full table-fixed border-collapse border border-slate-800 ${bodyTextClass}`}
            >
              <thead>
                <tr className="bg-[#f2f2f2]">
                  <th className="border border-slate-800 px-2 py-[4px] text-center font-bold">
                    Tanggapan Orang Tua/Wali Murid
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td
                    className={`border border-slate-800 px-2.5 ${
                      compact ? "h-[20mm]" : "h-[24mm]"
                    }`}
                  />
                </tr>
              </tbody>
            </table>

            {/* Keputusan Kenaikan Kelas / Kelulusan (Semester Genap) */}
            {promotionText && (
              <div
                className={`print-avoid-break border border-slate-800 px-2.5 py-1.5 ${bodyTextClass} bg-slate-50`}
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
              className={`print-avoid-break ${
                compact ? "space-y-3" : "space-y-4"
              } ${headerTextClass}`}
            >
              <div className="grid grid-cols-12 gap-4">
                <div className="col-span-6 pl-1">
                  <div className="pt-4">Orang Tua Murid</div>
                  <div className={signSpacerClass} />
                  <div>....................................</div>
                </div>
                <div className="col-span-6 pl-10">
                  <div>
                    {card.school.city || "Kota"},{" "}
                    {formatDateId(card.academic_year.final_report_date ?? new Date())}
                  </div>
                  <div>Wali Kelas</div>
                  <div className={signSpacerClass} />
                  <div className="font-bold underline">
                    {card.homeroom_teacher_name || "Guru Kelas"}
                  </div>
                  <div>NIP. {card.homeroom_teacher_nip || "-"}</div>
                </div>
              </div>

              <div className="flex justify-center text-center pt-2">
                <div className="min-w-[230px]">
                  <div>Kepala Sekolah</div>
                  <div className={signSpacerClass} />
                  <div className="font-bold underline">
                    {card.school.principal_name || "Kepala Sekolah"}
                  </div>
                  <div>NIP. {card.school.principal_nip || "-"}</div>
                </div>
              </div>
            </div>

            {pageFooter(2)}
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
            {school?.city || "Kota"},{" "}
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
            {record.school?.city || "Kota"}, {formatDateId(new Date())}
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
