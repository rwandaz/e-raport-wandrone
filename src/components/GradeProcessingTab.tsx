import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../api/webApi";
import {
  AssessmentCategory,
  AssessmentColumn,
  AcademicYear,
  CalculationMode,
  ClassGroup,
  ExcelImportResult,
  GradeWeightConfig,
  GradebookImportPreviewData,
  GradebookImportPreviewRow,
  GradebookStudentRow,
  PageId,
  School,
  Subject,
  TujuanPembelajaran,
} from "../types";
import {
  computeGradebookRow,
  computeKktpOptimalCutoff,
  createDefaultGradeWeightConfig,
} from "../utils/gradeProcessing";
import { ActionDropdown } from "./ActionDropdown";
import { AlertBanner } from "./AlertBanner";
import { ConfirmDialog } from "./ConfirmDialog";
import { EmptyStateBanner } from "./EmptyStateBanner";
import { GradebookImportPreviewModal } from "./GradebookImportPreviewModal";
import { GradebookPrintView } from "./GradebookPrintView";
import { ActionButton } from "./LoadingButton";
import { ActionLoadingBar } from "./LoadingScreen";
import { LockBanner } from "./LockBanner";
import { ModalDialog } from "./ModalDialog";
import { WanTooltip } from "./WanTooltip";

export interface GradeProcessingTabHandle {
  saveAll: () => Promise<boolean>;
  discardChanges: () => void;
}

export interface AppliedFinalGradePayload {
  student_enrollment_id: string;
  final_score: number | null;
  optimal_tp_ids: string[];
  improvement_tp_ids: string[];
}

interface ConfirmState {
  tone: "danger" | "warning" | "primary";
  title: string;
  message: string;
  details: string[];
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

export const GradeProcessingTab = forwardRef<
  GradeProcessingTabHandle,
  {
    academicYearId: string;
    activeClass: ClassGroup;
    activeYear?: AcademicYear | null;
    subjects: Subject[];
    subjectId: string;
    subjectProgress: Record<string, number>;
    totalStudentCount: number;
    onSelectSubject: (nextId: string) => void;
    onApplyToFinal: (items: AppliedFinalGradePayload[]) => void;
    onRequireMinOneRChange?: (nextVal: boolean) => void;
    onDirtyChange: (dirty: boolean) => void;
    onNavigate: (page: PageId) => void;
    tabSwitcher?: ReactNode;
  }
>(function GradeProcessingTab(
  {
    academicYearId,
    activeClass,
    activeYear,
    subjects,
    subjectId,
    subjectProgress,
    totalStudentCount,
    onSelectSubject,
    onApplyToFinal,
    onRequireMinOneRChange,
    onDirtyChange,
    onNavigate,
    tabSwitcher,
  },
  ref
) {
  const classId = activeClass.id;
  const isLocked = Boolean(activeYear?.is_final_locked);
  const loadSeqRef = useRef(0);

  const [school, setSchool] = useState<School | null>(null);
  const [config, setConfig] = useState<GradeWeightConfig>(() =>
    createDefaultGradeWeightConfig(academicYearId, classId, subjectId)
  );
  const [assessments, setAssessments] = useState<AssessmentColumn[]>([]);
  const [rows, setRows] = useState<GradebookStudentRow[]>([]);
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [showAllSemTps, setShowAllSemTps] = useState(false);
  const [activeKktpKnob, setActiveKktpKnob] = useState<"low" | "high">("high");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyExcel, setBusyExcel] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [importRes, setImportRes] = useState<ExcelImportResult | null>(null);
  const [gbImportPreview, setGbImportPreview] = useState<GradebookImportPreviewData | null>(null);
  const [gbImportSaving, setGbImportSaving] = useState(false);

  // Print preview state
  const [showPrint, setShowPrint] = useState(false);
  const [printIncFormatif, setPrintIncFormatif] = useState(false);

  // Add assessment column modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCategory, setNewCategory] = useState<AssessmentCategory>("SUMATIF_TP");
  const [newTpId, setNewTpId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState("");
  const [creatingCol, setCreatingCol] = useState(false);

  // Confirmation dialog state
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    onDirtyChange(isDirty);
    return () => onDirtyChange(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    api
      .getSchoolProfile()
      .then((s) => setSchool(s))
      .catch(() => setSchool(null));
  }, []);

  const displayedTps = useMemo(() => {
    if (showAllSemTps || !activeYear?.semester) return tps;
    return tps.filter((t) => t.target_semester === activeYear.semester);
  }, [tps, showAllSemTps, activeYear?.semester]);

  const otherSemTpCount = useMemo(() => {
    if (!activeYear?.semester) return 0;
    return tps.filter((t) => t.target_semester !== activeYear.semester).length;
  }, [tps, activeYear?.semester]);

  const tpMap = useMemo(() => new Map(tps.map((t) => [t.id, t])), [tps]);
  const validTpIds = useMemo(() => new Set(tps.map((t) => t.id)), [tps]);
  const mirroredSlmIds = useMemo(() => {
    const primaryIds = new Set<string>();
    const seenTpIds = new Set<string>();
    for (const col of assessments) {
      if (col.category === "SUMATIF_TP" && col.tp_id && !seenTpIds.has(col.tp_id)) {
        seenTpIds.add(col.tp_id);
        primaryIds.add(col.id);
      }
    }
    return primaryIds;
  }, [assessments]);

  const loadGradebook = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setErr(null);
    if (!classId || !subjectId) {
      setAssessments([]);
      setRows([]);
      setTps([]);
      setIsDirty(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setAssessments([]);
    setRows([]);
    setTps([]);
    setDraftScores({});
    setIsDirty(false);
    try {
      let gb = await api.getGradebookData(
        academicYearId,
        classId,
        subjectId,
        activeClass.grade_level_id
      );
      if (seq !== loadSeqRef.current) return;

      // Mirror otomatis kolom SLM dari daftar TP semester aktif (+ SAS jika buku nilai masih kosong)
      if (!isLocked && gb.tps.length > 0) {
        const activeSemTps = activeYear?.semester
          ? gb.tps.filter((t) => t.target_semester === activeYear.semester)
          : gb.tps;
        const existingTpIds = new Set(
          gb.assessments
            .filter((a) => a.category === "SUMATIF_TP" && a.tp_id)
            .map((a) => a.tp_id!)
        );
        const missingTps = activeSemTps.filter((t) => !existingTpIds.has(t.id));
        if (missingTps.length > 0) {
          const created = await api.generateAssessmentColumnsFromTps(
            academicYearId,
            classId,
            subjectId,
            missingTps,
            gb.assessments.length === 0
          );
          if (seq !== loadSeqRef.current) return;
          if (created > 0) {
            gb = await api.getGradebookData(
              academicYearId,
              classId,
              subjectId,
              activeClass.grade_level_id
            );
            if (seq !== loadSeqRef.current) return;
            setMsg(`${created} kolom penilaian otomatis tersinkron dari daftar TP Anda.`);
          }
        }
      }

      setConfig(gb.config);
      onRequireMinOneRChange?.(gb.config.require_min_one_r !== false);
      setAssessments(gb.assessments);
      setRows(gb.rows);
      setTps(gb.tps);
      setDraftScores({});
      setIsDirty(false);
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setAssessments([]);
        setRows([]);
        setTps([]);
        setDraftScores({});
        setErr(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [academicYearId, activeClass.grade_level_id, activeYear?.semester, classId, isLocked, subjectId]);

  useEffect(() => {
    setShowPrint(false);
    loadGradebook();
  }, [loadGradebook]);

  const [draftScores, setDraftScores] = useState<Record<string, string>>({});

  function parseRawScore(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
  }

  function updateScore(rowIdx: number, colId: string, rawVal: string) {
    if (isLocked) return;
    const key = `${rowIdx}:${colId}`;
    // Izinkan format angka desimal sementara seperti "85." atau "85," saat mengetik
    if (!/^[0-9]*[.,]?[0-9]{0,2}$/.test(rawVal.trim())) {
      return;
    }
    setDraftScores((prev) => ({ ...prev, [key]: rawVal }));
    const parsed = parseRawScore(rawVal);
    setRows((prev) =>
      prev.map((r, i) =>
        i === rowIdx ? { ...r, scores: { ...r.scores, [colId]: parsed } } : r
      )
    );
    setIsDirty(true);
  }

  function commitScoreBlur(rowIdx: number, colId: string) {
    const key = `${rowIdx}:${colId}`;
    setDraftScores((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function updateConfigPatch(patch: Partial<GradeWeightConfig>) {
    if (isLocked) return;
    setConfig((prev) => ({ ...prev, ...patch }));
    if (patch.require_min_one_r !== undefined) {
      onRequireMinOneRChange?.(patch.require_min_one_r);
    }
    setIsDirty(true);
  }

  const saveAll = useCallback(async (): Promise<boolean> => {
    if (!classId || !subjectId || isLocked) return false;
    const wSum =
      (Number(config.weight_slm) || 0) +
      (Number(config.weight_sts) || 0) +
      (Number(config.weight_sas) || 0);
    if (config.calculation_mode === "WEIGHTED_COMPONENTS" && wSum <= 0) {
      setErr("Total bobot (SLM + STS + SAS) pada mode Pembobotan tidak boleh 0%.");
      return false;
    }
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      const savedCfg = await api.saveGradeWeightConfig({
        ...config,
        academic_year_id: academicYearId,
        class_group_id: classId,
        subject_id: subjectId,
      });
      setConfig(savedCfg);

      const entries: {
        assessment_id: string;
        student_enrollment_id: string;
        score: number | null;
      }[] = [];
      for (const r of rows) {
        for (const col of assessments) {
          entries.push({
            assessment_id: col.id,
            student_enrollment_id: r.student_enrollment_id,
            score: r.scores[col.id] ?? null,
          });
        }
      }
      if (entries.length > 0) {
        await api.saveAssessmentScores(academicYearId, entries);
      }
      setIsDirty(false);
      setMsg("Buku nilai sumatif dan pengaturan rumus berhasil disimpan.");
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
    }
  }, [academicYearId, assessments, classId, config, isLocked, rows, subjectId]);

  useImperativeHandle(
    ref,
    () => ({
      saveAll,
      discardChanges: () => {
        setIsDirty(false);
        void loadGradebook();
      },
    }),
    [saveAll, loadGradebook]
  );

  async function handleCreateColumn() {
    if (isLocked) return;
    setCreatingCol(true);
    setErr(null);
    try {
      if (isDirty) {
        const savedOk = await saveAll();
        if (!savedOk) return;
      }
      const autoTitle =
        newTitle.trim() ||
        (newCategory === "STS"
          ? "STS"
          : newCategory === "SAS"
          ? "SAS"
          : newCategory === "FORMATIF"
          ? `F${assessments.filter((a) => a.category === "FORMATIF").length + 1}`
          : `SLM ${assessments.filter((a) => a.category === "SUMATIF_TP").length + 1}`);
      await api.createAssessmentColumn({
        academic_year_id: academicYearId,
        class_group_id: classId,
        subject_id: subjectId,
        category: newCategory,
        tp_id: newCategory === "SUMATIF_TP" ? newTpId : null,
        title: autoTitle,
        assessment_date: newDate || null,
        sort_order: assessments.length + 1,
      });
      setShowAddModal(false);
      setNewTitle("");
      setNewDate("");
      setMsg(`Kolom penilaian "${autoTitle}" berhasil ditambahkan.`);
      await loadGradebook();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCreatingCol(false);
    }
  }

  function requestDeleteColumn(col: AssessmentColumn) {
    if (isLocked || mirroredSlmIds.has(col.id)) return;
    setConfirmState({
      tone: "danger",
      title: `Hapus Kolom Penilaian "${col.title}"?`,
      message: `Anda akan menghapus kolom "${col.title}" (${col.category}) dari buku nilai.`,
      details: [
        `Seluruh skor ${rows.length} siswa pada kolom ini akan terhapus permanen.`,
        "Nilai Akhir dan rekomendasi TP Optimal (T) / Perlu Peningkatan (R) otomatis dihitung ulang.",
        "Jika nilai sebelumnya sudah diterapkan ke Nilai Akhir Rapor, terapkan ulang agar tetap sinkron.",
      ],
      confirmLabel: "Ya, Hapus Kolom",
      onConfirm: async () => {
        if (isDirty) {
          const savedOk = await saveAll();
          if (!savedOk) return;
        }
        await api.deleteAssessmentColumn(academicYearId, col.id);
        await loadGradebook();
        setMsg(`Kolom "${col.title}" berhasil dihapus.`);
      },
    });
  }

  function requestApplyToFinal() {
    if (isLocked) return;
    const computedItems: AppliedFinalGradePayload[] = rows.map((r) => {
      const comp = computeGradebookRow(assessments, r.scores, config, validTpIds);
      return {
        student_enrollment_id: r.student_enrollment_id,
        final_score: comp.finalScore,
        optimal_tp_ids: comp.optimalTpIds,
        improvement_tp_ids: comp.improvementTpIds,
      };
    });
    const filledCount = computedItems.filter((x) => x.final_score !== null).length;

    if (filledCount === 0) {
      setErr("Belum ada skor sumatif yang dapat dihitung menjadi Nilai Akhir Rapor.");
      return;
    }

    setConfirmState({
      tone: "warning",
      title: "Terapkan Hasil Olahan ke Nilai Akhir Rapor?",
      message: `Nilai Akhir serta rekomendasi TP Optimal (T) dan Perlu Peningkatan (R) untuk ${filledCount} siswa akan disalin ke Tab Nilai Akhir Rapor.`,
      details: [
        "Skor mentah dan konfigurasi rumus pada Buku Nilai saat ini akan disimpan terlebih dahulu.",
        "Nilai (0–100) serta centang T dan R pada Tab Nilai Akhir Rapor akan diperbarui mengikuti hasil olahan terbaru.",
        "Anda masih dapat meninjau atau mengubah manual di Tab Nilai Akhir Rapor sebelum menekan Simpan Semua Nilai.",
      ],
      confirmLabel: "Ya, Terapkan ke Nilai Akhir",
      onConfirm: async () => {
        const ok = await saveAll();
        if (!ok) return;
        onApplyToFinal(computedItems);
      },
    });
  }

  async function handleExportExcel() {
    if (!classId || !subjectId) return;
    setBusyExcel(true);
    setErr(null);
    try {
      const fileName = await api.exportGradebookExcel(
        academicYearId,
        classId,
        subjectId,
        activeClass.grade_level_id,
        true
      );
      if (fileName) setMsg(`Excel Buku Nilai berhasil diunduh: ${fileName}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyExcel(false);
    }
  }

  async function openGradebookImportPreview() {
    setErr(null);
    setMsg(null);
    setBusyExcel(true);
    try {
      const preview = await api.pickAndParseGradebookExcel(academicYearId, classId, subjectId);
      if (preview) {
        if (preview.rows.length === 0) {
          setErr(`File "${preview.fileName}" tidak memuat baris siswa yang valid.`);
        } else {
          setGbImportPreview(preview);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyExcel(false);
    }
  }

  async function handleConfirmGradebookImport(params: {
    selectedRows: GradebookImportPreviewRow[];
    totalRows: number;
    errorMessages: string[];
    skippedCount: number;
  }) {
    setErr(null);
    setMsg(null);
    setGbImportSaving(true);
    try {
      const res = await api.applyGradebookImportPlan({
        academicYearId,
        ...params,
      });
      setGbImportPreview(null);
      setImportRes(res);
      setMsg(
        `Impor Buku Nilai selesai: ${res.success_rows} disimpan${
          res.skipped_count ? `, ${res.skipped_count} dilewati` : ""
        }${res.failed_rows > 0 ? `, ${res.failed_rows} gagal` : ""}.`
      );
      await loadGradebook();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setGbImportSaving(false);
    }
  }

  function requestImportExcel() {
    if (isLocked) return;
    if (!isDirty) {
      void openGradebookImportPreview();
      return;
    }
    setConfirmState({
      tone: "warning",
      title: "Simpan Perubahan Sebelum Memilih File Excel?",
      message: `Anda memiliki perubahan skor yang belum disimpan pada Buku Nilai ${
        subjects.find((s) => s.id === subjectId)?.name ?? "terpilih"
      }. Simpan terlebih dahulu agar review perbandingan skor Excel akurat.`,
      details: [
        "File Excel belum akan langsung dimasukkan ke database setelah dipilih.",
        "Anda tetap akan melihat layar review, filter, dan tombol konfirmasi terlebih dahulu.",
      ],
      confirmLabel: "Simpan & Pilih File",
      onConfirm: async () => {
        const savedOk = await saveAll();
        if (!savedOk) return;
        await openGradebookImportPreview();
      },
    });
  }

  const currentSubject = subjects.find((s) => s.id === subjectId) ?? null;

  if (showPrint) {
    return (
      <GradebookPrintView
        school={school}
        activeClass={activeClass}
        activeYear={activeYear}
        subject={currentSubject}
        assessments={assessments}
        rows={rows}
        tps={displayedTps}
        allTps={tps}
        config={config}
        includeFormatif={printIncFormatif}
        onToggleIncludeFormatif={setPrintIncFormatif}
        onBack={() => setShowPrint(false)}
      />
    );
  }

  const weightSum =
    (Number(config.weight_slm) || 0) +
    (Number(config.weight_sts) || 0) +
    (Number(config.weight_sas) || 0);

  function getSlmInputToneClass(
    col: AssessmentColumn,
    val: number | null | undefined,
    comp: ReturnType<typeof computeGradebookRow>
  ): string {
    if (col.category !== "SUMATIF_TP" || val === null || val === undefined || !Number.isFinite(val)) {
      return "border-slate-300 bg-white";
    }
    if (col.tp_id) {
      if (comp.optimalTpIds.includes(col.tp_id)) {
        return "border-emerald-400 bg-emerald-50 text-emerald-900";
      }
      if (comp.improvementTpIds.includes(col.tp_id)) {
        return "border-amber-400 bg-amber-50 text-amber-900";
      }
      if (comp.neutralTpIds.includes(col.tp_id)) {
        return "border-slate-300 bg-white";
      }
    }
    const lowVal = Math.max(50, Math.min(98, Math.round(config.kktp_threshold)));
    const highVal = Math.max(
      lowVal,
      Math.min(98, Math.round(config.kktp_high_threshold ?? computeKktpOptimalCutoff(lowVal)))
    );
    if (val < lowVal) return "border-amber-400 bg-amber-50 text-amber-900";
    if (val >= highVal) return "border-emerald-400 bg-emerald-50 text-emerald-900";
    return "border-slate-300 bg-white";
  }

  function getColumnTooltip(col: AssessmentColumn): { title: string; body: string } {
    const tp = col.tp_id ? tpMap.get(col.tp_id) : null;
    if (col.category === "FORMATIF") {
      return {
        title: `${col.title} · Asesmen Formatif`,
        body: "Hanya pantauan proses belajar siswa; tidak dimasukkan ke rumus Nilai Akhir rapor.",
      };
    }
    if (col.category === "STS") {
      return {
        title: `${col.title} · STS`,
        body: "Sumatif Tengah Semester (opsional sesuai kebijakan sekolah).",
      };
    }
    if (col.category === "SAS") {
      return {
        title: `${col.title} · SAS`,
        body: "Sumatif Akhir Semester.",
      };
    }
    if (tp) {
      return {
        title: `${col.title} · ${tp.tp_code} (SLM)`,
        body: mirroredSlmIds.has(col.id)
          ? `${tp.description} — Kolom otomatis mengikuti daftar TP (hapus dari menu CP & TP jika TP tidak digunakan).`
          : tp.description,
      };
    }
    return {
      title: `${col.title} · SLM`,
      body: "Sumatif Lingkup Materi per Tujuan Pembelajaran.",
    };
  }

  return (
    <div className="space-y-3 w-full">
      {/* Toolbar Ringkas */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto min-w-0">
          {tabSwitcher}
          <select
            value={subjectId}
            onChange={(e) => onSelectSubject(e.target.value)}
            className="h-8 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink w-full sm:w-auto sm:min-w-[155px] sm:max-w-[205px]"
          >
            {subjects.map((s) => {
              const filled = subjectProgress[s.id] ?? 0;
              const tag =
                totalStudentCount > 0
                  ? ` (${filled}/${totalStudentCount}${filled >= totalStudentCount ? " ✓" : ""})`
                  : "";
              return (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {tag}
                </option>
              );
            })}
          </select>

          <ActionButton
            variant="secondary-white"
            size="sm"
            disabled={isLocked || loading}
            title="Tambah kolom penilaian baru"
            icon={<Plus className="w-3.5 h-3.5 text-[#0F766E]" />}
            onClick={() => {
              setNewCategory("SUMATIF_TP");
              setNewTpId(displayedTps[0]?.id ?? tps[0]?.id ?? "");
              setNewTitle("");
              setShowAddModal(true);
            }}
          >
            Penilaian
          </ActionButton>

          {otherSemTpCount > 0 && (
            <label
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-wan-slate cursor-pointer select-none bg-wan-mist border border-wan-line rounded-lg px-2.5 h-8 whitespace-nowrap"
              title={`Tampilkan ${otherSemTpCount} TP dari semester lain`}
            >
              <input
                type="checkbox"
                checked={showAllSemTps}
                onChange={(e) => setShowAllSemTps(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>+{otherSemTpCount} TP</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto justify-end shrink-0">
          <ActionDropdown
            label={busyExcel ? "Memproses..." : "Excel & Cetak"}
            size="sm"
            icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />}
            busy={busyExcel}
            menuWidthClass="w-60"
            items={[
              {
                key: "export-excel",
                label: "Unduh Excel Buku Nilai",
                icon: <Download className="w-3.5 h-3.5 text-slate-600" />,
                disabled: rows.length === 0 || busyExcel,
                onClick: () => void handleExportExcel(),
              },
              {
                key: "import-excel",
                label: "Impor Excel Buku Nilai",
                icon: <Upload className="w-3.5 h-3.5 text-[#0F766E]" />,
                disabled: isLocked || rows.length === 0 || assessments.length === 0 || busyExcel,
                onClick: requestImportExcel,
              },
              { type: "divider" },
              {
                key: "print-a4",
                label: "Cetak Daftar Nilai A4",
                icon: <Printer className="w-3.5 h-3.5 text-[#0F766E]" />,
                disabled: rows.length === 0 || assessments.length === 0,
                tone: "accent",
                onClick: () => setShowPrint(true),
              },
            ]}
          />

          <ActionButton
            variant="soft"
            size="sm"
            disabled={isLocked || loading || rows.length === 0}
            loading={saving}
            loadingText="Menyimpan..."
            title="Simpan Buku Nilai"
            icon={<Save className="w-3.5 h-3.5 text-[#0F766E]" />}
            onClick={() => void saveAll()}
          >
            Simpan
          </ActionButton>

          <ActionButton
            variant="primary"
            size="sm"
            disabled={isLocked || loading || saving || rows.length === 0 || assessments.length === 0}
            title="Terapkan nilai olahan dan rekomendasi T/R ke tab Nilai Akhir Rapor"
            onClick={requestApplyToFinal}
          >
            <span>Terapkan ke Nilai Akhir</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </ActionButton>
        </div>
      </div>

      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Perubahan skor dan rumus buku nilai"
        />
      )}

      {/* Pengaturan Rumus & Acuan Interval KKTP (Tampil Default agar Guru Tidak Lupa) */}
      <details open className="bg-white rounded-lg border border-wan-line shadow-sm px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 font-bold text-wan-ink">
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F766E]" />
            <span>Pengaturan Rumus &amp; Interval KKTP</span>
          </span>
          <span className="text-[11px] font-semibold text-wan-slate">
            Rumus:{" "}
            <strong className="text-[#0F766E]">
              {config.calculation_mode === "WEIGHTED_COMPONENTS"
                ? `Bobot ${config.weight_slm}/${config.weight_sts}/${config.weight_sas}%`
                : "Rata-rata Sumatif"}
            </strong>{" "}
            · Acuan KKTP:{" "}
            <strong className="font-mono text-[#0F766E]">
              {config.kktp_threshold}–{config.kktp_high_threshold ?? computeKktpOptimalCutoff(config.kktp_threshold)}
            </strong>{" "}
            · Mode:{" "}
            <strong className="text-[#0F766E]">
              {config.require_min_one_r !== false ? "Wajib min. 1 R" : "R Boleh Kosong"}
            </strong>{" "}
            <span className="text-slate-400">(Klik untuk buka/tutup)</span>
          </span>
        </summary>
        <div className="mt-3 pt-3 border-t border-wan-line grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="font-bold text-wan-ink block">
              Rumus Nilai Akhir (PPA Kemendikdasmen)
            </label>
            <select
              disabled={isLocked}
              value={config.calculation_mode}
              onChange={(e) =>
                updateConfigPatch({ calculation_mode: e.target.value as CalculationMode })
              }
              className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold disabled:bg-slate-100"
            >
              <option value="AVERAGE_SUMATIF">Rata-rata Sumatif (SLM per TP + STS + SAS)</option>
              <option value="WEIGHTED_COMPONENTS">Pembobotan Komponen (SLM / STS / SAS)</option>
            </select>
            <p className="text-[11px] text-slate-500">
              Asesmen Formatif hanya pantauan belajar dan tidak dicampur ke nilai angka rapor.
            </p>
          </div>

          <div
            className={`space-y-1 ${
              config.calculation_mode !== "WEIGHTED_COMPONENTS" ? "opacity-50" : ""
            }`}
          >
            <div className="flex items-center justify-between font-bold text-wan-ink">
              <span>Bobot Komponen (%)</span>
              <span
                className={`font-mono px-1.5 py-0.5 rounded text-[11px] ${
                  weightSum === 100
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                Total: {weightSum}%
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-slate-500">SLM %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isLocked || config.calculation_mode !== "WEIGHTED_COMPONENTS"}
                  value={config.weight_slm}
                  onChange={(e) =>
                    updateConfigPatch({ weight_slm: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                  }
                  className="w-full h-8 rounded border border-wan-line px-2 text-center font-mono font-bold text-xs disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-500">STS %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isLocked || config.calculation_mode !== "WEIGHTED_COMPONENTS"}
                  value={config.weight_sts}
                  onChange={(e) =>
                    updateConfigPatch({ weight_sts: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                  }
                  className="w-full h-8 rounded border border-wan-line px-2 text-center font-mono font-bold text-xs disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-500">SAS %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={isLocked || config.calculation_mode !== "WEIGHTED_COMPONENTS"}
                  value={config.weight_sas}
                  onChange={(e) =>
                    updateConfigPatch({ weight_sas: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                  }
                  className="w-full h-8 rounded border border-wan-line px-2 text-center font-mono font-bold text-xs disabled:bg-slate-100"
                />
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            {(() => {
              const MIN_SLIDER = 50;
              const MAX_SLIDER = 98;
              const lowVal = Math.max(MIN_SLIDER, Math.min(MAX_SLIDER, Math.round(config.kktp_threshold)));
              const highVal = Math.max(
                lowVal,
                Math.min(
                  MAX_SLIDER,
                  Math.round(config.kktp_high_threshold ?? computeKktpOptimalCutoff(lowVal))
                )
              );
              const span = MAX_SLIDER - MIN_SLIDER;
              const lowPct = ((lowVal - MIN_SLIDER) / span) * 100;
              const highPct = ((highVal - MIN_SLIDER) / span) * 100;
              const lowOnTop =
                activeKktpKnob === "low" ? lowVal > MIN_SLIDER + 2 : lowVal >= MAX_SLIDER - 3;
              const requireMinOneR = config.require_min_one_r !== false;
              return (
                <>
                  <div className="flex items-center justify-between gap-2 font-bold text-wan-ink">
                    <span>Acuan Interval KKTP (Penentu T &amp; R)</span>
                    <span className="inline-flex items-center gap-1 font-mono text-xs px-2 py-0.5 rounded bg-slate-100 border border-wan-line">
                      <span className="text-amber-700">{lowVal}</span>
                      <span className="text-slate-400">–</span>
                      <span className="text-[#0F766E]">{highVal}</span>
                    </span>
                  </div>

                  {/* 1-track dual-handle slider: bulatan kiri (R) & bulatan kanan (T) */}
                  <div className="relative h-6 flex items-center select-none">
                    <div className="absolute inset-x-0 h-1.5 rounded-full bg-slate-200 overflow-hidden pointer-events-none">
                      <div
                        className="absolute inset-y-0 left-0 bg-amber-300"
                        style={{ width: `${lowPct}%` }}
                      />
                      <div
                        className="absolute inset-y-0 bg-slate-300"
                        style={{ left: `${lowPct}%`, width: `${Math.max(0, highPct - lowPct)}%` }}
                      />
                      <div
                        className="absolute inset-y-0 right-0 bg-[#0F766E]"
                        style={{ left: `${highPct}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Batas rendah KKTP (Penentu R)"
                      min={MIN_SLIDER}
                      max={MAX_SLIDER}
                      disabled={isLocked}
                      value={lowVal}
                      onPointerDown={() => setActiveKktpKnob("low")}
                      onFocus={() => setActiveKktpKnob("low")}
                      onChange={(e) => {
                        const nextLow = Math.min(Number(e.target.value), highVal);
                        updateConfigPatch({
                          kktp_threshold: nextLow,
                          kktp_high_threshold: Math.max(nextLow, highVal),
                        });
                      }}
                      className={`dual-range-input dual-range-input-low absolute inset-x-0 w-full h-6 m-0 ${
                        lowOnTop ? "z-30" : "z-20"
                      }`}
                    />
                    <input
                      type="range"
                      aria-label="Batas tinggi KKTP (Penentu T)"
                      min={MIN_SLIDER}
                      max={MAX_SLIDER}
                      disabled={isLocked}
                      value={highVal}
                      onPointerDown={() => setActiveKktpKnob("high")}
                      onFocus={() => setActiveKktpKnob("high")}
                      onChange={(e) => {
                        const nextHigh = Math.max(Number(e.target.value), lowVal);
                        updateConfigPatch({
                          kktp_threshold: Math.min(lowVal, nextHigh),
                          kktp_high_threshold: nextHigh,
                        });
                      }}
                      className={`dual-range-input dual-range-input-high absolute inset-x-0 w-full h-6 m-0 ${
                        lowOnTop ? "z-20" : "z-30"
                      }`}
                    />
                  </div>

                  <p className="text-[11px] text-slate-600 font-medium">
                    <span className="text-amber-800">R &lt; {lowVal}</span>
                    {lowVal < highVal && (
                      <>
                        {" "}
                        ·{" "}
                        <span className="text-slate-600">
                          Cukup {lowVal}–{highVal - 1} (tanpa deskripsi)
                        </span>
                      </>
                    )}{" "}
                    · <span className="text-emerald-800">T ≥ {highVal}</span>
                  </p>
                  <div className="pt-1 space-y-1">
                    <span className="text-[11px] font-bold text-wan-ink block">
                      Mode R (bila semua TP ≥ {lowVal} &amp; nilai &lt; 100)
                    </span>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 border border-wan-line">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => updateConfigPatch({ require_min_one_r: true })}
                        className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                          requireMinOneR
                            ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Wajib min. 1 R
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => updateConfigPatch({ require_min_one_r: false })}
                        className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                          !requireMinOneR
                            ? "bg-[#0F766E] text-white shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        R Boleh Kosong
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      </details>

      <ActionLoadingBar
        active={loading || saving || busyExcel}
        label={
          saving
            ? "Menyimpan buku nilai sumatif..."
            : busyExcel
            ? "Memproses file Excel buku nilai..."
            : "Memuat buku nilai siswa..."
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

      {err && rows.length === 0 ? (
        <div className="bg-white rounded-lg border border-rose-200 p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-wan-slate">
            Buku nilai tidak dapat dimuat karena error di atas. Pastikan migrasi database sudah dijalankan, lalu coba muat ulang.
          </div>
          <button
            type="button"
            onClick={() => void loadGradebook()}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-3.5 font-bold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang Buku Nilai
          </button>
        </div>
      ) : !loading && rows.length === 0 ? (
        <EmptyStateBanner
          title="Daftar Siswa pada Kelas Aktif Masih Kosong"
          description={`Tambahkan peserta didik ke ${activeClass.name} terlebih dahulu sebelum mengisi buku nilai.`}
          actionLabel="Isi Daftar Siswa"
          targetPage="students"
          onNavigate={onNavigate}
        />
      ) : !loading && assessments.length === 0 ? (
        <div className="bg-white rounded-lg border border-wan-line p-6 text-center space-y-3">
          <div className="font-display font-bold text-base text-wan-ink">
            {displayedTps.length === 0
              ? "Belum Ada Tujuan Pembelajaran (TP) untuk Mata Pelajaran Ini"
              : "Belum Ada Kolom Penilaian pada Mata Pelajaran Ini"}
          </div>
          <p className="text-xs text-wan-slate max-w-xl mx-auto">
            {displayedTps.length === 0
              ? "Susun Tujuan Pembelajaran (TP) terlebih dahulu di menu CP & TP agar kolom Sumatif Lingkup Materi (SLM) ter-mirror otomatis, atau tambahkan penilaian STS/SAS/Formatif secara manual."
              : "Kolom Sumatif Lingkup Materi (SLM) ter-mirror otomatis dari TP semester aktif saat tahun ajaran tidak terkunci, atau Anda dapat menambah kolom penilaian secara manual."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("cp_tp")}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 text-xs font-bold"
            >
              <Sparkles className="w-3.5 h-3.5" /> Kelola TP di Menu CP &amp; TP
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={() => {
                setNewCategory(displayedTps.length === 0 ? "SAS" : "SUMATIF_TP");
                setNewTpId(displayedTps[0]?.id ?? tps[0]?.id ?? "");
                setShowAddModal(true);
              }}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-wan-mist px-4 text-xs font-bold text-wan-ink"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Penilaian Manual
            </button>
          </div>
        </div>
      ) : assessments.length > 0 ? (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {rows.map((r, rIdx) => {
              const comp = computeGradebookRow(assessments, r.scores, config, validTpIds);
              return (
                <div
                  key={r.student_enrollment_id}
                  className="bg-white rounded-lg border border-slate-300 shadow-sm p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-wan-line">
                    <div>
                      <div className="font-bold text-sm text-wan-ink">
                        {r.attendance_number ?? rIdx + 1}. {r.student_name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        NISN: {r.nisn || "-"}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-md font-mono font-bold text-sm bg-[#CCFBF1] border border-[#0F766E] text-[#0A0E16]">
                      {comp.finalScore ?? "-"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {assessments.map((col) => {
                      const val = r.scores[col.id];
                      const tp = col.tp_id ? tpMap.get(col.tp_id) : null;
                      return (
                        <label key={col.id} className="block space-y-1">
                          <span className="text-[11px] font-semibold text-wan-slate block truncate">
                            {col.title} {tp ? `(${tp.tp_code})` : `(${col.category})`}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={isLocked}
                            value={draftScores[`${rIdx}:${col.id}`] ?? (val ?? "")}
                            placeholder="—"
                            onChange={(e) => updateScore(rIdx, col.id, e.target.value)}
                            onBlur={() => commitScoreBlur(rIdx, col.id)}
                            className={`w-full h-9 rounded border px-2 text-center font-mono font-bold text-xs focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 ${getSlmInputToneClass(
                              col,
                              val,
                              comp
                            )}`}
                          />
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap gap-1 pt-1">
                    {comp.optimalTpIds.map((id) => (
                      <span
                        key={`mT-${id}`}
                        className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-mono text-[11px] font-bold"
                      >
                        T:{tpMap.get(id)?.tp_code ?? "TP"}
                      </span>
                    ))}
                    {comp.neutralTpIds.map((id) => (
                      <span
                        key={`mN-${id}`}
                        title="Tuntas cukup (tidak masuk T/R & deskripsi)"
                        className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[11px] font-semibold"
                      >
                        —:{tpMap.get(id)?.tp_code ?? "TP"}
                      </span>
                    ))}
                    {comp.improvementTpIds.map((id) => (
                      <span
                        key={`mR-${id}`}
                        className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[11px] font-bold"
                      >
                        R:{tpMap.get(id)?.tp_code ?? "TP"}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-lg border border-slate-300 shadow-sm overflow-x-auto main-scroll">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead className="bg-slate-100 text-slate-900">
                <tr>
                  <th className="sticky left-0 z-20 bg-slate-100 border-b-2 border-slate-300 px-2 py-2.5 text-center w-10 min-w-[40px] max-w-[40px]">
                    No
                  </th>
                  <th className="sticky left-[40px] z-20 bg-slate-100 border-b-2 border-r border-slate-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] px-3 py-2.5 text-left w-[175px] min-w-[175px] max-w-[195px]">
                    Nama Siswa
                  </th>
                  {assessments.map((col) => {
                    const tp = col.tp_id ? tpMap.get(col.tp_id) : null;
                    const tip = getColumnTooltip(col);
                    return (
                      <th
                        key={col.id}
                        className={`border-b-2 border-slate-300 border-l border-l-slate-200 px-1 py-2 text-center w-[74px] min-w-[74px] ${
                          col.category === "FORMATIF" ? "bg-slate-50 text-slate-600" : ""
                        }`}
                      >
                        <div className="flex items-center justify-center gap-0.5">
                          <WanTooltip title={tip.title} content={tip.body}>
                            <span className="font-bold cursor-help underline decoration-dotted decoration-slate-400 underline-offset-2 truncate max-w-[52px]">
                              {col.title}
                            </span>
                          </WanTooltip>
                          {!isLocked && !mirroredSlmIds.has(col.id) && (
                            <WanTooltip content={`Hapus kolom ${col.title}`}>
                              <button
                                type="button"
                                onClick={() => requestDeleteColumn(col)}
                                className="p-0.5 rounded text-rose-600 hover:bg-rose-100 shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </WanTooltip>
                          )}
                        </div>
                        <div className="text-[10px] font-medium">
                          {col.category === "FORMATIF" ? (
                            <span className="text-slate-500">Formatif</span>
                          ) : tp ? (
                            <WanTooltip title={tp.tp_code} content={tp.description}>
                              <span className="font-mono text-[#0F766E] font-bold cursor-help">
                                {tp.tp_code}
                              </span>
                            </WanTooltip>
                          ) : (
                            <span className="text-slate-600">{col.category}</span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                  <th className="border-b-2 border-slate-300 border-l border-l-slate-300 px-1.5 py-2.5 text-center bg-[#CCFBF1] text-[#0A0E16] w-[70px] min-w-[70px]">
                    <WanTooltip
                      title="Nilai Akhir (0–100)"
                      content="Hasil pembulatan otomatis nilai sumatif sesuai rumus & bobot yang dipilih."
                    >
                      <span className="cursor-help underline decoration-dotted decoration-[#0F766E] underline-offset-2 leading-tight">
                        Nilai Akhir
                      </span>
                    </WanTooltip>
                  </th>
                  <th className="border-b-2 border-slate-300 border-l border-l-slate-200 px-2.5 py-2.5 text-left min-w-[140px] bg-wan-mist">
                    <WanTooltip
                      title="Rekomendasi T & R"
                      content="T = TP Tercapai Optimal (≥ KKTP), R = TP Perlu Peningkatan (< KKTP / terendah untuk nilai < 100)."
                    >
                      <span className="cursor-help underline decoration-dotted decoration-slate-400 underline-offset-2">
                        Rekomendasi T &amp; R
                      </span>
                    </WanTooltip>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, rIdx) => {
                  const comp = computeGradebookRow(assessments, r.scores, config, validTpIds);
                  return (
                    <tr key={r.student_enrollment_id} className="group hover:bg-wan-mist">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-wan-mist border-b border-slate-200 px-2 py-2 text-center font-mono">
                        {r.attendance_number ?? rIdx + 1}
                      </td>
                      <td className="sticky left-[40px] z-10 bg-white group-hover:bg-wan-mist border-b border-slate-200 border-r border-r-slate-300 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] px-3 py-2">
                        <div className="font-semibold text-wan-ink leading-tight">{r.student_name}</div>
                        <div className="text-[10.5px] text-slate-400 font-mono">
                          NISN: {r.nisn || "-"}
                        </div>
                        {comp.missingSumatifCount > 0 && (
                          <div className="text-[10px] text-amber-700 font-medium">
                            {comp.missingSumatifCount} sumatif kosong
                          </div>
                        )}
                      </td>
                      {assessments.map((col) => {
                        const val = r.scores[col.id];
                        return (
                          <td
                            key={col.id}
                            className="border-b border-slate-200 border-l border-l-slate-200 px-1 py-2 text-center"
                          >
                            <input
                              type="text"
                              inputMode="decimal"
                              disabled={isLocked}
                              value={draftScores[`${rIdx}:${col.id}`] ?? (val ?? "")}
                              placeholder="—"
                              onChange={(e) => updateScore(rIdx, col.id, e.target.value)}
                              onBlur={() => commitScoreBlur(rIdx, col.id)}
                              className={`w-14 h-8 rounded border px-1 text-center font-mono font-bold text-xs focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 ${getSlmInputToneClass(
                                col,
                                val,
                                comp
                              )}`}
                            />
                          </td>
                        );
                      })}
                      <td className="border-b border-slate-200 border-l border-l-slate-300 px-1.5 py-2 text-center bg-[#CCFBF1]/35">
                        <span className="inline-block min-w-[2.2rem] px-1.5 py-1 rounded bg-[#0A0E16] text-[#2DD4BF] font-mono font-bold text-xs">
                          {comp.finalScore ?? "-"}
                        </span>
                      </td>
                      <td className="border-b border-slate-200 border-l border-l-slate-200 px-2.5 py-2">
                        <div className="flex flex-wrap gap-1">
                          {comp.optimalTpIds.map((id) => {
                            const tp = tpMap.get(id);
                            return (
                              <WanTooltip
                                key={`T-${id}`}
                                title={tp ? `Tercapai Optimal (T) · ${tp.tp_code}` : "Optimal (T)"}
                                content={tp?.description ?? "Tujuan Pembelajaran tercapai optimal."}
                              >
                                <span className="cursor-help px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 font-mono text-[11px] font-bold">
                                  T:{tp?.tp_code ?? "TP"}
                                </span>
                              </WanTooltip>
                            );
                          })}
                          {comp.neutralTpIds.map((id) => {
                            const tp = tpMap.get(id);
                            return (
                              <WanTooltip
                                key={`N-${id}`}
                                title={tp ? `Tuntas Cukup · ${tp.tp_code}` : "Tuntas Cukup"}
                                content={`${tp?.description ? `${tp.description} — ` : ""}Berada di zona cukup KKTP; tidak dicentang ke T/R & tidak masuk deskripsi rapor.`}
                              >
                                <span className="cursor-help px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-600 font-mono text-[11px] font-semibold">
                                  —:{tp?.tp_code ?? "TP"}
                                </span>
                              </WanTooltip>
                            );
                          })}
                          {comp.improvementTpIds.map((id) => {
                            const tp = tpMap.get(id);
                            return (
                              <WanTooltip
                                key={`R-${id}`}
                                title={tp ? `Perlu Peningkatan (R) · ${tp.tp_code}` : "Perlu Peningkatan (R)"}
                                content={tp?.description ?? "Tujuan Pembelajaran perlu pendampingan."}
                              >
                                <span className="cursor-help px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-mono text-[11px] font-bold">
                                  R:{tp?.tp_code ?? "TP"}
                                </span>
                              </WanTooltip>
                            );
                          })}
                          {comp.optimalTpIds.length === 0 &&
                            comp.neutralTpIds.length === 0 &&
                            comp.improvementTpIds.length === 0 && (
                              <span className="text-[11px] text-slate-400">-</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {isDirty && !isLocked && rows.length > 0 && (
        <div className="sticky bottom-2 z-20 rounded-lg border-2 border-amber-400 bg-[#0A0E16] text-[#E8EEF4] px-3.5 sm:px-4 py-2.5 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <span className="font-bold flex items-center gap-2 text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Ada perubahan skor atau rumus pada Buku Nilai yang belum disimpan.
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveAll()}
            className="w-full sm:w-auto h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Simpan Buku Nilai</span>
          </button>
        </div>
      )}

      {/* Modal Tambah Kolom Penilaian */}
      <ModalDialog
        open={showAddModal}
        title="Tambah Kolom Penilaian"
        subtitle="Pilih kategori asesmen dan tautkan ke Tujuan Pembelajaran (untuk SLM)"
        maxWidthClass="max-w-md"
        busy={creatingCol}
        onClose={() => setShowAddModal(false)}
      >
        <div className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-bold text-wan-ink">Kategori Penilaian</span>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as AssessmentCategory)}
              className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold"
            >
              <option value="SUMATIF_TP">Sumatif Lingkup Materi (SLM per TP)</option>
              <option value="FORMATIF">Asesmen Formatif (Pantauan saja, tidak masuk nilai rapor)</option>
              <option value="STS">Sumatif Tengah Semester (STS)</option>
              <option value="SAS">Sumatif Akhir Semester (SAS)</option>
            </select>
          </label>

          {newCategory === "SUMATIF_TP" && (
            <label className="block space-y-1">
              <span className="font-bold text-wan-ink">Tujuan Pembelajaran (TP) Terkait</span>
              <select
                value={newTpId}
                onChange={(e) => setNewTpId(e.target.value)}
                className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold"
              >
                {displayedTps.length === 0 ? (
                  <option value="">Belum ada TP — buat di menu CP &amp; TP terlebih dahulu</option>
                ) : (
                  displayedTps.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.tp_code} — {tp.description.slice(0, 70)}
                    </option>
                  ))
                )}
              </select>
            </label>
          )}

          <label className="block space-y-1">
            <span className="font-bold text-wan-ink">Judul Kolom</span>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={
                newCategory === "STS"
                  ? "Contoh: STS Ganjil"
                  : newCategory === "SAS"
                  ? "Contoh: SAS Ganjil"
                  : newCategory === "FORMATIF"
                  ? "Contoh: F1: Latihan"
                  : "Contoh: SLM 1"
              }
              className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-bold text-wan-ink">Tanggal Asesmen (Opsional)</span>
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-wan-line">
            <button
              type="button"
              disabled={creatingCol}
              onClick={() => setShowAddModal(false)}
              className="h-9 px-3 rounded-lg border border-wan-line font-semibold text-wan-slate"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={creatingCol || (newCategory === "SUMATIF_TP" && !newTpId)}
              onClick={() => void handleCreateColumn()}
              className="h-9 px-4 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] font-bold disabled:bg-slate-200 disabled:text-slate-500"
            >
              {creatingCol ? "Menambahkan..." : "Tambahkan Kolom"}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Dialog Konfirmasi Standar untuk Seluruh Tindakan Krusial */}
      <ConfirmDialog
        open={Boolean(confirmState)}
        tone={confirmState?.tone ?? "warning"}
        title={confirmState?.title ?? ""}
        message={confirmState?.message ?? ""}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel}
        busy={confirmBusy}
        onConfirm={async () => {
          if (!confirmState) return;
          setConfirmBusy(true);
          try {
            await confirmState.onConfirm();
            setConfirmState(null);
          } catch (e) {
            setErr(e instanceof Error ? e.message : String(e));
            setConfirmState(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
      />

      <GradebookImportPreviewModal
        open={Boolean(gbImportPreview)}
        preview={gbImportPreview}
        subjectName={currentSubject?.name ?? "Mata Pelajaran"}
        classNameLabel={activeClass.name}
        busy={gbImportSaving}
        onClose={() => {
          if (!gbImportSaving) setGbImportPreview(null);
        }}
        onConfirm={handleConfirmGradebookImport}
      />
    </div>
  );
});
