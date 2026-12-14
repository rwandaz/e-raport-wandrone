import { useEffect, useRef, useState } from "react";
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
import {
  BukuIndukDocumentBody,
  LegerDocumentBody,
  ReportCardDocumentBody,
} from "../components/ReportDocumentViews";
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
import {
  buildBukuIndukPdfFileName,
  buildLegerPdfFileName,
  buildRaporPdfFileName,
  buildSampulBiodataPdfFileName,
} from "../utils/downloadFilename";
import type { PaperSize } from "../utils/pdfExport";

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
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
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
      void triggerA4Print(
        buildRaporPdfFileName({
          className: activeClass?.name,
          academicYear: activeYear ?? loaded[0]?.academic_year,
          isBatch: true,
        })
      );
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
    void triggerA4Print(
      buildSampulBiodataPdfFileName({
        className: activeClass?.name,
        isBatch: true,
      })
    );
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

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto justify-end shrink-0">
          <div
            role="group"
            aria-label="Pilih ukuran kertas cetak"
            className="h-8 inline-flex items-center gap-0.5 rounded-lg bg-wan-mist border border-wan-line p-0.5 shrink-0"
          >
            {(["A4", "F4"] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                title={sz === "F4" ? "Ukuran F4 / Folio (215 × 330 mm)" : "Ukuran A4 (210 × 297 mm)"}
                className={`h-full inline-flex items-center rounded-md px-2 text-[11px] font-bold transition-colors ${
                  paperSize === sz
                    ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
                    : "text-wan-slate hover:text-wan-ink"
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
          {docMode === "cover" ? (
            <>
              <ActionButton
                variant="secondary-white"
                size="sm"
                disabled={students.length === 0 || !resolvedSchool}
                icon={<Printer className="w-3.5 h-3.5 text-[#0F766E]" />}
                onClick={handlePrintAllCovers}
              >
                Cetak Semua ({students.length} · {paperSize})
              </ActionButton>
              <ActionButton
                variant="dark"
                size="sm"
                disabled={!currentStudent || !resolvedSchool}
                icon={<Printer className="w-3.5 h-3.5" />}
                onClick={() => {
                  setBatchCoverStudents(null);
                  void triggerA4Print(
                    buildSampulBiodataPdfFileName({
                      studentName: currentStudent?.full_name,
                      className: activeClass?.name,
                    })
                  );
                }}
              >
                Cetak / PDF ({paperSize})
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
                    label: `Cetak Semua Rapor (${students.length} Siswa · ${paperSize})`,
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
                  void triggerA4Print(
                    buildRaporPdfFileName({
                      studentName: card?.student.full_name,
                      className: card?.class_name ?? activeClass?.name,
                      academicYear: card?.academic_year ?? activeYear,
                    })
                  );
                }}
              >
                Cetak / PDF ({paperSize})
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
              {batchCoverStudents.length} siswa ({batchCoverStudents.length * 3} halaman {paperSize})
            </strong>{" "}
            kelas {activeClass.name} siap cetak.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void triggerA4Print(
                  buildSampulBiodataPdfFileName({
                    className: activeClass?.name,
                    isBatch: true,
                  })
                )
              }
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
            Mode Cetak Massal aktif: menampilkan seluruh <strong>{batchCards.length} rapor siswa</strong> kelas {activeClass.name} siap cetak {paperSize}.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void triggerA4Print(
                  buildRaporPdfFileName({
                    className: activeClass?.name,
                    academicYear: activeYear ?? batchCards[0]?.academic_year,
                    isBatch: true,
                  })
                )
              }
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

      {/* Kertas Rapor A4 / F4 */}
      {docMode === "cover" ? (
        batchCoverStudents && batchCoverStudents.length > 0 && resolvedSchool ? (
          <A4PreviewCanvas
            orientation="portrait"
            portraitMargin="2.5cm"
            multiPage
            paperSize={paperSize}
            onPaperSizeChange={setPaperSize}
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
              paperSize={paperSize}
              onPaperSizeChange={setPaperSize}
              label={`Sampul, Identitas Sekolah & Biodata · ${currentStudent.full_name} (3 Hal. · Margin 2,5 cm)`}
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
          portraitMargin="1.5cm"
          multiPage
          paperSize={paperSize}
          onPaperSizeChange={setPaperSize}
          label={`Cetak Massal ${batchCards.length} Siswa · ${activeClass.name} (${batchCards.length * 2} Hal. · Margin 1,5 cm)`}
        >
          {batchCards.map((c) => (
            <ReportCardDocumentBody
              key={c.student_enrollment_id}
              card={c}
              compact={compactLayout}
            />
          ))}
        </A4PreviewCanvas>
      ) : (
        card && (
          <A4PreviewCanvas
            orientation="portrait"
            portraitMargin="1.5cm"
            multiPage
            paperSize={paperSize}
            onPaperSizeChange={setPaperSize}
            label={`${card.student.full_name} · ${card.class_name} (2 Hal. · Margin 1,5 cm)`}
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
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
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
              onClick={() =>
                void triggerA4Print(
                  buildLegerPdfFileName({
                    className: activeClass?.name,
                    academicYear: activeYear,
                  })
                )
              }
              className="flex-1 sm:flex-none"
            >
              Cetak {paperSize}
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
          paperSize={paperSize}
          onPaperSizeChange={setPaperSize}
          label={`${activeClass.name} · ${subjects.length} Mata Pelajaran · ${rows.length} Siswa`}
        >
          <LegerDocumentBody
            activeClass={activeClass}
            activeYear={activeYear}
            school={school}
            session={session}
            subjects={subjects}
            rows={rows}
          />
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
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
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
          onClick={() =>
            void triggerA4Print(
              buildBukuIndukPdfFileName({
                studentName: record?.student.full_name,
                nisn: record?.student.nisn || record?.student.nis,
              })
            )
          }
          className="w-full sm:w-auto"
        >
          Cetak {paperSize}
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
          paperSize={paperSize}
          onPaperSizeChange={setPaperSize}
          label={`${record.student.full_name} · ${record.history.length} Semester (Margin 1,5 cm)`}
        >
          <BukuIndukDocumentBody record={record} />
        </A4PreviewCanvas>
      )}
    </div>
  );
}
