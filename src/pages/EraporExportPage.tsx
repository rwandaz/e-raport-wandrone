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
  Compass,
  Copy,
  Download,
  Eye,
  EyeOff,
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
  checkTemplateSubjectMatch,
  inferCoreSubjectKey,
  isCompatibleSubjectKeys,
} from "../utils/eraporSyncProtections";
import {
  buildAttendanceAndNotesExcel,
  buildAttendanceNotesPlainText,
  buildEkskulRecapExcel,
  buildKokurikulerNotesPlainText,
  buildKokurikulerRecapExcel,
  downloadEntriesAsZip,
  type ZipEntryInput,
} from "../utils/eraporZipExport";

type SectionKey = "tp" | "nilai" | "ekskul" | "absensi" | "kokurikuler";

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

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [allTps, setAllTps] = useState<TujuanPembelajaran[]>([]);
  const [showAllSemTps, setShowAllSemTps] = useState(false);
  const [previewTpSubjectId, setPreviewTpSubjectId] = useState<string | null>(null);

  const [nilaiSubjectId, setNilaiSubjectId] = useState("");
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

  // Nilai Template Multi-File State
  const [nilaiTemplates, setNilaiTemplates] = useState<LoadedNilaiTemplate[]>([]);
  const [activeNilaiTplId, setActiveNilaiTplId] = useState<string>("");
  const [isDirty, setIsDirty] = useState(false);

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

  // Bersihkan seluruh template yang diunggah saat pindah kelas atau semester agar tidak tercampur
  useEffect(() => {
    setTpTemplateBySubject({});
    setNilaiTemplates([]);
    setActiveNilaiTplId("");
    setEkskulBuf(null);
    setEkskulFileName("");
    setMatchedEkskulRows([]);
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
          setNilaiSubjectId((prev) => (prev && sList.some((s) => s.id === prev) ? prev : sList[0].id));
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
      api.listStudents(academicYearId, classId),
      api.listStudentExtracurriculars(classId),
      api.listAttendanceAndNotes(classId, "AKHIR_SEMESTER"),
      api.listP5Projects(academicYearId, activeClass?.grade_level_id),
    ])
      .then(async ([stuList, eks, att, projs]) => {
        if (cancelled) return;
        setStudents(stuList);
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

  const nisnByEnrollmentId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of students) {
      if (s.enrollment_id && s.nisn?.trim()) {
        map[s.enrollment_id] = s.nisn.trim();
      }
    }
    return map;
  }, [students]);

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

  const allSectionsOpen =
    openSections.tp &&
    openSections.nilai &&
    openSections.ekskul &&
    openSections.absensi &&
    openSections.kokurikuler;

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
    setTpTemplateBySubject((prev) => ({
      ...prev,
      [targetSub.id]: { name: file.name, buffer: buf },
    }));
    setMsg(
      `Template TP asli "${file.name}" dimuat khusus untuk ${targetSub.name} (tidak menimpa mapel lain).`
    );
    setErr(null);
  }

  function clearTpTemplateForSubject(subId: string) {
    setTpTemplateBySubject((prev) => {
      const next = { ...prev };
      delete next[subId];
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

  async function handlePickNilaiTemplates(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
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
        const matchedSubId = guessSubjectIdForParsedNilai(parsed, file.name, subjects);
        if (!matchedSubId) unmatchedSubCount++;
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
      setNilaiTemplates((prev) => {
        const merged = [...prev];
        for (const item of loadedList) {
          const existingIdx = merged.findIndex(
            (m) => m.fileName.toLowerCase() === item.fileName.toLowerCase()
          );
          if (existingIdx >= 0) {
            merged[existingIdx] = item;
          } else {
            merged.push(item);
          }
        }
        return merged;
      });
      if (loadedList[0]) {
        setActiveNilaiTplId(loadedList[0].id);
        setNilaiSubjectId(loadedList[0].matchedSubjectId);
      }
      if (unmatchedSubCount > 0) {
        setErr(
          `${unmatchedSubCount} file template tidak dapat ditebak mapelnya secara otomatis. Pilih "Mata Pelajaran Sumber Nilai" yang sesuai sebelum mengunduh agar tidak salah mapel.`
        );
      } else {
        setMsg(
          `${loadedList.length} template nilai f_nilai_*.xlsx terbaca dan otomatis dicocokkan dengan nilai mata pelajaran.`
        );
      }
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    } finally {
      setDlBusy(null);
    }
  }

  function handleRemoveNilaiTemplate(tplId: string) {
    setNilaiTemplates((prev) => {
      const next = prev.filter((t) => t.id !== tplId);
      if (activeNilaiTplId === tplId) {
        setActiveNilaiTplId(next[0]?.id ?? "");
        setNilaiSubjectId(next[0]?.matchedSubjectId ?? subjects[0]?.id ?? "");
      }
      return next;
    });
  }

  async function handleRemapActiveTemplateSubject(nextSubId: string) {
    setNilaiSubjectId(nextSubId);
    if (!activeNilaiTemplate || !classId) return;
    setErr(null);
    try {
      const gradeRows = nextSubId
        ? await api.listSubjectGrades(academicYearId, classId, nextSubId, "AKHIR_SEMESTER")
        : [];
      const subTps = nextSubId ? tpsBySubject.get(nextSubId) ?? [] : [];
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
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  function updateMatchedNilaiScore(idx: number, nextScoreStr: string) {
    if (!activeNilaiTemplate) return;
    let score: number | null = null;
    if (nextScoreStr.trim() !== "") {
      const parsedNum = Number(nextScoreStr.replace(",", "."));
      if (!Number.isFinite(parsedNum)) return;
      score = Math.max(0, Math.min(100, Math.round(parsedNum)));
    }
    setIsDirty(true);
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
    setIsDirty(true);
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
    const matchedSub = subjects.find((s) => s.id === activeNilaiTemplate.matchedSubjectId);
    if (!matchedSub) {
      setErr("Pilih Mata Pelajaran Sumber Nilai yang sesuai terlebih dahulu sebelum mengunduh.");
      return;
    }
    const subCheck = checkTemplateSubjectMatch(activeNilaiTemplate.parsed, matchedSub);
    if (!subCheck.ok) {
      setErr(subCheck.reason || "Mapel template tidak cocok dengan mapel yang dipilih.");
      return;
    }
    setErr(null);
    setMsg(null);
    setDlBusy(`Menyiapkan file ${activeNilaiTemplate.fileName}...`);
    setDlKey("nilai_active");
    try {
      const outBuf = await injectEraporNilaiExcel({
        templateBuffer: activeNilaiTemplate.buffer,
        rows: activeNilaiTemplate.rows,
        tpColumns: activeNilaiTemplate.parsed.tpColumns,
      });
      const outName = activeNilaiTemplate.fileName.replace(/\.xlsx$/i, "_SIAP_IMPORT.xlsx");
      triggerExcelDownload(outBuf, outName);
      setIsDirty(false);
      const invalidRows = activeNilaiTemplate.rows.filter((r) => r.validStatus === "Tidak Valid").length;
      setMsg(
        `File "${outName}" berhasil diunduh dengan seluruh UUID Dapodik utuh.${
          invalidRows > 0
            ? ` Perhatian: ada ${invalidRows} baris berstatus "Tidak Valid" — lengkapi penanda T/R jika diperlukan E-Raport Dapodik.`
            : " Langsung unggah ke menu Import Nilai Rapor E-Raport Dapodik."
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
    for (const tpl of nilaiTemplates) {
      const matchedSub = subjects.find((s) => s.id === tpl.matchedSubjectId);
      if (!matchedSub) {
        throw new Error(
          `Template "${tpl.fileName}" belum dipetakan ke Mata Pelajaran Sumber Nilai. Pilih mapelnya terlebih dahulu sebelum membuat ZIP.`
        );
      }
      const subCheck = checkTemplateSubjectMatch(tpl.parsed, matchedSub);
      if (!subCheck.ok) {
        throw new Error(
          `Template "${tpl.fileName}" tidak cocok dengan mapel "${matchedSub.name}". Perbaiki pilihan mapel terlebih dahulu.`
        );
      }
      const outBuf = await injectEraporNilaiExcel({
        templateBuffer: tpl.buffer,
        rows: tpl.rows,
        tpColumns: tpl.parsed.tpColumns,
      });
      const baseName = tpl.fileName.replace(/(\.xlsx)?$/i, "_SIAP_IMPORT.xlsx");
      let entryPath = `${prefixDir}${baseName}`;
      let dupIdx = 2;
      while (usedPaths.has(entryPath.toLowerCase())) {
        entryPath = `${prefixDir}${baseName.replace(/\.xlsx$/i, `_${dupIdx}.xlsx`)}`;
        dupIdx += 1;
      }
      usedPaths.add(entryPath.toLowerCase());
      entries.push({ path: entryPath, data: outBuf });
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
      const zipName = `Nilai_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setIsDirty(false);
      setMsg(`Berhasil mengunduh ${zipName} berisi ${entries.length} file nilai siap import.`);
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
      setMsg(`Template ekstrakurikuler "${file.name}" terbaca (${res.rows.length} baris).`);
    } catch (er) {
      setErr(er instanceof Error ? er.message : String(er));
    }
  }

  async function handleChangeEkskulMode(nextMode: "fill_empty" | "overwrite_all") {
    setEkskulOverwriteMode(nextMode);
    if (!ekskulBuf) return;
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
    if (!ekskulBuf) return;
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
        setMsg(`File "${outName}" berhasil diunduh untuk di-import ke E-Raport Dapodik.`);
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
      const zipName = `Ekskul_ERaport_Dapodik_${classSlug}.zip`;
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
    setDlBusy("Menyiapkan Excel Absensi & Catatan...");
    setDlKey("absensi_single");
    try {
      const buf = await buildAttendanceAndNotesExcel({
        className: activeClass.name,
        gradeLabel: activeClass.grade_label ?? "SD",
        rows: attRows,
        nisnByEnrollmentId,
      });
      triggerExcelDownload(buf, `Absensi_Catatan_${classSlug}.xlsx`);
      setMsg(`Rekap absensi & catatan wali kelas berhasil diunduh (.xlsx).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
    }
  }

  async function buildAttendanceZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    if (!activeClass || attRows.length === 0) return [];
    const excelBuf = await buildAttendanceAndNotesExcel({
      className: activeClass.name,
      gradeLabel: activeClass.grade_label ?? "SD",
      rows: attRows,
      nisnByEnrollmentId,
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
      const zipName = `Absensi_Catatan_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} (berisi Excel & file Teks catatan siap salin).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setZipBusy(null);
    }
  }

  async function buildKokurikulerZipEntries(prefixDir = ""): Promise<ZipEntryInput[]> {
    if (!activeClass || p5Projects.length === 0) return [];
    const totalRows = Object.values(p5AssessmentsByProject).reduce((acc, a) => acc + a.length, 0);
    if (totalRows === 0) return [];
    const excelBuf = await buildKokurikulerRecapExcel({
      className: activeClass.name,
      gradeLabel: activeClass.grade_label ?? "SD",
      projects: p5Projects,
      assessmentsByProject: p5AssessmentsByProject,
      nisnByEnrollmentId,
    });
    const txt = buildKokurikulerNotesPlainText({
      className: activeClass.name,
      projects: p5Projects,
      assessmentsByProject: p5AssessmentsByProject,
    });
    return [
      { path: `${prefixDir}Rekap_Kokurikuler_${classSlug}.xlsx`, data: excelBuf },
      { path: `${prefixDir}Catatan_Kokurikuler_${classSlug}.txt`, data: txt },
    ];
  }

  async function handleDownloadKokurikulerExcel() {
    if (!activeClass || p5Projects.length === 0) return;
    setErr(null);
    setDlBusy("Menyiapkan Rekap Excel Kokurikuler...");
    setDlKey("kokurikuler_single");
    try {
      const excelBuf = await buildKokurikulerRecapExcel({
        className: activeClass.name,
        gradeLabel: activeClass.grade_label ?? "SD",
        projects: p5Projects,
        assessmentsByProject: p5AssessmentsByProject,
        nisnByEnrollmentId,
      });
      triggerExcelDownload(excelBuf, `Rekap_Kokurikuler_${classSlug}.xlsx`);
      setMsg("Rekap asesmen Kokurikuler SD (8 Dimensi Profil Lulusan) berhasil diunduh (.xlsx).");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDlBusy(null);
      setDlKey(null);
    }
  }

  async function handleDownloadKokurikulerZip() {
    setZipBusy("kokurikuler");
    setErr(null);
    setMsg(null);
    try {
      const entries = await buildKokurikulerZipEntries();
      if (entries.length === 0) {
        setErr("Belum ada kegiatan atau penilaian kokurikuler SD untuk diunduh.");
        return;
      }
      const zipName = `Kokurikuler_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(`Berhasil mengunduh ${zipName} (berisi Rekap Excel & Teks siap salin).`);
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
        ...(await buildKokurikulerZipEntries("5_Kokurikuler/")),
      ];
      if (entries.length === 0) {
        setErr("Belum ada data siap ekspor di kelas ini.");
        return;
      }
      const zipName = `Paket_Lengkap_ERaport_Dapodik_${classSlug}.zip`;
      await downloadEntriesAsZip(entries, zipName);
      setMsg(
        `Berhasil mengunduh Paket Lengkap "${zipName}" (${entries.length} file terstruktur).`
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
  const activeRows = activeNilaiTemplate?.rows ?? [];
  const validCount = activeRows.filter((r) => r.validStatus === "Valid").length;
  const invalidCount = activeRows.filter((r) => r.validStatus === "Tidak Valid").length;
  const activeNilaiMatchedSubject = activeNilaiTemplate
    ? subjects.find((s) => s.id === activeNilaiTemplate.matchedSubjectId) ?? null
    : null;
  const activeNilaiSubjectCheck =
    activeNilaiTemplate && activeNilaiMatchedSubject
      ? checkTemplateSubjectMatch(activeNilaiTemplate.parsed, activeNilaiMatchedSubject)
      : null;
  const loadedTpTemplateCount = Object.keys(tpTemplateBySubject).length;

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
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink truncate">
                Ekspor Siap Unggah ke E-Raport Dapodik
              </h3>
              <p className="text-xs text-wan-slate">
                Unduh satuan per file <code>.xlsx</code> atau unduh sekaligus per arsip{" "}
                <code>.zip</code> sesuai urutan unggah E-Raport Dapodik.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full lg:w-auto">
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
              variant={allSectionsOpen ? "secondary" : "soft"}
              icon={
                allSectionsOpen ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[#0F766E]" />
                )
              }
              onClick={() => setAllSections(!allSectionsOpen)}
              className="flex-1 sm:flex-none"
            >
              {allSectionsOpen ? "Sembunyikan Semua" : "Tampilkan Semua"}
            </ActionButton>
          </div>
        </div>

        {/* Ringkasan Alur 5 Langkah Interaktif */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2.5 border-t border-wan-line text-xs">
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
              Isi template f_nilai_*.xlsx dari E-Raport Dapodik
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
          <button
            type="button"
            onClick={() => jumpToSection("kokurikuler")}
            className="text-left rounded-lg border border-wan-line bg-wan-mist hover:border-[#0F766E] hover:bg-[#CCFBF1] px-3 py-2.5 transition-colors"
          >
            <div className="font-bold text-wan-ink flex items-center justify-between gap-1">
              <span>5. Kokurikuler SD</span>
              <span className="font-mono text-[10px] text-[#0F766E]">
                {p5Projects.length} kegiatan
              </span>
            </div>
            <div className="text-[11px] text-wan-slate mt-0.5 leading-snug">
              Rekap 8 Dimensi Profil Lulusan
            </div>
          </button>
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

      {/* BAGIAN 2: SUNTIK FORMAT NILAI RAPOR */}
      <section
        id="erapor-sec-nilai"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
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
                className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
              >
                {zipBusy === "nilai" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
                ) : (
                  <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
                )}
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
                    value={activeNilaiTemplate ? activeNilaiTemplate.matchedSubjectId : nilaiSubjectId}
                    onChange={(e) => handleRemapActiveTemplateSubject(e.target.value)}
                    className={`h-9 rounded-lg border bg-white px-3 font-semibold w-full sm:min-w-[240px] ${
                      activeNilaiTemplate && !activeNilaiTemplate.matchedSubjectId
                        ? "border-rose-400 bg-rose-50 text-rose-900"
                        : "border-slate-300"
                    }`}
                  >
                    <option value="">-- Pilih Mata Pelajaran Sumber --</option>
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
                        ? `${nilaiTemplates.length} template dipilih (Tambah / Perbarui)`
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
                    disabled={dlKey === "nilai_active"}
                    onClick={handleDownloadInjectedNilai}
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 font-bold shadow-sm disabled:opacity-60"
                  >
                    {dlKey === "nilai_active" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>{dlKey === "nilai_active" ? "Menyiapkan..." : "Unduh .xlsx Aktif"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={zipBusy !== null}
                    onClick={handleDownloadAllNilaiZip}
                    className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3.5 font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                  >
                    {zipBusy === "nilai" ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#2DD4BF]" />
                    ) : (
                      <Archive className="w-4 h-4 text-[#2DD4BF]" />
                    )}
                    <span>{zipBusy === "nilai" ? "Membuat ZIP..." : `Unduh ZIP (${nilaiTemplates.length})`}</span>
                  </button>
                </div>
              )}
            </div>

            {activeNilaiTemplate &&
              (!activeNilaiTemplate.matchedSubjectId ||
                (activeNilaiSubjectCheck && !activeNilaiSubjectCheck.ok)) && (
                <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs text-rose-900 font-medium flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    {!activeNilaiTemplate.matchedSubjectId
                      ? `Mapel untuk file "${activeNilaiTemplate.fileName}" belum dipilih. Pilih Mata Pelajaran Sumber Nilai yang cocok sebelum mengunduh.`
                      : activeNilaiSubjectCheck?.reason}
                  </span>
                </div>
              )}

            {nilaiTemplates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-slate-700">Template Dimuat:</span>
                {nilaiTemplates.map((tpl) => {
                  const isAct = tpl.id === activeNilaiTemplate?.id;
                  const subName =
                    subjects.find((s) => s.id === tpl.matchedSubjectId)?.short_name ||
                    "Belum Dipetakan";
                  return (
                    <div
                      key={tpl.id}
                      className={`h-7 inline-flex items-center rounded-md border overflow-hidden ${
                        isAct
                          ? "bg-[#0A0E16] border-[#0A0E16] text-white"
                          : "bg-slate-100 border-slate-300 text-slate-800"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveNilaiTplId(tpl.id);
                          setNilaiSubjectId(tpl.matchedSubjectId);
                        }}
                        className={`h-full inline-flex items-center px-2.5 font-semibold ${
                          isAct ? "hover:bg-[#1E293B]" : "hover:bg-slate-200"
                        }`}
                      >
                        {subName} ({tpl.fileName})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveNilaiTemplate(tpl.id)}
                        title="Hapus template ini dari daftar"
                        className={`h-full inline-flex items-center px-1.5 border-l ${
                          isAct
                            ? "border-slate-700 hover:bg-rose-700 text-slate-300 hover:text-white"
                            : "border-slate-300 hover:bg-rose-100 text-slate-500 hover:text-rose-700"
                        }`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {!activeNilaiTemplate ? (
              <div className="rounded-lg border border-wan-line bg-wan-mist px-3.5 py-2.5 text-xs text-slate-800">
                <strong>Tujuan Unggah (/import_nilai):</strong> Unggah satu atau beberapa file kosong <strong>f_nilai_*.xlsx</strong> dari menu
                Import Nilai Rapor E-Raport Dapodik. Setiap file dicocokkan menggunakan Kode Dapodik &amp; NISN/NIS siswa (UUID Dapodik tetap utuh) lalu siap diunduh per file atau dalam satu <strong>ZIP</strong>.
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
                        <th className="px-2.5 py-2 text-left min-w-[160px]">Nama (E-Raport Dapodik)</th>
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
                          <td className={`px-2.5 py-1.5 text-center ${r.score === null ? "bg-amber-50" : ""}`}>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={r.score ?? ""}
                              onChange={(e) => updateMatchedNilaiScore(idx, e.target.value)}
                              className={`w-16 h-8 rounded border text-center font-mono font-bold ${r.score === null ? "border-amber-400 bg-amber-50 text-amber-900" : "border-slate-300 bg-white"}`}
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
            )}
          </div>
        )}
      </section>

      {/* BAGIAN 3: FORMAT EKSTRAKURIKULER */}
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
                {ekskulBuf && (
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
                    <span>{dlKey === "ekskul_single" ? "Menyiapkan..." : "Unduh File Ekstrakurikuler (.xlsx)"}</span>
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
                <strong>Tujuan Unggah (/import_ekskul):</strong> Unggah template <strong>f_nilai_ekskulwalas_*.xlsx</strong> dari E-Raport Dapodik
                untuk diisi otomatis tanpa merusak struktur UUID, atau klik <strong>Unduh Ekstrakurikuler (.zip)</strong> untuk
                mengunduh rekap Excel ekstrakurikuler kelas Anda.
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

      {/* BAGIAN 4: SALIN & UNDUH ZIP ABSENSI & CATATAN WALI KELAS */}
      <section
        id="erapor-sec-absensi"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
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
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              {zipBusy === "absensi" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              )}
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
                    disabled={dlKey === "absensi_single"}
                    onClick={handleDownloadAttendanceExcel}
                    className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold disabled:opacity-60"
                  >
                    {dlKey === "absensi_single" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{dlKey === "absensi_single" ? "Menyiapkan..." : "Unduh Excel (.xlsx)"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={zipBusy !== null}
                    onClick={handleDownloadAttendanceZip}
                    className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                  >
                    {zipBusy === "absensi" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
                    ) : (
                      <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
                    )}
                    <span>{zipBusy === "absensi" ? "Membuat ZIP..." : "Unduh Absensi (.zip)"}</span>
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
                    const noteText = (r.teacher_note ?? "").trim();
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
                        <p className={`leading-relaxed ${noteText ? "text-slate-700" : "text-slate-400 italic"}`}>
                          {noteText || "(Belum diisi)"}
                        </p>
                        <button
                          type="button"
                          disabled={!noteText}
                          onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                          className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-wan-mist hover:bg-slate-200 px-3 font-semibold text-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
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
                      const noteText = (r.teacher_note ?? "").trim();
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
                          <td className={`px-3 py-1.5 ${noteText ? "text-slate-700" : "text-slate-400 italic"}`}>
                            {noteText || "(Belum diisi)"}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <button
                              type="button"
                              disabled={!noteText}
                              onClick={() => handleCopyText(r.student_enrollment_id, noteText)}
                              className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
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

      {/* BAGIAN 5: REKAP KOKURIKULER SD (8 DIMENSI PROFIL LULUSAN) */}
      <section
        id="erapor-sec-kokurikuler"
        className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="w-4 h-4 text-[#0F766E] shrink-0" />
            <span className="font-display font-bold text-sm text-slate-900">
              5. Kokurikuler SD (8 Dimensi Profil Lulusan)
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
            <button
              type="button"
              disabled={kokurikulerRowsCount === 0 || zipBusy !== null}
              onClick={handleDownloadKokurikulerZip}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-2.5 text-xs font-bold shadow-sm disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
            >
              {zipBusy === "kokurikuler" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
              )}
              <span>{zipBusy === "kokurikuler" ? "Membuat ZIP..." : "Unduh Kokurikuler (.zip)"}</span>
            </button>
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
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    Unduh rekap Excel &amp; file teks siap salin sebagai panduan input menu Kokurikuler SD di E-Raport Dapodik.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={dlKey === "kokurikuler_single"}
                      onClick={handleDownloadKokurikulerExcel}
                      className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3 font-bold disabled:opacity-60"
                    >
                      {dlKey === "kokurikuler_single" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{dlKey === "kokurikuler_single" ? "Menyiapkan..." : "Unduh Rekap Excel (.xlsx)"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={zipBusy !== null}
                      onClick={handleDownloadKokurikulerZip}
                      className="h-8 inline-flex items-center gap-1.5 rounded-md bg-[#0A0E16] hover:bg-[#1E293B] text-white px-3 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                    >
                      {zipBusy === "kokurikuler" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2DD4BF]" />
                      ) : (
                        <Archive className="w-3.5 h-3.5 text-[#2DD4BF]" />
                      )}
                      <span>{zipBusy === "kokurikuler" ? "Membuat ZIP..." : "Unduh Kokurikuler (.zip)"}</span>
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  {p5Projects.map((proj) => {
                    const pRows = p5AssessmentsByProject[proj.id] ?? [];
                    return (
                      <div
                        key={proj.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1"
                      >
                        <div className="font-bold text-slate-900">{proj.project_title}</div>
                        <div className="text-[11px] text-slate-600">
                          Tema: <strong>{proj.theme_name}</strong> · {pRows.length} entri capaian dimensi
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
