import { useEffect, useMemo, useState } from "react";
import {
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

interface EditableGeneratedTp extends GeneratedTpItem {
  selected: boolean;
}

interface TpGeneratorPanelProps {
  academicYearId: string;
  subject: Subject;
  activeGrade: GradeLevel;
  cps: CapaianPembelajaran[];
  onSaved: () => Promise<void> | void;
}

const STEPS = [
  { num: 1, title: "Pilih Sumber Materi (CP)", short: "CP resmi otomatis sesuai mapel & fase" },
  { num: 2, title: "Atur Semester & Buat TP", short: "Pilih target semester dan gaya kalimat" },
  { num: 3, title: "Periksa & Simpan", short: "Edit seperlunya lalu simpan ke daftar" },
];

export function TpGeneratorPanel({
  academicYearId,
  subject,
  activeGrade,
  cps,
  onSaved,
}: TpGeneratorPanelProps) {
  const [step, setStep] = useState<number>(1);
  const [cpMode, setCpMode] = useState<"CATALOG" | "CUSTOM">("CATALOG");
  const [cpId, setCpId] = useState("");
  const [cpSearch, setCpSearch] = useState("");
  const [customCpText, setCustomCpText] = useState("");

  const [semesterMode, setSemesterMode] = useState<"SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT">("AUTO_SPLIT");
  const [style, setStyle] = useState<"RAPOR" | "ATP">("RAPOR");
  const [maxChars, setMaxChars] = useState<number>(140);

  const [drafts, setDrafts] = useState<EditableGeneratedTp[]>([]);
  const [sourceInfo, setSourceInfo] = useState<{ code?: string | null; element?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Filter CP catalog automatically using active Subject & active Grade's Phase!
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

  // Reset state cleanly whenever user switches Subject tab
  useEffect(() => {
    setStep(1);
    setDrafts([]);
    setMsg(null);
    setErr(null);
    setCpSearch("");
    if (matchingCps.length > 0) {
      setCpId(matchingCps[0].id);
      setCustomCpText(matchingCps[0].description);
    } else {
      setCpId("");
      setCustomCpText("");
    }
  }, [subject.id, activeGrade.id]);

  // Keep selected CP valid inside pool
  useEffect(() => {
    if (cpMode === "CATALOG" && matchingCps.length > 0) {
      const stillExists = matchingCps.some((c) => c.id === cpId);
      if (!stillExists) {
        setCpId(matchingCps[0].id);
        setCustomCpText(matchingCps[0].description);
      }
    }
  }, [matchingCps, cpMode, cpId]);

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
      if (cpMode === "CUSTOM" && customCpText.trim().length < 15) {
        setErr("Masukkan teks CP minimal beberapa kata agar dapat dipecah menjadi TP.");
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
    if (cpMode === "CATALOG" && !cpId && !textToUse) {
      setErr("Pilih salah satu Capaian Pembelajaran terlebih dahulu.");
      setStep(1);
      return;
    }
    if (cpMode === "CUSTOM" && textToUse.length < 10) {
      setErr("Tuliskan atau tempel teks CP terlebih dahulu.");
      setStep(1);
      return;
    }

    setBusy(true);
    try {
      const preview = await api.generateTpFromCp({
        academic_year_id: academicYearId,
        subject_id: subject.id,
        cp_id: cpMode === "CATALOG" && cpId ? cpId : undefined,
        custom_cp_text: textToUse || undefined,
        grade_level_ids: [activeGrade.id],
        semester_mode: semesterMode,
        max_chars: maxChars,
        style,
      });
      setSourceInfo({ code: preview.source_cp_code, element: preview.source_element });
      setDrafts(preview.items.map((item) => ({ ...item, selected: true })));
      if (preview.items.length === 0) {
        setErr("Teks CP terlalu pendek untuk dipecah menjadi TP. Coba lengkapi kalimat CP.");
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
    <div className="bg-white rounded-xl border border-wan-line overflow-hidden shadow-sm">
      {/* Header Dark WanDrone */}
      <div className="bg-wan-ink text-wan-inkDark px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-wan-teal text-wan-ink flex items-center justify-center shrink-0">
            <Wand2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base tracking-wide text-white">
              TP Generator Otomatis — {subject.name}
            </h3>
            <p className="text-xs text-wan-mutedDark">
              Otomatis mendeteksi <strong>{activeGrade.label}</strong> (<strong>Fase {activeGrade.phase_code}</strong>) &amp; menyertakan dasar CP resmi pada setiap TP yang dibuat.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center rounded-lg bg-wan-inkSoft border border-wan-teal/30 px-3 py-1.5 text-xs font-mono text-wan-teal">
          {subject.code} · {activeGrade.label} · Fase {activeGrade.phase_code}
        </span>
      </div>

      {/* Stepper 3 Langkah */}
      <div className="bg-wan-mist/70 border-b border-wan-line px-6 py-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {STEPS.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => goToStep(s.num)}
                className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-left transition-all ${
                  isActive
                    ? "bg-white border-wan-tealDeep shadow-sm"
                    : isDone
                    ? "bg-teal-50/70 border-teal-200 hover:bg-white"
                    : "bg-transparent border-transparent hover:bg-white/70"
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                    isActive
                      ? "bg-wan-ink text-wan-teal"
                      : isDone
                      ? "bg-wan-tealDeep text-white"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {isDone ? <Check className="w-4 h-4" /> : s.num}
                </div>
                <div className="min-w-0">
                  <div
                    className={`text-xs font-bold truncate ${
                      isActive ? "text-wan-ink" : "text-wan-slate"
                    }`}
                  >
                    {s.title}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{s.short}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-6 space-y-5">
        {err && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700 font-medium">
            {err}
          </div>
        )}
        {msg && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{msg}</span>
          </div>
        )}

        {/* LANGKAH 1: PILIH CP */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCpMode("CATALOG")}
                className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all ${
                  cpMode === "CATALOG"
                    ? "border-wan-tealDeep bg-teal-50/60 shadow-sm"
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
                    Gunakan Katalog CP Resmi Kemendikdasmen
                  </div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    Menampilkan elemen CP {subject.name} untuk Fase {activeGrade.phase_code} ({matchingCps.length} CP cocok).
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCpMode("CUSTOM");
                  setCpId("");
                }}
                className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all ${
                  cpMode === "CUSTOM"
                    ? "border-wan-tealDeep bg-teal-50/60 shadow-sm"
                    : "border-wan-line hover:bg-wan-mist/50"
                }`}
              >
                <FileEdit
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    cpMode === "CUSTOM" ? "text-wan-tealDeep" : "text-slate-400"
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-wan-ink">Tulis atau Tempel CP Sendiri</div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    Untuk Muatan Lokal atau penyesuaian redaksi CP mandiri.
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
                      className="w-full h-9 rounded-lg border border-wan-line pl-8 pr-3 text-xs focus:border-wan-tealDeep focus:outline-none"
                    />
                  </div>
                </div>

                {matchingCps.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    Katalog CP bawaan belum memiliki entri yang cocok dengan kode mapel{" "}
                    <strong>{subject.code}</strong> di Fase {activeGrade.phase_code}. Anda bisa
                    memilih mode <strong>Tulis atau Tempel CP Sendiri</strong>.
                  </div>
                ) : (
                  <div className="max-h-72 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3 pr-1">
                    {matchingCps.map((cp) => {
                      const active = cp.id === cpId;
                      return (
                        <button
                          key={cp.id}
                          type="button"
                          onClick={() => handleSelectCpCard(cp)}
                          className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                            active
                              ? "border-wan-tealDeep bg-teal-50/70 ring-1 ring-wan-tealDeep"
                              : "border-wan-line hover:bg-wan-mist/50"
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-mono text-[11px] font-bold text-wan-tealDeep">
                                {cp.cp_code} · Fase {cp.phase_code}
                              </span>
                              {active && (
                                <span className="inline-flex items-center gap-1 rounded bg-wan-tealDeep text-white px-2 py-0.5 text-[10px] font-semibold">
                                  <Check className="w-3 h-3" /> Dipilih
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold text-wan-ink">
                              Elemen: {cp.element_name}
                            </div>
                            <p className="text-[11px] text-wan-slate line-clamp-3 mt-1 leading-relaxed">
                              {cp.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {cpId && (
                  <div className="rounded-xl bg-wan-mist border border-wan-line p-4 space-y-1.5">
                    <div className="text-[11px] font-bold text-wan-slate uppercase tracking-wider">
                      Isi Teks CP Terpilih (Dapat Disunting Sebelum Dipecah):
                    </div>
                    <textarea
                      value={customCpText}
                      onChange={(e) => setCustomCpText(e.target.value)}
                      rows={3}
                      className="w-full rounded-lg border border-wan-line bg-white px-3 py-2 text-xs text-wan-ink focus:border-wan-tealDeep focus:outline-none"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-wan-ink">
                  Tempel atau ketik kalimat Capaian Pembelajaran (CP):
                </label>
                <textarea
                  value={customCpText}
                  onChange={(e) => setCustomCpText(e.target.value)}
                  rows={4}
                  placeholder="Contoh: Peserta didik mampu membaca, menulis, dan membandingkan bilangan cacah sampai 10.000 serta menyelesaikan masalah yang berkaitan dengan uang..."
                  className="w-full rounded-lg border border-wan-line px-3.5 py-2.5 text-xs focus:border-wan-tealDeep focus:outline-none"
                />
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="inline-flex items-center gap-2 rounded-lg bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-5 py-2.5 text-xs font-bold transition-colors"
              >
                <span>Lanjut ke Pengaturan Semester</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 2: ATUR & GENERATE */}
        {step === 2 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border border-wan-line bg-wan-mist/40 space-y-2">
                <label className="block text-xs font-bold text-wan-ink">
                  Distribusi Semester
                </label>
                <select
                  value={semesterMode}
                  onChange={(e) =>
                    setSemesterMode(
                      e.target.value as "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT"
                    )
                  }
                  className="w-full h-10 rounded-lg border border-wan-line bg-white px-3 text-xs font-medium"
                >
                  <option value="AUTO_SPLIT">Bagi Rata Otomatis (Sem 1 &amp; Sem 2)</option>
                  <option value="SEMESTER_1">Semua untuk Semester 1 (Ganjil)</option>
                  <option value="SEMESTER_2">Semua untuk Semester 2 (Genap)</option>
                </select>
                <p className="text-[11px] text-wan-slate">
                  Separuh pertama TP masuk Semester 1, sisanya Semester 2 jika Auto Split.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-wan-line bg-wan-mist/40 space-y-2">
                <label className="block text-xs font-bold text-wan-ink">
                  Gaya Kalimat TP
                </label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as "RAPOR" | "ATP")}
                  className="w-full h-10 rounded-lg border border-wan-line bg-white px-3 text-xs font-medium"
                >
                  <option value="RAPOR">Ringkas Siap Cetak Rapor (Direkomendasikan)</option>
                  <option value="ATP">Lengkap untuk Alur Tujuan Pembelajaran</option>
                </select>
                <p className="text-[11px] text-wan-slate">
                  Format Rapor menghasilkan kalimat padat agar tabel rapor tetap rapi.
                </p>
              </div>

              <div className="p-4 rounded-xl border border-wan-line bg-wan-mist/40 space-y-2">
                <label className="block text-xs font-bold text-wan-ink">
                  Batas Panjang Karakter
                </label>
                <select
                  value={maxChars}
                  onChange={(e) => setMaxChars(Number(e.target.value))}
                  className="w-full h-10 rounded-lg border border-wan-line bg-white px-3 text-xs font-medium"
                >
                  <option value={100}>Maks. 100 Karakter (Sangat Ringkas)</option>
                  <option value={140}>Maks. 140 Karakter (Standar Rapor)</option>
                  <option value={220}>Maks. 220 Karakter (Deskriptif)</option>
                </select>
                <p className="text-[11px] text-wan-slate">
                  Menjaga deskripsi otomatis tetap nyaman dibaca orang tua siswa.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-wan-line">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-wan-line px-4 py-2 text-xs font-semibold text-wan-slate hover:bg-wan-mist"
              >
                <ArrowLeft className="w-4 h-4" /> Kembali
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleGenerate}
                className="inline-flex items-center gap-2 rounded-lg bg-wan-ink hover:bg-slate-800 text-wan-teal px-6 py-2.5 text-xs font-bold transition-colors disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" />
                <span>{busy ? "Menyusun TP..." : "Buat Draf TP Otomatis"}</span>
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 3: REVIEW & SIMPAN */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-wan-mist/70 border border-wan-line rounded-xl px-4 py-3 text-xs">
              <div>
                <strong>{drafts.length} Draf TP siap disimpan</strong> untuk{" "}
                <span className="font-semibold text-wan-tealDeep">{subject.name}</span> (
                {activeGrade.label})
                {sourceInfo?.code && (
                  <span className="ml-2 text-slate-600">
                    · Dasar CP: <strong className="font-mono">{sourceInfo.code}</strong> (
                    {sourceInfo.element})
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

            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {drafts.map((d, idx) => (
                <div
                  key={`${d.tp_code}-${idx}`}
                  className={`rounded-xl border p-3.5 transition-colors ${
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
                      className="rounded border-slate-300 text-wan-tealDeep"
                    />
                    <input
                      value={d.tp_code}
                      onChange={(e) => updateDraft(idx, { tp_code: e.target.value })}
                      className="w-36 h-8 rounded-lg border border-wan-line px-2.5 font-mono text-xs font-semibold"
                    />
                    <select
                      value={d.target_semester}
                      onChange={(e) =>
                        updateDraft(idx, { target_semester: Number(e.target.value) })
                      }
                      className="h-8 rounded-lg border border-wan-line px-2.5 text-xs bg-white"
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
                    className="w-full rounded-lg border border-wan-line px-3 py-2 text-xs text-wan-ink focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-wan-line">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-wan-line px-4 py-2 text-xs font-semibold text-wan-slate hover:bg-wan-mist"
              >
                <ArrowLeft className="w-4 h-4" /> Atur Ulang
              </button>
              <button
                type="button"
                disabled={saving || selectedCount === 0}
                onClick={handleSaveSelected}
                className="inline-flex items-center gap-2 rounded-lg bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-6 py-2.5 text-xs font-bold transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {saving ? "Menyimpan..." : `Simpan ${selectedCount} TP ke Daftar`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
