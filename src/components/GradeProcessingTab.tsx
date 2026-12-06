import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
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
  GradebookStudentRow,
  PageId,
  School,
  Subject,
  TujuanPembelajaran,
} from "../types";
import {
  computeGradebookRow,
  createDefaultGradeWeightConfig,
} from "../utils/gradeProcessing";
import { AlertBanner } from "./AlertBanner";
import { ConfirmDialog } from "./ConfirmDialog";
import { EmptyStateBanner } from "./EmptyStateBanner";
import { GradebookPrintView } from "./GradebookPrintView";
import { ActionLoadingBar } from "./LoadingScreen";
import { ModalDialog } from "./ModalDialog";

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
    onDirtyChange: (dirty: boolean) => void;
    onNavigate: (page: PageId) => void;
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
    onDirtyChange,
    onNavigate,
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

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyExcel, setBusyExcel] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [importRes, setImportRes] = useState<ExcelImportResult | null>(null);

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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onEsc);
    };
  }, [menuOpen]);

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
    try {
      const gb = await api.getGradebookData(
        academicYearId,
        classId,
        subjectId,
        activeClass.grade_level_id
      );
      if (seq !== loadSeqRef.current) return;
      setConfig(gb.config);
      setAssessments(gb.assessments);
      setRows(gb.rows);
      setTps(gb.tps);
      setIsDirty(false);
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [academicYearId, classId, subjectId, activeClass.grade_level_id]);

  useEffect(() => {
    setShowPrint(false);
    loadGradebook();
  }, [loadGradebook]);

  function parseRawScore(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
  }

  function updateScore(rowIdx: number, colId: string, rawVal: string) {
    if (isLocked) return;
    const parsed = parseRawScore(rawVal);
    setRows((prev) =>
      prev.map((r, i) =>
        i === rowIdx ? { ...r, scores: { ...r.scores, [colId]: parsed } } : r
      )
    );
    setIsDirty(true);
  }

  function updateConfigPatch(patch: Partial<GradeWeightConfig>) {
    if (isLocked) return;
    setConfig((prev) => ({ ...prev, ...patch }));
    setIsDirty(true);
  }

  const saveAll = useCallback(async (): Promise<boolean> => {
    if (!classId || !subjectId || isLocked) return false;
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

  function requestGenerateFromTps() {
    if (isLocked) return;
    if (displayedTps.length === 0) {
      setErr("Belum ada Tujuan Pembelajaran (TP) pada semester ini untuk dibuatkan kolom.");
      return;
    }
    const existingTpIds = new Set(
      assessments.filter((a) => a.category === "SUMATIF_TP" && a.tp_id).map((a) => a.tp_id!)
    );
    const missingCount = displayedTps.filter((t) => !existingTpIds.has(t.id)).length;
    const hasSas = assessments.some((a) => a.category === "SAS");

    setConfirmState({
      tone: "primary",
      title: "Buat Kolom Penilaian Otomatis dari Daftar TP?",
      message: `Sistem akan menyinkronkan kolom Sumatif Lingkup Materi (SLM) dengan ${displayedTps.length} TP aktif untuk mata pelajaran ini.`,
      details: [
        missingCount > 0
          ? `Akan ditambahkan ${missingCount} kolom SLM baru sesuai TP yang belum memiliki kolom.`
          : "Seluruh TP aktif sudah memiliki kolom SLM.",
        hasSas
          ? "Kolom SAS (Sumatif Akhir Semester) sudah tersedia."
          : "Kolom SAS (Sumatif Akhir Semester) akan ditambahkan otomatis.",
        "Kolom dan skor siswa yang sudah ada sebelumnya tidak akan dihapus.",
      ],
      confirmLabel: "Sinkronkan Kolom TP",
      onConfirm: async () => {
        const created = await api.generateAssessmentColumnsFromTps(
          academicYearId,
          classId,
          subjectId,
          displayedTps,
          true
        );
        await loadGradebook();
        setMsg(
          created > 0
            ? `${created} kolom penilaian baru berhasil dibuat dari daftar TP.`
            : "Seluruh TP dan SAS sudah memiliki kolom di buku nilai."
        );
      },
    });
  }

  function requestDeleteColumn(col: AssessmentColumn) {
    if (isLocked) return;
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

  function requestImportExcel() {
    if (isLocked) return;
    setConfirmState({
      tone: "warning",
      title: "Impor Skor Buku Nilai dari Excel (.xlsx)?",
      message: `Unggah file Excel Buku Nilai untuk mata pelajaran ${
        subjects.find((s) => s.id === subjectId)?.name ?? "terpilih"
      }?`,
      details: [
        "Siswa dicocokkan berdasarkan Enrollment ID atau NISN pada kelas aktif.",
        "Kolom penilaian dicocokkan dengan kolom yang ada di Buku Nilai saat ini.",
        "Skor mentah siswa yang tercantum di file Excel akan menimpa skor pada kolom terkait.",
      ],
      confirmLabel: "Pilih File & Impor",
      onConfirm: async () => {
        setBusyExcel(true);
        try {
          const res = await api.importGradebookExcel(academicYearId, classId, subjectId);
          if (res) {
            setImportRes(res);
            setMsg(`Impor Buku Nilai selesai: ${res.success_rows} berhasil, ${res.failed_rows} gagal.`);
            await loadGradebook();
          }
        } finally {
          setBusyExcel(false);
        }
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

  function getColumnTooltip(col: AssessmentColumn): string {
    const tp = col.tp_id ? tpMap.get(col.tp_id) : null;
    if (col.category === "FORMATIF") {
      return "Asesmen Formatif: hanya pantauan proses belajar, tidak masuk rumus nilai rapor";
    }
    if (col.category === "STS") {
      return "STS: Sumatif Tengah Semester (opsional)";
    }
    if (col.category === "SAS") {
      return "SAS: Sumatif Akhir Semester";
    }
    if (tp) {
      return `SLM (Sumatif Lingkup Materi) — ${tp.tp_code}: ${tp.description}`;
    }
    return "SLM (Sumatif Lingkup Materi)";
  }

  return (
    <div className="space-y-3 w-full">
      {/* Toolbar Ringkas */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <select
            value={subjectId}
            onChange={(e) => onSelectSubject(e.target.value)}
            className="h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold text-wan-ink w-full sm:w-auto sm:min-w-[240px]"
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

          <button
            type="button"
            disabled={isLocked || loading}
            onClick={() => {
              setNewCategory("SUMATIF_TP");
              setNewTpId(displayedTps[0]?.id ?? tps[0]?.id ?? "");
              setNewTitle("");
              setShowAddModal(true);
            }}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-wan-mist px-3 text-xs font-bold text-wan-ink disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5 text-[#0F766E]" /> Tambah Penilaian
          </button>

          {otherSemTpCount > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-wan-slate cursor-pointer select-none bg-wan-mist border border-wan-line rounded-md px-2.5 py-1.5">
              <input
                type="checkbox"
                checked={showAllSemTps}
                onChange={(e) => setShowAllSemTps(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>+{otherSemTpCount} TP Sem. lain</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
          {/* Dropdown Menu Sekunder: Buat Kolom TP, Excel, & Cetak A4 */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 px-3 text-xs font-bold text-wan-ink"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />
              <span>Excel &amp; Cetak</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-xl border border-wan-line bg-white shadow-xl py-1.5 z-30 text-xs">
                <button
                  type="button"
                  disabled={isLocked || loading || displayedTps.length === 0}
                  onClick={() => {
                    setMenuOpen(false);
                    requestGenerateFromTps();
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 font-semibold text-wan-ink hover:bg-wan-mist disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>Buat Kolom Otomatis dari TP</span>
                </button>
                <div className="my-1 border-t border-wan-line" />
                <button
                  type="button"
                  disabled={rows.length === 0 || busyExcel}
                  onClick={() => {
                    setMenuOpen(false);
                    void handleExportExcel();
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 font-semibold text-wan-ink hover:bg-wan-mist disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  <span>Unduh Excel Buku Nilai</span>
                </button>
                <button
                  type="button"
                  disabled={isLocked || rows.length === 0 || assessments.length === 0 || busyExcel}
                  onClick={() => {
                    setMenuOpen(false);
                    requestImportExcel();
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 font-semibold text-wan-ink hover:bg-wan-mist disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>Impor Excel Buku Nilai</span>
                </button>
                <div className="my-1 border-t border-wan-line" />
                <button
                  type="button"
                  disabled={rows.length === 0 || assessments.length === 0}
                  onClick={() => {
                    setMenuOpen(false);
                    setShowPrint(true);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 font-bold text-[#0A0E16] hover:bg-[#CCFBF1]/50 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Printer className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>Cetak Daftar Nilai A4</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isLocked || saving || rows.length === 0}
            onClick={() => void saveAll()}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E] bg-white hover:bg-[#CCFBF1] px-3 text-xs font-bold text-[#0F766E] disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan Buku Nilai
          </button>

          <button
            type="button"
            disabled={isLocked || saving || rows.length === 0 || assessments.length === 0}
            onClick={requestApplyToFinal}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
          >
            <span>Terapkan ke Nilai Akhir</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isLocked && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>Nilai Akhir Semester Terkunci:</strong> Perubahan skor dan rumus dinonaktifkan, namun Anda tetap dapat mencetak Daftar Nilai A4 atau mengunduh Excel.
          </span>
        </div>
      )}

      {/* Pengaturan Rumus & Acuan Interval KKTP (Ringkas & Dapat Dibuka/Tutup) */}
      <details className="bg-white rounded-lg border border-wan-line shadow-sm px-3.5 py-2.5 text-xs">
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
            · Acuan KKTP: <strong className="font-mono text-[#0F766E]">{config.kktp_threshold}</strong>{" "}
            <span className="text-slate-400">(Klik untuk ubah)</span>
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

          <div className="space-y-1">
            <div className="flex items-center justify-between font-bold text-wan-ink">
              <span>Acuan Interval KKTP (Penentu T &amp; R)</span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#CCFBF1] text-[#0F766E]">
                {config.kktp_threshold}
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={95}
              disabled={isLocked}
              value={config.kktp_threshold}
              onChange={(e) => updateConfigPatch({ kktp_threshold: Number(e.target.value) })}
              className="w-full accent-[#0F766E]"
            />
            <p className="text-[11px] text-slate-500">
              Bukan KKM kaku; digunakan sebagai acuan rekomendasi TP Optimal (T) dan Perlu Peningkatan (R).
            </p>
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
      ) : assessments.length === 0 ? (
        <div className="bg-white rounded-lg border border-wan-line p-6 text-center space-y-3">
          <div className="font-display font-bold text-base text-wan-ink">
            Belum Ada Kolom Penilaian pada Mata Pelajaran Ini
          </div>
          <p className="text-xs text-wan-slate max-w-xl mx-auto">
            Klik <strong>Buat Kolom dari TP</strong> untuk membuat kolom Sumatif Lingkup Materi (SLM) dan SAS otomatis dari daftar TP semester aktif, atau klik <strong>Tambah Penilaian</strong> untuk menambah kolom satu per satu.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={isLocked || displayedTps.length === 0}
              onClick={requestGenerateFromTps}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 text-xs font-bold disabled:bg-slate-200 disabled:text-slate-500"
            >
              <Sparkles className="w-3.5 h-3.5" /> Buat Kolom dari TP ({displayedTps.length} TP)
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={() => {
                setNewCategory("SUMATIF_TP");
                setNewTpId(displayedTps[0]?.id ?? tps[0]?.id ?? "");
                setShowAddModal(true);
              }}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-wan-mist px-4 text-xs font-bold text-wan-ink"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Manual
            </button>
          </div>
        </div>
      ) : (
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
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            disabled={isLocked}
                            value={val ?? ""}
                            placeholder="—"
                            onChange={(e) => updateScore(rIdx, col.id, e.target.value)}
                            className="w-full h-9 rounded border border-slate-300 px-2 text-center font-mono font-bold text-xs"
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
          <div className="hidden md:block bg-white rounded-lg border border-slate-300 shadow-sm overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-900 border-b-2 border-slate-300">
                <tr>
                  <th className="px-3 py-2.5 text-left w-10">No</th>
                  <th className="px-3 py-2.5 text-left min-w-[165px]">Nama Siswa</th>
                  {assessments.map((col) => {
                    const tp = col.tp_id ? tpMap.get(col.tp_id) : null;
                    return (
                      <th
                        key={col.id}
                        title={getColumnTooltip(col)}
                        className={`px-2.5 py-2 text-center border-l border-slate-200 min-w-[98px] cursor-help ${
                          col.category === "FORMATIF" ? "bg-slate-50 text-slate-600" : ""
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span className="font-bold">{col.title}</span>
                          {!isLocked && (
                            <button
                              type="button"
                              onClick={() => requestDeleteColumn(col)}
                              title={`Hapus kolom ${col.title}`}
                              className="p-0.5 rounded text-rose-600 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="text-[10px] font-medium">
                          {col.category === "FORMATIF" ? (
                            <span className="text-slate-500">Formatif · Pantauan</span>
                          ) : tp ? (
                            <span className="font-mono text-[#0F766E] font-bold">{tp.tp_code}</span>
                          ) : (
                            <span className="text-slate-600">{col.category}</span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                  <th
                    title="Hasil pembulatan nilai akhir sumatif (0–100)"
                    className="px-3 py-2.5 text-center border-l border-slate-300 bg-[#CCFBF1] text-[#0A0E16] w-24 cursor-help"
                  >
                    Nilai Akhir
                  </th>
                  <th
                    title="T = TP Tercapai Optimal; R = TP Perlu Peningkatan"
                    className="px-3 py-2.5 text-left min-w-[170px] bg-wan-mist cursor-help"
                  >
                    Rekomendasi T &amp; R
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r, rIdx) => {
                  const comp = computeGradebookRow(assessments, r.scores, config, validTpIds);
                  return (
                    <tr key={r.student_enrollment_id} className="hover:bg-wan-mist">
                      <td className="px-3 py-2 font-mono">{r.attendance_number ?? rIdx + 1}</td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-wan-ink">{r.student_name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          NISN: {r.nisn || "-"}
                        </div>
                        {comp.missingSumatifCount > 0 && (
                          <div className="text-[10px] text-amber-700 font-medium">
                            {comp.missingSumatifCount} kolom sumatif kosong (dilewati)
                          </div>
                        )}
                      </td>
                      {assessments.map((col) => {
                        const val = r.scores[col.id];
                        const isLow =
                          col.category === "SUMATIF_TP" &&
                          val !== null &&
                          val !== undefined &&
                          val < config.kktp_threshold;
                        return (
                          <td
                            key={col.id}
                            className="px-2 py-2 text-center border-l border-slate-200"
                          >
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              disabled={isLocked}
                              value={val ?? ""}
                              placeholder="—"
                              onChange={(e) => updateScore(rIdx, col.id, e.target.value)}
                              className={`w-16 h-8 rounded border px-1.5 text-center font-mono font-bold text-xs focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 ${
                                isLow
                                  ? "border-amber-400 bg-amber-50 text-amber-900"
                                  : "border-slate-300 bg-white"
                              }`}
                            />
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-center border-l border-slate-300 bg-[#CCFBF1]/35">
                        <span className="inline-block min-w-[2.4rem] px-2 py-1 rounded bg-[#0A0E16] text-[#2DD4BF] font-mono font-bold text-xs">
                          {comp.finalScore ?? "-"}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {comp.optimalTpIds.map((id) => {
                            const tp = tpMap.get(id);
                            return (
                              <span
                                key={`T-${id}`}
                                title={tp ? `Tercapai Optimal (T) — ${tp.tp_code}: ${tp.description}` : "Optimal (T)"}
                                className="cursor-help px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 font-mono text-[11px] font-bold"
                              >
                                T:{tp?.tp_code ?? "TP"}
                              </span>
                            );
                          })}
                          {comp.improvementTpIds.map((id) => {
                            const tp = tpMap.get(id);
                            return (
                              <span
                                key={`R-${id}`}
                                title={tp ? `Perlu Peningkatan (R) — ${tp.tp_code}: ${tp.description}` : "Perlu Peningkatan (R)"}
                                className="cursor-help px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-mono text-[11px] font-bold"
                              >
                                R:{tp?.tp_code ?? "TP"}
                              </span>
                            );
                          })}
                          {comp.optimalTpIds.length === 0 && comp.improvementTpIds.length === 0 && (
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
      )}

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
    </div>
  );
});
