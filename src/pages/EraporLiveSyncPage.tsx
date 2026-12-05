import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Lock,
  Puzzle,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  XCircle,
} from "lucide-react";
import { api, triggerExcelDownload } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ExtensionSetupModal } from "../components/ExtensionSetupModal";
import type {
  AcademicYear,
  ClassGroup,
  GradeLevel,
  PageId,
  School,
  Student,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  EXTENSION_DOWNLOAD_URL,
  fetchTabResource,
  fillActivePageInputs,
  focusEraporTab,
  formatHostTypeLabel,
  inspectEraporTab,
  onExtensionReady,
  pingExtension,
  readActiveTable,
  reloadReturningToPage,
  scanEraporTabs,
  submitFormUpload,
  type EraporTabInfo,
  type ExtensionStatus,
} from "../utils/eraporExtensionBridge";
import {
  buildEraporTpExcel,
  injectEraporNilaiExcel,
  parseEraporNilaiTemplate,
  parseStudentsFromEraporExcel,
  sortSubjectsDapodikOrder,
  type ParsedEraporNilaiTemplate,
} from "../utils/eraporSdBridge";
import {
  analyzePullStudents,
  analyzePushGrades,
  analyzePushTps,
  downloadSyncSnapshotJson,
  evaluatePreflightChecks,
  loadSyncSnapshotHistory,
  saveSyncSnapshotRecord,
  type IncomingEraporStudent,
  type IndicatorTone,
  type PullStudentAnalysisRow,
  type PullStudentDecision,
  type PushConflictChoice,
  type PushGradeDiffRow,
  type PushTpDiffRow,
  type SyncSnapshotRecord,
} from "../utils/eraporSyncProtections";

type SyncDirection = "pull" | "push";
type PullDataKind = "siswa" | "tp" | "nilai";
type PushDataKind = "nilai" | "tp";
type SubjectSyncState = "idle" | "conflict" | "blocked" | "synced";

function toneBadgeClass(tone: IndicatorTone): string {
  if (tone === "ok") return "bg-emerald-50 border-emerald-300 text-emerald-900";
  if (tone === "warn") return "bg-amber-50 border-amber-300 text-amber-900";
  if (tone === "error") return "bg-rose-50 border-rose-300 text-rose-900";
  return "bg-slate-50 border-slate-300 text-slate-700";
}

function toneIcon(tone: IndicatorTone) {
  if (tone === "ok") return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
  if (tone === "warn") return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />;
  if (tone === "error") return <XCircle className="w-4 h-4 text-rose-600 shrink-0" />;
  return <Wifi className="w-4 h-4 text-slate-400 shrink-0" />;
}

function parseStudentsFromHtmlTable(headers: string[], rows: string[][]): IncomingEraporStudent[] {
  const lower = headers.map((h) => h.toLowerCase());
  const nameIdx = lower.findIndex((h) => h.includes("nama"));
  const nisnIdx = lower.findIndex((h) => h.includes("nisn"));
  const nisIdx = lower.findIndex((h) => h === "nis" || h.includes("nis "));
  const jkIdx = lower.findIndex((h) => h === "jk" || h.includes("kelamin"));
  const noIdx = lower.findIndex((h) => h === "no" || h.includes("absen"));

  const resolvedNameIdx = nameIdx >= 0 ? nameIdx : 1;
  const out: IncomingEraporStudent[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const name = (r[resolvedNameIdx] || "").trim();
    if (!name || /tidak ada data|no data|keterangan/i.test(name)) continue;
    const nisn = nisnIdx >= 0 ? (r[nisnIdx] || "").replace(/[^0-9]/g, "").trim() : "";
    const nis = nisIdx >= 0 ? (r[nisIdx] || "").trim() : "";
    const jk = jkIdx >= 0 ? (r[jkIdx] || "").toUpperCase() : "";
    const no = noIdx >= 0 ? Number(r[noIdx]) : i + 1;
    out.push({
      attendance_number: Number.isFinite(no) && no > 0 ? no : out.length + 1,
      nisn: nisn || undefined,
      nis: nis || undefined,
      full_name: name,
      gender: jk.startsWith("P") ? "P" : "L",
    });
  }
  return out;
}

function parseTpsFromHtmlTable(headers: string[], rows: string[][]): { text: string; semester?: number }[] {
  const lower = headers.map((h) => h.toLowerCase());
  const tpIdx = lower.findIndex((h) => h.includes("tujuan") || h.includes("deskripsi") || h.includes("tp"));
  const semIdx = lower.findIndex((h) => h.includes("semester"));
  const resolvedIdx = tpIdx >= 0 ? tpIdx : Math.max(0, lower.length - 1);

  const out: { text: string; semester?: number }[] = [];
  for (const r of rows) {
    const text = (r[resolvedIdx] || "").trim();
    if (!text || text.length < 6 || /tidak ada data|no data/i.test(text)) continue;
    const semVal = semIdx >= 0 ? Number(r[semIdx]) : undefined;
    out.push({
      text,
      semester: semVal === 1 || semVal === 2 ? semVal : undefined,
    });
  }
  return out;
}

export function EraporLiveSyncPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
}) {
  const [extStatus, setExtStatus] = useState<ExtensionStatus>({ installed: false });
  const [checkingExt, setCheckingExt] = useState(false);
  const [setupModalOpen, setSetupModalOpen] = useState(false);

  const [tabs, setTabs] = useState<EraporTabInfo[]>([]);
  const [selectedTabId, setSelectedTabId] = useState<number | null>(null);
  const [scanningTabs, setScanningTabs] = useState(false);

  const [school, setSchool] = useState<School | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [allTps, setAllTps] = useState<TujuanPembelajaran[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [gradeRows, setGradeRows] = useState<SubjectGradeRow[]>([]);

  const [direction, setDirection] = useState<SyncDirection>("push");
  const [pullKind, setPullKind] = useState<PullDataKind>("siswa");
  const [pushKind, setPushKind] = useState<PushDataKind>("nilai");

  // Custom route / template overrides
  const [customTemplateUrl, setCustomTemplateUrl] = useState("");
  const [customUploadAction, setCustomUploadAction] = useState("");

  // Pre-Pull state
  const [pullStudentRows, setPullStudentRows] = useState<PullStudentAnalysisRow[]>([]);
  const [pullOnlyWandrone, setPullOnlyWandrone] = useState<Student[]>([]);
  const [pullTpItems, setPullTpItems] = useState<{ text: string; semester?: number; selected: boolean }[]>([]);
  const [pullAnalyzedKind, setPullAnalyzedKind] = useState<PullDataKind | null>(null);

  // Pre-Push state
  const [loadedTemplateBuffer, setLoadedTemplateBuffer] = useState<ArrayBuffer | null>(null);
  const [parsedTemplate, setParsedTemplate] = useState<ParsedEraporNilaiTemplate | null>(null);
  const [pushGradeRows, setPushGradeRows] = useState<PushGradeDiffRow[]>([]);
  const [pushRombelMismatch, setPushRombelMismatch] = useState(false);
  const [pushTpRows, setPushTpRows] = useState<PushTpDiffRow[]>([]);
  const [pushAnalyzedKind, setPushAnalyzedKind] = useState<PushDataKind | null>(null);

  // Overwrite double-confirm & progress
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [overwritePendingCount, setOverwritePendingCount] = useState(0);
  const [busyAction, setBusyAction] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [subjectStatuses, setSubjectStatuses] = useState<Record<string, SubjectSyncState>>({});

  const [snapshots, setSnapshots] = useState<SyncSnapshotRecord[]>(() => loadSyncSnapshotHistory());
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);

  const selectedTab = useMemo(
    () => tabs.find((t) => t.tabId === selectedTabId) ?? tabs[0] ?? null,
    [tabs, selectedTabId]
  );

  const activeGrade = useMemo(
    () => grades.find((g) => g.id === activeClass?.grade_level_id) ?? null,
    [grades, activeClass?.grade_level_id]
  );

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [subjects, selectedSubjectId]
  );

  const subjectTps = useMemo(() => {
    if (!selectedSubjectId || !activeClass) return [];
    return allTps.filter(
      (t) =>
        t.subject_id === selectedSubjectId &&
        t.grade_level_id === activeClass.grade_level_id &&
        (!activeYear || t.target_semester === activeYear.semester)
    );
  }, [allTps, selectedSubjectId, activeClass, activeYear]);

  // Load workspace data
  const loadWorkspaceData = useCallback(async () => {
    if (!academicYearId || !activeClass) return;
    try {
      const [sch, subjList, gradeList, stuList, tpList] = await Promise.all([
        api.getSchoolProfile(),
        api.listSubjects(),
        api.listGradeLevels(),
        api.listStudents(academicYearId, activeClass.id),
        api.listTujuanPembelajaran(academicYearId),
      ]);
      const sortedSubj = sortSubjectsDapodikOrder(subjList);
      setSchool(sch);
      setSubjects(sortedSubj);
      setGrades(gradeList);
      setStudents(stuList);
      setAllTps(tpList);
      setSelectedSubjectId((prev) =>
        prev && sortedSubj.some((s) => s.id === prev) ? prev : sortedSubj[0]?.id ?? ""
      );
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    }
  }, [academicYearId, activeClass]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (!academicYearId || !activeClass || !selectedSubjectId) {
      setGradeRows([]);
      return;
    }
    api
      .listSubjectGrades(academicYearId, activeClass.id, selectedSubjectId, "AKHIR_SEMESTER")
      .then(setGradeRows)
      .catch(() => setGradeRows([]));
  }, [academicYearId, activeClass, selectedSubjectId]);

  const refreshExtensionAndTabs = useCallback(async () => {
    setCheckingExt(true);
    try {
      const status = await pingExtension(1400);
      setExtStatus(status);
      if (status.installed) {
        setScanningTabs(true);
        const found = await scanEraporTabs();
        setTabs(found);
        if (found.length > 0) {
          setSelectedTabId((prev) =>
            prev && found.some((t) => t.tabId === prev) ? prev : found[0].tabId
          );
          const first = found[0];
          const nilaiXlsx = first.excelLinks.find((l) => /f_nilai|nilai/i.test(`${l.text} ${l.href}`));
          if (nilaiXlsx && !customTemplateUrl) setCustomTemplateUrl(nilaiXlsx.absUrl);
          const uploadForm = first.forms.find((f) => f.hasFileInput);
          if (uploadForm && !customUploadAction) setCustomUploadAction(uploadForm.action);
        }
      } else {
        setTabs([]);
      }
    } catch {
      // Keep graceful state
    } finally {
      setCheckingExt(false);
      setScanningTabs(false);
    }
  }, [customTemplateUrl, customUploadAction]);

  useEffect(() => {
    refreshExtensionAndTabs();
    const unsub = onExtensionReady((status) => {
      setExtStatus(status);
      refreshExtensionAndTabs();
    });
    return unsub;
  }, [refreshExtensionAndTabs]);

  const preflight = useMemo(
    () =>
      evaluatePreflightChecks({
        extStatus,
        selectedTab,
        activeYear: activeYear ?? null,
        activeClass,
        school,
        subjects,
      }),
    [extStatus, selectedTab, activeYear, activeClass, school, subjects]
  );

  // Re-inspect selected tab to verify fresh session before any action
  async function assertTabSessionFresh(): Promise<EraporTabInfo> {
    if (!extStatus.installed) {
      throw new Error("Ekstensi belum terdeteksi. Pasang ekstensi terlebih dahulu.");
    }
    if (!selectedTab) {
      throw new Error("Belum ada Tab e-Rapor Dapodik yang terpilih.");
    }
    const fresh = await inspectEraporTab(selectedTab.tabId);
    setTabs((prev) => prev.map((t) => (t.tabId === fresh.tabId ? fresh : t)));
    if (!fresh.loggedIn) {
      throw new Error(
        "Sesi login guru di Tab e-Rapor sudah habis atau masih di halaman login. Login ulang di Tab sebelah terlebih dahulu."
      );
    }
    return fresh;
  }

  // ============================================================================
  // PULL: Inspect & Preview
  // ============================================================================

  async function handleInspectForPull() {
    setBannerErr(null);
    setBannerMsg(null);
    if (!preflight.canOperate) {
      setBannerErr(preflight.hardBlocks[0] || "Prasyarat kesiapan belum terpenuhi.");
      return;
    }

    setBusyAction(true);
    setProgressText("Membaca data dari Tab e-Rapor Dapodik (mode baca aman)...");
    try {
      const freshTab = await assertTabSessionFresh();

      if (pullKind === "siswa") {
        // 1) Try Excel link if present on page, else read active HTML table, else fetch /data_siswa route
        let incoming: IncomingEraporStudent[] = [];
        const xlsxLink = freshTab.excelLinks.find((l) => /f_nilai|siswa/i.test(`${l.text} ${l.href}`));

        if (freshTab.primaryTableRows > 0) {
          const tbl = await readActiveTable(freshTab.tabId);
          incoming = parseStudentsFromHtmlTable(tbl.headers, tbl.rows);
        }

        if (incoming.length === 0 && xlsxLink) {
          const fetched = await fetchTabResource(freshTab.tabId, xlsxLink.absUrl, "base64");
          if (fetched.sessionExpired) throw new Error(fetched.error);
          if (fetched.ok && fetched.base64) {
            const parsed = await parseStudentsFromEraporExcel(base64ToArrayBuffer(fetched.base64));
            incoming = parsed;
          }
        }

        if (incoming.length === 0 && freshTab.detectedRoutes.siswa) {
          const fetched = await fetchTabResource(
            freshTab.tabId,
            freshTab.detectedRoutes.siswa.url,
            "text"
          );
          if (fetched.sessionExpired) throw new Error(fetched.error);
          if (fetched.ok && fetched.text) {
            const doc = new DOMParser().parseFromString(fetched.text, "text/html");
            const rows = Array.from(doc.querySelectorAll("table tbody tr")).map((tr) =>
              Array.from(tr.querySelectorAll("td")).map((td) =>
                (td.textContent || "").replace(/\s+/g, " ").trim()
              )
            );
            const headers = Array.from(doc.querySelectorAll("table thead th")).map((th) =>
              (th.textContent || "").replace(/\s+/g, " ").trim()
            );
            incoming = parseStudentsFromHtmlTable(headers, rows);
          }
        }

        if (incoming.length === 0) {
          throw new Error(
            "Tidak menemukan tabel daftar siswa di Tab e-Rapor. Buka halaman Data Siswa / Import Nilai di Tab e-Rapor lalu klik periksa lagi."
          );
        }

        const analysis = analyzePullStudents(incoming, students);
        setPullStudentRows(analysis.rows);
        setPullOnlyWandrone(analysis.onlyInWandrone);
        setPullAnalyzedKind("siswa");
        setBannerMsg(
          `Terbaca ${incoming.length} siswa dari e-Rapor. Silakan periksa indikator kecocokan sebelum menyimpan ke WanDrone.`
        );
      } else if (pullKind === "tp") {
        const tbl = await readActiveTable(freshTab.tabId);
        let tps = parseTpsFromHtmlTable(tbl.headers, tbl.rows);
        if (tps.length === 0 && freshTab.detectedRoutes.tp) {
          const fetched = await fetchTabResource(
            freshTab.tabId,
            freshTab.detectedRoutes.tp.url,
            "text"
          );
          if (fetched.sessionExpired) throw new Error(fetched.error);
          if (fetched.ok && fetched.text) {
            const doc = new DOMParser().parseFromString(fetched.text, "text/html");
            const headers = Array.from(doc.querySelectorAll("table thead th")).map((th) =>
              (th.textContent || "").trim()
            );
            const rows = Array.from(doc.querySelectorAll("table tbody tr")).map((tr) =>
              Array.from(tr.querySelectorAll("td")).map((td) => (td.textContent || "").trim())
            );
            tps = parseTpsFromHtmlTable(headers, rows);
          }
        }
        if (tps.length === 0) {
          throw new Error(
            "Belum ada tabel Tujuan Pembelajaran (TP) yang terbaca. Buka menu Tujuan Pembelajaran di Tab e-Rapor lalu coba lagi."
          );
        }
        setPullTpItems(tps.map((t) => ({ ...t, selected: true })));
        setPullAnalyzedKind("tp");
        setBannerMsg(`Terbaca ${tps.length} TP dari e-Rapor.`);
      } else {
        // Pull nilai via f_nilai_*.xlsx link or custom template URL
        const targetUrl =
          customTemplateUrl.trim() ||
          freshTab.excelLinks.find((l) => /f_nilai|nilai/i.test(`${l.text} ${l.href}`))?.absUrl;
        if (!targetUrl) {
          throw new Error(
            "Link template f_nilai_*.xlsx tidak ditemukan di halaman Tab e-Rapor saat ini. Buka menu Import Nilai di Tab e-Rapor atau tempel URL unduhan template."
          );
        }
        const fetched = await fetchTabResource(freshTab.tabId, targetUrl, "base64");
        if (fetched.sessionExpired) throw new Error(fetched.error);
        if (!fetched.ok || !fetched.base64) {
          throw new Error(fetched.error || "Gagal mengambil file nilai dari Tab e-Rapor.");
        }
        const buf = base64ToArrayBuffer(fetched.base64);
        const parsed = await parseEraporNilaiTemplate(buf);
        setLoadedTemplateBuffer(buf);
        setParsedTemplate(parsed);
        const analysis = analyzePushGrades({ parsed, gradeRows, tps: subjectTps });
        setPushGradeRows(analysis.rows);
        setPushRombelMismatch(analysis.rombelMismatchBlock);
        setPullAnalyzedKind("nilai");
        setBannerMsg(
          `Berhasil membaca ${parsed.students.length} baris nilai dari e-Rapor (${parsed.title || "Format Nilai"}).`
        );
      }
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(false);
      setProgressText(null);
    }
  }

  function updatePullStudentDecision(rowKey: string, decision: PullStudentDecision, manualId?: string) {
    setPullStudentRows((prev) =>
      prev.map((r) =>
        r.rowKey === rowKey
          ? { ...r, decision, manualPairStudentId: manualId ?? r.manualPairStudentId }
          : r
      )
    );
  }

  async function handleApplyPullStudents() {
    if (!activeClass || !academicYearId) return;
    const actionable = pullStudentRows.filter((r) => r.decision !== "skip");
    if (actionable.length === 0) {
      setBannerErr("Tidak ada baris siswa yang dipilih untuk disimpan.");
      return;
    }

    setBusyAction(true);
    setBannerErr(null);
    let savedCount = 0;
    const errors: string[] = [];

    try {
      for (let i = 0; i < actionable.length; i++) {
        const row = actionable[i];
        setProgressText(`Menyimpan siswa ${i + 1}/${actionable.length}: ${row.incoming.full_name}`);
        let targetId: string | undefined;
        if (row.decision === "update_existing" && row.matchedStudent) {
          targetId = row.matchedStudent.id;
        } else if (row.decision === "pair_manual" && row.manualPairStudentId) {
          targetId = row.manualPairStudentId;
        }
        try {
          await api.upsertStudent({
            id: targetId,
            academic_year_id: academicYearId,
            class_group_id: activeClass.id,
            attendance_number: row.incoming.attendance_number,
            nis: row.incoming.nis,
            nisn: row.incoming.nisn,
            full_name: row.incoming.full_name,
            gender: row.incoming.gender || "L",
            birth_place: row.incoming.birth_place,
            religion: row.incoming.religion,
          });
          savedCount++;
        } catch (err) {
          errors.push(`${row.incoming.full_name}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      const snap: SyncSnapshotRecord = {
        id: `snap_${Date.now()}`,
        createdAt: new Date().toISOString(),
        direction: "pull",
        dataType: "siswa",
        className: activeClass.name,
        academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
        eraporOrigin: selectedTab?.origin || "-",
        overwrittenCount: actionable.filter((a) => a.decision !== "import_new").length,
        summary: `Tarik Siswa: ${savedCount} tersimpan, ${errors.length} gagal.`,
        previousValues: actionable
          .filter((a) => a.matchedStudent)
          .map((a) => ({
            studentName: a.matchedStudent!.full_name,
            nisn: a.matchedStudent!.nisn || "-",
            oldValue: `${a.matchedStudent!.full_name} (NISN ${a.matchedStudent!.nisn || "-"})`,
            newValue: `${a.incoming.full_name} (NISN ${a.incoming.nisn || "-"})`,
          })),
      };
      setSnapshots(saveSyncSnapshotRecord(snap));
      await loadWorkspaceData();
      setPullAnalyzedKind(null);
      setBannerMsg(
        `Selesai menarik data siswa: ${savedCount} berhasil disimpan${
          errors.length > 0 ? `, ${errors.length} gagal (${errors[0]})` : "."
        }`
      );
    } finally {
      setBusyAction(false);
      setProgressText(null);
    }
  }

  async function handleApplyPullTps() {
    if (!activeClass || !selectedSubject || !activeYear) return;
    const picked = pullTpItems.filter((t) => t.selected);
    if (picked.length === 0) {
      setBannerErr("Pilih minimal 1 TP untuk disimpan ke WanDrone.");
      return;
    }

    setBusyAction(true);
    setProgressText(`Menyimpan ${picked.length} TP ke WanDrone...`);
    try {
      const existingCount = subjectTps.length;
      await api.batchUpsertTujuanPembelajaran(
        picked.map((t, idx) => ({
          academic_year_id: academicYearId,
          subject_id: selectedSubject.id,
          grade_level_id: activeClass.grade_level_id,
          tp_code: `TP.${existingCount + idx + 1}`,
          description: t.text.slice(0, 100),
          target_semester: t.semester || activeYear.semester,
        }))
      );
      await loadWorkspaceData();
      setPullAnalyzedKind(null);
      setBannerMsg(`${picked.length} TP dari e-Rapor berhasil disimpan ke mata pelajaran ${selectedSubject.name}.`);
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(false);
      setProgressText(null);
    }
  }

  async function handleApplyPullGradesFromErapor() {
    if (!selectedSubject || !academicYearId || !activeClass) return;
    const rowsWithEraporScore = pushGradeRows.filter(
      (r) => r.studentEnrollmentId && r.eraporScore !== null
    );
    if (rowsWithEraporScore.length === 0) {
      setBannerErr("Tidak ada nilai terisi dari e-Rapor yang cocok dengan siswa WanDrone.");
      return;
    }

    setBusyAction(true);
    setProgressText(`Menyimpan ${rowsWithEraporScore.length} nilai dari e-Rapor ke WanDrone...`);
    try {
      await api.saveSubjectGrades(
        academicYearId,
        selectedSubject.id,
        "AKHIR_SEMESTER",
        rowsWithEraporScore.map((r) => ({
          student_enrollment_id: r.studentEnrollmentId!,
          final_score: r.eraporScore,
          is_manual_override: false,
        }))
      );
      const freshGrades = await api.listSubjectGrades(
        academicYearId,
        activeClass.id,
        selectedSubject.id,
        "AKHIR_SEMESTER"
      );
      setGradeRows(freshGrades);
      setPullAnalyzedKind(null);
      setBannerMsg(
        `${rowsWithEraporScore.length} nilai dari e-Rapor berhasil ditarik ke WanDrone (${selectedSubject.name}).`
      );
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(false);
      setProgressText(null);
    }
  }

  // ============================================================================
  // PUSH: Inspect, Diff & Safeguarded Execution
  // ============================================================================

  async function handleInspectForPush() {
    setBannerErr(null);
    setBannerMsg(null);
    if (!preflight.canOperate) {
      setBannerErr(preflight.hardBlocks[0] || "Prasyarat kesiapan belum terpenuhi.");
      return;
    }

    setBusyAction(true);
    setProgressText("Mengambil kondisi terkini di Tab e-Rapor untuk perbandingan konflik...");
    try {
      const freshTab = await assertTabSessionFresh();

      if (pushKind === "nilai") {
        const targetUrl =
          customTemplateUrl.trim() ||
          freshTab.excelLinks.find((l) => /f_nilai|nilai/i.test(`${l.text} ${l.href}`))?.absUrl;

        if (!targetUrl) {
          throw new Error(
            "Link template f_nilai_*.xlsx belum ditemukan di Tab e-Rapor saat ini. Buka halaman Import Nilai mapel terkait di Tab e-Rapor, atau tempel URL unduhan template pada pengaturan di bawah."
          );
        }

        const fetched = await fetchTabResource(freshTab.tabId, targetUrl, "base64");
        if (fetched.sessionExpired) throw new Error(fetched.error);
        if (!fetched.ok || !fetched.base64) {
          throw new Error(fetched.error || "Gagal mengambil template nilai dari Tab e-Rapor.");
        }

        const buf = base64ToArrayBuffer(fetched.base64);
        const parsed = await parseEraporNilaiTemplate(buf);
        const analysis = analyzePushGrades({
          parsed,
          gradeRows,
          tps: subjectTps,
        });

        setLoadedTemplateBuffer(buf);
        setParsedTemplate(parsed);
        setPushGradeRows(analysis.rows);
        setPushRombelMismatch(analysis.rombelMismatchBlock);
        setPushAnalyzedKind("nilai");

        if (selectedSubject) {
          const nextState: SubjectSyncState = analysis.rombelMismatchBlock || analysis.summary.blocked > 0
            ? "blocked"
            : analysis.summary.conflict > 0
            ? "conflict"
            : analysis.summary.readyNew === 0 && analysis.summary.same > 0
            ? "synced"
            : "idle";
          setSubjectStatuses((prev) => ({ ...prev, [selectedSubject.id]: nextState }));
        }

        if (analysis.rombelMismatchBlock) {
          setBannerErr(
            `DIBLOKIR: Kecocokan siswa antara kelas aktif WanDrone dan template e-Rapor di bawah 50% (${Math.round(
              analysis.matchedRatio * 100
            )}%). Kemungkinan salah pilih rombel atau semester!`
          );
        } else {
          setBannerMsg(
            `Pratinjau selesai: ${analysis.summary.readyNew} siap isi baru, ${analysis.summary.conflict} konflik berbeda, ${analysis.summary.same} sudah sama, ${analysis.summary.blocked} diblokir.`
          );
        }
      } else {
        // Push TP: scan existing TPs on Tab 2 table if visible
        const tbl = await readActiveTable(freshTab.tabId);
        const existingTps = parseTpsFromHtmlTable(tbl.headers, tbl.rows).map((t) => t.text);
        const diff = analyzePushTps(existingTps, subjectTps);
        setPushTpRows(diff);
        setPushAnalyzedKind("tp");
        setBannerMsg(
          `Pratinjau TP selesai: ${diff.filter((d) => d.category === "READY_NEW").length} TP baru siap kirim, ${
            diff.filter((d) => d.category === "CONFLICT").length
          } mirip/konflik.`
        );
      }
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(false);
      setProgressText(null);
    }
  }

  function applyPushBulkMode(mode: "only_empty" | "overwrite_all_diff") {
    setPushGradeRows((prev) =>
      prev.map((row) => {
        if (row.category === "BLOCKED" || row.category === "SAME") return row;
        if (row.category === "READY_NEW") {
          return { ...row, choice: "overwrite_erapor" };
        }
        return {
          ...row,
          choice: mode === "overwrite_all_diff" ? "overwrite_erapor" : "keep_erapor",
        };
      })
    );
  }

  function updatePushRowChoice(rowIndex: number, choice: PushConflictChoice) {
    setPushGradeRows((prev) =>
      prev.map((r) => (r.rowIndex === rowIndex ? { ...r, choice } : r))
    );
  }

  const actionablePushRows = useMemo(
    () =>
      pushGradeRows.filter(
        (r) => r.category !== "BLOCKED" && r.choice === "overwrite_erapor"
      ),
    [pushGradeRows]
  );

  const overwriteConflictRows = useMemo(
    () =>
      pushGradeRows.filter(
        (r) => r.category === "CONFLICT" && r.choice === "overwrite_erapor"
      ),
    [pushGradeRows]
  );

  const pullBackConflictRows = useMemo(
    () =>
      pushGradeRows.filter(
        (r) => r.category === "CONFLICT" && r.choice === "pull_to_wandrone" && r.studentEnrollmentId
      ),
    [pushGradeRows]
  );

  function requestExecutePush() {
    setBannerErr(null);
    if (!preflight.canOperate) {
      setBannerErr(preflight.hardBlocks[0] || "Prasyarat kesiapan belum terpenuhi.");
      return;
    }
    if (pushRombelMismatch) {
      setBannerErr("Pengiriman diblokir karena kecocokan rombel siswa tidak sesuai.");
      return;
    }

    if (pushKind === "nilai") {
      if (actionablePushRows.length === 0 && pullBackConflictRows.length === 0) {
        setBannerErr("Tidak ada perubahan nilai yang dipilih untuk dikirim atau ditarik.");
        return;
      }
      if (overwriteConflictRows.length > 0) {
        setOverwritePendingCount(overwriteConflictRows.length);
        setConfirmOverwriteOpen(true);
        return;
      }
      executePushNilai();
    } else {
      executePushTp();
    }
  }

  async function executePushNilai() {
    setConfirmOverwriteOpen(false);
    if (!selectedTab || !loadedTemplateBuffer || !parsedTemplate || !activeClass || !selectedSubject) {
      return;
    }

    setBusyAction(true);
    setBannerErr(null);
    setBannerMsg(null);

    try {
      // 1. Fresh session check right before writing
      const freshTab = await assertTabSessionFresh();

      // 2. If user chose "Tarik Nilai e-Rapor ke WanDrone" on any conflict row, apply those first
      if (pullBackConflictRows.length > 0) {
        setProgressText(`Menarik ${pullBackConflictRows.length} nilai pilihan dari e-Rapor ke WanDrone...`);
        await api.saveSubjectGrades(
          academicYearId,
          selectedSubject.id,
          "AKHIR_SEMESTER",
          pullBackConflictRows.map((r) => ({
            student_enrollment_id: r.studentEnrollmentId!,
            final_score: r.eraporScore,
            is_manual_override: false,
          }))
        );
      }

      if (actionablePushRows.length === 0) {
        setBannerMsg(`${pullBackConflictRows.length} nilai berhasil ditarik dari e-Rapor ke WanDrone.`);
        return;
      }

      // 3. Create & save Snapshot before any overwrite
      const snap: SyncSnapshotRecord = {
        id: `snap_${Date.now()}`,
        createdAt: new Date().toISOString(),
        direction: "push",
        dataType: "nilai",
        subjectName: selectedSubject.name,
        className: activeClass.name,
        academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
        eraporOrigin: freshTab.origin,
        overwrittenCount: overwriteConflictRows.length,
        summary: `Kirim Nilai ${selectedSubject.name}: ${actionablePushRows.length} baris (${overwriteConflictRows.length} menimpa nilai lama).`,
        previousValues: actionablePushRows.map((r) => ({
          studentName: r.studentName,
          nisn: r.nisn || "-",
          oldValue:
            r.eraporScore !== null ? `${r.eraporScore} (${r.eraporTpSummary})` : "(Kosong)",
          newValue: `${r.wandroneScore} (${r.wandroneTpSummary})`,
        })),
      };
      setSnapshots(saveSyncSnapshotRecord(snap));

      // 4. Build safe Excel injection respecting per-row choices (only overwrite selected rows; keep others untouched!)
      setProgressText("Menyiapkan paket nilai tervalidasi & cadangan snapshot...");
      const rowsForExcel = pushGradeRows.map((row, idx) => {
        const orig = parsedTemplate.students[idx];
        const shouldWrite = row.category !== "BLOCKED" && row.choice === "overwrite_erapor";
        return {
          rowIndex: row.rowIndex,
          no: row.no,
          nisn: row.nisn,
          eraporName: row.studentName,
          matchedBy: row.matchedBy,
          score: shouldWrite ? row.wandroneScore : orig?.existingScore ?? null,
          tpStatuses: shouldWrite
            ? row.wandroneTpStatuses
            : orig?.existingTpStatuses ?? {},
          validStatus: row.validStatus,
        };
      });

      const outBuffer = await injectEraporNilaiExcel({
        templateBuffer: loadedTemplateBuffer,
        rows: rowsForExcel,
        tpColumns: parsedTemplate.tpColumns,
      });

      const uploadForm =
        freshTab.forms.find((f) => f.hasFileInput) ||
        (customUploadAction.trim()
          ? {
              action: customUploadAction.trim(),
              method: "POST",
              fileFieldName: "file",
              hiddenFields: {},
            }
          : null);

      if (uploadForm) {
        setProgressText(`Mengirim ke e-Rapor melalui form resmi (${uploadForm.action})...`);
        const uploadRes = await submitFormUpload(freshTab.tabId, {
          formAction: uploadForm.action,
          method: uploadForm.method,
          fileFieldName: uploadForm.fileFieldName,
          fileName: `f_nilai_${selectedSubject.code}_wandrone_sync.xlsx`,
          fileBase64: arrayBufferToBase64(outBuffer),
          extraFields: uploadForm.hiddenFields,
        });

        if (uploadRes.sessionExpired) {
          throw new Error(uploadRes.error || "Sesi login guru di e-Rapor habis.");
        }
        if (!uploadRes.ok) {
          throw new Error(uploadRes.error || "Gagal mengunggah ke endpoint form e-Rapor.");
        }

        setBannerMsg(
          `Berhasil mengirim ${actionablePushRows.length} nilai (${selectedSubject.name}) ke Tab e-Rapor! Cadangan nilai lama tersimpan di Riwayat Snapshot.`
        );
        setSubjectStatuses((prev) => ({ ...prev, [selectedSubject.id]: "synced" }));
      } else {
        // Fallback: try direct DOM input fill if user is on manual grading page, else download ready Excel
        const fillRes = await fillActivePageInputs(
          freshTab.tabId,
          actionablePushRows.map((r) => ({
            nisn: r.nisn,
            name: r.studentName,
            score: r.wandroneScore,
          }))
        );
        if (fillRes.ok) {
          setBannerMsg(
            `Berhasil mengisi langsung ${fillRes.filledCount} kolom nilai pada halaman Tab e-Rapor yang terbuka. Silakan klik tombol Simpan di Tab e-Rapor.`
          );
          setSubjectStatuses((prev) => ({ ...prev, [selectedSubject.id]: "synced" }));
        } else {
          triggerExcelDownload(outBuffer, `f_nilai_${selectedSubject.code}_siap_upload.xlsx`);
          setBannerMsg(
            `Form upload otomatis tidak terdeteksi pada halaman Tab e-Rapor yang sedang dibuka. File Excel aman hasil filter konflik sudah diunduh agar bisa langsung diunggah.`
          );
        }
      }
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(false);
      setProgressText(null);
    }
  }

  async function executePushTp() {
    if (!selectedTab || !selectedSubject || !activeGrade) return;
    const pickedTpIds = new Set(pushTpRows.filter((r) => r.includeInPush).map((r) => r.tpId));
    const tpsToSend = subjectTps.filter((t) => pickedTpIds.has(t.id));
    if (tpsToSend.length === 0) {
      setBannerErr("Pilih minimal 1 TP untuk dikirim ke e-Rapor.");
      return;
    }

    setBusyAction(true);
    setBannerErr(null);
    setProgressText(`Menyiapkan ${tpsToSend.length} TP untuk dikirim ke Tab e-Rapor...`);
    try {
      const freshTab = await assertTabSessionFresh();
      const built = await buildEraporTpExcel({
        subject: selectedSubject,
        tps: tpsToSend,
        activeGrade,
      });

      const uploadForm =
        freshTab.forms.find((f) => f.hasFileInput) ||
        (customUploadAction.trim()
          ? {
              action: customUploadAction.trim(),
              method: "POST",
              fileFieldName: "file",
              hiddenFields: {},
            }
          : null);

      if (!uploadForm) {
        triggerExcelDownload(built.buffer, built.fileName);
        setBannerMsg(
          `Buka halaman Import TP di Tab e-Rapor agar form upload terdeteksi otomatis. Untuk sementara file ${built.fileName} sudah diunduh.`
        );
        return;
      }

      const res = await submitFormUpload(freshTab.tabId, {
        formAction: uploadForm.action,
        method: uploadForm.method,
        fileFieldName: uploadForm.fileFieldName,
        fileName: built.fileName,
        fileBase64: arrayBufferToBase64(built.buffer),
        extraFields: uploadForm.hiddenFields,
      });

      if (!res.ok) {
        throw new Error(res.error || "Gagal mengirim file TP ke Tab e-Rapor.");
      }

      setBannerMsg(`${tpsToSend.length} TP (${selectedSubject.name}) berhasil dikirim ke Tab e-Rapor!`);
      setSubjectStatuses((prev) => ({ ...prev, [selectedSubject.id]: "synced" }));
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(false);
      setProgressText(null);
    }
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Tersedia"
        description="Silakan atur kelas dan tahun ajaran aktif terlebih dahulu sebelum melakukan sinkronisasi."
        actionLabel="Buka Profil & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Banner: Extension Status & Download ZIP */}
      <div className="rounded-xl bg-[#0A0E16] border border-[#232B38] p-4 sm:p-5 text-[#E8EEF4] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#132229] border border-[#0F766E] px-2.5 py-0.5 text-[11px] font-bold text-[#2DD4BF]">
              <Puzzle className="w-3.5 h-3.5" />
              Sinkronisasi Live 2-Tab
            </span>
            {extStatus.installed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950 border border-emerald-500/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Ekstensi Terhubung (v{extStatus.version || "1.0.0"})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-950 border border-rose-500/40 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                <XCircle className="w-3.5 h-3.5" />
                Ekstensi Belum Terpasang
              </span>
            )}
          </div>
          <h2 className="font-display font-bold text-base sm:text-lg">
            Jembatan Langsung e-Rapor WanDrone ↔ e-Rapor SD Dapodik
          </h2>
          <p className="text-xs text-[#9FB0C4] max-w-3xl leading-relaxed">
            Buka e-Rapor Dapodik (<code>localhost</code> atau <strong>Radmin VPN</strong>) di Tab
            sebelah dan login sebagai <strong>Guru</strong>. Semua proses dilengkapi indikator
            kesiapan, deteksi konflik, penolakan otomatis jika semester/kelas salah, dan cadangan
            nilai lama.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={EXTENSION_DOWNLOAD_URL}
            download="wandrone-erapor-bridge.zip"
            className="inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-3.5 text-xs font-bold transition-colors"
          >
            <Download className="w-4 h-4" />
            Download Ekstensi (.zip)
          </a>
          <button
            type="button"
            onClick={() => setSetupModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#334155] bg-[#161F2E] hover:bg-[#1E293B] text-[#E8EEF4] px-3.5 text-xs font-semibold transition-colors"
          >
            <Puzzle className="w-4 h-4 text-[#2DD4BF]" />
            Panduan Pasang
          </button>
          <button
            type="button"
            onClick={() => reloadReturningToPage("erapor_live_sync")}
            disabled={busyAction}
            title="Muat ulang halaman agar ekstensi yang baru dipasang langsung aktif"
            className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#334155] bg-[#161F2E] hover:bg-[#1E293B] text-[#E8EEF4] px-3.5 text-xs font-semibold transition-colors disabled:opacity-60"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#2DD4BF]" />
            Refresh Halaman
          </button>
          <button
            type="button"
            onClick={refreshExtensionAndTabs}
            disabled={checkingExt || scanningTabs || busyAction}
            className="inline-flex items-center gap-1.5 h-9 rounded-lg border border-[#0F766E] bg-[#132229] hover:bg-[#0F766E] text-[#E8EEF4] px-3.5 text-xs font-semibold transition-colors disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${checkingExt || scanningTabs ? "animate-spin" : ""}`}
            />
            Pindai Tab
          </button>
        </div>
      </div>

      {bannerMsg && <AlertBanner tone="success" message={bannerMsg} onClose={() => setBannerMsg(null)} />}
      {bannerErr && <AlertBanner tone="error" message={bannerErr} onClose={() => setBannerErr(null)} />}

      {/* 5 Pre-Flight Readiness Indicator Cards */}
      <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
            <h3 className="font-display font-bold text-sm text-wan-ink">
              5 Lampu Indikator Kesiapan &amp; Proteksi Awal
            </h3>
          </div>
          {tabs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedTab?.tabId ?? ""}
                disabled={busyAction}
                onChange={(e) => setSelectedTabId(Number(e.target.value))}
                className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold text-wan-ink disabled:opacity-60"
              >
                {tabs.map((t) => (
                  <option key={t.tabId} value={t.tabId}>
                    [{formatHostTypeLabel(t.hostType)}] {t.title || t.origin}
                  </option>
                ))}
              </select>
              {selectedTab && (
                <button
                  type="button"
                  onClick={() => focusEraporTab(selectedTab.tabId)}
                  className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#D6DCE5] bg-[#F3F5F8] hover:bg-slate-200 px-2.5 text-xs font-semibold text-wan-ink"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Lihat Tab e-Rapor
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5">
          {preflight.indicators.map((ind) => (
            <div
              key={ind.key}
              className={`rounded-lg border p-3 space-y-1 ${toneBadgeClass(ind.tone)}`}
            >
              <div className="flex items-center gap-1.5 font-bold text-xs">
                {toneIcon(ind.tone)}
                <span className="truncate">{ind.label}</span>
              </div>
              <p className="text-[11px] leading-relaxed">{ind.detail}</p>
            </div>
          ))}
        </div>

        {preflight.hardBlocks.length > 0 && (
          <div className="rounded-lg bg-rose-50 border border-rose-300 p-3 text-xs text-rose-900 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-rose-600" />
              Sinkronisasi Ditolak Otomatis (Harus Diperbaiki Dulu):
            </div>
            <ul className="list-disc pl-5 space-y-0.5">
              {preflight.hardBlocks.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </div>
        )}

        {preflight.warnings.length > 0 && preflight.hardBlocks.length === 0 && (
          <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Perhatian Sebelum Sinkronisasi:
            </div>
            <ul className="list-disc pl-5 space-y-0.5">
              {preflight.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Mode Switcher + Subject & Route Inspector */}
      <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#D6DCE5] pb-3">
          <div className="inline-flex rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-1">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => setDirection("push")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-bold transition-colors disabled:opacity-60 ${
                direction === "push"
                  ? "bg-[#0A0E16] text-[#2DD4BF]"
                  : "text-wan-slate hover:bg-white"
              }`}
            >
              <ArrowUpFromLine className="w-3.5 h-3.5" />
              Kirim ke e-Rapor (Push)
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => setDirection("pull")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-bold transition-colors disabled:opacity-60 ${
                direction === "pull"
                  ? "bg-[#0A0E16] text-[#2DD4BF]"
                  : "text-wan-slate hover:bg-white"
              }`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Tarik dari e-Rapor (Pull)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedSubjectId}
              disabled={busyAction}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                setPushAnalyzedKind(null);
              }}
              className="h-9 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs font-semibold text-wan-ink disabled:opacity-60"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>

            {direction === "pull" ? (
              <select
                value={pullKind}
                disabled={busyAction}
                onChange={(e) => {
                  setPullKind(e.target.value as PullDataKind);
                  setPullAnalyzedKind(null);
                }}
                className="h-9 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs font-semibold text-wan-ink disabled:opacity-60"
              >
                <option value="siswa">Data Siswa</option>
                <option value="tp">Tujuan Pembelajaran (TP)</option>
                <option value="nilai">Nilai Rapor (Tarik Balik)</option>
              </select>
            ) : (
              <select
                value={pushKind}
                disabled={busyAction}
                onChange={(e) => {
                  setPushKind(e.target.value as PushDataKind);
                  setPushAnalyzedKind(null);
                }}
                className="h-9 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs font-semibold text-wan-ink disabled:opacity-60"
              >
                <option value="nilai">Nilai Intrakurikuler &amp; T/R</option>
                <option value="tp">Tujuan Pembelajaran (TP)</option>
              </select>
            )}
          </div>
        </div>

        {/* Checklist Status Mapel (Per-Mapel Aman) */}
        {subjects.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-wan-slate">
              Daftar Checklist Mapel (Klik untuk Pindah Mapel dengan Aman):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((s) => {
                const st = subjectStatuses[s.id] || "idle";
                const isSelected = s.id === selectedSubjectId;
                const badgeIcon =
                  st === "synced"
                    ? "🟢"
                    : st === "conflict"
                    ? "🟡"
                    : st === "blocked"
                    ? "🔴"
                    : "⚪";
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={busyAction}
                    onClick={() => {
                      setSelectedSubjectId(s.id);
                      setPushAnalyzedKind(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
                      isSelected
                        ? "border-[#0F766E] bg-[#0A0E16] text-[#2DD4BF]"
                        : "border-[#D6DCE5] bg-[#F3F5F8] hover:bg-slate-200 text-wan-ink"
                    }`}
                  >
                    <span>{badgeIcon}</span>
                    <span>{s.code || s.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Detected links / manual route override */}
        <details className="rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-3 text-xs">
          <summary className="cursor-pointer font-bold text-wan-ink">
            Pengaturan Link Template / Form Tab e-Rapor (Terdeteksi Otomatis + Bisa Diubah Manual)
          </summary>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="font-semibold text-wan-slate">
                URL Unduhan Template Excel e-Rapor (<code>f_nilai_*.xlsx</code>)
              </span>
              <input
                type="text"
                value={customTemplateUrl}
                onChange={(e) => setCustomTemplateUrl(e.target.value)}
                placeholder="Otomatis dari link di Tab e-Rapor, atau tempel URL unduh..."
                className="w-full h-9 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs text-wan-ink"
              />
            </label>
            <label className="space-y-1 block">
              <span className="font-semibold text-wan-slate">
                URL Action Form Upload e-Rapor
              </span>
              <input
                type="text"
                value={customUploadAction}
                onChange={(e) => setCustomUploadAction(e.target.value)}
                placeholder="Otomatis dari form upload di Tab e-Rapor..."
                className="w-full h-9 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs text-wan-ink"
              />
            </label>
          </div>
          {selectedTab && selectedTab.excelLinks.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-wan-slate">Link terdeteksi:</span>
              {selectedTab.excelLinks.slice(0, 5).map((l, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCustomTemplateUrl(l.absUrl)}
                  className="rounded border border-[#0F766E] bg-white hover:bg-[#CCFBF1] px-2 py-0.5 text-[11px] font-semibold text-[#0F766E]"
                >
                  {l.text || l.href}
                </button>
              ))}
            </div>
          )}
        </details>

        {progressText && (
          <div className="rounded-lg bg-[#0A0E16] text-[#2DD4BF] px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
            <span>{progressText}</span>
          </div>
        )}

        {/* Action Button Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {direction === "pull" ? (
            <button
              type="button"
              onClick={handleInspectForPull}
              disabled={busyAction || !preflight.canOperate}
              className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-4 text-xs font-bold transition-colors disabled:bg-slate-300 disabled:text-slate-600"
            >
              <ArrowDownToLine className="w-4 h-4" />
              Periksa &amp; Pratinjau Data dari e-Rapor
            </button>
          ) : (
            <button
              type="button"
              onClick={handleInspectForPush}
              disabled={busyAction || !preflight.canOperate}
              className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-4 text-xs font-bold transition-colors disabled:bg-slate-300 disabled:text-slate-600"
            >
              <ShieldAlert className="w-4 h-4" />
              Periksa Konflik &amp; Bandingkan Sebelum Kirim
            </button>
          )}
        </div>

        {/* PULL PREVIEW TABLE */}
        {direction === "pull" && pullAnalyzedKind === "siswa" && (
          <div className="space-y-3 pt-2 border-t border-[#D6DCE5]">
            {pullOnlyWandrone.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-950 font-medium flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Ada {pullOnlyWandrone.length} siswa di WanDrone yang tidak ditemukan di e-Rapor (
                  {pullOnlyWandrone
                    .slice(0, 3)
                    .map((s) => s.full_name)
                    .join(", ")}
                  {pullOnlyWandrone.length > 3 ? ", ..." : ""}). Data mereka di WanDrone tidak
                  dihapus otomatis.
                </span>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                  <tr>
                    <th className="px-3 py-2">Nama di e-Rapor</th>
                    <th className="px-3 py-2">NISN</th>
                    <th className="px-3 py-2">Status Kecocokan</th>
                    <th className="px-3 py-2">Pilihan Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6DCE5]">
                  {pullStudentRows.map((row) => (
                    <tr key={row.rowKey} className="bg-white hover:bg-[#F3F5F8]">
                      <td className="px-3 py-2 font-semibold text-wan-ink">
                        {row.incoming.full_name}
                      </td>
                      <td className="px-3 py-2 font-mono">{row.incoming.nisn || "-"}</td>
                      <td className="px-3 py-2">
                        {row.matchKind === "NEW_IN_ERAPOR" && (
                          <span className="inline-flex rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                            Siswa Baru
                          </span>
                        )}
                        {row.matchKind === "MATCH_NISN" && (
                          <span className="inline-flex rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 font-bold">
                            Cocok NISN {row.hasConflictDiff ? "· Beda Data" : ""}
                          </span>
                        )}
                        {row.matchKind === "MATCH_NAME" && (
                          <span className="inline-flex rounded-full bg-teal-100 text-teal-800 px-2 py-0.5 font-bold">
                            Cocok Nama
                          </span>
                        )}
                        {row.matchKind === "AMBIGUOUS" && (
                          <span className="inline-flex rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-bold">
                            Mirip / Konfirmasi Manual
                          </span>
                        )}
                        {row.conflictNote && (
                          <div className="text-[11px] text-wan-slate mt-0.5">{row.conflictNote}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 space-y-1">
                        <select
                          value={row.decision}
                          onChange={(e) =>
                            updatePullStudentDecision(
                              row.rowKey,
                              e.target.value as PullStudentDecision
                            )
                          }
                          className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs font-semibold"
                        >
                          <option value="skip">Lewati (Pertahankan WanDrone)</option>
                          {row.matchKind === "NEW_IN_ERAPOR" && (
                            <option value="import_new">Tambah sebagai Siswa Baru</option>
                          )}
                          {row.matchedStudent && (
                            <option value="update_existing">Perbarui Data di WanDrone</option>
                          )}
                          {row.matchKind === "AMBIGUOUS" && (
                            <option value="pair_manual">Pasangkan Manual dengan Siswa...</option>
                          )}
                        </select>
                        {row.decision === "pair_manual" && (
                          <select
                            value={row.manualPairStudentId || ""}
                            onChange={(e) =>
                              updatePullStudentDecision(row.rowKey, "pair_manual", e.target.value)
                            }
                            className="block w-full h-8 rounded border border-amber-300 bg-amber-50 px-2 text-xs"
                          >
                            <option value="">-- Pilih Siswa WanDrone --</option>
                            {students.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.full_name} ({s.nisn || "Tanpa NISN"})
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleApplyPullStudents}
                disabled={busyAction}
                className="h-9 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold"
              >
                Simpan Pilihan Siswa ke WanDrone
              </button>
            </div>
          </div>
        )}

        {direction === "pull" && pullAnalyzedKind === "tp" && (
          <div className="space-y-3 pt-2 border-t border-[#D6DCE5]">
            <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                  <tr>
                    <th className="px-3 py-2 w-10">Pilih</th>
                    <th className="px-3 py-2">Rumusan TP di e-Rapor</th>
                    <th className="px-3 py-2">Semester</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6DCE5]">
                  {pullTpItems.map((item, idx) => (
                    <tr key={idx} className="bg-white">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) =>
                            setPullTpItems((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, selected: e.target.checked } : x))
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2">{item.text}</td>
                      <td className="px-3 py-2">{item.semester || activeYear?.semester || 1}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleApplyPullTps}
                disabled={busyAction}
                className="h-9 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold"
              >
                Simpan TP Terpilih ke WanDrone
              </button>
            </div>
          </div>
        )}

        {direction === "pull" && pullAnalyzedKind === "nilai" && pushGradeRows.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-[#D6DCE5]">
            <p className="text-xs text-wan-slate">
              Ditemukan{" "}
              <strong>
                {pushGradeRows.filter((r) => r.studentEnrollmentId && r.eraporScore !== null).length}
              </strong>{" "}
              siswa yang sudah memiliki nilai di e-Rapor untuk ditarik ke WanDrone.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleApplyPullGradesFromErapor}
                disabled={busyAction}
                className="h-9 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold"
              >
                Tarik &amp; Simpan Nilai e-Rapor ke WanDrone
              </button>
            </div>
          </div>
        )}

        {/* PUSH PREVIEW TABLE (NILAI) */}
        {direction === "push" && pushAnalyzedKind === "nilai" && pushGradeRows.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-[#D6DCE5]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-1 font-bold">
                  🟢 Siap Isi Baru: {pushGradeRows.filter((r) => r.category === "READY_NEW").length}
                </span>
                <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-1 font-bold">
                  🟡 Konflik Berbeda: {pushGradeRows.filter((r) => r.category === "CONFLICT").length}
                </span>
                <span className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-1 font-bold">
                  ⚪ Sama (Skip): {pushGradeRows.filter((r) => r.category === "SAME").length}
                </span>
                <span className="rounded-full bg-rose-100 text-rose-800 px-2.5 py-1 font-bold">
                  🔴 Diblokir: {pushGradeRows.filter((r) => r.category === "BLOCKED").length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyPushBulkMode("only_empty")}
                  className="h-8 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-3 text-xs font-bold text-[#0F766E]"
                >
                  Hanya Isi yang Kosong (Aman)
                </button>
                <button
                  type="button"
                  onClick={() => applyPushBulkMode("overwrite_all_diff")}
                  className="h-8 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 px-3 text-xs font-bold text-amber-900"
                >
                  Isi Kosong + Timpa yang Berbeda
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                  <tr>
                    <th className="px-3 py-2">No</th>
                    <th className="px-3 py-2">Siswa (e-Rapor)</th>
                    <th className="px-3 py-2">e-Rapor Sekarang</th>
                    <th className="px-3 py-2">WanDrone Baru</th>
                    <th className="px-3 py-2">Status &amp; Proteksi</th>
                    <th className="px-3 py-2">Keputusan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6DCE5]">
                  {pushGradeRows.map((row) => (
                    <tr key={row.rowIndex} className="bg-white hover:bg-[#F3F5F8]">
                      <td className="px-3 py-2">{row.no}</td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-wan-ink">{row.studentName}</div>
                        <div className="text-[11px] text-wan-slate font-mono">
                          NISN: {row.nisn || "-"} · {row.matchedBy}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {row.eraporScore !== null ? (
                          <span className="font-mono font-semibold">
                            {row.eraporScore} ({row.eraporTpSummary})
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Kosong</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {row.wandroneScore !== null ? (
                          <span className="font-mono font-bold text-[#0F766E]">
                            {row.wandroneScore} ({row.wandroneTpSummary})
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Kosong</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {row.category === "READY_NEW" && (
                          <span className="inline-flex rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                            Siap Isi Baru
                          </span>
                        )}
                        {row.category === "CONFLICT" && (
                          <span className="inline-flex rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-bold">
                            Konflik Berbeda
                          </span>
                        )}
                        {row.category === "SAME" && (
                          <span className="inline-flex rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 font-bold">
                            Sudah Sama
                          </span>
                        )}
                        {row.category === "BLOCKED" && (
                          <span className="inline-flex rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 font-bold">
                            Diblokir
                          </span>
                        )}
                        <div className="text-[11px] text-wan-slate mt-0.5">{row.reason}</div>
                      </td>
                      <td className="px-3 py-2">
                        {row.category === "BLOCKED" || row.category === "SAME" ? (
                          <span className="text-slate-400 text-[11px]">
                            {row.category === "BLOCKED" ? "Ditolak" : "Dilewati"}
                          </span>
                        ) : (
                          <select
                            value={row.choice}
                            onChange={(e) =>
                              updatePushRowChoice(
                                row.rowIndex,
                                e.target.value as PushConflictChoice
                              )
                            }
                            className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs font-semibold"
                          >
                            <option value="keep_erapor">Pertahankan e-Rapor (Jangan Kirim)</option>
                            <option value="overwrite_erapor">
                              {row.category === "READY_NEW"
                                ? "Kirim ke e-Rapor"
                                : "Timpa dengan Nilai WanDrone"}
                            </option>
                            {row.category === "CONFLICT" && row.studentEnrollmentId && (
                              <option value="pull_to_wandrone">
                                Tarik Nilai e-Rapor ke WanDrone
                              </option>
                            )}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-xs text-wan-slate">
                Akan dikirim: <strong>{actionablePushRows.length}</strong> siswa (
                <strong>{overwriteConflictRows.length}</strong> menimpa nilai lama) · Tarik balik:{" "}
                <strong>{pullBackConflictRows.length}</strong> siswa
              </div>
              <button
                type="button"
                onClick={requestExecutePush}
                disabled={
                  busyAction ||
                  pushRombelMismatch ||
                  (actionablePushRows.length === 0 && pullBackConflictRows.length === 0)
                }
                className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600"
              >
                <ArrowUpFromLine className="w-4 h-4" />
                Eksekusi Kirim ke Tab e-Rapor
              </button>
            </div>
          </div>
        )}

        {/* PUSH PREVIEW TABLE (TP) */}
        {direction === "push" && pushAnalyzedKind === "tp" && (
          <div className="space-y-3 pt-2 border-t border-[#D6DCE5]">
            <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                  <tr>
                    <th className="px-3 py-2 w-10">Kirim</th>
                    <th className="px-3 py-2">Kode</th>
                    <th className="px-3 py-2">Rumusan TP (Maks 100 Karakter)</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6DCE5]">
                  {pushTpRows.map((row) => (
                    <tr key={row.tpId} className="bg-white">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={row.includeInPush}
                          onChange={(e) =>
                            setPushTpRows((prev) =>
                              prev.map((r) =>
                                r.tpId === row.tpId ? { ...r, includeInPush: e.target.checked } : r
                              )
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2 font-mono">{row.tpCode}</td>
                      <td className="px-3 py-2">{row.condensedText}</td>
                      <td className="px-3 py-2">
                        {row.category === "READY_NEW" && (
                          <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                            TP Baru
                          </span>
                        )}
                        {row.category === "SAME" && (
                          <span className="rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 font-bold">
                            Sudah Ada
                          </span>
                        )}
                        {row.category === "CONFLICT" && (
                          <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-bold">
                            Mirip di e-Rapor
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={requestExecutePush}
                disabled={busyAction}
                className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold"
              >
                <ArrowUpFromLine className="w-4 h-4" />
                Kirim TP Terpilih ke Tab e-Rapor
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Snapshot / Backup History */}
      {snapshots.length > 0 && (
        <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0F766E]" />
            <h3 className="font-display font-bold text-sm text-wan-ink">
              Riwayat &amp; Cadangan Nilai Lama (Snapshot Proteksi)
            </h3>
          </div>
          <div className="divide-y divide-[#D6DCE5]">
            {snapshots.slice(0, 5).map((snap) => (
              <div
                key={snap.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-wan-ink">{snap.summary}</div>
                  <div className="text-[11px] text-wan-slate">
                    {new Date(snap.createdAt).toLocaleString("id-ID")} · {snap.className} ·{" "}
                    {snap.eraporOrigin}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadSyncSnapshotJson(snap)}
                  className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#D6DCE5] bg-[#F3F5F8] hover:bg-slate-200 px-2.5 text-xs font-semibold text-wan-ink"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Cadangan (.json)
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <ExtensionSetupModal
        open={setupModalOpen}
        extStatus={extStatus}
        checking={checkingExt}
        onRecheck={refreshExtensionAndTabs}
        onClose={() => setSetupModalOpen(false)}
      />

      <ConfirmDialog
        open={confirmOverwriteOpen}
        title="Konfirmasi Menimpa Nilai e-Rapor"
        message={`Anda memilih untuk menimpa ${overwritePendingCount} nilai yang sudah terisi di e-Rapor Dapodik dengan nilai dari WanDrone.`}
        details={[
          "Nilai lama yang ada di e-Rapor akan direkam terlebih dahulu ke Riwayat Snapshot sebelum dikirim.",
          "Hanya baris yang Anda pilih 'Timpa' yang akan diubah; baris lain tetap aman.",
        ]}
        confirmLabel="Buat Cadangan & Kirim Sekarang"
        cancelLabel="Periksa Ulang"
        tone="warning"
        busy={busyAction}
        onConfirm={executePushNilai}
        onCancel={() => setConfirmOverwriteOpen(false)}
      />
    </div>
  );
}
