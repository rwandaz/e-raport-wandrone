import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  FileEdit,
  HelpCircle,
  Search,
  Sparkles,
  Wand2,
} from "lucide-react";
import { api } from "../api/tauri";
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
  subjects: Subject[];
  grades: GradeLevel[];
  cps: CapaianPembelajaran[];
  onSaved: () => Promise<void> | void;
}

const STEPS = [
  { num: 1, title: "Mapel & Kelas", short: "Pilih mapel dan kelas tujuan" },
  { num: 2, title: "Sumber Materi (CP)", short: "Pilih CP resmi atau ketik sendiri" },
  { num: 3, title: "Atur & Buat TP", short: "Pilih semester dan gaya bahasa" },
  { num: 4, title: "Periksa & Simpan", short: "Cek hasil lalu simpan ke daftar" },
];

export function TpGeneratorPanel({
  academicYearId,
  subjects,
  grades,
  cps,
  onSaved,
}: TpGeneratorPanelProps) {
  const [step, setStep] = useState<number>(1);
  const [subjectId, setSubjectId] = useState("");
  const [selectedGradeIds, setSelectedGradeIds] = useState<number[]>([]);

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

  useEffect(() => {
    if (!subjectId && subjects[0]) {
      setSubjectId(subjects[0].id);
    }
  }, [subjects, subjectId]);

  useEffect(() => {
    if (selectedGradeIds.length === 0 && grades[0]) {
      setSelectedGradeIds([grades[0].id]);
    }
  }, [grades, selectedGradeIds.length]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === subjectId) ?? null,
    [subjects, subjectId]
  );

  const activePhases = useMemo(() => {
    const ph = new Set<string>();
    grades.forEach((g) => {
      if (selectedGradeIds.includes(g.id)) ph.add(g.phase_code);
    });
    return ph;
  }, [grades, selectedGradeIds]);

  // Filter CP catalog automatically based on chosen subject & phase(s) from Step 1
  const matchingCps = useMemo(() => {
    const subCode = activeSubject?.code.toUpperCase() ?? "";
    const subName = activeSubject?.name.toLowerCase() ?? "";

    const byPhase = cps.filter((c) => activePhases.size === 0 || activePhases.has(c.phase_code));
    const bySubject = byPhase.filter((c) => {
      if (!activeSubject) return true;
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
        c.subject_name.toLowerCase().includes(q) ||
        c.element_name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [cps, activeSubject, activePhases, cpSearch]);

  // Reset selected CP if it is no longer in matching pool when changing Step 1
  useEffect(() => {
    if (cpMode === "CATALOG" && matchingCps.length > 0) {
      const stillExists = matchingCps.some((c) => c.id === cpId);
      if (!stillExists) {
        setCpId(matchingCps[0].id);
        setCustomCpText(matchingCps[0].description);
      }
    }
  }, [matchingCps, cpMode, cpId]);

  function toggleGrade(gid: number) {
    setSelectedGradeIds((prev) =>
      prev.includes(gid) ? prev.filter((x) => x !== gid) : [...prev, gid]
    );
  }

  function handleSelectCpCard(cp: CapaianPembelajaran) {
    setCpId(cp.id);
    setCustomCpText(cp.description);
    setErr(null);
  }

  function goToStep(target: number) {
    setErr(null);
    if (target >= 2 && (!subjectId || selectedGradeIds.length === 0)) {
      setErr("Silakan pilih Mata Pelajaran dan minimal satu Kelas terlebih dahulu.");
      return;
    }
    if (target >= 3) {
      if (cpMode === "CATALOG" && !cpId && !customCpText.trim()) {
        setErr("Silakan klik salah satu materi Capaian Pembelajaran (CP) di Langkah 2.");
        return;
      }
      if (cpMode === "CUSTOM" && customCpText.trim().length < 15) {
        setErr("Masukkan teks CP minimal beberapa kata agar bisa dipecah menjadi TP.");
        return;
      }
    }
    if (target === 4 && drafts.length === 0) {
      setErr("Klik tombol 'Buat Draf TP Otomatis' di Langkah 3 terlebih dahulu.");
      return;
    }
    setStep(target);
  }

  async function handleGenerate() {
    setErr(null);
    setMsg(null);
    if (!subjectId || selectedGradeIds.length === 0) {
      setErr("Pilih mata pelajaran dan minimal satu kelas target.");
      setStep(1);
      return;
    }
    const textToUse = customCpText.trim();
    if (cpMode === "CATALOG" && !cpId && !textToUse) {
      setErr("Pilih salah satu Capaian Pembelajaran terlebih dahulu.");
      setStep(2);
      return;
    }
    if (cpMode === "CUSTOM" && textToUse.length < 10) {
      setErr("Tuliskan atau tempel teks CP terlebih dahulu.");
      setStep(2);
      return;
    }

    setBusy(true);
    try {
      const preview = await api.generateTpFromCp({
        academic_year_id: academicYearId,
        subject_id: subjectId,
        cp_id: cpMode === "CATALOG" && cpId ? cpId : undefined,
        custom_cp_text: textToUse || undefined,
        grade_level_ids: selectedGradeIds,
        semester_mode: semesterMode,
        max_chars: maxChars,
        style,
      });
      setSourceInfo({ code: preview.source_cp_code, element: preview.source_element });
      setDrafts(preview.items.map((item) => ({ ...item, selected: true })));
      if (preview.items.length === 0) {
        setErr("Teks CP terlalu pendek untuk dipecah menjadi TP. Coba lengkapi kalimat CP.");
      } else {
        setStep(4);
      }
    } catch (e) {
      setErr(typeof e === "string" ? e : String(e));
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
          subject_id: subjectId,
          grade_level_id: d.grade_level_id,
          cp_id: cpMode === "CATALOG" && cpId ? cpId : undefined,
          tp_code: d.tp_code.trim(),
          description: d.description.trim(),
          target_semester: d.target_semester,
        }))
      );
      setMsg(
        `Berhasil! ${saved.length} Tujuan Pembelajaran telah disimpan ke daftar di bawah dan siap dipakai untuk penilaian rapor.`
      );
      setDrafts([]);
      setStep(1);
      await onSaved();
    } catch (e) {
      setErr(typeof e === "string" ? e : String(e));
    } finally {
      setSaving(false);
    }
  }

  const selectedCount = drafts.filter((d) => d.selected).length;

  return (
    <div className="bg-white rounded-lg border border-wan-line overflow-hidden shadow-sm">
      {/* Header Dark WanDrone */}
      <div className="bg-wan-ink text-wan-inkDark px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-wan-teal text-wan-ink flex items-center justify-center shrink-0">
            <Wand2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-lg tracking-wide text-white">
              Asisten Pembuat Tujuan Pembelajaran (TP) Otomatis
            </h3>
            <p className="text-xs text-wan-mutedDark">
              Ikuti 4 langkah mudah di bawah ini untuk membuat TP dari kurikulum resmi (100% offline, tanpa perlu internet).
            </p>
          </div>
        </div>
        <span className="font-mono text-[11px] px-2.5 py-1 rounded bg-white/10 text-wan-teal border border-wan-teal/30">
          PANDUAN LANGKAH DEMI LANGKAH
        </span>
      </div>

      {/* Stepper Visual */}
      <div className="bg-wan-mist/70 border-b border-wan-line px-6 py-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {STEPS.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num || (s.num === 4 && drafts.length > 0 && step === 4);
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => goToStep(s.num)}
                className={`flex items-center gap-2.5 p-2.5 rounded-md border text-left transition-all ${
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
                  {step > s.num ? <Check className="w-4 h-4" /> : s.num}
                </div>
                <div className="min-w-0">
                  <div
                    className={`text-xs font-bold truncate ${
                      isActive ? "text-wan-ink" : "text-wan-slate"
                    }`}
                  >
                    Langkah {s.num}: {s.title}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{s.short}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-6 space-y-5 text-sm">
        {err && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 font-medium">
            {err}
          </div>
        )}
        {msg && (
          <div className="rounded-lg bg-teal-50 border border-teal-200 px-4 py-3 text-xs text-teal-900 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-wan-tealDeep shrink-0" />
            <span>{msg}</span>
          </div>
        )}

        {/* LANGKAH 1 */}
        {step === 1 && (
          <div className="space-y-5">
            <div className="rounded-lg bg-teal-50/70 border border-teal-200 p-3.5 flex items-start gap-2.5 text-xs text-teal-950">
              <HelpCircle className="w-4 h-4 text-wan-tealDeep shrink-0 mt-0.5" />
              <div>
                <strong>Petunjuk Langkah 1:</strong> Pilih mata pelajaran yang Anda ajarkan, lalu klik
                kelas yang akan dibuatkan TP-nya. Anda boleh memilih lebih dari 1 kelas (misalnya Kelas 3 dan Kelas 4 sekaligus).
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-wan-ink mb-2">
                1. Pilih Mata Pelajaran
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {subjects.map((s) => {
                  const selected = subjectId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSubjectId(s.id)}
                      className={`p-3 rounded-md border text-left transition-all ${
                        selected
                          ? "bg-wan-ink text-white border-wan-ink shadow-sm"
                          : "bg-white text-wan-ink border-wan-line hover:border-wan-tealDeep"
                      }`}
                    >
                      <div
                        className={`font-mono text-[10px] font-bold ${
                          selected ? "text-wan-teal" : "text-wan-tealDeep"
                        }`}
                      >
                        {s.code}
                      </div>
                      <div className="text-xs font-semibold mt-0.5 line-clamp-2">{s.name}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-wan-ink mb-2">
                2. Pilih Kelas Target (Bisa lebih dari satu)
              </label>
              <div className="flex flex-wrap gap-2">
                {grades.map((g) => {
                  const active = selectedGradeIds.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGrade(g.id)}
                      className={`px-3.5 py-2 rounded-md text-xs font-semibold border flex items-center gap-2 transition-colors ${
                        active
                          ? "bg-wan-teal text-wan-ink border-wan-tealHover shadow-sm"
                          : "bg-white text-wan-slate border-wan-line hover:border-wan-tealDeep"
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                      <span>{g.label}</span>
                      <span className="font-mono text-[10px] opacity-75">Fase {g.phase_code}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="inline-flex items-center gap-2 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink font-semibold px-5 py-2.5 text-sm"
              >
                <span>Lanjut: Pilih Materi CP</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 2 */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="rounded-lg bg-teal-50/70 border border-teal-200 p-3.5 flex items-start gap-2.5 text-xs text-teal-950">
              <HelpCircle className="w-4 h-4 text-wan-tealDeep shrink-0 mt-0.5" />
              <div>
                <strong>Petunjuk Langkah 2:</strong> Kami sudah menyaring Capaian Pembelajaran (CP) resmi
                yang cocok untuk{" "}
                <strong>
                  {activeSubject?.name || "mapel pilihan"} (Fase{" "}
                  {Array.from(activePhases).join(", ") || "-"})
                </strong>
                . Klik salah satu kartu materi CP di bawah, atau pilih tab <em>Tulis Teks CP Sendiri</em> jika ingin mengetik manual.
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCpMode("CATALOG")}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border transition-colors ${
                  cpMode === "CATALOG"
                    ? "bg-wan-ink text-wan-teal border-wan-ink"
                    : "bg-white text-wan-slate border-wan-line hover:border-wan-tealDeep"
                }`}
              >
                <BookOpenCheck className="w-4 h-4" />
                Ambil dari Kurikulum Resmi ({matchingCps.length} CP cocok)
              </button>
              <button
                type="button"
                onClick={() => setCpMode("CUSTOM")}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border transition-colors ${
                  cpMode === "CUSTOM"
                    ? "bg-wan-ink text-wan-teal border-wan-ink"
                    : "bg-white text-wan-slate border-wan-line hover:border-wan-tealDeep"
                }`}
              >
                <FileEdit className="w-4 h-4" />
                Tulis / Tempel Teks CP Sendiri
              </button>
            </div>

            {cpMode === "CATALOG" ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={cpSearch}
                    onChange={(e) => setCpSearch(e.target.value)}
                    placeholder="Cari elemen atau kata kunci materi (misal: Bilangan, Menyimak, Pancasila)..."
                    className="w-full rounded-md border border-wan-line pl-9 pr-3 py-2 text-xs focus:border-wan-tealDeep focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {matchingCps.map((cp) => {
                    const selected = cpId === cp.id;
                    return (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => handleSelectCpCard(cp)}
                        className={`text-left rounded-md border p-3.5 transition-all space-y-1.5 ${
                          selected
                            ? "bg-teal-50/70 border-wan-tealDeep ring-1 ring-wan-tealDeep"
                            : "bg-white border-wan-line hover:border-wan-tealDeep"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs text-wan-ink">
                            {cp.element_name}
                          </span>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-wan-mist border border-wan-line text-wan-tealDeep">
                            Fase {cp.phase_code} · {cp.subject_name}
                          </span>
                        </div>
                        <p className="text-xs text-wan-slate leading-relaxed line-clamp-3">
                          {cp.description}
                        </p>
                      </button>
                    );
                  })}
                  {matchingCps.length === 0 && (
                    <div className="col-span-2 p-6 text-center text-xs text-wan-slate border border-dashed border-wan-line rounded-md">
                      Tidak ada CP yang cocok dengan pencarian tersebut. Coba hapus kata kunci atau gunakan tab{" "}
                      <strong>Tulis / Tempel Teks CP Sendiri</strong>.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-wan-ink mb-1.5">
                  Tempel atau ketik kalimat Capaian Pembelajaran (CP):
                </label>
                <textarea
                  rows={4}
                  value={customCpText}
                  onChange={(e) => setCustomCpText(e.target.value)}
                  placeholder="Contoh: Memahami ide pokok suatu pesan lisan; membaca kata-kata sederhana dengan fasih; serta menulis kalimat sederhana dengan ejaan yang tepat."
                  className="w-full rounded-md border border-wan-line p-3 text-xs leading-relaxed focus:border-wan-tealDeep focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Tips: Pisahkan tiap kompetensi dengan tanda titik (.) atau titik koma (;) agar sistem otomatis memecahnya menjadi beberapa butir TP.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => goToStep(1)}
                className="inline-flex items-center gap-1.5 rounded-md border border-wan-line hover:bg-wan-mist px-4 py-2 text-xs font-semibold text-wan-ink"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Kembali
              </button>
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="inline-flex items-center gap-2 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink font-semibold px-5 py-2.5 text-sm"
              >
                <span>Lanjut: Atur &amp; Buat TP</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 3 */}
        {step === 3 && (
          <div className="space-y-5">
            <div className="rounded-lg bg-teal-50/70 border border-teal-200 p-3.5 flex items-start gap-2.5 text-xs text-teal-950">
              <HelpCircle className="w-4 h-4 text-wan-tealDeep shrink-0 mt-0.5" />
              <div>
                <strong>Petunjuk Langkah 3:</strong> Pilih cara pembagian semester dan gaya bahasa TP.
                Jika bingung, Anda tidak perlu mengubah apa pun—pengaturan bawaan sudah disesuaikan dengan standar e-Rapor. Langsung klik{" "}
                <strong>Buat Draf TP Otomatis</strong>.
              </div>
            </div>

            <div className="rounded-md bg-wan-mist border border-wan-line p-3.5 text-xs space-y-1">
              <div className="font-semibold text-wan-ink">Ringkasan Materi yang Dipilih:</div>
              <div className="text-wan-slate leading-relaxed line-clamp-2">{customCpText}</div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-3.5 rounded-md border border-wan-line space-y-2">
                <label className="block text-xs font-bold text-wan-ink">
                  1. Pembagian Semester
                </label>
                <select
                  value={semesterMode}
                  onChange={(e) =>
                    setSemesterMode(
                      e.target.value as "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT"
                    )
                  }
                  className="w-full rounded-md border border-wan-line bg-white px-2.5 py-2 text-xs font-medium"
                >
                  <option value="AUTO_SPLIT">Bagi Rata Sem 1 &amp; 2 (Disarankan)</option>
                  <option value="SEMESTER_1">Semua Masuk Semester 1</option>
                  <option value="SEMESTER_2">Semua Masuk Semester 2</option>
                </select>
                <p className="text-[11px] text-slate-500">
                  Otomatis membagi materi secara seimbang untuk semester ganjil dan genap.
                </p>
              </div>

              <div className="p-3.5 rounded-md border border-wan-line space-y-2">
                <label className="block text-xs font-bold text-wan-ink">
                  2. Gaya Kalimat TP
                </label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as "RAPOR" | "ATP")}
                  className="w-full rounded-md border border-wan-line bg-white px-2.5 py-2 text-xs font-medium"
                >
                  <option value="RAPOR">Ringkas untuk Rapor (Disarankan)</option>
                  <option value="ATP">Kalimat Lengkap ("Peserta didik mampu...")</option>
                </select>
                <p className="text-[11px] text-slate-500">
                  Format ringkas langsung cocok masuk ke kalimat deskripsi rapor siswa.
                </p>
              </div>

              <div className="p-3.5 rounded-md border border-wan-line space-y-2">
                <label className="block text-xs font-bold text-wan-ink">
                  3. Batas Panjang Teks
                </label>
                <select
                  value={maxChars}
                  onChange={(e) => setMaxChars(Number(e.target.value))}
                  className="w-full rounded-md border border-wan-line bg-white px-2.5 py-2 text-xs font-medium"
                >
                  <option value={140}>Standar e-Rapor (Maks. 140 huruf)</option>
                  <option value={100}>Singkat (Maks. 100 huruf)</option>
                  <option value={200}>Lebih Lengkap (Maks. 200 huruf)</option>
                </select>
                <p className="text-[11px] text-slate-500">
                  Menjaga deskripsi rapor tetap padat, jelas, dan muat di cetakan A4.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="inline-flex items-center gap-1.5 rounded-md border border-wan-line hover:bg-wan-mist px-4 py-2 text-xs font-semibold text-wan-ink"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Kembali
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-md bg-wan-teal hover:bg-wan-tealHover active:bg-wan-tealDown text-wan-ink font-bold px-6 py-2.5 text-sm shadow-sm transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>{busy ? "Sedang Menyusun TP..." : "Buat Draf TP Otomatis"}</span>
              </button>
            </div>
          </div>
        )}

        {/* LANGKAH 4 */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="rounded-lg bg-teal-50/70 border border-teal-200 p-3.5 flex items-start gap-2.5 text-xs text-teal-950">
              <HelpCircle className="w-4 h-4 text-wan-tealDeep shrink-0 mt-0.5" />
              <div>
                <strong>Petunjuk Langkah 4:</strong> Sistem telah menyusun{" "}
                <strong>{drafts.length} draf TP</strong>
                {sourceInfo?.element ? ` dari elemen "${sourceInfo.element}"` : ""}. Anda bebas
                mengedit kalimatnya, mengganti kelas/semester, atau hilangkan centang bila tidak
                dipakai. Terakhir, klik tombol <strong>Simpan TP Terpilih</strong>.
              </div>
            </div>

            <div className="border border-wan-line rounded-lg overflow-hidden">
              <div className="bg-wan-mist px-4 py-2.5 border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-wan-ink">
                  {selectedCount} dari {drafts.length} TP dipilih untuk disimpan
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setDrafts((prev) => prev.map((d) => ({ ...d, selected: true })))}
                    className="text-[11px] font-semibold text-wan-tealDeep hover:underline"
                  >
                    Pilih Semua
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setDrafts((prev) => prev.map((d) => ({ ...d, selected: false })))}
                    className="text-[11px] font-semibold text-slate-500 hover:underline"
                  >
                    Batal Semua
                  </button>
                </div>
              </div>

              <div className="divide-y divide-wan-line max-h-96 overflow-y-auto bg-white">
                {drafts.map((d, idx) => {
                  const overLimit = d.char_count > maxChars;
                  return (
                    <div
                      key={`${d.tp_code}-${idx}`}
                      className={`p-4 space-y-2 transition-colors ${
                        d.selected ? "bg-white" : "bg-slate-50/70 opacity-65"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 justify-between">
                        <label className="flex flex-wrap items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={d.selected}
                            onChange={(e) => updateDraft(idx, { selected: e.target.checked })}
                            className="w-4 h-4 rounded border-wan-line accent-teal-600"
                          />
                          <span className="text-xs font-bold text-wan-ink">TP #{idx + 1}</span>
                        </label>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            value={d.tp_code}
                            onChange={(e) => updateDraft(idx, { tp_code: e.target.value })}
                            title="Kode TP"
                            className="w-28 rounded border border-wan-line px-2 py-1 font-mono text-xs font-semibold text-wan-ink"
                          />
                          <select
                            value={d.grade_level_id}
                            onChange={(e) =>
                              updateDraft(idx, { grade_level_id: Number(e.target.value) })
                            }
                            className="rounded border border-wan-line px-2 py-1 text-xs"
                          >
                            {grades.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.label}
                              </option>
                            ))}
                          </select>
                          <select
                            value={d.target_semester}
                            onChange={(e) =>
                              updateDraft(idx, { target_semester: Number(e.target.value) })
                            }
                            className="rounded border border-wan-line px-2 py-1 text-xs"
                          >
                            <option value={1}>Semester 1</option>
                            <option value={2}>Semester 2</option>
                          </select>
                          <span className="px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-wan-tealDeep text-[11px] font-medium">
                            Fokus: {d.competency}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-medium ${
                              overLimit ? "text-amber-700" : "text-wan-tealDeep"
                            }`}
                          >
                            {d.char_count}/{maxChars} huruf
                          </span>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={d.description}
                        onChange={(e) => updateDraft(idx, { description: e.target.value })}
                        className="w-full rounded-md border border-wan-line px-3 py-2 text-xs text-wan-ink focus:border-wan-tealDeep focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-wan-line">
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="inline-flex items-center gap-1.5 rounded-md border border-wan-line hover:bg-wan-mist px-4 py-2 text-xs font-semibold text-wan-ink"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Ubah Pengaturan
              </button>
              <button
                type="button"
                onClick={handleSaveSelected}
                disabled={saving || selectedCount === 0}
                className="inline-flex items-center gap-2 rounded-md bg-wan-ink hover:bg-slate-800 disabled:opacity-50 text-wan-teal font-bold px-6 py-2.5 text-sm shadow-sm transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {saving ? "Menyimpan..." : `Simpan ${selectedCount} TP ke Daftar Sekolah`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
