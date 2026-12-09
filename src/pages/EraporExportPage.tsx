import { ChangeEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Compass,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileUp,
  GraduationCap,
  Info,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { api, triggerExcelDownload } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar } from "../components/LoadingScreen";
import type {
  AcademicYear,
  AttendanceAndNoteRow,
  ClassGroup,
  GradeLevel,
  P5AssessmentRow,
  P5Project,
  PageId,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";
import {
  buildEraporEkskulExcelFallback,
  buildEraporNilaiExcel,
  buildEraporTpExcel,
  buildSyntheticParsedNilaiTemplate,
  condenseForEraporTp,
  evaluateEraporValidation,
  inferDapodikSubjectCode,
  matchAndFillEraporNilai,
  parseEraporNilaiTemplate,
  previewAndInjectEraporEkskul,
  type MatchedEraporEkskulRow,
  type MatchedEraporNilaiRow,
  type ParsedEraporNilaiTemplate,
} from "../utils/eraporSdBridge";
import {
  checkTemplateSubjectMatch,
  inferCoreSubjectKey,
  isCompatibleSubjectKeys,
} from "../utils/eraporSyncProtections";
import {
  loadCachedExportTemplates,
  saveCachedEkskulTemplate,
  saveCachedNilaiTemplates,
  saveCachedTpTemplates,
} from "../utils/eraporTemplateCache";
import {
  buildAttendanceNotesPlainText,
  buildKokurikulerNotesPlainText,
  downloadEntriesAsZip,
  type ZipEntryInput,
} from "../utils/eraporZipExport";

type SectionKey = "tp" | "nilai" | "ekskul" | "absensi" | "kokurikuler";

const STEP_ORDER: SectionKey[] = ["tp", "nilai", "ekskul", "absensi", "kokurikuler"];

interface StepGuideMeta {
  stepNumber: number;
  title: string;
  dapodikMenu: string;
  dapodikPath: string;
  prerequisite?: string;
  steps: { label: string; detail: string }[];
  warningNote: string;
}

const STEP_GUIDES: Record<SectionKey, StepGuideMeta> = {
  tp: {
    stepNumber: 1,
    title: "Tujuan Pembelajaran (TP)",
    dapodikMenu: "Tujuan Pembelajaran → Import TP",
    dapodikPath: "/tujuan_pembelajaran",
    steps: [
      {
        label: "1. Cek TP",
        detail: "Pastikan setiap mapel sudah memiliki TP (maksimal 100 TP/mapel, ≤100 karakter).",
      },
      {
        label: "2. Unduh Excel",
        detail: "Klik Unduh f_tp.xlsx per mapel atau Unduh TP (.zip) untuk semua mapel sekaligus.",
      },
      {
        label: "3. Unggah ke Dapodik",
        detail: "Di E-Raport Dapodik buka Tujuan Pembelajaran → Import TP → pilih f_tp__*.xlsx → Import.",
      },
      {
        label: "4. Wajib Pertama",
        detail: "Selesaikan semua mapel di sini terlebih dahulu sebelum mengunduh template Nilai.",
      },
    ],
    warningNote:
      "Urutan wajib: TP harus masuk ke E-Raport Dapodik terlebih dahulu agar kolom & UUID TP muncul saat Anda mengunduh format nilai di Langkah 2.",
  },
  nilai: {
    stepNumber: 2,
    title: "Nilai Rapor Intrakurikuler",
    dapodikMenu: "Input Nilai Rapor → Import Nilai Rapor",
    dapodikPath: "/import_nil_rapor",
    prerequisite: "TP pada Langkah 1 sudah di-import ke E-Raport Dapodik",
    steps: [
      {
        label: "1. Unduh Format Dapodik",
        detail:
          "Di E-Raport Dapodik buka Import Nilai Rapor → pilih Kelas & Mapel → klik Download Format Nilai Kelas ini.",
      },
      {
        label: "2. Muat Sekali di Sini",
        detail:
          "Klik Muat Template f_nilai_*.xlsx (bisa pilih semua mapel sekaligus). Template tersimpan otomatis di browser!",
      },
      {
        label: "3. Cek Validasi",
        detail:
          "Pastikan kolom Validasi bernilai Valid (nilai <100 wajib ada minimal 1 T dan 1 R; nilai 100 tidak boleh ada R).",
      },
      {
        label: "4. Unduh & Upload",
        detail:
          "Klik Unduh f_nilai.xlsx (atau Unduh Nilai .zip), lalu unggah kembali di menu Import Nilai Rapor E-Raport Dapodik.",
      },
    ],
    warningNote:
      "File yang memakai Template UUID Asli terjamin membawa ID rombel, ID siswa, dan ID TP milik server E-Raport Dapodik sekolah Anda. Jika kolom masih berstatus Format Tanpa UUID, muat template kosongnya 1 kali dari Dapodik.",
  },
  ekskul: {
    stepNumber: 3,
    title: "Nilai Ekstrakurikuler",
    dapodikMenu: "Menu Wali Kelas → Input Kelengkapan → Input Nilai Ekskul",
    dapodikPath: "/input_nilai_ekskulwalas",
    steps: [
      {
        label: "1. Cek Peserta Dapodik",
        detail:
          "Pastikan nama ekskul dan peserta ekskul sudah didaftarkan di E-Raport Dapodik (bukan 0 peserta).",
      },
      {
        label: "2. Unduh Format Nilai",
        detail:
          "Di /input_nilai_ekskulwalas E-Raport Dapodik klik Format Nilai untuk mengunduh f_nilai_ekskulwalas_*.xlsx.",
      },
      {
        label: "3. Muat & Unduh Hasil",
        detail:
          "Unggah template tersebut sekali di sini (otomatis tersimpan), lalu klik Unduh f_nilai_ekskulwalas (.xlsx).",
      },
      {
        label: "4. Import di Dapodik",
        detail:
          "Kembali ke /input_nilai_ekskulwalas di E-Raport Dapodik → Pilih File Nilai → klik Import Nilai.",
      },
    ],
    warningNote:
      "Jika jumlah peserta ekskul di E-Raport Dapodik masih 0, file template kosong tidak memiliki baris siswa sehingga import belum dapat memproses nilai.",
  },
  absensi: {
    stepNumber: 4,
    title: "Absensi & Catatan Wali Kelas",
    dapodikMenu: "Menu Wali Kelas → Input Kehadiran & Input Catatan Walas",
    dapodikPath: "/input_absensi & /input_catatan_wali",
    steps: [
      {
        label: "1. Tanpa Excel",
        detail:
          "E-Raport Dapodik tidak menyediakan import Excel untuk Absensi & Catatan Wali Kelas.",
      },
      {
        label: "2. Buka Menu Dapodik",
        detail: "Buka /input_absensi lalu /input_catatan_wali pada kelas aktif Anda di E-Raport Dapodik.",
      },
      {
        label: "3. Salin 1-Klik",
        detail:
          "Gunakan tombol Salin S/I/A, klik angka Sakit/Izin/Alpa, atau Salin Catatan pada tiap baris di bawah.",
      },
      {
        label: "4. Simpan Data",
        detail: "Setelah ditempel pada form E-Raport Dapodik, jangan lupa klik Simpan Data.",
      },
    ],
    warningNote:
      "Pastikan urutan siswa di E-Raport Dapodik sudah cocok sebelum menempelkan data agar catatan tidak tertukar.",
  },
  kokurikuler: {
    stepNumber: 5,
    title: "Kokurikuler SD (8 Dimensi)",
    dapodikMenu: "Nilai Kokurikuler → Input Nilai & Deskripsi Kokurikuler",
    dapodikPath: "/input_nilkokurikuler & /input_deskripsikokurikuler",
    steps: [
      {
        label: "1. Siapkan Kegiatan",
        detail: "Pastikan kegiatan & dimensi kokurikuler sudah dibuat di E-Raport Dapodik.",
      },
      {
        label: "2. Input Rubrik",
        detail: "Cocokkan capaian (MB / SB / BSH / SAB) pada tabel di bawah ke menu Input Nilai Kokurikuler.",
      },
      {
        label: "3. Salin Deskripsi",
        detail:
          "Klik tombol Salin per siswa (atau Salin Semua) lalu tempel ke menu Deskripsi Kokurikuler di Dapodik.",
      },
      {
        label: "4. Finalisasi",
        detail: "Klik Simpan di E-Raport Dapodik, lalu tandai langkah ini selesai!",
      },
    ],
    warningNote:
      "Menu Kokurikuler di sini menggunakan mode Salin (Copas) agar langsung siap tempel tanpa risiko salah format Excel.",
  },
};

function loadCompletedStepsStorage(academicYearId: string, classId: string): Record<SectionKey, boolean> {
  const empty: Record<SectionKey, boolean> = {
    tp: false,
    nilai: false,
    ekskul: false,
    absensi: false,
    kokurikuler: false,
  };
  if (!academicYearId || !classId || typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(`eraport_export_steps_v1_${academicYearId}_${classId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<SectionKey, boolean>>;
    return {
      tp: Boolean(parsed.tp),
      nilai: Boolean(parsed.nilai),
      ekskul: Boolean(parsed.ekskul),
      absensi: Boolean(parsed.absensi),
      kokurikuler: Boolean(parsed.kokurikuler),
    };
  } catch {
    return empty;
  }
}

function saveCompletedStepsStorage(
  academicYearId: string,
  classId: string,
  steps: Record<SectionKey, boolean>
): void {
  if (!academicYearId || !classId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `eraport_export_steps_v1_${academicYearId}_${classId}`,
      JSON.stringify(steps)
    );
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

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
  subjects: Subject[]
): string {
  if (parsed.dapodikSubjectCode) {
    const byDapodik = subjects.find(
      (s) => inferDapodikSubjectCode(s) === parsed.dapodikSubjectCode
    );
    if (byDapodik) return byDapodik.id;
  }
  const haystack = `${parsed.title} ${fileName}`.toLowerCase();

  // Cek spesifik agama & cabang seni terlebih dahulu agar tidak salah mapel
  const byName = subjects.find((s) => {
    const n = s.name.toLowerCase();
    const c = s.code.toLowerCase();
    if (haystack.includes(n)) return true;
    const codeWord = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (c.length >= 2 && codeWord.test(haystack)) return true;
    return (
      (c === "bind" && haystack.includes("indonesia")) ||
      (c === "bing" && haystack.includes("inggris")) ||
      (c === "mtk" && haystack.includes("matematika")) ||
      (c === "ppkn" && haystack.includes("pancasila")) ||
      (c === "ipas" && (haystack.includes("ipas") || haystack.includes("alam dan sosial"))) ||
      (c === "pai" && /agama\s+islam|\bpai\b|\bpabp\b/i.test(haystack)) ||
      (c === "pak" && /agama\s+kristen|\bpak\b/i.test(haystack)) ||
      (c === "pakat" && /agama\s+katolik|\bpakat\b/i.test(haystack)) ||
      (c === "pah" && /agama\s+hindu|\bpah\b/i.test(haystack)) ||
      (c === "pab" && /agama\s+buddha|\bpab\b/i.test(haystack)) ||
      (c === "pakh" && /khonghucu|konghucu|\bpakh\b/i.test(haystack)) ||
      (c === "pjok" && (haystack.includes("jasmani") || haystack.includes("pjok") || haystack.includes("olahraga"))) ||
      (c === "sbd_musik" && haystack.includes("seni musik")) ||
      (c === "sbd_rupa" && haystack.includes("seni rupa")) ||
      (c === "sbd_tari" && haystack.includes("seni tari")) ||
      (c === "sbd_teater" && haystack.includes("seni teater")) ||
      (c === "sbd" && haystack.includes("seni")) ||
      (c === "kka" && (haystack.includes("koding") || haystack.includes("artifisial"))) ||
      (c === "mulok" && (haystack.includes("muatan lokal") || haystack.includes("mulok"))) ||
      (c === "pbp" && haystack.includes("projek"))
    );
  });
  if (byName) return byName.id;
  // Fallback kompatibel antar cabang Seni (SBD <-> SBD_RUPA/MUSIK/TARI/TEATER) selaras dengan checkTemplateSubjectMatch
  const tplCoreKey = inferCoreSubjectKey(haystack);
  if (tplCoreKey) {
    const byCompat = subjects.find((s) => {
      const subCoreKey = inferCoreSubjectKey(`${s.name} ${s.code}`);
      return Boolean(subCoreKey && isCompatibleSubjectKeys(tplCoreKey, subCoreKey));
    });
    if (byCompat) return byCompat.id;
  }
  // Kembalikan "" bila tidak cocok agar tidak diam-diam menyuntik nilai mapel yang salah!
  return "";
}

export function EraporExportPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
  onDirtyChange,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    tp: true,
    nilai: true,
    ekskul: true,
    absensi: true,
    kokurikuler: true,
  });
  const [activeStep, setActiveStep] = useState<SectionKey>("tp");
  const [viewMode, setViewMode] = useState<"guided" | "all">("guided");
  const [completedSteps, setCompletedSteps] = useState<Record<SectionKey, boolean>>(() =>
    loadCompletedStepsStorage(academicYearId, activeClass?.id ?? "")
  );

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [allTps, setAllTps] = useState<TujuanPembelajaran[]>([]);
  const [showAllSemTps, setShowAllSemTps] = useState(false);
  const [previewTpSubjectId, setPreviewTpSubjectId] = useState<string | null>(null);

  const [subjectGradesBySubId, setSubjectGradesBySubId] = useState<
    Record<string, SubjectGradeRow[]>
  >({});
  const [previewNilaiSubjectId, setPreviewNilaiSubjectId] = useState<string | null>(null);
  const [ekskulRows, setEkskulRows] = useState<StudentExtracurricularRow[]>([]);
  const [attRows, setAttRows] = useState<AttendanceAndNoteRow[]>([]);
  const [p5Projects, setP5Projects] = useState<P5Project[]>([]);
  const [p5AssessmentsByProject, setP5AssessmentsByProject] = useState<
    Record<string, P5AssessmentRow[]>
  >({});

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const [dlBusy, setDlBusy] = useState<string | null>(null);
  const [dlKey, setDlKey] = useState<string | null>(null);

  // TP Template state per-mata pelajaran (agar template 1 mapel tidak pernah merusak mapel lain)
  const [tpTemplateTargetSubId, setTpTemplateTargetSubId] = useState<string>("");
  const [tpTemplateBySubject, setTpTemplateBySubject] = useState<
    Record<string, { name: string; buffer: ArrayBuffer }>
  >({});

  // Nilai Template Multi-File State (disimpan otomatis di IndexedDB per kelas & semester)
  const [nilaiTemplates, setNilaiTemplates] = useState<LoadedNilaiTemplate[]>([]);
  const [syntheticEditsBySubId, setSyntheticEditsBySubId] = useState<
    Record<string, MatchedEraporNilaiRow[]>
  >({});
  const [isDirty, setIsDirty] = useState(false);
  const hydratedScopeRef = useRef<string>("");

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    setIsDirty(false);
  }, [academicYearId, activeClass?.id]);

  // Ekskul Template Injection state
  const [ekskulBuf, setEkskulBuf] = useState<ArrayBuffer | null>(null);
  const [ekskulFileName, setEkskulFileName] = useState<string>("");
  const [ekskulOverwriteMode, setEkskulOverwriteMode] = useState<"fill_empty" | "overwrite_all">(
    "fill_empty"
  );
  const [matchedEkskulRows, setMatchedEkskulRows] = useState<MatchedEraporEkskulRow[]>([]);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const classId = activeClass?.id ?? "";
  const classSlug = sanitizeFileSlug(activeClass?.name || "Kelas_SD");

  // Reset state memori saat pindah kelas/semester (kemudian dihidrasi ulang dari IndexedDB jika pernah disimpan)
  useEffect(() => {
    hydratedScopeRef.current = "";
    setTpTemplateBySubject({});
    setNilaiTemplates([]);
    setSyntheticEditsBySubId({});
    setPreviewNilaiSubjectId(null);
    setSubjectGradesBySubId({});
    setEkskulBuf(null);
    setEkskulFileName("");
    setMatchedEkskulRows([]);
    setCompletedSteps(loadCompletedStepsStorage(academicYearId, classId));
    setActiveStep("tp");
  }, [classId, academicYearId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.listSubjects(),
      api.listGradeLevels(),
      api.listTujuanPembelajaran(academicYearId, undefined, activeClass?.grade_level_id),
    ])
      .then(([sList, gList, tpList]) => {
        if (cancelled) return;
        setSubjects(sList);
        setGrades(gList);
        setAllTps(tpList);
        if (sList[0]) {
          setTpTemplateTargetSubId((prev) =>
            prev && sList.some((s) => s.id === prev) ? prev : sList[0].id
          );
        }
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [academicYearId, activeClass?.grade_level_id]);

  useEffect(() => {
    if (!classId) return;
    let cancelled = false;
    Promise.all([
      api.listStudentExtracurriculars(classId),
      api.listAttendanceAndNotes(classId, "AKHIR_SEMESTER"),
      api.listP5Projects(academicYearId, activeClass?.grade_level_id),
    ])
      .then(async ([eks, att, projs]) => {
        if (cancelled) return;
        setEkskulRows(eks);
        setAttRows(att);
        setP5Projects(projs);
        const assessMap: Record<string, P5AssessmentRow[]> = {};
        if (projs.length > 0) {
          const allAssess = await Promise.all(
            projs.map((p) => api.listP5Assessments(classId, p.id))
          );
          if (!cancelled) {
            projs.forEach((p, i) => {
              assessMap[p.id] = allAssess[i] ?? [];
            });
            setP5AssessmentsByProject(assessMap);
          }
        } else {
          setP5AssessmentsByProject({});
        }
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [classId, academicYearId, activeClass?.grade_level_id]);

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

  const nilaiTemplateBySubjectId = useMemo(() => {
    const map = new Map<string, LoadedNilaiTemplate>();
    for (const tpl of nilaiTemplates) {
      if (tpl.matchedSubjectId && !map.has(tpl.matchedSubjectId)) {
        map.set(tpl.matchedSubjectId, tpl);
      }
    }
    return map;
  }, [nilaiTemplates]);

  const unmappedNilaiTemplates = useMemo(
    () =>
      nilaiTemplates.filter((tpl) => {
        const sub = subjects.find((s) => s.id === tpl.matchedSubjectId);
        if (!sub) return true;
        return !checkTemplateSubjectMatch(tpl.parsed, sub).ok;
      }),
    [nilaiTemplates, subjects]
  );

  const syntheticNilaiBySubjectId = useMemo(() => {
    const map = new Map<
      string,
      { parsed: ParsedEraporNilaiTemplate; rows: MatchedEraporNilaiRow[] }
    >();
    const clsName = activeClass?.name || "Kelas";
    for (const sub of subjects) {
      const gradeRows = subjectGradesBySubId[sub.id] ?? [];
      if (gradeRows.length === 0) continue;
      const subTps = tpsBySubject.get(sub.id) ?? [];
      const parsed = buildSyntheticParsedNilaiTemplate({
        subject: sub,
        className: clsName,
        gradeNumber: activeGrade?.grade_number,
        semester: activeYear?.semester,
        gradeRows,
        tps: subTps,
      });
      const editedRows = syntheticEditsBySubId[sub.id];
      const rows =
        editedRows && editedRows.length === parsed.students.length
          ? editedRows
          : matchAndFillEraporNilai({
              parsed,
              gradeRows,
              tps: subTps,
            });
      map.set(sub.id, { parsed, rows });
    }
    return map;
  }, [
    subjects,
    subjectGradesBySubId,
    tpsBySubject,
    activeClass?.name,
    activeGrade?.grade_number,
    activeYear?.semester,
    syntheticEditsBySubId,
  ]);

  // Muat nilai per mapel + pulihkan cache template dari IndexedDB agar tinggal unduh langsung
  useEffect(() => {
    if (!classId || !academicYearId || subjects.length === 0) return;
    let cancelled = false;
    const scopeKey = `${academicYearId}::${classId}`;

    Promise.all([
      Promise.all(
        subjects.map(async (s) => ({
          id: s.id,
          rows: await api.listSubjectGrades(academicYearId, classId, s.id, "AKHIR_SEMESTER"),
        }))
      ),
      loadCachedExportTemplates(academicYearId, classId),
    ])
      .then(async ([gradeEntries, cached]) => {
        if (cancelled) return;
        const gradesMap: Record<string, SubjectGradeRow[]> = {};
        for (const entry of gradeEntries) {
          gradesMap[entry.id] = entry.rows;
        }
        setSubjectGradesBySubId(gradesMap);

        if (cached && hydratedScopeRef.current !== scopeKey) {
          hydratedScopeRef.current = scopeKey;

          const restoredTp: Record<string, { name: string; buffer: ArrayBuffer }> = {};
          for (const [subId, item] of Object.entries(cached.tpTemplates ?? {})) {
            if (item?.buffer) {
              restoredTp[subId] = { name: item.name, buffer: item.buffer };
            }
          }
          if (Object.keys(restoredTp).length > 0) {
            setTpTemplateBySubject(restoredTp);
          }

          const restoredNilai: LoadedNilaiTemplate[] = [];
          for (const item of cached.nilaiTemplates ?? []) {
            try {
              const parsed = await parseEraporNilaiTemplate(item.buffer);
              if (cancelled) return;
              const resolvedSubId =
                item.matchedSubjectId && subjects.some((s) => s.id === item.matchedSubjectId)
                  ? item.matchedSubjectId
                  : guessSubjectIdForParsedNilai(parsed, item.fileName, subjects);
              const gradeRows = resolvedSubId ? gradesMap[resolvedSubId] ?? [] : [];
              const subTps = resolvedSubId ? tpsBySubject.get(resolvedSubId) ?? [] : [];
              const matchedRows = matchAndFillEraporNilai({
                parsed,
                gradeRows,
                tps: subTps,
              });
              restoredNilai.push({
                id: item.id,
                fileName: item.fileName,
                buffer: item.buffer,
                parsed,
                matchedSubjectId: resolvedSubId,
                rows: matchedRows,
              });
            } catch {
              // Abaikan entri cache yang rusak
            }
          }
          if (!cancelled && restoredNilai.length > 0) {
            setNilaiTemplates(restoredNilai);
          }

          if (cached.ekskulTemplate?.buffer) {
            try {
              const mode = cached.ekskulTemplate.overwriteMode ?? "fill_empty";
              const res = await previewAndInjectEraporEkskul({
                templateBuffer: cached.ekskulTemplate.buffer,
                ekskulRows,
                writeFile: false,
                overwriteMode: mode,
              });
              if (!cancelled) {
                setEkskulBuf(cached.ekskulTemplate.buffer);
                setEkskulFileName(cached.ekskulTemplate.fileName);
                setEkskulOverwriteMode(mode);
                setMatchedEkskulRows(res.rows);
              }
            } catch {
              // Abaikan cache ekskul yang tidak valid
            }
          }
        } else {
          hydratedScopeRef.current = scopeKey;
        }
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });

    return () => {
      cancelled = true;
    };
  }, [academicYearId, classId, subjects]);

  // Sinkronkan pratinjau template nilai & ekskul jika TP/ekskul baru selesai dimuat (saat belum diedit manual)
  useEffect(() => {
    if (isDirty || nilaiTemplates.length === 0 || subjects.length === 0) return;
    setNilaiTemplates((prev) =>
      prev.map((tpl) => {
        const subId = tpl.matchedSubjectId;
        if (!subId) return tpl;
        const gradeRows = subjectGradesBySubId[subId] ?? [];
        const subTps = tpsBySubject.get(subId) ?? [];
        return {
          ...tpl,
          rows: matchAndFillEraporNilai({
            parsed: tpl.parsed,
            gradeRows,
            tps: subTps,
          }),
        };
      })
    );
  }, [tpsBySubject, subjectGradesBySubId]);

  useEffect(() => {
    if (!ekskulBuf) return;
    let cancelled = false;
    previewAndInjectEraporEkskul({
      templateBuffer: ekskulBuf,
      ekskulRows,
      writeFile: false,
      overwriteMode: ekskulOverwriteMode,
    })
      .then((res) => {
        if (!cancelled) setMatchedEkskulRows(res.rows);
      })
      .catch(() => {
        // Biarkan error ditangani saat upload/download
      });
    return () => {
      cancelled = true;
    };
  }, [ekskulRows, ekskulBuf, ekskulOverwriteMode]);

  function toggleSection(key: SectionKey) {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function setAllSections(open: boolean) {
    setOpenSections({
      tp: open,
      nilai: open,
      ekskul: open,
      absensi: open,
      kokurikuler: open,
    });
  }

  async function handlePickTpTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const targetSub = subjects.find((s) => s.id === tpTemplateTargetSubId);
    if (!targetSub) {
      setErr("Pilih mata pelajaran tujuan sebelum memuat template f_tp.xlsx.");
      return;
    }
    const buf = await file.arrayBuffer();
    const next = {
      ...tpTemplateBySubject,
      [targetSub.id]: { name: file.name, buffer: buf },
    };
    setTpTemplateBySubject(next);
    void saveCachedTpTemplates(academicYearId, classId, next);
    setMsg(
      `Template TP asli "${file.name}" dimuat & disimpan otomatis khusus untuk ${targetSub.name}.`
    );
    setErr(null);
  }

  function clearTpTemplateForSubject(subId: string) {
    setTpTemplateBySubject((prev) => {
      const next = { ...prev };
      delete next[subId];
      void saveCachedTpTemplates(academicYearId, classId, next);
      return next;
    });
  }

  async function handleDownloadTpForSubject(sub: Subject) {
    if (!activeGrade) return;
    setDlBusy(`Menyiapkan file TP ${sub.name}...`);
    setDlKey(`tp:${sub.id}`);
    const subTps = tpsBySubject.get(sub.id) ?? [];
    if (subTps.length === 0) {
      setDlBusy(null);
      setDlKey(null);
      return;
    }
    setErr(null);
    setMsg(null);
    try {
      const res = await api.downloadEraporTpExcel({
        subject: sub,
        tps: subTps,
        activeGrade,
        templateBuffer: tpTemplateBySubject[sub.id]?.buffer ?? null,
      });
      setMsg(
        `Berhasil mengunduh ${res.fileName} untuk ${sub.name} (${res.exportedCount} TP siap upload ke /tujuan_pembelajaran E-Raport Dapodik${
          res.truncatedCount > 0 ? `, ${res.truncatedCount} TP dipadatkan ≤100 karakter` : ""
        }${res.droppedCount > 0 ? `, ${res.droppedCount} TP melebihi batas baris template` : ""}).`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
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
        templateBuffer: tpTemplateBySubject[sub.id]?.buffer ?? null,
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
      const zipName = `TP_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} berisi ${entries.length} file f_tp_*.xlsx.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function processLoadedNilaiFiles(files: File[], fallbackSubject?: Subject) {
    if (files.length === 0 || !classId) return;
    setErr(null);
    setMsg(null);
    setDlBusy(`Membaca ${files.length} template nilai (.xlsx)...`);
    try {
      const loadedList: LoadedNilaiTemplate[] = [];
      let unmatchedSubCount = 0;
      for (const file of files) {
        const buf = await file.arrayBuffer();
        const parsed = await parseEraporNilaiTemplate(buf);
        let matchedSubId = guessSubjectIdForParsedNilai(parsed, file.name, subjects);
        if (!matchedSubId && fallbackSubject) {
          const check = checkTemplateSubjectMatch(parsed, fallbackSubject);
          if (check.ok) {
            matchedSubId = fallbackSubject.id;
          }
        }
        if (!matchedSubId) unmatchedSubCount++;
        const gradeRows = matchedSubId
          ? subjectGradesBySubId[matchedSubId] ??
            (await api.listSubjectGrades(academicYearId, classId, matchedSubId, "AKHIR_SEMESTER"))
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

      const nextMerged = [...nilaiTemplates];
      for (const item of loadedList) {
        const existingIdx = nextMerged.findIndex(
          (m) =>
            (item.matchedSubjectId && m.matchedSubjectId === item.matchedSubjectId) ||
            m.fileName.toLowerCase() === item.fileName.toLowerCase()
        );
        if (existingIdx >= 0) {
          nextMerged[existingIdx] = item;
        } else {
          nextMerged.push(item);
        }
      }
      setNilaiTemplates(nextMerged);
      void saveCachedNilaiTemplates(academicYearId, classId, nextMerged);

      if (loadedList[0]?.matchedSubjectId) {
        setPreviewNilaiSubjectId(loadedList[0].matchedSubjectId);
      }
      if (unmatchedSubCount > 0) {
        setErr(
          `${unmatchedSubCount} file template tidak dapat ditebak mapelnya secara otomatis. Pilih mata pelajaran yang sesuai pada bagian pemetaan sebelum mengunduh.`
        );
      } else {
        setMsg(
          `${loadedList.length} template f_nilai_*.xlsx terbaca, dicocokkan dengan nilai terbaru, dan disimpan otomatis di browser (tidak perlu unggah ulang).`
        );
      }
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    } finally {
      setDlBusy(null);
    }
  }

  async function handlePickNilaiTemplates(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    await processLoadedNilaiFiles(files);
  }

  async function handlePickNilaiTemplateForSubject(
    targetSub: Subject,
    e: ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    await processLoadedNilaiFiles(files, targetSub);
  }

  function handleRemoveNilaiTemplate(tplId: string) {
    setNilaiTemplates((prev) => {
      const next = prev.filter((t) => t.id !== tplId);
      void saveCachedNilaiTemplates(academicYearId, classId, next);
      return next;
    });
  }

  function handleClearAllNilaiTemplates() {
    setNilaiTemplates([]);
    setSyntheticEditsBySubId({});
    setPreviewNilaiSubjectId(null);
    setIsDirty(false);
    void saveCachedNilaiTemplates(academicYearId, classId, []);
    setMsg("Seluruh template f_nilai_*.xlsx tersimpan untuk kelas ini telah dibersihkan.");
  }

  async function handleRemapTemplateSubject(tplId: string, nextSubId: string) {
    const targetTpl = nilaiTemplates.find((t) => t.id === tplId);
    if (!targetTpl || !classId) return;
    setErr(null);
    try {
      const gradeRows = nextSubId
        ? subjectGradesBySubId[nextSubId] ??
          (await api.listSubjectGrades(academicYearId, classId, nextSubId, "AKHIR_SEMESTER"))
        : [];
      const subTps = nextSubId ? tpsBySubject.get(nextSubId) ?? [] : [];
      const rematched = matchAndFillEraporNilai({
        parsed: targetTpl.parsed,
        gradeRows,
        tps: subTps,
      });
      const nextList = nilaiTemplates.map((t) =>
        t.id === tplId ? { ...t, matchedSubjectId: nextSubId, rows: rematched } : t
      );
      setNilaiTemplates(nextList);
      void saveCachedNilaiTemplates(academicYearId, classId, nextList);
      if (nextSubId) setPreviewNilaiSubjectId(nextSubId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  function updateMatchedNilaiScore(
    subId: string,
    tplId: string | null,
    idx: number,
    nextScoreStr: string
  ) {
    let score: number | null = null;
    if (nextScoreStr.trim() !== "") {
      const parsedNum = Number(nextScoreStr.replace(",", "."));
      if (!Number.isFinite(parsedNum)) return;
      score = Math.max(0, Math.min(100, Math.round(parsedNum)));
    }
    setIsDirty(true);
    const applyRowScore = (rows: MatchedEraporNilaiRow[], tpCount: number) =>
      rows.map((r, i) => {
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
          validStatus: evaluateEraporValidation(score, nextStatuses, tpCount),
        };
      });

    if (tplId) {
      setNilaiTemplates((prev) =>
        prev.map((tpl) =>
          tpl.id === tplId
            ? { ...tpl, rows: applyRowScore(tpl.rows, tpl.parsed.tpColumns.length) }
            : tpl
        )
      );
    } else {
      const syn = syntheticNilaiBySubjectId.get(subId);
      if (!syn) return;
      setSyntheticEditsBySubId((prev) => ({
        ...prev,
        [subId]: applyRowScore(syn.rows, syn.parsed.tpColumns.length),
      }));
    }
  }

  function cycleTpStatus(
    subId: string,
    tplId: string | null,
    idx: number,
    colIndex: number
  ) {
    setIsDirty(true);
    const applyTpFlag = (rows: MatchedEraporNilaiRow[], tpCount: number) =>
      rows.map((r, i) => {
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
          validStatus: evaluateEraporValidation(r.score, nextStatuses, tpCount),
        };
      });

    if (tplId) {
      setNilaiTemplates((prev) =>
        prev.map((tpl) =>
          tpl.id === tplId
            ? { ...tpl, rows: applyTpFlag(tpl.rows, tpl.parsed.tpColumns.length) }
            : tpl
        )
      );
    } else {
      const syn = syntheticNilaiBySubjectId.get(subId);
      if (!syn) return;
      setSyntheticEditsBySubId((prev) => ({
        ...prev,
        [subId]: applyTpFlag(syn.rows, syn.parsed.tpColumns.length),
      }));
    }
  }

  async function handleDownloadNilaiForSubject(sub: Subject) {
    const tpl = nilaiTemplateBySubjectId.get(sub.id) ?? null;
    const validTpl =
      tpl && checkTemplateSubjectMatch(tpl.parsed, sub).ok ? tpl : null;
    const syn = syntheticNilaiBySubjectId.get(sub.id) ?? null;
    if (!validTpl && !syn) return;

    setErr(null);
    setMsg(null);
    setDlBusy(`Menyiapkan f_nilai ${sub.name}...`);
    setDlKey(`nilai:${sub.id}`);
    try {
      const built = await buildEraporNilaiExcel({
        subject: sub,
        className: activeClass?.name || "Kelas",
        parsed: validTpl ? validTpl.parsed : syn!.parsed,
        rows: validTpl ? validTpl.rows : syn!.rows,
        templateBuffer: validTpl ? validTpl.buffer : null,
      });
      const outName = validTpl
        ? validTpl.fileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")
        : built.fileName;
      triggerExcelDownload(built.buffer, outName);
      setIsDirty(false);
      const activeRows = validTpl ? validTpl.rows : syn!.rows;
      const invalidRows = activeRows.filter((r) => r.validStatus === "Tidak Valid").length;
      setMsg(
        `Berhasil mengunduh "${outName}" (${activeRows.length} siswa${
          built.usedTemplate
            ? ", UUID Dapodik utuh dari template"
            : ", dibuat langsung sesuai format f_nilai E-Raport Dapodik"
        })${
          invalidRows > 0
            ? `. Perhatian: ${invalidRows} baris berstatus "Tidak Valid" — lengkapi penanda T/R bila perlu.`
            : "."
        }`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
    }
  }

  async function buildAllNilaiZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    const entries: ZipEntryInput[] = [];
    const usedPaths = new Set<string>();
    for (const sub of subjects) {
      const tpl = nilaiTemplateBySubjectId.get(sub.id) ?? null;
      const validTpl =
        tpl && checkTemplateSubjectMatch(tpl.parsed, sub).ok ? tpl : null;
      const syn = syntheticNilaiBySubjectId.get(sub.id) ?? null;
      if (!validTpl && !syn) continue;

      const built = await buildEraporNilaiExcel({
        subject: sub,
        className: activeClass?.name || "Kelas",
        parsed: validTpl ? validTpl.parsed : syn!.parsed,
        rows: validTpl ? validTpl.rows : syn!.rows,
        templateBuffer: validTpl ? validTpl.buffer : null,
      });
      const baseName = validTpl
        ? validTpl.fileName.replace(/(\.xlsx)?$/i, "_SIAP_IMPORT.xlsx")
        : built.fileName;
      let entryPath = `${prefixDir}${baseName}`;
      let dupIdx = 2;
      while (usedPaths.has(entryPath.toLowerCase())) {
        entryPath = `${prefixDir}${baseName.replace(/\.xlsx$/i, `_${dupIdx}.xlsx`)}`;
        dupIdx += 1;
      }
      usedPaths.add(entryPath.toLowerCase());
      entries.push({ path: entryPath, data: built.buffer });
    }
    return entries;
  }

  async function handleDownloadAllNilaiZip() {
    setZipBusy("nilai");
    setErr(null);
    setMsg(null);
    try {
      const entries = await buildAllNilaiZipEntries();
      if (entries.length === 0) {
        setErr("Belum ada siswa atau mata pelajaran siap ekspor untuk di-ZIP.");
        return;
      }
      const zipName = `Nilai_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setIsDirty(false);
      setMsg(`Berhasil mengunduh ${zipName} berisi ${entries.length} file f_nilai_*.xlsx.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function handlePickEkskulTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr(null);
    setMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const res = await previewAndInjectEraporEkskul({
        templateBuffer: buf,
        ekskulRows,
        writeFile: false,
        overwriteMode: ekskulOverwriteMode,
      });
      setEkskulBuf(buf);
      setEkskulFileName(file.name);
      setMatchedEkskulRows(res.rows);
      void saveCachedEkskulTemplate(academicYearId, classId, {
        fileName: file.name,
        buffer: buf,
        overwriteMode: ekskulOverwriteMode,
      });
      setMsg(
        `Template ekstrakurikuler "${file.name}" terbaca (${res.rows.length} baris) & disimpan otomatis di browser.`
      );
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }

  function handleClearEkskulTemplate() {
    setEkskulBuf(null);
    setEkskulFileName("");
    setMatchedEkskulRows([]);
    void saveCachedEkskulTemplate(academicYearId, classId, null);
  }

  async function handleChangeEkskulMode(nextMode: "fill_empty" | "overwrite_all") {
    setEkskulOverwriteMode(nextMode);
    if (!ekskulBuf) return;
    void saveCachedEkskulTemplate(academicYearId, classId, {
      fileName: ekskulFileName,
      buffer: ekskulBuf,
      overwriteMode: nextMode,
    });
    try {
      const res = await previewAndInjectEraporEkskul({
        templateBuffer: ekskulBuf,
        ekskulRows,
        writeFile: false,
        overwriteMode: nextMode,
      });
      setMatchedEkskulRows(res.rows);
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }

  async function handleDownloadEkskul() {
    if (!ekskulBuf && ekskulRows.length === 0) return;
    setErr(null);
    setDlBusy("Menyiapkan file Excel Ekstrakurikuler...");
    setDlKey("ekskul_single");
    try {
      if (ekskulBuf) {
        const res = await previewAndInjectEraporEkskul({
          templateBuffer: ekskulBuf,
          ekskulRows,
          writeFile: true,
          overwriteMode: ekskulOverwriteMode,
        });
        if (res.outputBuffer) {
          const outName = ekskulFileName
            ? ekskulFileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")
            : "f_nilai_ekskulwalas_siap_import.xlsx";
          triggerExcelDownload(res.outputBuffer, outName);
          setMsg(`File "${outName}" berhasil diunduh untuk di-import ke E-Raport Dapodik.`);
        }
      } else if (activeClass) {
        const built = await buildEraporEkskulExcelFallback({
          className: activeClass.name,
          ekskulRows,
        });
        triggerExcelDownload(built.buffer, built.fileName);
        setMsg(`File "${built.fileName}" berhasil diunduh sesuai format f_nilai_ekskulwalas.`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
    }
  }

  async function buildEkskulZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    const entries: ZipEntryInput[] = [];
    if (ekskulBuf) {
      const res = await previewAndInjectEraporEkskul({
        templateBuffer: ekskulBuf,
        ekskulRows,
        writeFile: true,
        overwriteMode: ekskulOverwriteMode,
      });
      if (res.outputBuffer) {
        const outName = ekskulFileName
          ? ekskulFileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")
          : "f_nilai_ekskulwalas_siap_import.xlsx";
        entries.push({ path: `${prefixDir}${outName}`, data: res.outputBuffer });
      }
    } else if (ekskulRows.length > 0 && activeClass) {
      const built = await buildEraporEkskulExcelFallback({
        className: activeClass.name,
        ekskulRows,
      });
      entries.push({ path: `${prefixDir}${built.fileName}`, data: built.buffer });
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
      const zipName = `Ekskul_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} berisi ${entries.length} file.`);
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
      const tpEntries = await buildAllTpZipEntries("1_Tujuan_Pembelajaran/");
      const nilaiEntries = await buildAllNilaiZipEntries("2_Nilai_Rapor/");
      const ekskulEntries = await buildEkskulZipEntries("3_Ekstrakurikuler/");
      const entries: ZipEntryInput[] = [
        ...tpEntries,
        ...nilaiEntries,
        ...ekskulEntries,
      ];
      if (entries.length === 0) {
        setErr("Belum ada file format impor E-Raport Dapodik (TP, Nilai, atau Ekstrakurikuler) yang siap diunduh.");
        return;
      }
      const zipName = `Paket_Lengkap_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setIsDirty(false);
      setMsg(
        `Berhasil mengunduh "${zipName}" (${entries.length} file impor Excel E-Raport Dapodik: TP ${tpEntries.length}, Nilai ${nilaiEntries.length}, Ekskul ${ekskulEntries.length}). Absensi & Kokurikuler gunakan tombol Salin pada bagian 4 & 5.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function handleCopyText(id: string, text: string) {
    if (!text.trim()) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      setErr("Gagal menyalin ke clipboard browser. Silakan salin manual.");
    }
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
  const kokurikulerRowsCount = Object.values(p5AssessmentsByProject).reduce(
    (acc, list) => acc + list.length,
    0
  );
  const readyNilaiSubjectsCount = subjects.filter((s) => {
    const tpl = nilaiTemplateBySubjectId.get(s.id);
    if (tpl && checkTemplateSubjectMatch(tpl.parsed, s).ok) return true;
    return syntheticNilaiBySubjectId.has(s.id);
  }).length;
  const loadedTpTemplateCount = Object.keys(tpTemplateBySubject).length;
  const templateMatchedNilaiCount = subjects.filter((s) => {
    const tpl = nilaiTemplateBySubjectId.get(s.id);
    return Boolean(tpl && checkTemplateSubjectMatch(tpl.parsed, s).ok);
  }).length;
  const completedStepsCount = STEP_ORDER.filter((k) => completedSteps[k]).length;

  function toggleStepCompleted(stepKey: SectionKey, forceValue?: boolean) {
    setCompletedSteps((prev) => {
      const next = {
        ...prev,
        [stepKey]: forceValue !== undefined ? forceValue : !prev[stepKey],
      };
      saveCompletedStepsStorage(academicYearId, classId, next);
      return next;
    });
  }

  function goToStep(stepKey: SectionKey) {
    setActiveStep(stepKey);
    setOpenSections((prev) => ({ ...prev, [stepKey]: true }));
    setTimeout(() => {
      document.getElementById(`erapor-sec-${stepKey}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 30);
  }

  function renderStepGuidePanel(stepKey: SectionKey) {
    const meta = STEP_GUIDES[stepKey];
    const idx = STEP_ORDER.indexOf(stepKey);
    const prevKey = idx > 0 ? STEP_ORDER[idx - 1] : null;
    const nextKey = idx < STEP_ORDER.length - 1 ? STEP_ORDER[idx + 1] : null;
    const isDone = completedSteps[stepKey];

    return (
      <div className="rounded-lg border border-[#0F766E]/30 bg-gradient-to-br from-[#F0FDFA] to-white p-3 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center justify-center rounded-md bg-[#0A0E16] text-[#2DD4BF] px-2 py-0.5 font-mono font-bold text-[11px]">
              PANDUAN LANGKAH {meta.stepNumber}/5
            </span>
            <span className="font-bold text-slate-900">
              Menu E-Raport Dapodik: <span className="text-[#0F766E]">{meta.dapodikMenu}</span>
            </span>
            <code className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700">
              {meta.dapodikPath}
            </code>
          </div>
          {meta.prerequisite && (
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                completedSteps.tp
                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                  : "bg-amber-100 text-amber-950 border border-amber-300"
              }`}
            >
              {completedSteps.tp ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              Prasyarat: {meta.prerequisite}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {meta.steps.map((st, i) => (
            <div
              key={`${stepKey}-st-${i}`}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-2 space-y-0.5"
            >
              <div className="font-bold text-[#0A0E16] text-[11px]">{st.label}</div>
              <div className="text-[11px] text-slate-600 leading-snug">{st.detail}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80">
          <div className="flex items-start gap-1.5 text-[11px] text-slate-700 max-w-2xl">
            <Info className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
            <span>{meta.warningNote}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            {prevKey && (
              <button
                type="button"
                onClick={() => goToStep(prevKey)}
                className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Langkah {idx}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleStepCompleted(stepKey)}
              className={`h-8 inline-flex items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-bold transition-colors ${
                isDone
                  ? "border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border-[#0F766E] bg-white hover:bg-[#CCFBF1] text-[#0A0E16]"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isDone ? "Selesai di Dapodik ✓" : "Tandai Selesai di Dapodik"}</span>
            </button>
            {nextKey && (
              <button
                type="button"
                onClick={() => {
                  toggleStepCompleted(stepKey, true);
                  goToStep(nextKey);
                }}
                className="h-8 inline-flex items-center gap-1 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3 text-[11px] font-bold"
              >
                <span>Selesai &amp; Lanjut Langkah {idx + 2}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#2DD4BF]" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 w-full">
      {/* Header Ringkas + Progress Bar + Mode Panduan / Tampilkan Semua */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink truncate">
                Panduan Interaktif Ekspor &amp; Unggah ke E-Raport Dapodik
              </h3>
              <p className="text-xs text-wan-slate">
                Ikuti urutan <strong>Langkah 1 → 5</strong> dari persiapan, unduh/salin, hingga simpan di E-Raport Dapodik (progres tersimpan otomatis).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <ActionButton
              variant="primary"
              disabled={zipBusy !== null}
              loading={zipBusy === "all"}
              loadingText="Membuat ZIP..."
              icon={<Archive className="w-3.5 h-3.5" />}
              onClick={handleDownloadFullBundleZip}
              className="flex-1 sm:flex-none"
            >
              Unduh Semua (.zip)
            </ActionButton>
            <ActionButton
              variant={viewMode === "all" ? "secondary" : "soft"}
              icon={
                viewMode === "all" ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[#0F766E]" />
                )
              }
              onClick={() => {
                if (viewMode === "guided") {
                  setViewMode("all");
                  setAllSections(true);
                } else {
                  setViewMode("guided");
                }
              }}
              className="flex-1 sm:flex-none"
            >
              {viewMode === "all" ? "Fokus 1 Langkah" : "Tampilkan Semua"}
            </ActionButton>
          </div>
        </div>

        {/* Progress Bar Progres Upload ke E-Raport Dapodik */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700">
              Progres Pengerjaan ke E-Raport Dapodik ({activeClass.name})
            </span>
            <span className="font-mono font-bold text-[#0F766E]">
              {completedStepsCount}/5 Langkah Selesai
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200">
            <div
              className="h-full bg-[#2DD4BF] transition-all duration-300"
              style={{ width: `${(completedStepsCount / 5) * 100}%` }}
            />
          </div>
        </div>

        {/* Ringkasan Alur 5 Langkah Interaktif */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1.5 text-xs">
          {(
            [
              {
                key: "tp" as SectionKey,
                label: "1. Unggah TP",
                badge: `${readyTpSubjectsCount}/${subjects.length}`,
                sub: "Unduh f_tp & import ke Dapodik dulu",
              },
              {
                key: "nilai" as SectionKey,
                label: "2. Nilai Rapor",
                badge: `${templateMatchedNilaiCount}/${subjects.length} UUID`,
                sub: "Muat template 1x, cek Valid, unduh",
              },
              {
                key: "ekskul" as SectionKey,
                label: "3. Ekstrakurikuler",
                badge: `${ekskulRows.length} data`,
                sub: "Muat f_nilai_ekskul & import",
              },
              {
                key: "absensi" as SectionKey,
                label: "4. Absensi & Catatan",
                badge: `${filledAttCount}/${attRows.length}`,
                sub: "Salin S/I/A & catatan wali kelas",
              },
              {
                key: "kokurikuler" as SectionKey,
                label: "5. Kokurikuler SD",
                badge: `${p5Projects.length} keg.`,
                sub: "Salin capaian & deskripsi dimensi",
              },
            ] as const
          ).map((item) => {
            const isCurrent = viewMode === "guided" && activeStep === item.key;
            const isDone = completedSteps[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => goToStep(item.key)}
                className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                  isCurrent
                    ? "border-[#0F766E] bg-[#CCFBF1] ring-2 ring-[#2DD4BF]/50"
                    : isDone
                    ? "border-emerald-300 bg-emerald-50 hover:bg-emerald-100/70"
                    : "border-wan-line bg-wan-mist hover:border-[#0F766E] hover:bg-[#CCFBF1]/60"
                }`}
              >
                <div className="font-bold text-wan-ink flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 truncate">
                    {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#0F766E] shrink-0">
                    {item.badge}
                  </span>
                </div>
                <div className="text-[11px] text-wan-slate mt-0.5 leading-snug">{item.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      <ActionLoadingBar
        active={zipBusy !== null || Boolean(dlBusy)}
        label={
          zipBusy === "all"
            ? "Mengemas seluruh file ekspor ke arsip ZIP..."
            : zipBusy
            ? `Mengemas arsip ZIP (${zipBusy})...`
            : dlBusy || "Memproses ekspor Excel..."
        }
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {/* BAGIAN 1: DAFTAR LENGKAP EKSPOR TP SEMUA MATA PELAJARAN */}
      {(viewMode === "all" || activeStep === "tp") && (
      <section
        id="erapor-sec-tp"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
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
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              {zipBusy === "tp" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              )}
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
            {renderStepGuidePanel("tp")}
            <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2 text-[11px] text-slate-800 leading-relaxed flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Tujuan Unggah:</strong> Menu <code>/tujuan_pembelajaran</code> di aplikasi E-Raport Dapodik{" "}
                {activeYear ? `(filter aktif: Semester ${activeYear.semester})` : ""}. Untuk presisi ID Mata Pelajaran Dapodik sekolah Anda, muat template <code>f_tp.xlsx</code> asli khusus per mata pelajaran sebelum unduh.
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
                Klik <strong>Unduh f_tp.xlsx</strong> untuk satuan, atau <strong>Unduh TP (.zip)</strong> untuk semua mapel sekaligus.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={tpTemplateTargetSubId}
                  onChange={(e) => setTpTemplateTargetSubId(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800"
                  title="Pilih mapel tujuan template f_tp.xlsx"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      Mapel: {s.short_name || s.name}
                    </option>
                  ))}
                </select>
                <label className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3 font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>
                    {tpTemplateBySubject[tpTemplateTargetSubId]
                      ? `Ganti Template (${tpTemplateBySubject[tpTemplateTargetSubId].name})`
                      : "(Opsional) Muat f_tp.xlsx Mapel Ini"}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={handlePickTpTemplate}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
            {loadedTpTemplateCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-slate-700">Template TP Asli Dimuat (Per Mapel):</span>
                {Object.entries(tpTemplateBySubject).map(([subId, tpl]) => {
                  const sub = subjects.find((s) => s.id === subId);
                  return (
                    <span
                      key={subId}
                      className="inline-flex items-center gap-1 rounded-md border border-[#0F766E]/40 bg-[#CCFBF1]/60 px-2 py-0.5 font-semibold text-[#0A0E16]"
                    >
                      <span>
                        {sub?.short_name || sub?.code || "Mapel"}: {tpl.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => clearTpTemplateForSubject(subId)}
                        className="text-slate-600 hover:text-rose-700"
                        title="Hapus template khusus mapel ini"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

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
                              disabled={dlKey === `tp:${sub.id}`}
                              onClick={() => handleDownloadTpForSubject(sub)}
                              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold disabled:opacity-60"
                            >
                              {dlKey === `tp:${sub.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>{dlKey === `tp:${sub.id}` ? "Menyiapkan..." : "Unduh .xlsx"}</span>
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
                                    disabled={dlKey === `tp:${sub.id}`}
                                    onClick={() => handleDownloadTpForSubject(sub)}
                                    className="h-8 inline-flex items-center gap-1 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold shadow-sm disabled:opacity-60"
                                  >
                                    {dlKey === `tp:${sub.id}` ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                    <span>{dlKey === `tp:${sub.id}` ? "Menyiapkan..." : "Unduh f_tp.xlsx"}</span>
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
                                <div className="rounded-lg border border-wan-line bg-white overflow-hidden shadow-sm">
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
      )}

      {/* BAGIAN 2: DAFTAR LENGKAP EKSPOR NILAI RAPOR PER MATA PELAJARAN (SEPERTI TP) */}
      {(viewMode === "all" || activeStep === "nilai") && (
      <section
        id="erapor-sec-nilai"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              2. Nilai Rapor per Mata Pelajaran (f_nilai_*.xlsx)
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                readyNilaiSubjectsCount === subjects.length && subjects.length > 0
                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                  : "bg-amber-100 text-amber-950 border border-amber-300"
              }`}
            >
              {readyNilaiSubjectsCount === subjects.length && subjects.length > 0 ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              {readyNilaiSubjectsCount}/{subjects.length} Mata Pelajaran Siap Unduh
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={readyNilaiSubjectsCount === 0 || zipBusy !== null}
              onClick={handleDownloadAllNilaiZip}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              {zipBusy === "nilai" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              )}
              <span>{zipBusy === "nilai" ? "Membuat ZIP..." : "Unduh Nilai (.zip)"}</span>
            </button>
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
            {renderStepGuidePanel("nilai")}
            <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2 text-[11px] text-slate-800 leading-relaxed">
              <strong>Tujuan Unggah:</strong> Menu <code>/import_nil_rapor</code> di aplikasi E-Raport Dapodik. Klik{" "}
              <strong>Unduh f_nilai.xlsx</strong> untuk unduh satuan atau <strong>Unduh Nilai (.zip)</strong> untuk semua mapel sekaligus.{" "}
              <em>(Opsional: jika E-Raport Dapodik sekolah Anda meminta UUID internal dari file template kosongnya, muat <code>f_nilai_*.xlsx</code> asli sekali — akan tersimpan otomatis di browser.)</em>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Semua mata pelajaran yang memiliki peserta didik dapat langsung diunduh format <code>f_nilai_*.xlsx</code> seperti TP.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3 font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>
                    {nilaiTemplates.length > 0
                      ? `(Opsional) Perbarui Template f_nilai_*.xlsx (${nilaiTemplates.length})`
                      : "(Opsional) Muat Template f_nilai_*.xlsx"}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx"
                    multiple
                    onChange={handlePickNilaiTemplates}
                    className="hidden"
                  />
                </label>
                {nilaiTemplates.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllNilaiTemplates}
                    className="h-8 inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 px-2.5 font-semibold"
                    title="Hapus semua template nilai tersimpan di browser untuk kelas ini"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reset Template</span>
                  </button>
                )}
              </div>
            </div>

            {unmappedNilaiTemplates.length > 0 && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 space-y-2 text-xs text-rose-950">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    {unmappedNilaiTemplates.length} file template perlu dipetakan ke Mata Pelajaran yang sesuai:
                  </span>
                </div>
                <div className="space-y-1.5">
                  {unmappedNilaiTemplates.map((tpl) => {
                    const sub = subjects.find((s) => s.id === tpl.matchedSubjectId);
                    const subCheck = sub ? checkTemplateSubjectMatch(tpl.parsed, sub) : null;
                    return (
                      <div
                        key={tpl.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-white border border-rose-200 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{tpl.fileName}</div>
                          {subCheck && !subCheck.ok && (
                            <div className="text-[11px] text-rose-700">{subCheck.reason}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={tpl.matchedSubjectId}
                            onChange={(e) => handleRemapTemplateSubject(tpl.id, e.target.value)}
                            className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800"
                          >
                            <option value="">-- Pilih Mapel --</option>
                            {subjects.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.code})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRemoveNilaiTemplate(tpl.id)}
                            className="h-8 w-8 inline-flex items-center justify-center rounded border border-rose-300 text-rose-700 hover:bg-rose-100"
                            title="Hapus template ini"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {subjects.length === 0 ? (
              <EmptyStateBanner
                title="Belum Ada Mata Pelajaran"
                description="Tambahkan mata pelajaran SD terlebih dahulu agar daftar ekspor nilai muncul."
                actionLabel="Buka Mata Pelajaran"
                targetPage="subjects"
                onNavigate={onNavigate}
              />
            ) : (
              <>
                <div className="md:hidden space-y-2.5">
                  {subjects.map((sub, idx) => {
                    const rawTpl = nilaiTemplateBySubjectId.get(sub.id) ?? null;
                    const tpl =
                      rawTpl && checkTemplateSubjectMatch(rawTpl.parsed, sub).ok ? rawTpl : null;
                    const syn = syntheticNilaiBySubjectId.get(sub.id) ?? null;
                    const entry = tpl ?? syn;
                    const gradeRows = subjectGradesBySubId[sub.id] ?? [];
                    const filledGradesCount = gradeRows.filter((g) => g.final_score !== null).length;
                    const isPreview = previewNilaiSubjectId === sub.id && Boolean(entry);
                    const dapCode = inferDapodikSubjectCode(sub);
                    const validRowsCount = entry
                      ? entry.rows.filter((r) => r.validStatus === "Valid").length
                      : 0;
                    const invalidRowsCount = entry
                      ? entry.rows.filter((r) => r.validStatus === "Tidak Valid").length
                      : 0;
                    const isReady = Boolean(entry);

                    return (
                      <div
                        key={`mnilai-${sub.id}`}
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
                              <span className="rounded bg-slate-100 border border-slate-300 px-1.5 py-0.5 text-slate-700">
                                {filledGradesCount}/{gradeRows.length} Nilai
                              </span>
                            </div>
                          </div>
                          {isReady ? (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 font-bold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" /> {validRowsCount} Valid
                            </span>
                          ) : (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 text-amber-950 px-2 py-0.5 font-bold text-[11px]">
                              0 Siswa
                            </span>
                          )}
                        </div>

                        {entry ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewNilaiSubjectId(isPreview ? null : sub.id)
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
                              disabled={dlKey === `nilai:${sub.id}`}
                              onClick={() => handleDownloadNilaiForSubject(sub)}
                              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold disabled:opacity-60"
                            >
                              {dlKey === `nilai:${sub.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {dlKey === `nilai:${sub.id}` ? "Menyiapkan..." : "Unduh f_nilai.xlsx"}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate("input_nilai")}
                            className="w-full h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 px-3 font-bold"
                          >
                            Isi Nilai / Siswa terlebih dahulu →
                          </button>
                        )}

                        {isPreview && entry && (
                          <div className="rounded-lg border border-wan-line bg-white overflow-hidden">
                            <div className="px-3 py-2 bg-wan-mist border-b border-wan-line flex items-center justify-between gap-2">
                              <span className="font-bold text-[#0A0E16] truncate">
                                {tpl ? tpl.fileName : `${sub.name} (Langsung)`} ({validRowsCount} Valid
                                {invalidRowsCount > 0 ? `, ${invalidRowsCount} Cek` : ""})
                              </span>
                              {tpl && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveNilaiTemplate(tpl.id)}
                                  className="text-rose-700 font-bold"
                                >
                                  Hapus Template
                                </button>
                              )}
                            </div>
                            <div className="divide-y divide-slate-200">
                              {entry.rows.map((r, rIdx) => (
                                <div key={r.rowIndex} className="p-2.5 space-y-1.5 text-[11px]">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-900">
                                      {r.no}. {r.eraporName}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        r.validStatus === "Valid"
                                          ? "bg-emerald-100 text-emerald-900"
                                          : r.validStatus === "Tidak Valid"
                                          ? "bg-rose-100 text-rose-900"
                                          : "bg-slate-100 text-slate-600"
                                      }`}
                                    >
                                      {r.validStatus}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={r.score ?? ""}
                                      onChange={(e) =>
                                        updateMatchedNilaiScore(
                                          sub.id,
                                          tpl?.id ?? null,
                                          rIdx,
                                          e.target.value
                                        )
                                      }
                                      className="w-16 h-7 rounded border border-slate-300 text-center font-mono font-bold"
                                    />
                                    {entry.parsed.tpColumns.map((col) => {
                                      const flag = r.tpStatuses[col.colIndex] ?? "";
                                      return (
                                        <button
                                          key={col.colIndex}
                                          type="button"
                                          onClick={() =>
                                            cycleTpStatus(
                                              sub.id,
                                              tpl?.id ?? null,
                                              rIdx,
                                              col.colIndex
                                            )
                                          }
                                          className={`px-2 h-7 rounded border font-mono font-bold text-[10px] ${
                                            flag === "T"
                                              ? "bg-emerald-100 border-emerald-500 text-emerald-950"
                                              : flag === "R"
                                              ? "bg-amber-100 border-amber-500 text-amber-950"
                                              : "bg-white border-slate-300 text-slate-500"
                                          }`}
                                          title={col.tpText}
                                        >
                                          {col.tpCode || col.colLetter}:{flag || "-"}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-300 rounded-lg">
                  <table className="w-full text-xs min-w-[660px]">
                    <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
                      <tr>
                        <th className="px-3 py-2.5 text-left w-10">No</th>
                        <th className="px-3 py-2.5 text-left">Mata Pelajaran</th>
                        <th className="px-3 py-2.5 text-left w-28 bg-wan-mist">Kode Dapodik</th>
                        <th className="px-3 py-2.5 text-center w-44">Status Nilai</th>
                        <th className="px-3 py-2.5 text-right w-64">Aksi Unduh Langsung</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {subjects.map((sub, idx) => {
                        const rawTpl = nilaiTemplateBySubjectId.get(sub.id) ?? null;
                        const tpl =
                          rawTpl && checkTemplateSubjectMatch(rawTpl.parsed, sub).ok ? rawTpl : null;
                        const syn = syntheticNilaiBySubjectId.get(sub.id) ?? null;
                        const entry = tpl ?? syn;
                        const gradeRows = subjectGradesBySubId[sub.id] ?? [];
                        const filledGradesCount = gradeRows.filter((g) => g.final_score !== null).length;
                        const isPreview = previewNilaiSubjectId === sub.id && Boolean(entry);
                        const dapCode = inferDapodikSubjectCode(sub);
                        const validRowsCount = entry
                          ? entry.rows.filter((r) => r.validStatus === "Valid").length
                          : 0;
                        const invalidRowsCount = entry
                          ? entry.rows.filter((r) => r.validStatus === "Tidak Valid").length
                          : 0;
                        const isReady = Boolean(entry);

                        return (
                          <Fragment key={`d-nilai-${sub.id}`}>
                            <tr
                              className={`transition-colors ${
                                isPreview
                                  ? "bg-[#CCFBF1]"
                                  : "even:bg-slate-50 hover:bg-wan-mist"
                              }`}
                            >
                              <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2 font-semibold text-slate-900">
                                <div>
                                  {sub.name}{" "}
                                  <span className="font-mono text-[11px] text-slate-500">
                                    ({sub.code})
                                  </span>
                                </div>
                                {tpl && (
                                  <div className="text-[10px] font-mono text-[#0F766E] truncate max-w-[280px]">
                                    Pakai template UUID: {tpl.fileName}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 font-mono font-semibold text-[#0F766E] bg-wan-mist">
                                {dapCode || <span className="text-slate-400">-</span>}
                              </td>
                              <td className="px-3 py-2 text-center">
                                <div className="inline-flex flex-wrap items-center justify-center gap-1">
                                  <span className="inline-flex items-center rounded bg-slate-100 border border-slate-300 text-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                                    {filledGradesCount}/{gradeRows.length} Nilai
                                  </span>
                                  {isReady ? (
                                    <>
                                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 font-bold text-[11px]">
                                        <CheckCircle2 className="w-3 h-3" /> {validRowsCount} Valid
                                        {invalidRowsCount > 0 ? ` · ${invalidRowsCount} Cek` : ""}
                                      </span>
                                      <span
                                        className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                          tpl
                                            ? "bg-[#CCFBF1] border border-[#0F766E]/40 text-[#0F766E]"
                                            : "bg-amber-50 border border-amber-300 text-amber-900"
                                        }`}
                                        title={
                                          tpl
                                            ? "Menggunakan UUID asli dari template E-Raport Dapodik Anda"
                                            : "Struktur sama, tetapi belum membawa UUID asli dari template Dapodik"
                                        }
                                      >
                                        {tpl ? "UUID Asli ✓" : "Tanpa UUID"}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 text-amber-950 px-2 py-0.5 font-bold text-[11px]">
                                      0 Siswa
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                                {entry ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewNilaiSubjectId(isPreview ? null : sub.id)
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
                                      disabled={dlKey === `nilai:${sub.id}`}
                                      onClick={() => handleDownloadNilaiForSubject(sub)}
                                      className="h-8 inline-flex items-center gap-1 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold shadow-sm disabled:opacity-60"
                                    >
                                      {dlKey === `nilai:${sub.id}` ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Download className="w-3.5 h-3.5" />
                                      )}
                                      <span>
                                        {dlKey === `nilai:${sub.id}`
                                          ? "Menyiapkan..."
                                          : "Unduh f_nilai.xlsx"}
                                      </span>
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onNavigate("input_nilai")}
                                    className="h-8 inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 px-3 font-bold"
                                  >
                                    Isi Nilai di Input Nilai →
                                  </button>
                                )}
                              </td>
                            </tr>

                            {isPreview && entry && (
                              <tr className="bg-wan-mist">
                                <td colSpan={5} className="px-3 py-2.5 border-t border-wan-line">
                                  <div className="rounded-lg border border-wan-line bg-white overflow-hidden shadow-sm">
                                    <div className="px-3 py-2 bg-[#CCFBF1] border-b border-[#0F766E] flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span className="font-bold text-[#0A0E16]">
                                        Pratinjau &amp; Edit Nilai · {sub.name} ({entry.rows.length}{" "}
                                        siswa · {validRowsCount} Valid
                                        {invalidRowsCount > 0
                                          ? `, ${invalidRowsCount} Perlu Cek`
                                          : ""}
                                        {tpl ? ` · Template: ${tpl.fileName}` : " · Format Langsung"})
                                      </span>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <label className="inline-flex items-center gap-1 rounded border border-[#0F766E] bg-white px-2 py-0.5 font-semibold text-[#0A0E16] cursor-pointer hover:bg-slate-50">
                                          <Upload className="w-3 h-3 text-[#0F766E]" />
                                          <span>
                                            {tpl ? "Ganti Template" : "(Opsional) Muat f_nilai.xlsx"}
                                          </span>
                                          <input
                                            type="file"
                                            accept=".xlsx"
                                            onChange={(e) => handlePickNilaiTemplateForSubject(sub, e)}
                                            className="hidden"
                                          />
                                        </label>
                                        {tpl && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveNilaiTemplate(tpl.id)}
                                            className="text-rose-700 hover:underline font-bold"
                                          >
                                            Hapus Template
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => setPreviewNilaiSubjectId(null)}
                                          className="text-[#0F766E] hover:underline font-bold"
                                        >
                                          Tutup Pratinjau
                                        </button>
                                      </div>
                                    </div>
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-xs min-w-[680px]">
                                        <thead className="bg-slate-100 text-slate-800 border-b border-slate-300">
                                          <tr>
                                            <th className="px-2.5 py-2 text-left w-10">No</th>
                                            <th className="px-2.5 py-2 text-left w-28">NISN</th>
                                            <th className="px-2.5 py-2 text-left min-w-[160px]">
                                              Nama Siswa
                                            </th>
                                            <th className="px-2.5 py-2 text-center w-20">Cocok</th>
                                            <th className="px-2.5 py-2 text-center w-20 bg-[#CCFBF1] text-[#0A0E16]">
                                              Nilai
                                            </th>
                                            {entry.parsed.tpColumns.map((col) => (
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
                                          {entry.rows.map((r, rIdx) => (
                                            <tr
                                              key={r.rowIndex}
                                              className="even:bg-slate-100 hover:bg-wan-mist"
                                            >
                                              <td className="px-2.5 py-1.5 font-mono">{r.no}</td>
                                              <td className="px-2.5 py-1.5 font-mono text-slate-600">
                                                {r.nisn}
                                              </td>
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
                                              <td
                                                className={`px-2.5 py-1.5 text-center ${
                                                  r.score === null ? "bg-amber-50" : ""
                                                }`}
                                              >
                                                <input
                                                  type="number"
                                                  min={0}
                                                  max={100}
                                                  value={r.score ?? ""}
                                                  onChange={(e) =>
                                                    updateMatchedNilaiScore(
                                                      sub.id,
                                                      tpl?.id ?? null,
                                                      rIdx,
                                                      e.target.value
                                                    )
                                                  }
                                                  className={`w-16 h-8 rounded border text-center font-mono font-bold ${
                                                    r.score === null
                                                      ? "border-amber-400 bg-amber-50 text-amber-900"
                                                      : "border-slate-300 bg-white"
                                                  }`}
                                                />
                                              </td>
                                              {entry.parsed.tpColumns.map((col) => {
                                                const flag = r.tpStatuses[col.colIndex] ?? "";
                                                return (
                                                  <td
                                                    key={col.colIndex}
                                                    className="px-1.5 py-1.5 text-center"
                                                  >
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        cycleTpStatus(
                                                          sub.id,
                                                          tpl?.id ?? null,
                                                          rIdx,
                                                          col.colIndex
                                                        )
                                                      }
                                                      className={`w-9 h-8 rounded border font-mono font-bold text-xs ${
                                                        flag === "T"
                                                          ? "bg-emerald-100 border-emerald-500 text-emerald-950"
                                                          : flag === "R"
                                                          ? "bg-amber-100 border-amber-500 text-amber-950"
                                                          : r.validStatus === "Tidak Valid"
                                                          ? "bg-rose-50 border-rose-300 text-rose-500"
                                                          : "bg-white border-slate-300 text-slate-400 hover:bg-slate-50"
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
      )}

      {/* BAGIAN 3: FORMAT EKSTRAKURIKULER */}
      {(viewMode === "all" || activeStep === "ekskul") && (
      <section
        id="erapor-sec-ekskul"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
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
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              {zipBusy === "ekskul" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              )}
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
            {renderStepGuidePanel("ekskul")}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label className="h-9 inline-flex items-center gap-2 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3.5 font-semibold cursor-pointer">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F766E]" />
                  <span>
                    {ekskulFileName
                      ? ekskulFileName
                      : "Unggah f_nilai_ekskulwalas_*.xlsx dari E-Raport Dapodik"}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={handlePickEkskulTemplate}
                    className="hidden"
                  />
                </label>
                <select
                  value={ekskulOverwriteMode}
                  onChange={(e) =>
                    handleChangeEkskulMode(e.target.value as "fill_empty" | "overwrite_all")
                  }
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-semibold text-slate-800"
                  title="Mode pengisian template ekstrakurikuler"
                >
                  <option value="fill_empty">Isi baris kosong di template saja (aman)</option>
                  <option value="overwrite_all">Timpa semua baris yang cocok</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(ekskulBuf || ekskulRows.length > 0) && (
                  <button
                    type="button"
                    disabled={dlKey === "ekskul_single"}
                    onClick={handleDownloadEkskul}
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold shadow-sm disabled:opacity-60"
                  >
                    {dlKey === "ekskul_single" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>
                      {dlKey === "ekskul_single"
                        ? "Menyiapkan..."
                        : "Unduh f_nilai_ekskulwalas (.xlsx)"}
                    </span>
                  </button>
                )}
                {ekskulBuf && (
                  <button
                    type="button"
                    onClick={handleClearEkskulTemplate}
                    title="Hapus template ekstrakurikuler tersimpan"
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={(ekskulRows.length === 0 && !ekskulBuf) || zipBusy !== null}
                  onClick={handleDownloadEkskulZip}
                  className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3.5 font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                >
                  {zipBusy === "ekskul" ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#2DD4BF]" />
                  ) : (
                    <Archive className="w-4 h-4 text-[#2DD4BF]" />
                  )}
                  <span>{zipBusy === "ekskul" ? "Membuat ZIP..." : "Unduh Ekstrakurikuler (.zip)"}</span>
                </button>
              </div>
            </div>

            {!ekskulBuf ? (
              <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2.5 text-xs text-slate-800">
                <strong>Tujuan Unggah (/input_nilai_ekskulwalas):</strong> Klik{" "}
                <strong>Unduh f_nilai_ekskulwalas (.xlsx)</strong> jika sudah ada data ekstrakurikuler, atau unggah template kosong{" "}
                <strong>f_nilai_ekskulwalas_*.xlsx</strong> dari E-Raport Dapodik agar diisi tanpa merusak struktur UUID.
              </div>
            ) : matchedEkskulRows.length === 0 ? (
              <EmptyStateBanner
                title="Template Ekstrakurikuler Tidak Memiliki Baris Peserta"
                description="Pada E-Raport Dapodik sekolah Anda, jumlah Ekstrakurikuler / Peserta Ekstrakurikuler masih 0. Tambahkan peserta ekstrakurikuler di E-Raport Dapodik terlebih dahulu."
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
      )}

      {/* BAGIAN 4: SALIN CEPAT ABSENSI & CATATAN WALI KELAS (TANPA IMPORT EXCEL DAPODIK) */}
      {(viewMode === "all" || activeStep === "absensi") && (
      <section
        id="erapor-sec-absensi"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              4. Absensi &amp; Catatan Wali Kelas (Salin ke E-Raport Dapodik)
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
            {attRows.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    "att_all_notes",
                    buildAttendanceNotesPlainText({
                      className: activeClass.name,
                      rows: attRows,
                    })
                  )
                }
                className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-2.5 text-xs font-bold shadow-sm"
              >
                {copiedId === "att_all_notes" ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Semua Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Semua Catatan</span>
                  </>
                )}
              </button>
            )}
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
            {renderStepGuidePanel("absensi")}
            {attRows.length > 0 && (
              <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2 text-[11px] text-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Mode Salin (Copas):</strong> Menu <code>/input_absensi</code> &amp;{" "}
                  <code>/input_catatan_wali</code> di E-Raport Dapodik diisi langsung tanpa file Excel. Gunakan tombol{" "}
                  <strong>Salin</strong> di setiap baris (atau klik angka Sakit/Izin/Alpa).
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      "att_all_sia",
                      attRows
                        .map(
                          (r, i) =>
                            `${r.attendance_number ?? i + 1}\t${r.student_name}\t${r.sick_days}\t${r.permission_days}\t${r.absent_days}\t${(r.teacher_note ?? "").trim()}`
                        )
                        .join("\n")
                    )
                  }
                  className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 px-2.5 font-semibold text-slate-800"
                >
                  {copiedId === "att_all_sia" ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700">Tabel Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Salin Tabel S/I/A + Catatan</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {attRows.length === 0 ? (
              <EmptyStateBanner
                title="Belum Ada Data Kehadiran & Catatan"
                description="Lengkapi data pada menu Kehadiran & Catatan agar siap disalin ke E-Raport Dapodik."
                actionLabel="Buka Kehadiran & Catatan"
                targetPage="kehadiran"
                onNavigate={onNavigate}
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-200 border border-slate-300 rounded-lg overflow-hidden">
                  {attRows.map((r, i) => {
                    const noteText = (r.teacher_note ?? "").trim();
                    const isNoteCopied = copiedId === r.student_enrollment_id;
                    const siaKey = `sia:${r.student_enrollment_id}`;
                    const isSiaCopied = copiedId === siaKey;
                    const siaVal = `${r.sick_days}\t${r.permission_days}\t${r.absent_days}`;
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
                        <p className={`leading-relaxed ${noteText ? "text-slate-700" : "text-slate-400 italic"}`}>
                          {noteText || "(Belum diisi)"}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyText(siaKey, siaVal)}
                            className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 font-semibold text-slate-800"
                          >
                            {isSiaCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-emerald-700">S/I/A Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Salin S/I/A</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={!noteText}
                            onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                            className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-3 font-semibold text-[#0A0E16] disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isNoteCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                <span>Catatan Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Salin Catatan</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-xs min-w-[640px]">
                  <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
                    <tr>
                      <th className="px-3 py-2 text-left w-10">No</th>
                      <th className="px-3 py-2 text-left min-w-[160px]">Nama Siswa</th>
                      <th className="px-3 py-2 text-center w-14">Sakit</th>
                      <th className="px-3 py-2 text-center w-14">Izin</th>
                      <th className="px-3 py-2 text-center w-14">Alpa</th>
                      <th className="px-3 py-2 text-left">Catatan Wali Kelas</th>
                      <th className="px-3 py-2 text-right w-44">Salin (Copas)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {attRows.map((r, i) => {
                      const noteText = (r.teacher_note ?? "").trim();
                      const isCopied = copiedId === r.student_enrollment_id;
                      const siaKey = `sia:${r.student_enrollment_id}`;
                      const isSiaCopied = copiedId === siaKey;
                      const siaVal = `${r.sick_days}\t${r.permission_days}\t${r.absent_days}`;
                      return (
                        <tr key={r.student_enrollment_id} className="even:bg-slate-50">
                          <td className="px-3 py-1.5 font-mono">{r.attendance_number ?? i + 1}</td>
                          <td className="px-3 py-1.5 font-semibold text-slate-900">
                            {r.student_name}
                          </td>
                          <td className="px-3 py-1.5 text-center font-mono">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(`s:${r.student_enrollment_id}`, String(r.sick_days))
                              }
                              title="Klik untuk salin jumlah Sakit"
                              className={`px-2 py-0.5 rounded hover:bg-[#CCFBF1] ${
                                copiedId === `s:${r.student_enrollment_id}`
                                  ? "bg-emerald-100 text-emerald-800 font-bold"
                                  : ""
                              }`}
                            >
                              {r.sick_days}
                            </button>
                          </td>
                          <td className="px-3 py-1.5 text-center font-mono">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  `i:${r.student_enrollment_id}`,
                                  String(r.permission_days)
                                )
                              }
                              title="Klik untuk salin jumlah Izin"
                              className={`px-2 py-0.5 rounded hover:bg-[#CCFBF1] ${
                                copiedId === `i:${r.student_enrollment_id}`
                                  ? "bg-emerald-100 text-emerald-800 font-bold"
                                  : ""
                              }`}
                            >
                              {r.permission_days}
                            </button>
                          </td>
                          <td className="px-3 py-1.5 text-center font-mono">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  `a:${r.student_enrollment_id}`,
                                  String(r.absent_days)
                                )
                              }
                              title="Klik untuk salin jumlah Alpa"
                              className={`px-2 py-0.5 rounded hover:bg-[#CCFBF1] ${
                                copiedId === `a:${r.student_enrollment_id}`
                                  ? "bg-emerald-100 text-emerald-800 font-bold"
                                  : ""
                              }`}
                            >
                              {r.absent_days}
                            </button>
                          </td>
                          <td className={`px-3 py-1.5 ${noteText ? "text-slate-700" : "text-slate-400 italic"}`}>
                            {noteText || "(Belum diisi)"}
                          </td>
                          <td className="px-3 py-1.5 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyText(siaKey, siaVal)}
                              title="Salin Sakit, Izin, Alpa (dipisah Tab)"
                              className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-100 px-2 font-semibold text-slate-700"
                            >
                              {isSiaCopied ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  <span className="text-emerald-700">S/I/A</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>S/I/A</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={!noteText}
                              onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                              className="h-7 inline-flex items-center gap-1 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-semibold text-[#0A0E16] disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Catatan</span>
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
      )}

      {/* BAGIAN 5: SALIN CEPAT KOKURIKULER SD (TANPA FORMAT EXCEL) */}
      {(viewMode === "all" || activeStep === "kokurikuler") && (
      <section
        id="erapor-sec-kokurikuler"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              5. Kokurikuler SD — 8 Dimensi Profil Lulusan (Salin ke E-Raport Dapodik)
            </span>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                kokurikulerRowsCount > 0
                  ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
                  : "bg-amber-100 border border-amber-300 text-amber-950"
              }`}
            >
              {p5Projects.length} Kegiatan · {kokurikulerRowsCount} Baris Penilaian
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {kokurikulerRowsCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    "koku_all",
                    buildKokurikulerNotesPlainText({
                      className: activeClass.name,
                      projects: p5Projects,
                      assessmentsByProject: p5AssessmentsByProject,
                    })
                  )
                }
                className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-2.5 text-xs font-bold shadow-sm"
              >
                {copiedId === "koku_all" ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Semua Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Semua Kokurikuler</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleSection("kokurikuler")}
              className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-slate-800"
            >
              {openSections.kokurikuler ? (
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

        {openSections.kokurikuler && (
          <div className="p-3.5 sm:p-4 space-y-3">
            {renderStepGuidePanel("kokurikuler")}
            {kokurikulerRowsCount === 0 ? (
              <EmptyStateBanner
                title="Belum Ada Data Penilaian Kokurikuler"
                description="Buat kegiatan kokurikuler (8 Dimensi Profil Lulusan) dan isi capaian siswa di menu Kokurikuler SD terlebih dahulu."
                actionLabel="Buka Kokurikuler SD"
                targetPage="kokurikuler"
                onNavigate={onNavigate}
              />
            ) : (
              <>
                <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2 text-[11px] text-slate-800">
                  <strong>Mode Salin (Copas):</strong> Tidak memakai upload/download Excel. Gunakan tombol{" "}
                  <strong>Salin</strong> pada tiap baris siswa untuk menyalin capaian &amp; catatan perkembangan langsung ke{" "}
                  <code>/input_deskripsikokurikuler</code> atau <code>/input_nilkokurikuler</code> E-Raport Dapodik.
                </div>
                <div className="space-y-3">
                  {p5Projects.map((proj) => {
                    const pRows = p5AssessmentsByProject[proj.id] ?? [];
                    const rubricDesc: Record<string, string> = {
                      MB: "Mulai Berkembang",
                      SB: "Sedang Berkembang",
                      BSH: "Berkembang Sesuai Harapan",
                      SAB: "Sangat Berkembang",
                    };
                    return (
                      <div
                        key={proj.id}
                        className="rounded-lg border border-slate-300 bg-white overflow-hidden"
                      >
                        <div className="px-3 py-2 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <span className="font-bold text-slate-900">{proj.project_title}</span>{" "}
                            <span className="text-slate-600">
                              · Tema: <strong>{proj.theme_name}</strong> ({pRows.length} entri)
                            </span>
                          </div>
                        </div>
                        {pRows.length === 0 ? (
                          <div className="p-3 text-xs text-slate-500 italic">
                            Belum ada penilaian siswa pada kegiatan ini.
                          </div>
                        ) : (
                          <>
                            <div className="md:hidden divide-y divide-slate-200">
                              {pRows.map((row, idx) => {
                                const copyKey = `koku:${proj.id}:${row.student_enrollment_id}:${row.p5_dimension_id}`;
                                const lbl =
                                  rubricDesc[row.achievement_level] ?? row.achievement_level;
                                const copyPayload =
                                  (row.process_note ?? "").trim() ||
                                  `Dalam kegiatan ${proj.project_title}, ananda menunjukkan capaian ${lbl} (${row.achievement_level}) pada dimensi ${row.dimension_name}.`;
                                const isCopied = copiedId === copyKey;
                                return (
                                  <div key={`${copyKey}-${idx}`} className="p-3 space-y-1.5 text-xs">
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="font-bold text-slate-900">
                                        {row.student_name}
                                      </span>
                                      <span className="shrink-0 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 px-1.5 py-0.5 font-mono font-bold text-[10px]">
                                        {row.achievement_level}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-semibold text-[#0F766E]">
                                      {row.dimension_name}
                                    </div>
                                    <p className="text-[11px] text-slate-700 leading-relaxed">
                                      {copyPayload}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyText(copyKey, copyPayload)}
                                      className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] font-semibold text-[#0A0E16]"
                                    >
                                      {isCopied ? (
                                        <>
                                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                                          <span>Tersalin</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3.5 h-3.5" />
                                          <span>Salin Deskripsi</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="hidden md:block overflow-x-auto">
                              <table className="w-full text-xs min-w-[600px]">
                                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                                  <tr>
                                    <th className="px-3 py-2 text-left w-10">No</th>
                                    <th className="px-3 py-2 text-left min-w-[150px]">Nama Siswa</th>
                                    <th className="px-3 py-2 text-left min-w-[160px]">Dimensi</th>
                                    <th className="px-3 py-2 text-center w-20">Capaian</th>
                                    <th className="px-3 py-2 text-left">Catatan / Deskripsi Siap Salin</th>
                                    <th className="px-3 py-2 text-right w-24">Salin</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {pRows.map((row, idx) => {
                                    const copyKey = `koku:${proj.id}:${row.student_enrollment_id}:${row.p5_dimension_id}`;
                                    const lbl =
                                      rubricDesc[row.achievement_level] ?? row.achievement_level;
                                    const copyPayload =
                                      (row.process_note ?? "").trim() ||
                                      `Dalam kegiatan ${proj.project_title}, ananda menunjukkan capaian ${lbl} (${row.achievement_level}) pada dimensi ${row.dimension_name}.`;
                                    const isCopied = copiedId === copyKey;
                                    return (
                                      <tr key={`${copyKey}-${idx}`} className="even:bg-slate-50">
                                        <td className="px-3 py-1.5 font-mono">{idx + 1}</td>
                                        <td className="px-3 py-1.5 font-semibold text-slate-900">
                                          {row.student_name}
                                        </td>
                                        <td className="px-3 py-1.5 text-slate-700">
                                          {row.dimension_name}
                                        </td>
                                        <td className="px-3 py-1.5 text-center">
                                          <span
                                            title={lbl}
                                            className="inline-block rounded bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 font-mono font-bold text-[10px]"
                                          >
                                            {row.achievement_level}
                                          </span>
                                        </td>
                                        <td className="px-3 py-1.5 text-slate-700">{copyPayload}</td>
                                        <td className="px-3 py-1.5 text-right">
                                          <button
                                            type="button"
                                            onClick={() => handleCopyText(copyKey, copyPayload)}
                                            className="h-7 inline-flex items-center gap-1 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-semibold text-[#0A0E16]"
                                          >
                                            {isCopied ? (
                                              <>
                                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                                <span>Tersalin</span>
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
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
