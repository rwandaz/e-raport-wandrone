import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type { ClassGroup, Student } from "../types";
import {
  matchRombelToClassName,
  type ParsedStudentsExcelResult,
} from "../utils/eraporSdBridge";
import {
  analyzeStudentExcelImport,
  applyStudentImportPolicy,
  type StudentExcelImportDecision,
  type StudentExcelImportRow,
  type StudentImportPolicyMode,
} from "../utils/eraporSyncProtections";
import { ModalDialog } from "./ModalDialog";

interface StudentImportPreviewModalProps {
  open: boolean;
  fileName: string;
  parsed: ParsedStudentsExcelResult | null;
  existingStudents: Student[];
  activeClass: ClassGroup | null;
  gradeNumber?: number;
  busy?: boolean;
  onClose: () => void;
  onConfirmApply: (params: {
    rows: StudentExcelImportRow[];
    skipAttendanceOverwrite: boolean;
  }) => void | Promise<void>;
}

type ViewTab = "all" | "updates" | "new" | "skipped" | "ambiguous";

export function StudentImportPreviewModal({
  open,
  fileName,
  parsed,
  existingStudents,
  activeClass,
  gradeNumber,
  busy = false,
  onClose,
  onConfirmApply,
}: StudentImportPreviewModalProps) {
  const [selectedRombel, setSelectedRombel] = useState<string>("");
  const [confirmAllRombels, setConfirmAllRombels] = useState(false);
  const [policyMode, setPolicyMode] = useState<StudentImportPolicyMode | null>(null);
  const policyModeRef = useRef<StudentImportPolicyMode | null>(null);
  const [rows, setRows] = useState<StudentExcelImportRow[]>([]);
  const [viewTab, setViewTab] = useState<ViewTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [genderFilter, setGenderFilter] = useState<"ALL" | "L" | "P">("ALL");

  const rombelMatchResult = useMemo(() => {
    if (!parsed || !parsed.hasRombelColumn) {
      return { matched: "__ALL__", autoMatched: true };
    }
    const names = parsed.detectedRombels.map((r) => r.name);
    const matched = activeClass
      ? matchRombelToClassName(names, activeClass.name, gradeNumber)
      : null;
    if (matched) return { matched, autoMatched: true };
    if (names.length === 1) return { matched: names[0], autoMatched: false };
    return { matched: "", autoMatched: false };
  }, [parsed, activeClass, gradeNumber]);

  useEffect(() => {
    if (!open || !parsed) return;
    setSelectedRombel(rombelMatchResult.matched);
    setConfirmAllRombels(false);
    setPolicyMode(null);
    policyModeRef.current = null;
    setViewTab("all");
    setSearchQuery("");
    setGenderFilter("ALL");
  }, [open, parsed, rombelMatchResult.matched]);

  const filteredIncoming = useMemo(() => {
    if (!parsed) return [];
    if (parsed.hasRombelColumn && !selectedRombel) return [];
    if (!parsed.hasRombelColumn || selectedRombel === "__ALL__") {
      return parsed.students;
    }
    return parsed.students.filter((s) => (s.rombel || "") === selectedRombel);
  }, [parsed, selectedRombel]);

  useEffect(() => {
    if (!open || !parsed || !activeClass) {
      setRows([]);
      return;
    }
    const analyzed = analyzeStudentExcelImport({
      incomingList: filteredIncoming,
      existingStudents,
      activeClassGroupId: activeClass.id,
      policy: policyModeRef.current ?? "only_new",
      skipAttendanceDiff: parsed.hasGlobalRowNumbers,
    });
    setRows(analyzed);
  }, [open, parsed, activeClass, filteredIncoming, existingStudents]);

  function handleSelectRombel(nextRombel: string) {
    setSelectedRombel(nextRombel);
    setConfirmAllRombels(false);
  }

  function handlePolicyChange(nextPolicy: StudentImportPolicyMode) {
    setPolicyMode(nextPolicy);
    policyModeRef.current = nextPolicy;
    setRows((prev) => applyStudentImportPolicy(prev, nextPolicy));
  }

  function updateRowDecision(
    rowKey: string,
    decision: StudentExcelImportDecision,
    manualPairStudentId?: string
  ) {
    setRows((prev) =>
      prev.map((r) =>
        r.rowKey === rowKey
          ? {
              ...r,
              decision,
              manualPairStudentId: manualPairStudentId ?? r.manualPairStudentId,
            }
          : r
      )
    );
  }

  const stats = useMemo(() => {
    let newCount = 0;
    let updateCount = 0;
    let updateFieldCount = 0;
    let existingMatchedCount = 0;
    let existingWithDiffCount = 0;
    let skippedCount = 0;
    let ambiguousCount = 0;
    let unresolvedPairCount = 0;

    for (const r of rows) {
      if (r.matchedStudent) {
        existingMatchedCount++;
        if (r.fieldDiffs.length > 0) existingWithDiffCount++;
      }
      if (r.matchKind === "AMBIGUOUS") ambiguousCount++;
      if (r.decision === "import_new") newCount++;
      else if (
        r.decision === "update_overwrite" ||
        r.decision === "update_fill_empty" ||
        r.decision === "enroll_only" ||
        r.decision === "pair_manual"
      ) {
        updateCount++;
        if (r.decision === "update_overwrite") updateFieldCount += r.fieldDiffs.length;
        else if (r.decision === "update_fill_empty") {
          updateFieldCount += r.fieldDiffs.filter((d) => d.isFillEmpty).length;
        }
        if (r.decision === "pair_manual" && !r.manualPairStudentId) {
          unresolvedPairCount++;
        }
      } else {
        skippedCount++;
      }
    }

    return {
      total: rows.length,
      newCount,
      updateCount,
      updateFieldCount,
      existingMatchedCount,
      existingWithDiffCount,
      skippedCount,
      ambiguousCount,
      unresolvedPairCount,
      actionableCount: newCount + updateCount - unresolvedPairCount,
    };
  }, [rows]);

  const isUpdatePreviewRow = (r: StudentExcelImportRow) =>
    r.decision === "update_overwrite" ||
    r.decision === "update_fill_empty" ||
    r.decision === "enroll_only" ||
    r.decision === "pair_manual" ||
    (Boolean(r.matchedStudent) && r.fieldDiffs.length > 0);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (viewTab === "new" && r.decision !== "import_new") return false;
      if (viewTab === "updates" && !isUpdatePreviewRow(r)) return false;
      if (viewTab === "ambiguous" && r.matchKind !== "AMBIGUOUS") return false;
      if (viewTab === "skipped" && r.decision !== "skip") return false;
      if (genderFilter !== "ALL" && r.incoming.gender !== genderFilter) return false;
      if (q) {
        const hay = `${r.incoming.full_name} ${r.incoming.nis ?? ""} ${r.incoming.nisn ?? ""} ${r.incoming.rombel ?? ""} ${r.matchedStudent?.full_name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, viewTab, searchQuery, genderFilter]);

  function handleBulkVisibleSelection(include: boolean) {
    const visibleKeySet = new Set(visibleRows.map((r) => r.rowKey));
    const fallbackPolicy = policyMode ?? "update_fill_empty";
    setRows((prev) =>
      prev.map((r) => {
        if (!visibleKeySet.has(r.rowKey)) return r;
        if (!include) {
          return { ...r, decision: "skip" };
        }
        if (r.matchKind === "NEW") return { ...r, decision: "import_new" };
        if (r.matchedStudent) {
          if (fallbackPolicy === "only_new") {
            return {
              ...r,
              decision: r.enrollmentScope === "SCHOOL_MASTER" ? "enroll_only" : "update_fill_empty",
            };
          }
          return {
            ...r,
            decision: fallbackPolicy,
          };
        }
        return r;
      })
    );
  }

  if (!parsed || !activeClass) return null;

  const formatLabel =
    parsed.sourceFormat === "dapodik_daftar_pd"
      ? "Ekspor Dapodik (Daftar Peserta Didik)"
      : parsed.sourceFormat === "erapor_nilai"
      ? "Format Nilai E-Raport Dapodik (f_nilai)"
      : parsed.sourceFormat === "template_wandrone"
      ? "Template Excel E-Raport WanDrone"
      : "File Excel Siswa";

  return (
    <ModalDialog
      open={open}
      title="Konfirmasi Impor Data Siswa"
      subtitle={`${fileName} · Target kelas: ${activeClass.name}`}
      fullScreen
      busy={busy}
      onClose={onClose}
    >
      <div className="flex-1 min-h-0 flex flex-col bg-slate-50 text-xs sm:text-[13px]">
        {/* Header Kontrol Ringkas (Sticky di atas tabel) */}
        <div className="bg-white border-b border-wan-line px-4 sm:px-6 py-3 space-y-2.5 shrink-0">
          {/* Baris 1: Sumber File & 1 Filter Rombel */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] text-[#2DD4BF] px-2.5 py-1 text-xs font-semibold">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {formatLabel}
              </span>
              <span className="text-xs text-wan-slate">
                Total di file: <strong className="text-wan-ink">{parsed.students.length} siswa</strong>
                {parsed.hasRombelColumn && (
                  <>
                    {" "}
                    · <strong className="text-wan-ink">{parsed.detectedRombels.length} rombel</strong>
                  </>
                )}
              </span>
              <span className="inline-flex items-center rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-medium text-sky-900">
                Belum disimpan ke aplikasi
              </span>
              {parsed.hasGlobalRowNumbers && (
                <span className="hidden xl:inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">
                  No. urut otomatis per rombel
                </span>
              )}
            </div>

            {parsed.hasRombelColumn ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-wan-ink">
                  <Filter className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>Rombel File:</span>
                </label>
                <select
                  value={selectedRombel}
                  onChange={(e) => handleSelectRombel(e.target.value)}
                  disabled={busy}
                  className={`h-8 rounded-lg border bg-white px-2.5 text-xs font-semibold text-wan-ink ${
                    !selectedRombel
                      ? "border-amber-500 ring-2 ring-amber-200"
                      : "border-wan-line focus:border-[#0F766E] focus:outline-none"
                  }`}
                >
                  {parsed.detectedRombels.length > 1 && (
                    <option value="">
                      -- Pilih Kelas / Rombel ({parsed.detectedRombels.length} terdeteksi) --
                    </option>
                  )}
                  {parsed.detectedRombels.map((rb) => (
                    <option key={rb.name} value={rb.name}>
                      {rb.name} ({rb.count} siswa)
                    </option>
                  ))}
                  <option value="__ALL__">
                    Semua Rombel ({parsed.students.length} siswa)
                  </option>
                </select>
                {rombelMatchResult.autoMatched && selectedRombel && selectedRombel !== "__ALL__" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <CheckCircle2 className="w-3 h-3" />
                    Sesuai {activeClass.name}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs text-slate-600">
                Semua <strong>{parsed.students.length} siswa</strong> akan dicocokkan ke{" "}
                <strong>{activeClass.name}</strong>.
              </span>
            )}
          </div>

          {parsed.hasRombelColumn && !rombelMatchResult.autoMatched && (
            <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {!selectedRombel ? (
                  <>
                    Nama kelas aktif <strong>"{activeClass.name}"</strong> tidak cocok otomatis dengan
                    daftar rombel di file. <strong>Pilih salah satu rombel</strong> pada dropdown di
                    atas terlebih dahulu.
                  </>
                ) : (
                  <>
                    Nama kelas aktif <strong>"{activeClass.name}"</strong> tidak cocok otomatis dengan
                    daftar rombel di file. Pastikan pilihan{" "}
                    <strong>
                      "{selectedRombel === "__ALL__" ? "Semua Rombel" : selectedRombel}"
                    </strong>{" "}
                    sudah sesuai.
                  </>
                )}
              </span>
            </div>
          )}

          {parsed.hasRombelColumn &&
            selectedRombel === "__ALL__" &&
            parsed.detectedRombels.length > 1 && (
              <div className="rounded-lg bg-amber-50 border border-amber-400 px-3 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Mode <strong>Semua Rombel</strong> akan menggabungkan seluruh{" "}
                    {parsed.students.length} siswa ke <strong>{activeClass.name}</strong>.
                  </span>
                </div>
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmAllRombels}
                    disabled={busy}
                    onChange={(e) => setConfirmAllRombels(e.target.checked)}
                    className="rounded border-amber-500"
                  />
                  <span>Ya, gabungkan semua rombel ke {activeClass.name}</span>
                </label>
              </div>
            )}

          {/* Pilihan Update Data jika Sudah Ada di Aplikasi */}
          {stats.existingMatchedCount > 0 && (
            <div
              className={`rounded-lg border px-3 py-2.5 space-y-2 ${
                policyMode === null
                  ? "border-amber-400 bg-amber-50/80"
                  : "border-teal-300 bg-teal-50/70"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-wan-ink">
                  <RefreshCw className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  <span>
                    {stats.existingMatchedCount} siswa sudah ada di aplikasi
                    {stats.existingWithDiffCount > 0
                      ? ` (${stats.existingWithDiffCount} berbeda dengan file Dapodik)`
                      : " (data sama)"}
                  </span>
                </div>
                {policyMode === null && (
                  <span className="inline-flex items-center rounded-full bg-amber-200 text-amber-950 px-2.5 py-0.5 text-[11px] font-bold">
                    Wajib pilih salah satu
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePolicyChange("update_overwrite")}
                  className={`text-left rounded-lg border px-3 py-2 transition-all ${
                    policyMode === "update_overwrite"
                      ? "border-[#0F766E] bg-white ring-2 ring-[#0F766E]/25"
                      : "border-teal-200 bg-white/75 hover:bg-white"
                  }`}
                >
                  <div className="text-xs font-bold text-wan-ink">Update Sesuai File Dapodik</div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    Timpa kolom biodata yang berbeda dengan isi file ini.
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePolicyChange("update_fill_empty")}
                  className={`text-left rounded-lg border px-3 py-2 transition-all ${
                    policyMode === "update_fill_empty"
                      ? "border-[#0F766E] bg-white ring-2 ring-[#0F766E]/25"
                      : "border-teal-200 bg-white/75 hover:bg-white"
                  }`}
                >
                  <div className="text-xs font-bold text-wan-ink">Lengkapi Kolom Kosong Saja</div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    Pertahankan data yang sudah terisi, hanya isi yang kosong.
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePolicyChange("only_new")}
                  className={`text-left rounded-lg border px-3 py-2 transition-all ${
                    policyMode === "only_new"
                      ? "border-[#0F766E] bg-white ring-2 ring-[#0F766E]/25"
                      : "border-teal-200 bg-white/75 hover:bg-white"
                  }`}
                >
                  <div className="text-xs font-bold text-wan-ink">Jangan Update yang Sudah Ada</div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    Lewati siswa terdaftar, hanya tambahkan siswa baru.
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Baris 2: Tab Status Terpadu + Pencarian + Filter L/P + Aksi Massal */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: "Semua", count: stats.total },
                  { key: "new", label: "Baru", count: stats.newCount },
                  {
                    key: "updates",
                    label: "Update",
                    count: rows.filter(isUpdatePreviewRow).length,
                  },
                  { key: "skipped", label: "Dilewati", count: stats.skippedCount },
                  ...(stats.ambiguousCount > 0
                    ? [
                        {
                          key: "ambiguous" as const,
                          label: "Konfirmasi",
                          count: stats.ambiguousCount,
                        },
                      ]
                    : []),
                ] as { key: ViewTab; label: string; count: number }[]
              ).map((tab) => {
                const isActive = viewTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setViewTab(tab.key)}
                    className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                      isActive
                        ? "bg-[#0A0E16] border-[#0A0E16] text-white"
                        : "bg-white border-wan-line text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                        isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-48 sm:w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, NIS, NISN..."
                  className="w-full h-8 rounded-lg border border-wan-line bg-white pl-8 pr-2.5 text-xs focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as "ALL" | "L" | "P")}
                className="h-8 rounded-lg border border-wan-line bg-white px-2 text-xs font-semibold text-wan-ink"
              >
                <option value="ALL">Semua L/P</option>
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>

              <span className="text-xs text-wan-slate font-medium hidden md:inline">
                {visibleRows.length}/{rows.length} siswa
              </span>

              <div className="inline-flex items-center rounded-lg border border-wan-line bg-white overflow-hidden">
                <button
                  type="button"
                  disabled={busy || visibleRows.length === 0}
                  onClick={() => handleBulkVisibleSelection(true)}
                  className="h-8 px-2.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/60 disabled:opacity-40 border-r border-wan-line"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  disabled={busy || visibleRows.length === 0}
                  onClick={() => handleBulkVisibleSelection(false)}
                  className="h-8 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  Lewati Semua
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Tabel Pratinjau Full Height */}
        <div className="flex-1 min-h-0 px-4 sm:px-6 py-3 flex flex-col">
          <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-wan-line bg-white shadow-sm">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#0A0E16] text-slate-100 text-xs sticky top-0 z-10">
                <tr>
                  <th className="px-3.5 py-2.5 w-12 text-center font-semibold">No</th>
                  <th className="px-3.5 py-2.5 min-w-[210px] font-semibold">Siswa</th>
                  <th className="px-3.5 py-2.5 w-36 font-semibold">Status</th>
                  <th className="px-3.5 py-2.5 min-w-[280px] font-semibold">
                    Rincian Data / Perubahan
                  </th>
                  <th className="px-3.5 py-2.5 w-48 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-sm text-wan-slate">
                      {parsed.hasRombelColumn && !selectedRombel
                        ? "Pilih kelas / rombel pada dropdown di atas terlebih dahulu untuk meninjau daftar siswa."
                        : "Tidak ada baris siswa yang cocok dengan filter saat ini."}
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, idx) => {
                    const isOverwrite = row.decision === "update_overwrite";
                    const isFillEmpty = row.decision === "update_fill_empty";
                    const isSkip = row.decision === "skip";
                    const isEnrollOnly = row.decision === "enroll_only";
                    const showRombelBadge =
                      Boolean(row.incoming.rombel) &&
                      (selectedRombel === "__ALL__" || row.incoming.rombel !== selectedRombel);

                    return (
                      <tr
                        key={row.rowKey}
                        className={`align-top transition-colors ${
                          isSkip ? "bg-slate-50/70 opacity-65" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="px-3.5 py-3 text-center font-mono text-xs text-slate-500">
                          {row.assignedAttendanceNumber ?? row.incoming.attendance_number ?? idx + 1}
                        </td>

                        <td className="px-3.5 py-3 space-y-1">
                          <div className="font-bold text-sm text-slate-900 leading-snug">
                            {row.incoming.full_name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 font-mono">
                            <span>NIS: {row.incoming.nis || "-"}</span>
                            <span className="text-slate-300">·</span>
                            <span>NISN: {row.incoming.nisn || "-"}</span>
                            {row.incoming.gender && (
                              <span
                                className={`inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[11px] font-sans font-bold ${
                                  row.incoming.gender === "L"
                                    ? "bg-sky-100 text-sky-900"
                                    : "bg-pink-100 text-pink-900"
                                }`}
                              >
                                {row.incoming.gender}
                              </span>
                            )}
                            {showRombelBadge && (
                              <span className="inline-block rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[11px] font-sans font-semibold text-slate-700">
                                {row.incoming.rombel}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3.5 py-3 space-y-1">
                          {row.matchKind === "NEW" && (
                            <span className="inline-flex items-center rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-xs font-bold">
                              Siswa Baru
                            </span>
                          )}
                          {(row.matchKind === "MATCH_NISN" ||
                            row.matchKind === "MATCH_NIS" ||
                            row.matchKind === "MATCH_NAME") && (
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                row.fieldDiffs.length > 0
                                  ? "bg-teal-100 text-teal-900"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {row.matchKind === "MATCH_NISN"
                                ? "Cocok NISN"
                                : row.matchKind === "MATCH_NIS"
                                ? "Cocok NIS/NIPD"
                                : "Cocok Nama"}
                            </span>
                          )}
                          {row.matchKind === "AMBIGUOUS" && (
                            <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-xs font-bold">
                              Konfirmasi Manual
                            </span>
                          )}

                          {row.matchedStudent && (
                            <div className="text-xs text-slate-600 leading-snug">
                              <div>
                                Di aplikasi: <strong>{row.matchedStudent.full_name}</strong>
                              </div>
                              {row.enrollmentScope === "CURRENT_CLASS" && (
                                <span className="block text-emerald-700 font-medium">
                                  Sudah di {activeClass.name}
                                </span>
                              )}
                              {row.enrollmentScope === "OTHER_CLASS" && (
                                <span className="block text-amber-700 font-semibold">
                                  Terdaftar di {row.matchedStudent.class_name || "kelas lain"}
                                </span>
                              )}
                              {row.enrollmentScope === "SCHOOL_MASTER" && (
                                <span className="block text-teal-700 font-medium">
                                  Ada di data induk (belum di kelas ini)
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-3.5 py-3">
                          {row.matchKind === "NEW" && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-700 leading-relaxed">
                              <div>
                                <span className="text-slate-500">NIK:</span>{" "}
                                <span className="font-mono font-medium text-slate-900">
                                  {row.incoming.nik || "-"}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500">Agama:</span>{" "}
                                <span className="font-medium text-slate-900">
                                  {row.incoming.religion || "-"}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500">TTL:</span>{" "}
                                <span className="font-medium text-slate-900">
                                  {row.incoming.birth_place || "-"},{" "}
                                  {row.incoming.birth_date || "-"}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500">Ortu:</span>{" "}
                                <span className="font-medium text-slate-900">
                                  {row.incoming.father_name || "-"} /{" "}
                                  {row.incoming.mother_name || "-"}
                                </span>
                              </div>
                            </div>
                          )}

                          {row.matchKind === "AMBIGUOUS" && (
                            <div className="text-xs text-amber-900">{row.conflictNote}</div>
                          )}

                          {row.matchedStudent && row.fieldDiffs.length === 0 && (
                            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span>Semua kolom biodata sudah sama dengan aplikasi.</span>
                            </div>
                          )}

                          {row.matchedStudent && row.fieldDiffs.length > 0 && (
                            <div className="space-y-1">
                              {row.fieldDiffs.map((d) => {
                                const willApply =
                                  isOverwrite || (isFillEmpty && d.isFillEmpty);
                                return (
                                  <div
                                    key={d.field}
                                    className={`flex flex-wrap items-center gap-1.5 rounded-md px-2.5 py-1 text-xs border ${
                                      !willApply || isSkip || isEnrollOnly
                                        ? "bg-slate-50 border-slate-200 text-slate-500"
                                        : d.isFillEmpty
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                                        : "bg-amber-50 border-amber-200 text-amber-950"
                                    }`}
                                  >
                                    <span className="font-semibold">{d.label}:</span>
                                    <span className={!willApply ? "line-through opacity-75" : ""}>
                                      {d.oldValue ? d.oldValue : "(kosong)"}
                                    </span>
                                    <ArrowRight className="w-3 h-3 shrink-0" />
                                    <span className="font-semibold">{d.newValue}</span>
                                    {!willApply && (
                                      <span className="ml-auto text-[11px] font-medium text-slate-500">
                                        (dipertahankan)
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>

                        <td className="px-3.5 py-3 text-right">
                          {row.matchKind === "NEW" ? (
                            <div className="inline-flex items-center rounded-lg border border-wan-line bg-slate-100 p-0.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => updateRowDecision(row.rowKey, "import_new")}
                                className={`h-7 inline-flex items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                                  row.decision === "import_new"
                                    ? "bg-[#0F766E] text-white shadow-sm"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                                Impor
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => updateRowDecision(row.rowKey, "skip")}
                                className={`h-7 inline-flex items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                                  row.decision === "skip"
                                    ? "bg-slate-700 text-white shadow-sm"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                                Lewati
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-1.5 text-left">
                              <select
                                value={row.decision}
                                disabled={busy}
                                onChange={(e) =>
                                  updateRowDecision(
                                    row.rowKey,
                                    e.target.value as StudentExcelImportDecision
                                  )
                                }
                                className="w-full h-8 rounded-lg border border-wan-line bg-white px-2 text-xs font-semibold text-wan-ink"
                              >
                                {row.matchedStudent && (
                                  <>
                                    <option value="update_overwrite">
                                      Update Sesuai File Dapodik
                                    </option>
                                    <option value="update_fill_empty">
                                      Lengkapi Kolom Kosong Saja
                                    </option>
                                    {row.enrollmentScope !== "CURRENT_CLASS" && (
                                      <option value="enroll_only">
                                        Daftarkan ke Kelas Tanpa Ubah Biodata
                                      </option>
                                    )}
                                    <option value="skip">Lewati (Pertahankan Aplikasi)</option>
                                  </>
                                )}
                                {row.matchKind === "AMBIGUOUS" && (
                                  <>
                                    <option value="skip">Lewati</option>
                                    <option value="pair_manual">Pasangkan Manual...</option>
                                    <option value="import_new">Tambah sebagai Siswa Baru</option>
                                  </>
                                )}
                              </select>

                              {row.decision === "pair_manual" && (
                                <select
                                  value={row.manualPairStudentId || ""}
                                  disabled={busy}
                                  onChange={(e) =>
                                    updateRowDecision(row.rowKey, "pair_manual", e.target.value)
                                  }
                                  className="w-full h-8 rounded-lg border border-amber-300 bg-amber-50 px-2 text-xs"
                                >
                                  <option value="">-- Pilih Siswa di Aplikasi --</option>
                                  {existingStudents.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.full_name} ({s.nisn || s.nis || "Tanpa NISN"})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Sticky */}
        <div className="bg-white border-t border-wan-line px-4 sm:px-6 py-3 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-wan-slate">
            {parsed.hasRombelColumn && !selectedRombel ? (
              <span className="text-amber-800 font-semibold">
                Pilih kelas / rombel pada dropdown di atas terlebih dahulu sebelum menyimpan impor.
              </span>
            ) : selectedRombel === "__ALL__" &&
              parsed.detectedRombels.length > 1 &&
              !confirmAllRombels ? (
              <span className="text-amber-800 font-semibold">
                Centang kotak persetujuan "Semua Rombel" di atas untuk melanjutkan impor gabungan.
              </span>
            ) : stats.existingMatchedCount > 0 && policyMode === null ? (
              <span className="text-amber-800 font-semibold">
                Konfirmasi dulu: pilih apakah data yang sudah ada akan diupdate atau dilewati di atas.
              </span>
            ) : stats.unresolvedPairCount > 0 ? (
              <span className="text-rose-700 font-semibold">
                Ada {stats.unresolvedPairCount} baris "Pasangkan Manual" yang belum memilih siswa.
              </span>
            ) : (
              <span>
                Siap memproses <strong>{stats.actionableCount}</strong> siswa (
                <strong>{stats.newCount}</strong> baru, <strong>{stats.updateCount}</strong>{" "}
                diperbarui) ke <strong>{activeClass.name}</strong>.
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 px-4 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                busy ||
                (parsed.hasRombelColumn && !selectedRombel) ||
                (selectedRombel === "__ALL__" &&
                  parsed.detectedRombels.length > 1 &&
                  !confirmAllRombels) ||
                (stats.existingMatchedCount > 0 && policyMode === null) ||
                stats.actionableCount === 0 ||
                stats.unresolvedPairCount > 0
              }
              onClick={() =>
                onConfirmApply({
                  rows,
                  skipAttendanceOverwrite: parsed.hasGlobalRowNumbers,
                })
              }
              className="inline-flex items-center justify-center gap-2 h-9 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-4 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {busy
                  ? "Menyimpan..."
                  : parsed.hasRombelColumn && !selectedRombel
                  ? "Pilih Rombel di Atas"
                  : selectedRombel === "__ALL__" &&
                    parsed.detectedRombels.length > 1 &&
                    !confirmAllRombels
                  ? "Setujui Semua Rombel di Atas"
                  : stats.existingMatchedCount > 0 && policyMode === null
                  ? "Pilih Konfirmasi Update di Atas"
                  : stats.actionableCount === 0
                  ? "Tidak Ada Data untuk Diimpor"
                  : `Konfirmasi & Simpan Impor (${stats.newCount} Baru · ${stats.updateCount} Update)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
