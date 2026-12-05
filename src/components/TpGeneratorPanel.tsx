import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  FileEdit,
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
  const [cpMode, setCpMode] = useState<"CATALOG" | "CUSTOM">("CATALOG");
  const [stepTab, setStepTab] = useState<"COMPOSE" | "REVIEW">("COMPOSE");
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
  const [sourceInfo, setSourceInfo] = useState<{ code?: string | null; element?: string | null } | null>(null);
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

  useEffect(() => {
    setDrafts([]);
    setStepTab("COMPOSE");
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

    if (matchingCps.length > 0) {
      setCpMode("CATALOG");
      setCpId(matchingCps[0].id);
      setCustomCpText(matchingCps[0].description);
    } else {
      setCpMode("CUSTOM");
      setCpId("");
      setCustomCpText("");
    }
  }, [subject.id, activeGrade.id, preselectedCpId]);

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

  function toggleKko(verb: string) {
    setSelectedKkos((prev) => {
      if (prev.includes(verb)) {
        return prev.length > 1 ? prev.filter((v) => v !== verb) : prev;
      }
      if (prev.length >= 2) return [prev[1], verb];
      return [...prev, verb];
    });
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
      setSourceInfo({ code: preview.source_cp_code ?? "CP Kustom", element: preview.source_element });
      setDrafts(preview.items.map((item) => ({ ...item, selected: true })));
      if (preview.items.length === 0) {
        setErr("Teks CP terlalu pendek untuk dipecah menjadi TP. Tambahkan rincian materi.");
      } else {
        setStepTab("REVIEW");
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
      setStepTab("COMPOSE");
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
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-700 font-medium">
          {err}
        </div>
      )}

      {/* 2 TAB SEIMBANG: LANGKAH 1 (ATUR CP & PEMECAHAN) & LANGKAH 2 (PERIKSA & SIMPAN DRAF) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white rounded-lg border border-indigo-200 p-2">
        <button
          type="button"
          onClick={() => setStepTab("COMPOSE")}
          className={`w-full h-11 rounded-lg px-3.5 flex items-center justify-center gap-2 text-xs font-bold transition-colors border ${
            stepTab === "COMPOSE"
              ? "bg-indigo-600 text-white border-indigo-700 shadow-sm"
              : "bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100"
          }`}
        >
          <span
            className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
              stepTab === "COMPOSE" ? "bg-amber-400 text-slate-950" : "bg-indigo-200 text-indigo-950"
            }`}
          >
            1
          </span>
          <span className="truncate">Atur CP &amp; Pemecahan TP</span>
        </button>

        <button
          type="button"
          onClick={() => setStepTab("REVIEW")}
          className={`w-full h-11 rounded-lg px-3.5 flex items-center justify-center gap-2 text-xs font-bold transition-colors border ${
            stepTab === "REVIEW"
              ? "bg-emerald-600 text-white border-emerald-700 shadow-sm"
              : "bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100"
          }`}
        >
          <span
            className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
              stepTab === "REVIEW" ? "bg-amber-400 text-slate-950" : "bg-emerald-200 text-emerald-950"
            }`}
          >
            2
          </span>
          <span className="truncate">Periksa &amp; Simpan Draf TP</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-mono shrink-0 ${
              stepTab === "REVIEW"
                ? "bg-emerald-800 text-white"
                : "bg-white text-emerald-900 border border-emerald-300"
            }`}
          >
            {drafts.length} Draf
          </span>
        </button>
      </div>

      {/* TAB 1: TENTUKAN CP & PENGATURAN PEMECAHAN TP */}
      {stepTab === "COMPOSE" && (
        <div className="bg-white rounded-lg border-2 border-indigo-200 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-indigo-600 text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                1
              </span>
              <h4 className="font-display font-bold text-sm text-wan-ink">
                Tentukan Capaian Pembelajaran (CP) — {subject.name} (Fase {activeGrade.phase_code})
              </h4>
            </div>
            <div className="inline-flex rounded-lg border border-sky-200 bg-sky-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCpMode("CATALOG")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors ${
                  cpMode === "CATALOG"
                    ? "bg-[#0284C7] text-white"
                    : "text-sky-900 hover:bg-sky-100"
                }`}
              >
                <BookOpenCheck className="w-3.5 h-3.5" /> CP Resmi ({matchingCps.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCpMode("CUSTOM");
                  setCpId("");
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors ${
                  cpMode === "CUSTOM"
                    ? "bg-[#0284C7] text-white"
                    : "text-sky-900 hover:bg-sky-100"
                }`}
              >
                <FileEdit className="w-3.5 h-3.5" /> Buat CP Mandiri
              </button>
            </div>
          </div>

          {cpMode === "CATALOG" ? (
            <div className="space-y-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={cpSearch}
                  onChange={(e) => setCpSearch(e.target.value)}
                  placeholder="Cari elemen atau materi CP..."
                  className="w-full h-9 rounded border border-wan-line pl-8 pr-3 text-xs focus:border-wan-tealDeep focus:outline-none"
                />
              </div>

              {matchingCps.length === 0 ? (
                <div className="rounded border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  Belum ada entri CP resmi untuk mapel <strong>{subject.name}</strong> di Fase{" "}
                  {activeGrade.phase_code}. Silakan pilih tab <strong>Buat CP Mandiri</strong> di
                  kanan atas.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto main-scroll grid grid-cols-1 md:grid-cols-2 gap-2.5 pr-1">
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
                        className={`p-3 rounded border text-left transition-colors ${
                          active
                            ? "border-[#0284C7] bg-sky-100"
                            : "border-slate-300 bg-white hover:bg-sky-50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-mono text-[11px] font-bold text-sky-800">
                            {cp.cp_code} · {cp.element_name}
                          </span>
                          {active && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#0284C7] text-white px-1.5 py-0.5 text-[10px] font-semibold">
                              <Check className="w-3 h-3" /> Dipilih
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-wan-slate line-clamp-2 leading-relaxed">
                          {cp.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {cpId && (
                <div className="rounded bg-sky-100 border border-sky-300 p-3 space-y-1">
                  <div className="text-[11px] font-bold text-wan-slate">
                    Naskah CP Terpilih (bisa disunting sebelum dibuat menjadi TP):
                  </div>
                  <textarea
                    value={customCpText}
                    onChange={(e) => setCustomCpText(e.target.value)}
                    rows={3}
                    className="w-full rounded border border-wan-line bg-white px-3 py-2 text-xs text-wan-ink focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-wan-ink mb-1">
                    A. Pilih 1–2 Kata Kerja Operasional (KKO)
                  </label>
                  <div className="flex flex-wrap gap-1 border border-indigo-200 rounded bg-indigo-50 p-2">
                    {KKO_PRESET_GROUPS.flatMap((g) => g.verbs).map((v) => {
                      const active = selectedKkos.includes(v);
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => toggleKko(v)}
                          className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                            active
                              ? "bg-indigo-600 text-white border-indigo-700"
                              : "bg-white border-indigo-200 text-wan-ink hover:bg-indigo-100"
                          }`}
                        >
                          {v}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-2.5">
                  <div>
                    <label className="block font-bold text-wan-ink mb-1">
                      B. Lingkup Materi Inti (Wajib)
                    </label>
                    <input
                      value={cpMateriInput}
                      onChange={(e) => setCpMateriInput(e.target.value)}
                      placeholder="Mis: cara membaca waktu dan menghitung selisih jam"
                      className="w-full h-9 rounded border border-wan-line px-3 focus:border-wan-tealDeep focus:outline-none"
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
                      className="w-full h-9 rounded border border-wan-line bg-white px-2.5 mb-1.5"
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
                      className="w-full h-9 rounded border border-wan-line px-3 focus:border-wan-tealDeep focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded border-2 border-sky-300 bg-sky-50 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-wan-tealDeep">
                    Hasil Kalimat CP Baku:
                  </span>
                  {customCpText.trim().length >= 20 && cpWarnings.length === 0 && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Kaidah Bahasa Valid
                    </span>
                  )}
                </div>
                <textarea
                  value={customCpText}
                  onChange={(e) => setCustomCpText(e.target.value)}
                  rows={2}
                  placeholder="Isi Materi Inti di atas atau ketik langsung kalimat CP..."
                  className="w-full rounded border border-wan-line bg-white px-3 py-2 text-xs text-wan-ink focus:border-wan-tealDeep focus:outline-none"
                />
                {cpWarnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PENGATURAN PEMECAHAN TP */}
          <div className="pt-3 border-t border-indigo-100 flex flex-wrap items-end gap-2.5 text-xs">
            <div className="flex items-center gap-2 mr-auto">
              <span className="w-6 h-6 rounded-md bg-amber-500 text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                ⚙
              </span>
              <span className="font-display font-bold text-sm text-wan-ink">
                Pengaturan Pemecahan TP
              </span>
            </div>

            <div>
              <label className="block font-semibold text-wan-slate mb-1">Semester</label>
              <select
                value={semesterMode}
                onChange={(e) =>
                  setSemesterMode(e.target.value as "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT")
                }
                className="h-9 rounded border border-wan-line bg-white px-3"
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
                className="h-9 rounded border border-wan-line bg-white px-3"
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
                className="h-9 rounded border border-wan-line bg-white px-3"
              >
                <option value={100}>100 karakter (Standar e-Rapor SD)</option>
                <option value={150}>150 karakter (Standar)</option>
                <option value={220}>220 karakter (Lengkap)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGenerate}
              className="w-full sm:w-auto h-9 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white px-4 font-bold transition-colors disabled:bg-slate-300 disabled:text-slate-600"
            >
              <Sparkles className="w-4 h-4" />
              <span>{busy ? "Menyusun..." : "Buat Draf TP"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: PERIKSA & SIMPAN DRAF TP */}
      {stepTab === "REVIEW" && (
        drafts.length === 0 ? (
          <div className="bg-white rounded-lg border-2 border-emerald-200 p-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-display font-bold text-sm text-wan-ink">
                Belum Ada Draf TP yang Disusun
              </h4>
              <p className="text-xs text-wan-slate mt-1">
                Pilih CP dan atur pemecahan TP pada Tab 1, lalu klik <strong>Buat Draf TP</strong> untuk meninjau hasilnya di sini.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStepTab("COMPOSE")}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 text-xs font-bold transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Tab 1 (Atur CP)
            </button>
          </div>
        ) : (
        <div className="bg-white rounded-lg border-2 border-emerald-200 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center">
                2
              </span>
              <h4 className="font-display font-bold text-sm text-wan-ink">
                Periksa {drafts.length} Draf TP ({subject.name} · {activeGrade.label})
              </h4>
              {sourceInfo?.code && (
                <span className="font-mono text-[11px] bg-sky-100 text-sky-900 border border-sky-300 px-2 py-0.5 rounded font-semibold">
                  CP: {sourceInfo.code}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setDrafts((prev) => prev.map((d) => ({ ...d, selected: true })))}
                className="text-sky-700 font-semibold hover:underline"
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

          <div className="space-y-2.5 max-h-96 overflow-y-auto main-scroll pr-1">
            {drafts.map((d, idx) => {
              const overLimit = d.char_count > 100;
              return (
                <div
                  key={`${d.tp_code}-${idx}`}
                  className={`rounded-lg border p-3 transition-colors ${
                    d.selected ? "bg-white border-emerald-400" : "bg-slate-100 border-slate-300 text-slate-600"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <input
                      type="checkbox"
                      checked={d.selected}
                      onChange={(e) => updateDraft(idx, { selected: e.target.checked })}
                      className="rounded border-slate-300"
                    />
                    <input
                      value={d.tp_code}
                      onChange={(e) => updateDraft(idx, { tp_code: e.target.value })}
                      className="w-36 h-8 rounded border border-wan-line bg-white px-2.5 font-mono text-xs font-semibold"
                    />
                    <select
                      value={d.target_semester}
                      onChange={(e) => updateDraft(idx, { target_semester: Number(e.target.value) })}
                      className="h-8 rounded border border-wan-line px-2.5 text-xs bg-white"
                    >
                      <option value={1}>Semester 1</option>
                      <option value={2}>Semester 2</option>
                    </select>
                    <span
                      className={`ml-auto text-[11px] font-mono px-2 py-0.5 rounded font-semibold ${
                        overLimit
                          ? "bg-amber-100 text-amber-900 border border-amber-300"
                          : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                      }`}
                    >
                      {d.char_count}/100 karakter {overLimit ? "(akan diefisienkan saat ekspor)" : "· Valid"}
                    </span>
                  </div>
                  <textarea
                    value={d.description}
                    onChange={(e) => updateDraft(idx, { description: e.target.value })}
                    rows={2}
                    className="w-full rounded border border-wan-line bg-white px-3 py-2 text-xs text-wan-ink focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              );
            })}
          </div>

          <div className="rounded border border-sky-300 bg-sky-100 px-3.5 py-2 text-[11px] text-sky-950 leading-relaxed">
            <strong>Keterangan Penyimpanan Batch:</strong> TP terpilih akan disimpan ke paket Tahun Ajaran aktif{" "}
            {activeSemester ? `(Semester aktif saat ini: Semester ${activeSemester})` : ""} dengan pembagian{" "}
            <strong>
              {drafts.filter((d) => d.selected && d.target_semester === 1).length} TP Semester 1
            </strong>{" "}
            &amp;{" "}
            <strong>
              {drafts.filter((d) => d.selected && d.target_semester === 2).length} TP Semester 2
            </strong>
            . Kalimat yang melebihi 100 karakter akan diefisienkan otomatis saat ekspor e-Rapor SD.
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-emerald-100">
            <button
              type="button"
              onClick={() => setStepTab("COMPOSE")}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 px-4 text-xs font-semibold text-indigo-900"
            >
              <ArrowLeft className="w-4 h-4" /> Kembali ke Tab 1 (CP &amp; Pengaturan)
            </button>
            <button
              type="button"
              disabled={locked || saving || selectedCount === 0}
              onClick={handleSaveSelected}
              className="h-9 inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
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
        )
      )}
    </div>
  );
}
