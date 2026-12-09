import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCheck,
  FileText,
  Lock,
  Printer,
  Unlock,
  X,
} from "lucide-react";
import { api } from "../api/webApi";
import { A4PreviewCanvas, triggerA4Print } from "../components/A4DocumentShell";
import { RaporCoverBiodataPages } from "../components/RaporCoverBiodataPrint";
import { ActionDropdown } from "../components/ActionDropdown";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { PageHeaderCard } from "../components/PageHeaderCard";
import type {
  AcademicYear,
  BukuIndukRecord,
  ClassGroup,
  ClassRecapRow,
  PageId,
  School,
  Student,
  StudentReportCard,
  Subject,
  UserSession,
} from "../types";
import { formatDateId, formatDateShortId } from "../utils/dateFormat";
import { formatPromotionLabel } from "../utils/eraporSdBridge";
import {
  formatClassPhaseLabel,
  formatGenderTitleCase,
  formatSubjectShortLabel,
  toTitleCase,
} from "../utils/textFormat";

const KOKURIKULER_LABEL: Record<string, string> = {
  MB: "Mulai Berkembang",
  SB: "Sedang Berkembang",
  BSH: "Berkembang Sesuai Harapan",
  SAB: "Sangat Berkembang",
};

function ReportCardDocumentBody({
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
  const bodyTextClass = compact ? "text-[9px]" : "text-[9.5px]";
  const sectionTitleClass = compact
    ? "text-[9.5px] font-bold uppercase mb-0.5 text-slate-900"
    : "text-[10px] font-bold uppercase mb-0.5 text-slate-900";
  const signSpacerClass = compact ? "h-[10mm]" : "h-[12mm]";
  const cellPadClass = compact ? "py-[1.5px]" : "py-[2px]";

  return (
    <div className={`${compact ? "space-y-1" : "space-y-1.5"} text-slate-900`}>
      <div className="text-center">
        <h2
          className={`${
            compact ? "text-[13.5px]" : "text-[14.5px]"
          } font-extrabold uppercase tracking-wider text-slate-950`}
        >
          LAPORAN HASIL BELAJAR
        </h2>
      </div>

      {/* Identitas Peserta Didik */}
      <table className={`w-full table-fixed border-collapse ${bodyTextClass} leading-[1.2]`}>
        <colgroup>
          <col className="w-[18%]" />
          <col className="w-[2%]" />
          <col className="w-[32%]" />
          <col className="w-[17%]" />
          <col className="w-[2%]" />
          <col className="w-[29%]" />
        </colgroup>
        <tbody>
          <tr>
            <td className="py-[1px] text-slate-700 align-top">Nama Peserta Didik</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] pr-3 font-bold align-top">
              {toTitleCase(card.student.full_name)}
            </td>
            <td className="py-[1px] text-slate-700 align-top">Kelas / Fase</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] font-semibold align-top">
              {formatClassPhaseLabel(card.class_name, card.grade_label, card.phase_code)}
            </td>
          </tr>
          <tr>
            <td className="py-[1px] text-slate-700 align-top">NIS</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] pr-3 align-top">{card.student.nis || "-"}</td>
            <td className="py-[1px] text-slate-700 align-top">Semester</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] align-top">
              {card.academic_year.semester} ({card.academic_year.semester === 1 ? "Ganjil" : "Genap"})
            </td>
          </tr>
          <tr>
            <td className="py-[1px] text-slate-700 align-top">NISN</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] pr-3 align-top">{card.student.nisn || "-"}</td>
            <td className="py-[1px] text-slate-700 align-top">Tahun Ajaran</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] font-semibold align-top">{card.academic_year.year_label}</td>
          </tr>
          <tr>
            <td className="py-[1px] text-slate-700 align-top">Jenis Kelamin</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] pr-3 align-top">
              {formatGenderTitleCase(card.student.gender)}
            </td>
            <td className="py-[1px] text-slate-700 align-top">Nama Sekolah</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] align-top">{toTitleCase(card.school.name)}</td>
          </tr>
          <tr>
            <td className="py-[1px] text-slate-700 align-top">Tempat Lahir</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] pr-3 align-top">
              {toTitleCase(card.student.birth_place)}
            </td>
            <td className="py-[1px] text-slate-700 align-top">Tanggal Lahir</td>
            <td className="py-[1px] text-center align-top">:</td>
            <td className="py-[1px] align-top">{formatDateId(card.student.birth_date)}</td>
          </tr>
        </tbody>
      </table>

      {/* A. Intrakurikuler */}
      <div>
        <h3 className={sectionTitleClass}>
          A. Nilai dan Capaian Kompetensi Intrakurikuler
        </h3>
        <table className={`w-full table-fixed border-collapse border border-slate-800 ${bodyTextClass} leading-[1.2]`}>
          <colgroup>
            <col className="w-[5%]" />
            <col className="w-[33%]" />
            <col className="w-[9%]" />
            <col className="w-[53%]" />
          </colgroup>
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-800 px-1.5 py-[3px] text-center">No</th>
              <th className="border border-slate-800 px-2 py-[3px] text-left">Mata Pelajaran</th>
              <th className="border border-slate-800 px-1.5 py-[3px] text-center">Nilai Akhir</th>
              <th className="border border-slate-800 px-2 py-[3px] text-left">Capaian Kompetensi</th>
            </tr>
          </thead>
          <tbody>
            {card.subjects.map((sub, idx) => (
              <tr key={sub.subject_code}>
                <td className={`border border-slate-800 px-1.5 ${cellPadClass} text-center align-middle`}>
                  {idx + 1}
                </td>
                <td className={`border border-slate-800 px-2 ${cellPadClass} font-medium align-middle`}>
                  {toTitleCase(sub.subject_name)}
                </td>
                <td className={`border border-slate-800 px-1.5 ${cellPadClass} text-center font-bold align-middle`}>
                  {sub.final_score ?? "-"}
                </td>
                <td className={`border border-slate-800 px-2 ${cellPadClass} leading-[1.2] align-middle`}>
                  {sub.final_description || "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* B. Kokurikuler SD */}
      <div>
        <h3 className={sectionTitleClass}>
          B. Laporan Kokurikuler (Dimensi Profil Lulusan)
        </h3>
        {card.p5_assessments.length === 0 ? (
          <div className={`border border-slate-800 px-2.5 py-[3px] ${bodyTextClass} leading-[1.2] text-slate-600`}>
            Belum ada asesmen kegiatan kokurikuler pada semester ini.
          </div>
        ) : (
          <table className={`w-full table-fixed border-collapse border border-slate-800 ${bodyTextClass} leading-[1.2]`}>
            <colgroup>
              <col className="w-[24%]" />
              <col className="w-[20%]" />
              <col className="w-[16%]" />
              <col className="w-[40%]" />
            </colgroup>
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-800 px-2 py-[3px] text-left">
                  Kegiatan &amp; Tema
                </th>
                <th className="border border-slate-800 px-2 py-[3px] text-left">
                  Dimensi Profil Lulusan
                </th>
                <th className="border border-slate-800 px-1.5 py-[3px] text-center">Capaian</th>
                <th className="border border-slate-800 px-2 py-[3px] text-left">
                  Deskripsi Perkembangan
                </th>
              </tr>
            </thead>
            <tbody>
              {card.p5_assessments.map((p, idx) => (
                <tr key={idx}>
                  <td className={`border border-slate-800 px-2 ${cellPadClass} align-middle`}>
                    <div className="font-semibold leading-tight">{toTitleCase(p.project_title)}</div>
                    <div className="text-[8.5px] text-slate-600 leading-tight">
                      {toTitleCase(p.theme_name)}
                    </div>
                  </td>
                  <td className={`border border-slate-800 px-2 ${cellPadClass} font-medium align-middle leading-tight`}>
                    {toTitleCase(p.dimension_name)}
                  </td>
                  <td className={`border border-slate-800 px-1.5 ${cellPadClass} text-center font-semibold align-middle leading-tight`}>
                    {toTitleCase(KOKURIKULER_LABEL[p.achievement_level] ?? p.achievement_level)}
                  </td>
                  <td className={`border border-slate-800 px-2 ${cellPadClass} align-middle leading-[1.2]`}>
                    {p.process_note || "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* C. Ekstrakurikuler */}
      <div>
        <h3 className={sectionTitleClass}>
          C. Ekstrakurikuler
        </h3>
        <table className={`w-full table-fixed border-collapse border border-slate-800 ${bodyTextClass} leading-[1.2]`}>
          <colgroup>
            <col className="w-[5%]" />
            <col className="w-[28%]" />
            <col className="w-[17%]" />
            <col className="w-[50%]" />
          </colgroup>
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-800 px-1.5 py-[3px] text-center">No</th>
              <th className="border border-slate-800 px-2 py-[3px] text-left">
                Kegiatan Ekstrakurikuler
              </th>
              <th className="border border-slate-800 px-1.5 py-[3px] text-center">Predikat</th>
              <th className="border border-slate-800 px-2 py-[3px] text-left">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            {card.extracurriculars.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="border border-slate-800 px-2 py-[3px] text-center text-slate-500"
                >
                  Tidak mengikuti kegiatan ekstrakurikuler tercatat
                </td>
              </tr>
            ) : (
              card.extracurriculars.map((e, i) => (
                <tr key={i}>
                  <td className={`border border-slate-800 px-1.5 ${cellPadClass} text-center align-middle`}>
                    {i + 1}
                  </td>
                  <td className={`border border-slate-800 px-2 ${cellPadClass} font-medium align-middle`}>
                    {toTitleCase(e.name)}
                  </td>
                  <td className={`border border-slate-800 px-1.5 ${cellPadClass} text-center align-middle`}>
                    {toTitleCase(e.predicate)}
                  </td>
                  <td className={`border border-slate-800 px-2 ${cellPadClass} align-middle leading-[1.2]`}>
                    {e.description || "-"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* D. Ketidakhadiran & E. Catatan Wali Kelas */}
      <div className={`print-avoid-break grid grid-cols-12 gap-3 items-stretch ${bodyTextClass} leading-[1.2]`}>
        <div className="col-span-5 flex flex-col">
          <h3 className={sectionTitleClass}>
            D. Ketidakhadiran
          </h3>
          <table className="w-full flex-1 border-collapse border border-slate-800">
            <tbody>
              <tr>
                <td className={`border border-slate-800 px-2 ${cellPadClass} align-middle`}>Sakit</td>
                <td className={`border border-slate-800 px-2 ${cellPadClass} w-20 text-right font-medium align-middle`}>
                  {card.sick_days} hari
                </td>
              </tr>
              <tr>
                <td className={`border border-slate-800 px-2 ${cellPadClass} align-middle`}>Izin</td>
                <td className={`border border-slate-800 px-2 ${cellPadClass} w-20 text-right font-medium align-middle`}>
                  {card.permission_days} hari
                </td>
              </tr>
              <tr>
                <td className={`border border-slate-800 px-2 ${cellPadClass} align-middle`}>Tanpa Keterangan</td>
                <td className={`border border-slate-800 px-2 ${cellPadClass} w-20 text-right font-medium align-middle`}>
                  {card.absent_days} hari
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="col-span-7 flex flex-col">
          <h3 className={sectionTitleClass}>
            E. Catatan Wali Kelas
          </h3>
          <div
            className={`flex-1 border border-slate-800 px-2.5 py-1 ${
              compact ? "min-h-[36px]" : "min-h-[42px]"
            } leading-[1.2] whitespace-pre-line`}
          >
            {card.teacher_note?.trim() || "-"}
          </div>
        </div>
      </div>

      {/* Keputusan Kenaikan Kelas / Kelulusan (Semester Genap) */}
      {promotionText && (
        <div className={`print-avoid-break border border-slate-800 px-2.5 py-1 ${bodyTextClass} bg-slate-50`}>
          <span className="font-bold uppercase">Keputusan: </span>
          <span>
            Berdasarkan hasil pencapaian kompetensi semester ganjil dan genap, peserta didik
            dinyatakan <strong className="uppercase">{promotionText}</strong>.
          </span>
        </div>
      )}

      {/* Tanda Tangan 3 Pihak (Format Resmi Rapor SD Kemendikdasmen) */}
      <div className={`print-avoid-break ${compact ? "pt-1 space-y-1.5" : "pt-1.5 space-y-2"} ${bodyTextClass}`}>
        <div className="grid grid-cols-2 gap-8 text-center">
          <div>
            <div>Mengetahui,</div>
            <div>Orang Tua / Wali</div>
            <div className={signSpacerClass} />
            <div className="font-semibold">........................................</div>
          </div>
          <div>
            <div>
              {card.school.city || "Kota"},{" "}
              {formatDateId(card.academic_year.final_report_date ?? new Date())}
            </div>
            <div>Wali Kelas / Guru</div>
            <div className={signSpacerClass} />
            <div className="font-bold underline">
              {card.homeroom_teacher_name || "Guru Kelas"}
            </div>
            <div>NIP. {card.homeroom_teacher_nip || "-"}</div>
          </div>
        </div>

        <div className="flex justify-center text-center">
          <div className="min-w-[230px]">
            <div>Mengetahui,</div>
            <div>Kepala Sekolah</div>
            <div className={signSpacerClass} />
            <div className="font-bold underline">
              {card.school.principal_name || "Kepala Sekolah"}
            </div>
            <div>NIP. {card.school.principal_nip || "-"}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RaporViewPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
  onRefresh,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
  onRefresh?: () => void;
}) {
  const isLocked = Boolean(activeYear?.is_final_locked);
  const [students, setStudents] = useState<Student[]>([]);
  const [schoolProfile, setSchoolProfile] = useState<School | null>(null);
  const [selectedEnr, setSelectedEnr] = useState("");
  const [docMode, setDocMode] = useState<"rapor" | "cover">("rapor");
  const [compactLayout, setCompactLayout] = useState(false);
  const [finalizedIds, setFinalizedIds] = useState<Set<string>>(new Set());
  const [card, setCard] = useState<StudentReportCard | null>(null);
  const [batchCards, setBatchCards] = useState<StudentReportCard[] | null>(null);
  const [batchCoverStudents, setBatchCoverStudents] = useState<Student[] | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [batchLoadProgress, setBatchLoadProgress] = useState<string | null>(null);
  const [loadingCard, setLoadingCard] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeMode, setFinalizeMode] = useState<"single" | "all" | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [showConfirmFinalize, setShowConfirmFinalize] = useState(false);
  const [showConfirmFinalizeAll, setShowConfirmFinalizeAll] = useState(false);
  const [showConfirmUnfinalize, setShowConfirmUnfinalize] = useState(false);
  const [showConfirmUnfinalizeAll, setShowConfirmUnfinalizeAll] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const classId = activeClass?.id ?? "";
  const listSeqRef = useRef(0);
  const cardSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++listSeqRef.current;
    setBatchCards(null);
    setBatchCoverStudents(null);
    if (!classId) {
      setStudents([]);
      setSelectedEnr("");
      setFinalizedIds(new Set());
      setCard(null);
      return;
    }
    Promise.all([
      api.listStudents(academicYearId, classId),
      api.listFinalizedEnrollmentIds(academicYearId, "AKHIR_SEMESTER"),
      api.getSchoolProfile().catch(() => null),
    ])
      .then(([st, finIds, school]) => {
        if (seq !== listSeqRef.current) return;
        setStudents(st);
        setFinalizedIds(new Set(finIds));
        if (school) setSchoolProfile(school);
        if (st[0]?.enrollment_id) {
          setSelectedEnr(st[0].enrollment_id);
        } else {
          setSelectedEnr("");
          setCard(null);
        }
      })
      .catch((e) => {
        if (seq === listSeqRef.current) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      });
  }, [academicYearId, classId]);

  useEffect(() => {
    const seq = ++cardSeqRef.current;
    if (selectedEnr) {
      setErr(null);
      setLoadingCard(true);
      api
        .getStudentReportCard(selectedEnr, "AKHIR_SEMESTER")
        .then((res) => {
          if (seq !== cardSeqRef.current) return;
          setCard(res);
        })
        .catch((e) => {
          if (seq === cardSeqRef.current) {
            setErr(e instanceof Error ? e.message : String(e));
          }
        })
        .finally(() => {
          if (seq === cardSeqRef.current) {
            setLoadingCard(false);
          }
        });
    } else {
      setCard(null);
      setLoadingCard(false);
    }
  }, [selectedEnr, academicYearId]);

  async function handlePrintAllStudents() {
    const targets = students.filter((s) => Boolean(s.enrollment_id));
    if (targets.length === 0) return;
    setLoadingBatch(true);
    setErr(null);
    try {
      const loaded: StudentReportCard[] = [];
      for (let i = 0; i < targets.length; i++) {
        setBatchLoadProgress(`Menyiapkan rapor ${i + 1}/${targets.length}...`);
        const res = await api.getStudentReportCard(targets[i].enrollment_id!, "AKHIR_SEMESTER");
        loaded.push(res);
      }
      setBatchCards(loaded);
      void triggerA4Print();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBatchLoadProgress(null);
      setLoadingBatch(false);
    }
  }

  async function handleConfirmFinalize() {
    const targetEnr = card?.student_enrollment_id || selectedEnr;
    if (!targetEnr) return;
    setFinalizing(true);
    setFinalizeMode("single");
    setErr(null);
    try {
      const res = await api.finalizeReportCardSnapshot(targetEnr, "AKHIR_SEMESTER");
      if (targetEnr === selectedEnr) {
        setCard(res);
      }
      setFinalizedIds((prev) => new Set(prev).add(targetEnr));
      setShowConfirmFinalize(false);
      setMsg(`Rapor "${res.student.full_name}" telah difinalisasi dan dikunci sebagai arsip resmi.`);
      onRefresh?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setShowConfirmFinalize(false);
    } finally {
      setFinalizing(false);
      setFinalizeMode(null);
    }
  }

  async function handleConfirmFinalizeAll() {
    const targets = students.filter((s) => Boolean(s.enrollment_id));
    if (targets.length === 0) return;
    setFinalizing(true);
    setFinalizeMode("all");
    setErr(null);
    setMsg(null);
    let succeededCount = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        const enrId = targets[i].enrollment_id!;
        setBatchProgress(`Memproses ${i + 1}/${targets.length}...`);
        const res = await api.finalizeReportCardSnapshot(enrId, "AKHIR_SEMESTER");
        succeededCount += 1;
        setFinalizedIds((prev) => new Set(prev).add(enrId));
        if (enrId === selectedEnr) setCard(res);
      }
      setShowConfirmFinalizeAll(false);
      setMsg(`Seluruh ${targets.length} rapor siswa berhasil difinalisasi sebagai arsip resmi.`);
      onRefresh?.();
    } catch (e) {
      const baseErr = e instanceof Error ? e.message : String(e);
      setErr(
        succeededCount > 0
          ? `${succeededCount}/${targets.length} siswa sudah difinalisasi sebelum terjadi galat: ${baseErr}`
          : baseErr
      );
      setShowConfirmFinalizeAll(false);
    } finally {
      setBatchProgress(null);
      setFinalizing(false);
      setFinalizeMode(null);
    }
  }

  async function handleConfirmUnfinalize() {
    const targetEnr = card?.student_enrollment_id || selectedEnr;
    if (!targetEnr) return;
    setFinalizing(true);
    setFinalizeMode("single");
    setErr(null);
    try {
      await api.unfinalizeReportCardSnapshot(targetEnr, "AKHIR_SEMESTER");
      const liveCard = await api.getStudentReportCard(targetEnr, "AKHIR_SEMESTER");
      if (targetEnr === selectedEnr) {
        setCard(liveCard);
      }
      setFinalizedIds((prev) => {
        const next = new Set(prev);
        next.delete(targetEnr);
        return next;
      });
      setShowConfirmUnfinalize(false);
      setMsg(`Finalisasi rapor "${liveCard.student.full_name}" dibatalkan. Pratinjau kembali memakai data live.`);
      onRefresh?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setShowConfirmUnfinalize(false);
    } finally {
      setFinalizing(false);
      setFinalizeMode(null);
    }
  }

  async function handleConfirmUnfinalizeAll() {
    const targets = students.filter(
      (s) => s.enrollment_id && finalizedIds.has(s.enrollment_id)
    );
    if (targets.length === 0) return;
    setFinalizing(true);
    setFinalizeMode("all");
    setErr(null);
    setMsg(null);
    let succeededCount = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        const enrId = targets[i].enrollment_id!;
        setBatchProgress(`Membuka arsip ${i + 1}/${targets.length}...`);
        await api.unfinalizeReportCardSnapshot(enrId, "AKHIR_SEMESTER");
        succeededCount += 1;
        setFinalizedIds((prev) => {
          const next = new Set(prev);
          next.delete(enrId);
          return next;
        });
      }
      if (selectedEnr) {
        const liveCard = await api.getStudentReportCard(selectedEnr, "AKHIR_SEMESTER");
        setCard(liveCard);
      }
      setShowConfirmUnfinalizeAll(false);
      setMsg(`Finalisasi ${targets.length} arsip rapor siswa berhasil dibatalkan (kembali ke data live).`);
      onRefresh?.();
    } catch (e) {
      const baseErr = e instanceof Error ? e.message : String(e);
      setErr(
        succeededCount > 0
          ? `${succeededCount}/${targets.length} arsip berhasil dibuka sebelum terjadi galat: ${baseErr}`
          : baseErr
      );
      setShowConfirmUnfinalizeAll(false);
    } finally {
      setBatchProgress(null);
      setFinalizing(false);
      setFinalizeMode(null);
    }
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Atur kelas SD Anda di menu Profil Guru & Kelas sebelum mencetak rapor."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  const currentIdx = students.findIndex((s) => s.enrollment_id === selectedEnr);
  const currentStudent = currentIdx >= 0 ? students[currentIdx] : card?.student ?? null;
  const resolvedSchool = schoolProfile ?? card?.school ?? null;
  const finalizedCount = students.filter(
    (s) => s.enrollment_id && finalizedIds.has(s.enrollment_id)
  ).length;

  function goPrevStudent() {
    if (currentIdx > 0) {
      const prev = students[currentIdx - 1];
      if (prev?.enrollment_id) {
        setBatchCards(null);
        setBatchCoverStudents(null);
        setSelectedEnr(prev.enrollment_id);
      }
    }
  }

  function goNextStudent() {
    if (currentIdx >= 0 && currentIdx < students.length - 1) {
      const next = students[currentIdx + 1];
      if (next?.enrollment_id) {
        setBatchCards(null);
        setBatchCoverStudents(null);
        setSelectedEnr(next.enrollment_id);
      }
    }
  }

  function handleSelectDocMode(next: "rapor" | "cover") {
    if (next === docMode) return;
    setDocMode(next);
    setBatchCards(null);
    setBatchCoverStudents(null);
  }

  function handlePrintAllCovers() {
    if (students.length === 0 || !resolvedSchool) return;
    setBatchCards(null);
    setBatchCoverStudents(students);
    void triggerA4Print();
  }

  return (
    <div className="space-y-3 w-full print:space-y-0">
      {/* Toolbar */}
      <div className="no-print bg-white rounded-lg border border-wan-line shadow-sm px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 w-full xl:w-auto min-w-0">
          <div className="inline-flex items-center gap-1 flex-1 sm:flex-none min-w-0">
            <button
              type="button"
              disabled={currentIdx <= 0}
              onClick={goPrevStudent}
              title="Siswa sebelumnya"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 text-wan-ink shrink-0 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={selectedEnr}
              onChange={(e) => {
                setBatchCards(null);
                setBatchCoverStudents(null);
                setSelectedEnr(e.target.value);
              }}
              className="h-8 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold flex-1 min-w-0 sm:flex-none sm:min-w-[195px] sm:max-w-[235px]"
              disabled={students.length === 0}
            >
              {students.length === 0 ? (
                <option value="">-- Belum Ada Siswa --</option>
              ) : (
                students.map((s) => (
                  <option key={s.id} value={s.enrollment_id ?? ""}>
                    {s.attendance_number ? `${s.attendance_number}. ` : ""}
                    {s.full_name}
                    {s.enrollment_id && finalizedIds.has(s.enrollment_id) ? " ✓" : ""}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={currentIdx < 0 || currentIdx >= students.length - 1}
              onClick={goNextStudent}
              title="Siswa berikutnya"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 text-wan-ink shrink-0 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="h-8 inline-flex items-center gap-0.5 rounded-lg bg-wan-mist border border-wan-line p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectDocMode("rapor")}
              className={`h-full inline-flex items-center gap-1 rounded-md px-2.5 text-xs font-bold transition-colors ${
                docMode === "rapor"
                  ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
                  : "text-wan-slate hover:text-wan-ink"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Rapor Nilai</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectDocMode("cover")}
              className={`h-full inline-flex items-center gap-1 rounded-md px-2.5 text-xs font-bold transition-colors ${
                docMode === "cover"
                  ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
                  : "text-wan-slate hover:text-wan-ink"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Sampul &amp; Biodata</span>
            </button>
          </div>

          {docMode === "rapor" && (
            <label
              title="Padatkan jarak baris & tanda tangan agar rapor dengan banyak mapel lebih mudah muat 1 halaman A4"
              className="h-8 inline-flex items-center gap-1.5 rounded-lg bg-wan-mist border border-wan-line px-2.5 text-[11px] font-semibold text-wan-slate cursor-pointer select-none whitespace-nowrap"
            >
              <input
                type="checkbox"
                checked={compactLayout}
                onChange={(e) => setCompactLayout(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Mode Padat</span>
            </label>
          )}
          {docMode === "rapor" && students.length > 0 && (
            <span className="h-8 inline-flex items-center rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-2.5 text-[11px] font-bold text-[#0F766E] whitespace-nowrap">
              Arsip: {finalizedCount}/{students.length}
            </span>
          )}
          {docMode === "rapor" && card?.is_finalized && !batchCards && (
            <span className="h-8 inline-flex items-center gap-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 px-2.5 text-[11px] font-bold whitespace-nowrap">
              <Lock className="w-3 h-3" /> Terkunci
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 w-full xl:w-auto justify-end shrink-0">
          {docMode === "cover" ? (
            <>
              <ActionButton
                variant="secondary-white"
                size="sm"
                disabled={students.length === 0 || !resolvedSchool}
                icon={<Printer className="w-3.5 h-3.5 text-[#0F766E]" />}
                onClick={handlePrintAllCovers}
              >
                Cetak Semua ({students.length})
              </ActionButton>
              <ActionButton
                variant="dark"
                size="sm"
                disabled={!currentStudent || !resolvedSchool}
                icon={<Printer className="w-3.5 h-3.5" />}
                onClick={() => {
                  setBatchCoverStudents(null);
                  void triggerA4Print();
                }}
              >
                Cetak / PDF
              </ActionButton>
            </>
          ) : (
            <>
              <ActionDropdown
                label={
                  batchProgress ||
                  batchLoadProgress ||
                  (finalizing
                    ? finalizeMode === "all"
                      ? "Memfinalisasi..."
                      : "Memfinalisasi..."
                    : loadingBatch
                    ? "Menyiapkan..."
                    : "Finalisasi & Massal")
                }
                size="sm"
                icon={<FileCheck className="w-3.5 h-3.5 text-[#0F766E]" />}
                busy={finalizing || loadingBatch}
                menuWidthClass="w-64"
                items={[
                  {
                    key: "finalize-single",
                    label: card?.is_finalized ? "Perbarui Arsip Rapor Siswa Ini" : "Finalisasi Rapor Siswa Ini",
                    icon: <FileCheck className="w-3.5 h-3.5 text-[#0F766E]" />,
                    disabled: isLocked || !card || finalizing || loadingBatch,
                    tone: "accent",
                    onClick: () => setShowConfirmFinalize(true),
                  },
                  ...(card?.is_finalized
                    ? [
                        {
                          key: "unfinalize-single",
                          label: "Batalkan Finalisasi (Buka Arsip)",
                          icon: <Unlock className="w-3.5 h-3.5 text-amber-700" />,
                          disabled: isLocked || finalizing || loadingBatch,
                          onClick: () => setShowConfirmUnfinalize(true),
                        },
                      ]
                    : []),
                  { type: "divider" },
                  {
                    key: "finalize-all",
                    label: `Finalisasi Semua (${students.length} Siswa)`,
                    icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E]" />,
                    disabled: isLocked || students.length === 0 || finalizing || loadingBatch,
                    onClick: () => setShowConfirmFinalizeAll(true),
                  },
                  ...(finalizedCount > 0
                    ? [
                        {
                          key: "unfinalize-all",
                          label: `Batalkan Semua Finalisasi (${finalizedCount} Siswa)`,
                          icon: <Unlock className="w-3.5 h-3.5 text-amber-700" />,
                          disabled: isLocked || finalizing || loadingBatch,
                          onClick: () => setShowConfirmUnfinalizeAll(true),
                        },
                      ]
                    : []),
                  {
                    key: "print-all",
                    label: `Cetak Semua Rapor (${students.length} Siswa)`,
                    icon: <Printer className="w-3.5 h-3.5 text-slate-700" />,
                    disabled: students.length === 0 || finalizing || loadingBatch,
                    onClick: handlePrintAllStudents,
                  },
                ]}
              />

              <ActionButton
                variant="dark"
                size="sm"
                disabled={!card || loadingBatch}
                icon={<Printer className="w-3.5 h-3.5" />}
                onClick={() => {
                  setBatchCards(null);
                  void triggerA4Print();
                }}
              >
                Cetak / PDF
              </ActionButton>
            </>
          )}
        </div>
      </div>

      {batchCoverStudents && (
        <div className="no-print rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-4 py-2.5 text-xs text-[#0A0E16] flex flex-wrap items-center justify-between gap-2 font-medium">
          <span>
            Mode Cetak Massal Sampul &amp; Biodata aktif: menampilkan{" "}
            <strong>
              {batchCoverStudents.length} siswa ({batchCoverStudents.length * 3} halaman A4)
            </strong>{" "}
            kelas {activeClass.name} siap cetak.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void triggerA4Print()}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] text-[#2DD4BF] px-3 text-xs font-bold"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak Ulang Semua
            </button>
            <button
              type="button"
              onClick={() => setBatchCoverStudents(null)}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-400 bg-white hover:bg-slate-100 text-slate-800 px-2.5 text-xs font-semibold"
            >
              <X className="w-3.5 h-3.5" /> Kembali ke Siswa Tunggal
            </button>
          </div>
        </div>
      )}

      {batchCards && (
        <div className="no-print rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-4 py-2.5 text-xs text-[#0A0E16] flex flex-wrap items-center justify-between gap-2 font-medium">
          <span>
            Mode Cetak Massal aktif: menampilkan seluruh <strong>{batchCards.length} rapor siswa</strong> kelas {activeClass.name} siap cetak A4.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void triggerA4Print()}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] text-[#2DD4BF] px-3 text-xs font-bold"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak Ulang Semua
            </button>
            <button
              type="button"
              onClick={() => setBatchCards(null)}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-400 bg-white hover:bg-slate-100 text-slate-800 px-2.5 text-xs font-semibold"
            >
              <X className="w-3.5 h-3.5" /> Kembali ke Siswa Tunggal
            </button>
          </div>
        </div>
      )}

      {activeYear?.is_final_locked && (
        <div className="no-print rounded-lg bg-amber-100 border border-amber-300 px-4 py-2 text-xs text-amber-950 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            Tahun Ajaran {activeYear.year_label} Semester {activeYear.semester} berstatus{" "}
            <strong>Terkunci</strong>. Cetak PDF tetap tersedia; buka kunci di menu Tahun Ajaran
            jika ingin memfinalisasi, memperbarui, atau membatalkan arsip rapor.
          </span>
        </div>
      )}

      <div className="no-print">
        <ActionLoadingBar
          active={finalizing || loadingCard || loadingBatch}
          label={
            finalizing
              ? batchProgress || "Memfinalisasi dan mengarsipkan rapor peserta didik..."
              : loadingBatch
              ? batchLoadProgress || "Menyiapkan seluruh rapor siswa untuk dicetak..."
              : "Memuat pratinjau lembar rapor peserta didik..."
          }
        />
      </div>

      {msg && (
        <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} className="no-print" />
      )}
      {err && (
        <AlertBanner tone="error" message={err} onClose={() => setErr(null)} className="no-print" />
      )}

      {students.length === 0 && (
        <div className="no-print">
          <EmptyStateBanner
            title="Belum Ada Peserta Didik untuk Dicetak"
            description={`Tambahkan peserta didik ke ${activeClass.name} dan isi nilai terlebih dahulu sebelum membuka pratinjau rapor.`}
            actionLabel="Kelola Data Siswa"
            targetPage="students"
            onNavigate={onNavigate}
          />
        </div>
      )}

      {/* Kertas Rapor A4 */}
      {docMode === "cover" ? (
        batchCoverStudents && batchCoverStudents.length > 0 && resolvedSchool ? (
          <A4PreviewCanvas
            orientation="portrait"
            portraitMargin="2.5cm"
            multiPage
            label={`Cetak Massal Sampul & Biodata · ${batchCoverStudents.length} Siswa (${batchCoverStudents.length * 3} Hal. · Margin 2,5 cm)`}
          >
            {batchCoverStudents.map((stu) => (
              <RaporCoverBiodataPages
                key={stu.id}
                school={resolvedSchool}
                academicYear={activeYear ?? card?.academic_year}
                className={activeClass.name}
                student={stu}
              />
            ))}
          </A4PreviewCanvas>
        ) : (
          currentStudent &&
          resolvedSchool && (
            <A4PreviewCanvas
              orientation="portrait"
              portraitMargin="2.5cm"
              multiPage
              label={`Sampul, Identitas Sekolah & Biodata · ${currentStudent.full_name} (Margin 2,5 cm)`}
            >
              <RaporCoverBiodataPages
                school={resolvedSchool}
                academicYear={activeYear ?? card?.academic_year}
                className={activeClass.name}
                student={currentStudent}
              />
            </A4PreviewCanvas>
          )
        )
      ) : batchCards && batchCards.length > 0 ? (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="1cm"
          multiPage
          label={`Cetak Massal ${batchCards.length} Siswa · ${activeClass.name} (Margin 1 cm)`}
        >
          {batchCards.map((c) => (
            <div
              key={c.student_enrollment_id}
              className="print-container print-a4-paper a4-doc-font bg-white ring-1 ring-slate-300 shadow-md a4-paper-portrait print-page-break"
            >
              <ReportCardDocumentBody card={c} compact={compactLayout} />
            </div>
          ))}
        </A4PreviewCanvas>
      ) : (
        card && (
          <A4PreviewCanvas
            orientation="portrait"
            portraitMargin="1cm"
            label={`${card.student.full_name} · ${card.class_name} (Margin 1 cm)`}
          >
            <ReportCardDocumentBody card={card} compact={compactLayout} />
          </A4PreviewCanvas>
        )
      )}

      <ConfirmDialog
        open={showConfirmFinalizeAll}
        title="Finalisasi Semua Rapor Siswa"
        message={`Finalisasi dan kunci arsip rapor untuk seluruh ${students.length} siswa di kelas ${activeClass.name}?`}
        details={[
          "Seluruh nilai, deskripsi kompetensi, kokurikuler, ekstrakurikuler, kehadiran, dan catatan wali kelas tiap siswa akan dibekukan sebagai arsip resmi.",
          "Arsip siswa yang sebelumnya sudah pernah difinalisasi akan diperbarui ke data terbaru.",
        ]}
        confirmLabel={batchProgress || `Ya, Finalisasi ${students.length} Siswa`}
        tone="primary"
        busy={finalizing}
        onConfirm={handleConfirmFinalizeAll}
        onCancel={() => setShowConfirmFinalizeAll(false)}
      />

      <ConfirmDialog
        open={showConfirmFinalize}
        title={card?.is_finalized ? "Perbarui Snapshot Arsip Rapor" : "Finalisasi & Kunci Arsip Rapor"}
        message={`Simpan snapshot rapor untuk "${card?.student.full_name ?? ""}" pada ${
          card?.academic_year.year_label ?? ""
        } Semester ${card?.academic_year.semester ?? ""}?`}
        details={[
          "Seluruh nilai mata pelajaran, deskripsi kompetensi, laporan kokurikuler, nilai ekstrakurikuler, absensi, catatan wali kelas, status kenaikan kelas, serta tanggal pembagian rapor dibekukan sebagai arsip resmi.",
          "Setelah difinalisasi, cetakan PDF rapor siswa ini mengambil data arsip terkunci agar historis rapor tidak berubah walau data master/tanggal semester berikutnya diubah.",
          card?.is_finalized
            ? "Snapshot arsip sebelumnya akan digantikan dengan data terbaru saat ini."
            : "Tindakan ini direkomendasikan sebelum membagikan rapor kepada orang tua.",
        ]}
        confirmLabel={card?.is_finalized ? "Ya, Perbarui Arsip" : "Ya, Finalisasi Rapor"}
        tone="primary"
        busy={finalizing}
        onConfirm={handleConfirmFinalize}
        onCancel={() => setShowConfirmFinalize(false)}
      />

      <ConfirmDialog
        open={showConfirmUnfinalize}
        title="Batalkan Finalisasi (Buka Arsip Rapor)"
        message={`Buka kembali arsip rapor "${card?.student.full_name ?? ""}" pada ${
          card?.academic_year.year_label ?? ""
        } Semester ${card?.academic_year.semester ?? ""}?`}
        details={[
          "Status arsip finalisasi akan dilepas sehingga pratinjau rapor & Buku Induk kembali mengikuti data nilai, kehadiran, dan profil sekolah terkini (live).",
          "Anda dapat memfinalisasi ulang rapor siswa ini kapan saja setelah revisi selesai.",
        ]}
        confirmLabel="Ya, Batalkan Finalisasi"
        tone="warning"
        busy={finalizing}
        onConfirm={handleConfirmUnfinalize}
        onCancel={() => setShowConfirmUnfinalize(false)}
      />

      <ConfirmDialog
        open={showConfirmUnfinalizeAll}
        title="Batalkan Semua Finalisasi Rapor"
        message={`Buka kembali ${finalizedCount} arsip rapor siswa yang sudah difinalisasi di kelas ${activeClass.name}?`}
        details={[
          "Seluruh snapshot arsip rapor siswa pada semester ini akan kembali ke mode data live.",
          "Gunakan opsi ini jika ada pembaruan massal nilai, tanggal rapor, atau identitas sekolah sebelum dicetak ulang.",
        ]}
        confirmLabel={batchProgress || `Ya, Buka ${finalizedCount} Arsip`}
        tone="warning"
        busy={finalizing}
        onConfirm={handleConfirmUnfinalizeAll}
        onCancel={() => setShowConfirmUnfinalizeAll(false)}
      />
    </div>
  );
}

export function RekapNilaiPage({
  academicYearId,
  activeClass,
  activeYear,
  session,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  session?: UserSession;
  onNavigate: (page: PageId) => void;
}) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [school, setSchool] = useState<School | null>(null);
  const [rows, setRows] = useState<ClassRecapRow[]>([]);
  const [loadingRecap, setLoadingRecap] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const classId = activeClass?.id ?? "";
  const recapSeqRef = useRef(0);

  useEffect(() => {
    Promise.all([api.listSubjects(), api.getSchoolProfile().catch(() => null)])
      .then(([subs, sch]) => {
        setSubjects(subs);
        setSchool(sch);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    const seq = ++recapSeqRef.current;
    if (classId) {
      setErr(null);
      setLoadingRecap(true);
      api
        .getClassRecap(academicYearId, classId, "AKHIR_SEMESTER")
        .then((res) => {
          if (seq !== recapSeqRef.current) return;
          setRows(res);
        })
        .catch((e) => {
          if (seq === recapSeqRef.current) {
            setErr(e instanceof Error ? e.message : String(e));
          }
        })
        .finally(() => {
          if (seq === recapSeqRef.current) setLoadingRecap(false);
        });
    } else {
      setRows([]);
      setLoadingRecap(false);
    }
  }, [academicYearId, classId]);

  const subjectStats = useMemo(() => {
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
  }, [rows, subjects]);

  async function handleExportExcel() {
    if (!activeClass || !classId || rows.length === 0) return;
    setErr(null);
    setExporting(true);
    try {
      await api.exportClassRecapExcel(academicYearId, classId, activeClass.name);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Atur kelas SD Anda pada Profil Guru & Kelas terlebih dahulu."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  const homeroomName = activeClass.homeroom_teacher_name || session?.full_name || "Guru Kelas";
  const homeroomNip = activeClass.homeroom_teacher_nip || session?.nip || "-";
  const yearDesc = activeYear
    ? `Tahun Ajaran ${activeYear.year_label} · Semester ${activeYear.semester} (${
        activeYear.semester === 1 ? "Ganjil" : "Genap"
      })`
    : "";

  // Hitung proporsi lebar kolom A4 Landscape (~1040px area cetak)
  // NIS/NISN/Tanggal Lahir diberi ruang cukup agar tidak terpotong, Orang Tua ramping saat kosong
  const nSub = subjects.length;
  const subColPx =
    nSub === 0 ? 0 : nSub <= 8 ? 44 : nSub <= 10 ? 38 : Math.max(30, Math.floor(380 / nSub));
  const nisColPx = 56;
  const nisnColPx = 68;
  const dobColPx = 64;
  const fixedSmallPx = 24 + nisColPx + nisnColPx + 36 + dobColPx + 36 + 30; // 314px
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
    <div className="space-y-3 w-full print:space-y-0">
      <PageHeaderCard
        className="no-print"
        title="Rekap Leger"
        badges={
          rows.length > 0 ? (
            <span className="rounded-md bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 text-[11px] font-bold text-[#0F766E]">
              {rows.length} Siswa · {subjects.length} Mapel
            </span>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <ActionButton
              variant="soft"
              disabled={rows.length === 0}
              loading={exporting}
              loadingText="Menyiapkan..."
              icon={<Download className="w-3.5 h-3.5 text-[#0F766E]" />}
              onClick={handleExportExcel}
              className="flex-1 sm:flex-none"
            >
              Unduh Excel
            </ActionButton>
            <ActionButton
              variant="dark"
              disabled={rows.length === 0}
              icon={<Printer className="w-3.5 h-3.5" />}
              onClick={() => void triggerA4Print()}
              className="flex-1 sm:flex-none"
            >
              Cetak A4
            </ActionButton>
          </div>
        }
      />

      <div className="no-print">
        <ActionLoadingBar
          active={loadingRecap || exporting}
          label={
            exporting
              ? "Menyiapkan file Excel leger kelas..."
              : "Memuat dan memproses rekapitulasi leger kelas..."
          }
        />
      </div>

      {err && (
        <AlertBanner tone="error" message={err} onClose={() => setErr(null)} className="no-print" />
      )}

      {!loadingRecap && rows.length === 0 ? (
        <div className="no-print">
          <EmptyStateBanner
            title="Belum Ada Siswa pada Kelas Ini"
            description="Tambahkan peserta didik terlebih dahulu agar rekapitulasi leger kelas dapat ditampilkan."
            actionLabel="Kelola Data Siswa"
            targetPage="students"
            onNavigate={onNavigate}
          />
        </div>
      ) : rows.length > 0 ? (
        <A4PreviewCanvas
          orientation="landscape"
          label={`${activeClass.name} · ${subjects.length} Mata Pelajaran · ${rows.length} Siswa`}
        >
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
                    <td className="border border-slate-800 px-1 py-[2px] text-center font-mono whitespace-nowrap">
                      {r.nis || "-"}
                    </td>
                    <td className="border border-slate-800 px-1 py-[2px] text-center font-mono whitespace-nowrap">
                      {r.nisn || "-"}
                    </td>
                    <td className="border border-slate-800 px-1.5 py-[2px] font-semibold leading-tight break-words [overflow-wrap:anywhere] overflow-hidden">
                      {toTitleCase(r.student_name)}
                    </td>
                    <td className="border border-slate-800 px-0.5 py-[2px] text-center font-semibold">
                      {r.gender === "L" || r.gender === "P" ? r.gender : "-"}
                    </td>
                    <td className="border border-slate-800 px-1 py-[2px] leading-tight break-words [overflow-wrap:anywhere] overflow-hidden">
                      {toTitleCase(r.birth_place)}
                    </td>
                    <td className="border border-slate-800 px-1 py-[2px] text-center font-mono whitespace-nowrap">
                      {formatDateShortId(r.birth_date)}
                    </td>
                    <td
                      className={`border border-slate-800 px-1 py-[2px] leading-tight break-words [overflow-wrap:anywhere] overflow-hidden ${
                        r.father_name?.trim() ? "text-left" : "text-center text-slate-400"
                      }`}
                    >
                      {toTitleCase(r.father_name)}
                    </td>
                    <td
                      className={`border border-slate-800 px-1 py-[2px] leading-tight break-words [overflow-wrap:anywhere] overflow-hidden ${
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
        </A4PreviewCanvas>
      ) : null}
    </div>
  );
}

export function BukuIndukPage({
  academicYearId,
  activeClass,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  onNavigate: (page: PageId) => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState("");
  const [record, setRecord] = useState<BukuIndukRecord | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const listSeqRef = useRef(0);
  const recSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++listSeqRef.current;
    setLoadingList(true);
    setErr(null);
    Promise.all([
      api.listAllSchoolStudents(),
      activeClass?.id ? api.listStudents(academicYearId, activeClass.id) : Promise.resolve([]),
    ])
      .then(([allStudents, activeClassStudents]) => {
        if (seq !== listSeqRef.current) return;
        setStudents(allStudents);
        const preferredId = activeClassStudents[0]?.id ?? allStudents[0]?.id ?? "";
        setStudentId((prev) => (allStudents.some((s) => s.id === prev) ? prev : preferredId));
        if (!preferredId) setRecord(null);
      })
      .catch((e) => {
        if (seq === listSeqRef.current) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => {
        if (seq === listSeqRef.current) setLoadingList(false);
      });
  }, [academicYearId, activeClass?.id]);

  useEffect(() => {
    const seq = ++recSeqRef.current;
    if (studentId) {
      setLoadingRecord(true);
      setErr(null);
      api
        .getBukuInduk(studentId)
        .then((res) => {
          if (seq !== recSeqRef.current) return;
          setRecord(res);
        })
        .catch((e) => {
          if (seq === recSeqRef.current) {
            setErr(e instanceof Error ? e.message : String(e));
          }
        })
        .finally(() => {
          if (seq === recSeqRef.current) setLoadingRecord(false);
        });
    } else {
      setRecord(null);
      setLoadingRecord(false);
    }
  }, [studentId]);

  const subjectMatrix = useMemo(() => {
    if (!record) {
      return {
        subjects: [] as { code: string; name: string }[],
        chunks: [] as BukuIndukRecord["history"][],
      };
    }
    const seen = new Map<string, string>();
    for (const h of record.history) {
      for (const s of h.subjects ?? []) {
        if (!seen.has(s.subject_code)) {
          seen.set(s.subject_code, s.subject_name);
        }
      }
    }
    const subjects = Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
    // Bagi maksimal 6 semester per tabel agar tetap muat rapi di lebar A4 Portrait
    const chunks: BukuIndukRecord["history"][] = [];
    for (let i = 0; i < record.history.length; i += 6) {
      chunks.push(record.history.slice(i, i + 6));
    }
    return { subjects, chunks };
  }, [record]);

  const selectedStudent = students.find((s) => s.id === studentId) ?? null;

  return (
    <div className="space-y-3 w-full print:space-y-0">
      <div className="no-print bg-white rounded-lg border border-wan-line shadow-sm px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            disabled={students.length === 0}
            className="h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold flex-1 sm:flex-none sm:min-w-[260px]"
          >
            {students.length === 0 ? (
              <option value="">-- Belum Ada Siswa --</option>
            ) : (
              students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.nisn || s.nis || "Tanpa NIS"})
                  {s.status && s.status !== "AKTIF" ? ` · ${s.status}` : ""}
                </option>
              ))
            )}
          </select>
          {selectedStudent && (
            <span
              className={`h-9 inline-flex items-center rounded-lg border px-2.5 text-[11px] font-bold shrink-0 whitespace-nowrap ${
                !selectedStudent.status || selectedStudent.status === "AKTIF"
                  ? "bg-emerald-100 border-emerald-300 text-emerald-950"
                  : "bg-amber-100 border-amber-300 text-amber-950"
              }`}
            >
              {selectedStudent.status || "AKTIF"}
            </span>
          )}
        </div>
        <ActionButton
          variant="dark"
          disabled={!record}
          icon={<Printer className="w-3.5 h-3.5" />}
          onClick={() => void triggerA4Print()}
          className="w-full sm:w-auto"
        >
          Cetak A4
        </ActionButton>
      </div>

      <div className="no-print">
        <ActionLoadingBar
          active={loadingList || loadingRecord}
          label="Memuat rekam jejak Buku Induk peserta didik..."
        />
      </div>

      {err && (
        <AlertBanner tone="error" message={err} onClose={() => setErr(null)} className="no-print" />
      )}

      {!loadingList && students.length === 0 && (
        <div className="no-print">
          <EmptyStateBanner
            title="Belum Ada Peserta Didik Terdaftar"
            description="Tambahkan peserta didik terlebih dahulu pada menu Data Siswa untuk melihat arsip Buku Induknya."
            actionLabel="Buka Data Siswa"
            targetPage="students"
            onNavigate={onNavigate}
          />
        </div>
      )}

      {record && (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="1.5cm"
          label={`${record.student.full_name} · ${record.history.length} Semester (Margin 1,5 cm)`}
        >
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
                    <td className="border border-slate-800 px-2 py-[2.5px] font-bold uppercase">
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
                    <td colSpan={3} className="border border-slate-800 px-2 py-[2.5px]">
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
                          <td className="border border-slate-800 px-2 py-[2.5px] font-medium leading-snug">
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
        </A4PreviewCanvas>
      )}
    </div>
  );
}
