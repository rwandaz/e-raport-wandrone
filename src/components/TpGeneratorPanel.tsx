import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  FileEdit,
  FileText,
  Search,
  Sparkles,
} from "lucide-react";
import { api } from "../api/webApi";
import type {
  CapaianPembelajaran,
  GeneratedTpItem,
  GradeLevel,
  Subject,
} from "../types";
import { lintIndonesianAcademicText } from "../utils/tpGenerator";

interface EditableGeneratedTp extends GeneratedTpItem {
  selected: boolean;
}

interface TpGeneratorPanelProps {
  academicYearId: string;
  subject: Subject;
  activeGrade: GradeLevel;
  cps: CapaianPembelajaran[];
  preselectedCpId?: string | null;
  activeSemester?: number;
  locked?: boolean;
  onSaved: () => Promise<void> | void;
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

const SEMESTER_MODE_LABELS: Record<"SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT", string> = {
  AUTO_SPLIT: "Auto Split (Semester 1 & 2)",
  SEMESTER_1: "Semester 1",
  SEMESTER_2: "Semester 2",
};

const STYLE_LABELS: Record<"RAPOR" | "ATP", string> = {
  RAPOR: "Frasa Rapor Baku",
  ATP: "Kalimat Lengkap",
};

export function TpGeneratorPanel({
  academicYearId,
  subject,
  activeGrade,
  cps,
  preselectedCpId,
  activeSemester,
  locked = false,
  onSaved,
}: TpGeneratorPanelProps) {
  const [stepPage, setStepPage] = useState<1 | 2>(1);
  const [cpMode, setCpMode] = useState<"CATALOG" | "CUSTOM">("CATALOG");
  const [cpId, setCpId] = useState("");
  const [cpSearch, setCpSearch] = useState("");
  const [customCpText, setCustomCpText] = useState("");

  // Pembuat CP Mandiri ringkas (KKO + Materi + Konteks)
  const [selectedKkos, setSelectedKkos] = useState<string[]>(["memahami"]);
  const [cpMateriInput, setCpMateriInput] = useState("");
  const [cpContextInput, setCpContextInput] = useState("");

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
  const [err, setErr] = useState<string | null>(null);

  const matchingCps = useMemo(() => {
    const subCode = subject.code.toUpperCase();
    const subName = subject.name.toLowerCase();

    const byPhase = cps.filter((c) => c.phase_code === activeGrade.phase_code);
    const bySubject = byPhase.filter((c) => {
      const cpCode = c.subject_code.toUpperCase();
      const cpName = c.subject_name.toLowerCase();
      if (cpCode === subCode) return true;
      if (subCode === "SBD" && cpCode.startsWith("SBD")) return true;
      if (cpName.includes(subName) || subName.includes(cpName)) return true;
      return false;
    });

    const pool = bySubject.length > 0 ? bySubject : byPhase;
    if (!cpSearch.trim()) return pool;
    const q = cpSearch.toLowerCase();
    return pool.filter(
      (c) =>
        c.cp_code.toLowerCase().includes(q) ||
        c.subject_name.toLowerCase().includes(q) ||
        c.element_name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [cps, subject, activeGrade.phase_code, cpSearch]);

  const selectedCatalogCp = useMemo(
    () => cps.find((c) => c.id === cpId) ?? null,
    [cps, cpId]
  );

  // Reset saat mapel, kelas, preselected CP, atau katalog CP selesai dimuat
  useEffect(() => {
    setDrafts([]);
    setSourceInfo(null);
    setStepPage(1);
    setErr(null);
    setCpSearch("");

    if (preselectedCpId) {
      const target = cps.find((c) => c.id === preselectedCpId);
      if (target) {
        setCpMode("CATALOG");
        setCpId(target.id);
        setCustomCpText(target.description);
        return;
      }
    }

    const subCode = subject.code.toUpperCase();
    const subName = subject.name.toLowerCase();
    const byPhase = cps.filter((c) => c.phase_code === activeGrade.phase_code);
    const bySubject = byPhase.filter((c) => {
      const cpCode = c.subject_code.toUpperCase();
      const cpName = c.subject_name.toLowerCase();
      return (
        cpCode === subCode ||
        (subCode === "SBD" && cpCode.startsWith("SBD")) ||
        cpName.includes(subName) ||
        subName.includes(cpName)
      );
    });
    const initialPool = bySubject.length > 0 ? bySubject : byPhase;

    if (initialPool.length > 0) {
      setCpMode("CATALOG");
      setCpId(initialPool[0].id);
      setCustomCpText(initialPool[0].description);
    } else {
      setCpMode("CUSTOM");
      setCpId("");
      setCustomCpText("");
    }
  }, [subject.id, subject.code, subject.name, activeGrade.id, activeGrade.phase_code, preselectedCpId, cps]);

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
    if (cpMode === "CUSTOM" && composedInteractiveCp) {
      setCustomCpText(composedInteractiveCp);
    }
  }, [composedInteractiveCp, cpMode]);

  const cpWarnings = useMemo(() => lintIndonesianAcademicText(customCpText), [customCpText]);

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
    setErr(null);
    if (nextMode === "CUSTOM") {
      setCpId("");
      setCustomCpText(composedInteractiveCp);
    } else if (matchingCps.length > 0) {
      setCpId(matchingCps[0].id);
      setCustomCpText(matchingCps[0].description);
    }
  }

  async function handleGenerate() {
    setErr(null);
    const textToUse = customCpText.trim();
    if (!textToUse || textToUse.length < 15) {
      setErr("Pilih CP resmi atau lengkapi Materi Inti CP Mandiri terlebih dahulu.");
      return;
    }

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
      setSourceInfo({
        code: preview.source_cp_code ?? "CP Mandiri",
        element: preview.source_element ?? selectedCatalogCp?.element_name ?? null,
        text: textToUse,
      });
      setDrafts(preview.items.map((item) => ({ ...item, selected: true })));
      if (preview.items.length === 0) {
        setErr("Teks CP terlalu pendek untuk dipecah menjadi TP. Tambahkan rincian materi.");
      } else {
        setStepPage(2);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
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
          cp_id: cpMode === "CATALOG" && cpId ? cpId : undefined,
          tp_code: d.tp_code.trim(),
          description: d.description.trim(),
          target_semester: d.target_semester,
        }))
      );
      setDrafts([]);
      setSourceInfo(null);
      setStepPage(1);
      await onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const selectedCount = drafts.filter((d) => d.selected).length;

  return (
    <div className="space-y-3">
      {err && (
        <div className="rounded-lg bg-rose-100 border border-rose-300 px-3.5 py-2 text-xs text-rose-800 font-medium">
          {err}
        </div>
      )}

      {/* INDIKATOR 2 HALAMAN STEP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white rounded-lg border border-wan-line p-2">
        <button
          type="button"
          onClick={() => setStepPage(1)}
          className={`h-10 rounded-lg px-3.5 flex items-center justify-center gap-2 text-xs font-bold transition-colors border ${
            stepPage === 1
              ? "bg-[#0A0E16] text-[#2DD4BF] border-[#0A0E16]"
              : "bg-wan-mist text-wan-slate border-wan-line hover:border-[#0F766E] hover:text-wan-ink"
          }`}
        >
          <span
            className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
              stepPage === 1 ? "bg-[#2DD4BF] text-[#0A0E16]" : "bg-white text-wan-ink border border-wan-line"
            }`}
          >
            1
          </span>
          <span className="truncate">Step 1: Daftar CP, Pratinjau &amp; Pengaturan</span>
        </button>

        <button
          type="button"
          disabled={drafts.length === 0}
          onClick={() => setStepPage(2)}
          className={`h-10 rounded-lg px-3.5 flex items-center justify-center gap-2 text-xs font-bold transition-colors border disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed ${
            stepPage === 2
              ? "bg-[#0A0E16] text-[#2DD4BF] border-[#0A0E16]"
              : "bg-wan-mist text-wan-slate border-wan-line hover:border-[#0F766E] hover:text-wan-ink"
          }`}
        >
          <span
            className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
              stepPage === 2 ? "bg-[#2DD4BF] text-[#0A0E16]" : "bg-white text-wan-ink border border-wan-line"
            }`}
          >
            2
          </span>
          <span className="truncate">Step 2: Pratinjau CP &amp; Hasil Generate TP</span>
          {drafts.length > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-mono shrink-0 ${
                stepPage === 2
                  ? "bg-[#2DD4BF] text-[#0A0E16]"
                  : "bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF]"
              }`}
            >
              {drafts.length} Draf
            </span>
          )}
        </button>
      </div>

      {/* HALAMAN STEP 1: 2 KOLOM — KIRI FULL DAFTAR CP, KANAN PREVIEW NASKAH & PENGATURAN */}
      {stepPage === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* KOLOM KIRI: FULL DAFTAR CP / FORM CP MANDIRI */}
          <div className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-wan-line pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                  Daftar CP — {subject.name} (Fase {activeGrade.phase_code})
                </h4>
              </div>
              <div className="inline-flex rounded-lg border border-wan-line bg-wan-mist p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleSwitchMode("CATALOG")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                    cpMode === "CATALOG"
                      ? "bg-[#0A0E16] text-[#2DD4BF]"
                      : "text-wan-slate hover:text-wan-ink"
                  }`}
                >
                  <BookOpenCheck className="w-3.5 h-3.5" /> CP Resmi ({matchingCps.length})
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode("CUSTOM")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                    cpMode === "CUSTOM"
                      ? "bg-[#0A0E16] text-[#2DD4BF]"
                      : "text-wan-slate hover:text-wan-ink"
                  }`}
                >
                  <FileEdit className="w-3.5 h-3.5" /> Buat CP Mandiri
                </button>
              </div>
            </div>

            {cpMode === "CATALOG" ? (
              <div className="space-y-3">
                <div className="relative w-full">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={cpSearch}
                    onChange={(e) => setCpSearch(e.target.value)}
                    placeholder="Cari kode, elemen, atau materi CP..."
                    className="w-full h-9 rounded border border-wan-line bg-white pl-8 pr-3 text-xs focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>

                {matchingCps.length === 0 ? (
                  <div className="rounded border border-amber-300 bg-amber-100 p-4 text-xs text-amber-950">
                    Belum ada entri CP resmi untuk mata pelajaran <strong>{subject.name}</strong> di
                    Fase {activeGrade.phase_code}. Silakan pilih mode{" "}
                    <strong>Buat CP Mandiri</strong> di kanan atas.
                  </div>
                ) : (
                  <div className="max-h-[480px] overflow-y-auto main-scroll space-y-2 pr-1">
                    {matchingCps.map((cp) => {
                      const active = cp.id === cpId;
                      return (
                        <button
                          key={cp.id}
                          type="button"
                          onClick={() => {
                            setCpId(cp.id);
                            setCustomCpText(cp.description);
                            setErr(null);
                          }}
                          className={`w-full p-3 rounded-lg border text-left transition-colors ${
                            active
                              ? "border-[#0F766E] bg-[#CCFBF1]"
                              : "border-wan-line bg-white hover:border-[#0F766E] hover:bg-wan-mist"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-mono text-[11px] font-bold text-[#0F766E]">
                              {cp.cp_code} · {cp.element_name}
                            </span>
                            {active && (
                              <span className="inline-flex items-center gap-1 rounded bg-[#0A0E16] text-[#2DD4BF] px-1.5 py-0.5 text-[10px] font-semibold shrink-0">
                                <Check className="w-3 h-3" /> Dipilih
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-wan-slate line-clamp-3 leading-relaxed">
                            {cp.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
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
                    onChange={(e) => setCpMateriInput(e.target.value)}
                    placeholder="Misalnya: cara membaca waktu dan menghitung selisih jam"
                    className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-wan-ink mb-1">
                    C. Konteks / Metode Belajar (Opsional)
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setCpContextInput(e.target.value);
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
                    onChange={(e) => setCpContextInput(e.target.value)}
                    placeholder="Atau ketik konteks sendiri..."
                    className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* KOLOM KANAN: PREVIEW NASKAH CP & PENGATURAN PEMECAHAN TP */}
          <div className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-4">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-wan-line pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded bg-[#0F766E] text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                    <FileText className="w-3.5 h-3.5" />
                  </span>
                  <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                    Pratinjau &amp; Sunting Naskah CP
                  </h4>
                </div>
                <div className="flex items-center gap-1.5">
                  {cpMode === "CATALOG" && selectedCatalogCp ? (
                    <span className="font-mono text-[10px] font-bold bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF] px-2 py-0.5 rounded">
                      {selectedCatalogCp.cp_code} · {selectedCatalogCp.element_name}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] font-bold bg-wan-mist text-wan-ink border border-wan-line px-2 py-0.5 rounded">
                      CP Mandiri
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-wan-line bg-wan-mist p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-wan-slate">
                    Naskah CP yang akan diolah menjadi TP:
                  </span>
                  <span className="font-mono text-[11px] text-wan-ink font-semibold">
                    {customCpText.trim().length} karakter
                  </span>
                </div>
                <textarea
                  value={customCpText}
                  onChange={(e) => setCustomCpText(e.target.value)}
                  rows={6}
                  placeholder="Pilih salah satu CP di kolom kiri atau susun CP Mandiri..."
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
            </div>

            {/* PENGATURAN PEMECAHAN TP */}
            <div className="pt-3 border-t border-wan-line space-y-3 text-xs">
              <div className="font-display font-bold text-sm text-wan-ink">
                Pengaturan Pemecahan TP
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">Semester</label>
                  <select
                    value={semesterMode}
                    onChange={(e) =>
                      setSemesterMode(e.target.value as "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT")
                    }
                    className="w-full h-9 rounded border border-wan-line bg-white px-2.5"
                  >
                    <option value="AUTO_SPLIT">Auto Split (Semester 1 &amp; 2)</option>
                    <option value="SEMESTER_1">Semester 1</option>
                    <option value="SEMESTER_2">Semester 2</option>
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
                  <label className="block font-semibold text-wan-slate mb-1">Batas Karakter</label>
                  <select
                    value={maxChars}
                    onChange={(e) => setMaxChars(Number(e.target.value))}
                    className="w-full h-9 rounded border border-wan-line bg-white px-2.5"
                  >
                    <option value={100}>100 karakter (Standar e-Rapor SD)</option>
                    <option value={150}>150 karakter (Standar)</option>
                    <option value={220}>220 karakter (Lengkap)</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || customCpText.trim().length < 15}
                onClick={handleGenerate}
                className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] active:bg-[#1FA896] text-[#0A0E16] px-4 font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                <Sparkles className="w-4 h-4" />
                <span>{busy ? "Menyusun Draf TP..." : "Buat Draf TP & Lanjut ke Step 2"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HALAMAN STEP 2: 2 KOLOM — KIRI PREVIEW CP ASAL, KANAN HASIL GENERATE TP */}
      {stepPage === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* KOLOM KIRI: PREVIEW CP ASAL (REFERENSI PEMBANDING) */}
          <div className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-wan-line pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold inline-flex items-center justify-center shrink-0">
                  <FileText className="w-3.5 h-3.5" />
                </span>
                <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                  Pratinjau CP Asal (Pembanding)
                </h4>
              </div>
              {sourceInfo?.code && (
                <span className="font-mono text-[11px] font-bold bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF] px-2 py-0.5 rounded">
                  {sourceInfo.code}
                </span>
              )}
            </div>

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
                  {sourceInfo?.element || "Umum / Mandiri"}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-wan-line bg-wan-mist p-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold uppercase tracking-wider text-wan-slate">
                  Naskah Capaian Pembelajaran Lengkap
                </span>
                <span className="font-mono text-wan-slate">
                  {(sourceInfo?.text ?? customCpText).length} karakter
                </span>
              </div>
              <p className="text-xs text-wan-ink leading-relaxed bg-white rounded border border-wan-line p-3">
                {sourceInfo?.text ?? customCpText}
              </p>
            </div>

            <div className="rounded-lg border border-wan-line bg-white p-3 space-y-1.5 text-xs">
              <div className="font-bold text-wan-ink text-[11px] uppercase tracking-wider">
                Pengaturan yang Digunakan
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded bg-wan-mist border border-wan-line px-2 py-0.5 font-semibold text-wan-ink">
                  {SEMESTER_MODE_LABELS[semesterMode]}
                </span>
                <span className="rounded bg-wan-mist border border-wan-line px-2 py-0.5 font-semibold text-wan-ink">
                  {STYLE_LABELS[style]}
                </span>
                <span className="rounded bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 font-mono font-bold text-[#0F766E]">
                  Maksimal {maxChars} karakter
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => setStepPage(1)}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0A0E16] bg-white hover:bg-wan-line px-4 text-xs font-bold text-[#0A0E16] transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Step 1 (Ubah CP / Pengaturan)
              </button>
            </div>
          </div>

          {/* KOLOM KANAN: HASIL GENERATE TP & SIMPAN */}
          <div className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-wan-line pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded bg-[#0F766E] text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <h4 className="font-display font-bold text-sm text-wan-ink truncate">
                  Hasil Generate TP ({drafts.length} Draf)
                </h4>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setDrafts((prev) => prev.map((d) => ({ ...d, selected: true })))}
                  className="text-[#0F766E] font-semibold hover:underline"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setDrafts((prev) => prev.map((d) => ({ ...d, selected: false })))}
                  className="text-slate-600 hover:underline"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[460px] overflow-y-auto main-scroll pr-1">
              {drafts.map((d, idx) => {
                const overLimit = d.char_count > 100;
                const dupKey = `${d.target_semester}|${d.tp_code.trim().toUpperCase()}`;
                const isDup = d.selected && duplicateCodeKeys.has(dupKey);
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
                        className={`ml-auto text-[11px] font-mono px-2 py-0.5 rounded font-semibold ${
                          overLimit
                            ? "bg-amber-100 text-amber-900 border border-amber-300"
                            : "bg-[#CCFBF1] text-[#0F766E] border border-[#2DD4BF]"
                        }`}
                      >
                        {d.char_count}/100 karakter {overLimit ? "(efisiensi saat ekspor)" : "· Valid"}
                      </span>
                    </div>

                    <textarea
                      value={d.description}
                      onChange={(e) => updateDraft(idx, { description: e.target.value })}
                      rows={2}
                      className="w-full rounded border border-wan-line bg-white px-3 py-2 text-xs text-wan-ink focus:border-[#0F766E] focus:outline-none"
                    />

                    {isDup && (
                      <div className="flex items-start gap-1.5 text-[11px] text-rose-800 bg-rose-100 border border-rose-300 rounded px-2.5 py-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>Kode TP ganda pada Semester {d.target_semester}. Ubah kode agar unik.</span>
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

            <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2 text-[11px] text-wan-ink leading-relaxed">
              <strong>Ringkasan Penyimpanan Batch:</strong>{" "}
              {activeSemester ? `(Semester aktif: ${activeSemester}) · ` : ""}
              <strong>
                {drafts.filter((d) => d.selected && d.target_semester === 1).length} TP Semester 1
              </strong>{" "}
              &amp;{" "}
              <strong>
                {drafts.filter((d) => d.selected && d.target_semester === 2).length} TP Semester 2
              </strong>
              . Kalimat di atas 100 karakter akan diefisienkan otomatis saat ekspor e-Rapor SD.
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => {
                  setDrafts([]);
                  setSourceInfo(null);
                  setStepPage(1);
                }}
                className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-wan-mist px-3.5 text-xs font-semibold text-wan-slate transition-colors"
              >
                Reset Draf
              </button>
              <button
                type="button"
                disabled={locked || saving || selectedCount === 0 || duplicateCodeKeys.size > 0}
                onClick={handleSaveSelected}
                className="h-9 inline-flex items-center gap-2 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] active:bg-[#1FA896] text-[#0A0E16] px-4 text-xs font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-4 h-4" />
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
      )}
    </div>
  );
}
