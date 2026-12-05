import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Download, Info, Layers, Loader2, Lock, Plus, Save, Trash2, Upload } from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ActionLoadingBar } from "../components/LoadingScreen";
import type {
  AcademicYear,
  AttendanceAndNoteRow,
  ClassGroup,
  ExcelImportResult,
  Extracurricular,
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
  const [confirmImport, setConfirmImport] = useState(false);
  const [rows, setRows] = useState<SubjectGradeRow[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [pendingSubjectId, setPendingSubjectId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingGrades, setLoadingGrades] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [importRes, setImportRes] = useState<ExcelImportResult | null>(null);

  const classId = activeClass?.id ?? "";
  const isLocked = Boolean(activeYear?.is_final_locked);
  const loadSeqRef = useRef(0);

  function parseScoreInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(100, Math.round(n)));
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
    try {
      const [gradeRows, tpList, prog] = await Promise.all([
        api.listSubjectGrades(academicYearId, classId, subjectId, "AKHIR_SEMESTER"),
        api.listTujuanPembelajaran(academicYearId, subjectId, activeClass?.grade_level_id),
        api.listSubjectGradeProgress(academicYearId, classId, "AKHIR_SEMESTER"),
      ]);
      if (seq !== loadSeqRef.current) return;
      setRows(gradeRows);
      setTps(tpList);
      setSubjectProgress(prog);
      setIsDirty(false);
    } catch (e) {
      if (seq === loadSeqRef.current) {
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

  function getRowTpFlags(r: SubjectGradeRow) {
    const scoreNum = r.final_score ?? null;
    const is100 = scoreNum === 100;
    const optIds = r.optimal_tp_ids ?? [];
    const impIds = is100 ? [] : r.improvement_tp_ids ?? [];
    const isValidErapor =
      scoreNum === null
        ? null
        : displayedTps.length === 0
        ? true
        : is100
        ? optIds.length > 0 && impIds.length === 0
        : displayedTps.length === 1
        ? optIds.length > 0
        : optIds.length > 0 && impIds.length > 0;
    const tpStatusHint = isValidErapor
      ? "Valid"
      : is100
      ? "Pilih ≥1 T"
      : displayedTps.length === 1
      ? "Pilih 1 T"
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
    if (isDirty && !isLocked) {
      setPendingSubjectId(nextId);
      return;
    }
    setSubjectId(nextId);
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
      const res = await api.importGradesExcel(
        academicYearId,
        subjectId,
        "AKHIR_SEMESTER",
        activeClass?.id
      );
      if (res) {
        setImportRes(res);
        setMsg(`Import selesai: ${res.success_rows} berhasil, ${res.failed_rows} gagal.`);
        await loadGrades();
        onRefresh();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setImportingExcel(false);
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

  return (
    <div className="space-y-3 w-full">
      {/* Toolbar */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={subjectId}
            onChange={(e) => handleSelectSubject(e.target.value)}
            className="h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold text-wan-ink w-full sm:w-auto sm:min-w-[260px]"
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
          {otherSemTpCount > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-wan-slate cursor-pointer select-none bg-wan-mist border border-wan-line rounded-md px-2.5 py-1.5">
              <input
                type="checkbox"
                checked={showAllSemTps}
                onChange={(e) => setShowAllSemTps(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Tampilkan juga {otherSemTpCount} TP Semester lain</span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            disabled={rows.length === 0 || importingExcel}
            onClick={handleExportExcel}
            className="h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 px-3 text-xs font-bold text-wan-ink disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            {importingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}{" "}
            Template Excel
          </button>
          <button
            type="button"
            disabled={isLocked || rows.length === 0 || importingExcel}
            onClick={() => setConfirmImport(true)}
            className="h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#2DD4BF] px-3 text-xs font-bold text-[#0A0E16] disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            {importingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}{" "}
            {importingExcel ? "Memproses..." : "Impor Excel"}
          </button>
          <button
            type="button"
            disabled={isLocked || saving || rows.length === 0}
            onClick={handleSave}
            className="col-span-2 sm:col-span-1 h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}{" "}
            {saving ? "Menyimpan..." : "Simpan Semua Nilai"}
          </button>
        </div>
      </div>

      {isLocked && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>Nilai Akhir Semester Terkunci:</strong> Penyimpanan nilai dan impor Excel dinonaktifkan pada{" "}
            {activeYear?.year_label} Semester {activeYear?.semester}. Buka kunci di menu Tahun Ajaran untuk mengubah nilai.
          </span>
        </div>
      )}

      {/* Indikator Progres Nilai */}
      {rows.length > 0 && (
        <div className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-emerald-950 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-md">
            Sudah Dinilai: {gradedCount}/{rows.length} Siswa
          </span>
          {ungradedCount > 0 ? (
            <span className="font-bold text-amber-950 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-md">
              Belum Dinilai: {ungradedCount} Siswa
            </span>
          ) : (
            <span className="font-bold text-[#0A0E16] bg-[#CCFBF1] border border-[#0F766E] px-2.5 py-0.5 rounded-md">
              Seluruh nilai angka sudah terisi
            </span>
          )}
          {incompleteTrCount > 0 && (
            <span className="font-semibold text-amber-950 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-md">
              {incompleteTrCount} siswa perlu melengkapi centang TP{" "}
              {displayedTps.length === 1 ? "Optimal (T)" : "(T & R)"}
            </span>
          )}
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
                          ? "border-rose-400 bg-rose-100 text-rose-900"
                          : "border-slate-300 bg-white"
                      }`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-bold text-emerald-950">TP Tercapai Optimal (T)</div>
                    {displayedTps.length === 0 ? (
                      <div className="text-[11px] text-slate-500">Belum ada TP</div>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto main-scroll pr-1">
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
                      <div className="space-y-1.5 max-h-40 overflow-y-auto main-scroll pr-1">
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
                    <textarea
                      rows={3}
                      disabled={isLocked}
                      value={r.final_description ?? ""}
                      placeholder="Otomatis terisi saat disimpan, atau ubah manual..."
                      onChange={(e) =>
                        updateRow(idx, {
                          final_description: e.target.value,
                          is_manual_override: true,
                        })
                      }
                      className="w-full rounded-lg border border-wan-line px-2.5 py-2 text-xs focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tampilan Tabel Desktop Input Nilai */}
          <div className="hidden md:block bg-white rounded-lg border border-slate-300 shadow-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-900 border-b-2 border-slate-300">
              <tr>
                <th className="px-3 py-3 text-left w-10">No</th>
                <th className="px-3 py-3 text-left min-w-[170px]">Nama Siswa</th>
                <th className="px-3 py-3 text-left w-28 bg-[#CCFBF1] text-[#0A0E16]">Nilai (0–100)</th>
                <th className="px-3 py-3 text-left min-w-[230px] bg-emerald-100 text-emerald-950">TP Tercapai Optimal (T)</th>
                <th className="px-3 py-3 text-left min-w-[230px] bg-amber-100 text-amber-950">TP Perlu Peningkatan (R)</th>
                <th className="px-3 py-3 text-left min-w-[250px] bg-wan-mist text-[#0A0E16]">Deskripsi Rapor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r, idx) => {
                const { scoreNum, is100, optIds, impIds, isValidErapor, tpStatusHint } = getRowTpFlags(r);

                return (
                  <tr key={r.student_enrollment_id} className="align-top hover:bg-wan-mist">
                    <td className="px-3 py-2.5 font-mono">{r.attendance_number ?? idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-wan-ink">{r.student_name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        NISN: {r.nisn || "-"} · NIS: {r.nis || "-"}
                      </div>
                    </td>
                    <td className={`px-3 py-2.5 space-y-1 ${scoreNum === null ? "bg-rose-100" : ""}`}>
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
                        className={`w-20 h-9 rounded border px-2.5 text-center font-mono font-bold focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 ${scoreNum === null ? "border-rose-400 bg-rose-50 text-rose-900" : "border-slate-300 bg-white"}`}
                      />
                      {isValidErapor !== null && (
                        <div
                          className={`text-[10px] font-semibold ${
                            isValidErapor ? "text-emerald-700" : "text-amber-700"
                          }`}
                        >
                          {isValidErapor ? "Valid e-Rapor" : tpStatusHint}
                        </div>
                      )}
                    </td>
                    <td className={`px-3 py-2.5 ${displayedTps.length > 0 && optIds.length === 0 ? "bg-rose-100" : ""}`}>
                      {displayedTps.length === 0 ? (
                        <span className="text-[11px] text-slate-400">Belum ada TP</span>
                      ) : (
                        <div className="space-y-1 max-h-36 overflow-y-auto main-scroll pr-1">
                          {displayedTps.map((tp) => {
                            const checked = optIds.includes(tp.id);
                            return (
                              <label
                                key={`T-${tp.id}`}
                                title={`${tp.tp_code} — ${tp.description}`}
                                className={`flex items-start gap-1.5 rounded border px-2 py-1 cursor-pointer text-[11px] ${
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
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {displayedTps.length === 0 ? (
                        <span className="text-[11px] text-slate-400">Belum ada TP</span>
                      ) : is100 ? (
                        <div className="rounded border border-wan-line bg-wan-mist px-2.5 py-2 text-[11px] text-slate-600">
                          Nilai 100 tidak memerlukan TP perlu peningkatan (R).
                        </div>
                      ) : (
                        <div className="space-y-1 max-h-36 overflow-y-auto main-scroll pr-1">
                          {displayedTps.map((tp) => {
                            const checked = impIds.includes(tp.id);
                            return (
                              <label
                                key={`R-${tp.id}`}
                                title={`${tp.tp_code} — ${tp.description}`}
                                className={`flex items-start gap-1.5 rounded border px-2 py-1 cursor-pointer text-[11px] ${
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
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 space-y-1.5">
                      <textarea
                        rows={3}
                        disabled={isLocked}
                        value={r.final_description ?? ""}
                        placeholder="Otomatis terisi saat disimpan, atau ubah manual..."
                        onChange={(e) =>
                          updateRow(idx, {
                            final_description: e.target.value,
                            is_manual_override: true,
                          })
                        }
                        className="w-full rounded border border-wan-line px-2.5 py-1.5 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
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
          const ok = await handleSave();
          setPendingSubjectId(null);
          if (ok && nextId) setSubjectId(nextId);
        }}
        onAlt={() => {
          const nextId = pendingSubjectId;
          setIsDirty(false);
          setPendingSubjectId(null);
          if (nextId) setSubjectId(nextId);
        }}
        onCancel={() => setPendingSubjectId(null)}
      />

      <ConfirmDialog
        open={confirmImport}
        title="Import Nilai dari Excel (.xlsx)"
        message={`Unggah nilai dari file Excel untuk mata pelajaran ${subjects.find((s) => s.id === subjectId)?.name ?? "terpilih"}?`}
        details={[
          "Baris siswa dicocokkan berdasarkan NISN atau NIS di kelas aktif.",
          "Nilai yang sudah ada pada siswa yang tercantum di file Excel akan ditimpa dengan angka & pilihan T/R dari Excel.",
          "Deskripsi capaian kompetensi otomatis dirakit ulang jika Anda tidak menimpa deskripsi secara manual.",
        ]}
        confirmLabel="Pilih File & Import"
        tone="warning"
        onConfirm={async () => {
          setConfirmImport(false);
          await handleImportExcel();
        }}
        onCancel={() => setConfirmImport(false)}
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
  const [rows, setRows] = useState<P5AssessmentRow[]>([]);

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
      const [d, p] = await Promise.all([
        api.listP5Dimensions(),
        api.listP5Projects(academicYearId, gradeLevelId),
      ]);
      if (seq !== loadMasterSeqRef.current) return;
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
  }, [academicYearId, gradeLevelId]);

  useEffect(() => {
    const seq = ++loadAssessSeqRef.current;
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
            setErr(e instanceof Error ? e.message : String(e));
          }
        });
    } else {
      setRows([]);
      setIsDirty(false);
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

  async function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    if (isLocked) return;
    const resolvedTheme = theme === "__CUSTOM__" ? customTheme.trim() : theme;
    if (!title.trim() || !resolvedTheme || targetDims.length === 0 || !activeClass) {
      setErr("Isi nama kegiatan, tema kegiatan, dan pilih minimal 1 Dimensi Profil Lulusan.");
      return;
    }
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
      setMsg(`Program kokurikuler "${created.project_title}" berhasil ditambahkan.`);
      await loadMaster();
      setSelectedProj(created.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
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
      await api.saveP5Assessments(
        rows.map((r) => ({
          student_enrollment_id: r.student_enrollment_id,
          p5_project_id: r.p5_project_id,
          p5_dimension_id: r.p5_dimension_id,
          achievement_level: r.achievement_level,
          process_note: r.process_note ?? null,
        }))
      );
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
        label={saving ? "Menyimpan asesmen kokurikuler..." : "Menghapus projek kokurikuler..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {isLocked && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>Semester Terkunci:</strong> Pembuatan/penghapusan kegiatan dan asesmen kokurikuler dikunci pada{" "}
            {activeYear?.year_label} Semester {activeYear?.semester}.
          </span>
        </div>
      )}

      {/* Buat Kegiatan Kokurikuler Baru */}
      <form
        onSubmit={handleCreateProject}
        className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-sm text-wan-ink flex items-center gap-2">
            <Layers className="w-4 h-4 text-wan-tealDeep" />
            <span>Tambah Kegiatan Kokurikuler ({activeClass.name} · {activeClass.grade_label})</span>
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-wan-ink mb-1">Bentuk Kegiatan</label>
            <select
              disabled={isLocked}
              value={activityForm}
              onChange={(e) => setActivityForm(e.target.value)}
              className="w-full h-10 rounded border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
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
                disabled={isLocked}
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                className="w-full h-10 rounded border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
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
                disabled={isLocked}
                value={customTheme}
                onChange={(e) => setCustomTheme(e.target.value)}
                placeholder="Ketik tema kegiatan sekolah Anda..."
                className="w-full h-9 rounded border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                required
              />
            )}
          </div>
          <div>
            <label className="block font-semibold text-wan-ink mb-1">Nama Kegiatan Kokurikuler</label>
            <div className="flex gap-2">
              <input
                disabled={isLocked}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Misalnya: Kebun Sekolah (Cabai & Ubi)"
                className="flex-1 h-10 rounded border border-wan-line px-3 disabled:bg-slate-100 disabled:text-slate-500"
                required
              />
              <button
                type="submit"
                disabled={isLocked || creatingProj}
                className="h-10 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold shrink-0 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
              >
                {creatingProj && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{creatingProj ? "Membuat..." : "+ Buat"}</span>
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="font-semibold text-wan-ink mb-2">
            Pilih Dimensi Profil Lulusan yang Difokuskan (tidak harus semua 8 dimensi):
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {dims.map((d) => {
              const checked = targetDims.includes(d.id);
              return (
                <label
                  key={d.id}
                  className={`flex items-start gap-2 rounded border p-2.5 transition-colors ${
                    isLocked ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                  } ${
                    checked
                      ? "bg-[#CCFBF1] border-[#0F766E] text-wan-ink"
                      : "bg-white border-wan-line text-wan-slate hover:bg-wan-mist"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={isLocked}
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
      </form>

      {/* Asesmen Siswa */}
      {projects.length === 0 ? (
        <EmptyStateBanner
          tone="info"
          title="Belum Ada Kegiatan Kokurikuler Terdaftar"
          description="Buat minimal 1 kegiatan kokurikuler pada formulir di atas (misalnya Kebun Sekolah, Pemilahan Sampah, atau 7 Kebiasaan Anak Indonesia Hebat) untuk menilai dimensi profil lulusan siswa."
        />
      ) : (
        <div className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={selectedProj}
                onChange={(e) => handleSelectProject(e.target.value)}
                className="h-10 sm:h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold w-full sm:w-auto sm:min-w-[260px]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.project_title} · {p.theme_name}
                  </option>
                ))}
              </select>
              {activeProject && (
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => setConfirmDeleteProj(activeProject)}
                  className="h-9 inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 text-xs font-semibold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus Kegiatan
                </button>
              )}
              {rows.length > 0 && (
                <span className="h-9 inline-flex items-center rounded-lg bg-[#CCFBF1] border border-[#0F766E] px-2.5 text-xs font-semibold text-[#0A0E16]">
                  Terisi catatan: {filledKokurikulerNotes}/{rows.length}
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={isLocked || saving || rows.length === 0}
              onClick={handleSaveScores}
              className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 text-xs font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? "Menyimpan..." : "Simpan Asesmen Kokurikuler"}</span>
            </button>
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

          {rows.length === 0 ? (
            <EmptyStateBanner
              title="Belum Ada Siswa Terdaftar di Kelas Aktif"
              description="Tambahkan peserta didik terlebih dahulu pada menu Data Siswa sebelum mengisi asesmen kokurikuler."
              actionLabel="Buka Data Siswa"
              targetPage="students"
              onNavigate={onNavigate}
            />
          ) : (
            <>
              {/* Tampilan Kartu Mobile Kokurikuler */}
              <div className="md:hidden divide-y divide-wan-line border border-wan-line rounded-lg overflow-hidden">
                {rows.map((r, i) => (
                  <div
                    key={`m-${r.student_enrollment_id}-${r.p5_dimension_id}`}
                    className="p-3.5 space-y-2.5 text-xs bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-sm text-wan-ink">{r.student_name}</span>
                      <span className="rounded bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
                        {r.dimension_name}
                      </span>
                    </div>
                    <div>
                      <label className="block font-semibold text-wan-slate mb-1">Capaian Rubrik</label>
                      <select
                        disabled={isLocked}
                        value={r.achievement_level}
                        onChange={(e) => {
                          const val = e.target.value as P5AssessmentRow["achievement_level"];
                          setRows((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, achievement_level: val } : x
                            )
                          );
                          setIsDirty(true);
                        }}
                        className="w-full h-10 rounded-lg border border-wan-line px-2.5 bg-white font-medium disabled:bg-slate-100 disabled:text-slate-500"
                      >
                        <option value="MB">MB · Mulai Berkembang</option>
                        <option value="SB">SB · Sedang Berkembang</option>
                        <option value="BSH">BSH · Berkembang Sesuai Harapan</option>
                        <option value="SAB">SAB · Sangat Berkembang</option>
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
                        onChange={(e) => {
                          setIsDirty(true);
                          setRows((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, process_note: e.target.value } : x
                            )
                          );
                        }}
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Tampilan Tabel Desktop Kokurikuler */}
              <div className="hidden md:block overflow-x-auto border border-wan-line rounded">
              <table className="w-full text-xs">
                <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
                  <tr>
                    <th className="px-3 py-3 text-left">Nama Siswa</th>
                    <th className="px-3 py-3 text-left">Dimensi Profil Lulusan</th>
                    <th className="px-3 py-3 text-left w-60">Capaian Rubrik</th>
                    <th className="px-3 py-3 text-left">Catatan / Deskripsi Perkembangan (Opsional)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-wan-line">
                  {rows.map((r, i) => (
                    <tr key={`${r.student_enrollment_id}-${r.p5_dimension_id}`}>
                      <td className="px-3 py-2.5 font-semibold text-wan-ink">
                        {r.student_name}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-wan-tealDeep">
                        {r.dimension_name}
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          disabled={isLocked}
                          value={r.achievement_level}
                          onChange={(e) => {
                            const val = e.target.value as P5AssessmentRow["achievement_level"];
                            setRows((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, achievement_level: val } : x
                              )
                            );
                            setIsDirty(true);
                          }}
                          className="w-full h-9 rounded border border-wan-line px-2 bg-white font-medium disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="MB">MB · Mulai Berkembang</option>
                          <option value="SB">SB · Sedang Berkembang</option>
                          <option value="BSH">BSH · Berkembang Sesuai Harapan</option>
                          <option value="SAB">SAB · Sangat Berkembang</option>
                        </select>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          disabled={isLocked}
                          value={r.process_note ?? ""}
                          placeholder="Deskripsi perkembangan yang terlihat..."
                          onChange={(e) => {
                            setIsDirty(true);
                            setRows((prev) =>
                              prev.map((x, idx) =>
                                idx === i ? { ...x, process_note: e.target.value } : x
                              )
                            );
                          }}
                          className="w-full h-9 rounded border border-slate-300 bg-white px-2.5 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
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

export function EkstrakurikulerPage({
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
  onRefresh: () => void;
}) {
  const isLocked = Boolean(activeYear?.is_final_locked);
  const [students, setStudents] = useState<Student[]>([]);
  const [ekskuls, setEkskuls] = useState<Extracurricular[]>([]);
  const [rows, setRows] = useState<StudentExtracurricularRow[]>([]);
  const [newEksName, setNewEksName] = useState("");
  const [stuEnrId, setStuEnrId] = useState("");
  const [eksId, setEksId] = useState("");
  const [predicate, setPredicate] = useState("Sangat Baik");
  const [desc, setDesc] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<StudentExtracurricularRow | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState<StudentExtracurricularRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingTarget, setSavingTarget] = useState<"master" | "score" | null>(null);

  const classId = activeClass?.id ?? "";
  const loadSeqRef = useRef(0);

  async function loadAll() {
    const seq = ++loadSeqRef.current;
    if (!classId) {
      setStudents([]);
      setRows([]);
      setStuEnrId("");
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
      setStuEnrId((prev) =>
        stList.some((s) => s.enrollment_id === prev) ? prev : stList[0]?.enrollment_id ?? ""
      );
    } catch (e) {
      if (seq === loadSeqRef.current) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    }
  }

  useEffect(() => {
    loadAll();
  }, [academicYearId, classId]);

  async function handleAddMasterEkskul(e: FormEvent) {
    e.preventDefault();
    if (isLocked || !newEksName.trim()) return;
    setErr(null);
    setSaving(true);
    setSavingTarget("master");
    try {
      const created = await api.createExtracurricular(newEksName);
      setNewEksName("");
      setEksId(created.id);
      setMsg(`Ekstrakurikuler "${created.name}" ditambahkan.`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
      setSavingTarget(null);
    }
  }

  const existingEntry = useMemo(
    () =>
      rows.find(
        (r) => r.student_enrollment_id === stuEnrId && r.extracurricular_id === eksId
      ) ?? null,
    [rows, stuEnrId, eksId]
  );

  async function commitSaveScore() {
    if (isLocked || !stuEnrId || !eksId) return;
    setErr(null);
    setSaving(true);
    setSavingTarget("score");
    try {
      await api.saveStudentExtracurricular({
        student_enrollment_id: stuEnrId,
        extracurricular_id: eksId,
        predicate,
        description: desc,
      });
      setDesc("");
      setConfirmOverwrite(null);
      setMsg(
        existingEntry
          ? "Nilai ekstrakurikuler siswa berhasil diperbarui."
          : "Nilai ekstrakurikuler berhasil disimpan."
      );
      await loadAll();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmOverwrite(null);
    } finally {
      setSaving(false);
      setSavingTarget(null);
    }
  }

  async function handleSaveScore(e: FormEvent) {
    e.preventDefault();
    if (isLocked || !stuEnrId || !eksId) return;
    if (existingEntry) {
      setConfirmOverwrite(existingEntry);
      return;
    }
    await commitSaveScore();
  }

  async function handleDeleteRow() {
    if (isLocked || !confirmDelete?.id) return;
    setDeleting(true);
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

  return (
    <div className="space-y-3 w-full">
      {isLocked && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>Semester Terkunci:</strong> Penambahan dan penghapusan nilai ekstrakurikuler dikunci pada{" "}
            {activeYear?.year_label} Semester {activeYear?.semester}.
          </span>
        </div>
      )}
      <ActionLoadingBar
        active={saving || deleting}
        label={saving ? "Menyimpan data ekstrakurikuler..." : "Menghapus entri ekstrakurikuler..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {students.length > 0 && (
        <div className="rounded-lg border border-wan-line bg-white px-3.5 py-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#0A0E16] bg-[#CCFBF1] border border-[#0F766E] px-2.5 py-0.5 rounded-md">
            Sudah Memiliki Nilai Ekstrakurikuler: {uniqueEkskulStudents}/{students.length} Siswa ({rows.length} entri)
          </span>
          {students.length > uniqueEkskulStudents && (
            <span className="font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-md">
              Belum diisi ekstrakurikuler: {students.length - uniqueEkskulStudents} siswa
            </span>
          )}
        </div>
      )}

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
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <form
              onSubmit={handleAddMasterEkskul}
              className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-2.5"
            >
              <h3 className="font-display font-bold text-sm text-wan-ink">
                Master Ekstrakurikuler
              </h3>
              <div className="flex gap-2">
                <input
                  disabled={isLocked || saving}
                  value={newEksName}
                  onChange={(e) => setNewEksName(e.target.value)}
                  placeholder="Misalnya: Tari / Pencak Silat"
                  className="flex-1 h-9 rounded-lg border border-wan-line px-3 text-xs disabled:bg-slate-100 disabled:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={isLocked || saving || !newEksName.trim()}
                  className="h-9 inline-flex items-center justify-center rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-semibold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                >
                  {saving && savingTarget === "master" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {ekskuls.map((ex) => (
                  <span
                    key={ex.id}
                    className="rounded-full bg-slate-100 border border-wan-line px-2.5 py-0.5 text-[11px] font-medium text-wan-ink"
                  >
                    {ex.name}
                  </span>
                ))}
              </div>
            </form>

            <form
              onSubmit={handleSaveScore}
              className="lg:col-span-2 bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-2.5 text-xs"
            >
              <h3 className="font-display font-bold text-sm text-wan-ink">
                Input Nilai Ekstrakurikuler ({activeClass.name})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <select
                  disabled={isLocked || saving}
                  value={stuEnrId}
                  onChange={(e) => setStuEnrId(e.target.value)}
                  className="h-10 rounded border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.enrollment_id ?? ""}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
                <select
                  disabled={isLocked || saving}
                  value={eksId}
                  onChange={(e) => setEksId(e.target.value)}
                  className="h-10 rounded border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {ekskuls.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
                <select
                  disabled={isLocked || saving}
                  value={predicate}
                  onChange={(e) => setPredicate(e.target.value)}
                  className="h-10 rounded border border-wan-line px-3 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option>Sangat Baik</option>
                  <option>Baik</option>
                  <option>Cukup</option>
                  <option>Kurang</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  disabled={isLocked || saving}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Keterangan keaktifan siswa dalam ekstrakurikuler..."
                  className="flex-1 h-10 rounded border border-slate-300 bg-white px-3 focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={isLocked || saving || !stuEnrId || !eksId}
                  className="w-full sm:w-auto h-10 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-5 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                >
                  {saving && savingTarget === "score" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {saving && savingTarget === "score"
                      ? "Menyimpan..."
                      : existingEntry
                      ? "Perbarui Nilai Ekstrakurikuler"
                      : "Simpan Nilai Ekstrakurikuler"}
                  </span>
                </button>
              </div>
              {existingEntry && !isLocked && (
                <div className="rounded-md bg-amber-50 border border-amber-300 px-3 py-1.5 text-[11px] text-amber-900">
                  <strong>Catatan:</strong> {existingEntry.student_name} sudah memiliki nilai{" "}
                  <strong>{existingEntry.extracurricular_name}</strong> ({existingEntry.predicate}).
                  Menyimpan akan menimpa entri tersebut.
                </div>
              )}
            </form>
          </div>

          <div className="bg-white rounded-lg border border-wan-line overflow-hidden">
            {rows.length === 0 ? (
              <div className="p-4">
                <EmptyStateBanner
                  tone="info"
                  title="Belum Ada Nilai Ekstrakurikuler Tercatat"
                  description="Gunakan formulir di atas untuk menambahkan predikat dan catatan ekstrakurikuler bagi siswa kelas Anda."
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

      <ConfirmDialog
        open={Boolean(confirmOverwrite)}
        title="Perbarui Nilai Ekstrakurikuler yang Sudah Ada"
        message={`Siswa "${confirmOverwrite?.student_name ?? ""}" sudah memiliki catatan untuk ekstrakurikuler "${confirmOverwrite?.extracurricular_name ?? ""}". Timpa dengan predikat "${predicate}"?`}
        details={[
          `Data lama: Predikat "${confirmOverwrite?.predicate ?? "-"}" · Keterangan: "${confirmOverwrite?.description || "-"}"`,
          `Data baru: Predikat "${predicate}" · Keterangan: "${desc.trim() || "-"}"`,
        ]}
        confirmLabel="Ya, Perbarui"
        tone="warning"
        busy={saving}
        onConfirm={commitSaveScore}
        onCancel={() => setConfirmOverwrite(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Hapus Nilai Ekstrakurikuler"
        message={`Hapus catatan ekstrakurikuler "${confirmDelete?.extracurricular_name ?? ""}" milik ${confirmDelete?.student_name ?? ""}?`}
        details={[
          "Data predikat dan keterangan ekstrakurikuler tersebut akan dihapus dari Rapor PDF & lampiran Ekspor e-Rapor SD semester ini.",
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
  const gradeNum = Number(activeClass?.grade_label?.match(/\d+/)?.[0] ?? 0);
  const isGrade6 = gradeNum === 6;
  const defaultNextGradeLabel =
    gradeNum >= 1 && gradeNum < 6 ? `Kelas ${gradeNum + 1}` : "";
  const loadSeqRef = useRef(0);

  function parseNonNegativeInt(raw: string): number {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.floor(n);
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
    if (classId) {
      api
        .listAttendanceAndNotes(classId, "AKHIR_SEMESTER")
        .then((list) => {
          if (seq !== loadSeqRef.current) return;
          setRows(list);
          setIsDirty(false);
        })
        .catch((e) => {
          if (seq === loadSeqRef.current) {
            setErr(e instanceof Error ? e.message : String(e));
          }
        });
    } else {
      setRows([]);
      setIsDirty(false);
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
      <div className="bg-white rounded-lg border border-wan-line p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display font-bold text-sm text-wan-ink">
              Kehadiran &amp; Catatan Wali Kelas · {activeClass.name}
            </h3>
            {rows.length > 0 && (
              <span className="rounded-md bg-[#CCFBF1] border border-[#0F766E] px-2 py-0.5 text-[11px] font-semibold text-[#0A0E16]">
                Terisi Catatan: {filledNotesCount}/{rows.length}
              </span>
            )}
          </div>
          <p className="text-xs text-wan-slate">
            Isi rekap Sakit, Izin, Tanpa Keterangan (Alpa), Catatan Wali Kelas, serta Status Kenaikan
            Kelas / Kelulusan.
          </p>
        </div>
        <button
          type="button"
          disabled={isLocked || saving || rows.length === 0}
          onClick={handleSave}
          className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 text-xs font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? "Menyimpan..." : "Simpan Kehadiran & Catatan"}</span>
        </button>
      </div>

      {isLocked && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>Semester Terkunci:</strong> Kehadiran, catatan wali kelas, dan status kenaikan kelas dikunci pada{" "}
            {activeYear?.year_label} Semester {activeYear?.semester}.
          </span>
        </div>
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
                        step={1}
                        disabled={isLocked}
                        value={r[item.field]}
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
                        step={1}
                        disabled={isLocked}
                        value={r[field]}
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
