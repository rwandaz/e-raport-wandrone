import { FormEvent, TextareaHTMLAttributes, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Calculator, ClipboardCheck, Download, FileSpreadsheet, Info, Layers, Loader2, Plus, Save, Trash2, Upload } from "lucide-react";
import { api } from "../api/webApi";
import { ActionDropdown } from "../components/ActionDropdown";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { GradeGlossaryFooter } from "../components/GradeGlossaryFooter";
import { GradeImportPreviewModal } from "../components/GradeImportPreviewModal";
import {
  AppliedFinalGradePayload,
  GradeProcessingTab,
  GradeProcessingTabHandle,
} from "../components/GradeProcessingTab";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { LockBanner } from "../components/LockBanner";
import { ModalDialog } from "../components/ModalDialog";
import { PageHeaderCard } from "../components/PageHeaderCard";
import { WanTooltip } from "../components/WanTooltip";
import { buildSplitDescriptions, createDefaultGradeWeightConfig } from "../utils/gradeProcessing";
import {
  scanEraporTabs,
  pingExtension,
  shadowPullKokurikuler,
} from "../utils/eraporExtensionBridge";
import type {
  AcademicYear,
  AttendanceAndNoteRow,
  ClassGroup,
  ExcelImportResult,
  Extracurricular,
  GradeImportPreviewData,
  GradeImportPreviewRow,
  GradeWeightConfig,
  P5AssessmentRow,
  P5Dimension,
  P5Project,
  PageId,
  Student,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";

/** Textarea otomatis menyesuaikan tinggi terhadap seluruh isi teks tanpa scrollbar. */
function AutoResizeTextarea({
  value,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const syncHeight = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    syncHeight();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(syncHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", syncHeight);
    return () => window.removeEventListener("resize", syncHeight);
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={2}
      value={value}
      className={`overflow-hidden resize-none ${className}`}
      {...props}
    />
  );
}

export function InputNilaiPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
  onRefresh,
  onDirtyChange,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
  onRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [subjectProgress, setSubjectProgress] = useState<Record<string, number>>({});
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [showAllSemTps, setShowAllSemTps] = useState(false);
  const [gradeImportPreview, setGradeImportPreview] = useState<GradeImportPreviewData | null>(null);
  const [gradeImportSaving, setGradeImportSaving] = useState(false);
  const [rows, setRows] = useState<SubjectGradeRow[]>([]);
  const [weightConfig, setWeightConfig] = useState<GradeWeightConfig | null>(null);
  const [savingRMode, setSavingRMode] = useState(false);
  const [activeTab, setActiveTab] = useState<"final" | "process">("final");
  const [isDirty, setIsDirty] = useState(false);
  const [processDirty, setProcessDirty] = useState(false);
  const [pendingSubjectId, setPendingSubjectId] = useState<string | null>(null);
  const [pendingTab, setPendingTab] = useState<"final" | "process" | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingGrades, setLoadingGrades] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [importRes, setImportRes] = useState<ExcelImportResult | null>(null);

  const classId = activeClass?.id ?? "";
  const isLocked = Boolean(activeYear?.is_final_locked);
  const loadSeqRef = useRef(0);
  const processTabRef = useRef<GradeProcessingTabHandle | null>(null);
  const currentTabDirty = activeTab === "final" ? isDirty : processDirty;
  const requireMinOneR = weightConfig?.require_min_one_r !== false;

  function parseScoreInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  useEffect(() => {
    onDirtyChange?.(currentTabDirty);
    return () => onDirtyChange?.(false);
  }, [currentTabDirty, onDirtyChange]);

  useEffect(() => {
    if (!currentTabDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [currentTabDirty]);

  const displayedTps = useMemo(() => {
    if (showAllSemTps || !activeYear?.semester) return tps;
    return tps.filter((t) => t.target_semester === activeYear.semester);
  }, [tps, showAllSemTps, activeYear?.semester]);

  const otherSemTpCount = useMemo(() => {
    if (!activeYear?.semester) return 0;
    return tps.filter((t) => t.target_semester !== activeYear.semester).length;
  }, [tps, activeYear?.semester]);

  useEffect(() => {
    api
      .listSubjects()
      .then((sList) => {
        setSubjects(sList);
        setSubjectId((prev) =>
          sList.some((s) => s.id === prev) ? prev : sList[0]?.id ?? ""
        );
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [academicYearId]);

  async function loadGrades() {
    const seq = ++loadSeqRef.current;
    if (!classId || !subjectId) {
      setRows([]);
      setTps([]);
      setIsDirty(false);
      setLoadingGrades(false);
      return;
    }
    setLoadingGrades(true);
    setRows([]);
    setTps([]);
    setIsDirty(false);
    try {
      const [gradeRows, tpList, prog, cfg] = await Promise.all([
        api.listSubjectGrades(academicYearId, classId, subjectId, "AKHIR_SEMESTER"),
        api.listTujuanPembelajaran(academicYearId, subjectId, activeClass?.grade_level_id),
        api.listSubjectGradeProgress(academicYearId, classId, "AKHIR_SEMESTER"),
        api.getGradeWeightConfig(academicYearId, classId, subjectId).catch(() => null),
      ]);
      if (seq !== loadSeqRef.current) return;
      setRows(gradeRows);
      setTps(tpList);
      setSubjectProgress(prog);
      setWeightConfig(cfg);
      setIsDirty(false);
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setRows([]);
        setTps([]);
        setErr(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setLoadingGrades(false);
      }
    }
  }

  useEffect(() => {
    loadGrades();
  }, [academicYearId, classId, subjectId, activeClass?.grade_level_id]);

  function updateRow(idx: number, patch: Partial<SubjectGradeRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
    setIsDirty(true);
  }

  async function handleToggleRequireMinOneR(nextVal: boolean) {
    if (!classId || !subjectId || isLocked || savingRMode) return;
    const baseCfg =
      weightConfig ?? createDefaultGradeWeightConfig(academicYearId, classId, subjectId);
    const optimistic = { ...baseCfg, require_min_one_r: nextVal };
    setWeightConfig(optimistic);
    setSavingRMode(true);
    setErr(null);
    try {
      const saved = await api.saveGradeWeightConfig(optimistic);
      setWeightConfig(saved);
    } catch (e) {
      setWeightConfig(baseCfg);
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingRMode(false);
    }
  }

  function getRowTpFlags(r: SubjectGradeRow) {
    const scoreNum = r.final_score ?? null;
    const is100 = scoreNum === 100;
    const visibleTpIds = new Set(displayedTps.map((t) => t.id));
    const optIds = r.optimal_tp_ids ?? [];
    const impIds = is100 ? [] : r.improvement_tp_ids ?? [];
    const visibleOptCount = optIds.filter((id) => visibleTpIds.has(id)).length;
    const visibleImpCount = impIds.filter((id) => visibleTpIds.has(id)).length;
    const isValidErapor =
      scoreNum === null
        ? null
        : displayedTps.length === 0
        ? true
        : displayedTps.length === 1
        ? false
        : is100
        ? visibleOptCount > 0 && visibleImpCount === 0
        : requireMinOneR
        ? visibleOptCount > 0 && visibleImpCount > 0
        : visibleOptCount > 0;
    const tpStatusHint = isValidErapor
      ? "Valid"
      : displayedTps.length === 1
      ? "Min. 2 TP"
      : is100 || !requireMinOneR
      ? "Pilih ≥1 T"
      : "Pilih ≥1 T & R";
    return { scoreNum, is100, optIds, impIds, isValidErapor, tpStatusHint };
  }

  function toggleRowTpFlag(idx: number, row: SubjectGradeRow, tpId: string, mode: "T" | "R") {
    if (isLocked) return;
    const { is100, optIds, impIds } = getRowTpFlags(row);
    if (mode === "T") {
      const nextOpt = optIds.includes(tpId)
        ? optIds.filter((id) => id !== tpId)
        : [...optIds, tpId];
      const nextImp = impIds.filter((id) => id !== tpId);
      updateRow(idx, {
        optimal_tp_ids: nextOpt,
        improvement_tp_ids: nextImp,
        highest_tp_id: nextOpt[0] ?? null,
        lowest_tp_id: nextImp[0] ?? null,
        is_manual_override: false,
      });
    } else if (!is100) {
      const nextImp = impIds.includes(tpId)
        ? impIds.filter((id) => id !== tpId)
        : [...impIds, tpId];
      const nextOpt = optIds.filter((id) => id !== tpId);
      updateRow(idx, {
        optimal_tp_ids: nextOpt,
        improvement_tp_ids: nextImp,
        highest_tp_id: nextOpt[0] ?? null,
        lowest_tp_id: nextImp[0] ?? null,
        is_manual_override: false,
      });
    }
  }

  function handleSelectSubject(nextId: string) {
    if (nextId === subjectId) return;
    if (currentTabDirty && !isLocked) {
      setPendingSubjectId(nextId);
      return;
    }
    setSubjectId(nextId);
  }

  function handleSelectTab(nextTab: "final" | "process") {
    if (nextTab === activeTab) return;
    if (currentTabDirty && !isLocked) {
      setPendingTab(nextTab);
      return;
    }
    setActiveTab(nextTab);
  }

  function handleApplyFromGradebook(items: AppliedFinalGradePayload[]) {
    const map = new Map(items.map((x) => [x.student_enrollment_id, x]));
    const tpDescMap = new Map(tps.map((t) => [t.id, t.description]));
    setRows((prev) =>
      prev.map((r) => {
        const applied = map.get(r.student_enrollment_id);
        if (!applied) return r;
        const optIds = applied.optimal_tp_ids;
        const impIds = applied.final_score === 100 ? [] : applied.improvement_tp_ids;
        const optDescs = optIds.map((id) => tpDescMap.get(id)).filter((x): x is string => Boolean(x));
        const impDescs = impIds.map((id) => tpDescMap.get(id)).filter((x): x is string => Boolean(x));
        const split =
          applied.final_score !== null
            ? buildSplitDescriptions(optDescs, impDescs, applied.final_score)
            : { highest: null, lowest: null };
        const previewDesc = [split.highest, split.lowest].filter(Boolean).join(" ").trim() || null;
        return {
          ...r,
          final_score: applied.final_score,
          optimal_tp_ids: optIds,
          improvement_tp_ids: impIds,
          highest_tp_id: optIds[0] ?? null,
          lowest_tp_id: impIds[0] ?? null,
          highest_description: split.highest,
          lowest_description: split.lowest,
          auto_description: previewDesc,
          final_description: applied.final_score === null ? null : previewDesc,
          is_manual_override: false,
        };
      })
    );
    setIsDirty(true);
    setActiveTab("final");
    setMsg(
      "Hasil Olah Sumatif berhasil diterapkan. Nilai, centang T/R, dan pratinjau deskripsi sudah terisi — klik Simpan agar tersimpan dan siap sinkron ke E-Raport Dapodik."
    );
  }

  async function handleSave(): Promise<boolean> {
    if (!subjectId || isLocked) return false;
    const invalidRow = rows.find(
      (r) =>
        r.final_score !== null &&
        r.final_score !== undefined &&
        (!Number.isFinite(r.final_score) ||
          !Number.isInteger(r.final_score) ||
          r.final_score < 0 ||
          r.final_score > 100)
    );
    if (invalidRow) {
      setErr(
        `Nilai "${invalidRow.student_name}" tidak valid (${invalidRow.final_score}). Nilai rapor harus bilangan bulat antara 0 sampai 100.`
      );
      return false;
    }
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const count = await api.saveSubjectGrades(
        academicYearId,
        subjectId,
        "AKHIR_SEMESTER",
        rows.map((r) => ({
          student_enrollment_id: r.student_enrollment_id,
          final_score: r.final_score,
          highest_tp_id: r.optimal_tp_ids[0] ?? r.highest_tp_id ?? null,
          lowest_tp_id: r.improvement_tp_ids[0] ?? r.lowest_tp_id ?? null,
          optimal_tp_ids: r.optimal_tp_ids,
          improvement_tp_ids: r.improvement_tp_ids,
          highest_description: r.highest_description,
          lowest_description: r.lowest_description,
          final_description: r.final_score === null ? null : r.final_description,
          is_manual_override: r.final_score === null ? false : r.is_manual_override,
        }))
      );
      setMsg(`${count} nilai siswa berhasil disimpan & deskripsi rapor otomatis diperbarui.`);
      await loadGrades();
      onRefresh();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleExportExcel() {
    if (!classId || !subjectId) return;
    setErr(null);
    setImportingExcel(true);
    try {
      const path = await api.exportGradesExcel(
        academicYearId,
        classId,
        subjectId,
        "AKHIR_SEMESTER"
      );
      if (path) setMsg(`Template Excel berhasil diunduh: ${path}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setImportingExcel(false);
    }
  }

  async function handleImportExcel() {
    if (!subjectId) return;
    setErr(null);
    setMsg(null);
    setImportingExcel(true);
    try {
      const preview = await api.pickAndParseGradesExcel(
        academicYearId,
        subjectId,
        "AKHIR_SEMESTER",
        activeClass?.id
      );
      if (preview) {
        if (preview.rows.length === 0) {
          setErr(`File "${preview.fileName}" tidak berisi nilai siswa yang siap diimpor.`);
        } else {
          setGradeImportPreview(preview);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setImportingExcel(false);
    }
  }

  async function handleConfirmGradeImport(params: {
    selectedRows: GradeImportPreviewRow[];
    totalRows: number;
    errorMessages: string[];
    skippedCount: number;
  }) {
    if (!subjectId) return;
    setErr(null);
    setMsg(null);
    setGradeImportSaving(true);
    try {
      const res = await api.applyGradesImportPlan({
        academicYearId,
        subjectId,
        periodType: "AKHIR_SEMESTER",
        ...params,
      });
      setGradeImportPreview(null);
      setImportRes(res);
      setMsg(
        `Import nilai selesai: ${res.success_rows} disimpan${
          res.skipped_count ? `, ${res.skipped_count} dilewati` : ""
        }${res.failed_rows > 0 ? `, ${res.failed_rows} gagal` : ""}.`
      );
      await loadGrades();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setGradeImportSaving(false);
    }
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Tentukan kelas yang Anda ajar terlebih dahulu di Profil Guru & Kelas."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  if (subjects.length === 0) {
    return (
      <EmptyStateBanner
        title="Belum Ada Mata Pelajaran"
        description="Tambahkan mata pelajaran terlebih dahulu agar dapat menginput nilai siswa."
        actionLabel="Kelola Mata Pelajaran"
        targetPage="subjects"
        onNavigate={onNavigate}
      />
    );
  }

  const gradedCount = rows.filter((r) => r.final_score !== null && r.final_score !== undefined).length;
  const ungradedCount = Math.max(0, rows.length - gradedCount);
  const incompleteTrCount = rows.filter((r) => getRowTpFlags(r).isValidErapor === false).length;

  const tabSwitcher = (
    <div className="no-print h-8 inline-flex items-center gap-0.5 rounded-lg bg-wan-mist border border-wan-line p-0.5 shrink-0">
      <button
        type="button"
        onClick={() => handleSelectTab("final")}
        className={`h-full inline-flex items-center gap-1.5 rounded-md px-2.5 text-xs font-bold transition-colors ${
          activeTab === "final"
            ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
            : "text-wan-slate hover:text-wan-ink"
        }`}
      >
        <ClipboardCheck className="w-3.5 h-3.5" />
        <span>Nilai Akhir</span>
      </button>
      <button
        type="button"
        onClick={() => handleSelectTab("process")}
        className={`h-full inline-flex items-center gap-1.5 rounded-md px-2.5 text-xs font-bold transition-colors ${
          activeTab === "process"
            ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
            : "text-wan-slate hover:text-wan-ink"
        }`}
      >
        <Calculator className="w-3.5 h-3.5" />
        <span>Olah Sumatif</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-3 w-full">
      {activeTab === "process" ? (
        <GradeProcessingTab
          ref={processTabRef}
          academicYearId={academicYearId}
          activeClass={activeClass}
          activeYear={activeYear}
          subjects={subjects}
          subjectId={subjectId}
          subjectProgress={subjectProgress}
          totalStudentCount={rows.length}
          onSelectSubject={handleSelectSubject}
          onApplyToFinal={handleApplyFromGradebook}
          onRequireMinOneRChange={(nextVal) =>
            setWeightConfig((prev) => ({
              ...(prev ?? createDefaultGradeWeightConfig(academicYearId, classId, subjectId)),
              require_min_one_r: nextVal,
            }))
          }
          onDirtyChange={setProcessDirty}
          onNavigate={onNavigate}
          tabSwitcher={tabSwitcher}
        />
      ) : (
        <>
      {/* 1 Bar Kontrol Utama Input Nilai */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabSwitcher}
          <select
            value={subjectId}
            onChange={(e) => handleSelectSubject(e.target.value)}
            className="h-8 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink w-full sm:w-auto sm:min-w-[165px] sm:max-w-[220px]"
          >
            {subjects.map((s) => {
              const filledForSub = subjectProgress[s.id] ?? 0;
              const totalStu = rows.length;
              const statusTag =
                totalStu > 0
                  ? ` (${filledForSub}/${totalStu}${filledForSub >= totalStu ? " ✓" : ""})`
                  : "";
              return (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {statusTag}
                </option>
              );
            })}
          </select>
          {rows.length > 0 && (
            <span
              className={`h-8 inline-flex items-center text-[11px] font-bold px-2.5 rounded-lg border shrink-0 whitespace-nowrap ${
                ungradedCount === 0
                  ? "text-emerald-950 bg-emerald-100 border-emerald-300"
                  : "text-amber-950 bg-amber-100 border-amber-300"
              }`}
            >
              Dinilai {gradedCount}/{rows.length} {ungradedCount === 0 ? "✓" : ""}
            </span>
          )}
          {otherSemTpCount > 0 && (
            <label className="h-8 inline-flex items-center gap-1.5 text-[11px] font-semibold text-wan-slate cursor-pointer select-none bg-wan-mist border border-wan-line rounded-lg px-2.5 whitespace-nowrap">
              <input
                type="checkbox"
                checked={showAllSemTps}
                onChange={(e) => setShowAllSemTps(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>+{otherSemTpCount} TP Sem. lain</span>
            </label>
          )}
          {rows.length > 0 && (
            <button
              type="button"
              disabled={isLocked || savingRMode || loadingGrades}
              onClick={() => void handleToggleRequireMinOneR(!requireMinOneR)}
              title="Klik untuk ganti aturan wajib minimal 1 R atau R Boleh Kosong"
              className={`h-8 inline-flex items-center gap-1.5 text-[11px] font-semibold rounded-lg border px-2.5 whitespace-nowrap transition-colors disabled:opacity-50 ${
                requireMinOneR
                  ? "bg-wan-mist border-wan-line text-wan-ink hover:bg-slate-100"
                  : "bg-[#CCFBF1] border-[#0F766E] text-[#0A0E16] hover:bg-[#99F6E4]"
              }`}
            >
              <span>{requireMinOneR ? "Mode: Wajib min. 1 R" : "Mode: R Boleh Kosong"}</span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
          <ActionDropdown
            label={importingExcel ? "Memproses..." : "Excel"}
            size="sm"
            icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />}
            busy={importingExcel}
            disabled={rows.length === 0 || importingExcel}
            menuWidthClass="w-56"
            items={[
              {
                key: "export-excel",
                label: "Unduh Template Excel (.xlsx)",
                icon: <Download className="w-3.5 h-3.5 text-slate-600" />,
                disabled: rows.length === 0 || importingExcel,
                onClick: () => void handleExportExcel(),
              },
              {
                key: "import-excel",
                label: "Impor Nilai dari Excel (.xlsx)",
                icon: <Upload className="w-3.5 h-3.5 text-[#0F766E]" />,
                disabled: isLocked || rows.length === 0 || importingExcel,
                tone: "accent",
                onClick: () => void handleImportExcel(),
              },
            ]}
          />

          <ActionButton
            variant="primary"
            size="sm"
            disabled={isLocked || loadingGrades || rows.length === 0}
            loading={saving}
            loadingText="Menyimpan..."
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={handleSave}
            className="flex-1 sm:flex-none"
          >
            Simpan
          </ActionButton>
        </div>
      </div>

      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Penyimpanan nilai dan impor Excel"
        />
      )}

      {rows.length > 0 && displayedTps.length === 1 && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 flex items-center gap-2 text-xs font-semibold text-rose-900">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
          <span>
            Mata pelajaran ini baru memiliki <strong>1 TP</strong>. Aturan E-Raport Dapodik tidak
            membolehkan hanya 1 TP yang terinput—tambahkan minimal <strong>2 TP</strong> di menu
            CP &amp; TP agar centang Optimal (T) dan Perlu Peningkatan (R) valid.
          </span>
        </div>
      )}

      {rows.length > 0 && displayedTps.length !== 1 && incompleteTrCount > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 flex items-center gap-2 text-xs font-semibold text-amber-950">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>
            {incompleteTrCount} siswa perlu melengkapi{" "}
            {requireMinOneR ? "centang TP (T & R)" : "centang TP Optimal (T)"}.
          </span>
        </div>
      )}

      {rows.length > 0 && displayedTps.length === 0 && (
        <EmptyStateBanner
          tone="info"
          title={
            tps.length === 0
              ? "Belum Ada Tujuan Pembelajaran (TP) untuk Mata Pelajaran & Kelas Ini"
              : `Belum Ada TP Khusus Semester ${activeYear?.semester ?? ""} (${otherSemTpCount} TP tersedia di semester lain)`
          }
          description={`Agar kolom Deskripsi Capaian otomatis terisi sesuai kompetensi, buat TP untuk ${subjects.find((s) => s.id === subjectId)?.name ?? "mata pelajaran ini"} (${activeClass.grade_label}) atau centang "Tampilkan juga TP Semester lain".`}
          actionLabel="Kelola TP Sekarang"
          targetPage="cp_tp"
          onNavigate={onNavigate}
        />
      )}

      <ActionLoadingBar
        active={saving || loadingGrades || importingExcel}
        label={
          saving
            ? "Menyimpan nilai intrakurikuler dan deskripsi capaian..."
            : importingExcel
            ? "Memproses file Excel nilai..."
            : "Memuat daftar nilai siswa..."
        }
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {importRes && importRes.failed_rows > 0 && (
        <div className="rounded bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
          {importRes.errors.map((er, i) => (
            <div key={i}>• {er}</div>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyStateBanner
          title="Daftar Siswa pada Kelas Aktif Masih Kosong"
          description={`Tambahkan peserta didik ke ${activeClass.name} terlebih dahulu (manual atau impor Excel) sebelum menginput nilai.`}
          actionLabel="Isi Daftar Siswa"
          targetPage="students"
          onNavigate={onNavigate}
        />
      ) : (
        <>
          {/* Tampilan Kartu Mobile (HP) Input Nilai */}
          <div className="md:hidden space-y-3">
            {rows.map((r, idx) => {
              const { scoreNum, is100, optIds, impIds, isValidErapor, tpStatusHint } = getRowTpFlags(r);
              return (
                <div
                  key={r.student_enrollment_id}
                  className="bg-white rounded-lg border border-slate-300 shadow-sm p-3.5 space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-wan-line">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-wan-ink">
                        {r.attendance_number ?? idx + 1}. {r.student_name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        NISN: {r.nisn || "-"} · NIS: {r.nis || "-"}
                      </div>
                    </div>
                    {isValidErapor !== null && (
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold border ${
                          isValidErapor
                            ? "bg-emerald-100 border-emerald-300 text-emerald-900"
                            : "bg-amber-100 border-amber-300 text-amber-950"
                        }`}
                      >
                        {tpStatusHint}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label className="font-bold text-wan-ink">Nilai Rapor (0–100)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      disabled={isLocked}
                      value={r.final_score ?? ""}
                      onChange={(e) => {
                        const val = parseScoreInput(e.target.value);
                        updateRow(idx, {
                          final_score: val,
                          improvement_tp_ids: val === 100 ? [] : impIds,
                          lowest_tp_id: val === 100 ? null : r.lowest_tp_id,
                          ...(val === null
                            ? { final_description: null, is_manual_override: false }
                            : {}),
                        });
                      }}
                      className={`w-24 h-10 rounded-lg border px-3 text-center font-mono font-bold text-sm focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 ${
                        scoreNum === null
                          ? "border-rose-300 bg-rose-50 text-rose-900"
                          : "border-slate-300 bg-white"
                      }`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-bold text-emerald-950">TP Tercapai Optimal (T)</div>
                    {displayedTps.length === 0 ? (
                      <div className="text-[11px] text-slate-500">Belum ada TP</div>
                    ) : (
                      <div className="space-y-1.5">
                        {displayedTps.map((tp) => {
                          const checked = optIds.includes(tp.id);
                          return (
                            <label
                              key={`mT-${tp.id}`}
                              className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 cursor-pointer text-[11px] ${
                                checked
                                  ? "bg-emerald-50 border-emerald-500 text-emerald-950 font-semibold"
                                  : "bg-white border-wan-line text-wan-slate"
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={isLocked}
                                checked={checked}
                                onChange={() => toggleRowTpFlag(idx, r, tp.id, "T")}
                                className="mt-0.5 rounded border-slate-300"
                              />
                              <span className="leading-snug">
                                <strong className="font-mono">{tp.tp_code}</strong>{" "}
                                {tp.description}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-bold text-amber-950">TP Perlu Peningkatan (R)</div>
                    {displayedTps.length === 0 ? (
                      <div className="text-[11px] text-slate-500">Belum ada TP</div>
                    ) : is100 ? (
                      <div className="rounded-lg border border-wan-line bg-wan-mist px-3 py-2 text-[11px] text-slate-600">
                        Nilai 100 tidak memerlukan TP perlu peningkatan (R).
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {displayedTps.map((tp) => {
                          const checked = impIds.includes(tp.id);
                          return (
                            <label
                              key={`mR-${tp.id}`}
                              className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 cursor-pointer text-[11px] ${
                                checked
                                  ? "bg-amber-50 border-amber-500 text-amber-950 font-medium"
                                  : "bg-white border-wan-line text-wan-slate"
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={isLocked}
                                checked={checked}
                                onChange={() => toggleRowTpFlag(idx, r, tp.id, "R")}
                                className="mt-0.5 rounded border-slate-300"
                              />
                              <span className="leading-snug">
                                <strong className="font-mono">{tp.tp_code}</strong>{" "}
                                {tp.description}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold text-wan-ink">Deskripsi Rapor</label>
                      {r.is_manual_override && !isLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(idx, {
                              final_description: r.auto_description ?? "",
                              is_manual_override: false,
                            })
                          }
                          className="text-[11px] font-semibold text-wan-tealDeep hover:underline"
                        >
                          Reset Otomatis
                        </button>
                      )}
                    </div>
                    <AutoResizeTextarea
                      disabled={isLocked}
                      value={r.final_description ?? ""}
                      placeholder="Otomatis terisi saat disimpan, atau ubah manual..."
                      onChange={(e) =>
                        updateRow(idx, {
                          final_description: e.target.value,
                          is_manual_override: true,
                        })
                      }
                      className="w-full rounded-lg border border-wan-line px-2.5 py-2 text-xs leading-relaxed focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tampilan Tabel Desktop Input Nilai */}
          <div className="hidden md:block bg-white rounded-lg border border-slate-300 shadow-sm overflow-x-auto main-scroll">
          <table className="w-full text-xs border-separate border-spacing-0">
            <thead className="bg-slate-100 text-slate-900">
              <tr>
                <th className="sticky left-0 z-20 bg-slate-100 border-b-2 border-slate-300 px-1.5 py-2.5 text-center w-9 min-w-[36px] max-w-[36px]">
                  No
                </th>
                <th className="sticky left-[36px] z-20 bg-slate-100 border-b-2 border-r border-slate-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] px-2.5 py-2.5 text-left w-[160px] min-w-[160px] max-w-[180px]">
                  Nama Siswa
                </th>
                <th className="border-b-2 border-slate-300 px-2 py-2.5 text-center w-[78px] min-w-[78px] bg-[#CCFBF1] text-[#0A0E16]">
                  Nilai (0–100)
                </th>
                <th className="border-b-2 border-slate-300 px-2.5 py-2.5 text-left min-w-[205px] bg-emerald-100 text-emerald-950">
                  TP Tercapai Optimal (T)
                </th>
                <th className="border-b-2 border-slate-300 px-2.5 py-2.5 text-left min-w-[205px] bg-amber-100 text-amber-950">
                  TP Perlu Peningkatan (R)
                </th>
                <th className="border-b-2 border-slate-300 px-3 py-2.5 text-left min-w-[280px] bg-wan-mist text-[#0A0E16]">
                  Deskripsi Rapor
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const { scoreNum, is100, optIds, impIds, isValidErapor, tpStatusHint } = getRowTpFlags(r);

                return (
                  <tr key={r.student_enrollment_id} className="group align-top hover:bg-wan-mist">
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-wan-mist border-b border-slate-200 px-1.5 py-2.5 text-center font-mono">
                      {r.attendance_number ?? idx + 1}
                    </td>
                    <td className="sticky left-[36px] z-10 bg-white group-hover:bg-wan-mist border-b border-slate-200 border-r border-r-slate-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] px-2.5 py-2.5">
                      <div className="font-semibold text-wan-ink leading-tight">{r.student_name}</div>
                      <div className="text-[10.5px] text-slate-400 font-mono">
                        NISN: {r.nisn || "-"} · NIS: {r.nis || "-"}
                      </div>
                    </td>
                    <td className={`border-b border-slate-200 px-1.5 py-2.5 text-center space-y-1 ${scoreNum === null ? "bg-rose-100" : ""}`}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        disabled={isLocked}
                        value={r.final_score ?? ""}
                        onChange={(e) => {
                          const val = parseScoreInput(e.target.value);
                          updateRow(idx, {
                            final_score: val,
                            improvement_tp_ids: val === 100 ? [] : impIds,
                            lowest_tp_id: val === 100 ? null : r.lowest_tp_id,
                            ...(val === null
                              ? { final_description: null, is_manual_override: false }
                              : {}),
                          });
                        }}
                        className={`w-14 h-9 rounded border px-1 text-center font-mono font-bold focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 ${scoreNum === null ? "border-rose-300 bg-rose-50 text-rose-900" : "border-slate-300 bg-white"}`}
                      />
                      {isValidErapor !== null && (
                        <div
                          title={isValidErapor ? "Valid E-Raport Dapodik" : tpStatusHint}
                          className={`text-[10px] font-semibold leading-tight ${
                            isValidErapor ? "text-emerald-700" : "text-amber-700"
                          }`}
                        >
                          {isValidErapor ? "Valid" : tpStatusHint}
                        </div>
                      )}
                    </td>
                    <td className={`border-b border-slate-200 px-2 py-2.5 ${displayedTps.length > 0 && optIds.length === 0 ? "bg-rose-100" : ""}`}>
                      {displayedTps.length === 0 ? (
                        <span className="text-[11px] text-slate-400">Belum ada TP</span>
                      ) : (
                        <div className="space-y-1">
                          {displayedTps.map((tp) => {
                            const checked = optIds.includes(tp.id);
                            return (
                              <WanTooltip
                                key={`T-${tp.id}`}
                                title={`${tp.tp_code} · Tercapai Optimal (T)`}
                                content={tp.description}
                                className="w-full"
                              >
                                <label
                                  className={`w-full flex items-start gap-1.5 rounded border px-2 py-1 cursor-pointer text-[11px] ${
                                    checked
                                      ? "bg-emerald-50 border-emerald-500 text-emerald-950 font-semibold"
                                      : "bg-white border-wan-line text-wan-slate hover:bg-wan-mist"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={isLocked}
                                    checked={checked}
                                    onChange={() => toggleRowTpFlag(idx, r, tp.id, "T")}
                                    className="mt-0.5 rounded border-slate-300"
                                  />
                                  <span className="leading-tight">
                                    <strong className="font-mono">{tp.tp_code}</strong>{" "}
                                    {tp.description.length > 52
                                      ? `${tp.description.slice(0, 52)}…`
                                      : tp.description}
                                  </span>
                                </label>
                              </WanTooltip>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="border-b border-slate-200 px-2 py-2.5">
                      {displayedTps.length === 0 ? (
                        <span className="text-[11px] text-slate-400">Belum ada TP</span>
                      ) : is100 ? (
                        <div className="rounded border border-wan-line bg-wan-mist px-2.5 py-2 text-[11px] text-slate-600">
                          Nilai 100 tidak memerlukan TP perlu peningkatan (R).
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {displayedTps.map((tp) => {
                            const checked = impIds.includes(tp.id);
                            return (
                              <WanTooltip
                                key={`R-${tp.id}`}
                                title={`${tp.tp_code} · Perlu Peningkatan (R)`}
                                content={tp.description}
                                className="w-full"
                              >
                                <label
                                  className={`w-full flex items-start gap-1.5 rounded border px-2 py-1 cursor-pointer text-[11px] ${
                                    checked
                                      ? "bg-amber-50 border-amber-500 text-amber-950 font-medium"
                                      : "bg-white border-wan-line text-wan-slate hover:bg-wan-mist"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={isLocked}
                                    checked={checked}
                                    onChange={() => toggleRowTpFlag(idx, r, tp.id, "R")}
                                    className="mt-0.5 rounded border-slate-300"
                                  />
                                  <span className="leading-tight">
                                    <strong className="font-mono">{tp.tp_code}</strong>{" "}
                                    {tp.description.length > 52
                                      ? `${tp.description.slice(0, 52)}…`
                                      : tp.description}
                                  </span>
                                </label>
                              </WanTooltip>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="border-b border-slate-200 px-2.5 py-2.5 space-y-1.5">
                      <AutoResizeTextarea
                        disabled={isLocked}
                        value={r.final_description ?? ""}
                        placeholder="Otomatis terisi saat disimpan, atau ubah manual..."
                        onChange={(e) =>
                          updateRow(idx, {
                            final_description: e.target.value,
                            is_manual_override: true,
                          })
                        }
                        className="w-full rounded border border-wan-line px-2.5 py-1.5 leading-relaxed focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                      />
                      {r.is_manual_override && !isLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(idx, {
                              final_description: r.auto_description ?? "",
                              is_manual_override: false,
                            })
                          }
                          className="text-[11px] font-semibold text-wan-tealDeep hover:underline"
                        >
                          Reset ke Deskripsi Otomatis
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}

      {isDirty && !isLocked && rows.length > 0 && (
        <div className="sticky bottom-2 z-20 rounded-lg border-2 border-amber-400 bg-[#0A0E16] text-[#E8EEF4] px-3.5 sm:px-4 py-2.5 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <span className="font-bold flex items-center gap-2 text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Ada perubahan nilai yang belum disimpan.
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold transition-colors disabled:bg-slate-400"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? "Menyimpan..." : "Simpan Semua Nilai"}</span>
          </button>
        </div>
      )}

      <GradeImportPreviewModal
        open={Boolean(gradeImportPreview)}
        preview={gradeImportPreview}
        classNameLabel={activeClass?.name}
        busy={gradeImportSaving}
        onClose={() => {
          if (!gradeImportSaving) setGradeImportPreview(null);
        }}
        onConfirm={handleConfirmGradeImport}
      />
        </>
      )}

      <GradeGlossaryFooter />

      <ConfirmDialog
        open={Boolean(pendingSubjectId)}
        title="Perubahan Nilai Belum Disimpan"
        message="Anda telah mengubah nilai pada mata pelajaran saat ini tetapi belum menyimpannya. Pilih tindakan sebelum berpindah mata pelajaran:"
        details={[
          "Simpan & Pindah: menyimpan seluruh nilai saat ini lalu membuka mata pelajaran tujuan.",
          "Buang Perubahan: mengabaikan perubahan yang belum disimpan dan langsung berpindah.",
        ]}
        confirmLabel="Simpan & Pindah"
        altLabel="Buang Perubahan"
        altTone="danger"
        tone="warning"
        busy={saving}
        onConfirm={async () => {
          const nextId = pendingSubjectId;
          const ok =
            activeTab === "final"
              ? await handleSave()
              : (await processTabRef.current?.saveAll()) ?? false;
          setPendingSubjectId(null);
          if (ok && nextId) setSubjectId(nextId);
        }}
        onAlt={() => {
          const nextId = pendingSubjectId;
          if (activeTab === "final") {
            setIsDirty(false);
          } else {
            processTabRef.current?.discardChanges();
          }
          setPendingSubjectId(null);
          if (nextId) setSubjectId(nextId);
        }}
        onCancel={() => setPendingSubjectId(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingTab)}
        title="Perubahan Nilai Belum Disimpan"
        message={`Anda memiliki perubahan yang belum disimpan pada tab ${
          activeTab === "final" ? "Nilai Akhir" : "Olah Sumatif"
        }. Pilih tindakan sebelum berpindah tab:`}
        details={[
          "Simpan & Pindah: menyimpan seluruh perubahan saat ini lalu membuka tab tujuan.",
          "Buang Perubahan: mengabaikan perubahan yang belum disimpan dan langsung berpindah tab.",
        ]}
        confirmLabel="Simpan & Pindah"
        altLabel="Buang Perubahan"
        altTone="danger"
        tone="warning"
        busy={saving}
        onConfirm={async () => {
          const nextTab = pendingTab;
          const ok =
            activeTab === "final"
              ? await handleSave()
              : (await processTabRef.current?.saveAll()) ?? false;
          setPendingTab(null);
          if (ok && nextTab) setActiveTab(nextTab);
        }}
        onAlt={() => {
          const nextTab = pendingTab;
          if (activeTab === "final") {
            setIsDirty(false);
          } else {
            processTabRef.current?.discardChanges();
          }
          setPendingTab(null);
          if (nextTab) setActiveTab(nextTab);
        }}
        onCancel={() => setPendingTab(null)}
      />
    </div>
  );
}

const KOKURIKULER_FORMS = [
  "Pembelajaran Kolaboratif Lintas Disiplin Ilmu",
  "Gerakan 7 Kebiasaan Anak Indonesia Hebat",
  "Kegiatan Kokurikuler Kontekstual Sekolah",
];

const KOKURIKULER_THEMES = [
  "Lingkungan Bersih dan Sehat",
  "Sekolah Hijau & Kebun Sekolah",
  "Pangan Sehat",
  "Budaya Daerah & Kearifan Lokal",
  "Hidup Hemat Air dan Energi",
  "Aku Anak Mandiri",
  "7 Kebiasaan Anak Indonesia Hebat",
];

export function KokurikulerPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
  onRefresh,
  onDirtyChange,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
  onRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const isLocked = Boolean(activeYear?.is_final_locked);
  const [dims, setDims] = useState<P5Dimension[]>([]);
  const [projects, setProjects] = useState<P5Project[]>([]);
  const [selectedProj, setSelectedProj] = useState("");
  const [pullingDapodik, setPullingDapodik] = useState(false);
  const [rows, setRows] = useState<P5AssessmentRow[]>([]);
  const [activeDimId, setActiveDimId] = useState<string>("");
  const [bulkLevelByDim, setBulkLevelByDim] = useState<
    Record<string, P5AssessmentRow["achievement_level"]>
  >({});
  const [bulkNoteByDim, setBulkNoteByDim] = useState<Record<string, string>>({});

  const [activityForm, setActivityForm] = useState(KOKURIKULER_FORMS[0]);
  const [theme, setTheme] = useState(KOKURIKULER_THEMES[0]);
  const [customTheme, setCustomTheme] = useState("");
  const [title, setTitle] = useState("");
  const [targetDims, setTargetDims] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [pendingProjId, setPendingProjId] = useState<string | null>(null);

  const [confirmDeleteProj, setConfirmDeleteProj] = useState<P5Project | null>(null);
  const [deletingProj, setDeletingProj] = useState(false);
  const [creatingProj, setCreatingProj] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalErr, setCreateModalErr] = useState<string | null>(null);
  const [hasStudents, setHasStudents] = useState(true);

  const classId = activeClass?.id ?? "";
  const gradeLevelId = activeClass?.grade_level_id;
  const loadMasterSeqRef = useRef(0);
  const loadAssessSeqRef = useRef(0);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  async function loadMaster() {
    const seq = ++loadMasterSeqRef.current;
    try {
      const [d, p, stuList] = await Promise.all([
        api.listP5Dimensions(),
        api.listP5Projects(academicYearId, gradeLevelId),
        classId ? api.listStudents(academicYearId, classId) : Promise.resolve([]),
      ]);
      if (seq !== loadMasterSeqRef.current) return;
      setHasStudents(stuList.length > 0);
      setDims(d);
      setProjects(p);
      setTargetDims((prev) =>
        prev.length > 0 ? prev : [d[0]?.id, d[4]?.id].filter((id): id is string => Boolean(id))
      );
      setSelectedProj((prev) => {
        if (p.length === 0) return "";
        return p.some((x) => x.id === prev) ? prev : p[0].id;
      });
      if (p.length === 0) {
        setRows([]);
        setIsDirty(false);
      }
    } catch (e) {
      if (seq === loadMasterSeqRef.current) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    }
  }

  useEffect(() => {
    loadMaster();
  }, [academicYearId, gradeLevelId, classId]);

  useEffect(() => {
    const seq = ++loadAssessSeqRef.current;
    setRows([]);
    setIsDirty(false);
    if (classId && selectedProj) {
      api
        .listP5Assessments(classId, selectedProj)
        .then((list) => {
          if (seq !== loadAssessSeqRef.current) return;
          setRows(list);
          setIsDirty(false);
        })
        .catch((e) => {
          if (seq === loadAssessSeqRef.current) {
            setRows([]);
            setErr(e instanceof Error ? e.message : String(e));
          }
        });
    }
  }, [classId, selectedProj]);

  function handleSelectProject(nextId: string) {
    if (nextId === selectedProj) return;
    if (isDirty && !isLocked) {
      setPendingProjId(nextId);
      return;
    }
    setSelectedProj(nextId);
  }

  function openCreateModal() {
    if (isLocked) return;
    setCreateModalErr(null);
    if (targetDims.length === 0 && dims.length > 0) {
      setTargetDims([dims[0]?.id, dims[4]?.id].filter((id): id is string => Boolean(id)));
    }
    setCreateModalOpen(true);
  }

  async function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    if (isLocked) return;
    const resolvedTheme = theme === "__CUSTOM__" ? customTheme.trim() : theme;
    if (!title.trim() || !resolvedTheme || targetDims.length === 0 || !activeClass) {
      setCreateModalErr("Isi nama kegiatan, tema kegiatan, dan pilih minimal 1 Dimensi Profil Lulusan.");
      return;
    }
    setCreateModalErr(null);
    setErr(null);
    setMsg(null);
    setCreatingProj(true);
    try {
      const created = await api.createP5Project({
        academic_year_id: academicYearId,
        grade_level_id: activeClass.grade_level_id,
        activity_form: activityForm,
        theme_name: resolvedTheme,
        project_title: title,
        target_dimension_ids: targetDims,
      });
      setTitle("");
      if (theme === "__CUSTOM__") setCustomTheme("");
      setCreateModalOpen(false);
      setMsg(`Program kokurikuler "${created.project_title}" berhasil ditambahkan.`);
      await loadMaster();
      onRefresh();
      if (!isDirty) setSelectedProj(created.id);
    } catch (e) {
      setCreateModalErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCreatingProj(false);
    }
  }

  async function handleDeleteProject() {
    if (!confirmDeleteProj || isLocked) return;
    setDeletingProj(true);
    try {
      await api.deleteP5Project(confirmDeleteProj.id);
      setMsg(`Kegiatan "${confirmDeleteProj.project_title}" berhasil dihapus.`);
      setConfirmDeleteProj(null);
      setIsDirty(false);
      await loadMaster();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDeleteProj(null);
    } finally {
      setDeletingProj(false);
    }
  }

  async function handleSaveScores(): Promise<boolean> {
    if (rows.length === 0 || isLocked) return false;
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      const proj = projects.find((p) => p.id === selectedProj);
      const projTitle = proj?.project_title || "Kegiatan Kokurikuler";
      const dimById = new Map(dims.map((d) => [d.id, d]));
      const levelLabelMap: Record<string, string> = {
        Berkembang: "berkembang",
        Cakap: "cakap",
        Mahir: "mahir",
        MB: "berkembang",
        SB: "berkembang",
        BSH: "cakap",
        SAB: "mahir",
      };
      const preparedRows = rows.map((r) => {
        if ((r.process_note ?? "").trim()) return r;
        const dim = dimById.get(r.p5_dimension_id);
        const dimName = (dim?.dimension_name || r.dimension_name || "Profil Lulusan").toLowerCase();
        const subDimName = (dim?.sub_element_name || dim?.element_name || "capaian pembelajaran").toLowerCase();
        const pred = levelLabelMap[r.achievement_level] ?? "cakap";
        return {
          ...r,
          process_note: `Pada semester ini, ananda menunjukkan capaian yang baik dalam penguatan profil lulusan, yang ditunjukkan melalui kegiatan kokurikuler ${projTitle}. Pada dimensi ${dimName}, ananda ${pred} dalam subdimensi ${subDimName}.`,
        };
      });
      await api.saveP5Assessments(
        preparedRows.map((r) => ({
          student_enrollment_id: r.student_enrollment_id,
          p5_project_id: r.p5_project_id,
          p5_dimension_id: r.p5_dimension_id,
          achievement_level: r.achievement_level,
          process_note: r.process_note ?? null,
        }))
      );
      setRows(preparedRows.map((x) => ({ ...x, has_saved_record: true })));
      setIsDirty(false);
      setMsg("Asesmen kokurikuler siswa berhasil disimpan ke rapor.");
      onRefresh();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handlePullFromDapodik() {
    if (!activeClass || isLocked) return;
    setPullingDapodik(true);
    setErr(null);
    setMsg(null);
    try {
      const ext = await pingExtension();
      if (!ext.installed) {
        throw new Error("Ekstensi WanDrone e-Rapor Bridge belum terpasang atau belum aktif di browser.");
      }
      const tabs = await scanEraporTabs();
      if (!tabs.length) {
        throw new Error("Tab e-Rapor SD Dapodik tidak ditemukan. Silakan buka dan login ke e-Rapor SD terlebih dahulu.");
      }
      const tab = tabs[0];
      const pulled = await shadowPullKokurikuler({
        tabId: tab.tabId,
        targetUrl: tab.url,
        className: activeClass.name,
      });
      if (!pulled.ok) {
        throw new Error(pulled.error || "Gagal menarik data kokurikuler dari e-Rapor SD Dapodik.");
      }
      if (!pulled.activities.length) {
        setMsg("Tidak ada kegiatan kokurikuler yang ditemukan di e-Rapor SD Dapodik untuk kelas ini.");
        return;
      }

      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const classStudents = await api.listStudents(activeClass.id);
      const byNisn = new Map<string, string>();
      const byNis = new Map<string, string>();
      const byName = new Map<string, string>();
      for (const st of classStudents) {
        if (!st.enrollment_id) continue;
        if (st.nisn) byNisn.set(String(st.nisn).trim(), st.enrollment_id);
        if (st.nis) byNis.set(String(st.nis).trim(), st.enrollment_id);
        byName.set(norm(st.full_name), st.enrollment_id);
      }

      let syncedProjects = 0;
      let syncedRows = 0;
      let lastProjId = selectedProj;
      const currentProjects = [...projects];

      for (const act of pulled.activities) {
        const matchedDimIds: string[] = [];
        for (const d of act.dimensions) {
          const dNorm = norm(d.name);
          const foundDim = dims.find(
            (x) => norm(x.dimension_name).includes(dNorm) || dNorm.includes(norm(x.dimension_name))
          );
          if (foundDim && !matchedDimIds.includes(foundDim.id)) {
            matchedDimIds.push(foundDim.id);
          }
        }
        if (matchedDimIds.length === 0 && dims.length > 0) {
          matchedDimIds.push(dims[0].id);
        }

        let proj = currentProjects.find((p) => norm(p.project_title) === norm(act.name));
        if (!proj) {
          proj = await api.createP5Project({
            academic_year_id: academicYearId,
            grade_level_id: activeClass.grade_level_id,
            project_title: act.name,
            theme_name: KOKURIKULER_THEMES[0],
            activity_form: KOKURIKULER_FORMS[0],
            description: `Ditarik dari e-Rapor SD Dapodik (${pulled.className || activeClass.name})`,
            target_dimension_ids: matchedDimIds,
          });
          currentProjects.push(proj);
        }
        syncedProjects++;
        lastProjId = proj.id;

        const toSave: Array<{
          student_enrollment_id: string;
          p5_project_id: string;
          p5_dimension_id: string;
          achievement_level: P5AssessmentRow["achievement_level"];
          process_note?: string | null;
        }> = [];

        for (const d of act.dimensions) {
          const dNorm = norm(d.name);
          const foundDim =
            dims.find((x) => norm(x.dimension_name).includes(dNorm) || dNorm.includes(norm(x.dimension_name))) ||
            dims[0];
          if (!foundDim) continue;
          const subDimName = (d.subdimension || foundDim.sub_element_name || "capaian pembelajaran").toLowerCase();

          for (const r of d.rows) {
            if (!r.level) continue;
            const enrollmentId =
              (r.nisn && byNisn.get(r.nisn.trim())) ||
              (r.nis && byNis.get(r.nis.trim())) ||
              byName.get(norm(r.studentName));
            if (!enrollmentId) continue;

            const pred = r.level.toLowerCase();
            toSave.push({
              student_enrollment_id: enrollmentId,
              p5_project_id: proj.id,
              p5_dimension_id: foundDim.id,
              achievement_level: r.level,
              process_note: `Pada semester ini, ananda menunjukkan capaian yang baik dalam penguatan profil lulusan, yang ditunjukkan melalui kegiatan kokurikuler ${proj.project_title}. Pada dimensi ${foundDim.dimension_name.toLowerCase()}, ananda ${pred} dalam subdimensi ${subDimName}.`,
            });
          }
        }

        if (toSave.length > 0) {
          await api.saveP5Assessments(toSave);
          syncedRows += toSave.length;
        }
      }

      setProjects(currentProjects);
      if (lastProjId) setSelectedProj(lastProjId);
      setMsg(`Berhasil menarik ${syncedProjects} kegiatan dan ${syncedRows} nilai kokurikuler dari e-Rapor SD Dapodik.`);
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPullingDapodik(false);
    }
  }

  const dimensionGroups = useMemo(() => {
    const dimMeta = new Map(dims.map((d) => [d.id, d]));
    const groups = new Map<
      string,
      {
        dimensionId: string;
        dimensionName: string;
        elementName: string;
        targetDescription: string;
        rows: P5AssessmentRow[];
        filledNotes: number;
      }
    >();
    for (const r of rows) {
      let g = groups.get(r.p5_dimension_id);
      if (!g) {
        const meta = dimMeta.get(r.p5_dimension_id);
        g = {
          dimensionId: r.p5_dimension_id,
          dimensionName: meta?.dimension_name ?? r.dimension_name,
          elementName: meta?.element_name ?? "",
          targetDescription: meta?.target_description ?? "",
          rows: [],
          filledNotes: 0,
        };
        groups.set(r.p5_dimension_id, g);
      }
      g.rows.push(r);
      if ((r.process_note ?? "").trim().length > 0) g.filledNotes += 1;
    }
    return Array.from(groups.values());
  }, [rows, dims]);

  useEffect(() => {
    if (dimensionGroups.length === 0) {
      setActiveDimId("");
      return;
    }
    setActiveDimId((prev) => {
      if (prev === "__ALL__" && dimensionGroups.length > 1) return prev;
      if (dimensionGroups.some((g) => g.dimensionId === prev)) return prev;
      return dimensionGroups[0].dimensionId;
    });
  }, [dimensionGroups]);

  function updateAssessmentRow(
    enrollmentId: string,
    dimensionId: string,
    patch: Partial<Pick<P5AssessmentRow, "achievement_level" | "process_note">>
  ) {
    setRows((prev) =>
      prev.map((x) =>
        x.student_enrollment_id === enrollmentId && x.p5_dimension_id === dimensionId
          ? { ...x, ...patch }
          : x
      )
    );
    setIsDirty(true);
  }

  function applyBulkToDimension(
    dimensionId: string,
    mode: "level" | "empty_note"
  ) {
    if (isLocked) return;
    if (mode === "level") {
      const targetLevel = bulkLevelByDim[dimensionId] ?? "Cakap";
      setRows((prev) =>
        prev.map((x) =>
          x.p5_dimension_id === dimensionId
            ? { ...x, achievement_level: targetLevel }
            : x
        )
      );
      setIsDirty(true);
      return;
    }
    const cleanNote = (bulkNoteByDim[dimensionId] ?? "").trim();
    if (!cleanNote) return;
    setRows((prev) =>
      prev.map((x) =>
        x.p5_dimension_id === dimensionId && !(x.process_note ?? "").trim()
          ? { ...x, process_note: cleanNote }
          : x
      )
    );
    setIsDirty(true);
  }

  function generateDapodikNotesForDimension(dimensionId: string) {
    if (isLocked) return;
    const proj = projects.find((p) => p.id === selectedProj);
    const dim = dims.find((d) => d.id === dimensionId);
    const projTitle = proj?.project_title || "Kegiatan Kokurikuler";
    const dimName = (dim?.dimension_name || "Profil Lulusan").toLowerCase();
    const subDimName = (dim?.sub_element_name || dim?.element_name || "capaian pembelajaran").toLowerCase();
    const levelLabelMap: Record<string, string> = {
      Berkembang: "berkembang",
      Cakap: "cakap",
      Mahir: "mahir",
      MB: "berkembang",
      SB: "berkembang",
      BSH: "cakap",
      SAB: "mahir",
    };
    setRows((prev) =>
      prev.map((x) => {
        if (x.p5_dimension_id !== dimensionId) return x;
        const pred = levelLabelMap[x.achievement_level] ?? "cakap";
        const note = `Pada semester ini, ananda menunjukkan capaian yang baik dalam penguatan profil lulusan, yang ditunjukkan melalui kegiatan kokurikuler ${projTitle}. Pada dimensi ${dimName}, ananda ${pred} dalam subdimensi ${subDimName}.`;
        return { ...x, process_note: note };
      })
    );
    setIsDirty(true);
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Tentukan kelas SD Anda di Profil Guru & Kelas terlebih dahulu."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  const activeProject = projects.find((p) => p.id === selectedProj) ?? null;
  const filledKokurikulerNotes = rows.filter((r) => (r.process_note ?? "").trim().length > 0).length;

  return (
    <div className="space-y-3 w-full">
      {/* Panduan Acuan Kemendikdasmen 2025/2026 */}
      <div className="rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#0A0E16]">
        <Info className="w-4 h-4 text-wan-tealDeep mt-0.5 shrink-0" />
        <div>
          <strong>Kokurikuler SD · Panduan BSKAP Kemendikdasmen 2025/2026:</strong> Berfokus pada{" "}
          <strong>8 Dimensi Profil Lulusan</strong> (Keimanan &amp; Ketakwaan, Kewargaan,
          Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi) melalui
          Pembelajaran Kolaboratif Lintas Disiplin, Gerakan 7 Kebiasaan Anak Indonesia Hebat, atau
          Kegiatan Kontekstual Sekolah.
        </div>
      </div>

      <ActionLoadingBar
        active={saving || deletingProj}
        label={saving ? "Menyimpan asesmen kokurikuler..." : "Menghapus kegiatan kokurikuler..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Pembuatan/penghapusan kegiatan dan asesmen kokurikuler"
        />
      )}

      {!hasStudents ? (
        <EmptyStateBanner
          title="Belum Ada Siswa di Kelas Aktif"
          description="Tambahkan peserta didik kelas terlebih dahulu sebelum menyusun kegiatan dan menilai kokurikuler siswa."
          actionLabel="Kelola Data Siswa"
          targetPage="students"
          onNavigate={onNavigate}
        />
      ) : projects.length === 0 ? (
        <>
          <PageHeaderCard
            title="Kegiatan Kokurikuler"
            icon={<Layers className="w-4 h-4 text-[#2DD4BF]" />}
            badges={
              <span className="rounded-md bg-[#CCFBF1] border border-[#0F766E] px-2 py-0.5 text-[11px] font-bold text-[#0A0E16]">
                0 Kegiatan
              </span>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <ActionButton
                  variant="secondary"
                  disabled={isLocked || pullingDapodik}
                  loading={pullingDapodik}
                  icon={<Download className="w-3.5 h-3.5" />}
                  onClick={handlePullFromDapodik}
                  className="w-full sm:w-auto"
                >
                  Tarik dari e-Rapor Dapodik
                </ActionButton>
                <ActionButton
                  variant="primary"
                  disabled={isLocked}
                  icon={<Plus className="w-3.5 h-3.5" />}
                  onClick={openCreateModal}
                  className="w-full sm:w-auto"
                >
                  Tambah Kegiatan
                </ActionButton>
              </div>
            }
          />
          <EmptyStateBanner
            tone="info"
            title="Belum Ada Kegiatan Kokurikuler Terdaftar"
            description="Klik Tambah Kegiatan untuk membuat minimal 1 kegiatan (misalnya Kebun Sekolah, Pemilahan Sampah, atau 7 Kebiasaan Anak Indonesia Hebat) dan menilai dimensi profil lulusan siswa."
            actionLabel="+ Tambah Kegiatan"
            onAction={openCreateModal}
            actionDisabled={isLocked}
          />
        </>
      ) : (
        <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={selectedProj}
                onChange={(e) => handleSelectProject(e.target.value)}
                className="h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold w-full sm:w-auto sm:min-w-[240px]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.project_title} · {p.theme_name}
                  </option>
                ))}
              </select>
              <span className="h-9 inline-flex items-center rounded-lg bg-[#CCFBF1] border border-[#0F766E] px-2.5 text-[11px] font-bold text-[#0A0E16] whitespace-nowrap">
                {projects.length} Kegiatan
              </span>
              {rows.length > 0 && (
                <span
                  className={`h-9 inline-flex items-center rounded-lg border px-2.5 text-[11px] font-bold whitespace-nowrap ${
                    filledKokurikulerNotes === rows.length
                      ? "bg-emerald-100 border-emerald-300 text-emerald-950"
                      : "bg-amber-100 border-amber-300 text-amber-950"
                  }`}
                >
                  Catatan {filledKokurikulerNotes}/{rows.length}{" "}
                  {filledKokurikulerNotes === rows.length ? "✓" : ""}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              <ActionButton
                variant="secondary"
                disabled={isLocked || pullingDapodik}
                loading={pullingDapodik}
                icon={<Download className="w-3.5 h-3.5" />}
                onClick={handlePullFromDapodik}
                className="w-full sm:w-auto"
              >
                Tarik dari e-Rapor Dapodik
              </ActionButton>
              <ActionDropdown
                label="Kegiatan"
                icon={<Layers className="w-3.5 h-3.5 text-[#0F766E]" />}
                disabled={isLocked}
                menuWidthClass="w-56"
                items={[
                  {
                    key: "add-proj",
                    label: "Tambah Kegiatan Baru",
                    icon: <Plus className="w-3.5 h-3.5 text-[#0F766E]" />,
                    disabled: isLocked,
                    tone: "accent",
                    onClick: openCreateModal,
                  },
                  ...(activeProject
                    ? [
                        { type: "divider" as const },
                        {
                          key: "delete-proj",
                          label: "Hapus Kegiatan Ini",
                          icon: <Trash2 className="w-3.5 h-3.5 text-rose-600" />,
                          disabled: isLocked,
                          tone: "danger" as const,
                          onClick: () => setConfirmDeleteProj(activeProject),
                        },
                      ]
                    : []),
                ]}
              />

              <ActionButton
                variant="primary"
                disabled={isLocked || rows.length === 0}
                loading={saving}
                loadingText="Menyimpan..."
                icon={<Save className="w-3.5 h-3.5" />}
                onClick={handleSaveScores}
                className="flex-1 sm:flex-none"
              >
                Simpan
              </ActionButton>
            </div>
          </div>

          {activeProject && (
            <div className="rounded bg-wan-mist border border-wan-line px-4 py-2.5 text-xs flex flex-wrap gap-4">
              <span>
                Bentuk: <strong>{activeProject.activity_form || "-"}</strong>
              </span>
              <span>
                Tema: <strong>{activeProject.theme_name}</strong>
              </span>
              <span className="text-slate-600">
                Rubrik: <strong>MB</strong> (Mulai Berkembang) · <strong>SB</strong> (Sedang
                Berkembang) · <strong>BSH</strong> (Berkembang Sesuai Harapan) ·{" "}
                <strong>SAB</strong> (Sangat Berkembang)
              </span>
            </div>
          )}

          {rows.some((r) => r.has_saved_record === false) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 flex items-center gap-2 text-xs font-semibold text-amber-950">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                {rows.filter((r) => r.has_saved_record === false).length} penilaian masih berstatus{" "}
                <strong>Belum Disimpan</strong> (menampilkan bawaan BSH). Klik tombol{" "}
                <strong>Simpan</strong> di atas agar asesmen masuk ke rapor siswa.
              </span>
            </div>
          )}

          {rows.length === 0 ? (
            <EmptyStateBanner
              title="Belum Ada Siswa Terdaftar di Kelas Aktif"
              description="Tambahkan peserta didik terlebih dahulu pada menu Data Siswa sebelum mengisi asesmen kokurikuler."
              actionLabel="Buka Data Siswa"
              targetPage="students"
              onNavigate={onNavigate}
            />
          ) : (
            <div className="space-y-3">
              {/* Pemilih Tab per Dimensi Profil Lulusan */}
              {dimensionGroups.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-wan-line pb-2.5">
                  {dimensionGroups.map((g, gIdx) => {
                    const isActive = activeDimId === g.dimensionId;
                    return (
                      <button
                        key={g.dimensionId}
                        type="button"
                        onClick={() => setActiveDimId(g.dimensionId)}
                        className={`h-8 inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          isActive
                            ? "bg-[#0F766E] border-[#0F766E] text-white"
                            : "bg-slate-50 border-wan-line text-wan-ink hover:bg-slate-100"
                        }`}
                      >
                        <span>
                          {gIdx + 1}. {g.dimensionName}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                            isActive
                              ? "bg-white/20 text-white"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {g.filledNotes}/{g.rows.length}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setActiveDimId("__ALL__")}
                    className={`h-8 inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      activeDimId === "__ALL__"
                        ? "bg-[#0A0E16] border-[#0A0E16] text-white"
                        : "bg-white border-wan-line text-wan-slate hover:bg-slate-50"
                    }`}
                  >
                    Semua Dimensi ({dimensionGroups.length} Tabel Terpisah)
                  </button>
                </div>
              )}

              {(activeDimId === "__ALL__"
                ? dimensionGroups
                : dimensionGroups.filter((g) => g.dimensionId === activeDimId)
              ).map((group) => {
                const bulkLvl = bulkLevelByDim[group.dimensionId] ?? "Cakap";
                const bulkNote = bulkNoteByDim[group.dimensionId] ?? "";
                return (
                  <div
                    key={group.dimensionId}
                    className="border border-wan-line rounded-lg overflow-hidden bg-white"
                  >
                    {/* Header Dimensi Profil Lulusan */}
                    <div className="bg-wan-mist border-b border-wan-line px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-xs sm:text-sm text-wan-ink">
                            Dimensi: {group.dimensionName}
                          </span>
                          <span className="rounded bg-[#CCFBF1] border border-[#0F766E] px-2 py-0.5 text-[10px] font-bold text-[#0A0E16]">
                            Catatan terisi: {group.filledNotes}/{group.rows.length}
                          </span>
                        </div>
                        {group.elementName && (
                          <div className="text-[11px] text-wan-slate mt-0.5">
                            Elemen: {group.elementName}
                          </div>
                        )}
                      </div>

                      {/* Isi Cepat per Dimensi */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <select
                          disabled={isLocked}
                          value={bulkLvl}
                          onChange={(e) =>
                            setBulkLevelByDim((prev) => ({
                              ...prev,
                              [group.dimensionId]: e.target.value as P5AssessmentRow["achievement_level"],
                            }))
                          }
                          className="h-8 rounded border border-wan-line bg-white px-2 font-semibold disabled:bg-slate-100"
                        >
                          <option value="Berkembang">Berkembang</option>
                          <option value="Cakap">Cakap</option>
                          <option value="Mahir">Mahir</option>
                        </select>
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => applyBulkToDimension(group.dimensionId, "level")}
                          className="h-8 rounded border border-[#0F766E] bg-white hover:bg-[#CCFBF1] text-[#0F766E] px-2.5 font-bold disabled:opacity-50"
                        >
                          Terapkan Rubrik ke Semua
                        </button>
                        <input
                          disabled={isLocked}
                          value={bulkNote}
                          onChange={(e) =>
                            setBulkNoteByDim((prev) => ({
                              ...prev,
                              [group.dimensionId]: e.target.value,
                            }))
                          }
                          placeholder="Catatan default (opsional)..."
                          className="h-8 w-44 sm:w-52 rounded border border-wan-line bg-white px-2.5 disabled:bg-slate-100"
                        />
                        <button
                          type="button"
                          disabled={isLocked || !bulkNote.trim()}
                          onClick={() => applyBulkToDimension(group.dimensionId, "empty_note")}
                          className="h-8 rounded border border-wan-line bg-white hover:bg-slate-100 text-wan-ink px-2.5 font-bold disabled:opacity-50"
                        >
                          Isi Catatan Kosong
                        </button>
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => generateDapodikNotesForDimension(group.dimensionId)}
                          className="h-8 rounded border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 px-2.5 font-bold disabled:opacity-50"
                          title="Buat deskripsi otomatis sesuai format e-Rapor SD Dapodik"
                        >
                          Generate Deskripsi Dapodik
                        </button>
                      </div>
                    </div>

                    {/* Tampilan Kartu Mobile untuk Dimensi Ini */}
                    <div className="md:hidden divide-y divide-wan-line">
                      {group.rows.map((r, rIdx) => (
                        <div
                          key={`m-${r.student_enrollment_id}-${r.p5_dimension_id}`}
                          className="p-3.5 space-y-2.5 text-xs bg-white"
                        >
                          <div className="font-bold text-sm text-wan-ink flex items-center gap-1.5 flex-wrap">
                            <span>
                              {rIdx + 1}. {r.student_name}
                            </span>
                            {r.has_saved_record === false && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900">
                                Belum Disimpan
                              </span>
                            )}
                          </div>
                          <div>
                            <label className="block font-semibold text-wan-slate mb-1">
                              Capaian Rubrik
                            </label>
                            <select
                              disabled={isLocked}
                              value={r.achievement_level}
                              onChange={(e) =>
                                updateAssessmentRow(r.student_enrollment_id, r.p5_dimension_id, {
                                  achievement_level: e.target.value as P5AssessmentRow["achievement_level"],
                                })
                              }
                              className="w-full h-10 rounded-lg border border-wan-line px-2.5 bg-white font-medium disabled:bg-slate-100 disabled:text-slate-500"
                            >
                              <option value="Berkembang">Berkembang</option>
                              
                              <option value="Cakap">Cakap</option>
                              <option value="Mahir">Mahir</option>
                            </select>
                          </div>
                          <div>
                            <label className="block font-semibold text-wan-slate mb-1">
                              Catatan / Deskripsi Perkembangan (Opsional)
                            </label>
                            <input
                              disabled={isLocked}
                              value={r.process_note ?? ""}
                              placeholder="Deskripsi perkembangan yang terlihat..."
                              onChange={(e) =>
                                updateAssessmentRow(r.student_enrollment_id, r.p5_dimension_id, {
                                  process_note: e.target.value,
                                })
                              }
                              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Tampilan Tabel Desktop Terpisah per Dimensi */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-wan-slate border-b border-wan-line">
                          <tr>
                            <th className="px-3 py-2.5 text-center w-12">No</th>
                            <th className="px-3 py-2.5 text-left min-w-[200px]">Nama Siswa</th>
                            <th className="px-3 py-2.5 text-left w-64">Capaian Rubrik</th>
                            <th className="px-3 py-2.5 text-left">
                              Catatan / Deskripsi Perkembangan (Opsional)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-wan-line">
                          {group.rows.map((r, rIdx) => (
                            <tr key={`${r.student_enrollment_id}-${r.p5_dimension_id}`}>
                              <td className="px-3 py-2.5 text-center font-mono text-wan-slate">
                                {rIdx + 1}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-wan-ink">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span>{r.student_name}</span>
                                  {r.has_saved_record === false && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900">
                                      Belum Disimpan
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <select
                                  disabled={isLocked}
                                  value={r.achievement_level}
                                  onChange={(e) =>
                                    updateAssessmentRow(
                                      r.student_enrollment_id,
                                      r.p5_dimension_id,
                                      {
                                        achievement_level: e.target
                                          .value as P5AssessmentRow["achievement_level"],
                                      }
                                    )
                                  }
                                  className="w-full h-9 rounded border border-wan-line px-2 bg-white font-medium disabled:bg-slate-100 disabled:text-slate-500"
                                >
                                  <option value="Berkembang">Berkembang</option>
                                  
                                  <option value="Cakap">Cakap</option>
                                  <option value="Mahir">Mahir</option>
                                </select>
                              </td>
                              <td className="px-3 py-2.5">
                                <input
                                  disabled={isLocked}
                                  value={r.process_note ?? ""}
                                  placeholder="Deskripsi perkembangan yang terlihat..."
                                  onChange={(e) =>
                                    updateAssessmentRow(
                                      r.student_enrollment_id,
                                      r.p5_dimension_id,
                                      { process_note: e.target.value }
                                    )
                                  }
                                  className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {isDirty && !isLocked && rows.length > 0 && (
        <div className="sticky bottom-2 z-20 rounded-lg border-2 border-amber-400 bg-[#0A0E16] text-[#E8EEF4] px-3.5 sm:px-4 py-2.5 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <span className="font-bold flex items-center gap-2 text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Ada perubahan asesmen kokurikuler yang belum disimpan.
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveScores}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold transition-colors disabled:bg-slate-400"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? "Menyimpan..." : "Simpan Asesmen Kokurikuler"}</span>
          </button>
        </div>
      )}

      <ModalDialog
        open={createModalOpen}
        title="Tambah Kegiatan Kokurikuler"
        subtitle={`${activeClass.name} · ${activeClass.grade_label}`}
        maxWidthClass="max-w-3xl"
        busy={creatingProj}
        onClose={() => {
          setCreateModalOpen(false);
          setCreateModalErr(null);
        }}
      >
        <form onSubmit={handleCreateProject} className="space-y-4 text-xs">
          {createModalErr && (
            <AlertBanner
              tone="error"
              message={createModalErr}
              onClose={() => setCreateModalErr(null)}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Bentuk Kegiatan</label>
              <select
                disabled={isLocked || creatingProj}
                value={activityForm}
                onChange={(e) => setActivityForm(e.target.value)}
                className="w-full h-10 rounded-lg border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
              >
                {KOKURIKULER_FORMS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block font-semibold text-wan-ink mb-1">Tema Kegiatan</label>
                <select
                  disabled={isLocked || creatingProj}
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  className="w-full h-10 rounded-lg border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {KOKURIKULER_THEMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Lainnya (Ketik Tema Sendiri)</option>
                </select>
              </div>
              {theme === "__CUSTOM__" && (
                <input
                  disabled={isLocked || creatingProj}
                  value={customTheme}
                  onChange={(e) => setCustomTheme(e.target.value)}
                  placeholder="Ketik tema kegiatan sekolah Anda..."
                  className="w-full h-9 rounded-lg border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                  required
                />
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-wan-ink mb-1">Nama Kegiatan Kokurikuler</label>
              <input
                disabled={isLocked || creatingProj}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Misalnya: Kebun Sekolah (Cabai & Ubi)"
                className="w-full h-10 rounded-lg border border-wan-line px-3 disabled:bg-slate-100 disabled:text-slate-500"
                autoFocus
                required
              />
            </div>
          </div>

          <div>
            <div className="font-semibold text-wan-ink mb-2">
              Pilih Dimensi Profil Lulusan yang Difokuskan (tidak harus semua 8 dimensi):
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
              {dims.map((d) => {
                const checked = targetDims.includes(d.id);
                return (
                  <label
                    key={d.id}
                    className={`flex items-start gap-2 rounded-lg border p-2.5 transition-colors ${
                      isLocked || creatingProj ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                    } ${
                      checked
                        ? "bg-[#CCFBF1] border-[#0F766E] text-wan-ink"
                        : "bg-white border-wan-line text-wan-slate hover:bg-wan-mist"
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={isLocked || creatingProj}
                      checked={checked}
                      onChange={(e) =>
                        setTargetDims((prev) =>
                          e.target.checked
                            ? [...prev, d.id]
                            : prev.filter((x) => x !== d.id)
                        )
                      }
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <div>
                      <div className="font-bold text-[11px]">{d.dimension_name}</div>
                      <div className="text-[10px] text-slate-600 leading-tight">{d.element_name}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-wan-line">
            <button
              type="button"
              disabled={creatingProj}
              onClick={() => {
                setCreateModalOpen(false);
                setCreateModalErr(null);
              }}
              className="h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 px-4 font-semibold text-wan-ink disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLocked || creatingProj}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {creatingProj ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{creatingProj ? "Membuat..." : "Buat Kegiatan"}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(pendingProjId)}
        title="Perubahan Asesmen Belum Disimpan"
        message="Anda telah mengubah asesmen kokurikuler pada kegiatan saat ini tetapi belum menyimpannya. Pilih tindakan sebelum berpindah kegiatan:"
        details={[
          "Simpan & Pindah: menyimpan seluruh asesmen saat ini lalu membuka kegiatan tujuan.",
          "Buang Perubahan: mengabaikan perubahan yang belum disimpan dan langsung berpindah.",
        ]}
        confirmLabel="Simpan & Pindah"
        altLabel="Buang Perubahan"
        altTone="danger"
        tone="warning"
        busy={saving}
        onConfirm={async () => {
          const nextId = pendingProjId;
          const ok = await handleSaveScores();
          setPendingProjId(null);
          if (ok && nextId) setSelectedProj(nextId);
        }}
        onAlt={() => {
          const nextId = pendingProjId;
          setIsDirty(false);
          setPendingProjId(null);
          if (nextId) setSelectedProj(nextId);
        }}
        onCancel={() => setPendingProjId(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteProj)}
        title="Hapus Kegiatan Kokurikuler"
        message={`Yakin ingin menghapus kegiatan "${confirmDeleteProj?.project_title ?? ""}"?`}
        details={[
          `Seluruh asesmen dimensi profil lulusan & catatan siswa untuk kegiatan ini (${rows.length} baris penilaian) akan terhapus permanen.`,
          "Kegiatan ini tidak lagi tercetak pada Bagian B Laporan Kokurikuler di Rapor PDF.",
        ]}
        confirmLabel="Ya, Hapus Kegiatan"
        tone="danger"
        busy={deletingProj}
        onConfirm={handleDeleteProject}
        onCancel={() => setConfirmDeleteProj(null)}
      />
    </div>
  );
}

type EkskulDraftRow = {
  student_enrollment_id: string;
  attendance_number?: number | null;
  student_name: string;
  nis?: string | null;
  existing_id?: string | null;
  existing_predicate: string;
  existing_description: string;
  predicate: string;
  description: string;
};

const EKSKUL_PREDICATES = ["Sangat Baik", "Baik", "Cukup", "Kurang"] as const;

export function EkstrakurikulerPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
  onRefresh,
  onDirtyChange,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
  onRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const isLocked = Boolean(activeYear?.is_final_locked);
  const [students, setStudents] = useState<Student[]>([]);
  const [ekskuls, setEkskuls] = useState<Extracurricular[]>([]);
  const [rows, setRows] = useState<StudentExtracurricularRow[]>([]);
  const [newEksName, setNewEksName] = useState("");
  const [eksId, setEksId] = useState("");
  const [pendingEksId, setPendingEksId] = useState<string | null>(null);
  const [draftRows, setDraftRows] = useState<EkskulDraftRow[]>([]);
  const [bulkPredicate, setBulkPredicate] = useState<string>("Baik");
  const [bulkDesc, setBulkDesc] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "filled" | "empty">("all");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<StudentExtracurricularRow | null>(null);
  const [confirmDeleteEkskul, setConfirmDeleteEkskul] = useState<Extracurricular | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deletingEkskul, setDeletingEkskul] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingTarget, setSavingTarget] = useState<"master" | "score" | null>(null);
  const [addMasterModalOpen, setAddMasterModalOpen] = useState(false);
  const [addMasterModalErr, setAddMasterModalErr] = useState<string | null>(null);

  const classId = activeClass?.id ?? "";
  const loadSeqRef = useRef(0);

  async function loadAll() {
    const seq = ++loadSeqRef.current;
    if (!classId) {
      setStudents([]);
      setRows([]);
      return;
    }
    try {
      const [eks, stList, rList] = await Promise.all([
        api.listExtracurriculars(),
        api.listStudents(academicYearId, classId),
        api.listStudentExtracurriculars(classId),
      ]);
      if (seq !== loadSeqRef.current) return;
      setEkskuls(eks);
      setStudents(stList);
      setRows(rList);
      setEksId((prev) => (eks.some((x) => x.id === prev) ? prev : eks[0]?.id ?? ""));
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    }
  }

  useEffect(() => {
    loadAll();
  }, [academicYearId, classId]);

  useEffect(() => {
    if (!eksId || students.length === 0) {
      setDraftRows([]);
      return;
    }
    const existingByEnr = new Map<string, StudentExtracurricularRow>();
    for (const r of rows) {
      if (r.extracurricular_id === eksId) {
        existingByEnr.set(r.student_enrollment_id, r);
      }
    }
    const nextDrafts: EkskulDraftRow[] = [];
    for (const s of students) {
      if (!s.enrollment_id) continue;
      const existing = existingByEnr.get(s.enrollment_id);
      if (s.status && s.status !== "AKTIF" && !existing) continue;
      nextDrafts.push({
        student_enrollment_id: s.enrollment_id,
        attendance_number: s.attendance_number,
        student_name: s.full_name,
        nis: s.nis,
        existing_id: existing?.id ?? null,
        existing_predicate: existing?.predicate ?? "",
        existing_description: existing?.description ?? "",
        predicate: existing?.predicate ?? "",
        description: existing?.description ?? "",
      });
    }
    setDraftRows(nextDrafts);
  }, [students, rows, eksId]);

  const changedDraftRows = useMemo(
    () =>
      draftRows.filter(
        (d) =>
          d.predicate !== d.existing_predicate ||
          d.description.trim() !== d.existing_description.trim()
      ),
    [draftRows]
  );

  const isDirty = changedDraftRows.length > 0;

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const otherEkskulsByEnr = useMemo(() => {
    const map = new Map<string, StudentExtracurricularRow[]>();
    for (const r of rows) {
      if (r.extracurricular_id === eksId) continue;
      const list = map.get(r.student_enrollment_id) ?? [];
      list.push(r);
      map.set(r.student_enrollment_id, list);
    }
    return map;
  }, [rows, eksId]);

  const countByEkskul = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      map.set(r.extracurricular_id, (map.get(r.extracurricular_id) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const filteredDraftRows = useMemo(() => {
    if (filterMode === "filled") return draftRows.filter((d) => Boolean(d.predicate));
    if (filterMode === "empty") return draftRows.filter((d) => !d.predicate);
    return draftRows;
  }, [draftRows, filterMode]);

  function handleSelectEkskul(nextId: string) {
    if (nextId === eksId) return;
    if (isDirty && !isLocked) {
      setPendingEksId(nextId);
      return;
    }
    setEksId(nextId);
  }

  function updateDraftRow(
    enrollmentId: string,
    patch: Partial<Pick<EkskulDraftRow, "predicate" | "description">>
  ) {
    setDraftRows((prev) =>
      prev.map((d) => (d.student_enrollment_id === enrollmentId ? { ...d, ...patch } : d))
    );
  }

  function handleApplyBulk(target: "empty" | "all") {
    if (isLocked || saving || draftRows.length === 0) return;
    const cleanDesc = bulkDesc.trim();
    const visibleSet = new Set(filteredDraftRows.map((d) => d.student_enrollment_id));
    setDraftRows((prev) =>
      prev.map((d) => {
        if (!visibleSet.has(d.student_enrollment_id)) return d;
        if (target === "empty" && d.predicate) return d;
        return {
          ...d,
          predicate: bulkPredicate,
          description: cleanDesc ? cleanDesc : d.description,
        };
      })
    );
  }

  async function handleAddMasterEkskul(e: FormEvent) {
    e.preventDefault();
    if (isLocked) return;
    if (!newEksName.trim()) {
      setAddMasterModalErr("Masukkan nama jenis ekstrakurikuler terlebih dahulu.");
      return;
    }
    setAddMasterModalErr(null);
    setErr(null);
    setMsg(null);
    setSaving(true);
    setSavingTarget("master");
    try {
      const created = await api.createExtracurricular(newEksName);
      setNewEksName("");
      setAddMasterModalOpen(false);
      if (!isDirty) setEksId(created.id);
      setMsg(`Ekstrakurikuler "${created.name}" ditambahkan.`);
      await loadAll();
      onRefresh();
    } catch (e) {
      setAddMasterModalErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
      setSavingTarget(null);
    }
  }

  async function handleDeleteMasterEkskul() {
    if (isLocked || !confirmDeleteEkskul?.id) return;
    const target = confirmDeleteEkskul;
    setDeletingEkskul(true);
    setErr(null);
    setMsg(null);
    try {
      await api.deleteExtracurricular(target.id);
      setMsg(`Jenis ekstrakurikuler "${target.name}" berhasil dihapus.`);
      setConfirmDeleteEkskul(null);
      await loadAll();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDeleteEkskul(null);
    } finally {
      setDeletingEkskul(false);
    }
  }

  async function handleSaveBatch(): Promise<boolean> {
    if (isLocked || !eksId) return false;
    setErr(null);
    setMsg(null);

    const missingPreds = draftRows.filter(
      (d) => !d.predicate && d.description.trim().length > 0
    );
    if (missingPreds.length > 0) {
      const names = missingPreds
        .slice(0, 3)
        .map((d) => d.student_name)
        .join(", ");
      const suffix = missingPreds.length > 3 ? ` (+${missingPreds.length - 3} lainnya)` : "";
      setErr(
        `Pilih predikat terlebih dahulu untuk siswa yang sudah diisi keterangannya: ${names}${suffix}.`
      );
      return false;
    }

    if (changedDraftRows.length === 0) {
      setMsg("Tidak ada perubahan nilai ekstrakurikuler untuk disimpan.");
      return true;
    }

    const upserts = changedDraftRows
      .filter((d) => d.predicate !== "")
      .map((d) => ({
        student_enrollment_id: d.student_enrollment_id,
        predicate: d.predicate,
        description: d.description,
      }));
    const deleteIds = changedDraftRows
      .filter((d) => d.predicate === "" && d.existing_id)
      .map((d) => d.existing_id as string);

    setSaving(true);
    setSavingTarget("score");
    try {
      const res = await api.saveStudentExtracurricularsBatch({
        academic_year_id: academicYearId,
        extracurricular_id: eksId,
        upserts,
        delete_ids: deleteIds,
      });
      const eksName = ekskuls.find((x) => x.id === eksId)?.name ?? "Ekstrakurikuler";
      const parts: string[] = [];
      if (res.saved > 0) parts.push(`${res.saved} nilai disimpan/diperbarui`);
      if (res.deleted > 0) parts.push(`${res.deleted} entri dihapus`);
      setMsg(`${eksName}: ${parts.join(", ") || "perubahan disimpan"}.`);
      await loadAll();
      onRefresh();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
      setSavingTarget(null);
    }
  }

  async function handleDeleteRow() {
    if (isLocked || !confirmDelete?.id) return;
    setDeleting(true);
    setErr(null);
    setMsg(null);
    try {
      await api.deleteStudentExtracurricular(confirmDelete.id);
      setMsg(`Nilai ekstrakurikuler ${confirmDelete.student_name} berhasil dihapus.`);
      setConfirmDelete(null);
      await loadAll();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Atur kelas Anda di Profil Guru & Kelas terlebih dahulu."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  const uniqueEkskulStudents = new Set(rows.map((r) => r.student_enrollment_id)).size;
  const activeEkskul = ekskuls.find((x) => x.id === eksId) ?? null;
  const filledInDraftCount = draftRows.filter((d) => Boolean(d.predicate)).length;
  const emptyInDraftCount = draftRows.length - filledInDraftCount;

  return (
    <div className="space-y-4 w-full">
      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Penambahan dan penghapusan jenis maupun nilai ekstrakurikuler"
        />
      )}
      <ActionLoadingBar
        active={saving || deleting || deletingEkskul}
        label={
          saving
            ? "Menyimpan data ekstrakurikuler..."
            : deletingEkskul
            ? "Menghapus jenis ekstrakurikuler..."
            : "Menghapus entri ekstrakurikuler..."
        }
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {students.length === 0 ? (
        <EmptyStateBanner
          title="Belum Ada Siswa di Kelas Aktif"
          description="Tambahkan peserta didik terlebih dahulu agar dapat mencatat kegiatan ekstrakurikuler."
          actionLabel="Buka Data Siswa"
          targetPage="students"
          onNavigate={onNavigate}
        />
      ) : (
        <>
          {ekskuls.length === 0 ? (
            <>
              <PageHeaderCard
                title="Jenis Ekstrakurikuler"
                icon={<Layers className="w-4 h-4 text-[#2DD4BF]" />}
                badges={
                  <span className="rounded-md bg-[#CCFBF1] border border-[#0F766E] px-2 py-0.5 text-[11px] font-bold text-[#0A0E16]">
                    0 Ekskul
                  </span>
                }
                actions={
                  <ActionButton
                    variant="primary"
                    disabled={isLocked || saving || deletingEkskul}
                    icon={<Plus className="w-3.5 h-3.5" />}
                    onClick={() => {
                      setAddMasterModalErr(null);
                      setAddMasterModalOpen(true);
                    }}
                    className="w-full sm:w-auto"
                  >
                    Tambah Ekskul
                  </ActionButton>
                }
              />
              <EmptyStateBanner
                tone="info"
                title="Belum Ada Jenis Ekstrakurikuler Terdaftar"
                description="Klik Tambah Ekskul untuk menambahkan jenis kegiatan ekstrakurikuler sekolah (misalnya Pramuka, Drumband, atau Pencak Silat)."
                actionLabel="+ Tambah Ekskul"
                onAction={() => {
                  setAddMasterModalErr(null);
                  setAddMasterModalOpen(true);
                }}
                actionDisabled={isLocked || saving || deletingEkskul}
              />
            </>
          ) : (
            <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3.5 sm:p-4 space-y-3">
              {/* 1 Bar Tunggal Seragam seperti Kokurikuler */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <select
                    disabled={saving || deletingEkskul}
                    value={eksId}
                    onChange={(e) => handleSelectEkskul(e.target.value)}
                    className="h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold w-full sm:w-auto sm:min-w-[220px]"
                  >
                    {ekskuls.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name} ({countByEkskul.get(ex.id) ?? 0}/{draftRows.length})
                      </option>
                    ))}
                  </select>
                  <span className="h-9 inline-flex items-center rounded-lg bg-[#CCFBF1] border border-[#0F766E] px-2.5 text-[11px] font-bold text-[#0A0E16] whitespace-nowrap">
                    {ekskuls.length} Ekskul
                  </span>
                  <span
                    className={`h-9 inline-flex items-center rounded-lg border px-2.5 text-[11px] font-bold whitespace-nowrap ${
                      draftRows.length > 0 && uniqueEkskulStudents >= draftRows.length
                        ? "bg-emerald-100 border-emerald-300 text-emerald-950"
                        : "bg-amber-100 border-amber-300 text-amber-950"
                    }`}
                  >
                    Terisi {uniqueEkskulStudents}/{draftRows.length} Siswa · {rows.length} entri
                  </span>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                  <ActionDropdown
                    label="Ekskul"
                    icon={<Layers className="w-3.5 h-3.5 text-[#0F766E]" />}
                    disabled={isLocked || saving || deletingEkskul}
                    menuWidthClass="w-56"
                    items={[
                      {
                        key: "add-ekskul",
                        label: "Tambah Jenis Ekskul",
                        icon: <Plus className="w-3.5 h-3.5 text-[#0F766E]" />,
                        disabled: isLocked || saving || deletingEkskul,
                        tone: "accent",
                        onClick: () => {
                          setAddMasterModalErr(null);
                          setAddMasterModalOpen(true);
                        },
                      },
                      ...(activeEkskul
                        ? [
                            { type: "divider" as const },
                            {
                              key: "delete-ekskul",
                              label: `Hapus "${activeEkskul.name}"`,
                              icon: <Trash2 className="w-3.5 h-3.5 text-rose-600" />,
                              disabled: isLocked || saving || deleting || deletingEkskul,
                              tone: "danger" as const,
                              onClick: () => setConfirmDeleteEkskul(activeEkskul),
                            },
                          ]
                        : []),
                    ]}
                  />

                  <ActionButton
                    variant="primary"
                    disabled={isLocked || !eksId || draftRows.length === 0}
                    loading={saving && savingTarget === "score"}
                    loadingText="Menyimpan..."
                    icon={<Save className="w-3.5 h-3.5" />}
                    onClick={handleSaveBatch}
                    className="flex-1 sm:flex-none"
                  >
                    {changedDraftRows.length > 0
                      ? `Simpan (${changedDraftRows.length})`
                      : "Simpan"}
                  </ActionButton>
                </div>
              </div>

              {/* Toolbar Isi Cepat Massal & Filter */}
              <div className="rounded-lg bg-wan-mist border border-wan-line p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-wan-ink">
                    Isi Cepat Massal ({activeEkskul?.name ?? "Ekstrakurikuler"})
                  </span>
                  <div className="h-8 inline-flex items-center rounded-md border border-wan-line bg-white p-0.5 text-[11px]">
                    {(
                      [
                        { id: "all", label: `Semua (${draftRows.length})` },
                        { id: "empty", label: `Belum Diisi (${emptyInDraftCount})` },
                        { id: "filled", label: `Sudah Diisi (${filledInDraftCount})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilterMode(tab.id)}
                        className={`h-full inline-flex items-center px-2.5 rounded font-semibold transition-colors ${
                          filterMode === tab.id
                            ? "bg-[#0F766E] text-white"
                            : "text-wan-slate hover:text-wan-ink"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-3">
                    <select
                      disabled={isLocked || saving}
                      value={bulkPredicate}
                      onChange={(e) => setBulkPredicate(e.target.value)}
                      className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold disabled:bg-slate-100"
                    >
                      {EKSKUL_PREDICATES.map((p) => (
                        <option key={p} value={p}>
                          Predikat: {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-5">
                    <input
                      disabled={isLocked || saving}
                      value={bulkDesc}
                      onChange={(e) => setBulkDesc(e.target.value)}
                      placeholder="Keterangan default (opsional, kosongkan bila tiap siswa berbeda)..."
                      className="w-full h-9 rounded-lg border border-wan-line bg-white px-3 text-xs disabled:bg-slate-100"
                    />
                  </div>
                  <div className="md:col-span-4 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={isLocked || saving || filteredDraftRows.length === 0}
                      onClick={() => handleApplyBulk("empty")}
                      className="flex-1 h-9 rounded-lg border border-[#0F766E] bg-white hover:bg-[#CCFBF1] text-[#0F766E] px-2.5 text-[11px] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Isi yang Kosong
                    </button>
                    <button
                      type="button"
                      disabled={isLocked || saving || filteredDraftRows.length === 0}
                      onClick={() => handleApplyBulk("all")}
                      className="flex-1 h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 text-wan-ink px-2.5 text-[11px] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Terapkan ke {filterMode === "all" ? "Semua" : "Tampil"}
                    </button>
                  </div>
                </div>
              </div>

              {filteredDraftRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-wan-line px-4 py-6 text-center text-xs text-wan-slate">
                  Tidak ada siswa pada filter{" "}
                  <strong>
                    {filterMode === "empty" ? "Belum Diisi" : filterMode === "filled" ? "Sudah Diisi" : "Semua"}
                  </strong>
                  .
                </div>
              ) : (
                <>
                  {/* Tampilan Kartu Mobile Batch Ekstrakurikuler */}
                  <div className="md:hidden divide-y divide-wan-line border border-wan-line rounded-lg overflow-hidden">
                    {filteredDraftRows.map((d, idx) => {
                      const rowDirty =
                        d.predicate !== d.existing_predicate ||
                        d.description.trim() !== d.existing_description.trim();
                      const missingPred = !d.predicate && d.description.trim().length > 0;
                      const willDelete = Boolean(d.existing_id) && d.predicate === "";
                      const others = otherEkskulsByEnr.get(d.student_enrollment_id) ?? [];
                      return (
                        <div
                          key={`me-draft-${d.student_enrollment_id}`}
                          className={`p-3.5 space-y-2.5 text-xs ${
                            rowDirty ? "bg-amber-50/40" : "bg-white"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-sm text-wan-ink">
                                {d.attendance_number ?? idx + 1}. {d.student_name}
                              </div>
                              {others.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {others.map((o) => (
                                    <span
                                      key={o.extracurricular_id}
                                      className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] text-wan-slate"
                                    >
                                      {o.extracurricular_name}: {o.predicate}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            {willDelete ? (
                              <span className="shrink-0 rounded bg-rose-100 text-rose-700 px-2 py-0.5 text-[10px] font-bold">
                                Akan dihapus
                              </span>
                            ) : rowDirty ? (
                              <span className="shrink-0 rounded bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                                Diubah
                              </span>
                            ) : null}
                          </div>

                          <div>
                            <label className="block font-semibold text-wan-slate mb-1">
                              Predikat
                            </label>
                            <select
                              disabled={isLocked || saving}
                              value={d.predicate}
                              onChange={(e) =>
                                updateDraftRow(d.student_enrollment_id, {
                                  predicate: e.target.value,
                                })
                              }
                              className={`w-full h-10 rounded-lg border px-2.5 bg-white font-medium disabled:bg-slate-100 disabled:text-slate-500 ${
                                missingPred
                                  ? "border-rose-400 bg-rose-50"
                                  : "border-wan-line"
                              }`}
                            >
                              <option value="">-- Tidak ikut / Kosong --</option>
                              {EKSKUL_PREDICATES.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block font-semibold text-wan-slate mb-1">
                              Keterangan Keaktifan
                            </label>
                            <div className="flex gap-1.5">
                              <input
                                disabled={isLocked || saving}
                                value={d.description}
                                onChange={(e) =>
                                  updateDraftRow(d.student_enrollment_id, {
                                    description: e.target.value,
                                  })
                                }
                                placeholder="Keterangan keaktifan siswa..."
                                className="flex-1 h-10 rounded-lg border border-slate-300 bg-white px-2.5 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                              />
                              {(d.predicate || d.description) && (
                                <button
                                  type="button"
                                  disabled={isLocked || saving}
                                  onClick={() =>
                                    updateDraftRow(d.student_enrollment_id, {
                                      predicate: "",
                                      description: "",
                                    })
                                  }
                                  className="h-10 px-2.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 font-semibold disabled:opacity-50"
                                  title="Kosongkan baris siswa ini"
                                >
                                  Kosongkan
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tampilan Tabel Desktop Batch Ekstrakurikuler */}
                  <div className="hidden md:block overflow-x-auto border border-wan-line rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
                        <tr>
                          <th className="px-3 py-2.5 text-center w-12">No</th>
                          <th className="px-3 py-2.5 text-left min-w-[200px]">Nama Siswa</th>
                          <th className="px-3 py-2.5 text-left w-48">Predikat</th>
                          <th className="px-3 py-2.5 text-left">Keterangan Keaktifan</th>
                          <th className="px-3 py-2.5 text-right w-24">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-wan-line">
                        {filteredDraftRows.map((d, idx) => {
                          const rowDirty =
                            d.predicate !== d.existing_predicate ||
                            d.description.trim() !== d.existing_description.trim();
                          const missingPred = !d.predicate && d.description.trim().length > 0;
                          const willDelete = Boolean(d.existing_id) && d.predicate === "";
                          const others = otherEkskulsByEnr.get(d.student_enrollment_id) ?? [];
                          return (
                            <tr
                              key={d.student_enrollment_id}
                              className={rowDirty ? "bg-amber-50/40" : "bg-white"}
                            >
                              <td className="px-3 py-2 text-center font-mono text-wan-slate">
                                {d.attendance_number ?? idx + 1}
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-wan-ink">
                                    {d.student_name}
                                  </span>
                                  {willDelete ? (
                                    <span className="rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10px] font-bold">
                                      Akan dihapus
                                    </span>
                                  ) : rowDirty ? (
                                    <span className="rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[10px] font-bold">
                                      Diubah
                                    </span>
                                  ) : null}
                                </div>
                                {others.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {others.map((o) => (
                                      <span
                                        key={o.extracurricular_id}
                                        className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] text-wan-slate"
                                      >
                                        {o.extracurricular_name}: {o.predicate}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <select
                                  disabled={isLocked || saving}
                                  value={d.predicate}
                                  onChange={(e) =>
                                    updateDraftRow(d.student_enrollment_id, {
                                      predicate: e.target.value,
                                    })
                                  }
                                  className={`w-full h-9 rounded border px-2 bg-white font-medium disabled:bg-slate-100 disabled:text-slate-500 ${
                                    missingPred
                                      ? "border-rose-400 bg-rose-50"
                                      : d.predicate
                                      ? "border-[#0F766E]/40"
                                      : "border-wan-line text-wan-slate"
                                  }`}
                                >
                                  <option value="">-- Tidak ikut --</option>
                                  {EKSKUL_PREDICATES.map((p) => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  disabled={isLocked || saving}
                                  value={d.description}
                                  onChange={(e) =>
                                    updateDraftRow(d.student_enrollment_id, {
                                      description: e.target.value,
                                    })
                                  }
                                  placeholder="Keterangan keaktifan siswa dalam ekstrakurikuler..."
                                  className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                                />
                              </td>
                              <td className="px-3 py-2 text-right">
                                {(d.predicate || d.description) && (
                                  <button
                                    type="button"
                                    disabled={isLocked || saving}
                                    onClick={() =>
                                      updateDraftRow(d.student_enrollment_id, {
                                        predicate: "",
                                        description: "",
                                      })
                                    }
                                    className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 disabled:opacity-50"
                                    title="Kosongkan nilai ekstrakurikuler siswa ini"
                                  >
                                    Kosongkan
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Rekap Seluruh Nilai Ekstrakurikuler Tersimpan di Kelas */}
          <div className="bg-white rounded-lg border border-wan-line overflow-hidden">
            <div className="px-4 py-3 border-b border-wan-line bg-wan-mist flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-xs sm:text-sm text-wan-ink">
                Rekap Nilai Ekstrakurikuler Tersimpan ({rows.length} entri)
              </h3>
              <span className="text-[11px] text-wan-slate">
                Menampilkan seluruh ekstrakurikuler yang telah tersimpan untuk siswa {activeClass.name}
              </span>
            </div>
            {rows.length === 0 ? (
              <div className="p-4">
                <EmptyStateBanner
                  tone="info"
                  title="Belum Ada Nilai Ekstrakurikuler Tercatat"
                  description="Pilih jenis ekstrakurikuler di atas, isi predikat dan keterangan siswa secara massal, lalu klik Simpan."
                />
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-wan-line">
                  {rows.map((r) => (
                    <div
                      key={`me-${r.id ?? `${r.student_enrollment_id}-${r.extracurricular_id}`}`}
                      className="p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-wan-ink">{r.student_name}</div>
                          <div className="text-wan-slate mt-0.5">{r.extracurricular_name}</div>
                        </div>
                        <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-[#CCFBF1] text-[#0F766E] font-bold">
                          {r.predicate}
                        </span>
                      </div>
                      <p className="text-wan-slate leading-relaxed">{r.description || "-"}</p>
                      {r.id && (
                        <button
                          type="button"
                          disabled={isLocked || deleting || saving}
                          onClick={() => setConfirmDelete(r)}
                          className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus Nilai Ekstrakurikuler
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs min-w-[540px]">
                    <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
                      <tr>
                        <th className="px-4 py-3 text-left">Siswa</th>
                        <th className="px-4 py-3 text-left">Ekstrakurikuler</th>
                        <th className="px-4 py-3 text-left">Predikat</th>
                        <th className="px-4 py-3 text-left">Keterangan</th>
                        <th className="px-4 py-3 text-right">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-wan-line">
                      {rows.map((r) => (
                        <tr key={r.id ?? `${r.student_enrollment_id}-${r.extracurricular_id}`}>
                          <td className="px-4 py-3 font-semibold text-wan-ink">{r.student_name}</td>
                          <td className="px-4 py-3">{r.extracurricular_name}</td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-full bg-[#CCFBF1] text-[#0F766E] font-semibold">
                              {r.predicate}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-wan-slate">{r.description || "-"}</td>
                          <td className="px-4 py-3 text-right">
                            {r.id && (
                              <button
                                type="button"
                                disabled={isLocked || deleting || saving}
                                onClick={() => setConfirmDelete(r)}
                                className="p-1.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                                title="Hapus nilai ekstrakurikuler"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {isDirty && !isLocked && draftRows.length > 0 && (
        <div className="sticky bottom-2 z-20 rounded-lg border-2 border-amber-400 bg-[#0A0E16] text-[#E8EEF4] px-3.5 sm:px-4 py-2.5 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <span className="font-bold flex items-center gap-2 text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Ada {changedDraftRows.length} perubahan nilai ekstrakurikuler yang belum disimpan.
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveBatch}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold transition-colors disabled:bg-slate-400"
          >
            {saving && savingTarget === "score" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saving && savingTarget === "score" ? "Menyimpan..." : "Simpan Nilai Ekstrakurikuler"}</span>
          </button>
        </div>
      )}

      <ModalDialog
        open={addMasterModalOpen}
        title="Tambah Jenis Ekstrakurikuler"
        subtitle="Tambahkan jenis kegiatan ekstrakurikuler baru untuk sekolah"
        maxWidthClass="max-w-md"
        busy={saving && savingTarget === "master"}
        onClose={() => {
          setAddMasterModalOpen(false);
          setAddMasterModalErr(null);
        }}
      >
        <form onSubmit={handleAddMasterEkskul} className="space-y-4 text-xs">
          {addMasterModalErr && (
            <AlertBanner
              tone="error"
              message={addMasterModalErr}
              onClose={() => setAddMasterModalErr(null)}
            />
          )}
          <div>
            <label className="block font-semibold text-wan-ink mb-1">
              Nama Jenis Ekstrakurikuler
            </label>
            <input
              disabled={isLocked || (saving && savingTarget === "master")}
              value={newEksName}
              onChange={(e) => setNewEksName(e.target.value)}
              placeholder="Misalnya: Tari / Pencak Silat / Pramuka"
              className="w-full h-10 rounded-lg border border-wan-line px-3 disabled:bg-slate-100 disabled:text-slate-500"
              autoFocus
              required
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-wan-line">
            <button
              type="button"
              disabled={saving && savingTarget === "master"}
              onClick={() => {
                setAddMasterModalOpen(false);
                setAddMasterModalErr(null);
              }}
              className="h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 px-4 font-semibold text-wan-ink disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLocked || (saving && savingTarget === "master") || !newEksName.trim()}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {saving && savingTarget === "master" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{saving && savingTarget === "master" ? "Menyimpan..." : "Simpan Jenis Ekskul"}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(pendingEksId)}
        title="Perubahan Nilai Ekstrakurikuler Belum Disimpan"
        message="Anda telah mengubah nilai ekstrakurikuler pada jenis saat ini tetapi belum menyimpannya. Pilih tindakan sebelum berpindah jenis ekstrakurikuler:"
        details={[
          "Simpan & Pindah: menyimpan seluruh perubahan saat ini lalu membuka jenis ekstrakurikuler tujuan.",
          "Buang Perubahan: mengabaikan perubahan yang belum disimpan dan langsung berpindah.",
        ]}
        confirmLabel="Simpan & Pindah"
        altLabel="Buang Perubahan"
        altTone="danger"
        tone="warning"
        busy={saving}
        onConfirm={async () => {
          const nextId = pendingEksId;
          const ok = await handleSaveBatch();
          setPendingEksId(null);
          if (ok && nextId) setEksId(nextId);
        }}
        onAlt={() => {
          const nextId = pendingEksId;
          setPendingEksId(null);
          if (nextId) setEksId(nextId);
        }}
        onCancel={() => setPendingEksId(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteEkskul)}
        title="Hapus Jenis Ekstrakurikuler"
        message={`Yakin ingin menghapus jenis ekstrakurikuler "${confirmDeleteEkskul?.name ?? ""}"?`}
        details={[
          `Terdapat ${
            confirmDeleteEkskul ? countByEkskul.get(confirmDeleteEkskul.id) ?? 0 : 0
          } entri nilai siswa di kelas ini untuk ekstrakurikuler tersebut.`,
          "Jenis ekstrakurikuler dan seluruh entri nilai siswa yang memakainya (pada semester yang tidak terkunci) akan ikut terhapus permanen.",
        ]}
        confirmLabel="Ya, Hapus Jenis"
        tone="danger"
        busy={deletingEkskul}
        onConfirm={handleDeleteMasterEkskul}
        onCancel={() => setConfirmDeleteEkskul(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Hapus Nilai Ekstrakurikuler"
        message={`Hapus catatan ekstrakurikuler "${confirmDelete?.extracurricular_name ?? ""}" milik ${confirmDelete?.student_name ?? ""}?`}
        details={[
          "Data predikat dan keterangan ekstrakurikuler tersebut akan dihapus dari Rapor PDF & lampiran Ekspor E-Raport Dapodik semester ini.",
        ]}
        confirmLabel="Ya, Hapus"
        tone="danger"
        busy={deleting}
        onConfirm={handleDeleteRow}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

export function KehadiranNotesPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
  onRefresh,
  onDirtyChange,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
  onRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const isLocked = Boolean(activeYear?.is_final_locked);
  const [rows, setRows] = useState<AttendanceAndNoteRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [isDirty, setIsDirty] = useState(false);
  const classId = activeClass?.id ?? "";
  const isSemester2 = activeYear?.semester === 2;
  const rawGradeLabel = activeClass?.grade_label ?? "";
  const gradeNum = (() => {
    const digit = Number(rawGradeLabel.match(/\d+/)?.[0] ?? 0);
    if (digit >= 1 && digit <= 6) return digit;
    if (/\bVI\b/i.test(rawGradeLabel)) return 6;
    if (/\bV\b/i.test(rawGradeLabel)) return 5;
    if (/\bIV\b/i.test(rawGradeLabel)) return 4;
    if (/\bIII\b/i.test(rawGradeLabel)) return 3;
    if (/\bII\b/i.test(rawGradeLabel)) return 2;
    if (/\bI\b/i.test(rawGradeLabel)) return 1;
    return activeClass?.grade_level_id && activeClass.grade_level_id >= 1 && activeClass.grade_level_id <= 6
      ? activeClass.grade_level_id
      : 0;
  })();
  const isGrade6 = gradeNum === 6;
  const defaultNextGradeLabel =
    gradeNum >= 1 && gradeNum < 6 ? `Kelas ${gradeNum + 1}` : "";
  const loadSeqRef = useRef(0);
  const [loadingAtt, setLoadingAtt] = useState(false);

  function parseNonNegativeInt(raw: string): number {
    const digits = raw.replace(/[^0-9]/g, "");
    if (!digits) return 0;
    const n = Number(digits);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(366, Math.floor(n));
  }

  function handlePromotionChange(rowIdx: number, nextStatusRaw: string) {
    const nextStatus = nextStatusRaw || null;
    setIsDirty(true);
    setRows((prev) =>
      prev.map((x, idx) => {
        if (idx !== rowIdx) return x;
        const nextLabel =
          nextStatus === "NAIK_KELAS"
            ? x.next_grade_label?.trim() || defaultNextGradeLabel || null
            : null;
        return {
          ...x,
          promotion_status: nextStatus,
          next_grade_label: nextLabel,
        };
      })
    );
  }

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    const seq = ++loadSeqRef.current;
    setRows([]);
    setIsDirty(false);
    if (classId) {
      setLoadingAtt(true);
      api
        .listAttendanceAndNotes(classId, "AKHIR_SEMESTER")
        .then((list) => {
          if (seq !== loadSeqRef.current) return;
          setRows(list);
          setIsDirty(false);
        })
        .catch((e) => {
          if (seq === loadSeqRef.current) {
            setRows([]);
            setErr(e instanceof Error ? e.message : String(e));
          }
        })
        .finally(() => {
          if (seq === loadSeqRef.current) setLoadingAtt(false);
        });
    } else {
      setLoadingAtt(false);
    }
  }, [classId, academicYearId]);

  async function handleSave() {
    if (rows.length === 0 || isLocked) return;
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      await api.saveAttendanceAndNotes(academicYearId, "AKHIR_SEMESTER", rows);
      setIsDirty(false);
      setMsg("Ketidakhadiran & catatan wali kelas berhasil disimpan.");
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Atur kelas Anda di Profil Guru & Kelas terlebih dahulu."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  const filledNotesCount = rows.filter((r) => (r.teacher_note ?? "").trim().length > 0).length;

  return (
    <div className="space-y-3 w-full">
      <PageHeaderCard
        title="Kehadiran & Catatan"
        badges={
          rows.length > 0 ? (
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                filledNotesCount >= rows.length
                  ? "bg-emerald-100 border-emerald-300 text-emerald-950"
                  : "bg-amber-100 border-amber-300 text-amber-950"
              }`}
            >
              Catatan {filledNotesCount}/{rows.length} {filledNotesCount >= rows.length ? "✓" : ""}
            </span>
          ) : undefined
        }
        actions={
          <ActionButton
            variant="primary"
            size="sm"
            disabled={isLocked || loadingAtt || rows.length === 0}
            loading={saving}
            loadingText="Menyimpan..."
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={handleSave}
            className="w-full sm:w-auto"
          >
            Simpan
          </ActionButton>
        }
      />

      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Kehadiran, catatan wali kelas, dan status kenaikan kelas"
        />
      )}

      {activeYear && (
        <div className="rounded-lg bg-[#CCFBF1] border border-[#2DD4BF] px-3.5 py-2 text-[11px] text-[#0A0E16]">
          <strong>Info Semester {activeYear.semester}:</strong>{" "}
          {activeYear.semester === 1
            ? "Pada Semester 1 (Ganjil), rapor hanya mencetak ketidakhadiran & catatan wali kelas (keputusan kenaikan kelas/kelulusan hanya aktif pada Semester 2)."
            : isGrade6
            ? "Pada Semester 2 (Genap) Kelas 6, pilih status Kelulusan (Lulus / Tidak Lulus) yang akan tercetak pada bagian Keputusan Akhir Rapor PDF & Buku Induk."
            : "Pada Semester 2 (Genap), pilih Status Kenaikan Kelas (Naik Kelas / Tinggal Kelas) dan kelas tujuan yang akan tercetak pada Rapor PDF & Buku Induk."}
        </div>
      )}

      <ActionLoadingBar
        active={saving}
        label="Menyimpan data kehadiran, catatan wali kelas, dan kenaikan kelas..."
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {rows.length === 0 ? (
        <EmptyStateBanner
          title="Belum Ada Siswa Terdaftar di Kelas Aktif"
          description="Tambahkan peserta didik terlebih dahulu di menu Data Siswa untuk mengisi kehadiran dan catatan rapor."
          actionLabel="Buka Data Siswa"
          targetPage="students"
          onNavigate={onNavigate}
        />
      ) : (
        <>
          {/* Tampilan Kartu Mobile Kehadiran & Catatan */}
          <div className="md:hidden space-y-3">
            {rows.map((r, i) => (
              <div
                key={`mk-${r.student_enrollment_id}`}
                className="bg-white rounded-lg border border-wan-line p-3.5 space-y-3 text-xs"
              >
                <div className="font-bold text-sm text-wan-ink pb-2 border-b border-wan-line">
                  {r.attendance_number ?? i + 1}. {r.student_name}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { field: "sick_days", label: "Sakit" },
                      { field: "permission_days", label: "Izin" },
                      { field: "absent_days", label: "Alpa" },
                    ] as const
                  ).map((item) => (
                    <div key={item.field}>
                      <label className="block font-semibold text-wan-slate mb-1 text-center">
                        {item.label}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={366}
                        step={1}
                        disabled={isLocked}
                        value={r[item.field]}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          const parsed = parseNonNegativeInt(e.target.value);
                          setIsDirty(true);
                          setRows((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, [item.field]: parsed } : x
                            )
                          );
                        }}
                        className="w-full h-10 rounded-lg border border-wan-line px-2 text-center font-mono font-bold disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                  ))}
                </div>
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">
                    Catatan Wali Kelas
                  </label>
                  <textarea
                    rows={2}
                    disabled={isLocked}
                    value={r.teacher_note ?? ""}
                    placeholder="Pertahankan semangat belajarnya..."
                    onChange={(e) => {
                      setIsDirty(true);
                      setRows((prev) =>
                        prev.map((x, idx) =>
                          idx === i ? { ...x, teacher_note: e.target.value } : x
                        )
                      );
                    }}
                    className={`w-full rounded-lg border px-2.5 py-2 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 ${
                      !(r.teacher_note ?? "").trim()
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-300 bg-white"
                    }`}
                  />
                </div>
                {isSemester2 && (
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-wan-slate">
                      {isGrade6 ? "Status Kelulusan" : "Status Kenaikan Kelas"}
                    </label>
                    <select
                      disabled={isLocked}
                      value={r.promotion_status ?? ""}
                      onChange={(e) => handlePromotionChange(i, e.target.value)}
                      className={`w-full h-10 rounded-lg border px-2.5 disabled:bg-slate-100 disabled:text-slate-500 ${
                        !(r.promotion_status ?? "").trim()
                          ? "border-amber-300 bg-amber-50/40"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      <option value="">-- Pilih Keputusan --</option>
                      {isGrade6 ? (
                        <>
                          <option value="LULUS">Lulus</option>
                          <option value="TIDAK_LULUS">Tidak Lulus</option>
                          {r.promotion_status &&
                            r.promotion_status !== "LULUS" &&
                            r.promotion_status !== "TIDAK_LULUS" && (
                              <option value={r.promotion_status}>
                                {r.promotion_status.replace(/_/g, " ")}
                              </option>
                            )}
                        </>
                      ) : (
                        <>
                          <option value="NAIK_KELAS">Naik Kelas</option>
                          <option value="TINGGAL_KELAS">Tinggal Kelas</option>
                          {r.promotion_status &&
                            r.promotion_status !== "NAIK_KELAS" &&
                            r.promotion_status !== "TINGGAL_KELAS" && (
                              <option value={r.promotion_status}>
                                {r.promotion_status.replace(/_/g, " ")}
                              </option>
                            )}
                        </>
                      )}
                    </select>
                    {r.promotion_status === "NAIK_KELAS" && (
                      <input
                        disabled={isLocked}
                        value={r.next_grade_label ?? ""}
                        onChange={(e) => {
                          setIsDirty(true);
                          setRows((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, next_grade_label: e.target.value } : x
                            )
                          );
                        }}
                        placeholder={defaultNextGradeLabel || "Contoh: Kelas 5"}
                        className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Tampilan Tabel Desktop Kehadiran & Catatan */}
          <div className="hidden md:block bg-white rounded border border-wan-line overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
              <tr>
                <th className="px-3 py-3 text-left min-w-[180px]">Nama Siswa</th>
                <th className="px-3 py-3 text-center w-20">Sakit</th>
                <th className="px-3 py-3 text-center w-20">Izin</th>
                <th className="px-3 py-3 text-center w-20">Alpa</th>
                <th className="px-3 py-3 text-left min-w-[280px]">Catatan Wali Kelas</th>
                {isSemester2 && (
                  <th className="px-3 py-3 text-left w-48">
                    {isGrade6 ? "Status Kelulusan" : "Status Kenaikan"}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-wan-line">
              {rows.map((r, i) => (
                <tr key={r.student_enrollment_id} className="align-top hover:bg-wan-mist">
                  <td className="px-3 py-2.5 font-semibold text-wan-ink">
                    {r.attendance_number ? `${r.attendance_number}. ` : ""}
                    {r.student_name}
                  </td>
                  {(["sick_days", "permission_days", "absent_days"] as const).map((field) => (
                    <td key={field} className="px-3 py-2.5 text-center">
                      <input
                        type="number"
                        min={0}
                        max={366}
                        step={1}
                        disabled={isLocked}
                        value={r[field]}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          const parsed = parseNonNegativeInt(e.target.value);
                          setIsDirty(true);
                          setRows((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, [field]: parsed } : x
                            )
                          );
                        }}
                        className="w-16 h-9 rounded border border-wan-line px-2 text-center font-mono disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </td>
                  ))}
                  <td className="px-3 py-2.5">
                    <textarea
                      rows={2}
                      disabled={isLocked}
                      value={r.teacher_note ?? ""}
                      placeholder="Pertahankan semangat belajarnya..."
                      onChange={(e) => {
                        setIsDirty(true);
                        setRows((prev) =>
                          prev.map((x, idx) =>
                            idx === i ? { ...x, teacher_note: e.target.value } : x
                          )
                        );
                      }}
                      className={`w-full rounded border px-2.5 py-1.5 leading-snug focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 ${
                        !(r.teacher_note ?? "").trim()
                          ? "border-amber-300 bg-amber-50/40"
                          : "border-slate-300 bg-white"
                      }`}
                    />
                  </td>
                  {isSemester2 && (
                    <td className="px-3 py-2.5 space-y-1.5">
                      <select
                        disabled={isLocked}
                        value={r.promotion_status ?? ""}
                        onChange={(e) => handlePromotionChange(i, e.target.value)}
                        className={`w-full h-9 rounded border px-2 disabled:bg-slate-100 disabled:text-slate-500 ${
                          !(r.promotion_status ?? "").trim()
                            ? "border-amber-300 bg-amber-50/40"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        <option value="">-- Pilih Keputusan --</option>
                        {isGrade6 ? (
                          <>
                            <option value="LULUS">Lulus</option>
                            <option value="TIDAK_LULUS">Tidak Lulus</option>
                            {r.promotion_status &&
                              r.promotion_status !== "LULUS" &&
                              r.promotion_status !== "TIDAK_LULUS" && (
                                <option value={r.promotion_status}>
                                  {r.promotion_status.replace(/_/g, " ")}
                                </option>
                              )}
                          </>
                        ) : (
                          <>
                            <option value="NAIK_KELAS">Naik Kelas</option>
                            <option value="TINGGAL_KELAS">Tinggal Kelas</option>
                            {r.promotion_status &&
                              r.promotion_status !== "NAIK_KELAS" &&
                              r.promotion_status !== "TINGGAL_KELAS" && (
                                <option value={r.promotion_status}>
                                  {r.promotion_status.replace(/_/g, " ")}
                                </option>
                              )}
                          </>
                        )}
                      </select>
                      {r.promotion_status === "NAIK_KELAS" && (
                        <input
                          disabled={isLocked}
                          value={r.next_grade_label ?? ""}
                          onChange={(e) => {
                            setIsDirty(true);
                            setRows((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, next_grade_label: e.target.value } : x
                              )
                            );
                          }}
                          placeholder={defaultNextGradeLabel || "Contoh: Kelas 5"}
                          className="w-full h-8 rounded border border-slate-300 bg-white px-2 text-[11px] disabled:bg-slate-100 disabled:text-slate-500"
                        />
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}

      {isDirty && !isLocked && rows.length > 0 && (
        <div className="sticky bottom-2 z-20 rounded-lg border-2 border-amber-400 bg-[#0A0E16] text-[#E8EEF4] px-3.5 sm:px-4 py-2.5 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <span className="font-bold flex items-center gap-2 text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Ada perubahan kehadiran/catatan wali kelas yang belum disimpan.
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold transition-colors disabled:bg-slate-400"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? "Menyimpan..." : "Simpan Kehadiran & Catatan"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
