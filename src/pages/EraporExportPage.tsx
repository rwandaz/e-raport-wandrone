import { ChangeEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Copy,
  Download,
  FileSpreadsheet,
  FileUp,
  GraduationCap,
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
  Student,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";
import {
  buildEraporNilaiExcel,
  buildEraporTpExcel,
  condenseForEraporTp,
  ekskulPredicateToEraporCode,
  evaluateEraporValidation,
  inferDapodikSubjectCode,
  matchAndFillEraporNilai,
  parseEraporNilaiTemplate,
  parseEraporTpTemplateMeta,
  previewAndInjectEraporEkskul,
  previewAndInjectEraporKokurikuler,
  validateEraporNilaiTemplateCompatibility,
  type MatchedEraporEkskulRow,
  type MatchedEraporNilaiRow,
  type ParsedEraporKokurikulerTemplate,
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
  saveCachedKokurikulerTemplates,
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
  shortTitle: string;
  dapodikMenu: string;
  fileHint: string;
}

const STEP_GUIDES: Record<SectionKey, StepGuideMeta> = {
  tp: {
    stepNumber: 1,
    shortTitle: "1. TP",
    dapodikMenu: "Tujuan Pembelajaran → Import TP",
    fileHint: "f_tp__<Mapel>_.xlsx",
  },
  nilai: {
    stepNumber: 2,
    shortTitle: "2. Nilai",
    dapodikMenu: "Input Nilai Rapor → Import Nilai Rapor",
    fileHint: "f_nilai_*.xlsx",
  },
  ekskul: {
    stepNumber: 3,
    shortTitle: "3. Ekskul",
    dapodikMenu: "Wali Kelas / Pembina → Input Nilai Ekskul",
    fileHint: "f_nilai_ekskulwalas_*.xlsx / f_nilai_ekskulguru_*.xlsx",
  },
  absensi: {
    stepNumber: 4,
    shortTitle: "4. Absensi",
    dapodikMenu: "Wali Kelas → Input Kehadiran & Input Catatan Walas",
    fileHint: "Tanpa file Excel (Salin & Tempel)",
  },
  kokurikuler: {
    stepNumber: 5,
    shortTitle: "5. Kokurikuler",
    dapodikMenu: "Nilai Kokurikuler → Import Nilai Kokurikuler (& Deskripsi)",
    fileHint: "f_nilko_*.xlsx + Salin Deskripsi",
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

interface LoadedKokurikulerTemplate {
  id: string;
  fileName: string;
  buffer: ArrayBuffer;
  selectedProjectId: string;
  overwriteMode: "fill_empty" | "overwrite_all";
  parsed: ParsedEraporKokurikulerTemplate;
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
  const [activeStep, setActiveStep] = useState<SectionKey>("tp");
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
  const [students, setStudents] = useState<Student[]>([]);
  const [p5Projects, setP5Projects] = useState<P5Project[]>([]);
  const [p5AssessmentsByProject, setP5AssessmentsByProject] = useState<
    Record<string, P5AssessmentRow[]>
  >({});

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const [dlBusy, setDlBusy] = useState<string | null>(null);
  const [dlKey, setDlKey] = useState<string | null>(null);

  // TP Template state per-mata pelajaran (hanya dipakai jika mapel lokal belum memiliki kode Dapodik)
  const [tpTemplateBySubject, setTpTemplateBySubject] = useState<
    Record<string, { name: string; buffer: ArrayBuffer }>
  >({});

  // Nilai Template Multi-File State (disimpan otomatis di IndexedDB per kelas & semester)
  const [nilaiTemplates, setNilaiTemplates] = useState<LoadedNilaiTemplate[]>([]);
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

  // Kokurikuler f_nilko_*.xlsx Template Injection state
  const [kokurikulerTemplates, setKokurikulerTemplates] = useState<LoadedKokurikulerTemplate[]>([]);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<"nilai" | "ekskul" | "kokurikuler" | null>(null);

  const classId = activeClass?.id ?? "";
  const classSlug = sanitizeFileSlug(activeClass?.name || "Kelas_SD");

  // Reset state memori saat pindah kelas/semester (kemudian dihidrasi ulang dari IndexedDB jika pernah disimpan)
  useEffect(() => {
    hydratedScopeRef.current = "";
    setTpTemplateBySubject({});
    setNilaiTemplates([]);
    setPreviewNilaiSubjectId(null);
    setSubjectGradesBySubId({});
    setStudents([]);
    setEkskulBuf(null);
    setEkskulFileName("");
    setMatchedEkskulRows([]);
    setKokurikulerTemplates([]);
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
      api.listStudents(academicYearId, classId),
    ])
      .then(async ([eks, att, projs, stuList]) => {
        if (cancelled) return;
        setEkskulRows(eks);
        setAttRows(att);
        setP5Projects(projs);
        setStudents(stuList);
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
        return (
          !checkTemplateSubjectMatch(tpl.parsed, sub).ok ||
          !validateEraporNilaiTemplateCompatibility(tpl.parsed).ok
        );
      }),
    [nilaiTemplates, subjects]
  );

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
              if (!validateEraporNilaiTemplateCompatibility(parsed).ok) continue;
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

          const restoredKokurikuler: LoadedKokurikulerTemplate[] = [];
          for (const item of cached.kokurikulerTemplates ?? []) {
            try {
              const mode = item.overwriteMode ?? "fill_empty";
              const res = await previewAndInjectEraporKokurikuler({
                templateBuffer: item.buffer,
                students,
                projects: p5Projects,
                assessmentsByProject: p5AssessmentsByProject,
                selectedProjectId: item.selectedProjectId || null,
                writeFile: false,
                overwriteMode: mode,
              });
              restoredKokurikuler.push({
                id: item.id,
                fileName: item.fileName,
                buffer: item.buffer,
                selectedProjectId: item.selectedProjectId || res.parsed.matchedProjectId || "",
                overwriteMode: mode,
                parsed: res.parsed,
              });
            } catch {
              // Abaikan cache kokurikuler yang tidak valid
            }
          }
          if (!cancelled && restoredKokurikuler.length > 0) {
            setKokurikulerTemplates(restoredKokurikuler);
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

  useEffect(() => {
    if (kokurikulerTemplates.length === 0) return;
    let cancelled = false;
    Promise.all(
      kokurikulerTemplates.map(async (tpl) => {
        try {
          const res = await previewAndInjectEraporKokurikuler({
            templateBuffer: tpl.buffer,
            students,
            projects: p5Projects,
            assessmentsByProject: p5AssessmentsByProject,
            selectedProjectId: tpl.selectedProjectId || null,
            writeFile: false,
            overwriteMode: tpl.overwriteMode,
          });
          return {
            ...tpl,
            selectedProjectId: tpl.selectedProjectId || res.parsed.matchedProjectId || "",
            parsed: res.parsed,
          };
        } catch {
          return tpl;
        }
      })
    ).then((updated) => {
      if (!cancelled) setKokurikulerTemplates(updated);
    });
    return () => {
      cancelled = true;
    };
  }, [students, p5Projects, p5AssessmentsByProject]);

  function isTpSubjectExportable(sub: Subject): boolean {
    const subTps = tpsBySubject.get(sub.id) ?? [];
    if (subTps.length === 0) return false;
    return Boolean(inferDapodikSubjectCode(sub) || tpTemplateBySubject[sub.id]);
  }

  function getCompatibleNilaiTpl(sub: Subject): LoadedNilaiTemplate | null {
    const tpl = nilaiTemplateBySubjectId.get(sub.id) ?? null;
    if (!tpl) return null;
    if (!checkTemplateSubjectMatch(tpl.parsed, sub).ok) return null;
    if (!validateEraporNilaiTemplateCompatibility(tpl.parsed).ok) return null;
    return tpl;
  }

  async function processTpTemplateFile(file: File, targetSub: Subject) {
    setErr(null);
    setMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const meta = await parseEraporTpTemplateMeta(buf);
      const targetCode = inferDapodikSubjectCode(targetSub).replace(/[^0-9]/g, "");
      const isCompatSbd =
        targetSub.code.trim().toUpperCase() === "SBD" &&
        meta.dapodikSubjectCode.startsWith("843020") &&
        targetCode.startsWith("843020");
      if (
        meta.dapodikSubjectCode.length >= 7 &&
        targetCode.length >= 7 &&
        meta.dapodikSubjectCode !== targetCode &&
        !isCompatSbd
      ) {
        throw new Error(
          `Template "${file.name}" berkode Dapodik ${meta.dapodikSubjectCode}, tidak cocok dengan ${targetSub.name} (${targetCode}).`
        );
      }
      const next = {
        ...tpTemplateBySubject,
        [targetSub.id]: { name: file.name, buffer: buf },
      };
      setTpTemplateBySubject(next);
      void saveCachedTpTemplates(academicYearId, classId, next);
      setMsg(`Template TP "${file.name}" siap untuk ${targetSub.short_name || targetSub.name}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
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
    if (!isTpSubjectExportable(sub)) {
      setErr(
        `Kode Dapodik untuk "${sub.name}" belum tersedia. Muat template f_tp.xlsx asli untuk mapel ini agar file kompatibel dengan E-Raport Dapodik.`
      );
      return;
    }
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
        `Berhasil mengunduh ${res.fileName} untuk ${sub.name} (${res.exportedCount} TP siap upload ke menu Tujuan Pembelajaran → Import TP di E-Raport Dapodik${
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
      if (!isTpSubjectExportable(sub)) continue;
      const subTps = tpsBySubject.get(sub.id) ?? [];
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
        const compat = validateEraporNilaiTemplateCompatibility(parsed);
        if (!compat.ok) {
          throw new Error(`"${file.name}": ${compat.reason}`);
        }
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
    _subId: string,
    tplId: string | null,
    idx: number,
    nextScoreStr: string
  ) {
    if (!tplId) return;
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

    setNilaiTemplates((prev) =>
      prev.map((tpl) =>
        tpl.id === tplId
          ? { ...tpl, rows: applyRowScore(tpl.rows, tpl.parsed.tpColumns.length) }
          : tpl
      )
    );
  }

  function cycleTpStatus(
    _subId: string,
    tplId: string | null,
    idx: number,
    colIndex: number
  ) {
    if (!tplId) return;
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

    setNilaiTemplates((prev) =>
      prev.map((tpl) =>
        tpl.id === tplId
          ? { ...tpl, rows: applyTpFlag(tpl.rows, tpl.parsed.tpColumns.length) }
          : tpl
      )
    );
  }

  async function handleDownloadNilaiForSubject(sub: Subject) {
    const validTpl = getCompatibleNilaiTpl(sub);
    if (!validTpl) {
      setErr(
        `Muat template f_nilai_*.xlsx asli dari E-Raport Dapodik untuk "${sub.name}" terlebih dahulu agar UUID siswa, TP, dan rombel terbawa.`
      );
      return;
    }
    const invalidRows = validTpl.rows.filter((r) => r.validStatus === "Tidak Valid").length;
    if (invalidRows > 0) {
      setPreviewNilaiSubjectId(sub.id);
      setErr(
        `${sub.name} masih memiliki ${invalidRows} baris "Tidak Valid". Perbaiki penanda T/R di Pratinjau terlebih dahulu sebelum mengunduh.`
      );
      return;
    }

    setErr(null);
    setMsg(null);
    setDlBusy(`Menyiapkan f_nilai ${sub.name}...`);
    setDlKey(`nilai:${sub.id}`);
    try {
      const built = await buildEraporNilaiExcel({
        subject: sub,
        className: activeClass?.name || "Kelas",
        parsed: validTpl.parsed,
        rows: validTpl.rows,
        templateBuffer: validTpl.buffer,
      });
      const outName = validTpl.fileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx");
      triggerExcelDownload(built.buffer, outName);
      setIsDirty(false);
      setMsg(
        `Berhasil mengunduh "${outName}" (${validTpl.rows.length} siswa, UUID Dapodik & Validasi terjamin).`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
    }
  }

  async function buildAllNilaiZipEntries(prefixDir = ""): Promise<{
    entries: ZipEntryInput[];
    skippedInvalidSubjects: string[];
  }> {
    const entries: ZipEntryInput[] = [];
    const skippedInvalidSubjects: string[] = [];
    const usedPaths = new Set<string>();
    for (const sub of subjects) {
      const validTpl = getCompatibleNilaiTpl(sub);
      if (!validTpl) continue;
      if (validTpl.rows.some((r) => r.validStatus === "Tidak Valid")) {
        skippedInvalidSubjects.push(sub.short_name || sub.name);
        continue;
      }

      const built = await buildEraporNilaiExcel({
        subject: sub,
        className: activeClass?.name || "Kelas",
        parsed: validTpl.parsed,
        rows: validTpl.rows,
        templateBuffer: validTpl.buffer,
      });
      const baseName = validTpl.fileName.replace(/(\.xlsx)?$/i, "_SIAP_IMPORT.xlsx");
      let entryPath = `${prefixDir}${baseName}`;
      let dupIdx = 2;
      while (usedPaths.has(entryPath.toLowerCase())) {
        entryPath = `${prefixDir}${baseName.replace(/\.xlsx$/i, `_${dupIdx}.xlsx`)}`;
        dupIdx += 1;
      }
      usedPaths.add(entryPath.toLowerCase());
      entries.push({ path: entryPath, data: built.buffer });
    }
    return { entries, skippedInvalidSubjects };
  }

  async function handleDownloadAllNilaiZip() {
    setZipBusy("nilai");
    setErr(null);
    setMsg(null);
    try {
      const { entries, skippedInvalidSubjects } = await buildAllNilaiZipEntries();
      if (entries.length === 0) {
        setErr(
          skippedInvalidSubjects.length > 0
            ? `Semua template Nilai masih memiliki baris "Tidak Valid" (${skippedInvalidSubjects.join(", ")}). Perbaiki di Pratinjau dahulu.`
            : "Belum ada template f_nilai_*.xlsx asli dari E-Raport Dapodik yang dimuat & siap unduh."
        );
        return;
      }
      const zipName = `Nilai_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setIsDirty(false);
      setMsg(
        `Berhasil mengunduh ${zipName} berisi ${entries.length} file f_nilai_*.xlsx terverifikasi UUID.${
          skippedInvalidSubjects.length > 0
            ? ` (${skippedInvalidSubjects.length} mapel dilewati karena masih ada baris Tidak Valid: ${skippedInvalidSubjects.join(", ")})`
            : ""
        }`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function processEkskulTemplateFile(file: File) {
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
        `Template ekstrakurikuler "${file.name}" terbaca (${res.rows.length} baris) & disimpan otomatis.`
      );
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }

  async function handlePickEkskulTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await processEkskulTemplateFile(file);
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
    if (!ekskulBuf || matchedEkskulRows.length === 0) {
      setErr(
        "Muat template f_nilai_ekskulwalas_*.xlsx atau f_nilai_ekskulguru_*.xlsx dari E-Raport Dapodik (yang memiliki baris peserta) terlebih dahulu."
      );
      return;
    }
    setErr(null);
    setDlBusy("Menyiapkan file Excel Ekstrakurikuler...");
    setDlKey("ekskul_single");
    try {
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
        setMsg(
          `File "${outName}" berhasil diunduh (nilai dikodekan 1–4 sesuai validasi E-Raport Dapodik) untuk di-import ke E-Raport Dapodik.`
        );
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
    }
  }

  async function processKokurikulerTemplateFiles(files: FileList | File[]) {
    setErr(null);
    setMsg(null);
    const list = Array.from(files);
    if (list.length === 0) return;

    const nextList = [...kokurikulerTemplates];
    const errors: string[] = [];
    let addedCount = 0;

    for (const file of list) {
      try {
        const buf = await file.arrayBuffer();
        const res = await previewAndInjectEraporKokurikuler({
          templateBuffer: buf,
          students,
          projects: p5Projects,
          assessmentsByProject: p5AssessmentsByProject,
          writeFile: false,
          overwriteMode: "fill_empty",
        });
        const item: LoadedKokurikulerTemplate = {
          id: `${file.name}::${res.parsed.kegiatanUuid || Date.now()}`,
          fileName: file.name,
          buffer: buf,
          selectedProjectId: res.parsed.matchedProjectId || "",
          overwriteMode: "fill_empty",
          parsed: res.parsed,
        };
        const existingIdx = nextList.findIndex(
          (x) =>
            (res.parsed.kegiatanUuid && x.parsed.kegiatanUuid === res.parsed.kegiatanUuid) ||
            x.fileName.toLowerCase() === file.name.toLowerCase()
        );
        if (existingIdx >= 0) {
          nextList[existingIdx] = item;
        } else {
          nextList.push(item);
        }
        addedCount++;
      } catch (e) {
        errors.push(`${file.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    setKokurikulerTemplates(nextList);
    void saveCachedKokurikulerTemplates(academicYearId, classId, nextList);

    if (errors.length > 0 && addedCount === 0) {
      setErr(errors.join(" | "));
    } else if (errors.length > 0) {
      setErr(errors.join(" | "));
      setMsg(`${addedCount} template f_nilko_*.xlsx berhasil dimuat & dipetakan.`);
    } else if (addedCount > 0) {
      setMsg(
        `${addedCount} template f_nilko_*.xlsx berhasil dimuat & dipetakan ke skala e-Rapor (MB/SB → 1, BSH → 2, SAB → 3).`
      );
    }
  }

  async function handlePickKokurikulerTemplates(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await processKokurikulerTemplateFiles(files);
    e.target.value = "";
  }

  function handleRemoveKokurikulerTemplate(tplId: string) {
    setKokurikulerTemplates((prev) => {
      const next = prev.filter((t) => t.id !== tplId);
      void saveCachedKokurikulerTemplates(academicYearId, classId, next);
      return next;
    });
  }

  function handleClearKokurikulerTemplates() {
    setKokurikulerTemplates([]);
    void saveCachedKokurikulerTemplates(academicYearId, classId, []);
    setMsg("Seluruh template f_nilko_*.xlsx tersimpan untuk kelas ini telah dibersihkan.");
  }

  async function refreshSingleKokurikulerTemplate(
    tplId: string,
    patch: { selectedProjectId?: string; overwriteMode?: "fill_empty" | "overwrite_all" }
  ) {
    const target = kokurikulerTemplates.find((t) => t.id === tplId);
    if (!target) return;
    const nextProjectId =
      patch.selectedProjectId !== undefined ? patch.selectedProjectId : target.selectedProjectId;
    const nextMode =
      patch.overwriteMode !== undefined ? patch.overwriteMode : target.overwriteMode;
    try {
      const res = await previewAndInjectEraporKokurikuler({
        templateBuffer: target.buffer,
        students,
        projects: p5Projects,
        assessmentsByProject: p5AssessmentsByProject,
        selectedProjectId: nextProjectId || null,
        writeFile: false,
        overwriteMode: nextMode,
      });
      const nextList = kokurikulerTemplates.map((t) =>
        t.id === tplId
          ? {
              ...t,
              selectedProjectId: nextProjectId,
              overwriteMode: nextMode,
              parsed: res.parsed,
            }
          : t
      );
      setKokurikulerTemplates(nextList);
      void saveCachedKokurikulerTemplates(academicYearId, classId, nextList);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleDownloadKokurikulerSingle(tpl: LoadedKokurikulerTemplate) {
    setErr(null);
    setDlBusy(`Menyiapkan ${tpl.fileName}...`);
    setDlKey(`koku_${tpl.id}`);
    try {
      const res = await previewAndInjectEraporKokurikuler({
        templateBuffer: tpl.buffer,
        students,
        projects: p5Projects,
        assessmentsByProject: p5AssessmentsByProject,
        selectedProjectId: tpl.selectedProjectId || null,
        writeFile: true,
        overwriteMode: tpl.overwriteMode,
      });
      if (res.outputBuffer) {
        const outName = tpl.fileName.replace(/(\.xlsx)?$/i, "_SIAP_IMPORT.xlsx");
        triggerExcelDownload(res.outputBuffer, outName);
        setMsg(
          `File "${outName}" berhasil diunduh (nilai kode 1–3 siap import ke menu Nilai Kokurikuler → Import Nilai Kokurikuler).`
        );
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
    }
  }

  async function buildKokurikulerZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    const entries: ZipEntryInput[] = [];
    const usedPaths = new Set<string>();
    for (const tpl of kokurikulerTemplates) {
      if (tpl.parsed.rows.length === 0) continue;
      const res = await previewAndInjectEraporKokurikuler({
        templateBuffer: tpl.buffer,
        students,
        projects: p5Projects,
        assessmentsByProject: p5AssessmentsByProject,
        selectedProjectId: tpl.selectedProjectId || null,
        writeFile: true,
        overwriteMode: tpl.overwriteMode,
      });
      if (!res.outputBuffer) continue;
      const baseName = tpl.fileName.replace(/(\.xlsx)?$/i, "_SIAP_IMPORT.xlsx");
      let entryPath = `${prefixDir}${baseName}`;
      let dupIdx = 2;
      while (usedPaths.has(entryPath.toLowerCase())) {
        entryPath = `${prefixDir}${baseName.replace(/\.xlsx$/i, `_${dupIdx}.xlsx`)}`;
        dupIdx += 1;
      }
      usedPaths.add(entryPath.toLowerCase());
      entries.push({ path: entryPath, data: res.outputBuffer });
    }
    return entries;
  }

  async function handleDownloadAllKokurikulerZip() {
    setZipBusy("kokurikuler");
    setErr(null);
    setMsg(null);
    try {
      const entries = await buildKokurikulerZipEntries();
      if (entries.length === 0) {
        setErr(
          "Belum ada template f_nilko_*.xlsx dari E-Raport Dapodik yang dimuat & siap diunduh."
        );
        return;
      }
      const zipName = `Kokurikuler_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(
        `Berhasil mengunduh ${zipName} berisi ${entries.length} file f_nilko_*.xlsx siap import ke E-Raport Dapodik.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function buildEkskulZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    const entries: ZipEntryInput[] = [];
    if (ekskulBuf && matchedEkskulRows.length > 0) {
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
    }
    return entries;
  }

  async function handleDownloadFullBundleZip() {
    setZipBusy("all");
    setErr(null);
    setMsg(null);
    try {
      const tpEntries = await buildAllTpZipEntries("1_Tujuan_Pembelajaran/");
      const { entries: nilaiEntries, skippedInvalidSubjects } =
        await buildAllNilaiZipEntries("2_Nilai_Rapor/");
      const ekskulEntries = await buildEkskulZipEntries("3_Ekstrakurikuler/");
      const kokurikulerEntries = await buildKokurikulerZipEntries("4_Kokurikuler/");
      const entries: ZipEntryInput[] = [
        ...tpEntries,
        ...nilaiEntries,
        ...ekskulEntries,
        ...kokurikulerEntries,
      ];
      if (entries.length === 0) {
        setErr(
          "Belum ada file kompatibel E-Raport Dapodik (TP berkode Dapodik, atau Nilai/Ekskul/Kokurikuler dengan template UUID asli) yang siap diunduh."
        );
        return;
      }
      const zipName = `Paket_Lengkap_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setIsDirty(false);
      setMsg(
        `Berhasil mengunduh "${zipName}" (${entries.length} file kompatibel E-Raport Dapodik: TP ${tpEntries.length}, Nilai ${nilaiEntries.length}, Ekskul ${ekskulEntries.length}, Kokurikuler ${kokurikulerEntries.length}).${
          skippedInvalidSubjects.length > 0
            ? ` Mapel Nilai dilewati karena baris Tidak Valid: ${skippedInvalidSubjects.join(", ")}.`
            : ""
        }`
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

  const readyTpSubjectsCount = subjects.filter((s) => isTpSubjectExportable(s)).length;
  const filledAttCount = attRows.filter((r) => (r.teacher_note ?? "").trim().length > 0).length;
  const kokurikulerRowsCount = Object.values(p5AssessmentsByProject).reduce(
    (acc, list) => acc + list.length,
    0
  );
  const loadedTpTemplateCount = Object.keys(tpTemplateBySubject).length;
  const templateMatchedNilaiCount = subjects.filter((s) => Boolean(getCompatibleNilaiTpl(s))).length;
  const readyNilaiSubjectsCount = subjects.filter((s) => {
    const tpl = getCompatibleNilaiTpl(s);
    return Boolean(tpl && !tpl.rows.some((r) => r.validStatus === "Tidak Valid"));
  }).length;
  const ekskulReady = Boolean(ekskulBuf) && matchedEkskulRows.length > 0;
  const kokurikulerReadyCount = kokurikulerTemplates.filter((t) => t.parsed.rows.length > 0).length;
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
    setTimeout(() => {
      document.getElementById(`erapor-sec-${stepKey}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 30);
  }

  function renderStepCompletionFooter(stepKey: SectionKey) {
    const idx = STEP_ORDER.indexOf(stepKey);
    const prevKey = idx > 0 ? STEP_ORDER[idx - 1] : null;
    const nextKey = idx < STEP_ORDER.length - 1 ? STEP_ORDER[idx + 1] : null;
    const isDone = completedSteps[stepKey];

    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {prevKey && (
          <button
            type="button"
            onClick={() => goToStep(prevKey)}
            className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2 text-[11px] font-semibold text-slate-700"
            title={`Kembali ke Langkah ${idx}`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (nextKey) {
              toggleStepCompleted(stepKey, true);
              goToStep(nextKey);
            } else {
              toggleStepCompleted(stepKey);
            }
          }}
          className={`flex-1 h-8 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold transition-colors ${
            isDone && !nextKey
              ? "bg-emerald-600 hover:bg-emerald-700 text-white"
              : "bg-[#0A0E16] hover:bg-[#1E293B] text-white"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-[#2DD4BF]" />
          <span>
            {nextKey
              ? isDone
                ? `Lanjut Langkah ${idx + 2}`
                : "Sudah di E-Raport Dapodik → Lanjut"
              : isDone
              ? "Semua Selesai ✓"
              : "Tandai Selesai ✓"}
          </span>
          {nextKey && <ArrowRight className="w-3.5 h-3.5 text-[#2DD4BF]" />}
        </button>
      </div>
    );
  }

  function renderStepGuidePanel(stepKey: SectionKey) {
    const meta = STEP_GUIDES[stepKey];
    const isTwoCol = stepKey === "tp" || stepKey === "absensi";
    const ekskulOutName = ekskulFileName
      ? ekskulFileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")
      : `f_nilai_ekskulwalas_${classSlug}_SIAP_IMPORT.xlsx`;

    return (
      <div className="rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA]/60 p-3 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-[#0A0E16] text-[#2DD4BF] px-2 py-0.5 font-mono font-bold text-[10px]">
              {meta.stepNumber}/5
            </span>
            <span className="font-bold text-slate-800 text-[11px]">
              Menu E-Raport Dapodik: <span className="text-[#0F766E]">{meta.dapodikMenu}</span>
            </span>
            <span className="rounded bg-white border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
              {meta.fileHint}
            </span>
          </div>
          {stepKey === "nilai" && !completedSteps.tp && (
            <button
              type="button"
              onClick={() => goToStep("tp")}
              className="inline-flex items-center gap-1 rounded bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>Upload TP di E-Raport Dapodik dulu →</span>
            </button>
          )}
        </div>

        <div className={`grid grid-cols-1 ${isTwoCol ? "md:grid-cols-2" : "md:grid-cols-3"} gap-2.5`}>
          {stepKey === "tp" && (
            <>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">① Unduh Excel TP (Langsung)</span>
                  <span className="font-mono text-[10px] font-bold text-[#0F766E]">
                    {readyTpSubjectsCount}/{subjects.length} siap
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug space-y-0.5">
                  <div>
                    1. Tanpa upload template — klik <strong>Unduh Semua TP (.zip)</strong> atau per mapel di bawah.
                  </div>
                  <div className="font-mono text-[10px] text-slate-700 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 truncate">
                    File: TP_ERaport_Dapodik_{classSlug}.zip (f_tp__&lt;Mapel&gt;_.xlsx)
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={readyTpSubjectsCount === 0 || zipBusy !== null}
                    onClick={handleDownloadAllTpZip}
                    className="h-8 flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 text-[11px] font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    {zipBusy === "tp" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Archive className="w-3.5 h-3.5" />
                    )}
                    <span>{zipBusy === "tp" ? "Membuat ZIP..." : "Unduh Semua TP (.zip)"}</span>
                  </button>
                  {activeYear && (
                    <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showAllSemTps}
                        onChange={(e) => setShowAllSemTps(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Sem. lain</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="font-bold text-slate-900 text-[11px]">② Upload ke E-Raport Dapodik</div>
                <ol className="text-[11px] text-slate-600 space-y-0.5 leading-snug">
                  <li>2. Buka menu <strong>Tujuan Pembelajaran → Import TP</strong> di E-Raport Dapodik.</li>
                  <li>3. Unggah seluruh file <code>f_tp__&lt;Mapel&gt;_.xlsx</code> → klik <strong>Import TP</strong> sebelum lanjut ke Nilai.</li>
                </ol>
                {renderStepCompletionFooter("tp")}
              </div>
            </>
          )}

          {stepKey === "nilai" && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget("nilai");
                }}
                onDragLeave={() => setDragTarget((c) => (c === "nilai" ? null : c))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragTarget(null);
                  const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
                    /\.xlsx$/i.test(f.name)
                  );
                  if (files.length > 0) void processLoadedNilaiFiles(files);
                }}
                className={`rounded-lg border p-2.5 flex flex-col justify-between space-y-1.5 transition-colors ${
                  dragTarget === "nilai"
                    ? "border-[#0F766E] bg-[#CCFBF1] ring-2 ring-[#2DD4BF]/60"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">① Ambil &amp; Muat Format E-Raport Dapodik</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      templateMatchedNilaiCount > 0
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {templateMatchedNilaiCount}/{subjects.length} UUID
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug">
                  1. Buka menu <strong>Input Nilai Rapor → Import Nilai Rapor</strong> → klik{" "}
                  <strong>Download Format Nilai Kelas ini</strong> (<code>f_nilai_*.xlsx</code>), lalu muat ke sini{" "}
                  <em>(tersimpan otomatis)</em>.
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="h-8 flex-1 inline-flex items-center justify-center gap-1.5 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 text-[11px] font-bold text-[#0A0E16] cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span>Jatuhkan / Pilih f_nilai_*.xlsx</span>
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
                      className="h-8 w-8 inline-flex items-center justify-center rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700"
                      title="Hapus semua template nilai tersimpan"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">② Cek Valid &amp; Unduh</span>
                  <span className="font-mono text-[10px] font-bold text-[#0F766E]">
                    {readyNilaiSubjectsCount}/{subjects.length} siap
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug space-y-0.5">
                  <div>
                    2. Pastikan <strong>Valid</strong> &amp; <strong>UUID Asli ✓</strong> (klik <em>Perbaiki T/R</em> bila merah), lalu unduh.
                  </div>
                  <div className="font-mono text-[10px] text-slate-700 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 truncate">
                    File: Nilai_ERaport_Dapodik_{classSlug}.zip (*_SIAP_IMPORT.xlsx)
                  </div>
                </div>
                <button
                  type="button"
                  disabled={readyNilaiSubjectsCount === 0 || zipBusy !== null}
                  onClick={handleDownloadAllNilaiZip}
                  className="h-8 w-full inline-flex items-center justify-center gap-1.5 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 text-[11px] font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                >
                  {zipBusy === "nilai" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                  <span>{zipBusy === "nilai" ? "Membuat ZIP..." : "Unduh Semua Nilai (.zip)"}</span>
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="font-bold text-slate-900 text-[11px]">③ Upload ke E-Raport Dapodik</div>
                <div className="text-[11px] text-slate-600 leading-snug">
                  3. Kembali ke menu <strong>Input Nilai Rapor → Import Nilai Rapor</strong> → pilih file{" "}
                  <code>*_SIAP_IMPORT.xlsx</code> → <strong>Import Nilai</strong> → Simpan.
                </div>
                {renderStepCompletionFooter("nilai")}
              </div>
            </>
          )}

          {stepKey === "ekskul" && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget("ekskul");
                }}
                onDragLeave={() => setDragTarget((c) => (c === "ekskul" ? null : c))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragTarget(null);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void processEkskulTemplateFile(f);
                }}
                className={`rounded-lg border p-2.5 flex flex-col justify-between space-y-1.5 transition-colors ${
                  dragTarget === "ekskul"
                    ? "border-[#0F766E] bg-[#CCFBF1] ring-2 ring-[#2DD4BF]/60"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">① Ambil &amp; Muat Format E-Raport Dapodik</span>
                  {ekskulBuf && (
                    <button
                      type="button"
                      onClick={handleClearEkskulTemplate}
                      className="text-rose-600 hover:text-rose-800"
                      title="Hapus template"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="text-[11px] text-slate-600 leading-snug">
                  1. Pastikan peserta &gt; 0, buka menu <strong>Wali Kelas → Input Nilai Ekskul</strong> (<code>f_nilai_ekskulwalas_*.xlsx</code>) atau{" "}
                  <strong>Pembina → Input Nilai Ekskul</strong> (<code>f_nilai_ekskulguru_*.xlsx</code>) → klik <strong>Format Nilai</strong>, lalu muat ke sini.
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="h-8 flex-1 min-w-0 inline-flex items-center gap-1.5 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 text-[11px] font-bold text-[#0A0E16] cursor-pointer">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    <span className="truncate">
                      {ekskulFileName || "Jatuhkan / Pilih f_nilai_ekskul*.xlsx"}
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
                    className="h-8 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-semibold text-slate-800"
                    title="Mode isi template"
                  >
                    <option value="fill_empty">Isi kosong</option>
                    <option value="overwrite_all">Timpa semua</option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">② Unduh File Ekskul</span>
                  <span className={`font-mono text-[10px] font-bold ${ekskulReady ? "text-[#0F766E]" : "text-amber-700"}`}>
                    {ekskulReady ? `${matchedEkskulRows.length} siap` : "Butuh template"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug space-y-0.5">
                  <div>2. Pilih mode pengisian lalu unduh file siap import.</div>
                  <div
                    className="font-mono text-[10px] text-slate-700 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 truncate"
                    title={ekskulOutName}
                  >
                    File: {ekskulOutName}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!ekskulReady || dlKey === "ekskul_single"}
                  onClick={handleDownloadEkskul}
                  className="h-8 w-full inline-flex items-center justify-center gap-1.5 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 text-[11px] font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                  title={ekskulReady ? `Unduh ${ekskulOutName}` : "Muat template f_nilai_ekskulwalas_*.xlsx dari E-Raport Dapodik terlebih dahulu"}
                >
                  {dlKey === "ekskul_single" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{ekskulReady ? "Unduh .xlsx" : "Muat Template Dulu"}</span>
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="font-bold text-slate-900 text-[11px]">③ Upload ke E-Raport Dapodik</div>
                <div className="text-[11px] text-slate-600 leading-snug">
                  3. Kembali ke menu <strong>Input Nilai Ekskul</strong> (Wali Kelas atau Pembina) → pilih{" "}
                  <code>{ekskulOutName}</code> → <strong>Import Nilai</strong> → Simpan. <em>(Kolom nilai otomatis dikodekan 1–4)</em>
                </div>
                {renderStepCompletionFooter("ekskul")}
              </div>
            </>
          )}

          {stepKey === "absensi" && (
            <>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">① Salin Data (Tanpa Excel)</span>
                  <span className="font-mono text-[10px] font-bold text-[#0F766E]">
                    {filledAttCount}/{attRows.length} terisi
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug">
                  1. Tanpa file Excel — klik tombol salin di bawah, atau klik angka <strong>S / I / A</strong> &amp; tombol{" "}
                  <strong>Salin</strong> di setiap siswa.
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={attRows.length === 0}
                    onClick={() =>
                      handleCopyText(
                        "att_all_notes",
                        buildAttendanceNotesPlainText({
                          className: activeClass?.name ?? "",
                          rows: attRows,
                        })
                      )
                    }
                    className="h-8 flex-1 inline-flex items-center justify-center gap-1 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-2.5 text-[11px] font-bold disabled:opacity-50"
                  >
                    {copiedId === "att_all_notes" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === "att_all_notes" ? "Tersalin" : "Salin Semua Catatan"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={attRows.length === 0}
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
                    className="h-8 inline-flex items-center justify-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-[11px] font-bold text-slate-800 disabled:opacity-50"
                  >
                    {copiedId === "att_all_sia" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === "att_all_sia" ? "Tersalin" : "Salin Tabel S/I/A"}</span>
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="font-bold text-slate-900 text-[11px]">② Tempel &amp; Simpan di E-Raport Dapodik</div>
                <ol className="text-[11px] text-slate-600 space-y-0.5 leading-snug">
                  <li>2. Di E-Raport Dapodik, buka menu <strong>Wali Kelas → Input Kehadiran</strong> dan menu <strong>Wali Kelas → Input Catatan Walas</strong>.</li>
                  <li>3. Tempel hasil salinan pada kelas aktif lalu klik <strong>Simpan Data</strong>.</li>
                </ol>
                {renderStepCompletionFooter("absensi")}
              </div>
            </>
          )}

          {stepKey === "kokurikuler" && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget("kokurikuler");
                }}
                onDragLeave={() => setDragTarget((c) => (c === "kokurikuler" ? null : c))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragTarget(null);
                  if (e.dataTransfer.files?.length) {
                    void processKokurikulerTemplateFiles(e.dataTransfer.files);
                  }
                }}
                className={`rounded-lg border p-2.5 flex flex-col justify-between space-y-1.5 transition-colors ${
                  dragTarget === "kokurikuler"
                    ? "border-[#0F766E] bg-[#CCFBF1] ring-2 ring-[#2DD4BF]/60"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">① Ambil &amp; Muat Format E-Raport Dapodik</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      kokurikulerReadyCount > 0
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {kokurikulerReadyCount} file
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug">
                  1. Buka menu <strong>Nilai Kokurikuler → Import Nilai Kokurikuler</strong> → klik{" "}
                  <strong>Download Format Kelompok ini</strong> (<code>f_nilko_*.xlsx</code>), lalu muat ke sini <em>(bisa banyak kegiatan &amp; tersimpan otomatis)</em>.
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="h-8 flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 text-[11px] font-bold text-[#0A0E16] cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    <span className="truncate">Jatuhkan / Pilih f_nilko_*.xlsx</span>
                    <input
                      type="file"
                      accept=".xlsx"
                      multiple
                      onChange={handlePickKokurikulerTemplates}
                      className="hidden"
                    />
                  </label>
                  {kokurikulerTemplates.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearKokurikulerTemplates}
                      className="h-8 w-8 inline-flex items-center justify-center rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700"
                      title="Hapus semua template f_nilko_*.xlsx tersimpan"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-900 text-[11px]">② Unduh File Import / Salin</span>
                  <span className={`font-mono text-[10px] font-bold ${kokurikulerReadyCount > 0 ? "text-[#0F766E]" : "text-amber-700"}`}>
                    {kokurikulerReadyCount > 0 ? `${kokurikulerReadyCount} siap` : "Butuh f_nilko"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 leading-snug space-y-0.5">
                  <div>
                    2. Rubrik otomatis dipetakan ke kode resmi (<strong>MB / SB → 1 Berkembang</strong>, <strong>BSH → 2 Cakap</strong>, <strong>SAB → 3 Mahir</strong>).
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={kokurikulerReadyCount === 0 || zipBusy !== null}
                    onClick={handleDownloadAllKokurikulerZip}
                    className="h-8 flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-2.5 text-[11px] font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    {zipBusy === "kokurikuler" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Archive className="w-3.5 h-3.5" />
                    )}
                    <span>{zipBusy === "kokurikuler" ? "ZIP..." : "Unduh Excel (.zip)"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={kokurikulerRowsCount === 0}
                    onClick={() =>
                      handleCopyText(
                        "koku_all",
                        buildKokurikulerNotesPlainText({
                          className: activeClass?.name ?? "",
                          projects: p5Projects,
                          assessmentsByProject: p5AssessmentsByProject,
                        })
                      )
                    }
                    className="h-8 inline-flex items-center justify-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-[11px] font-bold text-slate-800 disabled:opacity-50"
                  >
                    {copiedId === "koku_all" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === "koku_all" ? "Tersalin" : "Salin Deskripsi"}</span>
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-col justify-between space-y-1.5">
                <div className="font-bold text-slate-900 text-[11px]">③ Upload ke E-Raport Dapodik</div>
                <ol className="text-[11px] text-slate-600 space-y-0.5 leading-snug">
                  <li>3. Unggah <code>*_SIAP_IMPORT.xlsx</code> di menu <strong>Nilai Kokurikuler → Import Nilai Kokurikuler</strong>.</li>
                  <li>4. Buka <strong>Deskripsi Kokurikuler</strong> → klik <em>Generate Otomatis</em> atau tempel catatan di bawah lalu <strong>Simpan</strong>.</li>
                </ol>
                {renderStepCompletionFooter("kokurikuler")}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 w-full">
      {/* Stepper Header Ringkas + 5 Tab Langkah Interaktif */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3 sm:p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0">
              <FileUp className="w-4 h-4" />
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink truncate">
                Ekspor ke E-Raport Dapodik
              </h3>
              <span className="rounded-md bg-[#CCFBF1] border border-[#0F766E]/30 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F766E]">
                {completedStepsCount}/5 Selesai
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionButton
              variant="primary"
              disabled={zipBusy !== null}
              loading={zipBusy === "all"}
              loadingText="ZIP..."
              icon={<Archive className="w-3.5 h-3.5" />}
              onClick={handleDownloadFullBundleZip}
            >
              Unduh Semua (.zip)
            </ActionButton>
          </div>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-[#2DD4BF] transition-all duration-300"
            style={{ width: `${(completedStepsCount / 5) * 100}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 text-xs">
          {(
            [
              {
                key: "tp" as SectionKey,
                label: STEP_GUIDES.tp.shortTitle,
                badge: `${readyTpSubjectsCount}/${subjects.length}`,
              },
              {
                key: "nilai" as SectionKey,
                label: STEP_GUIDES.nilai.shortTitle,
                badge: `${templateMatchedNilaiCount}/${subjects.length} UUID`,
              },
              {
                key: "ekskul" as SectionKey,
                label: STEP_GUIDES.ekskul.shortTitle,
                badge: ekskulReady ? `${matchedEkskulRows.length} siap` : "Butuh tpl",
              },
              {
                key: "absensi" as SectionKey,
                label: STEP_GUIDES.absensi.shortTitle,
                badge: `${filledAttCount}/${attRows.length}`,
              },
              {
                key: "kokurikuler" as SectionKey,
                label: STEP_GUIDES.kokurikuler.shortTitle,
                badge:
                  kokurikulerReadyCount > 0
                    ? `${kokurikulerReadyCount} file`
                    : `${p5Projects.length} keg.`,
              },
            ] as const
          ).map((item) => {
            const isCurrent = activeStep === item.key;
            const isDone = completedSteps[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => goToStep(item.key)}
                className={`rounded-lg border px-2.5 py-2 transition-colors flex items-center justify-between gap-1.5 ${
                  isCurrent
                    ? "border-[#0F766E] bg-[#CCFBF1] ring-2 ring-[#2DD4BF]/50"
                    : isDone
                    ? "border-emerald-300 bg-emerald-50 hover:bg-emerald-100/70"
                    : "border-wan-line bg-wan-mist hover:border-[#0F766E] hover:bg-[#CCFBF1]/60"
                }`}
              >
                <span className="font-bold text-wan-ink inline-flex items-center gap-1 truncate">
                  {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-mono text-[10px] font-bold text-[#0F766E] shrink-0">
                  {item.badge}
                </span>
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
      {activeStep === "tp" && (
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
        </div>

        <div className="p-3.5 sm:p-4 space-y-3">
            {renderStepGuidePanel("tp")}
            {loadedTpTemplateCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-slate-700">Template Dimuat:</span>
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
                            {isTpSubjectExportable(sub) ? (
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
                            ) : (
                              <label className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 px-2.5 font-bold cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                <span>Muat f_tp.xlsx</span>
                                <input
                                  type="file"
                                  accept=".xlsx"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = "";
                                    if (f) void processTpTemplateFile(f, sub);
                                  }}
                                  className="hidden"
                                />
                              </label>
                            )}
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
                              <div>
                                {sub.name}{" "}
                                <span className="font-mono text-[11px] text-slate-500">({sub.code})</span>
                              </div>
                              {subTps.length > 0 && (
                                <div className="text-[10px] font-mono text-[#0F766E] truncate max-w-[300px]">
                                  File: f_tp__{sub.name.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "")}_.xlsx
                                </div>
                              )}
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
                                  {isTpSubjectExportable(sub) ? (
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
                                  ) : (
                                    <label
                                      className="h-8 inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 px-2.5 font-bold cursor-pointer"
                                      title="Kode mapel Dapodik kosong — muat template f_tp.xlsx mapel ini dari E-Raport Dapodik"
                                    >
                                      <Upload className="w-3.5 h-3.5" />
                                      <span>Muat f_tp.xlsx</span>
                                      <input
                                        type="file"
                                        accept=".xlsx"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          e.target.value = "";
                                          if (f) void processTpTemplateFile(f, sub);
                                        }}
                                        className="hidden"
                                      />
                                    </label>
                                  )}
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
      </section>
      )}

      {/* BAGIAN 2: DAFTAR LENGKAP EKSPOR NILAI RAPOR PER MATA PELAJARAN (SEPERTI TP) */}
      {activeStep === "nilai" && (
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
        </div>

        <div className="p-3.5 sm:p-4 space-y-3">
            {renderStepGuidePanel("nilai")}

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
                    const tpl = getCompatibleNilaiTpl(sub);
                    const entry = tpl;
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
                    const canDownloadNilai = Boolean(tpl && invalidRowsCount === 0);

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
                          {canDownloadNilai ? (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 px-2 py-0.5 font-bold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" /> {validRowsCount} Valid
                            </span>
                          ) : tpl ? (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded bg-rose-100 border border-rose-300 text-rose-900 px-2 py-0.5 font-bold text-[11px]">
                              <AlertTriangle className="w-3 h-3" /> {invalidRowsCount} Cek T/R
                            </span>
                          ) : (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 text-amber-950 px-2 py-0.5 font-bold text-[11px]">
                              Butuh Template
                            </span>
                          )}
                        </div>

                        {tpl ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewNilaiSubjectId(isPreview ? null : sub.id)
                              }
                              className={`h-9 inline-flex items-center justify-center rounded-lg border px-2.5 font-semibold ${
                                isPreview
                                  ? "border-[#0F766E] bg-white text-[#0A0E16]"
                                  : invalidRowsCount > 0
                                  ? "border-rose-400 bg-rose-50 text-rose-900"
                                  : "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                              }`}
                            >
                              {isPreview ? "Tutup Pratinjau" : invalidRowsCount > 0 ? "Perbaiki T/R" : "Pratinjau"}
                            </button>
                            <button
                              type="button"
                              disabled={!canDownloadNilai || dlKey === `nilai:${sub.id}`}
                              onClick={() => handleDownloadNilaiForSubject(sub)}
                              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                            >
                              {dlKey === `nilai:${sub.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {dlKey === `nilai:${sub.id}`
                                  ? "Menyiapkan..."
                                  : invalidRowsCount > 0
                                  ? "Belum Valid"
                                  : "Unduh f_nilai.xlsx"}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <label className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3 font-bold cursor-pointer">
                            <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                            <span>Muat f_nilai_*.xlsx dari E-Raport Dapodik</span>
                            <input
                              type="file"
                              accept=".xlsx"
                              onChange={(e) => handlePickNilaiTemplateForSubject(sub, e)}
                              className="hidden"
                            />
                          </label>
                        )}

                        {isPreview && entry && (
                          <div className="rounded-lg border border-wan-line bg-white overflow-hidden">
                            <div className="px-3 py-2 bg-wan-mist border-b border-wan-line flex items-center justify-between gap-2">
                              <span className="font-bold text-[#0A0E16] truncate">
                                {tpl.fileName} ({validRowsCount} Valid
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
                        const tpl = getCompatibleNilaiTpl(sub);
                        const entry = tpl;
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
                        const canDownloadNilai = Boolean(tpl && invalidRowsCount === 0);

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
                                  <div className="text-[10px] font-mono text-[#0F766E] truncate max-w-[320px]">
                                    File: {tpl.fileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx")}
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
                                  {tpl ? (
                                    <>
                                      <span
                                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-bold text-[11px] border ${
                                          invalidRowsCount > 0
                                            ? "bg-rose-100 border-rose-300 text-rose-900"
                                            : "bg-emerald-100 border-emerald-300 text-emerald-900"
                                        }`}
                                      >
                                        {invalidRowsCount > 0 ? (
                                          <AlertTriangle className="w-3 h-3" />
                                        ) : (
                                          <CheckCircle2 className="w-3 h-3" />
                                        )}
                                        {validRowsCount} Valid
                                        {invalidRowsCount > 0 ? ` · ${invalidRowsCount} Tidak Valid` : ""}
                                      </span>
                                      <span
                                        className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-bold bg-[#CCFBF1] border border-[#0F766E]/40 text-[#0F766E]"
                                        title="Memiliki UUID siswa, rombel, dan TP asli dari E-Raport Dapodik"
                                      >
                                        UUID Asli ✓
                                      </span>
                                    </>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 text-amber-950 px-2 py-0.5 font-bold text-[11px]">
                                      Butuh f_nilai_*.xlsx
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap space-x-1.5">
                                {tpl ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewNilaiSubjectId(isPreview ? null : sub.id)
                                      }
                                      className={`h-8 inline-flex items-center gap-1 rounded-md border px-2.5 font-semibold ${
                                        isPreview
                                          ? "border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16]"
                                          : invalidRowsCount > 0
                                          ? "border-rose-400 bg-rose-50 hover:bg-rose-100 text-rose-900"
                                          : "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                                      }`}
                                    >
                                      {isPreview
                                        ? "Tutup"
                                        : invalidRowsCount > 0
                                        ? "Perbaiki T/R"
                                        : "Pratinjau"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!canDownloadNilai || dlKey === `nilai:${sub.id}`}
                                      onClick={() => handleDownloadNilaiForSubject(sub)}
                                      title={
                                        canDownloadNilai
                                          ? "Unduh f_nilai.xlsx siap import ke E-Raport Dapodik"
                                          : "Perbaiki baris Tidak Valid pada Pratinjau sebelum mengunduh"
                                      }
                                      className="h-8 inline-flex items-center gap-1 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                                    >
                                      {dlKey === `nilai:${sub.id}` ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Download className="w-3.5 h-3.5" />
                                      )}
                                      <span>
                                        {dlKey === `nilai:${sub.id}`
                                          ? "Menyiapkan..."
                                          : invalidRowsCount > 0
                                          ? "Belum Valid"
                                          : "Unduh f_nilai.xlsx"}
                                      </span>
                                    </button>
                                  </>
                                ) : (
                                  <label className="h-8 inline-flex items-center gap-1.5 rounded-md border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3 font-bold cursor-pointer">
                                    <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                                    <span>Muat f_nilai_*.xlsx</span>
                                    <input
                                      type="file"
                                      accept=".xlsx"
                                      onChange={(e) => handlePickNilaiTemplateForSubject(sub, e)}
                                      className="hidden"
                                    />
                                  </label>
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
                                        {tpl.fileName})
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
      </section>
      )}

      {/* BAGIAN 3: FORMAT EKSTRAKURIKULER */}
      {activeStep === "ekskul" && (
      <section
        id="erapor-sec-ekskul"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Award className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              3. Format Ekstrakurikuler (f_nilai_ekskulwalas_*.xlsx / f_nilai_ekskulguru_*.xlsx)
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                ekskulReady
                  ? "bg-emerald-100 border-emerald-300 text-emerald-900"
                  : "bg-amber-100 border-amber-300 text-amber-950"
              }`}
            >
              {ekskulReady ? `${matchedEkskulRows.length} Baris Siap Unduh` : "Perlu Template E-Raport Dapodik"}
            </span>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3">
            {renderStepGuidePanel("ekskul")}

            {ekskulBuf && matchedEkskulRows.length === 0 ? (
              <EmptyStateBanner
                title="Template Ekstrakurikuler Tidak Memiliki Baris Peserta"
                description="Tambahkan peserta ekstrakurikuler di E-Raport Dapodik terlebih dahulu."
              />
            ) : ekskulBuf && matchedEkskulRows.length > 0 ? (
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
                          {(() => {
                            const code = ekskulPredicateToEraporCode(r.predicate);
                            return code ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="rounded bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 font-mono text-[10px] text-emerald-900">
                                  Kode {code}
                                </span>
                                <span>{r.predicate}</span>
                              </span>
                            ) : (
                              r.predicate || "-"
                            );
                          })()}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">{r.description || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
      </section>
      )}

      {/* BAGIAN 4: SALIN CEPAT ABSENSI & CATATAN WALI KELAS (TANPA IMPORT EXCEL DAPODIK) */}
      {activeStep === "absensi" && (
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
        </div>

        <div className="p-3.5 sm:p-4 space-y-3">
            {renderStepGuidePanel("absensi")}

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
      </section>
      )}

      {/* BAGIAN 5: INTEGRASI IMPORT EXCEL KOKURIKULER (f_nilko_*.xlsx) & SALIN DESKRIPSI */}
      {activeStep === "kokurikuler" && (
      <section
        id="erapor-sec-kokurikuler"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              5. Kokurikuler SD — Import Excel (f_nilko_*.xlsx) &amp; Salin Deskripsi
            </span>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                kokurikulerReadyCount > 0 || kokurikulerRowsCount > 0
                  ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
                  : "bg-amber-100 border border-amber-300 text-amber-950"
              }`}
            >
              {kokurikulerReadyCount > 0
                ? `${kokurikulerReadyCount} Template f_nilko Siap Unduh · ${p5Projects.length} Kegiatan`
                : `${p5Projects.length} Kegiatan · ${kokurikulerRowsCount} Baris Penilaian`}
            </span>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3">
            {renderStepGuidePanel("kokurikuler")}

            {kokurikulerTemplates.length > 0 && (
              <div className="space-y-3">
                {kokurikulerTemplates.map((tpl) => {
                  const matchedStudentsCount = tpl.parsed.rows.filter((r) => r.matched).length;
                  const filledCellsCount = tpl.parsed.rows.reduce(
                    (acc, r) => acc + r.cells.filter((c) => Boolean(c.code)).length,
                    0
                  );
                  const totalCellsCount =
                    tpl.parsed.rows.length * Math.max(tpl.parsed.dimensions.length, 1);
                  const outName = tpl.fileName.replace(/(\.xlsx)?$/i, "_SIAP_IMPORT.xlsx");
                  return (
                    <div
                      key={tpl.id}
                      className="rounded-lg border border-[#0F766E]/40 bg-white overflow-hidden shadow-sm"
                    >
                      <div className="px-3 py-2.5 bg-[#F0FDFA] border-b border-[#0F766E]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <FileSpreadsheet className="w-4 h-4 text-[#0F766E] shrink-0" />
                            <span className="font-bold text-slate-900 truncate">
                              {tpl.parsed.activityTitle}
                            </span>
                            <span className="rounded bg-white border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                              {tpl.fileName}
                            </span>
                            <span className="rounded bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-900">
                              {matchedStudentsCount}/{tpl.parsed.rows.length} siswa · {filledCellsCount}/{totalCellsCount} sel terisi
                            </span>
                          </div>
                          {tpl.parsed.goalText && (
                            <div className="text-[11px] text-slate-600 line-clamp-1">
                              Tujuan: {tpl.parsed.goalText}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={tpl.selectedProjectId}
                            onChange={(e) =>
                              void refreshSingleKokurikulerTemplate(tpl.id, {
                                selectedProjectId: e.target.value,
                              })
                            }
                            className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-800 max-w-[230px]"
                            title="Kegiatan Kokurikuler sumber nilai dari WanDrone"
                          >
                            <option value="">-- Pilih Kegiatan Sumber --</option>
                            {p5Projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.project_title}
                              </option>
                            ))}
                          </select>
                          <select
                            value={tpl.overwriteMode}
                            onChange={(e) =>
                              void refreshSingleKokurikulerTemplate(tpl.id, {
                                overwriteMode: e.target.value as "fill_empty" | "overwrite_all",
                              })
                            }
                            className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-800"
                            title="Mode pengisian sel"
                          >
                            <option value="fill_empty">Isi kosong</option>
                            <option value="overwrite_all">Timpa semua</option>
                          </select>
                          <button
                            type="button"
                            disabled={dlKey === `koku_${tpl.id}` || tpl.parsed.rows.length === 0}
                            onClick={() => void handleDownloadKokurikulerSingle(tpl)}
                            className="h-8 inline-flex items-center gap-1.5 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 text-[11px] font-bold disabled:bg-slate-200 disabled:text-slate-500"
                            title={`Unduh ${outName}`}
                          >
                            {dlKey === `koku_${tpl.id}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            <span>Unduh .xlsx</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveKokurikulerTemplate(tpl.id)}
                            className="h-8 w-8 inline-flex items-center justify-center rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700"
                            title="Hapus template ini"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto max-h-80 overflow-y-auto">
                        <table className="w-full text-xs min-w-[620px]">
                          <thead className="bg-slate-100 text-slate-800 border-b border-slate-300 sticky top-0 z-10">
                            <tr>
                              <th className="px-3 py-2 text-left w-10">No</th>
                              <th className="px-3 py-2 text-left min-w-[160px]">Nama Siswa</th>
                              <th className="px-3 py-2 text-left w-28">NISN</th>
                              {tpl.parsed.dimensions.map((d) => (
                                <th key={d.colIndex} className="px-3 py-2 text-center min-w-[140px]">
                                  <div className="capitalize">{d.dimensionName}</div>
                                  {d.subdimensionName && (
                                    <div className="text-[10px] font-normal text-slate-600">
                                      {d.subdimensionName}
                                    </div>
                                  )}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {tpl.parsed.rows.map((r) => (
                              <tr key={r.rowIndex} className="even:bg-slate-50">
                                <td className="px-3 py-1.5 font-mono">{r.no}</td>
                                <td className="px-3 py-1.5 font-semibold text-slate-900">
                                  <span>{r.studentName}</span>
                                  {!r.matched && (
                                    <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-900">
                                      Belum cocok
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-1.5 font-mono text-slate-600">
                                  {r.nisn || "-"}
                                </td>
                                {r.cells.map((cell) => {
                                  const label =
                                    cell.code === "1"
                                      ? "Berkembang"
                                      : cell.code === "2"
                                      ? "Cakap"
                                      : cell.code === "3"
                                      ? "Mahir"
                                      : "";
                                  return (
                                    <td key={cell.colIndex} className="px-3 py-1.5 text-center">
                                      {cell.code ? (
                                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[11px] font-bold text-emerald-950">
                                          <span className="font-mono">{cell.code}</span>
                                          <span>({label})</span>
                                          {cell.wandroneLevel && (
                                            <span className="font-mono text-[9px] text-emerald-700">
                                              · {cell.wandroneLevel}
                                            </span>
                                          )}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400">-</span>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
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
                <div className="space-y-3">
                  {p5Projects.map((proj) => {
                    const pRows = p5AssessmentsByProject[proj.id] ?? [];
                    const rubricDesc: Record<string, string> = {
                      MB: "Berkembang (Manual · MB)",
                      SB: "1 (Berkembang)",
                      BSH: "2 (Cakap)",
                      SAB: "3 (Mahir)",
                      Berkembang: "1 (Berkembang)",
                      Cakap: "2 (Cakap)",
                      Mahir: "3 (Mahir)",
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
      </section>
      )}
    </div>
  );
}
