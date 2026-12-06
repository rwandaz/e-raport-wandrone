import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  FileEdit,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api } from "../api/webApi";
import { CP_PEDOMAN_SUMMARY, formatCpRegulationLabel } from "../lib/cpPedoman";
import type {
  CapaianPembelajaran,
  GeneratedTpItem,
  GradeLevel,
  Subject,
  TujuanPembelajaran,
} from "../types";
import { lintIndonesianAcademicText } from "../utils/tpGenerator";
import { AlertBanner } from "./AlertBanner";
import { ConfirmDialog } from "./ConfirmDialog";
import { ActionLoadingBar } from "./LoadingScreen";

interface EditableGeneratedTp extends GeneratedTpItem {
  selected: boolean;
}

interface TpSaveSummary {
  total: number;
  sem1: number;
  sem2: number;
}

interface TpGeneratorPanelProps {
  academicYearId: string;
  subject: Subject;
  activeGrade: GradeLevel;
  cps: CapaianPembelajaran[];
  existingTps?: TujuanPembelajaran[];
  preselectedCpId?: string | null;
  activeSemester?: number;
  locked?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onCpsChanged?: () => Promise<void> | void;
  onSaved: (summary?: TpSaveSummary) => Promise<void> | void;
}

const KKO_PRESET_GROUPS = [
  { label: "Pemahaman", verbs: ["memahami", "mengidentifikasi", "menjelaskan", "membedakan", "menyimpulkan"] },
  { label: "Penerapan", verbs: ["menerapkan", "menghitung", "mengukur", "mempraktikkan", "menyelesaikan"] },
  { label: "Analisis & Karya", verbs: ["menganalisis", "membandingkan", "menyusun", "membuat", "menyajikan"] },
  { label: "Sikap & Komunikasi", verbs: ["membiasakan", "menunjukkan", "menghargai", "menyampaikan"] },
];

const CONTEXT_PRESETS = [
  "melalui pengamatan langsung dan diskusi kelompok",
  "menggunakan media benda konkret di lingkungan sekitar",
  "secara runtut, mandiri, dan penuh tanggung jawab",
  "dalam konteks kehidupan sehari-hari",
];

const RELIGION_CP_CODES = new Set(["PAI", "PAK", "PAKAT", "PAH", "PAB", "PAKH"]);

function matchCpToSubject(cp: CapaianPembelajaran, subject: Subject): boolean {
  const subCode = subject.code.toUpperCase();
  const subName = subject.name.toLowerCase();
  const cpCode = cp.subject_code.toUpperCase();
  const cpName = cp.subject_name.toLowerCase();
  if (cpCode === subCode) return true;
  if ((subCode === "SBD" || subCode === "SBDP" || subCode === "SENI") && cpCode.startsWith("SBD")) {
    return true;
  }
  // Cegah kecocokan silang antar 6 mata pelajaran agama (misal "Pendidikan Agama" cocok semua agama)
  if (RELIGION_CP_CODES.has(subCode) && RELIGION_CP_CODES.has(cpCode)) {
    return subCode === cpCode;
  }
  if (cpName.includes(subName) || subName.includes(cpName)) {
    // Pastikan bukan kasus agama berbeda
    const religionTokens = ["islam", "kristen", "katolik", "hindu", "buddha", "khonghucu", "konghucu"];
    const subRel = religionTokens.find((t) => subName.includes(t));
    const cpRel = religionTokens.find((t) => cpName.includes(t));
    if (subRel && cpRel && subRel !== cpRel) return false;
    return true;
  }
  return false;
}

export function TpGeneratorPanel({
  academicYearId,
  subject,
  activeGrade,
  cps,
  existingTps = [],
  preselectedCpId,
  activeSemester,
  locked = false,
  onDirtyChange,
  onCpsChanged,
  onSaved,
}: TpGeneratorPanelProps) {
  const [stepPage, setStepPage] = useState<1 | 2>(1);
  const [cpMode, setCpMode] = useState<"CATALOG" | "CUSTOM">("CATALOG");
  const [cpId, setCpId] = useState("");
  const [cpSearch, setCpSearch] = useState("");
  const [customCpText, setCustomCpText] = useState("");
  const [customManuallyEdited, setCustomManuallyEdited] = useState(false);

  // Pembuat CP Mandiri ringkas (Elemen + KKO + Materi + Konteks)
  const [cpElementInput, setCpElementInput] = useState("");
  const [selectedKkos, setSelectedKkos] = useState<string[]>(["memahami"]);
  const [cpMateriInput, setCpMateriInput] = useState("");
  const [cpContextInput, setCpContextInput] = useState("");
  const [savingCustomCp, setSavingCustomCp] = useState(false);
  const [confirmDeleteCp, setConfirmDeleteCp] = useState<CapaianPembelajaran | null>(null);
  const [deletingCp, setDeletingCp] = useState(false);

  const [semesterMode, setSemesterMode] = useState<"SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT">("AUTO_SPLIT");
  const [style, setStyle] = useState<"RAPOR" | "ATP">("RAPOR");
  const [maxChars, setMaxChars] = useState<number>(100);

  const [drafts, setDrafts] = useState<EditableGeneratedTp[]>([]);
  const [sourceInfo, setSourceInfo] = useState<{
    code?: string | null;
    element?: string | null;
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const isDirty =
    drafts.length > 0 ||
    (cpMode === "CUSTOM" &&
      (customManuallyEdited || cpMateriInput.trim().length > 0 || cpElementInput.trim().length > 0));

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  // Filter CP ketat sesuai fase & mata pelajaran aktif (tanpa fallback lintas mata pelajaran)
  const subjectPhaseCps = useMemo(() => {
    return cps.filter(
      (c) => c.phase_code === activeGrade.phase_code && matchCpToSubject(c, subject)
    );
  }, [cps, subject, activeGrade.phase_code]);

  const matchingCps = useMemo(() => {
    if (!cpSearch.trim()) return subjectPhaseCps;
    const q = cpSearch.toLowerCase();
    return subjectPhaseCps.filter(
      (c) =>
        c.cp_code.toLowerCase().includes(q) ||
        c.subject_name.toLowerCase().includes(q) ||
        c.element_name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [subjectPhaseCps, cpSearch]);

  const selectedCatalogCp = useMemo(
    () => cps.find((c) => c.id === cpId) ?? null,
    [cps, cpId]
  );

  const genSeqRef = useRef(0);

  // Sinkronisasi awal saat mata pelajaran, kelas, atau preselectedCpId berubah
  useEffect(() => {
    genSeqRef.current += 1;
    setDrafts([]);
    setSourceInfo(null);
    setStepPage(1);
    setErr(null);
    setInfoMsg(null);
    setCpSearch("");
    setCpElementInput("");
    setCpMateriInput("");
    setCpContextInput("");
    setCustomManuallyEdited(false);
    setConfirmDeleteCp(null);

    if (preselectedCpId) {
      const target = cps.find((c) => c.id === preselectedCpId);
      if (target) {
        setCpMode("CATALOG");
        setCpId(target.id);
        setCustomCpText(target.description);
        return;
      }
    }

    const pool = cps.filter(
      (c) => c.phase_code === activeGrade.phase_code && matchCpToSubject(c, subject)
    );
    if (pool.length > 0) {
      setCpMode("CATALOG");
      setCpId(pool[0].id);
      setCustomCpText(pool[0].description);
    } else {
      setCpMode("CATALOG");
      setCpId("");
      setCustomCpText("");
    }
  }, [subject.id, activeGrade.id, preselectedCpId]);

  // Jika data CP selesai dimuat asinkron setelah render awal dan belum ada pilihan aktif
  useEffect(() => {
    if (cpMode === "CATALOG" && !cpId && !customCpText && subjectPhaseCps.length > 0) {
      setCpId(subjectPhaseCps[0].id);
      setCustomCpText(subjectPhaseCps[0].description);
    }
  }, [subjectPhaseCps, cpMode, cpId, customCpText]);

  const composedInteractiveCp = useMemo(() => {
    const cleanMateri = cpMateriInput.trim().replace(/^[,\s]+|[.\s]+$/g, "");
    if (!cleanMateri) return "";
    const kkoText =
      selectedKkos.length >= 2
        ? `${selectedKkos[0]} dan ${selectedKkos[1]}`
        : selectedKkos[0] || "memahami";
    const ctxClean = cpContextInput.trim().replace(/^[,\s]+|[.\s]+$/g, "");
    const contextPart = ctxClean ? ` ${ctxClean}` : "";
    return `Pada akhir Fase ${activeGrade.phase_code}, peserta didik mampu ${kkoText} ${cleanMateri}${contextPart}.`;
  }, [activeGrade.phase_code, selectedKkos, cpMateriInput, cpContextInput]);

  useEffect(() => {
    if (cpMode === "CUSTOM" && composedInteractiveCp && !customManuallyEdited) {
      setCustomCpText(composedInteractiveCp);
    }
  }, [composedInteractiveCp, cpMode, customManuallyEdited]);

  const cpWarnings = useMemo(() => lintIndonesianAcademicText(customCpText), [customCpText]);

  const isCatalogEdited = Boolean(
    cpMode === "CATALOG" &&
      selectedCatalogCp &&
      customCpText.trim() !== selectedCatalogCp.description.trim()
  );

  const isCatalogHeavilyEdited = useMemo(() => {
    if (!isCatalogEdited || !selectedCatalogCp) return false;
    const normTokens = (t: string) =>
      new Set(
        t
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4)
      );
    const orig = normTokens(selectedCatalogCp.description);
    const curr = normTokens(customCpText);
    if (orig.size === 0 || curr.size === 0) return true;
    let overlap = 0;
    curr.forEach((w) => {
      if (orig.has(w)) overlap++;
    });
    return overlap / Math.max(orig.size, curr.size) < 0.4;
  }, [isCatalogEdited, selectedCatalogCp, customCpText]);

  const existingDbCodeKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const tp of existingTps) {
      if (tp.subject_id !== subject.id || tp.grade_level_id !== activeGrade.id) continue;
      keys.add(`${tp.target_semester}|${tp.tp_code.trim().toUpperCase()}`);
    }
    return keys;
  }, [existingTps, subject.id, activeGrade.id]);

  const duplicateCodeKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of drafts) {
      if (!d.selected) continue;
      const key = `${d.target_semester}|${d.tp_code.trim().toUpperCase()}`;
      if (!d.tp_code.trim()) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, cnt] of counts.entries()) {
      if (cnt > 1) dups.add(k);
    }
    return dups;
  }, [drafts]);

  function toggleKko(verb: string) {
    setCustomManuallyEdited(false);
    setSelectedKkos((prev) => {
      if (prev.includes(verb)) {
        return prev.length > 1 ? prev.filter((v) => v !== verb) : prev;
      }
      if (prev.length >= 2) return [prev[1], verb];
      return [...prev, verb];
    });
  }

  function handleSwitchMode(nextMode: "CATALOG" | "CUSTOM") {
    setCpMode(nextMode);
    setCustomManuallyEdited(false);
    setErr(null);
    setInfoMsg(null);
    if (nextMode === "CUSTOM") {
      setCpId("");
      setCustomCpText(composedInteractiveCp);
    } else if (subjectPhaseCps.length > 0) {
      setCpId(subjectPhaseCps[0].id);
      setCustomCpText(subjectPhaseCps[0].description);
    } else {
      setCpId("");
      setCustomCpText("");
    }
  }

  async function handleSaveCustomCp() {
    const desc = customCpText.trim();
    if (desc.length < 15) {
      setErr("Lengkapi naskah CP Mandiri minimal 15 karakter sebelum disimpan.");
      return;
    }
    setSavingCustomCp(true);
    setErr(null);
    setInfoMsg(null);
    try {
      const created = await api.createCustomCapaianPembelajaran({
        phase_code: activeGrade.phase_code,
        subject_code: subject.code,
        subject_name: subject.name,
        element_name: cpElementInput.trim() || "Mandiri",
        description: desc,
      });
      await onCpsChanged?.();
      setCpMode("CATALOG");
      setCpId(created.id);
      setCustomCpText(created.description);
      setCpElementInput("");
      setCpMateriInput("");
      setCpContextInput("");
      setInfoMsg(`CP Mandiri "${created.cp_code}" berhasil disimpan ke daftar CP.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingCustomCp(false);
    }
  }

  async function handleConfirmDeleteCustomCp() {
    if (!confirmDeleteCp) return;
    setDeletingCp(true);
    setErr(null);
    setInfoMsg(null);
    try {
      const deletedCode = confirmDeleteCp.cp_code;
      const deletedId = confirmDeleteCp.id;
      await api.deleteCustomCapaianPembelajaran(deletedId);
      setConfirmDeleteCp(null);
      if (cpId === deletedId) {
        const remaining = subjectPhaseCps.filter((c) => c.id !== deletedId);
        if (remaining.length > 0) {
          setCpId(remaining[0].id);
          setCustomCpText(remaining[0].description);
        } else {
          setCpId("");
          setCustomCpText("");
        }
      }
      await onCpsChanged?.();
      setInfoMsg(`CP Mandiri "${deletedCode}" berhasil dihapus.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDeleteCp(null);
    } finally {
      setDeletingCp(false);
    }
  }

  async function handleGenerate(overrideText?: string) {
    setErr(null);
    setInfoMsg(null);
    const textToUse = (overrideText ?? customCpText).trim();
    if (!textToUse || textToUse.length < 15) {
      setErr("Pilih CP dari daftar atau susun naskah CP Mandiri minimal 15 karakter terlebih dahulu.");
      return;
    }

    const seq = ++genSeqRef.current;
    setBusy(true);
    try {
      const preview = await api.generateTpFromCp({
        academic_year_id: academicYearId,
        subject_id: subject.id,
        cp_id: cpMode === "CATALOG" && cpId ? cpId : undefined,
        custom_cp_text: textToUse,
        grade_level_ids: [activeGrade.id],
        semester_mode: semesterMode,
        max_chars: maxChars,
        style,
      });
      if (seq !== genSeqRef.current) return;
      setSourceInfo({
        code: preview.source_cp_code ?? (cpMode === "CUSTOM" ? "CP Mandiri" : selectedCatalogCp?.cp_code ?? "CP Mandiri"),
        element: preview.source_element ?? selectedCatalogCp?.element_name ?? (cpElementInput.trim() || null),
        text: textToUse,
      });
      setDrafts(preview.items.map((item) => ({ ...item, selected: true })));
      if (preview.items.length === 0) {
        setErr("Teks CP terlalu pendek untuk dipecah menjadi TP. Tambahkan rincian materi.");
      } else {
        setStepPage(2);
      }
    } catch (e) {
      if (seq === genSeqRef.current) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (seq === genSeqRef.current) {
        setBusy(false);
      }
    }
  }

  function updateDraft(idx: number, patch: Partial<EditableGeneratedTp>) {
    setDrafts((prev) =>
      prev.map((d, i) => {
        if (i !== idx) return d;
        const next = { ...d, ...patch };
        next.char_count = next.description.length;
        return next;
      })
    );
  }

  async function handleSaveSelected() {
    const selected = drafts.filter((d) => d.selected && d.tp_code.trim() && d.description.trim());
    if (selected.length === 0) {
      setErr("Centang minimal satu draf TP yang ingin disimpan.");
      return;
    }
    if (duplicateCodeKeys.size > 0) {
      setErr("Terdapat kode TP yang sama pada semester yang sama. Ubah salah satu kode TP terlebih dahulu.");
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await api.batchUpsertTujuanPembelajaran(
        selected.map((d) => ({
          academic_year_id: academicYearId,
          subject_id: subject.id,
          grade_level_id: activeGrade.id,
          cp_id: cpMode === "CATALOG" && cpId && !isCatalogHeavilyEdited ? cpId : undefined,
          tp_code: d.tp_code.trim(),
          description: d.description.trim(),
          target_semester: d.target_semester,
        }))
      );
      const summary: TpSaveSummary = {
        total: selected.length,
        sem1: selected.filter((d) => d.target_semester === 1).length,
        sem2: selected.filter((d) => d.target_semester === 2).length,
      };
      setDrafts([]);
      setSourceInfo(null);
      setStepPage(1);
      await onSaved(summary);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const selectedCount = drafts.filter((d) => d.selected).length;
  const customCount = subjectPhaseCps.filter((c) => c.is_custom).length;
  const columnHeightClass =
    "bg-white rounded-lg border border-wan-line flex flex-col overflow-hidden lg:h-[calc(100vh-250px)] lg:min-h-[460px] lg:max-h-[700px]";

  return (
    <div className="space-y-3">
      <ActionLoadingBar
        active={busy || saving || savingCustomCp || deletingCp}
        label={
          saving
            ? "Menyimpan Tujuan Pembelajaran (TP) terpilih..."
            : busy
            ? "Menyusun draf TP dari Capaian Pembelajaran..."
            : savingCustomCp
            ? "Menyimpan CP mandiri..."
            : "Menghapus CP mandiri..."
        }
      />

      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}
      {infoMsg && (
        <AlertBanner tone="success" message={infoMsg} onClose={() => setInfoMsg(null)} />
      )}

      {/* INDIKATOR 2 HALAMAN TAHAP YANG JELAS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white rounded-lg border border-wan-line p-2">
        <button
          type="button"
          onClick={() => setStepPage(1)}
          className={`h-11 rounded-lg px-3.5 flex items-center justify-between gap-2 text-xs font-bold transition-colors border ${
            stepPage === 1
              ? "bg-[#0A0E16] text-[#2DD4BF] border-[#0A0E16]"
              : "bg-wan-mist text-wan-ink border-wan-line hover:border-[#0F766E]"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
                stepPage === 2
                  ? "bg-[#0F766E] text-white"
                  : "bg-[#2DD4BF] text-[#0A0E16]"
              }`}
            >
              {stepPage === 2 ? <Check className="w-3 h-3" /> : "1"}
            </span>
            <span className="truncate">Tahap 1: Pilih CP &amp; Pengaturan</span>
          </span>
          <span
            className={`text-[10px] font-medium shrink-0 ${
              stepPage === 1 ? "text-[#9FB0C4]" : "text-[#0F766E]"
            }`}
          >
            {stepPage === 2 ? "Selesai · Ubah" : "Sedang dibuka"}
          </span>
        </button>

        <button
          type="button"
          disabled={drafts.length === 0}
          onClick={() => setStepPage(2)}
          className={`h-11 rounded-lg px-3.5 flex items-center justify-between gap-2 text-xs font-bold transition-colors border disabled:bg-slate-100 disabled:text-slate-500 disabled:border-slate-200 disabled:cursor-not-allowed ${
            stepPage === 2
              ? "bg-[#0A0E16] text-[#2DD4BF] border-[#0A0E16]"
              : "bg-wan-mist text-wan-ink border-wan-line hover:border-[#0F766E]"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
                stepPage === 2
                  ? "bg-[#2DD4BF] text-[#0A0E16]"
                  : "bg-white text-wan-ink border border-wan-line"
              }`}
            >
              2
            </span>
            <span className="truncate">Tahap 2: Pratinjau CP &amp; Hasil Susunan TP</span>
          </span>
          {drafts.length > 0 ? (
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-mono shrink-0 ${
                stepPage === 2
                  ? "bg-[#2DD4BF] text-[#0A0E16]"
                  : "bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF]"
              }`}
            >
              {selectedCount}/{drafts.length} dipilih
            </span>
          ) : (
            <span className="text-[10px] font-normal text-slate-500 shrink-0">
              Susun draf di Tahap 1
            </span>
          )}
        </button>
      </div>

      {/* HALAMAN STEP 1: 2 KOLOM DENGAN SCROLL INDEPENDEN */}
      {stepPage === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* KOLOM KIRI: DAFTAR CP / FORM BUAT CP MANDIRI (SCROLL INDEPENDEN) */}
          <div className={columnHeightClass}>
            {/* Header Tetap Kolom Kiri */}
            <div className="shrink-0 p-3.5 border-b border-wan-line space-y-2.5 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                    Daftar CP · {subject.name} (Fase {activeGrade.phase_code})
                  </h4>
                </div>
                <div className="h-9 inline-flex items-center gap-0.5 rounded-lg border border-wan-line bg-wan-mist p-0.5 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode("CATALOG")}
                    className={`h-full inline-flex items-center gap-1.5 px-2.5 rounded-md font-semibold transition-colors ${
                      cpMode === "CATALOG"
                        ? "bg-[#0A0E16] text-[#2DD4BF]"
                        : "text-wan-slate hover:text-wan-ink"
                    }`}
                  >
                    <BookOpenCheck className="w-3.5 h-3.5" /> Daftar CP ({subjectPhaseCps.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode("CUSTOM")}
                    className={`h-full inline-flex items-center gap-1.5 px-2.5 rounded-md font-semibold transition-colors ${
                      cpMode === "CUSTOM"
                        ? "bg-[#0A0E16] text-[#2DD4BF]"
                        : "text-wan-slate hover:text-wan-ink"
                    }`}
                  >
                    <FileEdit className="w-3.5 h-3.5" /> Buat CP Mandiri
                  </button>
                </div>
              </div>

              {cpMode === "CATALOG" && subjectPhaseCps.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        data-allow-empty="true"
                        value={cpSearch}
                        onChange={(e) => setCpSearch(e.target.value)}
                        placeholder="Cari kode, elemen, atau materi CP..."
                        className="w-full h-9 rounded border border-wan-line bg-white pl-8 pr-3 text-xs focus:border-[#0F766E] focus:outline-none"
                      />
                    </div>
                    {customCount > 0 && (
                      <span className="h-9 inline-flex items-center text-[11px] font-mono font-bold bg-[#0A0E16] text-[#2DD4BF] px-2.5 rounded shrink-0">
                        {customCount} Mandiri
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-wan-slate leading-snug">
                    {CP_PEDOMAN_SUMMARY}
                  </p>
                </div>
              )}
            </div>

            {/* Body Scrollable Independen Kolom Kiri */}
            <div className="flex-1 min-h-0 overflow-y-auto main-scroll p-3.5">
              {cpMode === "CATALOG" ? (
                subjectPhaseCps.length === 0 ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-100 p-5 text-center space-y-3">
                    <div className="w-10 h-10 rounded-lg bg-amber-200 text-amber-900 mx-auto flex items-center justify-center">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h5 className="font-display font-bold text-sm text-amber-950">
                        Tidak Ada Data CP di Database
                      </h5>
                      <p className="text-xs text-amber-950 leading-relaxed">
                        Belum ada Capaian Pembelajaran (CP) di database untuk mata pelajaran{" "}
                        <strong>{subject.name}</strong> pada{" "}
                        <strong>Fase {activeGrade.phase_code}</strong>. Silakan buat dan simpan CP
                        Mandiri Anda sendiri.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSwitchMode("CUSTOM")}
                      className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold transition-colors"
                    >
                      <FileEdit className="w-3.5 h-3.5" /> Buat CP Mandiri Sekarang
                    </button>
                  </div>
                ) : matchingCps.length === 0 ? (
                  <div className="rounded-lg border border-wan-line bg-wan-mist p-5 text-center text-xs text-wan-slate">
                    Tidak ada CP yang cocok dengan kata kunci <strong>"{cpSearch}"</strong>.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {matchingCps.map((cp) => {
                      const active = cp.id === cpId;
                      return (
                        <div
                          key={cp.id}
                          onClick={() => {
                            setCpId(cp.id);
                            setCustomCpText(cp.description);
                            setErr(null);
                            setInfoMsg(null);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setCpId(cp.id);
                              setCustomCpText(cp.description);
                              setErr(null);
                              setInfoMsg(null);
                            }
                          }}
                          className={`w-full p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? "border-[#0F766E] bg-[#CCFBF1]"
                              : "border-wan-line bg-white hover:border-[#0F766E] hover:bg-wan-mist"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="font-mono text-[11px] font-bold text-[#0F766E]">
                                {cp.cp_code} · {cp.element_name}
                              </span>
                              {cp.is_custom && (
                                <span className="rounded bg-[#0A0E16] text-[#2DD4BF] px-1.5 py-0.5 text-[10px] font-bold">
                                  CP Mandiri
                                </span>
                              )}
                              {!cp.is_custom && (
                                <span
                                  className="text-[10px] text-wan-slate font-medium"
                                  title={formatCpRegulationLabel(cp)}
                                >
                                  {cp.regulation_code === "BKPDM-020-2026"
                                    ? "BKPDM 020/2026"
                                    : cp.regulation_code === "BSKAP-046-2025"
                                    ? "BSKAP 046/2025"
                                    : formatCpRegulationLabel(cp)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {active && (
                                <span className="h-6 inline-flex items-center gap-1 rounded bg-[#0A0E16] text-[#2DD4BF] px-2 text-[10px] font-semibold">
                                  <Check className="w-3 h-3" /> Dipilih
                                </span>
                              )}
                              {cp.is_custom && (
                                <button
                                  type="button"
                                  disabled={locked}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteCp(cp);
                                  }}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded border border-rose-300 bg-rose-100 hover:bg-rose-200 text-rose-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                  title={locked ? "Semester terkunci" : "Hapus CP Mandiri ini"}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-[11px] text-wan-slate line-clamp-3 leading-relaxed">
                            {cp.description}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="space-y-3 text-xs">
                  {subjectPhaseCps.length === 0 && (
                    <div className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-[11px] text-amber-950">
                      Tidak ada CP resmi di database untuk <strong>{subject.name}</strong> (Fase{" "}
                      {activeGrade.phase_code}). Susun CP Mandiri di bawah ini lalu klik{" "}
                      <strong>Simpan CP Mandiri</strong> agar tersimpan di daftar CP Anda.
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-wan-ink mb-1">
                      Elemen / Topik Pembelajaran (Opsional)
                    </label>
                    <input
                      value={cpElementInput}
                      onChange={(e) => setCpElementInput(e.target.value)}
                      placeholder="Misalnya: Membaca Aksara / Keterampilan Berbicara"
                      className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-wan-ink mb-1">
                      A. Pilih 1–2 Kata Kerja Operasional (KKO)
                    </label>
                    <div className="flex flex-wrap gap-1 border border-wan-line rounded-lg bg-wan-mist p-2.5">
                      {KKO_PRESET_GROUPS.flatMap((g) => g.verbs).map((v) => {
                        const active = selectedKkos.includes(v);
                        return (
                          <button
                            key={v}
                            type="button"
                            onClick={() => toggleKko(v)}
                            className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                              active
                                ? "bg-[#0A0E16] text-[#2DD4BF] border-[#0A0E16]"
                                : "bg-white border-wan-line text-wan-ink hover:border-[#0F766E]"
                            }`}
                          >
                            {v}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-wan-ink mb-1">
                      B. Lingkup Materi Inti (Wajib)
                    </label>
                    <input
                      value={cpMateriInput}
                      onChange={(e) => {
                        setCustomManuallyEdited(false);
                        setCpMateriInput(e.target.value);
                      }}
                      placeholder="Misalnya: cara membaca waktu dan menghitung selisih jam"
                      className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-wan-ink mb-1">
                      C. Konteks / Metode Belajar (Opsional)
                    </label>
                    <select
                      data-allow-empty="true"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          setCustomManuallyEdited(false);
                          setCpContextInput(e.target.value);
                        }
                      }}
                      className="w-full h-9 rounded border border-wan-line bg-white px-2.5 mb-2"
                    >
                      <option value="">-- Pilih saran konteks (opsional) --</option>
                      {CONTEXT_PRESETS.map((ctx) => (
                        <option key={ctx} value={ctx}>
                          {ctx}
                        </option>
                      ))}
                    </select>
                    <input
                      value={cpContextInput}
                      onChange={(e) => {
                        setCustomManuallyEdited(false);
                        setCpContextInput(e.target.value);
                      }}
                      placeholder="Atau ketik konteks sendiri..."
                      className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Footer Tetap Kolom Kiri (khusus mode Buat CP Mandiri) */}
            {cpMode === "CUSTOM" && (
              <div className="shrink-0 p-3 border-t border-wan-line bg-wan-mist flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[11px] text-wan-slate">
                  Simpan agar bisa dipakai ulang &amp; dihapus kapan saja.
                </span>
                <button
                  type="button"
                  disabled={locked || savingCustomCp || customCpText.trim().length < 15}
                  onClick={handleSaveCustomCp}
                  className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-3.5 text-xs font-bold transition-colors shrink-0 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                >
                  {savingCustomCp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{locked ? "Semester Terkunci" : savingCustomCp ? "Menyimpan..." : "Simpan CP Mandiri"}</span>
                </button>
              </div>
            )}
          </div>

          {/* KOLOM KANAN: PREVIEW NASKAH CP & PENGATURAN (SCROLL INDEPENDEN) */}
          <div className={columnHeightClass}>
            {/* Header Tetap Kolom Kanan */}
            <div className="shrink-0 p-3.5 border-b border-wan-line bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded bg-[#0F766E] text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                  <FileText className="w-3.5 h-3.5" />
                </span>
                <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                  Pratinjau Naskah CP &amp; Pengaturan
                </h4>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {cpMode === "CATALOG" && selectedCatalogCp ? (
                  <span className="font-mono text-[10px] font-bold bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF] px-2 py-0.5 rounded">
                    {selectedCatalogCp.cp_code} · {selectedCatalogCp.element_name}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] font-bold bg-[#0A0E16] text-[#2DD4BF] px-2 py-0.5 rounded">
                    CP Mandiri
                  </span>
                )}
              </div>
            </div>

            {/* Body Scrollable Independen Kolom Kanan */}
            <div className="flex-1 min-h-0 overflow-y-auto main-scroll p-3.5 space-y-4">
              <div className="rounded-lg border border-wan-line bg-wan-mist p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-wan-slate">
                    Naskah CP yang akan diolah menjadi TP:
                  </span>
                  <div className="flex items-center gap-2">
                    {isCatalogEdited && selectedCatalogCp && (
                      <button
                        type="button"
                        onClick={() => setCustomCpText(selectedCatalogCp.description)}
                        className="h-6 inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-100 hover:bg-amber-200 px-2 text-[10px] font-bold text-amber-950"
                      >
                        <RotateCcw className="w-3 h-3" /> Kembalikan Naskah Asli
                      </button>
                    )}
                    <span className="h-6 inline-flex items-center font-mono text-[11px] text-wan-ink font-semibold">
                      {customCpText.trim().length} karakter
                    </span>
                  </div>
                </div>
                <textarea
                  value={customCpText}
                  onChange={(e) => {
                    if (cpMode === "CUSTOM") setCustomManuallyEdited(true);
                    setCustomCpText(e.target.value);
                  }}
                  rows={6}
                  placeholder={
                    cpMode === "CATALOG" && subjectPhaseCps.length === 0
                      ? "Tidak ada CP di database untuk mata pelajaran ini. Klik 'Buat CP Mandiri' di kolom kiri atau ketik langsung naskah CP di sini..."
                      : "Pilih salah satu CP di kolom kiri atau sunting langsung naskah CP di sini..."
                  }
                  className="w-full rounded border border-wan-line bg-white px-3 py-2 text-xs text-wan-ink leading-relaxed focus:border-[#0F766E] focus:outline-none"
                />
                {customCpText.trim().length >= 20 && cpWarnings.length === 0 && (
                  <div className="inline-flex items-center gap-1 text-[11px] text-[#0F766E] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Kaidah Bahasa Valid
                  </div>
                )}
                {cpWarnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-1.5 text-[11px] text-amber-950 bg-amber-100 border border-amber-300 rounded px-2.5 py-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>

              {/* PENGATURAN PEMECAHAN TP */}
              <div className="space-y-2.5 text-xs">
                <div className="font-display font-bold text-sm text-wan-ink">
                  Pengaturan Pemecahan TP
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-wan-slate mb-1">
                      Pembagian Semester
                    </label>
                    <select
                      value={semesterMode}
                      onChange={(e) =>
                        setSemesterMode(
                          e.target.value as "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT"
                        )
                      }
                      className="w-full h-9 rounded border border-wan-line bg-white px-2.5"
                    >
                      <option value="AUTO_SPLIT">Bagi Otomatis (Semester 1 &amp; 2)</option>
                      <option value="SEMESTER_1">Khusus Semester 1</option>
                      <option value="SEMESTER_2">Khusus Semester 2</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-wan-slate mb-1">Gaya Bahasa</label>
                    <select
                      value={style}
                      onChange={(e) => setStyle(e.target.value as "RAPOR" | "ATP")}
                      className="w-full h-9 rounded border border-wan-line bg-white px-2.5"
                    >
                      <option value="RAPOR">Frasa Rapor Baku</option>
                      <option value="ATP">Kalimat Lengkap</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-wan-slate mb-1">
                      Batas Karakter
                    </label>
                    <select
                      value={maxChars}
                      onChange={(e) => setMaxChars(Number(e.target.value))}
                      className="w-full h-9 rounded border border-wan-line bg-white px-2.5"
                    >
                      <option value={100}>100 karakter (Standar E-Raport Dapodik)</option>
                      <option value={150}>150 karakter (Standar)</option>
                      <option value={220}>220 karakter (Lengkap)</option>
                    </select>
                  </div>
                </div>

                <p className="text-[11px] text-wan-slate leading-relaxed">
                  {semesterMode === "AUTO_SPLIT"
                    ? "Draf TP akan dibagi merata ke Semester 1 dan Semester 2 secara otomatis."
                    : `Seluruh draf TP akan diarahkan ke ${semesterMode === "SEMESTER_1" ? "Semester 1" : "Semester 2"}.`}
                </p>

                {locked && (
                  <div className="flex items-center gap-1.5 rounded border border-rose-300 bg-rose-100 px-3 py-2 text-[11px] text-rose-900 font-medium">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Semester aktif sedang terkunci. Anda tetap dapat membuat pratinjau draf TP,
                      namun penyimpanan dinonaktifkan hingga kunci semester dibuka.
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Aksi Menempel di Bawah Kolom Kanan */}
            <div className="shrink-0 p-3 border-t border-wan-line bg-wan-mist">
              <button
                type="button"
                disabled={busy || customCpText.trim().length < 15}
                onClick={() => handleGenerate()}
                className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] active:bg-[#1FA896] text-[#0A0E16] px-4 text-xs font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{busy ? "Menyusun Draf TP..." : "Buat Draf TP & Lanjut ke Tahap 2"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HALAMAN STEP 2: 2 KOLOM DENGAN SCROLL INDEPENDEN */}
      {stepPage === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* KOLOM KIRI: PREVIEW CP ASAL + UBAH PENGATURAN CEPAT (SCROLL INDEPENDEN) */}
          <div className={columnHeightClass}>
            {/* Header Tetap Kolom Kiri */}
            <div className="shrink-0 p-3.5 border-b border-wan-line bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold inline-flex items-center justify-center shrink-0">
                  <FileText className="w-3.5 h-3.5" />
                </span>
                <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                  Pratinjau CP Asal (Pembanding)
                </h4>
              </div>
              {sourceInfo?.code && (
                <span className="font-mono text-[11px] font-bold bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF] px-2 py-0.5 rounded shrink-0">
                  {sourceInfo.code}
                </span>
              )}
            </div>

            {/* Body Scrollable Independen Kolom Kiri */}
            <div className="flex-1 min-h-0 overflow-y-auto main-scroll p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded border border-wan-line bg-wan-mist px-3 py-2">
                  <div className="text-wan-slate">Mata Pelajaran &amp; Kelas</div>
                  <div className="font-bold text-wan-ink mt-0.5 truncate">
                    {subject.name} · {activeGrade.label} (Fase {activeGrade.phase_code})
                  </div>
                </div>
                <div className="rounded border border-wan-line bg-wan-mist px-3 py-2">
                  <div className="text-wan-slate">Elemen CP</div>
                  <div className="font-bold text-[#0F766E] mt-0.5 truncate">
                    {sourceInfo?.element || "Mandiri"}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-wan-line bg-wan-mist p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-wan-slate">
                    Naskah Capaian Pembelajaran Lengkap
                  </span>
                  <span className="font-mono text-wan-slate font-semibold">
                    {(sourceInfo?.text ?? customCpText).length} karakter
                  </span>
                </div>
                <p className="text-xs text-wan-ink leading-relaxed bg-white rounded border border-wan-line p-3">
                  {sourceInfo?.text ?? customCpText}
                </p>
              </div>

              {/* UBAH PENGATURAN & SUSUN ULANG LANGSUNG DI STEP 2 */}
              <div className="rounded-lg border border-wan-line bg-white p-3 space-y-2.5 text-xs">
                <div className="font-bold text-wan-ink text-[11px] uppercase tracking-wider">
                  Ubah Pengaturan &amp; Susun Ulang Cepat
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-slate mb-1">
                      Semester
                    </label>
                    <select
                      value={semesterMode}
                      onChange={(e) =>
                        setSemesterMode(
                          e.target.value as "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT"
                        )
                      }
                      className="w-full h-8 rounded border border-wan-line bg-white px-2 text-xs"
                    >
                      <option value="AUTO_SPLIT">Bagi Otomatis (1 &amp; 2)</option>
                      <option value="SEMESTER_1">Semester 1</option>
                      <option value="SEMESTER_2">Semester 2</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-slate mb-1">
                      Gaya Bahasa
                    </label>
                    <select
                      value={style}
                      onChange={(e) => setStyle(e.target.value as "RAPOR" | "ATP")}
                      className="w-full h-8 rounded border border-wan-line bg-white px-2 text-xs"
                    >
                      <option value="RAPOR">Frasa Rapor Baku</option>
                      <option value="ATP">Kalimat Lengkap</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-slate mb-1">
                      Batas Karakter
                    </label>
                    <select
                      value={maxChars}
                      onChange={(e) => setMaxChars(Number(e.target.value))}
                      className="w-full h-8 rounded border border-wan-line bg-white px-2 text-xs"
                    >
                      <option value={100}>100 karakter</option>
                      <option value={150}>150 karakter</option>
                      <option value={220}>220 karakter</option>
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleGenerate(sourceInfo?.text ?? customCpText)}
                  className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-3 text-xs font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                  <span>{busy ? "Menyusun Ulang..." : "Terapkan & Susun Ulang Draf"}</span>
                </button>
              </div>
            </div>

            {/* Footer Tetap Kolom Kiri */}
            <div className="shrink-0 p-3 border-t border-wan-line bg-wan-mist">
              <button
                type="button"
                onClick={() => setStepPage(1)}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0A0E16] bg-white hover:bg-wan-line px-4 text-xs font-bold text-[#0A0E16] transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Tahap 1 (Ganti CP)
              </button>
            </div>
          </div>

          {/* KOLOM KANAN: HASIL GENERATE TP & SIMPAN (SCROLL INDEPENDEN) */}
          <div className={columnHeightClass}>
            {/* Header Tetap Kolom Kanan */}
            <div className="shrink-0 p-3.5 border-b border-wan-line bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded bg-[#0F766E] text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                  Hasil Susunan TP ({selectedCount}/{drafts.length} Dipilih)
                </h4>
              </div>
              {drafts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextSelected = selectedCount < drafts.length;
                    setDrafts((prev) => prev.map((d) => ({ ...d, selected: nextSelected })));
                  }}
                  className={`text-xs font-semibold shrink-0 px-2.5 py-1 rounded border transition-colors ${
                    selectedCount === drafts.length
                      ? "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                      : "border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16] hover:bg-[#99F6E4]"
                  }`}
                >
                  {selectedCount === drafts.length ? "Kosongkan" : "Pilih Semua"}
                </button>
              )}
            </div>

            {/* Body Scrollable Independen Kolom Kanan */}
            <div className="flex-1 min-h-0 overflow-y-auto main-scroll p-3.5 space-y-2.5">
              {drafts.map((d, idx) => {
                const overChosenMax = d.char_count > maxChars;
                const overEraporLimit = d.char_count > 100;
                const dupKey = `${d.target_semester}|${d.tp_code.trim().toUpperCase()}`;
                const isDup = d.selected && duplicateCodeKeys.has(dupKey);
                const existsInDb = d.selected && existingDbCodeKeys.has(dupKey);
                const draftWarnings = lintIndonesianAcademicText(d.description);
                return (
                  <div
                    key={`${idx}-${d.grade_level_id}`}
                    className={`rounded-lg border p-3 transition-colors space-y-2 ${
                      isDup
                        ? "bg-rose-50 border-rose-400"
                        : d.selected
                        ? "bg-white border-[#0F766E]"
                        : "bg-slate-100 border-slate-300 text-slate-600"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        checked={d.selected}
                        onChange={(e) => updateDraft(idx, { selected: e.target.checked })}
                        className="rounded border-slate-300"
                      />
                      <input
                        value={d.tp_code}
                        onChange={(e) => updateDraft(idx, { tp_code: e.target.value })}
                        className={`w-32 h-8 rounded border bg-white px-2 font-mono text-xs font-semibold ${
                          isDup ? "border-rose-500 text-rose-800" : "border-wan-line"
                        }`}
                      />
                      <select
                        value={d.target_semester}
                        onChange={(e) =>
                          updateDraft(idx, { target_semester: Number(e.target.value) })
                        }
                        className="h-8 rounded border border-wan-line px-2 text-xs bg-white"
                      >
                        <option value={1}>Semester 1</option>
                        <option value={2}>Semester 2</option>
                      </select>
                      <span
                        className={`ml-auto h-8 inline-flex items-center text-[11px] font-mono px-2.5 rounded font-semibold ${
                          overChosenMax
                            ? "bg-amber-100 text-amber-950 border border-amber-300"
                            : "bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF]"
                        }`}
                      >
                        {d.char_count}/{maxChars} karakter ·{" "}
                        {overChosenMax ? "Melebihi Batas" : "Sesuai Batas"}
                      </span>
                    </div>

                    <textarea
                      value={d.description}
                      onChange={(e) => updateDraft(idx, { description: e.target.value })}
                      rows={2}
                      className="w-full rounded border border-wan-line bg-white px-3 py-2 text-xs text-wan-ink focus:border-[#0F766E] focus:outline-none"
                    />

                    {overEraporLimit && (
                      <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
                        Catatan ekspor E-Raport Dapodik: panjang {d.char_count} karakter (&gt;100) akan
                        dipadatkan otomatis ke ≤100 karakter saat unduh/kirim ke E-Raport Dapodik.
                      </div>
                    )}

                    {existsInDb && !isDup && (
                      <div className="flex items-start gap-1.5 text-[11px] text-amber-950 bg-amber-100 border border-amber-300 rounded px-2.5 py-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                        <span>
                          Kode <strong>{d.tp_code}</strong> sudah terdaftar di Semester{" "}
                          {d.target_semester}. Menyimpan akan menimpa TP dengan kode tersebut; ubah
                          kode jika ingin menambah TP baru.
                        </span>
                      </div>
                    )}

                    {isDup && (
                      <div className="flex items-start gap-1.5 text-[11px] text-rose-800 bg-rose-100 border border-rose-300 rounded px-2.5 py-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          Kode TP ganda pada Semester {d.target_semester}. Ubah kode agar unik.
                        </span>
                      </div>
                    )}

                    {draftWarnings.map((w, wIdx) => (
                      <div
                        key={wIdx}
                        className="flex items-start gap-1.5 text-[11px] text-amber-950 bg-amber-100 border border-amber-300 rounded px-2.5 py-1"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>

            {/* Footer Aksi Menempel di Bawah Kolom Kanan */}
            <div className="shrink-0 p-3 border-t border-wan-line bg-wan-mist space-y-2">
              <div className="text-[11px] text-wan-ink leading-relaxed">
                <strong>Ringkasan Simpan:</strong>{" "}
                {activeSemester ? `(Semester aktif: ${activeSemester}) · ` : ""}
                <strong>
                  {drafts.filter((d) => d.selected && d.target_semester === 1).length} TP Semester 1
                </strong>{" "}
                &amp;{" "}
                <strong>
                  {drafts.filter((d) => d.selected && d.target_semester === 2).length} TP Semester 2
                </strong>
                .
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDrafts([]);
                    setSourceInfo(null);
                    setStepPage(1);
                  }}
                  className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-slate-200 px-3.5 text-xs font-semibold text-wan-ink transition-colors"
                >
                  Reset Draf
                </button>
                <button
                  type="button"
                  disabled={locked || saving || selectedCount === 0 || duplicateCodeKeys.size > 0}
                  onClick={handleSaveSelected}
                  className="w-full sm:w-auto h-10 sm:h-9 inline-flex items-center justify-center gap-2 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] active:bg-[#1FA896] text-[#0A0E16] px-4 text-xs font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>
                    {locked
                      ? "Semester Terkunci"
                      : saving
                      ? "Menyimpan..."
                      : `Simpan ${selectedCount} TP ke Daftar`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteCp)}
        title="Hapus CP Mandiri"
        message={`Yakin ingin menghapus CP Mandiri "${confirmDeleteCp?.cp_code ?? ""}" (${confirmDeleteCp?.element_name ?? ""})?`}
        details={[
          "CP Mandiri ini akan dihapus dari daftar CP Anda.",
          "Tujuan Pembelajaran (TP) yang sudah tersimpan sebelumnya tidak akan ikut terhapus.",
        ]}
        confirmLabel="Ya, Hapus CP Mandiri"
        tone="danger"
        busy={deletingCp}
        onConfirm={handleConfirmDeleteCustomCp}
        onCancel={() => setConfirmDeleteCp(null)}
      />
    </div>
  );
}
