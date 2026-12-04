import { ChangeEvent, useEffect, useMemo, useState } from "react";
import {
  Award,
  Check,
  ClipboardCheck,
  Copy,
  Download,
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

export function EraporExportPage({
  academicYearId,
  activeClass,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  onNavigate: (page: PageId) => void;
}) {
  const [tab, setTab] = useState<"TP" | "NILAI" | "EKSKUL" | "ABSENSI">("TP");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [gradeRows, setGradeRows] = useState<SubjectGradeRow[]>([]);
  const [ekskulRows, setEkskulRows] = useState<StudentExtracurricularRow[]>([]);
  const [attRows, setAttRows] = useState<AttendanceAndNoteRow[]>([]);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // TP Template state (optional template injection)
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
    Promise.all([api.listSubjects(), api.listGradeLevels()]).then(([sList, gList]) => {
      setSubjects(sList);
      setGrades(gList);
      if (sList[0] && !subjectId) setSubjectId(sList[0].id);
    });
  }, [academicYearId]);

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
    if (!classId || !subjectId) return;
    Promise.all([
      api.listTujuanPembelajaran(academicYearId, subjectId, activeClass?.grade_level_id),
      api.listSubjectGrades(academicYearId, classId, subjectId, "AKHIR_SEMESTER"),
    ]).then(([tpList, grList]) => {
      setTps(tpList);
      setGradeRows(grList);
    });
  }, [academicYearId, classId, subjectId, activeClass?.grade_level_id]);

  // Re-run matching automatically if teacher changes subject after loading a template
  useEffect(() => {
    if (!parsedNilai) return;
    setMatchedNilaiRows(
      matchAndFillEraporNilai({
        parsed: parsedNilai,
        gradeRows,
        tps,
      })
    );
  }, [parsedNilai, gradeRows, tps]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === subjectId) ?? null,
    [subjects, subjectId]
  );

  const activeGrade = useMemo(() => {
    if (!grades.length) return null;
    if (activeClass) {
      const f = grades.find((g) => g.id === activeClass.grade_level_id);
      if (f) return f;
    }
    return grades.find((g) => g.grade_number === 4) ?? grades[0];
  }, [grades, activeClass]);

  async function handlePickTpTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setTpTemplateBuf(await file.arrayBuffer());
    setTpTemplateName(file.name);
    setMsg(`Template TP asli "${file.name}" dimuat dan siap diisi.`);
    setErr(null);
  }

  async function handleExportTp() {
    if (!activeSubject || !activeGrade) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await api.downloadEraporTpExcel({
        subject: activeSubject,
        tps,
        activeGrade,
        templateBuffer: tpTemplateBuf,
      });
      setMsg(
        `Berhasil mengunduh ${res.fileName} (${res.exportedCount} TP siap upload ke /tujuan_pembelajaran e-Rapor SD${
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
        `File "${outName}" berhasil diunduh dengan seluruh UUID Dapodik utuh. Langsung unggah ke menu Import Nilai Rapor di e-Rapor SD.`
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
        setMsg(`File "${outName}" berhasil diunduh untuk di-import ke e-Rapor SD.`);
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

  const validCount = matchedNilaiRows.filter((r) => r.validStatus === "Valid").length;
  const invalidCount = matchedNilaiRows.filter((r) => r.validStatus === "Tidak Valid").length;

  return (
    <div className="space-y-4 w-full">
      {/* Header + Tabs */}
      <div className="bg-white rounded border border-wan-line p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded bg-wan-ink text-wan-teal flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-wan-ink">
                Jembatan Ekspor ke e-Rapor SD Resmi (Versi 2025.1)
              </h3>
              <p className="text-xs text-wan-slate">
                Unduh file Excel yang sudah terisi TP, Nilai (sesuai aturan Valid/T/R), atau Ekskul
                untuk langsung diunggah ke server e-Rapor Dapodik.
              </p>
            </div>
          </div>
          <span className="h-8 inline-flex items-center rounded bg-teal-50 border border-teal-200 px-3 text-xs font-semibold text-wan-tealDeep">
            {activeClass.name} ({activeClass.grade_label})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-wan-line text-xs">
          {[
            { id: "TP" as const, label: "1. Format TP (f_tp.xlsx)", icon: Sparkles },
            { id: "NILAI" as const, label: "2. Format Nilai (f_nilai.xlsx)", icon: ClipboardCheck },
            { id: "EKSKUL" as const, label: "3. Format Ekskul (f_nilai_ekskulwalas.xlsx)", icon: Award },
            { id: "ABSENSI" as const, label: "4. Salin Absensi & Catatan Walas", icon: GraduationCap },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setErr(null);
                  setMsg(null);
                }}
                className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded font-semibold transition-colors ${
                  active
                    ? "bg-wan-ink text-wan-teal"
                    : "bg-wan-mist text-wan-slate hover:text-wan-ink"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {msg && (
        <div className="rounded bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 font-medium">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {err}
        </div>
      )}

      {/* TAB 1: EKSPOR TP */}
      {tab === "TP" && (
        <div className="bg-white rounded border border-wan-line p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block font-bold text-wan-ink mb-1">
                  Pilih Mata Pelajaran
                </label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="h-9 rounded border border-wan-line bg-white px-3 font-semibold min-w-[260px]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              {activeSubject && (
                <div className="h-9 inline-flex items-center rounded bg-wan-mist border border-wan-line px-3 font-mono text-[11px]">
                  Kode Dapodik:{" "}
                  <strong className="ml-1 text-wan-tealDeep">
                    {inferDapodikSubjectCode(activeSubject) || "Belum diset"}
                  </strong>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="h-9 inline-flex items-center gap-1.5 rounded border border-wan-line bg-white hover:bg-wan-mist px-3 font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-wan-slate" />
                <span>{tpTemplateName ? `Template: ${tpTemplateName}` : "(Opsional) Template f_tp.xlsx Asli"}</span>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handlePickTpTemplate}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                disabled={tps.length === 0}
                onClick={handleExportTp}
                className="h-9 inline-flex items-center gap-1.5 rounded bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 font-bold disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh f_tp.xlsx Siap Upload ({tps.length} TP)</span>
              </button>
            </div>
          </div>

          {tps.length === 0 ? (
            <EmptyStateBanner
              title="Belum Ada TP untuk Mata Pelajaran Ini"
              description="Susun Tujuan Pembelajaran terlebih dahulu agar bisa diekspor ke e-Rapor SD."
              actionLabel="Buka CP & Tujuan Pembelajaran"
              targetPage="cp_tp"
              onNavigate={onNavigate}
            />
          ) : (
            <div className="overflow-x-auto border border-wan-line rounded">
              <table className="w-full text-xs">
                <thead className="bg-wan-mist/70 text-wan-slate border-b border-wan-line">
                  <tr>
                    <th className="px-3 py-2.5 text-left w-10">No</th>
                    <th className="px-3 py-2.5 text-center w-20">Tingkat</th>
                    <th className="px-3 py-2.5 text-center w-16">Fase</th>
                    <th className="px-3 py-2.5 text-center w-20">Sem</th>
                    <th className="px-3 py-2.5 text-left">
                      Teks TP Ekspor (Otomatis ≤ 100 Karakter)
                    </th>
                    <th className="px-3 py-2.5 text-right w-24">Panjang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-wan-line">
                  {tps.map((tp, i) => {
                    const outText = condenseForEraporTp(tp.description);
                    return (
                      <tr key={tp.id}>
                        <td className="px-3 py-2 font-mono">{i + 1}</td>
                        <td className="px-3 py-2 text-center font-mono">
                          {activeGrade?.grade_number ?? 4}
                        </td>
                        <td className="px-3 py-2 text-center font-mono">
                          {activeGrade?.phase_code ?? "B"}
                        </td>
                        <td className="px-3 py-2 text-center font-mono">{tp.target_semester}</td>
                        <td className="px-3 py-2 text-wan-ink">{outText}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-700">
                          {outText.length}/100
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

      {/* TAB 2: SUNTIK FORMAT NILAI */}
      {tab === "NILAI" && (
        <div className="bg-white rounded border border-wan-line p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block font-bold text-wan-ink mb-1">
                  1. Pilih Mata Pelajaran di Aplikasi Ini
                </label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="h-9 rounded border border-wan-line bg-white px-3 font-semibold min-w-[260px]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-wan-ink mb-1">
                  2. Unggah Template Kosong dari e-Rapor SD
                </label>
                <label className="h-9 inline-flex items-center gap-2 rounded border border-wan-tealDeep bg-teal-50 hover:bg-teal-100 text-wan-tealDeep px-4 font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {nilaiTemplateName
                      ? nilaiTemplateName
                      : "Pilih File f_nilai_*.xlsx dari e-Rapor SD"}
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
                className="h-9 inline-flex items-center gap-1.5 rounded bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-5 font-bold"
              >
                <Download className="w-4 h-4" />
                <span>Unduh f_nilai.xlsx Siap Import</span>
              </button>
            )}
          </div>

          {!parsedNilai ? (
            <EmptyStateBanner
              tone="info"
              title="Unggah Template Nilai Kosong (f_nilai_*.xlsx) dari Menu Import Nilai e-Rapor SD"
              description="File dari e-Rapor SD dibutuhkan agar UUID siswa, rombongan belajar, dan UUID Tujuan Pembelajaran tetap 100% cocok. Nilai dan status T/R akan terisi otomatis beserta validasinya."
            />
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 rounded bg-wan-mist/70 border border-wan-line px-4 py-2.5 text-xs">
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
                <span className="text-slate-500 ml-auto font-mono">
                  Klik sel T/R pada tabel untuk mengubah langsung (T = Optimal · R = Perlu
                  Peningkatan)
                </span>
              </div>

              <div className="overflow-x-auto border border-wan-line rounded">
                <table className="w-full text-xs">
                  <thead className="bg-wan-mist/70 text-wan-slate border-b border-wan-line">
                    <tr>
                      <th className="px-2.5 py-2.5 text-left w-10">No</th>
                      <th className="px-2.5 py-2.5 text-left w-28">NISN</th>
                      <th className="px-2.5 py-2.5 text-left min-w-[170px]">Nama (e-Rapor SD)</th>
                      <th className="px-2.5 py-2.5 text-center w-24">Cocok</th>
                      <th className="px-2.5 py-2.5 text-center w-24">Nilai</th>
                      {parsedNilai.tpColumns.map((col) => (
                        <th
                          key={col.colIndex}
                          title={col.tpText}
                          className="px-2 py-2.5 text-center w-16 font-mono"
                        >
                          {col.tpCode || col.colLetter}
                        </th>
                      ))}
                      <th className="px-2.5 py-2.5 text-center w-24">Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-wan-line">
                    {matchedNilaiRows.map((r, idx) => (
                      <tr key={r.rowIndex} className="hover:bg-wan-mist/20">
                        <td className="px-2.5 py-2 font-mono">{r.no}</td>
                        <td className="px-2.5 py-2 font-mono text-slate-600">{r.nisn}</td>
                        <td className="px-2.5 py-2 font-semibold text-wan-ink">{r.eraporName}</td>
                        <td className="px-2.5 py-2 text-center">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                              r.matchedBy === "NISN"
                                ? "bg-emerald-50 text-emerald-700"
                                : r.matchedBy === "NAMA"
                                ? "bg-teal-50 text-wan-tealDeep"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {r.matchedBy}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 text-center">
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
                            <td key={col.colIndex} className="px-1.5 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => cycleTpStatus(idx, col.colIndex)}
                                className={`w-9 h-8 rounded border font-mono font-bold text-xs ${
                                  flag === "T"
                                    ? "bg-teal-50 border-wan-tealDeep text-wan-tealDeep"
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
                        <td className="px-2.5 py-2 text-center font-semibold">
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

      {/* TAB 3: SUNTIK EKSKUL */}
      {tab === "EKSKUL" && (
        <div className="bg-white rounded border border-wan-line p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="h-9 inline-flex items-center gap-2 rounded border border-wan-tealDeep bg-teal-50 hover:bg-teal-100 text-wan-tealDeep px-4 font-semibold cursor-pointer">
              <FileSpreadsheet className="w-4 h-4" />
              <span>
                {ekskulFileName
                  ? ekskulFileName
                  : "Unggah f_nilai_ekskulwalas_*.xlsx dari e-Rapor SD"}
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
                className="h-9 inline-flex items-center gap-1.5 rounded bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 font-bold"
              >
                <Download className="w-4 h-4" />
                <span>Unduh File Ekskul Siap Import</span>
              </button>
            )}
          </div>

          {!ekskulBuf ? (
            <EmptyStateBanner
              tone="info"
              title="Unggah Template Format Nilai Ekskul (f_nilai_ekskulwalas_*.xlsx)"
              description="Unduh template dari menu Input Nilai Ekskul e-Rapor SD (pastikan peserta ekskul sudah disinkronkan di e-Rapor SD), lalu unggah di sini untuk diisi otomatis."
            />
          ) : matchedEkskulRows.length === 0 ? (
            <EmptyStateBanner
              title="Template Ekskul Tidak Memiliki Baris Peserta"
              description="Pada e-Rapor SD sekolah Anda, jumlah Ekskul / Peserta Ekskul masih 0. Tambahkan peserta ekskul di e-Rapor SD terlebih dahulu sebelum mengunduh format."
            />
          ) : (
            <div className="overflow-x-auto border border-wan-line rounded">
              <table className="w-full text-xs">
                <thead className="bg-wan-mist/70 text-wan-slate border-b border-wan-line">
                  <tr>
                    <th className="px-3 py-2.5 text-left w-10">No</th>
                    <th className="px-3 py-2.5 text-left">Nama Siswa</th>
                    <th className="px-3 py-2.5 text-left">Ekskul</th>
                    <th className="px-3 py-2.5 text-left">Nilai / Predikat</th>
                    <th className="px-3 py-2.5 text-left">Deskripsi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-wan-line">
                  {matchedEkskulRows.map((r) => (
                    <tr key={r.rowIndex}>
                      <td className="px-3 py-2 font-mono">{r.no}</td>
                      <td className="px-3 py-2 font-semibold">{r.studentName}</td>
                      <td className="px-3 py-2">{r.ekskulName}</td>
                      <td className="px-3 py-2 font-semibold text-wan-tealDeep">
                        {r.predicate || "-"}
                      </td>
                      <td className="px-3 py-2 text-wan-slate">{r.description || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SALIN ABSENSI & CATATAN WALAS */}
      {tab === "ABSENSI" && (
        <div className="bg-white rounded border border-wan-line p-5 space-y-4">
          {attRows.length === 0 ? (
            <EmptyStateBanner
              title="Belum Ada Data Kehadiran & Catatan"
              description="Lengkapi data pada menu Kehadiran & Catatan agar siap disalin ke /input_absensi dan /input_catatan_wali e-Rapor SD."
              actionLabel="Buka Kehadiran & Catatan"
              targetPage="kehadiran"
              onNavigate={onNavigate}
            />
          ) : (
            <div className="overflow-x-auto border border-wan-line rounded">
              <table className="w-full text-xs">
                <thead className="bg-wan-mist/70 text-wan-slate border-b border-wan-line">
                  <tr>
                    <th className="px-3 py-2.5 text-left w-10">No</th>
                    <th className="px-3 py-2.5 text-left min-w-[180px]">Nama Siswa</th>
                    <th className="px-3 py-2.5 text-center w-16">Sakit</th>
                    <th className="px-3 py-2.5 text-center w-16">Izin</th>
                    <th className="px-3 py-2.5 text-center w-16">Alpa</th>
                    <th className="px-3 py-2.5 text-left">Catatan Wali Kelas</th>
                    <th className="px-3 py-2.5 text-right w-28">Salin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-wan-line">
                  {attRows.map((r, i) => {
                    const noteText =
                      r.teacher_note || "Pertahankan semangat belajar dan kedisiplinan.";
                    const isCopied = copiedId === r.student_enrollment_id;
                    return (
                      <tr key={r.student_enrollment_id}>
                        <td className="px-3 py-2 font-mono">{r.attendance_number ?? i + 1}</td>
                        <td className="px-3 py-2 font-semibold text-wan-ink">{r.student_name}</td>
                        <td className="px-3 py-2 text-center font-mono">{r.sick_days}</td>
                        <td className="px-3 py-2 text-center font-mono">{r.permission_days}</td>
                        <td className="px-3 py-2 text-center font-mono">{r.absent_days}</td>
                        <td className="px-3 py-2 text-wan-slate">{noteText}</td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                            className="h-8 inline-flex items-center gap-1 rounded border border-wan-line bg-white hover:bg-wan-mist px-2.5 font-semibold"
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
    </div>
  );
}
