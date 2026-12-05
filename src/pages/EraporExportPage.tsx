import { ChangeEvent, Fragment, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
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
import { AlertBanner } from "../components/AlertBanner";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import type {
  AcademicYear,
  AttendanceAndNoteRow,
  ClassGroup,
  ExportSectionMode,
  GradeLevel,
  PageId,
  StudentExtracurricularRow,
  Subject,
  TujuanPembelajaran,
} from "../types";
import {
  buildEraporTpExcel,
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
import {
  buildAttendanceAndNotesExcel,
  buildAttendanceNotesPlainText,
  buildEkskulRecapExcel,
  downloadEntriesAsZip,
  type ZipEntryInput,
} from "../utils/eraporZipExport";

type SectionKey = "tp" | "nilai" | "ekskul" | "absensi";

interface LoadedNilaiTemplate {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  parsed: ParsedEraporNilaiTemplate;
  matchedSubjectId: string;
  rows: MatchedEraporNilaiRow[];
}

function sanitizeFileSlug(text: string): string {
  return text.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
}

function guessSubjectIdForParsedNilai(
  parsed: ParsedEraporNilaiTemplate,
  fileName: string,
  subjects: Subject[],
  fallbackSubjectId: string
): string {
  if (parsed.dapodikSubjectCode) {
    const byDapodik = subjects.find(
      (s) => inferDapodikSubjectCode(s) === parsed.dapodikSubjectCode
    );
    if (byDapodik) return byDapodik.id;
  }
  const haystack = `${parsed.title} ${fileName}`.toLowerCase();
  const byName = subjects.find((s) => {
    const n = s.name.toLowerCase();
    const c = s.code.toLowerCase();
    return (
      haystack.includes(n) ||
      haystack.includes(c) ||
      (c === "bind" && haystack.includes("indonesia")) ||
      (c === "mtk" && haystack.includes("matematika")) ||
      (c === "ppkn" && haystack.includes("pancasila")) ||
      (c === "ipas" && haystack.includes("ipas")) ||
      (c === "pai" && haystack.includes("agama")) ||
      (c === "pjok" && (haystack.includes("jasmani") || haystack.includes("pjok"))) ||
      (c === "sbd" && haystack.includes("seni")) ||
      (c === "pbp" && haystack.includes("projek"))
    );
  });
  return byName?.id ?? fallbackSubjectId;
}

export function EraporExportPage({
  academicYearId,
  activeClass,
  activeYear,
  focusSection,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  focusSection?: ExportSectionMode | null;
  onNavigate: (page: PageId) => void;
}) {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    tp: true,
    nilai: true,
    ekskul: true,
    absensi: true,
  });

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [allTps, setAllTps] = useState<TujuanPembelajaran[]>([]);
  const [showAllSemTps, setShowAllSemTps] = useState(false);
  const [previewTpSubjectId, setPreviewTpSubjectId] = useState<string | null>(null);

  const [nilaiSubjectId, setNilaiSubjectId] = useState("");
  const [ekskulRows, setEkskulRows] = useState<StudentExtracurricularRow[]>([]);
  const [attRows, setAttRows] = useState<AttendanceAndNoteRow[]>([]);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState<string | null>(null);

  // TP Template state (opsional injeksi template resmi)
  const [tpTemplateBuf, setTpTemplateBuf] = useState<ArrayBuffer | null>(null);
  const [tpTemplateName, setTpTemplateName] = useState<string>("");

  // Nilai Template Multi-File State
  const [nilaiTemplates, setNilaiTemplates] = useState<LoadedNilaiTemplate[]>([]);
  const [activeNilaiTplId, setActiveNilaiTplId] = useState<string>("");

  // Ekskul Template Injection state
  const [ekskulBuf, setEkskulBuf] = useState<ArrayBuffer | null>(null);
  const [ekskulFileName, setEkskulFileName] = useState<string>("");
  const [matchedEkskulRows, setMatchedEkskulRows] = useState<MatchedEraporEkskulRow[]>([]);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const classId = activeClass?.id ?? "";
  const classSlug = sanitizeFileSlug(activeClass?.name || "Kelas_SD");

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
    if (focusSection) {
      jumpToSection(focusSection);
    }
  }, [focusSection]);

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
      if (!showAllSemTps && activeYear?.semester && tp.target_semester !== activeYear.semester) {
        continue;
      }
      const list = map.get(tp.subject_id) ?? [];
      list.push(tp);
      map.set(tp.subject_id, list);
    }
    return map;
  }, [allTps, showAllSemTps, activeYear?.semester]);

  const activeNilaiTemplate = useMemo(
    () =>
      nilaiTemplates.find((t) => t.id === activeNilaiTplId) ?? nilaiTemplates[0] ?? null,
    [nilaiTemplates, activeNilaiTplId]
  );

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
    setMsg(`Template TP asli "${file.name}" dimuat dan siap disuntik saat unduh Excel/ZIP.`);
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
          res.truncatedCount > 0 ? `, ${res.truncatedCount} TP dipadatkan ≤100 karakter` : ""
        }).`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function buildAllTpZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    if (!activeGrade) return [];
    const entries: ZipEntryInput[] = [];
    for (const sub of subjects) {
      const subTps = tpsBySubject.get(sub.id) ?? [];
      if (subTps.length === 0) continue;
      const built = await buildEraporTpExcel({
        subject: sub,
        tps: subTps,
        activeGrade,
        templateBuffer: tpTemplateBuf,
      });
      entries.push({
        path: `${prefixDir}${built.fileName}`,
        data: built.buffer,
      });
    }
    return entries;
  }

  async function handleDownloadAllTpZip() {
    if (!activeGrade) return;
    setZipBusy("tp");
    setErr(null);
    setMsg(null);
    try {
      const entries = await buildAllTpZipEntries();
      if (entries.length === 0) {
        setErr("Belum ada mata pelajaran yang memiliki Tujuan Pembelajaran untuk di-ZIP.");
        return;
      }
      const zipName = `TP_ERapor_SD_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} berisi ${entries.length} file f_tp_*.xlsx.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function handlePickNilaiTemplates(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0 || !classId) return;
    setErr(null);
    setMsg(null);
    try {
      const loadedList: LoadedNilaiTemplate[] = [];
      for (const file of files) {
        const buf = await file.arrayBuffer();
        const parsed = await parseEraporNilaiTemplate(buf);
        const matchedSubId = guessSubjectIdForParsedNilai(
          parsed,
          file.name,
          subjects,
          nilaiSubjectId
        );
        const gradeRows = matchedSubId
          ? await api.listSubjectGrades(academicYearId, classId, matchedSubId, "AKHIR_SEMESTER")
          : [];
        const subTps = matchedSubId ? tpsBySubject.get(matchedSubId) ?? [] : [];
        const matchedRows = matchAndFillEraporNilai({
          parsed,
          gradeRows,
          tps: subTps,
        });
        loadedList.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: file.name,
          buffer: buf,
          parsed,
          matchedSubjectId: matchedSubId,
          rows: matchedRows,
        });
      }
      setNilaiTemplates(loadedList);
      if (loadedList[0]) {
        setActiveNilaiTplId(loadedList[0].id);
        setNilaiSubjectId(loadedList[0].matchedSubjectId);
      }
      setMsg(
        `${loadedList.length} template nilai f_nilai_*.xlsx terbaca dan otomatis dicocokkan dengan nilai mata pelajaran.`
      );
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }

  async function handleRemapActiveTemplateSubject(nextSubId: string) {
    setNilaiSubjectId(nextSubId);
    if (!activeNilaiTemplate || !classId) return;
    const gradeRows = await api.listSubjectGrades(
      academicYearId,
      classId,
      nextSubId,
      "AKHIR_SEMESTER"
    );
    const subTps = tpsBySubject.get(nextSubId) ?? [];
    const rematched = matchAndFillEraporNilai({
      parsed: activeNilaiTemplate.parsed,
      gradeRows,
      tps: subTps,
    });
    setNilaiTemplates((prev) =>
      prev.map((t) =>
        t.id === activeNilaiTemplate.id
          ? { ...t, matchedSubjectId: nextSubId, rows: rematched }
          : t
      )
    );
  }

  function updateMatchedNilaiScore(idx: number, nextScoreStr: string) {
    if (!activeNilaiTemplate) return;
    const score =
      nextScoreStr === ""
        ? null
        : Math.max(1, Math.min(100, Math.round(Number(nextScoreStr))));
    setNilaiTemplates((prev) =>
      prev.map((tpl) => {
        if (tpl.id !== activeNilaiTemplate.id) return tpl;
        return {
          ...tpl,
          rows: tpl.rows.map((r, i) => {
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
                tpl.parsed.tpColumns.length
              ),
            };
          }),
        };
      })
    );
  }

  function cycleTpStatus(idx: number, colIndex: number) {
    if (!activeNilaiTemplate) return;
    setNilaiTemplates((prev) =>
      prev.map((tpl) => {
        if (tpl.id !== activeNilaiTemplate.id) return tpl;
        return {
          ...tpl,
          rows: tpl.rows.map((r, i) => {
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
                tpl.parsed.tpColumns.length
              ),
            };
          }),
        };
      })
    );
  }

  async function handleDownloadInjectedNilai() {
    if (!activeNilaiTemplate) return;
    setErr(null);
    setMsg(null);
    try {
      const outBuf = await injectEraporNilaiExcel({
        templateBuffer: activeNilaiTemplate.buffer,
        rows: activeNilaiTemplate.rows,
        tpColumns: activeNilaiTemplate.parsed.tpColumns,
      });
      const outName = activeNilaiTemplate.fileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx");
      triggerExcelDownload(outBuf, outName);
      setMsg(
        `File "${outName}" berhasil diunduh dengan seluruh UUID Dapodik utuh. Langsung unggah ke menu Import Nilai Rapor E-Raport SD Dapodik.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function buildAllNilaiZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    const entries: ZipEntryInput[] = [];
    for (const tpl of nilaiTemplates) {
      const outBuf = await injectEraporNilaiExcel({
        templateBuffer: tpl.buffer,
        rows: tpl.rows,
        tpColumns: tpl.parsed.tpColumns,
      });
      const outName = tpl.fileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx");
      entries.push({ path: `${prefixDir}${outName}`, data: outBuf });
    }
    return entries;
  }

  async function handleDownloadAllNilaiZip() {
    if (nilaiTemplates.length === 0) return;
    setZipBusy("nilai");
    setErr(null);
    setMsg(null);
    try {
      const entries = await buildAllNilaiZipEntries();
      const zipName = `Nilai_ERapor_SD_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} berisi ${entries.length} file nilai siap import.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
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
      setMsg(`Template ekstrakurikuler "${file.name}" terbaca (${res.rows.length} baris).`);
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

  async function buildEkskulZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    const entries: ZipEntryInput[] = [];
    if (ekskulBuf) {
      const res = await previewAndInjectEraporEkskul({
        templateBuffer: ekskulBuf,
        ekskulRows,
        writeFile: true,
      });
      if (res.outputBuffer) {
        const outName = ekskulFileName
          ? ekskulFileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")
          : "f_nilai_ekskulwalas_siap_import.xlsx";
        entries.push({ path: `${prefixDir}${outName}`, data: res.outputBuffer });
      }
    }
    if (ekskulRows.length > 0 && activeClass) {
      const recapBuf = await buildEkskulRecapExcel({
        className: activeClass.name,
        gradeLabel: activeClass.grade_label ?? "SD",
        rows: ekskulRows,
      });
      entries.push({
        path: `${prefixDir}Rekap_Ekskul_${classSlug}.xlsx`,
        data: recapBuf,
      });
    }
    return entries;
  }

  async function handleDownloadEkskulZip() {
    setZipBusy("ekskul");
    setErr(null);
    setMsg(null);
    try {
      const entries = await buildEkskulZipEntries();
      if (entries.length === 0) {
        setErr("Belum ada data ekstrakurikuler atau template ekstrakurikuler untuk diunduh.");
        return;
      }
      const zipName = `Ekskul_ERapor_SD_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} berisi ${entries.length} file.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function handleDownloadAttendanceExcel() {
    if (!activeClass || attRows.length === 0) return;
    setErr(null);
    try {
      const buf = await buildAttendanceAndNotesExcel({
        className: activeClass.name,
        gradeLabel: activeClass.grade_label ?? "SD",
        rows: attRows,
      });
      triggerExcelDownload(buf, `Absensi_Catatan_${classSlug}.xlsx`);
      setMsg(`Rekap absensi & catatan wali kelas berhasil diunduh (.xlsx).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function buildAttendanceZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    if (!activeClass || attRows.length === 0) return [];
    const excelBuf = await buildAttendanceAndNotesExcel({
      className: activeClass.name,
      gradeLabel: activeClass.grade_label ?? "SD",
      rows: attRows,
    });
    const txt = buildAttendanceNotesPlainText({
      className: activeClass.name,
      rows: attRows,
    });
    return [
      { path: `${prefixDir}Absensi_Catatan_${classSlug}.xlsx`, data: excelBuf },
      { path: `${prefixDir}Catatan_Walas_${classSlug}.txt`, data: txt },
    ];
  }

  async function handleDownloadAttendanceZip() {
    setZipBusy("absensi");
    setErr(null);
    setMsg(null);
    try {
      const entries = await buildAttendanceZipEntries();
      if (entries.length === 0) {
        setErr("Belum ada data kehadiran & catatan siswa untuk di-ZIP.");
        return;
      }
      const zipName = `Absensi_Catatan_ERapor_SD_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} (berisi Excel & file Teks catatan siap salin).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function handleDownloadFullBundleZip() {
    setZipBusy("all");
    setErr(null);
    setMsg(null);
    try {
      const entries: ZipEntryInput[] = [
        ...(await buildAllTpZipEntries("1_Tujuan_Pembelajaran/")),
        ...(await buildAllNilaiZipEntries("2_Nilai_Rapor/")),
        ...(await buildEkskulZipEntries("3_Ekstrakurikuler/")),
        ...(await buildAttendanceZipEntries("4_Absensi_dan_Catatan_Walas/")),
      ];
      if (entries.length === 0) {
        setErr("Belum ada data siap ekspor di kelas ini.");
        return;
      }
      const zipName = `Paket_Lengkap_ERapor_SD_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(
        `Berhasil mengunduh Paket Lengkap "${zipName}" (${entries.length} file terstruktur dalam 4 folder).`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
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
  const activeRows = activeNilaiTemplate?.rows ?? [];
  const validCount = activeRows.filter((r) => r.validStatus === "Valid").length;
  const invalidCount = activeRows.filter((r) => r.validStatus === "Tidak Valid").length;

  function jumpToSection(key: SectionKey) {
    setOpenSections((prev) => ({ ...prev, [key]: true }));
    setTimeout(() => {
      document.getElementById(`erapor-sec-${key}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 30);
  }

  return (
    <div className="space-y-3 w-full">
      {/* Header Ringkas + Unduh Paket Lengkap ZIP + Tampilkan/Sembunyikan Semua */}
      <div className="bg-white rounded-lg border border-wan-line shadow-xs p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink truncate">
                Ekspor Siap Unggah ke E-Raport SD Dapodik (2025.1)
              </h3>
              <p className="text-xs text-wan-slate">
                Unduh satuan per file <code>.xlsx</code> atau unduh sekaligus per arsip{" "}
                <code>.zip</code> sesuai urutan unggah e-Rapor SD.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs w-full lg:w-auto">
            <button
              type="button"
              disabled={zipBusy !== null}
              onClick={handleDownloadFullBundleZip}
              className="col-span-2 sm:col-span-1 h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 font-bold shadow-xs disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{zipBusy === "all" ? "Membuat ZIP..." : "Unduh Semua (.zip)"}</span>
            </button>
            <button
              type="button"
              onClick={() => setAllSections(true)}
              className="h-10 sm:h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#2DD4BF] px-2.5 font-semibold text-[#0A0E16]"
            >
              <Eye className="w-3.5 h-3.5 text-[#0F766E]" /> Tampilkan Semua
            </button>
            <button
              type="button"
              onClick={() => setAllSections(false)}
              className="h-10 sm:h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 px-2.5 font-semibold text-wan-ink"
            >
              <EyeOff className="w-3.5 h-3.5" /> Sembunyikan Semua
            </button>
          </div>
        </div>

        {/* Ringkasan Alur 4 Langkah Interaktif */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2.5 border-t border-wan-line text-xs">
          <button
            type="button"
            onClick={() => jumpToSection("tp")}
            className="text-left rounded-lg border border-wan-line bg-wan-mist hover:border-[#0F766E] hover:bg-[#CCFBF1] px-3 py-2.5 transition-colors"
          >
            <div className="font-bold text-wan-ink flex items-center justify-between gap-1">
              <span>1. Unggah TP</span>
              <span className="font-mono text-[10px] text-[#0F766E]">
                {readyTpSubjectsCount}/{subjects.length}
              </span>
            </div>
            <div className="text-[11px] text-wan-slate mt-0.5 leading-snug">
              Unduh &amp; unggah f_tp_*.xlsx dulu
            </div>
          </button>
          <button
            type="button"
            onClick={() => jumpToSection("nilai")}
            className="text-left rounded-lg border border-wan-line bg-wan-mist hover:border-[#0F766E] hover:bg-[#CCFBF1] px-3 py-2.5 transition-colors"
          >
            <div className="font-bold text-wan-ink flex items-center justify-between gap-1">
              <span>2. Nilai Intrakurikuler</span>
              <span className="font-mono text-[10px] text-[#0F766E]">
                {nilaiTemplates.length} template
              </span>
            </div>
            <div className="text-[11px] text-wan-slate mt-0.5 leading-snug">
              Isi template f_nilai_*.xlsx dari e-Rapor
            </div>
          </button>
          <button
            type="button"
            onClick={() => jumpToSection("ekskul")}
            className="text-left rounded-lg border border-wan-line bg-wan-mist hover:border-[#0F766E] hover:bg-[#CCFBF1] px-3 py-2.5 transition-colors"
          >
            <div className="font-bold text-wan-ink flex items-center justify-between gap-1">
              <span>3. Ekstrakurikuler</span>
              <span className="font-mono text-[10px] text-[#0F766E]">
                {ekskulRows.length} data
              </span>
            </div>
            <div className="text-[11px] text-wan-slate mt-0.5 leading-snug">
              Isi template nilai ekstrakurikuler
            </div>
          </button>
          <button
            type="button"
            onClick={() => jumpToSection("absensi")}
            className="text-left rounded-lg border border-wan-line bg-wan-mist hover:border-[#0F766E] hover:bg-[#CCFBF1] px-3 py-2.5 transition-colors"
          >
            <div className="font-bold text-wan-ink flex items-center justify-between gap-1">
              <span>4. Absensi &amp; Catatan</span>
              <span className="font-mono text-[10px] text-[#0F766E]">
                {filledAttCount}/{attRows.length}
              </span>
            </div>
            <div className="text-[11px] text-wan-slate mt-0.5 leading-snug">
              Salin cepat atau unduh Excel/ZIP
            </div>
          </button>
        </div>
      </div>

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {/* BAGIAN 1: DAFTAR LENGKAP EKSPOR TP SEMUA MATA PELAJARAN */}
      <section
        id="erapor-sec-tp"
        className="bg-white rounded-lg border border-wan-line shadow-xs overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              1. Tujuan Pembelajaran per Mata Pelajaran (f_tp_*.xlsx)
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
              {readyTpSubjectsCount}/{subjects.length} Mata Pelajaran Siap Unduh
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={readyTpSubjectsCount === 0 || zipBusy !== null}
              onClick={handleDownloadAllTpZip}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-2xs disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              <span>{zipBusy === "tp" ? "Membuat ZIP..." : "Unduh TP (.zip)"}</span>
            </button>
            <button
              type="button"
              onClick={() => toggleSection("tp")}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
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
        </div>

        {openSections.tp && (
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2 text-[11px] text-slate-800 leading-relaxed flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Tujuan Unggah:</strong> Menu <code>/tujuan_pembelajaran</code> di aplikasi E-Raport SD Dapodik{" "}
                {activeYear ? `(filter aktif: Semester ${activeYear.semester})` : ""}. Untuk presisi ID Mata Pelajaran Dapodik sekolah Anda, muat template <code>f_tp.xlsx</code> asli dari e-Rapor sebelum unduh.
              </span>
              {activeYear && (
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer select-none bg-white border border-wan-line rounded px-2 py-1">
                  <input
                    type="checkbox"
                    checked={showAllSemTps}
                    onChange={(e) => setShowAllSemTps(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Sertakan TP Semester lain</span>
                </label>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Klik <strong>Unduh f_tp.xlsx</strong> untuk mengunduh satuan, atau klik{" "}
                <strong>Unduh TP (.zip)</strong> di atas untuk mengunduh semua mata pelajaran sekaligus.
              </span>
              <label className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3 font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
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
              <>
                <div className="md:hidden space-y-2.5">
                  {subjects.map((sub, idx) => {
                    const subTps = tpsBySubject.get(sub.id) ?? [];
                    const isPreview = previewTpSubjectId === sub.id;
                    const dapCode = inferDapodikSubjectCode(sub);
                    return (
                      <div
                        key={`mtp-${sub.id}`}
                        className={`rounded-lg border p-3 space-y-2.5 text-xs ${
                          isPreview
                            ? "border-[#0F766E] bg-[#CCFBF1]"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900">
                              {idx + 1}. {sub.name}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                              <span className="rounded bg-slate-100 border border-slate-300 px-1.5 py-0.5 text-slate-700">
                                {sub.code}
                              </span>
                              <span className="rounded bg-wan-mist border border-wan-line px-1.5 py-0.5 font-semibold text-[#0F766E]">
                                Dapodik: {dapCode || "-"}
                              </span>
                            </div>
                          </div>
                          {subTps.length > 0 ? (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 font-bold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" /> {subTps.length} TP
                            </span>
                          ) : (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 text-amber-950 px-2 py-0.5 font-bold text-[11px]">
                              0 TP
                            </span>
                          )}
                        </div>

                        {subTps.length > 0 ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewTpSubjectId(isPreview ? null : sub.id)
                              }
                              className={`h-9 inline-flex items-center justify-center rounded-lg border px-2.5 font-semibold ${
                                isPreview
                                  ? "border-[#0F766E] bg-white text-[#0A0E16]"
                                  : "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                              }`}
                            >
                              {isPreview ? "Tutup Pratinjau" : "Pratinjau"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadTpForSubject(sub)}
                              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Unduh .xlsx</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate("cp_tp")}
                            className="w-full h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 px-3 font-bold"
                          >
                            Isi TP di CP &amp; TP →
                          </button>
                        )}

                        {isPreview && subTps.length > 0 && (
                          <div className="rounded-lg border border-wan-line bg-white overflow-hidden">
                            <div className="px-3 py-2 bg-wan-mist border-b border-wan-line font-bold text-[#0A0E16]">
                              Pratinjau Teks Ekspor TP ({subTps.length} TP)
                            </div>
                            <div className="divide-y divide-slate-200">
                              {subTps.map((t) => {
                                const outText = condenseForEraporTp(t.description);
                                return (
                                  <div key={t.id} className="p-2.5 space-y-1 text-[11px]">
                                    <div className="flex items-center justify-between font-mono text-slate-600">
                                      <span>Semester {t.target_semester}</span>
                                      <span className="font-bold text-emerald-700">
                                        {outText.length}/100 karakter
                                      </span>
                                    </div>
                                    <div className="text-slate-900">{outText}</div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-xs min-w-[620px]">
                  <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
                    <tr>
                      <th className="px-3 py-2.5 text-left w-10">No</th>
                      <th className="px-3 py-2.5 text-left">Mata Pelajaran</th>
                      <th className="px-3 py-2.5 text-left w-32 bg-wan-mist">Kode Dapodik</th>
                      <th className="px-3 py-2.5 text-center w-28">Status TP</th>
                      <th className="px-3 py-2.5 text-right w-56">Aksi Unduh Langsung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {subjects.map((sub, idx) => {
                      const subTps = tpsBySubject.get(sub.id) ?? [];
                      const isPreview = previewTpSubjectId === sub.id;
                      const dapCode = inferDapodikSubjectCode(sub);
                      return (
                        <Fragment key={sub.id}>
                          <tr
                            className={`transition-colors ${
                              isPreview
                                ? "bg-[#CCFBF1]"
                                : "even:bg-slate-50 hover:bg-wan-mist"
                            }`}
                          >
                            <td className="px-3 py-2 font-mono font-semibold text-slate-700">{idx + 1}</td>
                            <td className="px-3 py-2 font-semibold text-slate-900">
                              {sub.name}{" "}
                              <span className="font-mono text-[11px] text-slate-500">({sub.code})</span>
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold text-[#0F766E] bg-wan-mist">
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
                                    className={`h-8 inline-flex items-center gap-1 rounded-md border px-2.5 font-semibold ${
                                      isPreview
                                        ? "border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16]"
                                        : "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                                    }`}
                                  >
                                    {isPreview ? "Tutup" : "Pratinjau"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadTpForSubject(sub)}
                                    className="h-8 inline-flex items-center gap-1 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold shadow-2xs"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Unduh f_tp.xlsx</span>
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

                          {isPreview && subTps.length > 0 && (
                            <tr className="bg-wan-mist">
                              <td colSpan={5} className="px-3 py-2.5 border-t border-wan-line">
                                <div className="rounded-lg border border-wan-line bg-white overflow-hidden shadow-2xs">
                                  <div className="px-3 py-2 bg-[#CCFBF1] border-b border-[#0F766E] flex items-center justify-between text-xs">
                                    <span className="font-bold text-[#0A0E16]">
                                      Pratinjau Teks Ekspor TP · {sub.name} ({subTps.length} TP)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setPreviewTpSubjectId(null)}
                                      className="text-[#0F766E] hover:underline font-bold"
                                    >
                                      Tutup Pratinjau
                                    </button>
                                  </div>
                                  <table className="w-full text-xs">
                                    <thead className="bg-slate-100 text-slate-800 border-b border-slate-300">
                                      <tr>
                                        <th className="px-2.5 py-1.5 text-left w-10">No</th>
                                        <th className="px-2.5 py-1.5 text-center w-14">Semester</th>
                                        <th className="px-2.5 py-1.5 text-left">
                                          Teks TP (Otomatis ≤ 100 Karakter)
                                        </th>
                                        <th className="px-2.5 py-1.5 text-right w-20">Panjang</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200">
                                      {subTps.map((tp, i) => {
                                        const outText = condenseForEraporTp(tp.description);
                                        return (
                                          <tr key={tp.id} className="even:bg-slate-100">
                                            <td className="px-2.5 py-1.5 font-mono">{i + 1}</td>
                                            <td className="px-2.5 py-1.5 text-center font-mono">
                                              {tp.target_semester}
                                            </td>
                                            <td className="px-2.5 py-1.5 text-slate-900">
                                              {outText}
                                            </td>
                                            <td className="px-2.5 py-1.5 text-right font-mono text-emerald-700 font-semibold">
                                              {outText.length}/100
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* BAGIAN 2: SUNTIK FORMAT NILAI RAPOR */}
      <section
        id="erapor-sec-nilai"
        className="bg-white rounded-lg border border-wan-line shadow-xs overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              2. Format Nilai Rapor (f_nilai_*.xlsx)
            </span>
            {activeNilaiTemplate ? (
              <span className="rounded-md bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 text-[11px] font-bold">
                {nilaiTemplates.length} File Dimuat · {validCount} Valid · {invalidCount} Perlu Cek
              </span>
            ) : (
              <span className="rounded-md bg-white border border-wan-line text-slate-700 px-2 py-0.5 text-[11px] font-semibold">
                Bisa pilih 1 atau banyak file f_nilai_*.xlsx sekaligus
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {nilaiTemplates.length > 0 && (
              <button
                type="button"
                disabled={zipBusy !== null}
                onClick={handleDownloadAllNilaiZip}
                className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-2xs disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
              >
                <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
                <span>
                  {zipBusy === "nilai"
                    ? "Membuat ZIP..."
                    : `Unduh Nilai (.zip)`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleSection("nilai")}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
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
        </div>

        {openSections.nilai && (
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-end gap-2.5">
                <div className="w-full sm:w-auto">
                  <label className="block font-bold text-slate-900 mb-1">
                    1. Mata Pelajaran Sumber Nilai
                  </label>
                  <select
                    value={activeNilaiTemplate?.matchedSubjectId || nilaiSubjectId}
                    onChange={(e) => handleRemapActiveTemplateSubject(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-semibold w-full sm:min-w-[240px]"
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
                    2. Unggah 1 atau Banyak Template f_nilai_*.xlsx
                  </label>
                  <label className="h-9 inline-flex items-center gap-2 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3.5 font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span>
                      {nilaiTemplates.length > 0
                        ? `${nilaiTemplates.length} template dipilih (Ganti / Tambah)`
                        : "Pilih File f_nilai_*.xlsx (Bisa Multi-File)"}
                    </span>
                    <input
                      type="file"
                      accept=".xlsx"
                      multiple
                      onChange={handlePickNilaiTemplates}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {activeNilaiTemplate && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadInjectedNilai}
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 font-bold shadow-xs"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh .xlsx Aktif</span>
                  </button>
                  <button
                    type="button"
                    disabled={zipBusy !== null}
                    onClick={handleDownloadAllNilaiZip}
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3.5 font-bold shadow-xs disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                  >
                    <Archive className="w-4 h-4 text-[#2DD4BF]" />
                    <span>Unduh ZIP ({nilaiTemplates.length})</span>
                  </button>
                </div>
              )}
            </div>

            {nilaiTemplates.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-slate-700">Template Dimuat:</span>
                {nilaiTemplates.map((tpl) => {
                  const isAct = tpl.id === activeNilaiTemplate?.id;
                  const subName =
                    subjects.find((s) => s.id === tpl.matchedSubjectId)?.short_name ||
                    tpl.fileName;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setActiveNilaiTplId(tpl.id)}
                      className={`rounded-md border px-2.5 py-1 font-semibold ${
                        isAct
                          ? "bg-[#0A0E16] border-[#0A0E16] text-white"
                          : "bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200"
                      }`}
                    >
                      {subName} ({tpl.fileName})
                    </button>
                  );
                })}
              </div>
            )}

            {!activeNilaiTemplate ? (
              <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2.5 text-xs text-slate-800">
                <strong>Tujuan Unggah (/import_nilai):</strong> Unggah satu atau beberapa file kosong <strong>f_nilai_*.xlsx</strong> dari menu
                Import Nilai Rapor E-Raport SD Dapodik. Setiap file dicocokkan menggunakan Kode Dapodik &amp; NISN/NIS siswa (UUID Dapodik tetap utuh) lalu siap diunduh per file atau dalam satu <strong>ZIP</strong>.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 border border-slate-300 px-3.5 py-2 text-xs">
                  <span>
                    Siswa template: <strong>{activeRows.length}</strong>
                  </span>
                  <span className="text-emerald-800 font-bold">
                    Valid: <strong>{validCount}</strong>
                  </span>
                  {invalidCount > 0 && (
                    <span className="text-rose-700 font-bold">
                      Tidak Valid: <strong>{invalidCount}</strong> (klik sel T/R untuk melengkapi)
                    </span>
                  )}
                  <span className="text-slate-600 sm:ml-auto font-mono text-[11px]">
                    Klik sel T/R untuk ubah langsung (T = Optimal · R = Perlu Peningkatan)
                  </span>
                </div>

                <div className="overflow-x-auto border border-slate-300 rounded-lg">
                  <table className="w-full text-xs min-w-[680px]">
                    <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
                      <tr>
                        <th className="px-2.5 py-2 text-left w-10">No</th>
                        <th className="px-2.5 py-2 text-left w-28">NISN</th>
                        <th className="px-2.5 py-2 text-left min-w-[160px]">Nama (E-Raport SD)</th>
                        <th className="px-2.5 py-2 text-center w-20">Cocok</th>
                        <th className="px-2.5 py-2 text-center w-20 bg-[#CCFBF1] text-[#0A0E16]">Nilai</th>
                        {activeNilaiTemplate.parsed.tpColumns.map((col) => (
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
                    <tbody className="divide-y divide-slate-200">
                      {activeRows.map((r, idx) => (
                        <tr key={r.rowIndex} className="even:bg-slate-100 hover:bg-wan-mist">
                          <td className="px-2.5 py-1.5 font-mono">{r.no}</td>
                          <td className="px-2.5 py-1.5 font-mono text-slate-600">{r.nisn}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-slate-900">
                            {r.eraporName}
                          </td>
                          <td className="px-2.5 py-1.5 text-center">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                r.matchedBy === "NISN"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : r.matchedBy === "NAMA"
                                  ? "bg-[#CCFBF1] text-[#0F766E]"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {r.matchedBy}
                            </span>
                          </td>
                          <td className={`px-2.5 py-1.5 text-center ${r.score === null ? "bg-rose-100" : ""}`}>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={r.score ?? ""}
                              onChange={(e) => updateMatchedNilaiScore(idx, e.target.value)}
                              className={`w-16 h-8 rounded border text-center font-mono font-bold ${r.score === null ? "border-rose-400 bg-rose-50 text-rose-900" : "border-slate-300 bg-white"}`}
                            />
                          </td>
                          {activeNilaiTemplate.parsed.tpColumns.map((col) => {
                            const flag = r.tpStatuses[col.colIndex] ?? "";
                            return (
                              <td key={col.colIndex} className="px-1.5 py-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => cycleTpStatus(idx, col.colIndex)}
                                  className={`w-9 h-8 rounded border font-mono font-bold text-xs ${
                                    flag === "T"
                                      ? "bg-emerald-100 border-emerald-500 text-emerald-950"
                                      : flag === "R"
                                      ? "bg-amber-100 border-amber-500 text-amber-950"
                                      : "bg-rose-50 border-rose-300 text-rose-400"
                                  }`}
                                >
                                  {flag || "-"}
                                </button>
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-1.5 text-center font-semibold">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                r.validStatus === "Valid"
                                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                                  : r.validStatus === "Tidak Valid"
                                  ? "bg-rose-100 text-rose-900 border border-rose-300"
                                  : "bg-slate-100 text-slate-600"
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

      {/* BAGIAN 3: FORMAT EKSTRAKURIKULER */}
      <section
        id="erapor-sec-ekskul"
        className="bg-white rounded-lg border border-wan-line shadow-xs overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Award className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              3. Format Ekstrakurikuler (f_nilai_ekskulwalas_*.xlsx)
            </span>
            <span className="rounded-md bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 text-[11px] font-bold">
              {ekskulRows.length} Data Ekstrakurikuler Tersimpan
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={(ekskulRows.length === 0 && !ekskulBuf) || zipBusy !== null}
              onClick={handleDownloadEkskulZip}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-2xs disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              <span>{zipBusy === "ekskul" ? "Membuat ZIP..." : "Unduh Ekstrakurikuler (.zip)"}</span>
            </button>
            <button
              type="button"
              onClick={() => toggleSection("ekskul")}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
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
        </div>

        {openSections.ekskul && (
          <div className="p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <label className="h-9 inline-flex items-center gap-2 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3.5 font-semibold cursor-pointer">
                <FileSpreadsheet className="w-4 h-4 text-[#0F766E]" />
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

              <div className="flex flex-wrap items-center gap-2">
                {ekskulBuf && (
                  <button
                    type="button"
                    onClick={handleDownloadEkskul}
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold shadow-xs"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh File Ekstrakurikuler (.xlsx)</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={(ekskulRows.length === 0 && !ekskulBuf) || zipBusy !== null}
                  onClick={handleDownloadEkskulZip}
                  className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3.5 font-bold shadow-xs disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                >
                  <Archive className="w-4 h-4 text-[#2DD4BF]" />
                  <span>Unduh Ekstrakurikuler (.zip)</span>
                </button>
              </div>
            </div>

            {!ekskulBuf ? (
              <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2.5 text-xs text-slate-800">
                <strong>Tujuan Unggah (/import_ekskul):</strong> Unggah template <strong>f_nilai_ekskulwalas_*.xlsx</strong> dari E-Raport SD Dapodik
                untuk diisi otomatis tanpa merusak struktur UUID, atau klik <strong>Unduh Ekstrakurikuler (.zip)</strong> untuk
                mengunduh rekap Excel ekstrakurikuler kelas Anda.
              </div>
            ) : matchedEkskulRows.length === 0 ? (
              <EmptyStateBanner
                title="Template Ekstrakurikuler Tidak Memiliki Baris Peserta"
                description="Pada E-Raport SD Dapodik sekolah Anda, jumlah Ekstrakurikuler / Peserta Ekstrakurikuler masih 0. Tambahkan peserta ekstrakurikuler di e-Rapor terlebih dahulu."
              />
            ) : (
              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-xs min-w-[540px]">
                  <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
                    <tr>
                      <th className="px-3 py-2 text-left w-10">No</th>
                      <th className="px-3 py-2 text-left">Nama Siswa</th>
                      <th className="px-3 py-2 text-left">Ekstrakurikuler</th>
                      <th className="px-3 py-2 text-left">Nilai / Predikat</th>
                      <th className="px-3 py-2 text-left">Deskripsi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {matchedEkskulRows.map((r) => (
                      <tr key={r.rowIndex} className="even:bg-slate-50">
                        <td className="px-3 py-1.5 font-mono">{r.no}</td>
                        <td className="px-3 py-1.5 font-semibold text-slate-900">{r.studentName}</td>
                        <td className="px-3 py-1.5">{r.ekskulName}</td>
                        <td className="px-3 py-1.5 font-bold text-[#0F766E]">
                          {r.predicate || "-"}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">{r.description || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* BAGIAN 4: SALIN & UNDUH ZIP ABSENSI & CATATAN WALI KELAS */}
      <section
        id="erapor-sec-absensi"
        className="bg-white rounded-lg border border-wan-line shadow-xs overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              4. Absensi &amp; Catatan Wali Kelas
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
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={attRows.length === 0 || zipBusy !== null}
              onClick={handleDownloadAttendanceZip}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-2xs disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              <span>{zipBusy === "absensi" ? "Membuat ZIP..." : "Unduh Absensi (.zip)"}</span>
            </button>
            <button
              type="button"
              onClick={() => toggleSection("absensi")}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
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
        </div>

        {openSections.absensi && (
          <div className="p-3.5 sm:p-4 space-y-3">
            {attRows.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  Salin per baris ke <code>/input_absensi</code> &amp;{" "}
                  <code>/input_catatan_wali</code> atau unduh arsip Excel + TXT sekaligus.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadAttendanceExcel}
                    className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    disabled={zipBusy !== null}
                    onClick={handleDownloadAttendanceZip}
                    className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                  >
                    <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
                    <span>Unduh Absensi (.zip)</span>
                  </button>
                </div>
              </div>
            )}

            {attRows.length === 0 ? (
              <EmptyStateBanner
                title="Belum Ada Data Kehadiran & Catatan"
                description="Lengkapi data pada menu Kehadiran & Catatan agar siap disalin atau diunduh sebagai ZIP."
                actionLabel="Buka Kehadiran & Catatan"
                targetPage="kehadiran"
                onNavigate={onNavigate}
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-200 border border-slate-300 rounded-lg overflow-hidden">
                  {attRows.map((r, i) => {
                    const noteText =
                      r.teacher_note || "Pertahankan semangat belajar dan kedisiplinan.";
                    const isCopied = copiedId === r.student_enrollment_id;
                    return (
                      <div key={`ma-${r.student_enrollment_id}`} className="p-3.5 space-y-2 text-xs bg-white">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-sm text-slate-900">
                            {r.attendance_number ?? i + 1}. {r.student_name}
                          </div>
                          <div className="shrink-0 font-mono text-[10px] rounded bg-wan-mist border border-wan-line px-2 py-0.5 text-slate-700">
                            S:{r.sick_days} · I:{r.permission_days} · A:{r.absent_days}
                          </div>
                        </div>
                        <p className="text-slate-700 leading-relaxed">{noteText}</p>
                        <button
                          type="button"
                          onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                          className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-wan-mist hover:bg-slate-200 px-3 font-semibold text-slate-800"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Catatan Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Salin Catatan Wali Kelas</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-xs min-w-[600px]">
                  <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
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
                  <tbody className="divide-y divide-slate-200">
                    {attRows.map((r, i) => {
                      const noteText =
                        r.teacher_note || "Pertahankan semangat belajar dan kedisiplinan.";
                      const isCopied = copiedId === r.student_enrollment_id;
                      return (
                        <tr key={r.student_enrollment_id} className="even:bg-slate-50">
                          <td className="px-3 py-1.5 font-mono">{r.attendance_number ?? i + 1}</td>
                          <td className="px-3 py-1.5 font-semibold text-slate-900">
                            {r.student_name}
                          </td>
                          <td className="px-3 py-1.5 text-center font-mono">{r.sick_days}</td>
                          <td className="px-3 py-1.5 text-center font-mono">{r.permission_days}</td>
                          <td className="px-3 py-1.5 text-center font-mono">{r.absent_days}</td>
                          <td className="px-3 py-1.5 text-slate-700">{noteText}</td>
                          <td className="px-3 py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                              className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-800"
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
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
