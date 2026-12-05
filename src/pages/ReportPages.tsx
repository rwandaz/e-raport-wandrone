import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Download, FileCheck, Loader2, Lock, Printer } from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ActionLoadingBar } from "../components/LoadingScreen";
import type {
  AcademicYear,
  BukuIndukRecord,
  ClassGroup,
  ClassRecapRow,
  PageId,
  Student,
  StudentReportCard,
  Subject,
} from "../types";
import { formatDateId, formatDateShortId } from "../utils/dateFormat";
import { formatPromotionLabel } from "../utils/eraporSdBridge";

const KOKURIKULER_LABEL: Record<string, string> = {
  MB: "Mulai Berkembang",
  SB: "Sedang Berkembang",
  BSH: "Berkembang Sesuai Harapan",
  SAB: "Sangat Berkembang",
};

export function RaporViewPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedEnr, setSelectedEnr] = useState("");
  const [finalizedIds, setFinalizedIds] = useState<Set<string>>(new Set());
  const [card, setCard] = useState<StudentReportCard | null>(null);
  const [loadingCard, setLoadingCard] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeMode, setFinalizeMode] = useState<"single" | "all" | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [showConfirmFinalize, setShowConfirmFinalize] = useState(false);
  const [showConfirmFinalizeAll, setShowConfirmFinalizeAll] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const classId = activeClass?.id ?? "";
  const listSeqRef = useRef(0);
  const cardSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++listSeqRef.current;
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
    ])
      .then(([st, finIds]) => {
        if (seq !== listSeqRef.current) return;
        setStudents(st);
        setFinalizedIds(new Set(finIds));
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
  const finalizedCount = students.filter(
    (s) => s.enrollment_id && finalizedIds.has(s.enrollment_id)
  ).length;

  function goPrevStudent() {
    if (currentIdx > 0) {
      const prev = students[currentIdx - 1];
      if (prev?.enrollment_id) setSelectedEnr(prev.enrollment_id);
    }
  }

  function goNextStudent() {
    if (currentIdx >= 0 && currentIdx < students.length - 1) {
      const next = students[currentIdx + 1];
      if (next?.enrollment_id) setSelectedEnr(next.enrollment_id);
    }
  }

  return (
    <div className="space-y-3 w-full">
      {/* Toolbar */}
      <div className="no-print bg-white rounded-lg border border-wan-line shadow-sm p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto">
          <div className="inline-flex items-center gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              disabled={currentIdx <= 0}
              onClick={goPrevStudent}
              title="Siswa sebelumnya"
              className="h-10 sm:h-9 w-10 sm:w-9 inline-flex items-center justify-center rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 text-wan-ink shrink-0 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={selectedEnr}
              onChange={(e) => setSelectedEnr(e.target.value)}
              className="h-10 sm:h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold flex-1 min-w-0 sm:flex-none sm:min-w-[240px]"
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
              className="h-10 sm:h-9 w-10 sm:w-9 inline-flex items-center justify-center rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 text-wan-ink shrink-0 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {students.length > 0 && (
            <span className="h-9 inline-flex items-center justify-center sm:justify-start rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-2.5 text-xs font-bold text-[#0F766E]">
              Terarsip: {finalizedCount}/{students.length} Siswa
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          {card?.is_finalized && (
            <span className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 px-3 text-xs font-bold">
              <Lock className="w-3.5 h-3.5" /> Arsip Terkunci
            </span>
          )}
          <button
            type="button"
            disabled={students.length === 0 || finalizing}
            onClick={() => setShowConfirmFinalizeAll(true)}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#2DD4BF] text-[#0A0E16] px-3 text-xs font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            {finalizing && finalizeMode === "all" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {batchProgress || "Finalisasi Semua Siswa"}
          </button>
          <button
            type="button"
            disabled={!card || finalizing}
            onClick={() => setShowConfirmFinalize(true)}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            {finalizing && finalizeMode === "single" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileCheck className="w-3.5 h-3.5" />
            )}
            {finalizing && finalizeMode === "single"
              ? "Memfinalisasi..."
              : card?.is_finalized
              ? "Perbarui Arsip"
              : "Finalisasi Rapor"}
          </button>
          <button
            type="button"
            disabled={!card}
            onClick={() => window.print()}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak / PDF
          </button>
        </div>
      </div>

      {activeYear?.is_final_locked && (
        <div className="no-print rounded-lg bg-amber-100 border border-amber-300 px-4 py-2 text-xs text-amber-950 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            Tahun Ajaran {activeYear.year_label} Semester {activeYear.semester} berstatus <strong>Terkunci</strong>. Anda tetap bisa mencetak PDF atau mengarsipkan snapshot rapor resmi.
          </span>
        </div>
      )}

      <div className="no-print">
        <ActionLoadingBar
          active={finalizing || loadingCard}
          label={
            finalizing
              ? batchProgress || "Memfinalisasi dan mengarsipkan rapor peserta didik..."
              : "Memuat pratinjau lembar rapor peserta didik..."
          }
        />
      </div>

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} className="no-print" />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} className="no-print" />}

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
      {card && (() => {
        const schoolAddressLine = [
          card.school.address,
          card.school.village,
          card.school.district,
          card.school.city,
          card.school.province,
        ]
          .map((v) => (v ?? "").trim())
          .filter(Boolean)
          .join(", ");
        const promotionText =
          card.academic_year.semester === 2 && card.promotion_status
            ? formatPromotionLabel(card.promotion_status, card.next_grade_label)
            : "";

        return (
        <div className="space-y-1.5">
          <div className="no-print md:hidden rounded-lg border border-wan-line bg-white px-3 py-1.5 text-[11px] font-medium text-wan-slate text-center">
            Geser ke samping untuk melihat seluruh lembar cetak A4 rapor.
          </div>
          <div className="overflow-x-auto">
        <div className="print-container bg-white rounded-lg border border-wan-line p-4 sm:p-8 text-slate-900 space-y-5 min-w-[640px]">
          <div className="text-center border-b-2 border-slate-800 pb-3">
            <h2 className="text-base font-bold uppercase tracking-wide">
              LAPORAN HASIL BELAJAR (RAPOR AKHIR SEMESTER)
            </h2>
            <div className="text-sm font-semibold">{card.school.name}</div>
            {schoolAddressLine && (
              <div className="text-xs text-slate-600">{schoolAddressLine}</div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-xs">
            <div className="flex">
              <span className="w-32 text-slate-600">Nama Peserta Didik</span>
              <span className="font-semibold">: {card.student.full_name}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-slate-600">Kelas / Fase</span>
              <span className="font-semibold">
                : {card.class_name} ({card.grade_label} · Fase {card.phase_code})
              </span>
            </div>
            <div className="flex">
              <span className="w-32 text-slate-600">NIS / NISN</span>
              <span>
                : {card.student.nis || "-"} / {card.student.nisn || "-"}
              </span>
            </div>
            <div className="flex">
              <span className="w-32 text-slate-600">Semester</span>
              <span>
                : {card.academic_year.semester} (
                {card.academic_year.semester === 1 ? "Ganjil" : "Genap"})
              </span>
            </div>
            <div className="flex">
              <span className="w-32 text-slate-600">Sekolah</span>
              <span>: {card.school.name}</span>
            </div>
            <div className="flex">
              <span className="w-32 text-slate-600">Tahun Ajaran</span>
              <span>: {card.academic_year.year_label}</span>
            </div>
          </div>

          {/* A. Intrakurikuler */}
          <div>
            <h3 className="text-xs font-bold uppercase mb-2 text-slate-800">
              A. Nilai dan Capaian Kompetensi Intrakurikuler
            </h3>
            <table className="w-full border-collapse border border-slate-700 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-700 px-2 py-1.5 w-8">No</th>
                  <th className="border border-slate-700 px-2 py-1.5 text-left w-48">
                    Mata Pelajaran
                  </th>
                  <th className="border border-slate-700 px-2 py-1.5 w-20 text-center">
                    Nilai Akhir
                  </th>
                  <th className="border border-slate-700 px-2 py-1.5 text-left">
                    Capaian Kompetensi
                  </th>
                </tr>
              </thead>
              <tbody>
                {card.subjects.map((sub, idx) => (
                  <tr key={sub.subject_code}>
                    <td className="border border-slate-700 px-2 py-2 text-center">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-700 px-2 py-2 font-medium">
                      {sub.subject_name}
                    </td>
                    <td className="border border-slate-700 px-2 py-2 text-center font-bold">
                      {sub.final_score ?? "-"}
                    </td>
                    <td className="border border-slate-700 px-2 py-2 leading-relaxed">
                      {sub.final_description || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* B. Kokurikuler SD */}
          <div>
            <h3 className="text-xs font-bold uppercase mb-2 text-slate-800">
              B. Laporan Kokurikuler (Dimensi Profil Lulusan)
            </h3>
            {card.p5_assessments.length === 0 ? (
              <div className="border border-slate-400 rounded px-3 py-2 text-xs text-slate-500">
                Belum ada asesmen kegiatan kokurikuler pada semester ini.
              </div>
            ) : (
              <table className="w-full border-collapse border border-slate-700 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-700 px-2 py-1.5 text-left w-52">
                      Kegiatan &amp; Tema Kokurikuler
                    </th>
                    <th className="border border-slate-700 px-2 py-1.5 text-left w-40">
                      Dimensi Profil Lulusan
                    </th>
                    <th className="border border-slate-700 px-2 py-1.5 text-center w-36">
                      Capaian
                    </th>
                    <th className="border border-slate-700 px-2 py-1.5 text-left">
                      Deskripsi Perkembangan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {card.p5_assessments.map((p, idx) => (
                    <tr key={idx}>
                      <td className="border border-slate-700 px-2 py-1.5">
                        <div className="font-semibold">{p.project_title}</div>
                        <div className="text-[10px] text-slate-600">{p.theme_name}</div>
                      </td>
                      <td className="border border-slate-700 px-2 py-1.5 font-medium">
                        {p.dimension_name}
                      </td>
                      <td className="border border-slate-700 px-2 py-1.5 text-center font-semibold">
                        {KOKURIKULER_LABEL[p.achievement_level] ?? p.achievement_level}
                      </td>
                      <td className="border border-slate-700 px-2 py-1.5">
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
            <h3 className="text-xs font-bold uppercase mb-2 text-slate-800">
              C. Ekstrakurikuler
            </h3>
            <table className="w-full border-collapse border border-slate-700 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-700 px-2 py-1.5 w-8">No</th>
                  <th className="border border-slate-700 px-2 py-1.5 text-left w-48">
                    Kegiatan Ekstrakurikuler
                  </th>
                  <th className="border border-slate-700 px-2 py-1.5 w-28 text-center">
                    Predikat
                  </th>
                  <th className="border border-slate-700 px-2 py-1.5 text-left">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {card.extracurriculars.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="border border-slate-700 px-2 py-2 text-center text-slate-500"
                    >
                      Tidak mengikuti kegiatan ekstrakurikuler tercatat
                    </td>
                  </tr>
                ) : (
                  card.extracurriculars.map((e, i) => (
                    <tr key={i}>
                      <td className="border border-slate-700 px-2 py-1.5 text-center">
                        {i + 1}
                      </td>
                      <td className="border border-slate-700 px-2 py-1.5 font-medium">
                        {e.name}
                      </td>
                      <td className="border border-slate-700 px-2 py-1.5 text-center">
                        {e.predicate}
                      </td>
                      <td className="border border-slate-700 px-2 py-1.5">
                        {e.description || "-"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* D. Ketidakhadiran & Catatan */}
          <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-bold uppercase mb-2 text-slate-800">
                D. Ketidakhadiran
              </h3>
              <table className="w-full border-collapse border border-slate-700 text-xs">
                <tbody>
                  <tr>
                    <td className="border border-slate-700 px-3 py-1.5">Sakit</td>
                    <td className="border border-slate-700 px-3 py-1.5 w-28 text-right">
                      {card.sick_days} hari
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-3 py-1.5">Izin</td>
                    <td className="border border-slate-700 px-3 py-1.5 w-28 text-right">
                      {card.permission_days} hari
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-3 py-1.5">Tanpa Keterangan</td>
                    <td className="border border-slate-700 px-3 py-1.5 w-28 text-right">
                      {card.absent_days} hari
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase mb-2 text-slate-800">
                E. Catatan Wali Kelas
              </h3>
              <div className="border border-slate-700 p-3 text-xs min-h-[78px] leading-relaxed whitespace-pre-line">
                {card.teacher_note?.trim() || "-"}
                {promotionText && (
                  <div className="mt-2 pt-2 border-t border-slate-300 font-bold">
                    Keputusan: {promotionText}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Tanda Tangan 3 Pihak (Format Resmi Rapor SD Kemendikdasmen) */}
          <div className="print-avoid-break pt-6 space-y-8 text-xs">
            <div className="grid grid-cols-2 gap-8 text-center">
              <div>
                <div>Mengetahui,</div>
                <div>Orang Tua / Wali</div>
                <div className="h-16" />
                <div className="font-semibold">........................................</div>
              </div>
              <div>
                <div>
                  {card.school.city || "Kota"},{" "}
                  {formatDateId(card.academic_year.final_report_date ?? new Date())}
                </div>
                <div>Wali Kelas / Guru</div>
                <div className="h-16" />
                <div className="font-bold underline">
                  {card.homeroom_teacher_name || "Guru Kelas"}
                </div>
                <div>NIP. {card.homeroom_teacher_nip || "-"}</div>
              </div>
            </div>

            <div className="flex justify-center text-center">
              <div className="min-w-[240px]">
                <div>Mengetahui,</div>
                <div>Kepala Sekolah</div>
                <div className="h-16" />
                <div className="font-bold underline">
                  {card.school.principal_name || "Kepala Sekolah"}
                </div>
                <div>NIP. {card.school.principal_nip || "-"}</div>
              </div>
            </div>
          </div>
        </div>
        </div>
        </div>
        );
      })()}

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
        message={`Simpan snapshot rapor untuk "${card?.student.full_name ?? ""}" pada ${card?.academic_year.year_label ?? ""} Semester ${card?.academic_year.semester ?? ""}?`}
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
    </div>
  );
}

export function RekapNilaiPage({
  academicYearId,
  activeClass,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  onNavigate: (page: PageId) => void;
}) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [rows, setRows] = useState<ClassRecapRow[]>([]);
  const [loadingRecap, setLoadingRecap] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const classId = activeClass?.id ?? "";
  const recapSeqRef = useRef(0);

  useEffect(() => {
    api
      .listSubjects()
      .then(setSubjects)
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

  return (
    <div className="space-y-3 w-full print-landscape">
      <div className="bg-white rounded-lg border border-wan-line p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 className="font-display font-bold text-sm text-wan-ink">
            Leger &amp; Rekapitulasi Nilai · {activeClass.name} ({activeClass.grade_label})
          </h3>
          <p className="text-xs text-wan-slate no-print">
            Menampilkan seluruh nilai akhir per mata pelajaran, rata-rata kelas, dan peringkat siswa.
          </p>
        </div>
        <div className="no-print grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            disabled={rows.length === 0 || exporting}
            onClick={handleExportExcel}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3.5 text-xs font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            {exporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F766E]" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#0F766E]" />
            )}{" "}
            {exporting ? "Menyiapkan..." : "Unduh Excel Leger"}
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => window.print()}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-white px-4 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
          >
            <Printer className="w-3.5 h-3.5 text-[#2DD4BF]" /> Cetak Leger
          </button>
        </div>
      </div>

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

      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} className="no-print" />}

      {!loadingRecap && rows.length === 0 ? (
        <div className="no-print">
          <EmptyStateBanner
            title="Belum Ada Siswa atau Nilai pada Kelas Ini"
            description="Tambahkan peserta didik dan input nilai intrakurikuler terlebih dahulu agar rekapitulasi leger kelas dapat ditampilkan."
            actionLabel="Input Nilai"
            targetPage="input_nilai"
            onNavigate={onNavigate}
          />
        </div>
      ) : rows.length > 0 ? (
        <>
          <div className="no-print md:hidden space-y-2.5">
            {rows.map((r, i) => (
              <div
                key={`mr-${r.student_enrollment_id}`}
                className="bg-white rounded-lg border border-wan-line p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-wan-line">
                  <div>
                    <div className="font-bold text-sm text-wan-ink">
                      {r.attendance_number ?? i + 1}. {r.student_name}
                    </div>
                    <div className="text-[11px] text-wan-slate mt-0.5">
                      Rata-rata:{" "}
                      <strong className="font-mono text-[#0F766E]">
                        {Object.keys(r.scores).length > 0 ? r.average_score : "-"}
                      </strong>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-[#0A0E16] text-[#2DD4BF] px-2.5 py-1 font-mono font-bold">
                    {r.rank > 0 ? `Peringkat #${r.rank}` : "Belum ada"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {subjects.map((s) => (
                    <div
                      key={s.id}
                      className="rounded border border-wan-line bg-wan-mist px-2 py-1 flex items-center justify-between gap-1 font-mono text-[11px]"
                    >
                      <span className="text-wan-slate truncate">{s.short_name || s.code}</span>
                      <strong className="text-wan-ink">{r.scores[s.code] ?? "-"}</strong>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="print-container hidden md:block print:block bg-white rounded border border-wan-line overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
              <tr>
                <th className="px-3 py-3 text-left w-12">No</th>
                <th className="px-3 py-3 text-left min-w-[180px]">Nama Siswa</th>
                {subjects.map((s) => (
                  <th key={s.id} className="px-2 py-3 text-center font-mono">
                    {s.short_name || s.code}
                  </th>
                ))}
                <th className="px-3 py-3 text-center bg-[#CCFBF1] text-[#0F766E]">
                  Rata-rata
                </th>
                <th className="px-3 py-3 text-center bg-[#CCFBF1] text-[#0F766E]">
                  Peringkat
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-wan-line">
              {rows.map((r, i) => (
                <tr key={r.student_enrollment_id} className="hover:bg-wan-mist">
                  <td className="px-3 py-2.5 font-mono">{r.attendance_number ?? i + 1}</td>
                  <td className="px-3 py-2.5 font-semibold text-wan-ink">{r.student_name}</td>
                  {subjects.map((s) => (
                    <td key={s.id} className="px-2 py-2.5 text-center font-mono">
                      {r.scores[s.code] ?? "-"}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-wan-tealDeep">
                    {Object.keys(r.scores).length > 0 ? r.average_score : "-"}
                  </td>
                  <td className="px-3 py-2.5 text-center font-bold">
                    {r.rank > 0 ? `#${r.rank}` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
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
        setStudentId((prev) =>
          allStudents.some((s) => s.id === prev) ? prev : preferredId
        );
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

  return (
    <div className="space-y-3 w-full">
      <div className="no-print bg-white rounded-lg border border-wan-line p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h3 className="font-display font-bold text-sm text-wan-ink">
            Buku Induk &amp; Riwayat Rapor Peserta Didik
          </h3>
          <p className="text-xs text-wan-slate">
            Rekam jejak biodata, nilai rata-rata, keputusan kenaikan/kelulusan, status finalisasi rapor, dan ketidakhadiran lintas semester (termasuk alumni/mutasi).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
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
          <button
            type="button"
            disabled={!record}
            onClick={() => window.print()}
            className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak Buku Induk
          </button>
        </div>
      </div>

      <div className="no-print">
        <ActionLoadingBar
          active={loadingList || loadingRecord}
          label="Memuat rekam jejak Buku Induk peserta didik..."
        />
      </div>

      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} className="no-print" />}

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
        <div className="print-container bg-white rounded-lg border border-wan-line p-4 sm:p-5 space-y-4">
          <div className="hidden print:block text-center border-b-2 border-slate-800 pb-2 mb-2">
            <h2 className="text-sm font-bold uppercase tracking-wide">
              BUKU INDUK &amp; RIWAYAT RAPOR PESERTA DIDIK
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs pb-4 border-b border-wan-line">
            <div>
              <span className="text-wan-slate block">Nama Lengkap</span>
              <span className="font-bold text-sm text-wan-ink">{record.student.full_name}</span>
            </div>
            <div>
              <span className="text-wan-slate block">NIS / NISN</span>
              <span className="font-mono font-semibold text-wan-ink">
                {record.student.nis || "-"} / {record.student.nisn || "-"}
              </span>
            </div>
            <div>
              <span className="text-wan-slate block">NIK</span>
              <span className="font-mono text-wan-ink">{record.student.nik || "-"}</span>
            </div>
            <div>
              <span className="text-wan-slate block">Status Siswa</span>
              <span
                className={`inline-block mt-0.5 px-2 py-0.5 rounded-full font-semibold ${
                  record.student.status === "AKTIF"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {record.student.status}
              </span>
            </div>
            <div>
              <span className="text-wan-slate block">Jenis Kelamin</span>
              <span className="font-semibold text-wan-ink">
                {record.student.gender === "L" ? "Laki-laki" : "Perempuan"}
              </span>
            </div>
            <div>
              <span className="text-wan-slate block">Tempat, Tanggal Lahir</span>
              <span className="text-wan-ink">
                {record.student.birth_place || "-"}
                {record.student.birth_date
                  ? `, ${formatDateId(record.student.birth_date)}`
                  : ""}
              </span>
            </div>
            <div>
              <span className="text-wan-slate block">Agama</span>
              <span className="text-wan-ink">{record.student.religion || "-"}</span>
            </div>
            <div>
              <span className="text-wan-slate block">HP Orang Tua / Wali</span>
              <span className="font-mono text-wan-ink">
                {record.student.guardian_phone || "-"}
              </span>
            </div>
            <div>
              <span className="text-wan-slate block">Nama Ayah</span>
              <span className="text-wan-ink">{record.student.father_name || "-"}</span>
            </div>
            <div>
              <span className="text-wan-slate block">Nama Ibu</span>
              <span className="text-wan-ink">{record.student.mother_name || "-"}</span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-wan-slate block">Alamat</span>
              <span className="text-wan-ink">{record.student.address || "-"}</span>
            </div>
          </div>

          <div className="no-print md:hidden space-y-2.5">
            {record.history.length === 0 ? (
              <div className="rounded-lg border border-wan-line bg-wan-mist p-3 text-xs text-wan-slate text-center">
                Belum ada riwayat pendaftaran kelas/semester untuk peserta didik ini.
              </div>
            ) : (
              record.history.map((h, i) => {
                const promoLabel = h.promotion_status
                  ? formatPromotionLabel(h.promotion_status, h.next_grade_label)
                  : "";
                return (
                  <div
                    key={`mh-${i}`}
                    className="rounded-lg border border-wan-line bg-wan-mist p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-wan-ink">
                        {h.year_label} · Semester {h.semester}
                      </span>
                      {h.is_finalized ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="w-3 h-3" /> Difinalisasi
                        </span>
                      ) : (
                        <span className="rounded bg-white border border-wan-line px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                          Draf
                        </span>
                      )}
                    </div>
                    <div className="text-wan-slate">
                      {h.class_name} ({h.grade_label})
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] pt-1">
                      <span>
                        Rata-rata: <strong className="text-wan-tealDeep">{h.average_score ?? "-"}</strong>
                      </span>
                      <span>
                        S/I/A: <strong>{h.sick_days}/{h.permission_days}/{h.absent_days}</strong>
                      </span>
                    </div>
                    {promoLabel && (
                      <div className="text-[11px] font-semibold text-wan-ink pt-0.5">
                        Keputusan: {promoLabel}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block print:block overflow-x-auto border border-wan-line rounded">
            <table className="w-full text-xs">
              <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
                <tr>
                  <th className="px-4 py-3 text-left">Tahun Ajaran</th>
                  <th className="px-4 py-3 text-left">Semester</th>
                  <th className="px-4 py-3 text-left">Kelas</th>
                  <th className="px-4 py-3 text-center">Rata-rata</th>
                  <th className="px-4 py-3 text-center">S / I / A</th>
                  <th className="px-4 py-3 text-left">Keputusan</th>
                  <th className="px-4 py-3 text-left">Arsip Rapor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-wan-line">
                {record.history.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      Belum ada riwayat pendaftaran kelas/semester untuk peserta didik ini.
                    </td>
                  </tr>
                ) : (
                  record.history.map((h, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3 font-semibold">{h.year_label}</td>
                      <td className="px-4 py-3">Semester {h.semester}</td>
                      <td className="px-4 py-3">
                        {h.class_name} ({h.grade_label})
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-wan-tealDeep">
                        {h.average_score ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-center font-mono">
                        {h.sick_days} / {h.permission_days} / {h.absent_days}
                      </td>
                      <td className="px-4 py-3 text-wan-ink">
                        {h.promotion_status
                          ? formatPromotionLabel(h.promotion_status, h.next_grade_label)
                          : "-"}
                      </td>
                      <td className="px-4 py-3">
                        {h.is_finalized ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Difinalisasi (
                            {formatDateShortId(h.finalized_at)})
                          </span>
                        ) : (
                          <span className="text-slate-400">Draft</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
