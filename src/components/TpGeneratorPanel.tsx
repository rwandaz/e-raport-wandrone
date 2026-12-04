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
  Wand2,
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
  forceBuilderOpenTick?: number;
  onSaved: () => Promise<void> | void;
}

const STEPS = [
  { num: 1, title: "Sumber CP (Pilih atau Buat)", short: "Gunakan CP resmi atau Panduan CP Interaktif" },
  { num: 2, title: "Atur Semester & Gaya TP", short: "Pilih target semester dan gaya bahasa" },
  { num: 3, title: "Periksa & Simpan TP", short: "Cek kalimat utuh lalu simpan ke daftar" },
];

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
  "dalam konteks kehidupan sehari-hari di rumah dan sekolah",
];

export function TpGeneratorPanel({
  academicYearId,
  subject,
  activeGrade,
  cps,
  preselectedCpId,
  forceBuilderOpenTick,
  onSaved,
}: TpGeneratorPanelProps) {
  const [step, setStep] = useState<number>(1);
  const [cpMode, setCpMode] = useState<"CATALOG" | "CUSTOM">("CATALOG");
  const [cpId, setCpId] = useState("");
  const [cpSearch, setCpSearch] = useState("");
  const [customCpText, setCustomCpText] = useState("");

  // Interactive Step-by-Step CP Builder State
  const [cpElementInput, setCpElementInput] = useState("");
  const [selectedKkos, setSelectedKkos] = useState<string[]>(["memahami"]);
  const [cpMateriInput, setCpMateriInput] = useState("");
  const [cpContextInput, setCpContextInput] = useState("");

  const [semesterMode, setSemesterMode] = useState<"SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT">("AUTO_SPLIT");
  const [style, setStyle] = useState<"RAPOR" | "ATP">("RAPOR");
  const [maxChars, setMaxChars] = useState<number>(150);

  const [drafts, setDrafts] = useState<EditableGeneratedTp[]>([]);
  const [sourceInfo, setSourceInfo] = useState<{ code?: string | null; element?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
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
    setStep(1);
    setDrafts([]);
    setMsg(null);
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

  useEffect(() => {
    if (forceBuilderOpenTick && forceBuilderOpenTick > 0) {
      setCpMode("CUSTOM");
      setCpId("");
      setStep(1);
      setErr(null);
    }
  }, [forceBuilderOpenTick]);

  // Live sentence assembly from Interactive CP Builder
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
      if (prev.length >= 2) {
        return [prev[1], verb];
      }
      return [...prev, verb];
    });
  }

  function handleSelectCpCard(cp: CapaianPembelajaran) {
    setCpId(cp.id);
    setCustomCpText(cp.description);
    setErr(null);
  }

  function goToStep(target: number) {
    setErr(null);
    if (target >= 2) {
      if (cpMode === "CATALOG" && !cpId && !customCpText.trim()) {
        setErr("Pilih salah satu Capaian Pembelajaran (CP) di Langkah 1 terlebih dahulu.");
        return;
      }
      if (cpMode === "CUSTOM" && customCpText.trim().length < 20) {
        setErr(
          "Lengkapi Panduan Buat CP Interaktif (minimal pilih KKO dan isi Lingkup Materi) sebelum melanjutkan."
        );
        return;
      }
    }
    if (target === 3 && drafts.length === 0) {
      setErr("Klik 'Buat Draf TP Otomatis' di Langkah 2 terlebih dahulu.");
      return;
    }
    setStep(target);
  }

  async function handleGenerate() {
    setErr(null);
    setMsg(null);
    const textToUse = customCpText.trim();
    if (!textToUse || textToUse.length < 15) {
      setErr("Teks CP masih terlalu pendek. Lengkapi materi CP di Langkah 1 terlebih dahulu.");
      setStep(1);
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
        code: preview.source_cp_code ?? (cpElementInput.trim() || "CP Kustom"),
        element: preview.source_element ?? cpElementInput.trim(),
      });
      setDrafts(preview.items.map((item) => ({ ...item, selected: true })));
      if (preview.items.length === 0) {
        setErr("Teks CP terlalu pendek untuk dipecah menjadi TP. Tambahkan rincian materi.");
      } else {
        setStep(3);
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
    setMsg(null);
    try {
      const saved = await api.batchUpsertTujuanPembelajaran(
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
      setMsg(
        `Berhasil menyimpan ${saved.length} Tujuan Pembelajaran untuk ${subject.name} (${activeGrade.label} · Fase ${activeGrade.phase_code}).`
      );
      setDrafts([]);
      setStep(1);
      await onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const selectedCount = drafts.filter((d) => d.selected).length;

  return (
    <div className="bg-white rounded border border-wan-line overflow-hidden">
      {/* Header Dark WanDrone Flat */}
      <div className="bg-wan-ink text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-wan-teal text-wan-ink flex items-center justify-center shrink-0">
            <Wand2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base tracking-wide text-white">
              Generator TP &amp; Pembuat CP Interaktif — {subject.name}
            </h3>
            <p className="text-xs text-slate-300">
              Otomatis menyusun kalimat baku bahasa Indonesia sesuai EYD untuk{" "}
              <strong>{activeGrade.label}</strong> (<strong>Fase {activeGrade.phase_code}</strong>).
            </p>
          </div>
        </div>
        <span className="rounded bg-slate-800 border border-wan-teal/30 px-3 py-1.5 text-xs font-mono text-wan-teal">
          {subject.code} · {activeGrade.label} · Fase {activeGrade.phase_code}
        </span>
      </div>

      {/* Stepper 3 Langkah Flat */}
      <div className="bg-wan-mist border-b border-wan-line px-5 py-2.5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {STEPS.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => goToStep(s.num)}
                className={`flex items-center gap-2.5 p-2.5 rounded border text-left transition-colors ${
                  isActive
                    ? "bg-white border-wan-tealDeep"
                    : isDone
                    ? "bg-teal-50/70 border-teal-200 hover:bg-white"
                    : "bg-transparent border-transparent hover:bg-white/70"
                }`}
              >
                <div
                  className={`w-6 h-6 rounded flex items-center justify-center text-xs font-bold shrink-0 ${
                    isActive
                      ? "bg-wan-ink text-wan-teal"
                      : isDone
                      ? "bg-wan-tealDeep text-white"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : s.num}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-wan-ink truncate">{s.title}</div>
                  <div className="text-[11px] text-wan-slate truncate">{s.short}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {err && (
          <div className="rounded bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
            {err}
          </div>
        )}
        {msg && (
          <div className="rounded bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{msg}</span>
          </div>
        )}

        {/* LANGKAH 1 */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCpMode("CATALOG")}
                className={`p-3.5 rounded border text-left flex items-start gap-3 transition-colors ${
                  cpMode === "CATALOG"
                    ? "border-wan-tealDeep bg-teal-50/60"
                    : "border-wan-line hover:bg-wan-mist/50"
                }`}
              >
                <BookOpenCheck
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    cpMode === "CATALOG" ? "text-wan-tealDeep" : "text-slate-400"
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-wan-ink">
                    1. Pilih Katalog CP Resmi Kemendikdasmen
                  </div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    {matchingCps.length} CP resmi tersedia untuk {subject.name} (Fase{" "}
                    {activeGrade.phase_code}).
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCpMode("CUSTOM");
                  setCpId("");
                }}
                className={`p-3.5 rounded border text-left flex items-start gap-3 transition-colors ${
                  cpMode === "CUSTOM"
                    ? "border-wan-tealDeep bg-teal-50/60"
                    : "border-wan-line hover:bg-wan-mist/50"
                }`}
              >
                <FileEdit
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    cpMode === "CUSTOM" ? "text-wan-tealDeep" : "text-slate-400"
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-wan-ink">
                    2. Buat CP Interaktif (Panduan Step-by-Step)
                  </div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    Susun kalimat CP terstruktur anti-rancu &amp; sesuai kaidah bahasa Indonesia.
                  </div>
                </div>
              </button>
            </div>

            {cpMode === "CATALOG" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-wan-ink">
                    Elemen Capaian Pembelajaran ({subject.name} · Fase {activeGrade.phase_code})
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={cpSearch}
                      onChange={(e) => setCpSearch(e.target.value)}
                      placeholder="Cari elemen atau topik CP..."
                      className="w-full h-9 rounded border border-wan-line pl-8 pr-3 text-xs focus:border-wan-tealDeep focus:outline-none"
                    />
                  </div>
                </div>

                {matchingCps.length === 0 ? (
                  <div className="rounded border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    Katalog CP resmi belum memiliki entri kode mapel{" "}
                    <strong>{subject.code}</strong> di Fase {activeGrade.phase_code}. Gunakan{" "}
                    <strong>Buat CP Interaktif (Step-by-Step)</strong> untuk menyusun CP Anda.
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto main-scroll grid grid-cols-1 md:grid-cols-2 gap-2.5 pr-1">
                    {matchingCps.map((cp) => {
                      const active = cp.id === cpId;
                      return (
                        <button
                          key={cp.id}
                          type="button"
                          onClick={() => handleSelectCpCard(cp)}
                          className={`p-3 rounded border text-left transition-colors ${
                            active
                              ? "border-wan-tealDeep bg-teal-50/70"
                              : "border-wan-line hover:bg-wan-mist/50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-mono text-[11px] font-bold text-wan-tealDeep">
                              {cp.cp_code} · Fase {cp.phase_code}
                            </span>
                            {active && (
                              <span className="inline-flex items-center gap-1 rounded bg-wan-ink text-wan-teal px-2 py-0.5 text-[10px] font-semibold">
                                <Check className="w-3 h-3" /> Dipilih
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-bold text-wan-ink">
                            Elemen: {cp.element_name}
                          </div>
                          <p className="text-[11px] text-wan-slate line-clamp-2 mt-1 leading-relaxed">
                            {cp.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {cpId && (
                  <div className="rounded bg-wan-mist border border-wan-line p-3.5 space-y-1.5">
                    <div className="text-[11px] font-bold text-wan-slate uppercase tracking-wider">
                      Isi Teks CP Terpilih (Dapat Disunting):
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
              /* INTERACTIVE STEP-BY-STEP CP BUILDER */
              <div className="rounded border border-wan-line bg-wan-mist/40 p-4 space-y-4">
                <div className="border-b border-wan-line pb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display font-bold text-sm text-wan-ink">
                      Panduan Step-by-Step Membuat CP Baku (Fase {activeGrade.phase_code})
                    </h4>
                    <p className="text-[11px] text-wan-slate">
                      Isi 4 bagian di bawah ini — sistem otomatis menyusun kalimat CP efektif sesuai
                      EYD tanpa kata hubung menggantung.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-wan-ink mb-1">
                      Langkah A: Nama Elemen / Topik
                    </label>
                    <input
                      value={cpElementInput}
                      onChange={(e) => setCpElementInput(e.target.value)}
                      placeholder="Mis: Pemahaman Konsep / Kosakata Daerah"
                      className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-wan-tealDeep focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-wan-ink mb-1">
                      Langkah C: Lingkup Materi Inti (Wajib)
                    </label>
                    <input
                      value={cpMateriInput}
                      onChange={(e) => setCpMateriInput(e.target.value)}
                      placeholder="Mis: cara membaca jam dan menghitung selisih waktu"
                      className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-wan-tealDeep focus:outline-none"
                    />
                  </div>
                </div>

                {/* Langkah B: Pilih KKO */}
                <div className="space-y-2 text-xs">
                  <div className="font-bold text-wan-ink">
                    Langkah B: Pilih 1 atau 2 Kata Kerja Operasional (KKO):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {KKO_PRESET_GROUPS.map((grp) => (
                      <div
                        key={grp.label}
                        className="rounded border border-wan-line bg-white p-2.5 space-y-1.5"
                      >
                        <div className="text-[10px] font-bold uppercase text-wan-slate">
                          {grp.label}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {grp.verbs.map((v) => {
                            const active = selectedKkos.includes(v);
                            return (
                              <button
                                key={v}
                                type="button"
                                onClick={() => toggleKko(v)}
                                className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                  active
                                    ? "bg-wan-ink text-wan-teal border-wan-ink"
                                    : "bg-wan-mist border-wan-line text-wan-ink hover:bg-teal-50"
                                }`}
                              >
                                {v}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Langkah D: Konteks */}
                <div className="space-y-2 text-xs">
                  <label className="block font-bold text-wan-ink">
                    Langkah D: Konteks / Pengalaman Belajar (Opsional — klik saran atau ketik):
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CONTEXT_PRESETS.map((ctx) => (
                      <button
                        key={ctx}
                        type="button"
                        onClick={() => setCpContextInput(ctx)}
                        className={`px-2.5 py-1 rounded border text-[11px] transition-colors ${
                          cpContextInput === ctx
                            ? "bg-teal-50 border-wan-tealDeep text-wan-tealDeep font-semibold"
                            : "bg-white border-wan-line text-wan-slate hover:bg-wan-mist"
                        }`}
                      >
                        {ctx}
                      </button>
                    ))}
                  </div>
                  <input
                    value={cpContextInput}
                    onChange={(e) => setCpContextInput(e.target.value)}
                    placeholder="Contoh: melalui kegiatan praktik langsung dan diskusi bersama teman"
                    className="w-full h-9 rounded border border-wan-line bg-white px-3 focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>

                {/* Live Output Kalimat CP */}
                <div className="rounded border border-wan-tealDeep/40 bg-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-wan-tealDeep uppercase">
                      Hasil Rumusan CP Terstruktur (Dapat Disunting Langsung):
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
                    rows={3}
                    placeholder="Hasil rumusan CP akan muncul otomatis di sini setelah Anda mengisi Langkah A–D, atau ketik kalimat CP secara langsung..."
                    className="w-full rounded border border-wan-line bg-wan-mist/30 px-3 py-2 text-xs text-wan-ink focus:border-wan-tealDeep focus:outline-none"
                  />
                  {cpWarnings.length > 0 && (
                    <div className="space-y-1">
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
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="h-9 inline-flex items-center gap-2 rounded bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-5 text-xs font-bold transition-colors"
              >
                <span>Lanjut Atur Semester &amp; Gaya TP</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 2 */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded border border-wan-line bg-wan-mist/40 space-y-2">
                <label className="block text-xs font-bold text-wan-ink">Distribusi Semester</label>
                <select
                  value={semesterMode}
                  onChange={(e) =>
                    setSemesterMode(
                      e.target.value as "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT"
                    )
                  }
                  className="w-full h-9 rounded border border-wan-line bg-white px-3 text-xs font-medium"
                >
                  <option value="AUTO_SPLIT">Bagi Rata Otomatis (Sem 1 &amp; Sem 2)</option>
                  <option value="SEMESTER_1">Semua untuk Semester 1 (Ganjil)</option>
                  <option value="SEMESTER_2">Semua untuk Semester 2 (Genap)</option>
                </select>
                <p className="text-[11px] text-wan-slate">
                  Separuh pertama TP masuk Semester 1, sisanya Semester 2.
                </p>
              </div>

              <div className="p-4 rounded border border-wan-line bg-wan-mist/40 space-y-2">
                <label className="block text-xs font-bold text-wan-ink">Gaya Kalimat TP</label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as "RAPOR" | "ATP")}
                  className="w-full h-9 rounded border border-wan-line bg-white px-3 text-xs font-medium"
                >
                  <option value="RAPOR">Frasa Kompetensi Rapor (Direkomendasikan)</option>
                  <option value="ATP">Kalimat Utuh (&quot;Peserta didik mampu...&quot;)</option>
                </select>
                <p className="text-[11px] text-wan-slate">
                  Format Rapor menyusun kalimat mulus ke deskripsi rapor tanpa kata hubung rancu.
                </p>
              </div>

              <div className="p-4 rounded border border-wan-line bg-wan-mist/40 space-y-2">
                <label className="block text-xs font-bold text-wan-ink">Target Panjang TP</label>
                <select
                  value={maxChars}
                  onChange={(e) => setMaxChars(Number(e.target.value))}
                  className="w-full h-9 rounded border border-wan-line bg-white px-3 text-xs font-medium"
                >
                  <option value={120}>Ringkas (± 120 karakter, utuh)</option>
                  <option value={150}>Standar (± 150 karakter, utuh)</option>
                  <option value={220}>Deskriptif (± 220 karakter, lengkap)</option>
                </select>
                <p className="text-[11px] text-wan-slate">
                  Dipadatkan pada batas klausa agar kalimat tidak pernah terpotong menggantung.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-wan-line">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="h-9 inline-flex items-center gap-1.5 rounded border border-wan-line bg-white hover:bg-wan-mist px-4 text-xs font-semibold text-wan-slate"
              >
                <ArrowLeft className="w-4 h-4" /> Kembali
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleGenerate}
                className="h-9 inline-flex items-center gap-2 rounded bg-wan-ink hover:bg-slate-800 text-wan-teal px-5 text-xs font-bold transition-colors disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" />
                <span>{busy ? "Menyusun TP..." : "Buat Draf TP Otomatis"}</span>
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 3 */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-wan-mist border border-wan-line rounded px-4 py-2.5 text-xs">
              <div>
                <strong>{drafts.length} Draf TP</strong> untuk{" "}
                <span className="font-semibold text-wan-tealDeep">{subject.name}</span> (
                {activeGrade.label})
                {sourceInfo?.code && (
                  <span className="ml-2 text-slate-600">
                    · Dasar CP: <strong className="font-mono">{sourceInfo.code}</strong>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setDrafts((prev) => prev.map((d) => ({ ...d, selected: true })))
                  }
                  className="text-wan-tealDeep font-semibold hover:underline"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDrafts((prev) => prev.map((d) => ({ ...d, selected: false })))
                  }
                  className="text-slate-500 hover:underline"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-96 overflow-y-auto main-scroll pr-1">
              {drafts.map((d, idx) => (
                <div
                  key={`${d.tp_code}-${idx}`}
                  className={`rounded border p-3.5 transition-colors ${
                    d.selected
                      ? "bg-white border-wan-tealDeep/40"
                      : "bg-slate-50 border-slate-200 opacity-60"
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
                      className="w-36 h-8 rounded border border-wan-line px-2.5 font-mono text-xs font-semibold"
                    />
                    <select
                      value={d.target_semester}
                      onChange={(e) =>
                        updateDraft(idx, { target_semester: Number(e.target.value) })
                      }
                      className="h-8 rounded border border-wan-line px-2.5 text-xs bg-white"
                    >
                      <option value={1}>Semester 1</option>
                      <option value={2}>Semester 2</option>
                    </select>
                    <span className="ml-auto text-[11px] font-mono text-slate-400">
                      {d.char_count} karakter
                    </span>
                  </div>
                  <textarea
                    value={d.description}
                    onChange={(e) => updateDraft(idx, { description: e.target.value })}
                    rows={2}
                    className="w-full rounded border border-wan-line px-3 py-2 text-xs text-wan-ink focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-wan-line">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="h-9 inline-flex items-center gap-1.5 rounded border border-wan-line bg-white hover:bg-wan-mist px-4 text-xs font-semibold text-wan-slate"
              >
                <ArrowLeft className="w-4 h-4" /> Atur Ulang
              </button>
              <button
                type="button"
                disabled={saving || selectedCount === 0}
                onClick={handleSaveSelected}
                className="h-9 inline-flex items-center gap-2 rounded bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-5 text-xs font-bold transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? "Menyimpan..." : `Simpan ${selectedCount} TP ke Daftar`}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
