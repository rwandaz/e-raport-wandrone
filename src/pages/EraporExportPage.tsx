import { ChangeEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileUp,
  GraduationCap,
  Sparkles,
  Upload,
} from "lucide-react";
import { api, triggerExcelDownload } from "../api/webApi";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import type {
  AttendanceAndNoteRow,
  ClassGroup,
  GradeLevel,
  PageId,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";
import {
  condenseForEraporTp,
  evaluateEraporValidation,
  inferDapodikSubjectCode,
  injectEraporNilaiExcel,
  matchAndFillEraporNilai,
  parseEraporNilaiTemplate,
  previewAndInjectEraporEkskul,
  type MatchedEraporEkskulRow,
  type MatchedEraporNilaiRow,
  type ParsedEraporNilaiTemplate,
} from "../utils/eraporSdBridge";

type SectionKey = "tp" | "nilai" | "ekskul" | "absensi";

export function EraporExportPage({
  academicYearId,
  activeClass,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  onNavigate: (page: PageId) => void;
}) {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    tp: true,
    nilai: true,
    ekskul: false,
    absensi: false,
  });

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [allTps, setAllTps] = useState<TujuanPembelajaran[]>([]);
  const [previewTpSubjectId, setPreviewTpSubjectId] = useState<string | null>(null);

  const [nilaiSubjectId, setNilaiSubjectId] = useState("");
  const [gradeRows, setGradeRows] = useState<SubjectGradeRow[]>([]);
  const [ekskulRows, setEkskulRows] = useState<StudentExtracurricularRow[]>([]);
  const [attRows, setAttRows] = useState<AttendanceAndNoteRow[]>([]);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // TP Template state (opsional injeksi template resmi)
  const [tpTemplateBuf, setTpTemplateBuf] = useState<ArrayBuffer | null>(null);
  const [tpTemplateName, setTpTemplateName] = useState<string>("");

  // Nilai Template Injection state
  const [nilaiTemplateBuf, setNilaiTemplateBuf] = useState<ArrayBuffer | null>(null);
  const [nilaiTemplateName, setNilaiTemplateName] = useState<string>("");
  const [parsedNilai, setParsedNilai] = useState<ParsedEraporNilaiTemplate | null>(null);
  const [matchedNilaiRows, setMatchedNilaiRows] = useState<MatchedEraporNilaiRow[]>([]);

  // Ekskul Template Injection state
  const [ekskulBuf, setEkskulBuf] = useState<ArrayBuffer | null>(null);
  const [ekskulFileName, setEkskulFileName] = useState<string>("");
  const [matchedEkskulRows, setMatchedEkskulRows] = useState<MatchedEraporEkskulRow[]>([]);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const classId = activeClass?.id ?? "";

  useEffect(() => {
    Promise.all([
      api.listSubjects(),
      api.listGradeLevels(),
      api.listTujuanPembelajaran(academicYearId, undefined, activeClass?.grade_level_id),
    ]).then(([sList, gList, tpList]) => {
      setSubjects(sList);
      setGrades(gList);
      setAllTps(tpList);
      if (sList[0] && !nilaiSubjectId) setNilaiSubjectId(sList[0].id);
    });
  }, [academicYearId, activeClass?.grade_level_id]);

  useEffect(() => {
    if (!classId) return;
    Promise.all([
      api.listStudentExtracurriculars(classId),
      api.listAttendanceAndNotes(classId, "AKHIR_SEMESTER"),
    ]).then(([eks, att]) => {
      setEkskulRows(eks);
      setAttRows(att);
    });
  }, [classId, academicYearId]);

  useEffect(() => {
    if (!classId || !nilaiSubjectId) return;
    api
      .listSubjectGrades(academicYearId, classId, nilaiSubjectId, "AKHIR_SEMESTER")
      .then(setGradeRows);
  }, [academicYearId, classId, nilaiSubjectId]);

  const activeGrade = useMemo(() => {
    if (!grades.length) return null;
    if (activeClass) {
      const f = grades.find((g) => g.id === activeClass.grade_level_id);
      if (f) return f;
    }
    return grades.find((g) => g.grade_number === 4) ?? grades[0];
  }, [grades, activeClass]);

  const tpsBySubject = useMemo(() => {
    const map = new Map<string, TujuanPembelajaran[]>();
    for (const tp of allTps) {
      const list = map.get(tp.subject_id) ?? [];
      list.push(tp);
      map.set(tp.subject_id, list);
    }
    return map;
  }, [allTps]);

  const nilaiSubjectTps = useMemo(
    () => (nilaiSubjectId ? tpsBySubject.get(nilaiSubjectId) ?? [] : []),
    [tpsBySubject, nilaiSubjectId]
  );

  // Cocokkan ulang otomatis saat guru mengganti mapel atau mengunggah template nilai
  useEffect(() => {
    if (!parsedNilai) return;
    setMatchedNilaiRows(
      matchAndFillEraporNilai({
        parsed: parsedNilai,
        gradeRows,
        tps: nilaiSubjectTps,
      })
    );
  }, [parsedNilai, gradeRows, nilaiSubjectTps]);

  function toggleSection(key: SectionKey) {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function setAllSections(open: boolean) {
    setOpenSections({ tp: open, nilai: open, ekskul: open, absensi: open });
  }

  async function handlePickTpTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setTpTemplateBuf(await file.arrayBuffer());
    setTpTemplateName(file.name);
    setMsg(`Template TP asli "${file.name}" dimuat dan siap disuntik saat tombol Download diklik.`);
    setErr(null);
  }

  async function handleDownloadTpForSubject(sub: Subject) {
    if (!activeGrade) return;
    const subTps = tpsBySubject.get(sub.id) ?? [];
    if (subTps.length === 0) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await api.downloadEraporTpExcel({
        subject: sub,
        tps: subTps,
        activeGrade,
        templateBuffer: tpTemplateBuf,
      });
      setMsg(
        `Berhasil mengunduh ${res.fileName} untuk ${sub.name} (${res.exportedCount} TP siap upload ke /tujuan_pembelajaran e-Rapor SD Dapodik${
          res.truncatedCount > 0 ? `, ${res.truncatedCount} TP dipadatkan ≤100 kar` : ""
        }).`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function handlePickNilaiTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = await parseEraporNilaiTemplate(buf);
      setNilaiTemplateBuf(buf);
      setNilaiTemplateName(file.name);
      setParsedNilai(parsed);
      setMsg(
        `Template nilai "${file.name}" terbaca (${parsed.students.length} siswa, ${parsed.tpColumns.length} kolom TP e-Rapor SD).`
      );
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }

  function updateMatchedNilaiScore(idx: number, nextScoreStr: string) {
    if (!parsedNilai) return;
    const score =
      nextScoreStr === ""
        ? null
        : Math.max(1, Math.min(100, Math.round(Number(nextScoreStr))));
    setMatchedNilaiRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const nextStatuses = { ...r.tpStatuses };
        if (score === 100) {
          for (const k of Object.keys(nextStatuses)) {
            if (nextStatuses[Number(k)] === "R") nextStatuses[Number(k)] = "T";
          }
        }
        return {
          ...r,
          score,
          tpStatuses: nextStatuses,
          validStatus: evaluateEraporValidation(
            score,
            nextStatuses,
            parsedNilai.tpColumns.length
          ),
        };
      })
    );
  }

  function cycleTpStatus(idx: number, colIndex: number) {
    if (!parsedNilai) return;
    setMatchedNilaiRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const cur = r.tpStatuses[colIndex] ?? "";
        const nextFlag: "" | "T" | "R" =
          r.score === 100
            ? cur === "T"
              ? ""
              : "T"
            : cur === ""
            ? "T"
            : cur === "T"
            ? "R"
            : "";
        const nextStatuses = { ...r.tpStatuses, [colIndex]: nextFlag };
        return {
          ...r,
          tpStatuses: nextStatuses,
          validStatus: evaluateEraporValidation(
            r.score,
            nextStatuses,
            parsedNilai.tpColumns.length
          ),
        };
      })
    );
  }

  async function handleDownloadInjectedNilai() {
    if (!nilaiTemplateBuf || !parsedNilai) return;
    setErr(null);
    setMsg(null);
    try {
      const outBuf = await injectEraporNilaiExcel({
        templateBuffer: nilaiTemplateBuf,
        rows: matchedNilaiRows,
        tpColumns: parsedNilai.tpColumns,
      });
      const outName = nilaiTemplateName
        ? nilaiTemplateName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")
        : "f_nilai_siap_import.xlsx";
      triggerExcelDownload(outBuf, outName);
      setMsg(
        `File "${outName}" berhasil diunduh dengan seluruh UUID Dapodik utuh. Langsung unggah ke menu Import Nilai Rapor di E-Raport SD Dapodik.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function handlePickEkskulTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const res = await previewAndInjectEraporEkskul({
        templateBuffer: buf,
        ekskulRows,
        writeFile: false,
      });
      setEkskulBuf(buf);
      setEkskulFileName(file.name);
      setMatchedEkskulRows(res.rows);
      setMsg(`Template ekskul "${file.name}" terbaca (${res.rows.length} baris).`);
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }

  async function handleDownloadEkskul() {
    if (!ekskulBuf) return;
    setErr(null);
    try {
      const res = await previewAndInjectEraporEkskul({
        templateBuffer: ekskulBuf,
        ekskulRows,
        writeFile: true,
      });
      if (res.outputBuffer) {
        const outName = ekskulFileName
          ? ekskulFileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")
          : "f_nilai_ekskulwalas_siap_import.xlsx";
        triggerExcelDownload(res.outputBuffer, outName);
        setMsg(`File "${outName}" berhasil diunduh untuk di-import ke E-Raport SD Dapodik.`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  function handleCopyText(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Atur kelas Anda di menu Profil Guru & Kelas terlebih dahulu."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  const readyTpSubjectsCount = subjects.filter((s) => (tpsBySubject.get(s.id)?.length ?? 0) > 0).length;
  const filledAttCount = attRows.filter((r) => (r.teacher_note ?? "").trim().length > 0).length;
  const validCount = matchedNilaiRows.filter((r) => r.validStatus === "Valid").length;
  const invalidCount = matchedNilaiRows.filter((r) => r.validStatus === "Tidak Valid").length;

  const previewSubject = previewTpSubjectId
    ? subjects.find((s) => s.id === previewTpSubjectId) ?? null
    : null;
  const previewTps = previewTpSubjectId ? tpsBySubject.get(previewTpSubjectId) ?? [] : [];

  return (
    <div className="space-y-3 w-full">
      {/* Header Ringkas + Kontrol Tampilkan/Sembunyikan Semua */}
      <div className="bg-white rounded-lg border border-slate-300 shadow-xs p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-100 border border-blue-300 text-blue-700 flex items-center justify-center shrink-0">
            <FileUp className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
              Ekspor Siap Upload ke E-Raport SD Dapodik (2025.1)
            </h3>
            <p className="text-xs text-slate-600">
              Seluruh daftar format ekspor (TP, Nilai Rapor, Ekskul, Absensi &amp; Catatan) tampil
              lengkap tanpa tab. Gunakan tombol Hide/Show untuk meringkas tampilan.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
          <span className="h-8 inline-flex items-center rounded-md bg-sky-100 border border-sky-300 px-2.5 font-bold text-sky-900">
            {activeClass.name} ({activeClass.grade_label})
          </span>
          <button
            type="button"
            onClick={() => setAllSections(true)}
            className="h-8 inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 hover:bg-blue-100 px-2.5 font-semibold text-blue-900"
          >
            <Eye className="w-3.5 h-3.5 text-blue-700" /> Buka Semua
          </button>
          <button
            type="button"
            onClick={() => setAllSections(false)}
            className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 hover:bg-slate-200 px-2.5 font-semibold text-slate-800"
          >
            <EyeOff className="w-3.5 h-3.5" /> Hide Semua
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-800 font-medium">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-700 font-medium">
          {err}
        </div>
      )}

      {/* BAGIAN 1: DAFTAR LENGKAP EKSPOR TP SEMUA MAPEL */}
      <section className="bg-white rounded-lg border border-slate-300 shadow-xs overflow-hidden">
        <div className="px-3.5 sm:px-4 py-2.5 bg-blue-50/80 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              1. Tujuan Pembelajaran per Mapel (f_tp_*.xlsx)
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                readyTpSubjectsCount === subjects.length && subjects.length > 0
                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                  : "bg-amber-100 text-amber-950 border border-amber-300"
              }`}
            >
              {readyTpSubjectsCount === subjects.length && subjects.length > 0 ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              {readyTpSubjectsCount}/{subjects.length} Mapel Siap Unduh
            </span>
          </div>
          <button
            type="button"
            onClick={() => toggleSection("tp")}
            className="h-8 inline-flex items-center gap-1 rounded-md border border-wan-line bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-wan-ink"
          >
            {openSections.tp ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Sembunyikan
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> Tampilkan
              </>
            )}
          </button>
        </div>

        {openSections.tp && (
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-wan-slate">
                Klik tombol <strong>Download Langsung</strong> di setiap mapel untuk mengunduh{" "}
                <code className="font-mono bg-slate-100 px-1 rounded">f_tp.xlsx</code> (otomatis ≤ 100
                karakter).
              </span>
              <label className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-slate-50 px-3 font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-wan-slate" />
                <span>
                  {tpTemplateName
                    ? `Template: ${tpTemplateName}`
                    : "(Opsional) Muat Template f_tp.xlsx Asli"}
                </span>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handlePickTpTemplate}
                  className="hidden"
                />
              </label>
            </div>

            {subjects.length === 0 ? (
              <EmptyStateBanner
                title="Belum Ada Mata Pelajaran"
                description="Tambahkan mata pelajaran SD terlebih dahulu agar daftar ekspor TP muncul."
                actionLabel="Buka Mata Pelajaran"
                targetPage="subjects"
                onNavigate={onNavigate}
              />
            ) : (
              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-xs min-w-[620px]">
                  <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
                    <tr>
                      <th className="px-3 py-2.5 text-left w-10">No</th>
                      <th className="px-3 py-2.5 text-left">Mata Pelajaran</th>
                      <th className="px-3 py-2.5 text-left w-32 bg-indigo-50/70">Kode Dapodik</th>
                      <th className="px-3 py-2.5 text-center w-28">Status TP</th>
                      <th className="px-3 py-2.5 text-right w-56">Aksi Download Langsung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {subjects.map((sub, idx) => {
                      const subTps = tpsBySubject.get(sub.id) ?? [];
                      const isPreview = previewTpSubjectId === sub.id;
                      const dapCode = inferDapodikSubjectCode(sub);
                      return (
                        <tr key={sub.id} className="even:bg-slate-50/60 hover:bg-blue-50/30">
                          <td className="px-3 py-2 font-mono font-semibold text-slate-700">{idx + 1}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {sub.name}{" "}
                            <span className="font-mono text-[11px] text-slate-500">({sub.code})</span>
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-indigo-800 bg-indigo-50/35">
                            {dapCode || <span className="text-slate-400">-</span>}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {subTps.length > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 font-bold text-[11px]">
                                <CheckCircle2 className="w-3 h-3" /> {subTps.length} TP
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 text-amber-950 px-2 py-0.5 font-bold text-[11px]">
                                0 TP (Kosong)
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                            {subTps.length > 0 ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewTpSubjectId(isPreview ? null : sub.id)
                                  }
                                  className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-700"
                                >
                                  {isPreview ? "Tutup" : "Pratinjau"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadTpForSubject(sub)}
                                  className="h-8 inline-flex items-center gap-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white px-3 font-bold shadow-xs"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download f_tp.xlsx</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onNavigate("cp_tp")}
                                className="h-8 inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 px-3 font-bold"
                              >
                                Isi TP di CP &amp; TP →
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {previewSubject && previewTps.length > 0 && (
              <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-teal-900">
                    Pratinjau Teks Ekspor TP — {previewSubject.name} ({previewTps.length} TP)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewTpSubjectId(null)}
                    className="text-teal-700 hover:underline font-semibold"
                  >
                    Tutup Pratinjau
                  </button>
                </div>
                <div className="overflow-x-auto bg-white rounded border border-wan-line">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-wan-slate border-b border-wan-line">
                      <tr>
                        <th className="px-2.5 py-1.5 text-left w-10">No</th>
                        <th className="px-2.5 py-1.5 text-center w-14">Sem</th>
                        <th className="px-2.5 py-1.5 text-left">Teks TP (Otomatis ≤ 100 Karakter)</th>
                        <th className="px-2.5 py-1.5 text-right w-20">Panjang</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-wan-line">
                      {previewTps.map((tp, i) => {
                        const outText = condenseForEraporTp(tp.description);
                        return (
                          <tr key={tp.id}>
                            <td className="px-2.5 py-1.5 font-mono">{i + 1}</td>
                            <td className="px-2.5 py-1.5 text-center font-mono">
                              {tp.target_semester}
                            </td>
                            <td className="px-2.5 py-1.5 text-wan-ink">{outText}</td>
                            <td className="px-2.5 py-1.5 text-right font-mono text-emerald-700">
                              {outText.length}/100
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* BAGIAN 2: SUNTIK FORMAT NILAI RAPOR */}
      <section className="bg-white rounded-lg border border-slate-300 shadow-xs overflow-hidden">
        <div className="px-3.5 sm:px-4 py-2.5 bg-indigo-50/80 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-indigo-700 shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              2. Format Nilai Rapor (f_nilai_*.xlsx)
            </span>
            {parsedNilai ? (
              <span className="rounded-md bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 text-[11px] font-bold">
                {validCount} Valid · {invalidCount} Perlu Cek
              </span>
            ) : (
              <span className="rounded-md bg-white border border-indigo-200 text-indigo-800 px-2 py-0.5 text-[11px] font-semibold">
                Menunggu template f_nilai_*.xlsx dari E-Raport SD Dapodik
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => toggleSection("nilai")}
            className="h-8 inline-flex items-center gap-1 rounded-md border border-wan-line bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-wan-ink"
          >
            {openSections.nilai ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Sembunyikan
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> Tampilkan
              </>
            )}
          </button>
        </div>

        {openSections.nilai && (
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-end gap-2.5">
                <div className="w-full sm:w-auto">
                  <label className="block font-bold text-wan-ink mb-1">
                    1. Pilih Mata Pelajaran Sumber Nilai
                  </label>
                  <select
                    value={nilaiSubjectId}
                    onChange={(e) => setNilaiSubjectId(e.target.value)}
                    className="h-9 rounded-lg border border-wan-line bg-white px-3 font-semibold w-full sm:min-w-[240px]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-900 mb-1">
                    2. Unggah Template Kosong dari E-Raport SD Dapodik
                  </label>
                  <label className="h-9 inline-flex items-center gap-2 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 px-3.5 font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {nilaiTemplateName
                        ? nilaiTemplateName
                        : "Pilih File f_nilai_*.xlsx"}
                    </span>
                    <input
                      type="file"
                      accept=".xlsx"
                      onChange={handlePickNilaiTemplate}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {parsedNilai && (
                <button
                  type="button"
                  onClick={handleDownloadInjectedNilai}
                  className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 font-bold shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  <span>Download f_nilai.xlsx Siap Import</span>
                </button>
              )}
            </div>

            {!parsedNilai ? (
              <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
                Unggah file kosong <strong>f_nilai_*.xlsx</strong> yang diunduh dari menu Import Nilai
                Rapor E-Raport SD Dapodik agar UUID siswa, rombel, dan UUID TP tetap 100% utuh.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 border border-wan-line px-3.5 py-2 text-xs">
                  <span>
                    Siswa template: <strong>{matchedNilaiRows.length}</strong>
                  </span>
                  <span className="text-emerald-700 font-semibold">
                    Valid: <strong>{validCount}</strong>
                  </span>
                  {invalidCount > 0 && (
                    <span className="text-rose-700 font-semibold">
                      Tidak Valid: <strong>{invalidCount}</strong> (klik sel T/R untuk melengkapi)
                    </span>
                  )}
                  <span className="text-slate-500 sm:ml-auto font-mono text-[11px]">
                    Klik sel T/R untuk ubah langsung (T = Optimal · R = Perlu Peningkatan)
                  </span>
                </div>

                <div className="overflow-x-auto border border-wan-line rounded-lg">
                  <table className="w-full text-xs min-w-[680px]">
                    <thead className="bg-slate-50 text-wan-slate border-b border-wan-line">
                      <tr>
                        <th className="px-2.5 py-2 text-left w-10">No</th>
                        <th className="px-2.5 py-2 text-left w-28">NISN</th>
                        <th className="px-2.5 py-2 text-left min-w-[160px]">Nama (E-Raport SD)</th>
                        <th className="px-2.5 py-2 text-center w-20">Cocok</th>
                        <th className="px-2.5 py-2 text-center w-20">Nilai</th>
                        {parsedNilai.tpColumns.map((col) => (
                          <th
                            key={col.colIndex}
                            title={col.tpText}
                            className="px-2 py-2 text-center w-14 font-mono"
                          >
                            {col.tpCode || col.colLetter}
                          </th>
                        ))}
                        <th className="px-2.5 py-2 text-center w-24">Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-wan-line">
                      {matchedNilaiRows.map((r, idx) => (
                        <tr key={r.rowIndex} className="hover:bg-slate-50/50">
                          <td className="px-2.5 py-1.5 font-mono">{r.no}</td>
                          <td className="px-2.5 py-1.5 font-mono text-slate-600">{r.nisn}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-wan-ink">
                            {r.eraporName}
                          </td>
                          <td className="px-2.5 py-1.5 text-center">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                r.matchedBy === "NISN"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : r.matchedBy === "NAMA"
                                  ? "bg-teal-50 text-teal-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {r.matchedBy}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-center">
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={r.score ?? ""}
                              onChange={(e) => updateMatchedNilaiScore(idx, e.target.value)}
                              className="w-16 h-8 rounded border border-wan-line text-center font-mono font-bold"
                            />
                          </td>
                          {parsedNilai.tpColumns.map((col) => {
                            const flag = r.tpStatuses[col.colIndex] ?? "";
                            return (
                              <td key={col.colIndex} className="px-1.5 py-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => cycleTpStatus(idx, col.colIndex)}
                                  className={`w-9 h-8 rounded border font-mono font-bold text-xs ${
                                    flag === "T"
                                      ? "bg-teal-50 border-teal-500 text-teal-800"
                                      : flag === "R"
                                      ? "bg-amber-50 border-amber-500 text-amber-800"
                                      : "bg-white border-wan-line text-slate-300"
                                  }`}
                                >
                                  {flag || "-"}
                                </button>
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-1.5 text-center font-semibold">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] ${
                                r.validStatus === "Valid"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : r.validStatus === "Tidak Valid"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {r.validStatus}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* BAGIAN 3: FORMAT EKSKUL */}
      <section className="bg-white rounded-lg border border-slate-300 shadow-xs overflow-hidden">
        <div className="px-3.5 sm:px-4 py-2.5 bg-amber-50/80 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Award className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              3. Format Ekstrakurikuler (f_nilai_ekskulwalas_*.xlsx)
            </span>
            <span className="rounded-md bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 text-[11px] font-bold">
              {ekskulRows.length} Data Ekskul Tersimpan
            </span>
          </div>
          <button
            type="button"
            onClick={() => toggleSection("ekskul")}
            className="h-8 inline-flex items-center gap-1 rounded-md border border-wan-line bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-wan-ink"
          >
            {openSections.ekskul ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Sembunyikan
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> Tampilkan
              </>
            )}
          </button>
        </div>

        {openSections.ekskul && (
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <label className="h-9 inline-flex items-center gap-2 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 px-3.5 font-semibold cursor-pointer">
                <FileSpreadsheet className="w-4 h-4" />
                <span>
                  {ekskulFileName
                    ? ekskulFileName
                    : "Unggah f_nilai_ekskulwalas_*.xlsx dari E-Raport SD"}
                </span>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handlePickEkskulTemplate}
                  className="hidden"
                />
              </label>

              {ekskulBuf && (
                <button
                  type="button"
                  onClick={handleDownloadEkskul}
                  className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 font-bold shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  <span>Download File Ekskul Siap Import</span>
                </button>
              )}
            </div>

            {!ekskulBuf ? (
              <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
                Unggah template <strong>f_nilai_ekskulwalas_*.xlsx</strong> dari E-Raport SD Dapodik
                (pastikan peserta ekskul sudah sinkron) untuk diisi predikat &amp; deskripsinya secara
                otomatis.
              </div>
            ) : matchedEkskulRows.length === 0 ? (
              <EmptyStateBanner
                title="Template Ekskul Tidak Memiliki Baris Peserta"
                description="Pada E-Raport SD Dapodik sekolah Anda, jumlah Ekskul / Peserta Ekskul masih 0. Tambahkan peserta ekskul di e-Rapor terlebih dahulu."
              />
            ) : (
              <div className="overflow-x-auto border border-wan-line rounded-lg">
                <table className="w-full text-xs min-w-[540px]">
                  <thead className="bg-slate-50 text-wan-slate border-b border-wan-line">
                    <tr>
                      <th className="px-3 py-2 text-left w-10">No</th>
                      <th className="px-3 py-2 text-left">Nama Siswa</th>
                      <th className="px-3 py-2 text-left">Ekskul</th>
                      <th className="px-3 py-2 text-left">Nilai / Predikat</th>
                      <th className="px-3 py-2 text-left">Deskripsi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-wan-line">
                    {matchedEkskulRows.map((r) => (
                      <tr key={r.rowIndex}>
                        <td className="px-3 py-1.5 font-mono">{r.no}</td>
                        <td className="px-3 py-1.5 font-semibold">{r.studentName}</td>
                        <td className="px-3 py-1.5">{r.ekskulName}</td>
                        <td className="px-3 py-1.5 font-semibold text-teal-700">
                          {r.predicate || "-"}
                        </td>
                        <td className="px-3 py-1.5 text-wan-slate">{r.description || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* BAGIAN 4: SALIN ABSENSI & CATATAN WALAS */}
      <section className="bg-white rounded-lg border border-slate-300 shadow-xs overflow-hidden">
        <div className="px-3.5 sm:px-4 py-2.5 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <GraduationCap className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              4. Salin Absensi &amp; Catatan Wali Kelas
            </span>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                attRows.length > 0 && filledAttCount === attRows.length
                  ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
                  : "bg-amber-100 border border-amber-300 text-amber-950"
              }`}
            >
              {filledAttCount}/{attRows.length} Catatan Terisi
            </span>
          </div>
          <button
            type="button"
            onClick={() => toggleSection("absensi")}
            className="h-8 inline-flex items-center gap-1 rounded-md border border-wan-line bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-wan-ink"
          >
            {openSections.absensi ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Sembunyikan
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> Tampilkan
              </>
            )}
          </button>
        </div>

        {openSections.absensi && (
          <div className="p-3.5 sm:p-4">
            {attRows.length === 0 ? (
              <EmptyStateBanner
                title="Belum Ada Data Kehadiran & Catatan"
                description="Lengkapi data pada menu Kehadiran & Catatan agar siap disalin ke /input_absensi dan /input_catatan_wali E-Raport SD Dapodik."
                actionLabel="Buka Kehadiran & Catatan"
                targetPage="kehadiran"
                onNavigate={onNavigate}
              />
            ) : (
              <div className="overflow-x-auto border border-wan-line rounded-lg">
                <table className="w-full text-xs min-w-[600px]">
                  <thead className="bg-slate-50 text-wan-slate border-b border-wan-line">
                    <tr>
                      <th className="px-3 py-2 text-left w-10">No</th>
                      <th className="px-3 py-2 text-left min-w-[160px]">Nama Siswa</th>
                      <th className="px-3 py-2 text-center w-14">Sakit</th>
                      <th className="px-3 py-2 text-center w-14">Izin</th>
                      <th className="px-3 py-2 text-center w-14">Alpa</th>
                      <th className="px-3 py-2 text-left">Catatan Wali Kelas</th>
                      <th className="px-3 py-2 text-right w-24">Salin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-wan-line">
                    {attRows.map((r, i) => {
                      const noteText =
                        r.teacher_note || "Pertahankan semangat belajar dan kedisiplinan.";
                      const isCopied = copiedId === r.student_enrollment_id;
                      return (
                        <tr key={r.student_enrollment_id}>
                          <td className="px-3 py-1.5 font-mono">{r.attendance_number ?? i + 1}</td>
                          <td className="px-3 py-1.5 font-semibold text-wan-ink">
                            {r.student_name}
                          </td>
                          <td className="px-3 py-1.5 text-center font-mono">{r.sick_days}</td>
                          <td className="px-3 py-1.5 text-center font-mono">{r.permission_days}</td>
                          <td className="px-3 py-1.5 text-center font-mono">{r.absent_days}</td>
                          <td className="px-3 py-1.5 text-wan-slate">{noteText}</td>
                          <td className="px-3 py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                              className="h-7 inline-flex items-center gap-1 rounded border border-wan-line bg-white hover:bg-slate-50 px-2.5 font-semibold"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-emerald-700">Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Salin</span>
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
