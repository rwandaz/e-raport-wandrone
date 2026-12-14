import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  CheckCircle2,
  Download,
  ExternalLink,
  Filter,
  History,
  Loader2,
  Lock,
  Puzzle,
  RefreshCw,
  RotateCw,
  Search,
  Settings2,
  ShieldCheck,
  Wifi,
  XCircle,
} from "lucide-react";
import { api, triggerExcelDownload } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ExtensionSetupModal } from "../components/ExtensionSetupModal";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { ModalDialog } from "../components/ModalDialog";
import { SyncHistoryConsole } from "../components/SyncHistoryConsole";
import type {
  AcademicYear,
  AttendanceAndNoteRow,
  ClassGroup,
  GradeLevel,
  P5Project,
  PageId,
  School,
  Student,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";

type LiveSyncViewMode = "pull" | "push" | "audit" | "history";
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  checkEraporHealth,
  collectCandidateRouteUrls,
  diagnoseEraporStructure,
  discoverEraporSiteMap,
  EXTENSION_DOWNLOAD_URL,
  fetchEraporTpForSubject,
  fetchTabResource,
  fillActivePageInputs,
  fillAttendancePage,
  focusEraporTab,
  formatHostTypeLabel,
  inspectEraporTab,
  onExtensionReady,
  pingExtension,
  readActiveTable,
  reloadReturningToPage,
  REQUIRED_EXTENSION_VERSION,
  scanEraporTabs,
  shadowBatchExtractNilai,
  shadowExtractSiswaKelengkapan,
  shadowPullKokurikuler,
  shadowSubmitAttendance,
  shadowSubmitEkskulWeb,
  shadowSubmitFileUpload,
  shadowSubmitKenaikan,
  shadowSubmitKokurikuler,
  shadowSubmitNilaiWeb,
  shadowSubmitSiswaKelengkapan,
  shadowSyncExtract,
  shadowSyncTpWeb,
  submitAttendanceForm,
  submitFormUpload,
  type EraporFormInfo,
  type EraporHealthStatus,
  type EraporSiteMap,
  type EraporStructureDiagnostics,
  type EraporTabInfo,
  type ExtensionStatus,
  type FormUploadResult,
  type ShadowNilaiWebRow,
  type ShadowPullKokurikulerResult,
  type ShadowSiswaKelengkapanRow,
  type ShadowTpAddItem,
  type ShadowTpDeleteItem,
  type ShadowTpEditItem,
  type SiswaKelengkapanFields,
} from "../utils/eraporExtensionBridge";
import {
  buildEraporTpExcel,
  condenseForEraporTp,
  formatPromotionLabel,
  inferDapodikSubjectCode,
  injectEraporNilaiExcel,
  matchEkskulName,
  matchRombelToClassName,
  normalizeEkskulPredicate,
  normalizeNisn,
  normalizeStudentName,
  parseEraporNilaiTemplate,
  parseFlexibleDateToIso,
  parseStudentsExcelWithMeta,
  parseTpsFromEraporExcel,
  parseTtlField,
  previewAndInjectEraporEkskul,
  sortSubjectsDapodikOrder,
  type MatchedEraporEkskulRow,
  type ParsedEraporNilaiStudent,
  type ParsedEraporNilaiTemplate,
  type ParsedEraporTpCol,
} from "../utils/eraporSdBridge";
import {
  appendRestorePoint,
  buildSyncHistoryScopeKey,
  clearRestoreHistory,
  listRestorePoints,
  markRestorePointRolledBack,
  setSyncHistoryScope,
  snapshotGradeForRestore,
  snapshotStudentForRestore,
  snapshotTpForRestore,
  subscribeSyncHistoryScope,
  type RestorePointRecord,
} from "../utils/eraporSyncHistory";
import {
  analyzePullStudents,
  analyzePushAttendanceAndNotes,
  analyzePushGrades,
  analyzePushTpPlan,
  analyzePushTps,
  checkTemplateSubjectMatch,
  checkTpSubjectContextMatch,
  evaluatePreflightChecks,
  inferCoreSubjectKey,
  isCompatibleSubjectKeys,
  isExtensionVersionMismatch,
  isUploadFormMatchingKind,
  isUploadFormMatchingSubject,
  isValidAttendanceTableHeaders,
  mapEraporTpColumnsToWandroneTps,
  mapEraporTpFlagsToWandroneIds,
  resolveSubjectArtifactsFromSiteMap,
  type EraporExistingTpItem,
  type IncomingEraporStudent,
  type IndicatorTone,
  type PreflightIndicatorKey,
  type PullStudentAnalysisRow,
  type PullStudentDecision,
  type PushAttendanceDiffRow,
  type PushConflictChoice,
  type PushGradeDiffRow,
  type PushRowCategory,
  type PushTpDiffRow,
  type PushTpOrphanAction,
  type PushTpOrphanRow,
  type PushTpRowAction,
  type SyncAuditDiffItem,
  type SyncAuditReport,
  type SyncAuditSection,
  verifyPostWriteDiff,
  type PostWriteVerificationResult,
} from "../utils/eraporSyncProtections";

type SyncDirection = "pull" | "push";
type PullDataKind = "siswa" | "tp" | "nilai" | "ekskul" | "absensi" | "kokurikuler";
type PushDataKind = "nilai" | "tp" | "ekskul" | "kokurikuler" | "absensi" | "siswa";
type SubjectSyncState = "idle" | "conflict" | "blocked" | "synced";

interface PullKokurikulerActivityPreview {
  activityId: string;
  activityName: string;
  dimensions: {
    eRaporId: string;
    eRaporName: string;
    subdimension: string;
    wandroneDimId: string;
    wandroneDimName: string;
    filledCount: number;
    totalCount: number;
  }[];
  targetDimIds: string[];
  existingProjectId: string | null;
  missingDimIds: string[];
  selected: boolean;
}

interface PullKokurikulerPreviewRow {
  rowKey: string;
  activityId: string;
  activityName: string;
  dimensionId: string;
  dimensionName: string;
  subdimensionName: string;
  studentName: string;
  nisn: string;
  nis: string;
  studentEnrollmentId: string | null;
  level: "SB" | "BSH" | "SAB";
  rawLabel: string;
  processNote: string;
  hasEraporDesc: boolean;
  fromDescOnly?: boolean;
  existingLevel: string | null;
  existingNote: string | null;
  selected: boolean;
}

interface PushKokurikulerPreviewRow {
  rowKey: string;
  projectId: string;
  projectTitle: string;
  dimensionId: string;
  dimensionName: string;
  studentEnrollmentId: string;
  studentName: string;
  nisn: string;
  wandroneLevel: string;
  eraporCode: "1" | "2" | "3";
  eraporLabel: "Berkembang" | "Cakap" | "Mahir";
  processNote?: string | null;
  selected: boolean;
}

interface SyncOutcomePopupState {
  status: "success" | "warning" | "error";
  direction: "pull" | "push" | "rollback" | "sync";
  title: string;
  message: string;
  details?: string[];
}

interface BatchNilaiReviewItem {
  subject: Subject;
  ready: boolean;
  canSend: boolean;
  selected: boolean;
  includeConflicts: boolean;
  parsed: ParsedEraporNilaiTemplate | null;
  targetPageUrl: string | null;
  readyNewRows: PushGradeDiffRow[];
  conflictRows: PushGradeDiffRow[];
  toSend: PushGradeDiffRow[];
  readyNewCount: number;
  conflictCount: number;
  sameCount: number;
  blockedCount: number;
  rombelMismatch: boolean;
  note: string;
}

function withBatchItemSelection(
  row: BatchNilaiReviewItem,
  opts: { selected?: boolean; includeConflicts?: boolean }
): BatchNilaiReviewItem {
  if (!row.canSend) return row;
  const includeConflicts = opts.includeConflicts ?? row.includeConflicts;
  const toSend = [...row.readyNewRows, ...(includeConflicts ? row.conflictRows : [])];
  const ready = toSend.length > 0;
  const selected = opts.selected !== undefined ? opts.selected && ready : row.selected && ready;
  return {
    ...row,
    includeConflicts,
    toSend,
    ready,
    selected,
    note: ready
      ? `${toSend.length} nilai siap dikirim (${row.readyNewCount} baru, ${row.conflictCount} konflik, ${row.sameCount} sama).`
      : `${row.conflictCount} nilai berbeda — centang mapel atau pilih mode "Timpa semua perbedaan" untuk mengirim.`,
  };
}

interface PushSiswaKelengkapanRow {
  pesertaDidikId: string;
  no: number;
  studentName: string;
  nis: string;
  nisn: string;
  rombel: string;
  matchedStudentId: string | null;
  eraporCurrent: SiswaKelengkapanFields;
  draft: SiswaKelengkapanFields;
  selected: boolean;
}

const SISWA_FIELD_KEYS: (keyof SiswaKelengkapanFields)[] = [
  "nm_siswa",
  "alamat_siswa",
  "status_dalam_kel",
  "anak_ke",
  "sekolah_asal",
  "diterima_kelas",
  "alamat_ortu",
  "telepon_ortu",
  "alamat_wali",
  "telepon_wali",
];

function computeSiswaChangedFields(
  row: PushSiswaKelengkapanRow,
  includeName: boolean
): Partial<SiswaKelengkapanFields> {
  const out: Partial<SiswaKelengkapanFields> = {};
  for (const k of SISWA_FIELD_KEYS) {
    if (k === "nm_siswa" && !includeName) continue;
    const nextVal = (row.draft[k] ?? "").trim();
    const prevVal = (row.eraporCurrent[k] ?? "").trim();
    if (k === "nm_siswa" && !nextVal) continue;
    if (nextVal !== prevVal) {
      out[k] = nextVal;
    }
  }
  return out;
}

function pickShadowNilaiExcelUrl(
  excelLinks: { text: string; href: string; absUrl: string; contextText?: string }[],
  subject: Subject,
  subjectSelected?: boolean
): string | undefined {
  const cleanLinks = excelLinks.filter(
    (l) => !/ekskul|dashboard|cetak|rekap|leger/i.test(`${l.text} ${l.href}`)
  );
  if (cleanLinks.length === 0) return undefined;
  const exact = cleanLinks.find(
    (l) => checkTpSubjectContextMatch(`${l.contextText || ""} ${l.text} ${l.href}`, subject).ok
  );
  if (exact?.absUrl) return exact.absUrl;
  if (subjectSelected) {
    return (cleanLinks.find((l) => /f_nilai|\.xlsx/i.test(`${l.text} ${l.href}`)) || cleanLinks[0])?.absUrl;
  }
  const fNilaiOnly = cleanLinks.filter((l) => /f_nilai|format_nilai|\.xlsx/i.test(`${l.text} ${l.href}`));
  if (fNilaiOnly.length === 1) {
    const check = checkTpSubjectContextMatch(
      `${fNilaiOnly[0].contextText || ""} ${fNilaiOnly[0].text} ${fNilaiOnly[0].href}`,
      subject
    );
    if (!check.reason || !/berbeda|lain|bukan/i.test(check.reason)) {
      return fNilaiOnly[0].absUrl;
    }
  }
  return undefined;
}

function pickShadowEkskulExcelUrl(
  excelLinks: { text: string; href: string; absUrl: string; contextText?: string }[]
): string | undefined {
  return (
    excelLinks.find((l) => /f_nilai_ekskul|f_ekskul|formatekskul/i.test(`${l.text} ${l.href}`)) ||
    excelLinks.find((l) => /ekskul|ekstrakurikuler/i.test(`${l.contextText || ""} ${l.text} ${l.href}`)) ||
    excelLinks.find((l) => /\.xlsx|f_nilai|download|format/i.test(`${l.text} ${l.href}`))
  )?.absUrl;
}

function buildParsedTemplateFromWebRows(params: {
  webRows: ShadowNilaiWebRow[];
  tpHeaders?: string[];
  tpUuids?: string[];
  subject: Subject;
  wandroneTps: TujuanPembelajaran[];
  activeClass: ClassGroup;
}): ParsedEraporNilaiTemplate {
  const maxTpCount = Math.max(
    0,
    ...params.webRows.map((r) => Math.max(r.tpOptimalChecked.length, r.tpNeedsHelpChecked.length))
  );
  const usedTpIds = new Set<string>();
  const tpColumns: ParsedEraporTpCol[] = Array.from({ length: maxTpCount }, (_, i) => {
    const rawUuid = (params.tpUuids?.[i] || "").trim();
    const rawHeader = (params.tpHeaders?.[i] || "").replace(/\s+/g, " ").trim();
    const meaningfulHeader =
      rawHeader.length >= 6 && !/^(?:tp\s*\d+|\d+|t|r)$/i.test(rawHeader) ? rawHeader : "";
    let matchedTp: TujuanPembelajaran | undefined;
    if (rawUuid) {
      matchedTp = params.wandroneTps.find((t) => !usedTpIds.has(t.id) && t.id === rawUuid);
    }
    if (!matchedTp && meaningfulHeader) {
      const hdrLower = meaningfulHeader.toLowerCase();
      matchedTp = params.wandroneTps.find(
        (t) =>
          !usedTpIds.has(t.id) &&
          (t.description.trim().toLowerCase() === hdrLower ||
            condenseForEraporTp(t.description).toLowerCase() === hdrLower ||
            (t.tp_code && hdrLower.includes(t.tp_code.trim().toLowerCase())))
      );
    }
    if (!matchedTp && !meaningfulHeader && !rawUuid) {
      const fallbackTp = params.wandroneTps[i];
      if (fallbackTp && !usedTpIds.has(fallbackTp.id)) matchedTp = fallbackTp;
    }
    if (matchedTp) usedTpIds.add(matchedTp.id);
    return {
      colIndex: 8 + i,
      colLetter: `TP${i + 1}`,
      tpUuid: rawUuid || matchedTp?.id || `web_tp_${i + 1}`,
      tpText: meaningfulHeader || matchedTp?.description || `TP ${i + 1} (Input Web E-Raport Dapodik)`,
      tpCode: matchedTp?.tp_code || (meaningfulHeader ? "" : `TP${i + 1}`),
    };
  });
  const students: ParsedEraporNilaiStudent[] = params.webRows.map((row, idx) => {
    const existingTpStatuses: Record<number, "" | "T" | "R"> = {};
    for (let i = 0; i < maxTpCount; i++) {
      const col = 8 + i;
      if (row.tpOptimalChecked[i]) existingTpStatuses[col] = "T";
      else if (row.tpNeedsHelpChecked[i]) existingTpStatuses[col] = "R";
      else existingTpStatuses[col] = "";
    }
    return {
      rowIndex: row.rowIndex,
      no: idx + 1,
      nisn: normalizeNisn(row.nisnRaw) || row.nisnRaw || "",
      studentName: row.name,
      existingScore: row.score,
      existingTpStatuses,
      existingHighestDescription: row.highestDescription || null,
      existingLowestDescription: row.lowestDescription || null,
      existingDescription: row.description || null,
    };
  });
  return {
    title: `${params.subject.name} (${params.activeClass.name}) [Form Web]`,
    lastRow: students.length,
    rombelId: params.activeClass.name,
    dapodikSubjectCode: inferDapodikSubjectCode(params.subject) || "",
    tpColumns,
    students,
  };
}

function buildMatchedEkskulFromWebTable(params: {
  headers: string[];
  rows: string[][];
  ekskulRows: StudentExtracurricularRow[];
  overwriteMode: "fill_empty" | "overwrite_all";
}): MatchedEraporEkskulRow[] {
  const lower = params.headers.map((h) => h.toLowerCase());
  const nameCol = lower.findIndex((h) => h.includes("nama") && !/(ekskul|kegiatan|pembina|sekolah)/.test(h));
  const nisnCol = lower.findIndex((h) => h.includes("nisn") || /\bnis\b/.test(h));
  const eksCol = lower.findIndex((h) => h.includes("ekskul") || h.includes("ekstra") || h.includes("kegiatan"));
  const predCol = lower.findIndex((h) => h.includes("predikat") || h.includes("nilai"));
  const descCol = lower.findIndex((h) => h.includes("keterangan") || h.includes("deskripsi"));

  return params.rows
    .map((r, idx) => {
      const stuName = (nameCol >= 0 ? r[nameCol] : r[1] || r[0] || "").trim();
      const nisnRaw = nisnCol >= 0 ? (r[nisnCol]?.match(/\d{8,12}/)?.[0] || "") : "";
      const eksName = (eksCol >= 0 ? r[eksCol] : "").trim();
      const ePred = (predCol >= 0 ? r[predCol] : "").trim();
      const eDesc = (descCol >= 0 ? r[descCol] : "").trim();
      const normN = normalizeStudentName(stuName);
      const normEks = eksName.toLowerCase();
      const normStuNisn = normalizeNisn(nisnRaw);

      const eksMatches = params.ekskulRows.filter((w) => {
        if (!normEks) return true;
        return matchEkskulName(w.extracurricular_name, eksName);
      });
      // 2-pass matching: NISN terlebih dahulu; nama hanya jika unik & tidak bentrok NISN
      let wanHit = normStuNisn
        ? eksMatches.find((w) => normalizeNisn(w.nisn) === normStuNisn)
        : undefined;
      if (!wanHit && normN) {
        const nameCandidates = eksMatches.filter((w) => {
          if (normalizeStudentName(w.student_name) !== normN) return false;
          const wNisn = normalizeNisn(w.nisn);
          return !normStuNisn || !wNisn || wNisn === normStuNisn;
        });
        if (nameCandidates.length === 1) wanHit = nameCandidates[0];
      }

      const shouldFill =
        Boolean(wanHit) &&
        (params.overwriteMode === "overwrite_all" || (!ePred && !eDesc));

      return {
        rowIndex: idx + 1,
        no: idx + 1,
        studentName: stuName || wanHit?.student_name || `Siswa ${idx + 1}`,
        nisn: normStuNisn || normalizeNisn(wanHit?.nisn) || "",
        ekskulName: eksName || wanHit?.extracurricular_name || "Ekstrakurikuler",
        predicate: shouldFill ? (normalizeEkskulPredicate(wanHit!.predicate) || "") : ePred,
        description: shouldFill ? (wanHit!.description || "") : eDesc,
        eraporPredicate: ePred || undefined,
        eraporDescription: eDesc || undefined,
        matched: Boolean(wanHit),
      };
    })
    .filter((item) => item.studentName.length > 0);
}

function mergeAttendanceWithCatatan(
  absHeaders: string[],
  absRows: string[][],
  catHeaders: string[],
  catRows: string[][]
): { headers: string[]; rows: string[][] } {
  const lowerAbs = absHeaders.map((h) => h.toLowerCase());
  if (lowerAbs.some((h) => h.includes("catatan"))) {
    return { headers: absHeaders, rows: absRows };
  }
  const lowerCat = catHeaders.map((h) => h.toLowerCase());
  const catNoteCol = lowerCat.findIndex((h) => /catatan|deskripsi|keterangan/i.test(h));
  if (catNoteCol < 0 || catRows.length === 0) {
    return { headers: absHeaders, rows: absRows };
  }
  const catNisnCol = lowerCat.findIndex((h) => h.includes("nisn"));
  const catNameCol = lowerCat.findIndex(
    (h) => h.includes("nama") && !/(sekolah|guru|mapel|kelas|rombel)/.test(h)
  );
  const absNisnCol = lowerAbs.findIndex((h) => h.includes("nisn"));
  const absNameCol = lowerAbs.findIndex(
    (h) => h.includes("nama") && !/(sekolah|guru|mapel|kelas|rombel)/.test(h)
  );
  const mergedRows = absRows.map((row) => {
    const absNisn = absNisnCol >= 0 ? normalizeNisn(row[absNisnCol]) : "";
    const absName = absNameCol >= 0 ? normalizeStudentName(row[absNameCol]) : "";
    const catHit = catRows.find((cr) => {
      if (absNisn && catNisnCol >= 0 && normalizeNisn(cr[catNisnCol]) === absNisn) return true;
      if (absName && catNameCol >= 0 && normalizeStudentName(cr[catNameCol]) === absName) return true;
      return false;
    });
    return [...row, (catHit?.[catNoteCol] || "").trim()];
  });
  return {
    headers: [...absHeaders, "Catatan Wali Kelas"],
    rows: mergedRows,
  };
}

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

function preflightPurposeHint(key: PreflightIndicatorKey): string {
  if (key === "extension") return "Fungsi: penghubung aman E-Raport WanDrone ↔ Tab E-Raport Dapodik (termasuk Tab Bayangan).";
  if (key === "tab") return "Fungsi: memastikan tab sebelah benar-benar E-Raport Dapodik.";
  if (key === "session") return "Fungsi: memastikan akun Guru/Wali Kelas sedang login aktif.";
  if (key === "school_match") return "Fungsi: cegah salah tarik/kirim data antar sekolah berbeda.";
  if (key === "semester") return "Fungsi: cegah salah kirim nilai ke semester/tahun ajaran lain.";
  return "Fungsi: pastikan kelas aktif & kode mapel Dapodik terisi.";
}

function pushCategoryRank(cat: PushRowCategory): number {
  if (cat === "CONFLICT") return 0; // Konflik paling atas agar tidak terlewat!
  if (cat === "BLOCKED") return 1;
  if (cat === "READY_NEW") return 2;
  return 3;
}

function parseStudentsFromHtmlTable(headers: string[], rows: string[][]): IncomingEraporStudent[] {
  const lower = headers.map((h) => h.toLowerCase().trim());
  if (lower.length < 2 || rows.length === 0) return [];
  const findCol = (pred: (h: string) => boolean) => lower.findIndex(pred);

  const nameIdx = findCol(
    (h) =>
      h.includes("nama") &&
      !/(ayah|ibu|wali|sekolah|guru|mapel|mata\s*pelajaran|rombel|kelas|kegiatan|ekskul|progres)/.test(
        h
      )
  );
  const nisnIdx = findCol((h) => h.includes("nisn"));
  const nisIdx = findCol((h) => (h === "nis" || /\bnis\b|\bnipd\b/.test(h)) && !h.includes("nisn"));
  const nikIdx = findCol((h) => h === "nik" || h.includes("nik "));
  const jkIdx = findCol((h) => h === "jk" || h === "l/p" || h.includes("kelamin"));
  const noIdx = findCol((h) => h === "no" || h === "no." || h.includes("absen") || h.includes("urut"));
  const birthPlaceIdx = findCol((h) => h.includes("tempat lahir") || h === "tmp lahir");
  const birthDateIdx = findCol((h) => h.includes("tanggal lahir") || h.includes("tgl lahir"));
  const ttlIdx = findCol((h) => h === "ttl" || h.includes("tempat, tgl") || h.includes("tempat, tanggal"));
  const religionIdx = findCol((h) => h.includes("agama"));
  const addressIdx = findCol((h) => h.includes("alamat"));
  const fatherIdx = findCol((h) => h.includes("ayah"));
  const motherIdx = findCol((h) => h.includes("ibu"));
  const phoneIdx = findCol((h) => h.includes("hp") || h.includes("telp") || h.includes("telepon"));
  const rombelIdx = findCol(
    (h) =>
      h === "rombel saat ini" ||
      h === "rombel" ||
      h === "rombongan belajar" ||
      h === "nama rombel" ||
      h === "kelas" ||
      h === "nama kelas" ||
      h === "kelas saat ini" ||
      ((h.includes("rombel") ||
        h.includes("rombongan belajar") ||
        (h.includes("kelas") &&
          !h.includes("wali") &&
          !h.includes("ketua") &&
          !h.includes("ruang") &&
          !h.includes("jarak") &&
          !h.includes("tinggal"))) &&
        !h.includes("jumlah"))
  );
  const tingkatIdx = findCol(
    (h) =>
      h === "tingkat" ||
      h === "tingkat pendidikan" ||
      h === "tingkat kelas" ||
      h === "kelas/tingkat"
  );

  const hasStudentIdentityCol =
    nisnIdx >= 0 ||
    nisIdx >= 0 ||
    nikIdx >= 0 ||
    jkIdx >= 0 ||
    birthPlaceIdx >= 0 ||
    birthDateIdx >= 0 ||
    ttlIdx >= 0 ||
    religionIdx >= 0 ||
    addressIdx >= 0 ||
    fatherIdx >= 0 ||
    motherIdx >= 0;

  const looksNonStudentTable =
    lower.some((h) =>
      /(mata\s*pelajaran|\bmapel\b|progres|status\s+nilai|tujuan\s+pembelajaran|\bsakit\b|\bizin\b|\balpa\b|ekstrakurikuler)/.test(
        h
      )
    ) &&
    nisnIdx < 0 &&
    nisIdx < 0;

  if (nameIdx < 0 || !hasStudentIdentityCol || looksNonStudentTable) {
    return [];
  }

  const out: IncomingEraporStudent[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const name = (r[nameIdx] || "").trim();
    if (!name || /tidak ada data|no data|keterangan/i.test(name)) continue;
    const rawNisnCell = nisnIdx >= 0 ? (r[nisnIdx] || "").trim() : "";
    const nisn = normalizeNisn(rawNisnCell) || rawNisnCell.replace(/[^0-9]/g, "").trim();
    const nis = nisIdx >= 0 ? (r[nisIdx] || "").trim() : "";
    const nik = nikIdx >= 0 ? (r[nikIdx] || "").replace(/[^0-9]/g, "").trim() : "";
    const jkRaw = jkIdx >= 0 ? (r[jkIdx] || "").toUpperCase().trim() : "";
    const gender: "L" | "P" | undefined =
      jkRaw === "PRIA" || jkRaw === "L" || jkRaw === "LAKI-LAKI" || jkRaw === "LAKI" || jkRaw.startsWith("LAKI")
        ? "L"
        : jkRaw === "WANITA" || jkRaw === "P" || jkRaw === "PEREMPUAN" || jkRaw.startsWith("PEREMP") || jkRaw.startsWith("W")
        ? "P"
        : undefined;
    const no = noIdx >= 0 ? Number(r[noIdx]) : i + 1;
    const ttlParsed = ttlIdx >= 0 ? parseTtlField(r[ttlIdx]) : {};
    const birthPlace =
      (birthPlaceIdx >= 0 ? (r[birthPlaceIdx] || "").trim() : "") ||
      ttlParsed.birth_place ||
      undefined;
    const birthDate =
      (birthDateIdx >= 0 ? parseFlexibleDateToIso(r[birthDateIdx]) : undefined) ||
      ttlParsed.birth_date;
    let rombelVal = rombelIdx >= 0 ? (r[rombelIdx] || "").trim() : "";
    if (!rombelVal && tingkatIdx >= 0) {
      const tNum = Number((r[tingkatIdx] || "").trim());
      if (Number.isFinite(tNum) && tNum >= 1 && tNum <= 6) {
        rombelVal = `Kelas ${tNum}`;
      }
    }

    out.push({
      attendance_number: Number.isFinite(no) && no > 0 ? no : out.length + 1,
      nisn: nisn || undefined,
      nis: nis || undefined,
      nik: nik || undefined,
      full_name: name,
      gender,
      rombel: rombelVal || undefined,
      birth_place: birthPlace,
      birth_date: birthDate,
      religion: religionIdx >= 0 ? (r[religionIdx] || "").trim() || undefined : undefined,
      address: addressIdx >= 0 ? (r[addressIdx] || "").trim() || undefined : undefined,
      father_name: fatherIdx >= 0 ? (r[fatherIdx] || "").trim() || undefined : undefined,
      mother_name: motherIdx >= 0 ? (r[motherIdx] || "").trim() || undefined : undefined,
      guardian_phone: phoneIdx >= 0 ? (r[phoneIdx] || "").trim() || undefined : undefined,
    });
  }
  return out;
}

function parseTpsFromHtmlTable(
  headers: string[],
  rows: string[][],
  subject?: Subject | null
): { text: string; semester?: number; matchedSubjectRows?: number }[] {
  const lower = headers.map((h) => h.toLowerCase().trim());
  if (lower.length === 0 || rows.length === 0) return [];
  const tpIdx = lower.findIndex(
    (h) => h.includes("tujuan") || h.includes("deskripsi") || h.includes("rumusan") || /\btp\b/.test(h)
  );
  const looksOtherTable = lower.some((h) =>
    /(nisn|\bsakit\b|\bizin\b|\balpa\b|ekstrakurikuler)/.test(h)
  );
  if (tpIdx < 0 || looksOtherTable) return [];

  const semIdx = lower.findIndex((h) => h.includes("semester"));
  const mapelIdx = lower.findIndex((h) => h.includes("mapel") || h.includes("mata pelajaran"));

  const out: { text: string; semester?: number }[] = [];
  for (const r of rows) {
    if (subject && mapelIdx >= 0) {
      const cellMapel = (r[mapelIdx] || "").trim();
      if (cellMapel) {
        const matchRes = checkTpSubjectContextMatch(cellMapel, subject);
        if (!matchRes.ok) continue;
        const cellCore = inferCoreSubjectKey(cellMapel);
        const subjCore = inferCoreSubjectKey(`${subject.name} ${subject.code}`);
        const exactCoreAlias = Boolean(cellCore && subjCore && isCompatibleSubjectKeys(cellCore, subjCore));
        const normCell = cellMapel.toLowerCase();
        const normName = subject.name.toLowerCase();
        const normShort = (subject.short_name || subject.code || "").toLowerCase();
        if (
          !exactCoreAlias &&
          !normCell.includes(normName) &&
          !(normShort.length >= 2 && normCell.includes(normShort))
        ) {
          const cleanName = normName.replace(/[^a-z0-9\s]/g, " ");
          const cleanCell = normCell.replace(/[^a-z0-9\s]/g, " ");
          const subjWords = cleanName.split(/\s+/).filter((w) => w.length >= 4);
          if (subjWords.length > 0 && !subjWords.some((w) => cleanCell.includes(w))) {
            continue;
          }
        }
      }
    }
    const text = (r[tpIdx] || "").trim();
    if (!text || text.length < 6 || /tidak ada data|no data/i.test(text)) continue;
    const semVal = semIdx >= 0 ? Number(r[semIdx]) : undefined;
    out.push({
      text,
      semester: semVal === 1 || semVal === 2 ? semVal : undefined,
    });
  }
  return out;
}

function extractMatchingTableFromHtmlDoc(
  html: string,
  kind: "siswa" | "tp" | "absensi"
): { headers: string[]; rows: string[][] } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const tables = Array.from(doc.querySelectorAll("table"));
  let bestHeaders: string[] = [];
  let bestRows: string[][] = [];
  let bestScore = -1;

  for (const tbl of tables) {
    const theadThs = Array.from(tbl.querySelectorAll("thead th, thead td"));
    const headerCells =
      theadThs.length > 0
        ? theadThs
        : Array.from(tbl.querySelector("tr")?.querySelectorAll("th") ?? []);
    const headers = headerCells.map((el) => (el.textContent || "").replace(/\s+/g, " ").trim());
    const trSrc = Array.from(tbl.querySelectorAll("tbody tr"));
    const bodyTrs = trSrc.length > 0 ? trSrc : Array.from(tbl.querySelectorAll("tr")).slice(1);
    const rows = bodyTrs
      .map((tr) =>
        Array.from(tr.querySelectorAll("td, th")).map((c) =>
          (c.textContent || "").replace(/\s+/g, " ").trim()
        )
      )
      .filter((r) => r.length > 0 && r.some((v) => v !== ""));
    if (rows.length === 0) continue;

    const hdrJoined = headers.join(" ").toLowerCase();
    let score = Math.min(rows.length, 100);
    if (kind === "siswa") {
      if (!/(nisn|\bnis\b|\bjk\b|kelamin|nama\s+(?:lengkap|siswa|peserta))/.test(hdrJoined)) continue;
      score += 200;
    } else if (kind === "tp") {
      if (!/(tujuan|\bdeskripsi\b|\btp\b)/.test(hdrJoined)) continue;
      score += 200;
    } else if (!isValidAttendanceTableHeaders(headers)) {
      continue;
    } else {
      score += 200;
    }

    if (score > bestScore) {
      bestScore = score;
      bestHeaders = headers;
      bestRows = rows;
    }
  }

  return { headers: bestHeaders, rows: bestRows };
}

export function EraporLiveSyncPage({
  academicYearId,
  activeClass,
  activeYear,
  teacherFullName,
  schoolId,
  userId,
  onNavigate,
  onRefresh,
  onDirtyChange,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  teacherFullName?: string;
  schoolId?: string;
  userId?: string;
  onNavigate: (page: PageId) => void;
  onRefresh?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [activeMode, setActiveMode] = useState<LiveSyncViewMode>("pull");
  const direction: SyncDirection = activeMode === "pull" ? "pull" : "push";
  const setDirection = (next: SyncDirection) => setActiveMode(next);
  const [extStatus, setExtStatus] = useState<ExtensionStatus>({ installed: false });
  const [checkingExt, setCheckingExt] = useState(false);
  const [setupModalOpen, setSetupModalOpen] = useState(false);

  const [tabs, setTabs] = useState<EraporTabInfo[]>([]);
  const [selectedTabId, setSelectedTabId] = useState<number | null>(null);
  const [scanningTabs, setScanningTabs] = useState(false);
  const [siteMap, setSiteMap] = useState<EraporSiteMap | null>(null);
  const [resolvedUploadForm, setResolvedUploadForm] = useState<EraporFormInfo | null>(null);

  const [school, setSchool] = useState<School | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [allTps, setAllTps] = useState<TujuanPembelajaran[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [gradeRows, setGradeRows] = useState<SubjectGradeRow[]>([]);
  const [pullSubjectId, setPullSubjectId] = useState("");
  const [pullSubjectGradeRows, setPullSubjectGradeRows] = useState<SubjectGradeRow[]>([]);

  const [pullKind, setPullKind] = useState<PullDataKind>("siswa");
  const [pushKind, setPushKind] = useState<PushDataKind>("tp");
  const [showSyncOptions, setShowSyncOptions] = useState(false);

  // Pengaturan URL terpisah per mode (Ambil vs Kirim tidak saling menimpa)
  const [pullCustomTemplateUrl, setPullCustomTemplateUrl] = useState("");
  const [customTemplateUrl, setCustomTemplateUrl] = useState("");
  const [customUploadAction, setCustomUploadAction] = useState("");

  // Settingan mandiri tiap aksi Ambil Data
  const [pullStudentMode, setPullStudentMode] = useState<"all" | "fill_empty" | "only_new">("fill_empty");
  const [pullTpSemFilter, setPullTpSemFilter] = useState<"ALL" | 1 | 2>("ALL");
  const [pullTpMode, setPullTpMode] = useState<"add_new" | "replace">("add_new");
  const [pullNilaiMode, setPullNilaiMode] = useState<"fill_empty" | "overwrite">("fill_empty");
  const [pullIncludeTr, setPullIncludeTr] = useState(true);
  const [pullSyncTrEvenIfFilled, setPullSyncTrEvenIfFilled] = useState(true);
  const [pullEkskulMode, setPullEkskulMode] = useState<"fill_empty" | "overwrite">("fill_empty");
  const [pullAbsensiMode, setPullAbsensiMode] = useState<"fill_empty" | "overwrite">("fill_empty");

  // Settingan mandiri tiap aksi Kirim Data
  const [pushTpSemFilter, setPushTpSemFilter] = useState<"ALL" | 1 | 2>("ALL");
  const [pushTpOnlyNew, setPushTpOnlyNew] = useState(true);
  const [pushNilaiDefaultChoice, setPushNilaiDefaultChoice] = useState<"only_empty" | "overwrite_all_diff">("only_empty");
  const [pushIncludeTr, setPushIncludeTr] = useState(true);
  const [pushIncludeDescription, setPushIncludeDescription] = useState(true);
  const [pushEkskulMode, setPushEkskulMode] = useState<"fill_empty" | "overwrite_all">("fill_empty");
  const [pushAbsensiScope, setPushAbsensiScope] = useState<"both" | "attendance_only" | "note_only">("both");
  const [pushSiswaMode, setPushSiswaMode] = useState<"fill_empty" | "overwrite_from_wandrone">("fill_empty");
  const [pushSiswaSyncName, setPushSiswaSyncName] = useState(false);

  // Pre-Pull state (terpisah penuh dari Pre-Push)
  const [pullStudentRows, setPullStudentRows] = useState<PullStudentAnalysisRow[]>([]);
  const [pullOnlyWandrone, setPullOnlyWandrone] = useState<Student[]>([]);
  const [pullTpItems, setPullTpItems] = useState<{ text: string; semester?: number; selected: boolean }[]>([]);
  const [pullParsedTemplate, setPullParsedTemplate] = useState<ParsedEraporNilaiTemplate | null>(null);
  const [pullGradeRows, setPullGradeRows] = useState<PushGradeDiffRow[]>([]);
  const [pullEkskulItems, setPullEkskulItems] = useState<MatchedEraporEkskulRow[]>([]);
  const [pullAttendanceRows, setPullAttendanceRows] = useState<PushAttendanceDiffRow[]>([]);
  const [pullAnalyzedKind, setPullAnalyzedKind] = useState<PullDataKind | null>(null);

  // Filter & seleksi review Pre-Pull agar user selalu memfilter/memeriksa sebelum konfirmasi simpan
  const [pullStudentRombelFilter, setPullStudentRombelFilter] = useState<string>("__ALL__");
  const [pullStudentRombelConfirmAll, setPullStudentRombelConfirmAll] = useState(false);
  const [pullStudentSearch, setPullStudentSearch] = useState("");
  const [pullStudentMatchFilter, setPullStudentMatchFilter] = useState<
    "all" | "actionable" | "NEW_IN_ERAPOR" | "MATCH_NISN" | "MATCH_NAME" | "AMBIGUOUS"
  >("all");
  const [pullTpSearch, setPullTpSearch] = useState("");
  const [pullTpPreviewSemFilter, setPullTpPreviewSemFilter] = useState<"ALL" | 1 | 2>("ALL");
  const [pullNilaiSearch, setPullNilaiSearch] = useState("");
  const [pullNilaiStatusFilter, setPullNilaiStatusFilter] = useState<
    "all" | "ready" | "diff" | "empty_erapor" | "unmatched"
  >("all");
  const [pullSelectedGradeKeys, setPullSelectedGradeKeys] = useState<Set<string>>(new Set());
  const [pullTpColTargetOverrides, setPullTpColTargetOverrides] = useState<Record<number, string>>({});
  const [pullTrRowOverrides, setPullTrRowOverrides] = useState<Record<number, Record<number, "" | "T" | "R">>>({});
  const [pullEkskulSearch, setPullEkskulSearch] = useState("");
  const [pullEkskulNameFilter, setPullEkskulNameFilter] = useState<string>("all");
  const [pullSelectedEkskulRowIdxs, setPullSelectedEkskulRowIdxs] = useState<Set<number>>(new Set());
  const [pullAbsensiSearch, setPullAbsensiSearch] = useState("");
  const [pullAbsensiStatusFilter, setPullAbsensiStatusFilter] = useState<
    "all" | "ready" | "empty_erapor"
  >("all");
  const [pullSelectedAbsensiKeys, setPullSelectedAbsensiKeys] = useState<Set<string>>(new Set());

  // Diagnostik kesehatan & verifikasi pasca-kirim & batch multi-mapel
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthResult, setHealthResult] = useState<EraporHealthStatus | null>(null);
  const [structureDiag, setStructureDiag] = useState<EraporStructureDiagnostics | null>(null);
  const [postPushVerify, setPostPushVerify] = useState<{
    subjectName: string;
    result: PostWriteVerificationResult;
  } | null>(null);
  const [batchPushReport, setBatchPushReport] = useState<{
    running: boolean;
    kind: "nilai";
    done: number;
    total: number;
    items: { subjectName: string; status: "synced" | "skipped" | "error"; note: string }[];
  } | null>(null);
  const [batchNilaiReviewOpen, setBatchNilaiReviewOpen] = useState(false);
  const [batchNilaiReviewItems, setBatchNilaiReviewItems] = useState<BatchNilaiReviewItem[]>([]);

  // State Kokurikuler (Pratinjau Pull & Push 8 Dimensi)
  const [pullKokurikulerActivities, setPullKokurikulerActivities] = useState<
    PullKokurikulerActivityPreview[]
  >([]);
  const [pullKokurikulerRows, setPullKokurikulerRows] = useState<PullKokurikulerPreviewRow[]>([]);
  const [pullKokurikulerMeta, setPullKokurikulerMeta] = useState<ShadowPullKokurikulerResult | null>(null);
  const [pushKokurikulerRows, setPushKokurikulerRows] = useState<PushKokurikulerPreviewRow[]>([]);
  const [pushKokurikulerProjectTitle, setPushKokurikulerProjectTitle] = useState<string>("");

  // Cek Kesesuaian Data (Audit menyeluruh)
  const [auditReport, setAuditReport] = useState<SyncAuditReport | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);

  // Pre-Push state
  const [loadedTemplateBuffer, setLoadedTemplateBuffer] = useState<ArrayBuffer | null>(null);
  const [pushNilaiWebPageUrl, setPushNilaiWebPageUrl] = useState<string | null>(null);
  const [loadedTpTemplateBuffer, setLoadedTpTemplateBuffer] = useState<ArrayBuffer | null>(null);
  const [parsedTemplate, setParsedTemplate] = useState<ParsedEraporNilaiTemplate | null>(null);
  const [pushGradeRows, setPushGradeRows] = useState<PushGradeDiffRow[]>([]);
  const [pushRombelMismatch, setPushRombelMismatch] = useState(false);
  const [pushMissingEraporTpWarn, setPushMissingEraporTpWarn] = useState(false);
  const [pushTpRows, setPushTpRows] = useState<PushTpDiffRow[]>([]);
  const [pushTpOrphans, setPushTpOrphans] = useState<PushTpOrphanRow[]>([]);
  const [pushTpEraporPool, setPushTpEraporPool] = useState<EraporExistingTpItem[]>([]);
  const [pushTpWebPageUrl, setPushTpWebPageUrl] = useState<string | null>(null);
  const [ekskulRows, setEkskulRows] = useState<StudentExtracurricularRow[]>([]);
  const [ekskulTemplateBuffer, setEkskulTemplateBuffer] = useState<ArrayBuffer | null>(null);
  const [matchedEkskulRows, setMatchedEkskulRows] = useState<MatchedEraporEkskulRow[]>([]);
  const [attRows, setAttRows] = useState<AttendanceAndNoteRow[]>([]);
  const [pushAttendanceRows, setPushAttendanceRows] = useState<PushAttendanceDiffRow[]>([]);
  const [pushSiswaRows, setPushSiswaRows] = useState<PushSiswaKelengkapanRow[]>([]);
  const [pushSiswaPageUrl, setPushSiswaPageUrl] = useState<string | null>(null);
  const [bulkStatusKeluarga, setBulkStatusKeluarga] = useState("Anak Kandung");
  const [bulkDiterimaKelas, setBulkDiterimaKelas] = useState("I");
  const [bulkSekolahAsal, setBulkSekolahAsal] = useState("");
  const [pushAnalyzedKind, setPushAnalyzedKind] = useState<PushDataKind | null>(null);

  // Step 4 completion banner for "TP -> Nilai -> Mapel Berikutnya" & Siswa
  const [lastCompletedStage, setLastCompletedStage] = useState<{
    subjectId: string;
    subjectName: string;
    kind: PushDataKind;
    detail?: string;
  } | null>(null);

  // Overwrite double-confirm, TP review gatekeeper, Ekskul Web confirm, fallback dialog & progress
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [confirmEkskulWebOpen, setConfirmEkskulWebOpen] = useState(false);
  const [confirmPullTpReplaceOpen, setConfirmPullTpReplaceOpen] = useState(false);
  const [confirmPushTpReviewOpen, setConfirmPushTpReviewOpen] = useState(false);
  const [confirmPushTpDangerAck, setConfirmPushTpDangerAck] = useState(false);
  const [overwritePendingCount, setOverwritePendingCount] = useState(0);
  const [manualImportFallback, setManualImportFallback] = useState<{
    kind: "tp" | "nilai" | "ekskul";
    title: string;
    subtitle: string;
    reason: string;
    scopeNote: string;
    menuGuide: string;
    fileName: string;
    summaryLabel: string;
    buffer: ArrayBuffer;
    subject: Subject | null;
    onSuccessComplete: (usedForm: EraporFormInfo) => Promise<void>;
  } | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [activeBtnKey, setActiveBtnKey] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [useShadowTab, setUseShadowTab] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("wandrone_live_sync_shadow_tab");
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });
  const handleToggleShadowTabMode = (enabled: boolean) => {
    setUseShadowTab(enabled);
    try {
      localStorage.setItem("wandrone_live_sync_shadow_tab", enabled ? "1" : "0");
    } catch {
      // ignore storage error
    }
  };
  const [subjectTpStatuses, setSubjectTpStatuses] = useState<Record<string, SubjectSyncState>>({});
  const [subjectNilaiStatuses, setSubjectNilaiStatuses] = useState<Record<string, SubjectSyncState>>({});

  // Refs untuk mencegah stale closure, request race, double-submit, dan re-scan saat sedang sibuk
  const selectedTabIdRef = useRef<number | null>(null);
  const controlsLockedRef = useRef(false);
  const busyActionRef = useRef(false);
  const extStatusRef = useRef<ExtensionStatus>(extStatus);
  const loadWorkspaceSeqRef = useRef(0);
  const siteMapReqSeqRef = useRef(0);
  const gradeReqSeqRef = useRef(0);
  const pullGradeReqSeqRef = useRef(0);
  const focusScanTimerRef = useRef<number | null>(null);
  const activeContextKeyRef = useRef<string>("");
  const verifiedIdentityByOriginRef = useRef<
    Map<string, { npsn?: string; schoolName?: string; teacherName?: string }>
  >(new Map());
  const eraporTemplateCacheRef = useRef<
    Map<
      string,
      {
        cachedAt: number;
        parsed: ParsedEraporNilaiTemplate;
        buffer: ArrayBuffer | null;
        webPageUrl: string | null;
        uploadForm: EraporFormInfo | null;
      }
    >
  >(new Map());

  const beginBusyAction = useCallback((btnKey: string, text: string | null): boolean => {
    if (busyActionRef.current) return false;
    busyActionRef.current = true;
    setBusyAction(true);
    setActiveBtnKey(btnKey);
    if (text !== null) setProgressText(text);
    return true;
  }, []);

  const finishBusyAction = useCallback(() => {
    busyActionRef.current = false;
    setBusyAction(false);
    setActiveBtnKey(null);
    setProgressText(null);
  }, []);

  useEffect(() => {
    selectedTabIdRef.current = selectedTabId;
  }, [selectedTabId]);

  useEffect(() => {
    extStatusRef.current = extStatus;
  }, [extStatus]);

  // 20-step History & Rollback Console
  const [restorePoints, setRestorePoints] = useState<RestorePointRecord[]>([]);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);
  const [syncOutcomePopup, setSyncOutcomePopup] = useState<SyncOutcomePopupState | null>(null);
  const pullReviewSectionRef = useRef<HTMLDivElement | null>(null);
  const pushReviewSectionRef = useRef<HTMLDivElement | null>(null);

  const scrollToReviewSection = useCallback((dir: "pull" | "push" | "rollback" | "sync") => {
    if (dir !== "pull" && dir !== "push") return;
    requestAnimationFrame(() => {
      window.setTimeout(() => {
        const el = dir === "pull" ? pullReviewSectionRef.current : pushReviewSectionRef.current;
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 90);
    });
  }, []);

  const notifySyncOutcome = useCallback(
    (outcome: SyncOutcomePopupState) => {
      if (outcome.status === "error" || outcome.status === "warning") {
        setBannerMsg(null);
        setBannerErr(outcome.message);
      } else {
        setBannerErr(null);
        setBannerMsg(outcome.message);
      }
      setSyncOutcomePopup(outcome);
      if (outcome.status !== "error" && /^Periksa\s/i.test(outcome.title)) {
        scrollToReviewSection(outcome.direction);
      }
    },
    [scrollToReviewSection]
  );

  const closeSyncOutcomePopup = useCallback(() => {
    const cur = syncOutcomePopup;
    setSyncOutcomePopup(null);
    if (cur && cur.status !== "error" && (cur.direction === "pull" || cur.direction === "push")) {
      scrollToReviewSection(cur.direction);
    }
  }, [syncOutcomePopup, scrollToReviewSection]);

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

  const pullSubject = useMemo(
    () => subjects.find((s) => s.id === pullSubjectId) ?? null,
    [subjects, pullSubjectId]
  );

  const subjectTps = useMemo(() => {
    if (!selectedSubjectId || !activeClass) return [];
    return allTps.filter(
      (t) =>
        t.subject_id === selectedSubjectId &&
        t.grade_level_id === activeClass.grade_level_id &&
        (!activeYear || pushTpSemFilter === "ALL"
          ? (!activeYear || t.target_semester === activeYear.semester)
          : t.target_semester === pushTpSemFilter)
    );
  }, [allTps, selectedSubjectId, activeClass, activeYear, pushTpSemFilter]);

  const pullSubjectTps = useMemo(() => {
    if (!pullSubjectId || !activeClass) return [];
    return allTps.filter(
      (t) => t.subject_id === pullSubjectId && t.grade_level_id === activeClass.grade_level_id
    );
  }, [allTps, pullSubjectId, activeClass]);

  const syncedTpCount = useMemo(
    () => subjects.filter((s) => subjectTpStatuses[s.id] === "synced").length,
    [subjects, subjectTpStatuses]
  );

  const syncedNilaiCount = useMemo(
    () => subjects.filter((s) => subjectNilaiStatuses[s.id] === "synced").length,
    [subjects, subjectNilaiStatuses]
  );

  const nextPendingSubject = useMemo(() => {
    if (subjects.length === 0) return null;
    const afterCurrentIdx = subjects.findIndex((s) => s.id === selectedSubjectId);
    const ordered =
      afterCurrentIdx >= 0
        ? [...subjects.slice(afterCurrentIdx + 1), ...subjects.slice(0, afterCurrentIdx + 1)]
        : subjects;
    return (
      ordered.find(
        (s) => subjectTpStatuses[s.id] !== "synced" || subjectNilaiStatuses[s.id] !== "synced"
      ) ?? null
    );
  }, [subjects, selectedSubjectId, subjectTpStatuses, subjectNilaiStatuses]);

  const sortedPushGradeRows = useMemo(
    () =>
      [...pushGradeRows].sort(
        (a, b) => pushCategoryRank(a.category) - pushCategoryRank(b.category) || a.no - b.no
      ),
    [pushGradeRows]
  );

  const studentsWithNisnCount = useMemo(
    () => students.filter((s) => Boolean(s.nisn?.trim())).length,
    [students]
  );

  const effectiveSchoolId = schoolId || school?.id || null;
  const historyScopeKey = useMemo(() => {
    if (!effectiveSchoolId && !userId) return undefined;
    return buildSyncHistoryScopeKey(effectiveSchoolId, userId);
  }, [effectiveSchoolId, userId]);

  useEffect(() => {
    if (effectiveSchoolId || userId) {
      setSyncHistoryScope(effectiveSchoolId, userId);
    }
  }, [effectiveSchoolId, userId]);

  useEffect(() => {
    let cancelled = false;
    const refreshHistory = () => {
      listRestorePoints(historyScopeKey)
        .then((pts) => {
          if (!cancelled) setRestorePoints(pts);
        })
        .catch(() => {});
    };
    refreshHistory();
    const unsub = subscribeSyncHistoryScope(refreshHistory);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [historyScopeKey, activeMode]);

  // Hydrate checklist status [TP | Nilai] from persisted 20-step restorePoints so state survives refresh.
  // Reset maps cleanly whenever academicYearId / activeClass.id changes so status never leaks across classes.
  useEffect(() => {
    if (!academicYearId || !activeClass) {
      setSubjectTpStatuses({});
      setSubjectNilaiStatuses({});
      return;
    }
    const ctxKey = `${academicYearId}:${activeClass.id}`;
    const contextChanged = activeContextKeyRef.current !== ctxKey;
    activeContextKeyRef.current = ctxKey;

    const tpMap: Record<string, SubjectSyncState> = {};
    const nilaiMap: Record<string, SubjectSyncState> = {};
    // Iterate oldest -> newest so latest status wins
    const chronological = [...restorePoints].reverse();
    for (const rp of chronological) {
      if (rp.academicYearId !== academicYearId || rp.classId !== activeClass.id) continue;
      if (!rp.subjectId) continue;
      if (rp.direction === "push" && !rp.rolledBackAt) {
        if (rp.dataType === "tp") tpMap[rp.subjectId] = "synced";
        if (rp.dataType === "nilai") nilaiMap[rp.subjectId] = "synced";
      }
    }
    if (contextChanged) {
      setSubjectTpStatuses(tpMap);
      setSubjectNilaiStatuses(nilaiMap);
    } else {
      setSubjectTpStatuses((prev) => ({ ...tpMap, ...prev }));
      setSubjectNilaiStatuses((prev) => ({ ...nilaiMap, ...prev }));
    }
  }, [restorePoints, academicYearId, activeClass]);

  const loadWorkspaceData = useCallback(async () => {
    if (!academicYearId || !activeClass) return;
    const seq = ++loadWorkspaceSeqRef.current;
    try {
      const [sch, subjList, gradeList, stuList, tpList, eksList, attList] = await Promise.all([
        api.getSchoolProfile(),
        api.listSubjects(),
        api.listGradeLevels(),
        api.listStudents(academicYearId, activeClass.id),
        api.listTujuanPembelajaran(academicYearId),
        api.listStudentExtracurriculars(activeClass.id),
        api.listAttendanceAndNotes(activeClass.id, "AKHIR_SEMESTER"),
      ]);
      if (seq !== loadWorkspaceSeqRef.current) return;
      const sortedSubj = sortSubjectsDapodikOrder(subjList);
      setSchool(sch);
      setSubjects(sortedSubj);
      setGrades(gradeList);
      setStudents(stuList);
      setAllTps(tpList);
      setEkskulRows(eksList);
      setAttRows(attList);
      setSelectedSubjectId((prev) =>
        prev && sortedSubj.some((s) => s.id === prev) ? prev : sortedSubj[0]?.id ?? ""
      );
      setPullSubjectId((prev) =>
        prev && sortedSubj.some((s) => s.id === prev) ? prev : sortedSubj[0]?.id ?? ""
      );
    } catch (e) {
      if (seq === loadWorkspaceSeqRef.current) {
        setBannerErr(e instanceof Error ? e.message : String(e));
      }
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
    const seq = ++gradeReqSeqRef.current;
    api
      .listSubjectGrades(academicYearId, activeClass.id, selectedSubjectId, "AKHIR_SEMESTER")
      .then((rows) => {
        if (seq === gradeReqSeqRef.current) setGradeRows(rows);
      })
      .catch(() => {
        if (seq === gradeReqSeqRef.current) setGradeRows([]);
      });
  }, [academicYearId, activeClass, selectedSubjectId]);

  useEffect(() => {
    if (!academicYearId || !activeClass || !pullSubjectId) {
      setPullSubjectGradeRows([]);
      return;
    }
    const seq = ++pullGradeReqSeqRef.current;
    api
      .listSubjectGrades(academicYearId, activeClass.id, pullSubjectId, "AKHIR_SEMESTER")
      .then((rows) => {
        if (seq === pullGradeReqSeqRef.current) setPullSubjectGradeRows(rows);
      })
      .catch(() => {
        if (seq === pullGradeReqSeqRef.current) setPullSubjectGradeRows([]);
      });
  }, [academicYearId, activeClass, pullSubjectId]);

  const applyTabIdentityCache = useCallback((rawTabs: EraporTabInfo[]): EraporTabInfo[] => {
    const cache = verifiedIdentityByOriginRef.current;
    return rawTabs.map((t) => {
      if (!t.origin) return t;
      if (!t.loggedIn) {
        cache.delete(t.origin);
        return t;
      }
      const prev = cache.get(t.origin);
      const normT = (s?: string) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
      const teacherChanged = Boolean(
        normT(t.teacherName) && normT(prev?.teacherName) && normT(t.teacherName) !== normT(prev?.teacherName)
      );
      const npsnChanged = Boolean(t.npsn && prev?.npsn && t.npsn !== prev.npsn);
      const activePrev = teacherChanged || npsnChanged ? undefined : prev;
      if (teacherChanged) cache.delete(t.origin);

      const merged: EraporTabInfo = {
        ...t,
        npsn: t.npsn || activePrev?.npsn || "",
        schoolName: t.schoolName || activePrev?.schoolName || "",
      };
      if (merged.npsn || merged.schoolName) {
        cache.set(t.origin, {
          npsn: merged.npsn || undefined,
          schoolName: merged.schoolName || undefined,
          teacherName: merged.teacherName || activePrev?.teacherName || undefined,
        });
      }
      return merged;
    });
  }, []);

  const runSiteMapDiscovery = useCallback(async (tabId: number) => {
    const seq = ++siteMapReqSeqRef.current;
    try {
      const map = await discoverEraporSiteMap(tabId);
      if (seq !== siteMapReqSeqRef.current) return;
      if (map?.ok && !map.sessionExpired && map.origin) {
        const cache = verifiedIdentityByOriginRef.current;
        const prev = cache.get(map.origin);
        const npsnChanged = Boolean(map.detectedNpsn && prev?.npsn && map.detectedNpsn !== prev.npsn);
        const activePrev = npsnChanged ? undefined : prev;
        const resolvedNpsn = map.detectedNpsn || activePrev?.npsn;
        const resolvedSchool = map.detectedSchoolName || activePrev?.schoolName;
        if (resolvedNpsn || resolvedSchool) {
          cache.set(map.origin, {
            npsn: resolvedNpsn,
            schoolName: resolvedSchool,
            teacherName: activePrev?.teacherName,
          });
        }
        setSiteMap({
          ...map,
          detectedNpsn: resolvedNpsn,
          detectedSchoolName: resolvedSchool,
        });
        if (resolvedNpsn || resolvedSchool) {
          setTabs((cur) =>
            cur.map((t) =>
              t.tabId === tabId && t.loggedIn
                ? {
                    ...t,
                    npsn: t.npsn || resolvedNpsn || "",
                    schoolName: t.schoolName || resolvedSchool || "",
                  }
                : t
            )
          );
        }
      } else {
        setSiteMap(map);
      }
    } catch {
      if (seq === siteMapReqSeqRef.current) {
        // Pertahankan siteMap sebelumnya bila terjadi timeout transien agar analisis tidak ter-reset
        setSiteMap((prev) => prev ?? null);
      }
    }
  }, []);

  const refreshExtensionAndTabs = useCallback(async () => {
    setCheckingExt(true);
    try {
      let status = await pingExtension(1400);
      if (!status.installed && extStatusRef.current.installed) {
        status = await pingExtension(2200);
      }
      setExtStatus(status);
      if (status.installed) {
        setScanningTabs(true);
        const foundRaw = await scanEraporTabs();
        const found = applyTabIdentityCache(foundRaw);
        setTabs(found);
        if (found.length > 0) {
          const prevId = selectedTabIdRef.current;
          const nextId = prevId && found.some((t) => t.tabId === prevId) ? prevId : found[0].tabId;
          setSelectedTabId(nextId);
          selectedTabIdRef.current = nextId;
          const chosen = found.find((t) => t.tabId === nextId);
          if (chosen?.loggedIn) {
            await runSiteMapDiscovery(chosen.tabId);
          } else {
            setSiteMap(null);
          }
        } else {
          setSelectedTabId(null);
          selectedTabIdRef.current = null;
          setSiteMap(null);
        }
      } else {
        setTabs([]);
        setSelectedTabId(null);
        selectedTabIdRef.current = null;
        setSiteMap(null);
      }
    } catch {
      // Keep graceful state
    } finally {
      setCheckingExt(false);
      setScanningTabs(false);
    }
  }, [applyTabIdentityCache, runSiteMapDiscovery]);

  const handleModalExtDetected = useCallback(
    (st: ExtensionStatus) => {
      const cur = extStatusRef.current;
      if (!cur.installed || st.version !== cur.version) {
        setExtStatus(st);
        refreshExtensionAndTabs();
      }
    },
    [refreshExtensionAndTabs]
  );

  useEffect(() => {
    refreshExtensionAndTabs();
    const unsub = onExtensionReady((status) => {
      setExtStatus(status);
      if (!controlsLockedRef.current) {
        refreshExtensionAndTabs();
      }
    });

    const onFocusOrVisible = () => {
      if (document.visibilityState !== "visible" || controlsLockedRef.current) return;
      if (focusScanTimerRef.current) window.clearTimeout(focusScanTimerRef.current);
      focusScanTimerRef.current = window.setTimeout(() => {
        if (!controlsLockedRef.current) {
          refreshExtensionAndTabs();
        }
      }, 750);
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      unsub();
      if (focusScanTimerRef.current) window.clearTimeout(focusScanTimerRef.current);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [refreshExtensionAndTabs]);

  // Interactive heartbeat when extension isn't installed yet or needs update
  useEffect(() => {
    const needsInstallOrUpdate =
      !extStatus.installed ||
      isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION);
    if (!needsInstallOrUpdate) return;

    const timer = window.setInterval(async () => {
      const st = await pingExtension(700);
      if (st.installed && (!extStatus.installed || st.version !== extStatus.version)) {
        setExtStatus(st);
        refreshExtensionAndTabs();
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [extStatus.installed, extStatus.version, refreshExtensionAndTabs]);

  const preflight = useMemo(
    () =>
      evaluatePreflightChecks({
        extStatus,
        selectedTab,
        activeYear: activeYear ?? null,
        activeClass,
        school,
        subjects,
        teacherFullName,
        siteMap,
      }),
    [extStatus, selectedTab, activeYear, activeClass, school, subjects, teacherFullName, siteMap]
  );

  const isWandroneLocked = Boolean(activeYear?.is_final_locked);
  const controlsLocked = busyAction || auditBusy;
  const headerSyncDisabled = controlsLocked || !extStatus.installed;

  useEffect(() => {
    controlsLockedRef.current = controlsLocked;
    onDirtyChange?.(controlsLocked);
  }, [controlsLocked, onDirtyChange]);

  // Anti-stale preview interlocks: reset seluruh pratinjau/audit/cache jika kelas atau tahun ajaran berubah
  useEffect(() => {
    eraporTemplateCacheRef.current.clear();
    setSubjectTpStatuses({});
    setSubjectNilaiStatuses({});
    setHealthResult(null);
    setStructureDiag(null);
    setPostPushVerify(null);
    setBatchPushReport(null);
    setPullKokurikulerActivities([]);
    setPullKokurikulerRows([]);
    setPullKokurikulerMeta(null);
    setPushKokurikulerRows([]);
    setPullAnalyzedKind(null);
    setPushAnalyzedKind(null);
    setAuditReport(null);
    setPullStudentRows([]);
    setPullOnlyWandrone([]);
    setPullTpItems([]);
    setPullStudentRombelFilter("__ALL__");
    setPullStudentRombelConfirmAll(false);
    setPullStudentSearch("");
    setPullStudentMatchFilter("all");
    setPullTpSearch("");
    setPullTpPreviewSemFilter("ALL");
    setPullNilaiSearch("");
    setPullNilaiStatusFilter("all");
    setPullSelectedGradeKeys(new Set());
    setPullEkskulSearch("");
    setPullEkskulNameFilter("all");
    setPullSelectedEkskulRowIdxs(new Set());
    setPullAbsensiSearch("");
    setPullAbsensiStatusFilter("all");
    setPullSelectedAbsensiKeys(new Set());
    setLoadedTemplateBuffer(null);
    setPushGradeRows([]);
    setPushTpRows([]);
    setPushTpOrphans([]);
    setPushTpEraporPool([]);
    setPushTpWebPageUrl(null);
    setPushSiswaRows([]);
    setPushSiswaPageUrl(null);
  }, [academicYearId, activeClass?.id]);

  // Anti-stale preview interlocks: reset active preview whenever settings or tab change
  useEffect(() => {
    setPullAnalyzedKind(null);
    setPullTpColTargetOverrides({});
    setPullTrRowOverrides({});
  }, [
    academicYearId,
    activeClass?.id,
    selectedTabId,
    pullKind,
    pullSubjectId,
    pullStudentMode,
    pullTpSemFilter,
    pullTpMode,
    pullNilaiMode,
    pullIncludeTr,
    pullSyncTrEvenIfFilled,
    pullEkskulMode,
    pullAbsensiMode,
    pullCustomTemplateUrl,
  ]);

  useEffect(() => {
    setPushAnalyzedKind(null);
    setResolvedUploadForm(null);
    setLoadedTpTemplateBuffer(null);
    setPushTpRows([]);
    setPushTpOrphans([]);
    setPushTpEraporPool([]);
    setPushTpWebPageUrl(null);
    setConfirmPushTpReviewOpen(false);
    setConfirmPushTpDangerAck(false);
  }, [
    academicYearId,
    activeClass?.id,
    selectedTabId,
    pushKind,
    selectedSubjectId,
    pushTpSemFilter,
    pushTpOnlyNew,
    pushNilaiDefaultChoice,
    pushIncludeTr,
    pushIncludeDescription,
    pushEkskulMode,
    pushAbsensiScope,
    pushSiswaMode,
    pushSiswaSyncName,
    customTemplateUrl,
    customUploadAction,
  ]);

  useEffect(() => {
    if (!preflight.canOperate) {
      setPullAnalyzedKind(null);
      setPushAnalyzedKind(null);
    }
  }, [preflight.canOperate]);

  const pullStudentRombels = useMemo(() => {
    const counts = new Map<string, number>();
    let hasAnyRombel = false;
    for (const r of pullStudentRows) {
      if (r.incoming.rombel?.trim()) hasAnyRombel = true;
    }
    if (!hasAnyRombel) return [] as { name: string; count: number }[];
    for (const r of pullStudentRows) {
      const label = r.incoming.rombel?.trim() || "(Tanpa Keterangan Rombel)";
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true }));
  }, [pullStudentRows]);

  const pullHasMultipleRombels = pullStudentRombels.length > 1;
  const pullRombelNeedsSelection =
    pullHasMultipleRombels &&
    (!pullStudentRombelFilter ||
      (pullStudentRombelFilter === "__ALL__" && !pullStudentRombelConfirmAll));

  const pullScopedStudentRows = useMemo(() => {
    if (pullStudentRombels.length === 0) return pullStudentRows;
    if (!pullStudentRombelFilter) return [] as PullStudentAnalysisRow[];
    if (pullStudentRombelFilter === "__ALL__") return pullStudentRows;
    return pullStudentRows.filter(
      (r) => (r.incoming.rombel?.trim() || "(Tanpa Keterangan Rombel)") === pullStudentRombelFilter
    );
  }, [pullStudentRows, pullStudentRombels, pullStudentRombelFilter]);

  const pullFilteredStudentRows = useMemo(() => {
    const q = pullStudentSearch.trim().toLowerCase();
    return pullScopedStudentRows.filter((r) => {
      if (pullStudentMatchFilter === "actionable") {
        const isAct =
          r.decision === "import_new" ||
          r.decision === "update_existing" ||
          (r.decision === "pair_manual" && Boolean(r.manualPairStudentId));
        if (!isAct) return false;
      } else if (pullStudentMatchFilter !== "all" && r.matchKind !== pullStudentMatchFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.incoming.full_name} ${r.incoming.nis ?? ""} ${r.incoming.nisn ?? ""} ${r.incoming.rombel ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pullScopedStudentRows, pullStudentSearch, pullStudentMatchFilter]);

  const pullStudentActionableCount = useMemo(() => {
    if (pullRombelNeedsSelection) return 0;
    return pullScopedStudentRows.filter(
      (r) =>
        r.decision === "import_new" ||
        r.decision === "update_existing" ||
        (r.decision === "pair_manual" && Boolean(r.manualPairStudentId))
    ).length;
  }, [pullScopedStudentRows, pullRombelNeedsSelection]);

  const pullFilteredTpItems = useMemo(() => {
    const q = pullTpSearch.trim().toLowerCase();
    return pullTpItems
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        const sem = item.semester || activeYear?.semester || 1;
        if (pullTpPreviewSemFilter !== "ALL" && sem !== pullTpPreviewSemFilter) return false;
        if (q && !item.text.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [pullTpItems, pullTpSearch, pullTpPreviewSemFilter, activeYear?.semester]);

  const pullTpSelectedCount = useMemo(
    () => pullTpItems.filter((x) => x.selected).length,
    [pullTpItems]
  );

  const isPullGradeEligible = useCallback(
    (r: PushGradeDiffRow) =>
      Boolean(r.studentEnrollmentId) &&
      (r.eraporScore !== null || (pullIncludeTr && r.eraporTpSummary !== "-" && r.wandroneScore !== null)) &&
      (pullNilaiMode === "overwrite" ||
        r.wandroneScore === null ||
        (pullIncludeTr &&
          r.eraporTpSummary !== "-" &&
          (pullSyncTrEvenIfFilled || r.wandroneTpSummary === "-"))),
    [pullNilaiMode, pullIncludeTr, pullSyncTrEvenIfFilled]
  );

  const pullActiveSemTps = useMemo(() => {
    if (!activeYear?.semester) return pullSubjectTps;
    return pullSubjectTps.filter((t) => t.target_semester === activeYear.semester);
  }, [pullSubjectTps, activeYear?.semester]);

  const pullTpPreviewMapping = useMemo(() => {
    const tpCols = pullParsedTemplate?.tpColumns ?? [];
    if (tpCols.length === 0) return [];
    const byId = new Map(pullActiveSemTps.map((t) => [t.id, t]));
    const manualAssigned = new Map<number, TujuanPembelajaran>();
    const skippedCols = new Set<number>();
    const usedIds = new Set<string>();

    for (const col of tpCols) {
      const ov = pullTpColTargetOverrides[col.colIndex];
      if (ov === "__SKIP__") {
        skippedCols.add(col.colIndex);
      } else if (ov && ov !== "__AUTO__" && byId.has(ov) && !usedIds.has(ov)) {
        const hit = byId.get(ov)!;
        manualAssigned.set(col.colIndex, hit);
        usedIds.add(hit.id);
      }
    }

    const remainingCols = tpCols.filter((c) => !skippedCols.has(c.colIndex) && !manualAssigned.has(c.colIndex));
    const remainingTps = pullActiveSemTps.filter((t) => !usedIds.has(t.id));
    const autoMap = mapEraporTpColumnsToWandroneTps(remainingCols, remainingTps);

    return tpCols.map((col, idx) => {
      const isSkipped = skippedCols.has(col.colIndex);
      const matchedTp = isSkipped
        ? null
        : manualAssigned.get(col.colIndex) || autoMap.get(col.colIndex) || null;
      const overrideVal = pullTpColTargetOverrides[col.colIndex] || "__AUTO__";
      const rawText = (col.tpText || "").trim();
      const willAutoCreate = !isSkipped && !matchedTp;
      const shortCode = matchedTp?.tp_code || col.tpCode?.trim() || `TP${idx + 1}`;
      return {
        col,
        idx,
        shortCode,
        rawText,
        matchedTp,
        isSkipped,
        willAutoCreate,
        overrideVal,
      };
    });
  }, [pullParsedTemplate, pullActiveSemTps, pullTpColTargetOverrides]);

  const pullFilteredGradeRows = useMemo(() => {
    const q = pullNilaiSearch.trim().toLowerCase();
    return pullGradeRows.filter((r) => {
      if (pullNilaiStatusFilter === "ready" && !isPullGradeEligible(r)) return false;
      if (
        pullNilaiStatusFilter === "diff" &&
        !(Boolean(r.studentEnrollmentId) && r.eraporScore !== null && r.wandroneScore !== null && r.eraporScore !== r.wandroneScore)
      ) {
        return false;
      }
      if (pullNilaiStatusFilter === "empty_erapor" && r.eraporScore !== null) return false;
      if (pullNilaiStatusFilter === "unmatched" && Boolean(r.studentEnrollmentId)) return false;
      if (q) {
        const hay = `${r.studentName} ${r.nisn ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pullGradeRows, pullNilaiSearch, pullNilaiStatusFilter, isPullGradeEligible]);

  const pullNilaiActionableCount = useMemo(
    () =>
      pullGradeRows.filter(
        (r) => isPullGradeEligible(r) && pullSelectedGradeKeys.has(String(r.rowIndex))
      ).length,
    [pullGradeRows, isPullGradeEligible, pullSelectedGradeKeys]
  );

  const pullEkskulNames = useMemo(() => {
    const set = new Set<string>();
    for (const r of pullEkskulItems) {
      const name = r.ekskulName?.trim();
      if (name && name !== "-") set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
  }, [pullEkskulItems]);

  const pullFilteredEkskulItems = useMemo(() => {
    const q = pullEkskulSearch.trim().toLowerCase();
    return pullEkskulItems.filter((r) => {
      if (pullEkskulNameFilter !== "all" && r.ekskulName?.trim() !== pullEkskulNameFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.studentName} ${r.nisn ?? ""} ${r.ekskulName} ${r.eraporPredicate ?? ""} ${r.eraporDescription ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pullEkskulItems, pullEkskulSearch, pullEkskulNameFilter]);

  const pullEkskulActionableCount = useMemo(
    () =>
      pullEkskulItems.filter(
        (r) =>
          pullSelectedEkskulRowIdxs.has(r.rowIndex) &&
          Boolean((r.eraporPredicate || "").trim() || (r.eraporDescription || "").trim())
      ).length,
    [pullEkskulItems, pullSelectedEkskulRowIdxs]
  );

  const isPullAbsensiEligible = useCallback(
    (r: PushAttendanceDiffRow) => {
      const hasE =
        r.eraporSick !== null ||
        r.eraporPermission !== null ||
        r.eraporAbsent !== null ||
        Boolean(r.eraporNote);
      if (!hasE) return false;
      if (pullAbsensiMode === "fill_empty") {
        const hasW =
          Boolean(r.wandroneNote.trim()) ||
          r.wandroneSick > 0 ||
          r.wandronePermission > 0 ||
          r.wandroneAbsent > 0;
        return !hasW;
      }
      return true;
    },
    [pullAbsensiMode]
  );

  const pullFilteredAttendanceRows = useMemo(() => {
    const q = pullAbsensiSearch.trim().toLowerCase();
    return pullAttendanceRows.filter((r) => {
      const hasE =
        r.eraporSick !== null ||
        r.eraporPermission !== null ||
        r.eraporAbsent !== null ||
        Boolean(r.eraporNote);
      if (pullAbsensiStatusFilter === "ready" && !isPullAbsensiEligible(r)) return false;
      if (pullAbsensiStatusFilter === "empty_erapor" && hasE) return false;
      if (q) {
        const hay = `${r.studentName} ${r.nisn ?? ""} ${r.eraporNote ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pullAttendanceRows, pullAbsensiSearch, pullAbsensiStatusFilter, isPullAbsensiEligible]);

  const pullAbsensiActionableCount = useMemo(
    () =>
      pullAttendanceRows.filter(
        (r) => isPullAbsensiEligible(r) && pullSelectedAbsensiKeys.has(r.rowKey)
      ).length,
    [pullAttendanceRows, isPullAbsensiEligible, pullSelectedAbsensiKeys]
  );

  const pushTpActionSummary = useMemo(() => {
    const keepRows = pushTpRows.filter((r) => r.action === "KEEP" || !r.includeInPush);
    const editRows = pushTpRows.filter(
      (r) => r.includeInPush && r.action === "EDIT_IN_PLACE" && Boolean(r.targetEraporIdKomp)
    );
    const addRows = pushTpRows.filter((r) => r.includeInPush && r.action === "ADD_NEW");
    const orphanKeep = pushTpOrphans.filter((o) => o.action === "KEEP");
    const orphanDeactivate = pushTpOrphans.filter((o) => o.action === "DEACTIVATE" && Boolean(o.idKomp));
    const orphanDelete = pushTpOrphans.filter((o) => o.action === "DELETE" && Boolean(o.idKomp));
    return {
      keepRows,
      editRows,
      addRows,
      orphanKeep,
      orphanDeactivate,
      orphanDelete,
      totalChanges:
        editRows.length + addRows.length + orphanDeactivate.length + orphanDelete.length,
    };
  }, [pushTpRows, pushTpOrphans]);

  const pushTpSelectedCount = pushTpActionSummary.totalChanges;

  const filledPushGradeCount = useMemo(
    () => gradeRows.filter((g) => g.final_score !== null).length,
    [gradeRows]
  );

  const filledPushDescCount = useMemo(
    () =>
      gradeRows.filter(
        (g) =>
          g.final_score !== null &&
          Boolean(
            (g.final_description || "").trim() ||
              (g.highest_description || "").trim() ||
              (g.lowest_description || "").trim() ||
              g.optimal_tp_ids.length > 0 ||
              g.improvement_tp_ids.length > 0
          )
      ).length,
    [gradeRows]
  );

  function getPullLockReason(kind: PullDataKind, subjectIdArg?: string): string | null {
    if (isWandroneLocked) {
      return "Semester berstatus terkunci — pengambilan data ke E-Raport WanDrone dinonaktifkan.";
    }
    if (!preflight.canOperate) {
      return preflight.hardBlocks[0] || "Prasyarat koneksi Tab E-Raport Dapodik belum terpenuhi.";
    }
    if ((kind === "nilai" || kind === "ekskul" || kind === "absensi" || kind === "kokurikuler") && students.length === 0) {
      return "Daftar siswa E-Raport WanDrone masih kosong. Ambil atau tambahkan Daftar Siswa terlebih dahulu.";
    }
    const effectiveSubjId = subjectIdArg ?? pullSubjectId;
    if ((kind === "tp" || kind === "nilai") && !effectiveSubjId) {
      return "Pilih mata pelajaran terlebih dahulu.";
    }
    return null;
  }

  function getPushLockReason(
    kind: PushDataKind,
    subjectOverride?: Subject | null,
    skipStaleGradeCountCheck = false
  ): string | null {
    if (!preflight.canOperate) {
      return preflight.hardBlocks[0] || "Prasyarat koneksi Tab E-Raport Dapodik belum terpenuhi.";
    }
    const subj = subjectOverride ?? selectedSubject;
    if (kind === "tp") {
      if (!subj) return "Pilih mata pelajaran terlebih dahulu.";
      const subjTps = subjectOverride
        ? allTps.filter(
            (t) =>
              t.subject_id === subj.id &&
              t.grade_level_id === activeClass?.grade_level_id &&
              (pushTpSemFilter === "ALL"
                ? !activeYear || t.target_semester === activeYear.semester
                : t.target_semester === pushTpSemFilter)
          )
        : subjectTps;
      if (subjTps.length === 0) return `Belum ada TP untuk ${subj.name} di E-Raport WanDrone.`;
    } else if (kind === "nilai") {
      if (students.length === 0) return "Daftar siswa di kelas aktif masih kosong.";
      if (!subj) return "Pilih mata pelajaran terlebih dahulu.";
      if (!skipStaleGradeCountCheck && filledPushGradeCount === 0) {
        return `Belum ada nilai terisi pada ${subj.name} di E-Raport WanDrone.`;
      }
    } else if (kind === "ekskul") {
      if (students.length === 0) return "Daftar siswa di kelas aktif masih kosong.";
      if (ekskulRows.length === 0) return "Belum ada data ekstrakurikuler di kelas ini.";
    } else if (kind === "absensi") {
      if (students.length === 0) return "Daftar siswa di kelas aktif masih kosong.";
      if (attRows.length === 0) return "Belum ada data kehadiran & catatan wali kelas di E-Raport WanDrone.";
    } else if (kind === "kokurikuler") {
      if (students.length === 0) return "Daftar siswa di kelas aktif masih kosong.";
    } else if (kind === "siswa") {
      return null;
    }
    return null;
  }

  function pickMatchingForm(
    forms: EraporFormInfo[] | undefined,
    kind: "tp" | "nilai" | "ekskul",
    pageUrl = "",
    subject?: Subject | null
  ): EraporFormInfo | null {
    if (!forms?.length) return null;
    const kindMatched = forms.filter((f) => isUploadFormMatchingKind(f, kind, pageUrl));
    if (kindMatched.length === 0) return null;
    if (!subject || (kind !== "tp" && kind !== "nilai")) {
      return kindMatched[0];
    }
    const subjMatched = kindMatched.filter((f) => isUploadFormMatchingSubject(f, subject));
    if (subjMatched.length === 0) return null;
    const dapCode = inferDapodikSubjectCode(subject);
    const subjLower = subject.name.toLowerCase();
    const explicitHit = subjMatched.find((f) => {
      const hay = `${f.triggerOnclick || ""} ${Object.values(f.hiddenFields || {}).join(" ")} ${
        f.action
      } ${f.contextText || ""}`.toLowerCase();
      return (dapCode && hay.includes(dapCode.toLowerCase())) || (subjLower && hay.includes(subjLower));
    });
    return explicitHit || subjMatched[0];
  }

  async function discoverUploadFormLive(params: {
    tab: EraporTabInfo;
    kind: "tp" | "nilai" | "ekskul";
    subject?: Subject | null;
  }): Promise<EraporFormInfo | null> {
    const { tab, kind, subject = null } = params;
    const rawCandidates = collectCandidateRouteUrls(kind, tab, siteMap);
    const orderedCandidates = [
      ...rawCandidates.filter((u) => /import|impor|unggah/i.test(u)),
      ...rawCandidates.filter((u) => !/import|impor|unggah/i.test(u)),
    ];
    if (orderedCandidates.length === 0) return null;
    const shadowRes = await shadowSyncExtract({
      tabId: tab.tabId,
      targetUrl: orderedCandidates[0],
      candidateUrls: orderedCandidates,
      stopCriteria: "form",
      preferredKind: kind,
      className: activeClass?.name || "",
      subjectName: subject?.name || "",
      subjectCode: subject?.code || "",
      dapodikCode: subject ? inferDapodikSubjectCode(subject) || "" : "",
      useActiveTab: !useShadowTab,
    });
    if (shadowRes.sessionExpired) throw new Error(shadowRes.error);
    if (!shadowRes.ok) return null;
    return pickMatchingForm(shadowRes.forms, kind, shadowRes.pageUrl || "", subject);
  }

  async function resolveUploadFormStrict(params: {
    freshTab: EraporTabInfo;
    kind: "tp" | "nilai" | "ekskul";
    subject?: Subject | null;
  }): Promise<EraporFormInfo | null> {
    const { freshTab, kind, subject = null } = params;
    if (customUploadAction.trim()) {
      return {
        index: 0,
        action: customUploadAction.trim(),
        method: "POST",
        hasFileInput: true,
        fileFieldName: "file",
        hiddenFields: {},
      };
    }
    if (
      resolvedUploadForm &&
      isUploadFormMatchingKind(resolvedUploadForm, kind, resolvedUploadForm.pageUrl || "") &&
      (kind === "ekskul" || isUploadFormMatchingSubject(resolvedUploadForm, subject))
    ) {
      return resolvedUploadForm;
    }
    const activeTabForm = pickMatchingForm(freshTab.forms, kind, freshTab.url, subject);
    if (activeTabForm) return activeTabForm;
    return await discoverUploadFormLive({ tab: freshTab, kind, subject }).catch(() => null);
  }

  async function uploadFileToEraporForm(params: {
    tabId: number;
    uploadForm: EraporFormInfo;
    kind: "tp" | "nilai" | "ekskul";
    subject?: Subject | null;
    fileName: string;
    buffer: ArrayBuffer;
  }): Promise<FormUploadResult> {
    const { tabId, uploadForm, kind, subject = null, fileName, buffer } = params;
    const fileBase64 = arrayBufferToBase64(buffer);
    const runShadowFile = () =>
      shadowSubmitFileUpload({
        tabId,
        pageUrl: uploadForm.pageUrl || uploadForm.action,
        preferredKind: kind,
        className: activeClass?.name || "",
        subjectName: subject?.name || "",
        subjectCode: subject?.code || "",
        dapodikCode: subject ? inferDapodikSubjectCode(subject) || "" : "",
        triggerOnclick: uploadForm.triggerOnclick,
        fileFieldName: uploadForm.fileFieldName,
        fileName,
        fileBase64,
        useActiveTab: !useShadowTab,
      });

    if (uploadForm.needsModalSubmit) {
      return await runShadowFile();
    }

    const res = await submitFormUpload(tabId, {
      formAction: uploadForm.action,
      method: uploadForm.method,
      fileFieldName: uploadForm.fileFieldName,
      fileName,
      fileBase64,
      extraFields: {
        ...uploadForm.hiddenFields,
        ...(uploadForm.pageUrl ? { _sourcePageUrl: uploadForm.pageUrl } : {}),
      },
    });
    if (
      !res.ok &&
      !res.sessionExpired &&
      (uploadForm.pageUrl || uploadForm.triggerOnclick) &&
      (res.status === 400 ||
        res.status === 403 ||
        res.status === 404 ||
        res.status === 405 ||
        res.status === 419 ||
        res.status === 422 ||
        res.status === 500 ||
        Boolean(uploadForm.triggerOnclick))
    ) {
      return await runShadowFile();
    }
    return res;
  }

  async function handleRetryManualImportFallback() {
    if (!manualImportFallback) return;
    const fb = manualImportFallback;
    setBusyAction(true);
    setActiveBtnKey("retry_fallback");
    setBannerErr(null);
    setProgressText("Memindai ulang form Import di Tab E-Raport Dapodik...");
    try {
      const freshTab = await assertTabSessionFresh();
      const foundForm = await resolveUploadFormStrict({
        freshTab,
        kind: fb.kind,
        subject: fb.subject,
      });
      if (!foundForm) {
        notifySyncOutcome({
          status: "error",
          direction: "push",
          title: `Import ${fb.kind.toUpperCase()} Belum Siap`,
          message: `Form upload ${fb.kind.toUpperCase()} masih belum terdeteksi. Buka halaman ${fb.menuGuide} di Tab E-Raport Dapodik lalu coba lagi, atau unduh file Excel untuk upload manual.`,
        });
        return;
      }
      setResolvedUploadForm(foundForm);
      setProgressText(`Mengirim langsung ke E-Raport Dapodik (${foundForm.action})...`);
      const res = await uploadFileToEraporForm({
        tabId: freshTab.tabId,
        uploadForm: foundForm,
        kind: fb.kind,
        subject: fb.subject,
        fileName: fb.fileName,
        buffer: fb.buffer,
      });
      if (res.sessionExpired) {
        throw new Error(res.error || "Sesi login guru di Tab E-Raport Dapodik habis.");
      }
      if (!res.ok) {
        throw new Error(res.error || "Gagal mengirim file ke form Import E-Raport Dapodik.");
      }
      await fb.onSuccessComplete(foundForm);
      setManualImportFallback(null);
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: `Kirim Manual ${fb.kind.toUpperCase()} Gagal`,
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  function handleDownloadManualImportFallback() {
    if (!manualImportFallback) return;
    const fb = manualImportFallback;
    triggerExcelDownload(fb.buffer, fb.fileName);
    setManualImportFallback(null);
    notifySyncOutcome({
      status: "success",
      direction: "push",
      title: "File Excel Siap Upload Manual",
      message: `File ${fb.fileName} sudah diunduh. Silakan unggah secara manual pada menu ${fb.menuGuide} di Tab E-Raport Dapodik.`,
    });
  }

  /**
   * Memuat TP dari E-Raport Dapodik secara akurat sesuai mata pelajaran target (sub-link, dropdown <select>,
   * atau file Excel f_tp_*), dan memblokir jika halaman/tabel yang terbaca milik mapel lain.
   */
  async function loadEraporTpsForSubject(params: {
    tab: EraporTabInfo;
    targetSubj: Subject;
    customTpExcelUrl?: string;
    strictMismatchError?: boolean;
    preferWebRows?: boolean;
  }): Promise<{
    tps: EraporExistingTpItem[];
    uploadForm: EraporFormInfo | null;
    templateBuffer?: ArrayBuffer | null;
    webPageUrl?: string | null;
    mismatchReason?: string;
  }> {
    const {
      tab,
      targetSubj,
      customTpExcelUrl = "",
      strictMismatchError = true,
      preferWebRows = false,
    } = params;
    const bgTp = resolveSubjectArtifactsFromSiteMap({
      siteMap,
      subject: targetSubj,
      kind: "tp",
      activeClass,
    });

    const stripOrigin = (u: string) => {
      try {
        const parsed = new URL(u);
        return `${parsed.pathname}${parsed.search}`;
      } catch {
        return u;
      }
    };

    let tpUploadForm: EraporFormInfo | null = bgTp.uploadForm;
    let subjectExcelUrl =
      customTpExcelUrl.trim() ||
      bgTp.templateUrl ||
      tab.excelLinks.find(
        (l) =>
          /f_tp|\btp\b|tujuan/i.test(`${l.text} ${stripOrigin(l.href || l.absUrl)}`) &&
          checkTpSubjectContextMatch(`${l.text} ${stripOrigin(l.href || l.absUrl)}`, targetSubj).ok
      )?.absUrl ||
      null;

    let liveFetch: Awaited<ReturnType<typeof fetchEraporTpForSubject>> | null = null;
    try {
      liveFetch = await fetchEraporTpForSubject(tab.tabId, {
        tpUrl: siteMap?.routeUrls.tp || tab.detectedRoutes.tp?.url || bgTp.page?.url || null,
        subjectName: targetSubj.name,
        subjectCode: targetSubj.code,
        dapodikCode: inferDapodikSubjectCode(targetSubj),
        className: activeClass?.name,
      });
      if (liveFetch?.sessionExpired) {
        throw new Error(liveFetch.error || "Sesi login guru di Tab E-Raport Dapodik habis.");
      }
      if (liveFetch?.forms?.length) {
        const matchedForm = pickMatchingForm(liveFetch.forms, "tp", liveFetch.finalUrl || "", targetSubj);
        if (matchedForm) tpUploadForm = matchedForm;
      }
      if (!subjectExcelUrl && liveFetch?.excelLinks?.length) {
        const pickedEx = liveFetch.excelLinks.find((l) =>
          checkTpSubjectContextMatch(`${l.contextText} ${l.text} ${stripOrigin(l.href || l.absUrl)}`, targetSubj).ok
        );
        if (pickedEx) subjectExcelUrl = pickedEx.absUrl;
      }
    } catch (e) {
      if (e instanceof Error && /sesi login/i.test(e.message)) throw e;
      liveFetch = null;
    }

    let fetchedTemplateBuffer: ArrayBuffer | null = null;
    const defaultSem: 1 | 2 = activeYear?.semester === 2 ? 2 : 1;

    // 1. Jika ada file Excel TP khusus mapel target, gunakan parseTpsFromEraporExcel (paling akurat!)
    if (subjectExcelUrl) {
      const ctxCheck = checkTpSubjectContextMatch(stripOrigin(subjectExcelUrl), targetSubj);
      if (ctxCheck.ok) {
        const fetched = await fetchTabResource(tab.tabId, subjectExcelUrl, "base64");
        if (fetched.sessionExpired) throw new Error(fetched.error);
        if (fetched.ok && fetched.base64) {
          fetchedTemplateBuffer = base64ToArrayBuffer(fetched.base64);
          try {
            const parsedExcelTps = await parseTpsFromEraporExcel(fetchedTemplateBuffer, defaultSem);
            if (parsedExcelTps.length > 0 && !preferWebRows) {
              if (!tpUploadForm) {
                tpUploadForm = await discoverUploadFormLive({
                  tab,
                  kind: "tp",
                  subject: targetSubj,
                }).catch(() => null);
              }
              return {
                tps: parsedExcelTps.map((r) => ({
                  text: r.description,
                  semester: r.semester,
                })),
                uploadForm: tpUploadForm,
                templateBuffer: fetchedTemplateBuffer,
              };
            }
          } catch {
            // Lanjutkan fallback pembacaan tabel HTML bila file bukan format standar f_tp_*
          }
        }
      }
    }

    // 2. Gunakan tabel HTML hasil fetch khusus mapel (liveFetch) lalu cek kecocokan mapel
    const candidates: { headers: string[]; rows: string[][]; label: string }[] = [];
    if (liveFetch && liveFetch.tableRows.length > 0) {
      candidates.push({
        headers: liveFetch.tableHeaders,
        rows: liveFetch.tableRows,
        label: `${liveFetch.title} ${liveFetch.detectedSubjectLabel}`,
      });
    } else if (siteMap?.pages.tp && siteMap.pages.tp.tableRows.length > 0) {
      const selectCtx = (siteMap.pages.tp.selectControls || [])
        .map((s) => s.selectedText)
        .filter(Boolean)
        .join(" ");
      candidates.push({
        headers: siteMap.pages.tp.tableHeaders,
        rows: siteMap.pages.tp.tableRows,
        label: `${siteMap.pages.tp.title} ${selectCtx}`,
      });
    }

    let staticMismatchReason: string | undefined;
    for (const cand of candidates) {
      const hasMapelColumn = cand.headers.some((h) =>
        /mapel|mata\s*pelajaran/i.test(h)
      );
      if (!hasMapelColumn) {
        const ctxCheck = checkTpSubjectContextMatch(cand.label, targetSubj);
        if (!ctxCheck.ok) {
          staticMismatchReason = ctxCheck.reason;
          continue;
        }
      }
      const parsed = parseTpsFromHtmlTable(cand.headers, cand.rows, targetSubj);
      if (parsed.length > 0 && !preferWebRows) {
        if (!tpUploadForm) {
          tpUploadForm = await discoverUploadFormLive({
            tab,
            kind: "tp",
            subject: targetSubj,
          }).catch(() => null);
        }
        return { tps: parsed, uploadForm: tpUploadForm, templateBuffer: fetchedTemplateBuffer };
      }
    }

    // 2B. Jalankan Tab Bayangan (active: false) jika fetch statis kosong — mengeksekusi JS/AJAX/dropdown E-Raport Dapodik tanpa mengganggu Tab utama!
    const tpCandidates = collectCandidateRouteUrls("tp", tab, siteMap);
    const tpRouteUrl = tpCandidates[0];
    if (tpRouteUrl) {
      try {
        setProgressText(
          `Membuka halaman TP ${targetSubj.name} di ${useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"}...`
        );
        const shadowRes = await shadowSyncExtract({
          tabId: tab.tabId,
          targetUrl: tpRouteUrl,
          candidateUrls: tpCandidates,
          stopCriteria: "any",
          preferredKind: "tp",
          className: activeClass?.name || "",
          subjectName: targetSubj.name,
          subjectCode: targetSubj.code || "",
          dapodikCode: inferDapodikSubjectCode(targetSubj) || "",
          useActiveTab: !useShadowTab,
        });
        if (shadowRes.sessionExpired) throw new Error(shadowRes.error);
        if (shadowRes.ok) {
          if (shadowRes.forms.length > 0) {
            const shadowForm = pickMatchingForm(
              shadowRes.forms,
              "tp",
              shadowRes.pageUrl || "",
              targetSubj
            );
            if (shadowForm) tpUploadForm = shadowForm;
          }
          const matchingShadowLinks = shadowRes.excelLinks.filter(
            (l) =>
              checkTpSubjectContextMatch(
                `${l.contextText || ""} ${l.text} ${stripOrigin(l.href || l.absUrl)}`,
                targetSubj
              ).ok
          );
          const shadowExcel =
            matchingShadowLinks.find((l) => /f_tp|tujuan|\btp\b/i.test(`${l.text} ${l.href}`)) ||
            matchingShadowLinks[0];

          if (shadowExcel?.absUrl) {
            const fetched = await fetchTabResource(tab.tabId, shadowExcel.absUrl, "base64");
            if (fetched.sessionExpired) throw new Error(fetched.error);
            if (fetched.ok && fetched.base64) {
              fetchedTemplateBuffer = base64ToArrayBuffer(fetched.base64);
              try {
                const parsedExcelTps = await parseTpsFromEraporExcel(fetchedTemplateBuffer, defaultSem);
                if (parsedExcelTps.length > 0 && !preferWebRows) {
                  return {
                    tps: parsedExcelTps.map((r) => ({
                      text: r.description,
                      semester: r.semester,
                    })),
                    uploadForm: tpUploadForm,
                    templateBuffer: fetchedTemplateBuffer,
                  };
                }
              } catch {
                // fallback to HTML table extracted by shadow tab
              }
            }
          }

          if ((shadowRes.tpWebRows?.length || 0) > 0) {
            const hasMapelCol = shadowRes.headers.some((h) => /mapel|mata\s*pelajaran/i.test(h));
            const selectCtx = (shadowRes.activeSelectSummary || [])
              .map((s) => s.selectedText)
              .join(" ");
            const ctxOk =
              hasMapelCol ||
              shadowRes.subjectSelected ||
              checkTpSubjectContextMatch(`${shadowRes.pageTitle || ""} ${selectCtx}`, targetSubj).ok;
            if (ctxOk) {
              return {
                tps: shadowRes.tpWebRows!.map((r) => ({
                  idKomp: r.idKomp,
                  tingkat: r.tingkat,
                  fase: r.fase,
                  semester: r.semester,
                  text: r.text,
                  status: r.status,
                })),
                uploadForm: tpUploadForm,
                templateBuffer: fetchedTemplateBuffer,
                webPageUrl: shadowRes.pageUrl || tpRouteUrl || null,
              };
            }
          }

          if (shadowRes.rows.length > 0) {
            const hasMapelCol = shadowRes.headers.some((h) => /mapel|mata\s*pelajaran/i.test(h));
            const selectCtx = (shadowRes.activeSelectSummary || [])
              .map((s) => s.selectedText)
              .join(" ");
            const ctxOk =
              hasMapelCol ||
              shadowRes.subjectSelected ||
              checkTpSubjectContextMatch(`${shadowRes.pageTitle || ""} ${selectCtx}`, targetSubj).ok;
            if (ctxOk) {
              const parsed = parseTpsFromHtmlTable(shadowRes.headers, shadowRes.rows, targetSubj);
              if (parsed.length > 0) {
                return {
                  tps: parsed,
                  uploadForm: tpUploadForm,
                  templateBuffer: fetchedTemplateBuffer,
                  webPageUrl: shadowRes.pageUrl || tpRouteUrl || null,
                };
              }
            }
          }

          if (shadowRes.subjectSelected || Boolean(tpUploadForm) || Boolean(fetchedTemplateBuffer)) {
            return {
              tps: [],
              uploadForm: tpUploadForm,
              templateBuffer: fetchedTemplateBuffer,
              webPageUrl: shadowRes.pageUrl || tpRouteUrl || null,
            };
          }
        }
      } catch (e) {
        if (e instanceof Error && /sesi login/i.test(e.message)) throw e;
      }
    }

    // 3. Fallback terakhir: active tab table HANYA jika halaman aktif memang halaman TP & cocok mapelnya
    if (/\btp\b|f_tp|tujuan/i.test(`${tab.pathname} ${tab.title}`)) {
      const tbl = await readActiveTable(tab.tabId, "tp");
      const hasMapelCol = tbl.headers.some((h) => /mapel|mata\s*pelajaran/i.test(h));
      const selectCtx = tab.activeSelectSummary.map((s) => s.selectedText).join(" ");
      if (!hasMapelCol) {
        const ctxCheck = checkTpSubjectContextMatch(`${tbl.pageTitle} ${selectCtx}`, targetSubj);
        if (!ctxCheck.ok) {
          if (strictMismatchError) {
            throw new Error(ctxCheck.reason);
          }
          return {
            tps: [],
            uploadForm: tpUploadForm,
            templateBuffer: fetchedTemplateBuffer,
            mismatchReason: ctxCheck.reason,
          };
        }
      }
      const parsed = parseTpsFromHtmlTable(tbl.headers, tbl.rows, targetSubj);
      return { tps: parsed, uploadForm: tpUploadForm, templateBuffer: fetchedTemplateBuffer };
    }

    if (staticMismatchReason) {
      if (strictMismatchError) {
        throw new Error(staticMismatchReason);
      }
      return {
        tps: [],
        uploadForm: tpUploadForm,
        templateBuffer: fetchedTemplateBuffer,
        mismatchReason: staticMismatchReason,
      };
    }

    return { tps: [], uploadForm: tpUploadForm, templateBuffer: fetchedTemplateBuffer };
  }

  async function loadEraporNilaiForSubject(params: {
    tab: EraporTabInfo;
    subject: Subject;
    wandroneTps: TujuanPembelajaran[];
    customUrl?: string;
    allowShadow?: boolean;
    forceRefresh?: boolean;
  }): Promise<{
    parsed: ParsedEraporNilaiTemplate | null;
    buffer: ArrayBuffer | null;
    webPageUrl: string | null;
    uploadForm: EraporFormInfo | null;
    visitedCount: number;
  }> {
    const {
      tab,
      subject,
      wandroneTps,
      customUrl = "",
      allowShadow = true,
      forceRefresh = false,
    } = params;
    const cacheKey = `${tab.origin || ""}::${activeClass?.id || ""}::${subject.id}`;
    if (!forceRefresh && !customUrl.trim()) {
      const hit = eraporTemplateCacheRef.current.get(cacheKey);
      if (hit && Date.now() - hit.cachedAt < 90000) {
        return {
          parsed: hit.parsed,
          buffer: hit.buffer,
          webPageUrl: hit.webPageUrl,
          uploadForm: hit.uploadForm,
          visitedCount: 0,
        };
      }
    }
    const bgNilai = resolveSubjectArtifactsFromSiteMap({
      siteMap,
      subject,
      kind: "nilai",
      activeClass,
    });
    let resolvedForm: EraporFormInfo | null = bgNilai.uploadForm;
    let parsed: ParsedEraporNilaiTemplate | null = null;
    let buf: ArrayBuffer | null = null;
    let webPageUrl: string | null = null;
    let visitedCount = 0;

    const trimmedCustom = customUrl.trim();
    const nilaiCandidates = collectCandidateRouteUrls("nilai", tab, siteMap);

    if (!trimmedCustom && allowShadow && activeClass && nilaiCandidates.length > 0) {
      const shadowRes = await shadowSyncExtract({
        tabId: tab.tabId,
        targetUrl: nilaiCandidates[0],
        candidateUrls: nilaiCandidates,
        stopCriteria: "web_or_excel",
        preferredKind: "nilai",
        className: activeClass.name,
        subjectName: subject.name,
        subjectCode: subject.code || "",
        dapodikCode: inferDapodikSubjectCode(subject) || "",
        useActiveTab: !useShadowTab,
      });
      visitedCount = shadowRes.visitedUrls?.length || nilaiCandidates.length;
      if (shadowRes.sessionExpired) throw new Error(shadowRes.error);
      if (shadowRes.ok) {
        if (!resolvedForm && shadowRes.forms.length > 0) {
          resolvedForm = pickMatchingForm(shadowRes.forms, "nilai", shadowRes.pageUrl || "", subject);
        }
        if ((shadowRes.nilaiWebRows?.length || 0) > 0) {
          webPageUrl = shadowRes.pageUrl || nilaiCandidates[0];
          parsed = buildParsedTemplateFromWebRows({
            webRows: shadowRes.nilaiWebRows!,
            tpHeaders: shadowRes.nilaiWebTpHeaders,
            tpUuids: shadowRes.nilaiWebTpUuids,
            subject,
            wandroneTps,
            activeClass,
          });
        } else if (shadowRes.excelLinks.length > 0) {
          const pickedUrl = pickShadowNilaiExcelUrl(
            shadowRes.excelLinks,
            subject,
            shadowRes.subjectSelected
          );
          if (pickedUrl) {
            const fetched = await fetchTabResource(tab.tabId, pickedUrl, "base64");
            if (fetched.sessionExpired) throw new Error(fetched.error);
            if (fetched.ok && fetched.base64) {
              buf = base64ToArrayBuffer(fetched.base64);
              parsed = await parseEraporNilaiTemplate(buf);
            }
          }
        }
      }
    }

    if (!parsed) {
      const targetUrl =
        trimmedCustom ||
        bgNilai.templateUrl ||
        tab.excelLinks.find(
          (l) =>
            (/f_nilai|\.xlsx/i.test(`${l.text} ${l.href}`) ||
              (/nilai/i.test(`${l.text} ${l.href}`) && /download|export|format/i.test(`${l.text} ${l.href}`))) &&
            !/ekskul|dashboard|cetak/i.test(`${l.text} ${l.href}`) &&
            checkTpSubjectContextMatch(`${l.text} ${l.href}`, subject).ok
        )?.absUrl;
      if (targetUrl) {
        const fetched = await fetchTabResource(tab.tabId, targetUrl, "base64");
        if (fetched.sessionExpired) throw new Error(fetched.error);
        if (fetched.ok && fetched.base64) {
          buf = base64ToArrayBuffer(fetched.base64);
          const excelParsed = await parseEraporNilaiTemplate(buf);
          const subjCheck = checkTemplateSubjectMatch(excelParsed, subject);
          if (!subjCheck.ok) {
            throw new Error(subjCheck.reason);
          }
          parsed = excelParsed;
        }
      }
    }

    if (parsed && !webPageUrl && buf && !resolvedForm && allowShadow) {
      resolvedForm = await discoverUploadFormLive({
        tab,
        kind: "nilai",
        subject,
      }).catch(() => null);
    }

    if (parsed && !customUrl.trim()) {
      eraporTemplateCacheRef.current.set(cacheKey, {
        cachedAt: Date.now(),
        parsed,
        buffer: buf,
        webPageUrl,
        uploadForm: resolvedForm,
      });
    }

    return { parsed, buffer: buf, webPageUrl, uploadForm: resolvedForm, visitedCount };
  }

  async function loadEraporEkskulData(params: {
    tab: EraporTabInfo;
    customUrl?: string;
    overwriteMode: "fill_empty" | "overwrite_all";
  }): Promise<{
    previewRows: MatchedEraporEkskulRow[];
    buffer: ArrayBuffer | null;
    uploadForm: EraporFormInfo | null;
    visitedCount: number;
  }> {
    const { tab, customUrl = "", overwriteMode } = params;
    const bgEks = resolveSubjectArtifactsFromSiteMap({
      siteMap,
      subject: null,
      kind: "ekskul",
      activeClass,
    });
    let resolvedEksForm = bgEks.uploadForm;
    let targetUrl =
      customUrl.trim() ||
      bgEks.templateUrl ||
      tab.excelLinks.find(
        (l) =>
          /f_nilai_ekskul|ekskul/i.test(`${l.text} ${l.href}`) &&
          /f_nilai|\.xlsx|download|export|format/i.test(`${l.text} ${l.href}`)
      )?.absUrl;

    const eksCandidates = collectCandidateRouteUrls("ekskul", tab, siteMap);
    let visitedCount = 0;
    let webEksHeaders: string[] = [];
    let webEksRows: string[][] = [];

    if (!targetUrl && eksCandidates.length > 0) {
      const shadowRes = await shadowSyncExtract({
        tabId: tab.tabId,
        targetUrl: eksCandidates[0],
        candidateUrls: eksCandidates,
        stopCriteria: "web_or_excel",
        preferredKind: "ekskul",
        className: activeClass?.name || "",
        useActiveTab: !useShadowTab,
      });
      visitedCount = shadowRes.visitedUrls?.length || eksCandidates.length;
      if (shadowRes.sessionExpired) throw new Error(shadowRes.error);
      if (shadowRes.ok) {
        if (!resolvedEksForm && shadowRes.forms.length > 0) {
          resolvedEksForm = pickMatchingForm(shadowRes.forms, "ekskul", shadowRes.pageUrl || "");
        }
        if (shadowRes.rows.length > 0) {
          webEksHeaders = shadowRes.headers;
          webEksRows = shadowRes.rows;
        }
        if (shadowRes.excelLinks.length > 0) {
          targetUrl = pickShadowEkskulExcelUrl(shadowRes.excelLinks);
        }
      }
    }

    if (targetUrl) {
      const fetched = await fetchTabResource(tab.tabId, targetUrl, "base64");
      if (fetched.sessionExpired) throw new Error(fetched.error);
      if (!fetched.ok || !fetched.base64) {
        throw new Error(fetched.error || "Gagal mengambil file ekstrakurikuler dari Tab E-Raport Dapodik.");
      }
      const buf = base64ToArrayBuffer(fetched.base64);
      const preview = await previewAndInjectEraporEkskul({
        templateBuffer: buf,
        ekskulRows,
        writeFile: false,
        overwriteMode,
      });
      if (webEksRows.length > 0) {
        const webMatched = buildMatchedEkskulFromWebTable({
          headers: webEksHeaders,
          rows: webEksRows,
          ekskulRows,
          overwriteMode,
        });
        for (const row of preview.rows) {
          if (row.eraporPredicate || row.eraporDescription) continue;
          const rNisn = normalizeNisn(row.nisn);
          const rName = normalizeStudentName(row.studentName);
          const hit = webMatched.find((w) => {
            if (!w.eraporPredicate && !w.eraporDescription) return false;
            const sameStu =
              (rNisn && normalizeNisn(w.nisn) === rNisn) ||
              (rName && normalizeStudentName(w.studentName) === rName);
            if (!sameStu) return false;
            return !w.ekskulName || !row.ekskulName || matchEkskulName(w.ekskulName, row.ekskulName);
          });
          if (hit) {
            row.eraporPredicate = hit.eraporPredicate;
            row.eraporDescription = hit.eraporDescription;
          }
        }
      }
      if (!resolvedEksForm) {
        resolvedEksForm = await discoverUploadFormLive({
          tab,
          kind: "ekskul",
        }).catch(() => null);
      }
      return { previewRows: preview.rows, buffer: buf, uploadForm: resolvedEksForm, visitedCount };
    }

    if (webEksRows.length > 0) {
      return {
        previewRows: buildMatchedEkskulFromWebTable({
          headers: webEksHeaders,
          rows: webEksRows,
          ekskulRows,
          overwriteMode,
        }),
        buffer: null,
        uploadForm: resolvedEksForm,
        visitedCount,
      };
    }

    return { previewRows: [], buffer: null, uploadForm: resolvedEksForm, visitedCount };
  }

  async function loadEraporAttendanceMerged(params: {
    tab: EraporTabInfo;
    allowActiveTableFallback?: boolean;
  }): Promise<{ headers: string[]; rows: string[][]; visitedCount: number }> {
    const { tab, allowActiveTableFallback = true } = params;
    let headers = siteMap?.pages.absensi?.tableHeaders || [];
    let rows = siteMap?.pages.absensi?.tableRows || [];
    const absCandidates = collectCandidateRouteUrls("absensi", tab, siteMap);
    let visitedCount = 0;

    if ((rows.length === 0 || !isValidAttendanceTableHeaders(headers)) && absCandidates.length > 0) {
      const shadowRes = await shadowSyncExtract({
        tabId: tab.tabId,
        targetUrl: absCandidates[0],
        candidateUrls: absCandidates,
        stopCriteria: "rows",
        preferredKind: "absensi",
        className: activeClass?.name || "",
        useActiveTab: !useShadowTab,
      });
      visitedCount = shadowRes.visitedUrls?.length || absCandidates.length;
      if (shadowRes.sessionExpired) throw new Error(shadowRes.error);
      if (shadowRes.ok && shadowRes.rows.length > 0 && isValidAttendanceTableHeaders(shadowRes.headers)) {
        headers = shadowRes.headers;
        rows = shadowRes.rows;
      }
    }

    if (allowActiveTableFallback && (rows.length === 0 || !isValidAttendanceTableHeaders(headers))) {
      const tbl = await readActiveTable(tab.tabId, "absensi");
      headers = tbl.headers;
      rows = tbl.rows;
    }

    const catUrls = siteMap?.routeUrls.catatan
      ? [siteMap.routeUrls.catatan]
      : tab.detectedRoutes.catatan?.url
      ? [tab.detectedRoutes.catatan.url]
      : [];
    if (rows.length > 0 && !headers.some((h) => h.toLowerCase().includes("catatan")) && catUrls.length > 0) {
      const catRes = await shadowSyncExtract({
        tabId: tab.tabId,
        targetUrl: catUrls[0],
        candidateUrls: catUrls,
        stopCriteria: "rows",
        preferredKind: "absensi",
        className: activeClass?.name || "",
        useActiveTab: !useShadowTab,
      }).catch(() => null);
      if (catRes?.ok && catRes.rows.length > 0) {
        const merged = mergeAttendanceWithCatatan(headers, rows, catRes.headers, catRes.rows);
        headers = merged.headers;
        rows = merged.rows;
      }
    }

    return { headers, rows, visitedCount };
  }

  async function assertTabSessionFresh(): Promise<EraporTabInfo> {
    if (!extStatus.installed) {
      throw new Error("Ekstensi belum terdeteksi. Pasang ekstensi terlebih dahulu.");
    }
    if (!selectedTab) {
      throw new Error("Belum ada Tab E-Raport Dapodik yang terpilih.");
    }
    const fresh = await inspectEraporTab(selectedTab.tabId);
    setTabs((prev) => prev.map((t) => (t.tabId === fresh.tabId ? fresh : t)));
    if (!fresh.loggedIn) {
      throw new Error(
        "Sesi login guru di Tab E-Raport Dapodik sudah habis atau masih di halaman login. Login ulang di Tab sebelah terlebih dahulu."
      );
    }
    return fresh;
  }

  // ============================================================================
  // PULL: Inspect & Preview
  // ============================================================================

  async function handleInspectForPull(
    kindOverride?: PullDataKind,
    subjectIdOverride?: string
  ) {
    const kind = kindOverride || pullKind;
    const targetSubjId = subjectIdOverride || pullSubjectId;
    const targetPullSubj = subjects.find((s) => s.id === targetSubjId) ?? pullSubject;
    if (subjectIdOverride && subjectIdOverride !== pullSubjectId) {
      setPullSubjectId(subjectIdOverride);
    }
    setPullKind(kind);
    setActiveMode("pull");
    setBannerErr(null);
    setBannerMsg(null);
    const lockReason = getPullLockReason(kind, targetSubjId);
    if (lockReason) {
      notifySyncOutcome({
        status: "warning",
        direction: "pull",
        title: "Tarik Data Terkunci",
        message: lockReason,
      });
      return;
    }

    if (!beginBusyAction("inspect_pull", "Membaca data dari Tab E-Raport Dapodik (mode baca aman)...")) {
      return;
    }
    try {
      const freshTab = await assertTabSessionFresh();

      if (kind === "siswa") {
        let incoming: IncomingEraporStudent[] = [];
        if (siteMap?.pages.siswa && siteMap.pages.siswa.tableRows.length > 0) {
          incoming = parseStudentsFromHtmlTable(
            siteMap.pages.siswa.tableHeaders,
            siteMap.pages.siswa.tableRows
          );
        }

        if (incoming.length === 0 && freshTab.detectedRoutes.siswa) {
          const fetched = await fetchTabResource(
            freshTab.tabId,
            freshTab.detectedRoutes.siswa.url,
            "text"
          );
          if (fetched.sessionExpired) throw new Error(fetched.error);
          if (fetched.ok && fetched.text) {
            const pickedTbl = extractMatchingTableFromHtmlDoc(fetched.text, "siswa");
            if (pickedTbl.rows.length > 0) {
              incoming = parseStudentsFromHtmlTable(pickedTbl.headers, pickedTbl.rows);
            }
          }
        }

        const siswaArtifacts = resolveSubjectArtifactsFromSiteMap({
          siteMap,
          subject: null,
          kind: "nilai",
          activeClass,
        });
        const xlsxLink =
          pullCustomTemplateUrl.trim() ||
          freshTab.excelLinks.find(
            (l) =>
              /f_nilai|\.xlsx/i.test(`${l.text} ${l.href}`) &&
              !/ekskul|dashboard|cetak/i.test(`${l.text} ${l.href}`)
          )?.absUrl ||
          siswaArtifacts.templateUrl;

        if (incoming.length === 0 && xlsxLink) {
          const fetched = await fetchTabResource(freshTab.tabId, xlsxLink, "base64");
          if (fetched.sessionExpired) throw new Error(fetched.error);
          if (fetched.ok && fetched.base64) {
            try {
              const meta = await parseStudentsExcelWithMeta(base64ToArrayBuffer(fetched.base64));
              incoming = meta.students;
            } catch {
              incoming = [];
            }
          }
        }

        const siswaCandidates = collectCandidateRouteUrls("siswa", freshTab, siteMap);
        if (incoming.length === 0 && siswaCandidates.length > 0) {
          const siswaUrl = siswaCandidates[0];
          setProgressText(
            `Membaca daftar siswa melalui ${useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"}...`
          );
          const shadowRes = await shadowSyncExtract({
            tabId: freshTab.tabId,
            targetUrl: siswaUrl,
            candidateUrls: siswaCandidates,
            stopCriteria: "rows",
            preferredKind: "siswa",
            className: activeClass?.name || "",
            useActiveTab: !useShadowTab,
          });
          if (shadowRes.sessionExpired) throw new Error(shadowRes.error);
          if (shadowRes.ok && shadowRes.rows.length > 0) {
            incoming = parseStudentsFromHtmlTable(shadowRes.headers, shadowRes.rows);
          }
          if (incoming.length === 0 && shadowRes.ok && shadowRes.excelLinks.length > 0) {
            const exLink = shadowRes.excelLinks[0].absUrl;
            const fetched = await fetchTabResource(freshTab.tabId, exLink, "base64");
            if (fetched.sessionExpired) throw new Error(fetched.error);
            if (fetched.ok && fetched.base64) {
              try {
                const meta = await parseStudentsExcelWithMeta(base64ToArrayBuffer(fetched.base64));
                incoming = meta.students;
              } catch {
                incoming = [];
              }
            }
          }
        }

        if (incoming.length === 0 && freshTab.primaryTableRows > 0) {
          const tbl = await readActiveTable(freshTab.tabId, "siswa");
          if (tbl.rows.length > 0) {
            incoming = parseStudentsFromHtmlTable(tbl.headers, tbl.rows);
          }
        }

        if (incoming.length === 0) {
          throw new Error(
            "Tidak menemukan tabel daftar siswa yang valid di E-Raport Dapodik (tab aktif kemungkinan masih berada di Dashboard/halaman lain). Buka menu Data Siswa di Tab E-Raport Dapodik atau pilih file template Nilai lalu klik Pindai Ulang."
          );
        }

        const distinctRombels = Array.from(
          new Set(incoming.map((s) => s.rombel?.trim()).filter((x): x is string => Boolean(x)))
        ).sort((a, b) => a.localeCompare(b, "id", { numeric: true }));
        const rombelMatch = activeClass
          ? matchRombelToClassName(distinctRombels, activeClass.name, activeGrade?.grade_number)
          : null;
        const initialRombelFilter =
          distinctRombels.length === 1
            ? distinctRombels[0]
            : distinctRombels.length > 1
            ? rombelMatch ?? ""
            : "__ALL__";
        setPullStudentRombelFilter(initialRombelFilter);
        setPullStudentRombelConfirmAll(false);
        setPullStudentSearch("");
        setPullStudentMatchFilter("all");

        const analysis = analyzePullStudents(incoming, students);
        const tunedRows = analysis.rows.map((r) => {
          if (pullStudentMode === "only_new") {
            return { ...r, decision: r.matchKind === "NEW_IN_ERAPOR" ? ("import_new" as const) : ("skip" as const) };
          }
          if (pullStudentMode === "all" && r.matchedStudent && r.hasConflictDiff) {
            return { ...r, decision: "update_existing" as const };
          }
          return r;
        });
        setPullStudentRows(tunedRows);
        setPullOnlyWandrone(analysis.onlyInWandrone);
        setPullAnalyzedKind("siswa");
        const scopedForWarn =
          initialRombelFilter && initialRombelFilter !== "__ALL__"
            ? analysis.rows.filter(
                (r) =>
                  (r.incoming.rombel?.trim() || "(Tanpa Keterangan Rombel)") === initialRombelFilter
              )
            : analysis.rows;
        const matchedStuCnt = scopedForWarn.filter((r) => Boolean(r.matchedStudent)).length;
        if (distinctRombels.length > 1 && !rombelMatch) {
          notifySyncOutcome({
            status: "warning",
            direction: "pull",
            title: "Periksa Tarik Siswa Perlu Pilih Rombel",
            message: `Terdeteksi ${distinctRombels.length} kelas/rombel (${incoming.length} siswa 1 sekolah). Pilih dulu kelas/rombel target di filter Langkah 3 sebelum menyimpan!`,
          });
        } else if (
          students.length >= 3 &&
          scopedForWarn.length >= 3 &&
          matchedStuCnt / scopedForWarn.length < 0.35
        ) {
          notifySyncOutcome({
            status: "warning",
            direction: "pull",
            title: "Periksa Tarik Siswa: Peringatan Kecocokan",
            message: `Peringatan Keras: Hanya ${matchedStuCnt} dari ${scopedForWarn.length} siswa E-Raport Dapodik yang cocok dengan kelas ${
              activeClass?.name || "aktif"
            }. Pastikan kelas/rombel di E-Raport WanDrone dan E-Raport Dapodik sudah sama sebelum menyimpan!`,
          });
        } else {
          notifySyncOutcome({
            status: "success",
            direction: "pull",
            title: "Periksa Tarik Data Siswa Berhasil",
            message: `Pratinjau siap: Terbaca ${incoming.length} siswa${
              initialRombelFilter && initialRombelFilter !== "__ALL__"
                ? ` (otomatis difilter ke rombel "${initialRombelFilter}")`
                : ""
            }. Periksa & filter di Langkah 3 sebelum konfirmasi simpan.`,
          });
        }
      } else if (kind === "tp") {
        if (!targetPullSubj) {
          throw new Error("Pilih mata pelajaran terlebih dahulu sebelum mengambil TP.");
        }
        const tpRes = await loadEraporTpsForSubject({
          tab: freshTab,
          targetSubj: targetPullSubj,
          customTpExcelUrl: pullCustomTemplateUrl,
          strictMismatchError: true,
        });
        const filteredTps =
          pullTpSemFilter === "ALL"
            ? tpRes.tps
            : tpRes.tps.filter((t) => !t.semester || t.semester === pullTpSemFilter);
        if (filteredTps.length === 0) {
          throw new Error(
            `Belum ada data Tujuan Pembelajaran (TP) untuk ${targetPullSubj.name} yang terbaca dari E-Raport Dapodik.`
          );
        }
        setPullTpSearch("");
        setPullTpPreviewSemFilter("ALL");
        setPullTpItems(filteredTps.map((t) => ({ ...t, selected: true })));
        setPullAnalyzedKind("tp");
        notifySyncOutcome({
          status: "success",
          direction: "pull",
          title: `Periksa Tarik TP ${targetPullSubj.name} Berhasil`,
          message: `Pratinjau siap: Terbaca ${filteredTps.length} TP khusus ${targetPullSubj.name} dari E-Raport Dapodik.`,
        });
      } else if (kind === "nilai") {
        if (!targetPullSubj || !activeClass) {
          throw new Error("Pilih mata pelajaran terlebih dahulu di panel Ambil Nilai.");
        }
        const [freshPullGrades, freshAllTps] = await Promise.all([
          api.listSubjectGrades(
            academicYearId,
            activeClass.id,
            targetPullSubj.id,
            "AKHIR_SEMESTER"
          ),
          api.listTujuanPembelajaran(academicYearId),
        ]);
        setAllTps(freshAllTps);
        const allSubjTps = freshAllTps.filter(
          (t) =>
            t.subject_id === targetPullSubj.id &&
            t.grade_level_id === activeClass.grade_level_id
        );
        const semSubjTps = activeYear?.semester
          ? allSubjTps.filter((t) => t.target_semester === activeYear.semester)
          : allSubjTps;
        const targetPullTps = activeYear?.semester ? semSubjTps : allSubjTps;
        setProgressText(
          `Membaca nilai & T/R ${targetPullSubj.name} (Tanpa Excel / Fallback) di ${
            useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"
          }...`
        );
        const loadedNilai = await loadEraporNilaiForSubject({
          tab: freshTab,
          subject: targetPullSubj,
          wandroneTps: targetPullTps,
          customUrl: pullCustomTemplateUrl,
          allowShadow: true,
          forceRefresh: true,
        });
        if (!loadedNilai.parsed) {
          throw new Error(
            `Tabel Input Nilai Web maupun template f_nilai_*.xlsx untuk ${targetPullSubj.name} belum ditemukan${
              loadedNilai.visitedCount > 0
                ? ` setelah memeriksa ${loadedNilai.visitedCount} halaman menu Nilai`
                : ""
            }. Buka halaman Input Nilai atau Import Nilai di Tab E-Raport Dapodik lalu coba lagi.`
          );
        }

        setPullSubjectGradeRows(freshPullGrades);
        setPullParsedTemplate(loadedNilai.parsed);
        setPullTpColTargetOverrides({});
        const analysis = analyzePushGrades({
          parsed: loadedNilai.parsed,
          gradeRows: freshPullGrades,
          tps: targetPullTps,
          mode: "pull",
        });
        const initialTrOverrides: Record<number, Record<number, "" | "T" | "R">> = {};
        for (const r of analysis.rows) {
          initialTrOverrides[r.rowIndex] = { ...r.eraporTpStatuses };
        }
        setPullTrRowOverrides(initialTrOverrides);
        setPullNilaiSearch("");
        setPullNilaiStatusFilter("all");
        setPullSelectedGradeKeys(
          new Set(
            analysis.rows
              .filter(
                (r) =>
                  Boolean(r.studentEnrollmentId) &&
                  (r.eraporScore !== null ||
                    (pullIncludeTr && r.eraporTpSummary !== "-" && r.wandroneScore !== null)) &&
                  (pullNilaiMode === "overwrite" ||
                    r.wandroneScore === null ||
                    (pullIncludeTr &&
                      r.eraporTpSummary !== "-" &&
                      (pullSyncTrEvenIfFilled || r.wandroneTpSummary === "-")))
              )
              .map((r) => String(r.rowIndex))
          )
        );
        const trStudentsCount = analysis.rows.filter((r) => r.eraporTpSummary !== "-").length;
        setPullGradeRows(analysis.rows);
        setPullAnalyzedKind("nilai");
        notifySyncOutcome({
          status: "success",
          direction: "pull",
          title: `Periksa Tarik Nilai ${targetPullSubj.name} Berhasil`,
          message: `Pratinjau siap: Berhasil membaca ${loadedNilai.parsed.students.length} baris nilai ${targetPullSubj.name} & ${loadedNilai.parsed.tpColumns.length} kolom TP dari E-Raport Dapodik (${trStudentsCount} siswa memiliki penanda T/R). Periksa pemetaan & preview centang T/R di Langkah 3 sebelum menyimpan.`,
        });
      } else if (kind === "ekskul") {
        setProgressText(
          `Mengambil data ekstrakurikuler di ${useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"}...`
        );
        const eksData = await loadEraporEkskulData({
          tab: freshTab,
          customUrl: pullCustomTemplateUrl,
          overwriteMode: "fill_empty",
        });
        if (eksData.previewRows.length === 0) {
          throw new Error(
            `Data web maupun template f_nilai_ekskulwalas_*.xlsx belum ditemukan${
              eksData.visitedCount > 0 ? ` setelah memeriksa ${eksData.visitedCount} halaman menu Ekstrakurikuler` : ""
            }. Buka halaman Input Nilai Ekstrakurikuler di Tab E-Raport Dapodik lalu pilih kelas.`
          );
        }
        const withEraporValue = eksData.previewRows.filter(
          (r) => (r.eraporPredicate || "").trim() || (r.eraporDescription || "").trim()
        );
        const stuByNisn = new Map<string, Student>();
        const nameCountsEks = new Map<string, number>();
        for (const s of students) {
          const nn = normalizeNisn(s.nisn);
          if (nn) stuByNisn.set(nn, s);
          const nm = normalizeStudentName(s.full_name);
          if (nm) nameCountsEks.set(nm, (nameCountsEks.get(nm) ?? 0) + 1);
        }
        const stuByUniqueNameEks = new Map<string, Student>();
        for (const s of students) {
          const nm = normalizeStudentName(s.full_name);
          if (nm && nameCountsEks.get(nm) === 1) stuByUniqueNameEks.set(nm, s);
        }
        const selectedIdxs = new Set<number>();
        for (const r of withEraporValue) {
          if (pullEkskulMode === "fill_empty") {
            const nn = normalizeNisn(r.nisn);
            const nm = normalizeStudentName(r.studentName);
            const stu = (nn ? stuByNisn.get(nn) : undefined) || (nm ? stuByUniqueNameEks.get(nm) : undefined);
            const hasExisting =
              Boolean(stu?.enrollment_id) &&
              ekskulRows.some(
                (er) =>
                  er.student_enrollment_id === stu!.enrollment_id &&
                  matchEkskulName(er.extracurricular_name, r.ekskulName)
              );
            if (!hasExisting) selectedIdxs.add(r.rowIndex);
          } else {
            selectedIdxs.add(r.rowIndex);
          }
        }
        setPullEkskulSearch("");
        setPullEkskulNameFilter("all");
        setPullSelectedEkskulRowIdxs(selectedIdxs);
        setPullEkskulItems(withEraporValue);
        setPullAnalyzedKind("ekskul");
        notifySyncOutcome({
          status: withEraporValue.length === 0 ? "warning" : "success",
          direction: "pull",
          title:
            withEraporValue.length === 0
              ? "Periksa Tarik Ekstrakurikuler: Belum Ada Nilai Terisi"
              : "Periksa Tarik Ekstrakurikuler Berhasil",
          message: `Pratinjau siap: Ditemukan ${withEraporValue.length} baris ekstrakurikuler terisi di E-Raport Dapodik (${selectedIdxs.size} dipilih sesuai mode).`,
        });
      } else if (kind === "absensi") {
        setProgressText(
          `Membaca tabel kehadiran & catatan di ${useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"}...`
        );
        const attRes = await loadEraporAttendanceMerged({
          tab: freshTab,
          allowActiveTableFallback: true,
        });
        const { headers, rows, visitedCount: visitedAbsCount } = attRes;
        if (rows.length === 0 || !isValidAttendanceTableHeaders(headers)) {
          throw new Error(
            `Tabel Kehadiran & Catatan Wali Kelas yang valid belum ditemukan${
              visitedAbsCount > 0 ? ` (sudah memeriksa ${visitedAbsCount} menu terkait)` : " (tab E-Raport Dapodik kemungkinan masih di Dashboard/menu lain)"
            }. Buka menu Kehadiran / Catatan Wali Kelas di Tab E-Raport Dapodik lalu klik Pindai Ulang.`
          );
        }
        const analyzed = analyzePushAttendanceAndNotes({
          eraporHeaders: headers,
          eraporRows: rows,
          wandroneRows: attRows,
          students,
        });
        setPullAbsensiSearch("");
        setPullAbsensiStatusFilter("all");
        setPullSelectedAbsensiKeys(
          new Set(
            analyzed
              .filter((r) => {
                const hasE =
                  r.eraporSick !== null ||
                  r.eraporPermission !== null ||
                  r.eraporAbsent !== null ||
                  Boolean(r.eraporNote);
                if (!hasE) return false;
                if (pullAbsensiMode === "fill_empty") {
                  const hasW =
                    Boolean(r.wandroneNote.trim()) ||
                    r.wandroneSick > 0 ||
                    r.wandronePermission > 0 ||
                    r.wandroneAbsent > 0;
                  return !hasW;
                }
                return true;
              })
              .map((r) => r.rowKey)
          )
        );
        setPullAttendanceRows(analyzed);
        setPullAnalyzedKind("absensi");
        const countHasErapor = analyzed.filter(
          (r) => r.eraporSick !== null || r.eraporPermission !== null || r.eraporAbsent !== null || Boolean(r.eraporNote)
        ).length;
        notifySyncOutcome({
          status: countHasErapor === 0 ? "warning" : "success",
          direction: "pull",
          title:
            countHasErapor === 0
              ? "Periksa Tarik Kehadiran & Catatan: Data Kosong"
              : "Periksa Tarik Kehadiran & Catatan Berhasil",
          message: `Pratinjau siap: Terbaca ${countHasErapor} baris kehadiran/catatan dari Tab E-Raport Dapodik.`,
        });
      } else if (kind === "kokurikuler") {
        if (!activeClass) throw new Error("Kelas aktif belum dipilih.");
        setProgressText("Membaca data kokurikuler (8 Dimensi) dari Tab E-Raport Dapodik...");
        const deskripsiUrl =
          siteMap?.routeUrls?.deskripsi ||
          siteMap?.routeUrls?.kokurikuler ||
          undefined;
        const pulled = await shadowPullKokurikuler({
          tabId: freshTab.tabId,
          targetUrl: siteMap?.routeUrls?.kokurikuler || freshTab.url,
          deskripsiUrl,
          className: activeClass.name,
        });
        if (!pulled || !pulled.ok) {
          throw new Error(
            pulled?.error ||
              "Gagal menarik data kokurikuler dari e-Rapor SD Dapodik (pastikan ekstensi sudah diperbarui/dimuat ulang)."
          );
        }
        if (!pulled.activities.length) {
          notifySyncOutcome({
            status: "warning",
            direction: "pull",
            title: "Kokurikuler Kosong di e-Rapor",
            message: `Tidak ada kegiatan kokurikuler yang ditemukan di e-Rapor SD Dapodik untuk kelas ${
              pulled.className || activeClass.name
            }.`,
          });
          return;
        }
        const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
        const [dims, existingProjects, classStudents] = await Promise.all([
          api.listP5Dimensions(),
          api.listP5Projects(academicYearId, activeClass.grade_level_id),
          api.listStudents(academicYearId, activeClass.id),
        ]);
        const existingAssessmentsByProject = new Map<string, Map<string, string>>();
        const existingNotesByProject = new Map<string, Map<string, string>>();
        for (const p of existingProjects) {
          const rows = await api.listP5Assessments(activeClass.id, p.id).catch(() => []);
          const map = new Map<string, string>();
          const noteMap = new Map<string, string>();
          for (const item of rows) {
            if (item.has_saved_record) {
              const key = `${item.student_enrollment_id}:${item.p5_dimension_id}`;
              map.set(key, item.achievement_level);
              if (item.process_note) noteMap.set(key, item.process_note);
            }
          }
          existingAssessmentsByProject.set(p.id, map);
          existingNotesByProject.set(p.id, noteMap);
        }

        const byNisn = new Map<string, string>();
        const byNis = new Map<string, string>();
        const byName = new Map<string, string>();
        const stuByEnr = new Map<string, Student>();
        for (const st of classStudents) {
          if (!st.enrollment_id) continue;
          stuByEnr.set(st.enrollment_id, st);
          const nn = normalizeNisn(st.nisn);
          if (nn) byNisn.set(nn, st.enrollment_id);
          if (st.nis) byNis.set(String(st.nis).trim(), st.enrollment_id);
          byName.set(norm(st.full_name), st.enrollment_id);
        }

        const lookupPulledDesc = (
          r: { nisn?: string; studentName: string },
          enrollmentId: string | null
        ): string => {
          const map = pulled.descriptionsByNisn;
          if (!map) return "";
          const candidates: string[] = [];
          const nn = normalizeNisn(r.nisn);
          if (nn) {
            candidates.push(nn, nn.replace(/^0+/, ""));
          }
          if (r.nisn?.trim()) candidates.push(r.nisn.trim());
          const st = enrollmentId ? stuByEnr.get(enrollmentId) : undefined;
          const stNisn = normalizeNisn(st?.nisn);
          if (stNisn) {
            candidates.push(stNisn, stNisn.replace(/^0+/, ""));
          }
          if (r.studentName) candidates.push(`name:${norm(r.studentName)}`);
          if (st?.full_name) candidates.push(`name:${norm(st.full_name)}`);
          for (const key of candidates) {
            if (key && map[key]?.trim()) return map[key].trim();
          }
          return "";
        };

        const inferLevelFromPulledDesc = (
          desc: string,
          dimName: string,
          fallback: "SB" | "BSH" | "SAB" = "BSH"
        ): "SB" | "BSH" | "SAB" => {
          const escDim = dimName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          if (escDim) {
            const dimRe = new RegExp(
              `pada\\s+dimensi\\s+${escDim}[^.\\n]*?\\bananda\\s+(mahir|cakap|berkembang)\\b`,
              "i"
            );
            const dimM = desc.match(dimRe);
            if (dimM?.[1]) {
              const word = dimM[1].toLowerCase();
              if (word === "mahir") return "SAB";
              if (word === "berkembang") return "SB";
              return "BSH";
            }
          }
          const lower = desc.toLowerCase();
          if (lower.includes("capaian yang sangat baik")) return "SAB";
          if (lower.includes("capaian yang cukup baik")) return "SB";
          if (lower.includes("capaian yang baik")) return "BSH";
          return fallback;
        };

        const normalizePulledScale = (
          rawLevel: string,
          rawCode?: string
        ): { level: "SB" | "BSH" | "SAB"; label: string } | null => {
          const code = String(rawCode || "").trim();
          const up = String(rawLevel || "").trim().toUpperCase();
          if (code === "1" || up === "1" || up === "SB" || up === "BERKEMBANG") {
            return { level: "SB", label: "1 (Berkembang)" };
          }
          if (code === "2" || up === "2" || up === "BSH" || up === "CAKAP") {
            return { level: "BSH", label: "2 (Cakap)" };
          }
          if (code === "3" || up === "3" || up === "SAB" || up === "MAHIR") {
            return { level: "SAB", label: "3 (Mahir)" };
          }
          return null;
        };

        const activityPreviews: PullKokurikulerActivityPreview[] = [];
        const previewRows: PullKokurikulerPreviewRow[] = [];
        for (const act of pulled.activities) {
          const matchedProject = existingProjects.find((p) => norm(p.project_title) === norm(act.name));
          const existingMap = matchedProject ? existingAssessmentsByProject.get(matchedProject.id) : undefined;
          const existingNoteMap = matchedProject ? existingNotesByProject.get(matchedProject.id) : undefined;
          const actDimensions: PullKokurikulerActivityPreview["dimensions"] = [];
          const actDimIds: string[] = [];

          for (const d of act.dimensions) {
            const dNorm = norm(d.name);
            const foundDim =
              dims.find((x) => norm(x.dimension_name) === dNorm) ||
              dims.find((x) => norm(x.dimension_name).includes(dNorm) || dNorm.includes(norm(x.dimension_name))) ||
              dims[0];
            if (!foundDim) continue;
            if (!actDimIds.includes(foundDim.id)) actDimIds.push(foundDim.id);
            const subDimName = d.subdimension || foundDim.sub_element_name || "capaian pembelajaran";
            let filledCount = 0;
            for (const r of d.rows) {
              const mapped = normalizePulledScale(r.level, r.rawCode);
              const nn = normalizeNisn(r.nisn);
              const enrollmentId =
                (nn && byNisn.get(nn)) ||
                (r.nis && byNis.get(r.nis.trim())) ||
                byName.get(norm(r.studentName)) ||
                null;
              const existingLevel =
                enrollmentId && existingMap ? existingMap.get(`${enrollmentId}:${foundDim.id}`) ?? null : null;
              const existingNote =
                enrollmentId && existingNoteMap ? existingNoteMap.get(`${enrollmentId}:${foundDim.id}`) ?? null : null;
              const trimmedPulledDesc = lookupPulledDesc(r, enrollmentId);
              const hasEraporDesc = Boolean(trimmedPulledDesc);
              if (!mapped && !hasEraporDesc) continue;
              if (mapped) filledCount++;

              const fallbackLvl =
                existingLevel === "SB" || existingLevel === "BSH" || existingLevel === "SAB"
                  ? existingLevel
                  : "BSH";
              const effectiveLevel: "SB" | "BSH" | "SAB" = mapped
                ? mapped.level
                : inferLevelFromPulledDesc(trimmedPulledDesc, foundDim.dimension_name, fallbackLvl);
              const effectiveLabel = mapped
                ? mapped.label
                : effectiveLevel === "SB"
                ? "1 (Berkembang) · dari deskripsi"
                : effectiveLevel === "SAB"
                ? "3 (Mahir) · dari deskripsi"
                : "2 (Cakap) · dari deskripsi";

              const qualityPhrase =
                effectiveLevel === "SB" ? "cukup baik" : effectiveLevel === "SAB" ? "sangat baik" : "baik";
              const rawPhrase =
                effectiveLevel === "SB" ? "berkembang" : effectiveLevel === "SAB" ? "mahir" : "cakap";
              const processNote =
                trimmedPulledDesc ||
                `Pada semester ini, ananda menunjukkan capaian yang ${qualityPhrase} dalam penguatan profil lulusan, yang ditunjukkan melalui kegiatan kokurikuler ${act.name}.\nPada dimensi ${foundDim.dimension_name.toLowerCase()}, ananda ${rawPhrase} dalam subdimensi ${subDimName.toLowerCase()}.`;
              const existingTrimmedNote = (existingNote || "").trim();
              const noteNeedsFill = !existingTrimmedNote && Boolean(processNote.trim());
              const noteChanged = (hasEraporDesc && existingTrimmedNote !== trimmedPulledDesc) || noteNeedsFill;
              const levelChanged = mapped ? !existingLevel || existingLevel !== mapped.level : false;
              const shouldSelect =
                Boolean(enrollmentId) && (levelChanged || noteChanged || (!existingLevel && hasEraporDesc));
              previewRows.push({
                rowKey: `kok_${act.id}_${foundDim.id}_${previewRows.length}`,
                activityId: act.id,
                activityName: act.name,
                dimensionId: foundDim.id,
                dimensionName: foundDim.dimension_name,
                subdimensionName: subDimName,
                studentName: r.studentName,
                nisn: nn || r.nisn || "",
                nis: r.nis || "",
                studentEnrollmentId: enrollmentId,
                level: effectiveLevel,
                rawLabel: effectiveLabel,
                processNote,
                hasEraporDesc,
                fromDescOnly: !mapped,
                existingLevel,
                existingNote,
                selected: shouldSelect,
              });
            }
            actDimensions.push({
              eRaporId: d.id,
              eRaporName: d.name,
              subdimension: subDimName,
              wandroneDimId: foundDim.id,
              wandroneDimName: foundDim.dimension_name,
              filledCount,
              totalCount: d.rows.length,
            });
          }

          if (actDimIds.length === 0 && dims.length > 0) {
            actDimIds.push(dims[0].id);
          }
          const existingDimSet = new Set(matchedProject?.target_dimension_ids ?? []);
          const missingDimIds = matchedProject
            ? actDimIds.filter((id) => !existingDimSet.has(id))
            : actDimIds;
          activityPreviews.push({
            activityId: act.id,
            activityName: act.name,
            dimensions: actDimensions,
            targetDimIds: actDimIds,
            existingProjectId: matchedProject?.id ?? null,
            missingDimIds,
            selected: true,
          });
        }
        setPullKokurikulerMeta(pulled);
        setPullKokurikulerActivities(activityPreviews);
        setPullKokurikulerRows(previewRows);
        setPullAnalyzedKind("kokurikuler");
        const pulledDescCount = previewRows.filter((r) => r.hasEraporDesc).length;
        notifySyncOutcome({
          status: activityPreviews.length === 0 ? "warning" : "success",
          direction: "pull",
          title:
            previewRows.length === 0
              ? `Periksa Tarik Kokurikuler: ${activityPreviews.length} Kegiatan Siap Disinkronkan`
              : "Periksa Tarik Kokurikuler Berhasil",
          message: `Pratinjau siap: Terbaca ${activityPreviews.length} kegiatan kokurikuler sesuai e-Rapor SD Dapodik, ${previewRows.length} nilai capaian (Berkembang / Cakap / Mahir), dan ${pulledDescCount} catatan deskripsi dari Dapodik. Klik Langkah 4 untuk menyimpan seluruh kegiatan, nilai & deskripsinya ke WanDrone.`,
        });
      }
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "pull",
        title: "Gagal Membaca Data E-Raport Dapodik",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function handleApplyPullKokurikuler() {
    if (!activeClass || !academicYearId || !activeYear) return;
    const selectedActs = pullKokurikulerActivities.filter((a) => a.selected);
    const picked = pullKokurikulerRows.filter((r) => r.selected && r.studentEnrollmentId);
    if (selectedActs.length === 0 && picked.length === 0) {
      setBannerErr(
        "Pilih minimal 1 kegiatan kokurikuler atau nilai siswa untuk disinkronkan ke E-Raport WanDrone."
      );
      return;
    }
    if (
      !beginBusyAction(
        "apply_pull",
        `Menyinkronkan ${selectedActs.length} kegiatan kokurikuler & ${picked.length} nilai siswa ke E-Raport WanDrone...`
      )
    ) {
      return;
    }
    try {
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const [dims, existingProjects] = await Promise.all([
        api.listP5Dimensions(),
        api.listP5Projects(academicYearId, activeClass.grade_level_id),
      ]);
      const currentProjects = [...existingProjects];
      const byActivityName = new Map<string, PullKokurikulerPreviewRow[]>();
      for (const r of picked) {
        const list = byActivityName.get(r.activityName) ?? [];
        list.push(r);
        byActivityName.set(r.activityName, list);
      }

      // 1. Pastikan seluruh daftar kegiatan & dimensi kokurikuler sesuai e-Rapor Dapodik ada di WanDrone terlebih dahulu (meski sebagian nilai belum diisi)
      const createdActivityNames: string[] = [];
      const projectByNormName = new Map<string, P5Project>();
      for (const p of currentProjects) {
        projectByNormName.set(norm(p.project_title), p);
      }

      const actsToEnsure: {
        name: string;
        dimIds: string[];
      }[] = selectedActs.map((a) => ({
        name: a.activityName,
        dimIds: a.targetDimIds,
      }));
      for (const [actName, rows] of byActivityName.entries()) {
        if (!actsToEnsure.some((x) => norm(x.name) === norm(actName))) {
          actsToEnsure.push({
            name: actName,
            dimIds: Array.from(new Set(rows.map((r) => r.dimensionId))).filter(Boolean),
          });
        }
      }

      let syncedCatalogCount = 0;
      for (const act of actsToEnsure) {
        const key = norm(act.name);
        const dimIds = act.dimIds.length > 0 ? act.dimIds : dims[0] ? [dims[0].id] : [];
        let proj = projectByNormName.get(key);
        if (!proj) {
          proj = await api.createP5Project({
            academic_year_id: academicYearId,
            grade_level_id: activeClass.grade_level_id,
            project_title: act.name,
            theme_name: "Lingkungan Bersih dan Sehat",
            activity_form: "Pembelajaran Kolaboratif Lintas Disiplin Ilmu",
            description: `Ditarik dari e-Rapor SD Dapodik (${pullKokurikulerMeta?.className || activeClass.name})`,
            target_dimension_ids: dimIds,
          });
          currentProjects.push(proj);
          projectByNormName.set(key, proj);
          createdActivityNames.push(act.name);
          syncedCatalogCount++;
        } else {
          await api.syncP5ProjectTargets(proj.id, dimIds);
          syncedCatalogCount++;
        }
      }

      // 2. Simpan nilai capaian siswa untuk setiap kegiatan yang memiliki nilai terpilih
      const previousKokurikuler: NonNullable<RestorePointRecord["wandroneRollback"]>["previousKokurikuler"] = [];
      const diffItems: RestorePointRecord["diffItems"] = [];
      let totalSaved = 0;

      for (const [actName, rows] of byActivityName.entries()) {
        const proj = projectByNormName.get(norm(actName));
        if (!proj) continue;

        const existingRows = await api.listP5Assessments(activeClass.id, proj.id).catch(() => []);
        const existingMap = new Map(
          existingRows.map((e) => [`${e.student_enrollment_id}:${e.p5_dimension_id}`, e])
        );

        for (const r of rows) {
          const old = existingMap.get(`${r.studentEnrollmentId!}:${r.dimensionId}`);
          if (old?.has_saved_record) {
            previousKokurikuler.push({
              student_enrollment_id: r.studentEnrollmentId!,
              p5_project_id: proj.id,
              p5_dimension_id: r.dimensionId,
              achievement_level: old.achievement_level,
              process_note: old.process_note ?? null,
            });
          }
          diffItems.push({
            label: `${r.studentName} · ${r.dimensionName}`,
            sublabel: `${actName} · NISN ${r.nisn || "-"}`,
            beforeText: old?.has_saved_record ? old.achievement_level : "(Belum ada)",
            afterText: `${r.level} (${r.rawLabel})`,
          });
        }

        await api.saveP5Assessments(
          rows.map((r) => ({
            student_enrollment_id: r.studentEnrollmentId!,
            p5_project_id: proj.id,
            p5_dimension_id: r.dimensionId,
            achievement_level: r.level,
            process_note: r.processNote,
          }))
        );
        totalSaved += rows.length;
      }

      if (totalSaved > 0 || createdActivityNames.length > 0) {
        const catalogNote =
          createdActivityNames.length > 0
            ? `Menambahkan ${createdActivityNames.length} kegiatan kokurikuler (${createdActivityNames.join(", ")}).`
            : `Menyinkronkan ${syncedCatalogCount} daftar kegiatan kokurikuler.`;
        const pts = await appendRestorePoint({
          direction: "pull",
          dataType: "kokurikuler",
          title: `Tarik Kokurikuler (${syncedCatalogCount} kegiatan · ${totalSaved} nilai)`,
          summary: `${catalogNote} Menyimpan ${totalSaved} nilai kokurikuler (SB/BSH/SAB) dari E-Raport Dapodik ke E-Raport WanDrone.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear.year_label} Sem ${activeYear.semester}`,
          eraporOrigin: selectedTab?.origin || "-",
          canAutoRollback: previousKokurikuler.length > 0,
          rollbackLimitNote:
            previousKokurikuler.length > 0
              ? undefined
              : "Kegiatan/nilai kokurikuler baru ditambahkan ke E-Raport WanDrone.",
          diffItems:
            diffItems.length > 0
              ? diffItems
              : createdActivityNames.map((name) => ({
                  label: name,
                  sublabel: "Daftar Kegiatan Kokurikuler Lengkap",
                  beforeText: "(Belum ada)",
                  afterText: "Ditambahkan sesuai Dapodik",
                })),
          wandroneRollback: previousKokurikuler.length > 0 ? { previousKokurikuler } : undefined,
        });
        setRestorePoints(pts);
      }

      await loadWorkspaceData();
      onRefresh?.();
      setPullKokurikulerActivities([]);
      setPullKokurikulerRows([]);
      setPullAnalyzedKind(null);
      notifySyncOutcome({
        status: "success",
        direction: "pull",
        title: "Tarik Kokurikuler Berhasil",
        message: `${syncedCatalogCount} daftar kegiatan kokurikuler lengkap${
          createdActivityNames.length > 0 ? ` (${createdActivityNames.length} kegiatan baru dibuat)` : ""
        } dan ${totalSaved} baris nilai beserta catatan/deskripsi perkembangan siswa berhasil disinkronkan ke E-Raport WanDrone.${
          picked.some((r) => r.fromDescOnly)
            ? ` (${picked.filter((r) => r.fromDescOnly).length} baris disinkronkan langsung dari Deskripsi Kokurikuler e-Rapor.)`
            : ""
        }`,
      });
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "pull",
        title: "Tarik Kokurikuler Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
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
    if (pullRombelNeedsSelection) {
      setBannerErr(
        "Pilih dulu kelas/rombel yang sesuai di filter Langkah 3 sebelum menyimpan siswa."
      );
      return;
    }
    const actionable = pullScopedStudentRows.filter(
      (r) =>
        r.decision === "import_new" ||
        r.decision === "update_existing" ||
        (r.decision === "pair_manual" && Boolean(r.manualPairStudentId))
    );
    if (actionable.length === 0) {
      setBannerErr("Tidak ada baris siswa yang dipilih untuk disimpan.");
      return;
    }

    if (!beginBusyAction("apply_pull", `Menyimpan ${actionable.length} siswa...`)) return;
    setBannerErr(null);
    const addedStudentIds: string[] = [];
    const updatedStudents: ReturnType<typeof snapshotStudentForRestore>[] = [];
    const diffItems: RestorePointRecord["diffItems"] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < actionable.length; i++) {
        const row = actionable[i];
        setProgressText(`Menyimpan siswa ${i + 1}/${actionable.length}: ${row.incoming.full_name}`);

        let targetStudent: Student | undefined;
        if (row.decision === "update_existing" && row.matchedStudent) {
          targetStudent = row.matchedStudent;
        } else if (row.decision === "pair_manual" && row.manualPairStudentId) {
          targetStudent = students.find((s) => s.id === row.manualPairStudentId);
        }

        try {
          const fillEmptyOnly = Boolean(targetStudent) && pullStudentMode === "fill_empty";
          const pickField = (inc?: string | null, cur?: string | null): string | undefined =>
            fillEmptyOnly
              ? cur?.trim() || inc?.trim() || undefined
              : inc?.trim() || cur?.trim() || undefined;
          const resolvedName = fillEmptyOnly
            ? targetStudent?.full_name || row.incoming.full_name
            : row.incoming.full_name;
          const resolvedGender: "L" | "P" = fillEmptyOnly
            ? targetStudent?.gender || row.incoming.gender || "L"
            : row.incoming.gender ?? targetStudent?.gender ?? "L";

          const saved = await api.upsertStudent({
            id: targetStudent?.id,
            academic_year_id: academicYearId,
            class_group_id: activeClass.id,
            attendance_number: fillEmptyOnly
              ? targetStudent?.attendance_number ?? row.incoming.attendance_number ?? undefined
              : row.incoming.attendance_number ?? targetStudent?.attendance_number ?? undefined,
            nis: pickField(row.incoming.nis, targetStudent?.nis),
            nisn: pickField(row.incoming.nisn, targetStudent?.nisn),
            nik: pickField(row.incoming.nik, targetStudent?.nik),
            full_name: resolvedName,
            gender: resolvedGender,
            birth_place: pickField(row.incoming.birth_place, targetStudent?.birth_place),
            birth_date: pickField(row.incoming.birth_date, targetStudent?.birth_date),
            religion: pickField(row.incoming.religion, targetStudent?.religion),
            address: pickField(row.incoming.address, targetStudent?.address),
            father_name: pickField(row.incoming.father_name, targetStudent?.father_name),
            mother_name: pickField(row.incoming.mother_name, targetStudent?.mother_name),
            guardian_phone: pickField(row.incoming.guardian_phone, targetStudent?.guardian_phone),
          });
          if (targetStudent) {
            // Hanya catat rollback snapshot setelah upsert benar-benar sukses
            updatedStudents.push(snapshotStudentForRestore(targetStudent));
          } else {
            addedStudentIds.push(saved.id);
          }
          diffItems.push({
            label: resolvedName,
            sublabel: `NISN: ${pickField(row.incoming.nisn, targetStudent?.nisn) || "-"}`,
            beforeText: targetStudent
              ? `${targetStudent.full_name} (NISN: ${targetStudent.nisn || "-"})`
              : "(Belum ada di E-Raport WanDrone)",
            afterText: `${resolvedName} (NISN: ${pickField(row.incoming.nisn, targetStudent?.nisn) || "-"})`,
          });
        } catch (err) {
          errors.push(`${row.incoming.full_name}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      const savedCount = diffItems.length;
      if (savedCount > 0) {
        const nextPoints = await appendRestorePoint({
          direction: "pull",
          dataType: "siswa",
          title: `Tarik Data Siswa (${savedCount} siswa)`,
          summary: `${addedStudentIds.length} siswa baru ditambahkan, ${updatedStudents.length} data siswa diperbarui.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          eraporOrigin: selectedTab?.origin || "-",
          canAutoRollback: true,
          diffItems,
          wandroneRollback: {
            addedStudentIds,
            updatedStudents,
          },
        });
        setRestorePoints(nextPoints);
      }

      eraporTemplateCacheRef.current.clear();
      await loadWorkspaceData();
      onRefresh?.();
      if (savedCount === 0 && errors.length > 0) {
        notifySyncOutcome({
          status: "error",
          direction: "pull",
          title: "Tarik Data Siswa Gagal",
          message: `Gagal menyimpan seluruh data siswa (${errors.length} gagal): ${errors[0]}`,
          details: errors.slice(0, 10),
        });
      } else if (errors.length > 0) {
        setPullAnalyzedKind(null);
        notifySyncOutcome({
          status: "warning",
          direction: "pull",
          title: "Tarik Data Siswa Selesai Sebagian",
          message: `Selesai menarik data siswa: ${savedCount} tersimpan (titik pemulihan tercatat di Konsol Riwayat), ${errors.length} gagal (${errors[0]})`,
          details: errors.slice(0, 10),
        });
      } else {
        setPullAnalyzedKind(null);
        notifySyncOutcome({
          status: "success",
          direction: "pull",
          title: "Tarik Data Siswa Berhasil",
          message: `Selesai menarik data siswa: ${savedCount} tersimpan (titik pemulihan tercatat di Konsol Riwayat).`,
          details: [
            `${addedStudentIds.length} siswa baru ditambahkan`,
            `${updatedStudents.length} data siswa diperbarui`,
          ],
        });
      }
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "pull",
        title: "Tarik Data Siswa Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  function requestApplyPullTps() {
    const picked = pullTpItems.filter((t) => t.selected);
    if (picked.length === 0) {
      setBannerErr("Pilih minimal 1 TP untuk disimpan ke E-Raport WanDrone.");
      return;
    }
    const scopedExisting =
      pullTpSemFilter === "ALL"
        ? pullSubjectTps
        : pullSubjectTps.filter((t) => t.target_semester === pullTpSemFilter);
    if (pullTpMode === "replace" && scopedExisting.length > 0) {
      setConfirmPullTpReplaceOpen(true);
      return;
    }
    handleApplyPullTps();
  }

  async function handleApplyPullTps() {
    setConfirmPullTpReplaceOpen(false);
    if (!activeClass || !pullSubject || !activeYear) return;
    const picked = pullTpItems.filter((t) => t.selected);
    if (picked.length === 0) {
      setBannerErr("Pilih minimal 1 TP untuk disimpan ke E-Raport WanDrone.");
      return;
    }

    if (!beginBusyAction("apply_pull", `Menyimpan ${picked.length} TP ke E-Raport WanDrone...`)) {
      return;
    }
    try {
      const existingList = pullSubjectTps;
      const scopedToReplace =
        pullTpMode === "replace"
          ? pullTpSemFilter === "ALL"
            ? existingList
            : existingList.filter((t) => t.target_semester === pullTpSemFilter)
          : [];
      const deletedTps = scopedToReplace.map(snapshotTpForRestore);
      const remainingAfterDelete = existingList.filter(
        (t) => !scopedToReplace.some((d) => d.id === t.id)
      );

      // Validasi & saring kandidat sebelum menghapus TP lama agar tidak kehilangan data bila tidak ada item baru
      const existingNorms = new Set(
        remainingAfterDelete.map(
          (t) => `${t.target_semester}::${condenseForEraporTp(t.description).trim().toLowerCase()}`
        )
      );
      const filteredPicked =
        pullTpMode === "replace"
          ? picked
          : picked.filter((t) => {
              const sem = t.semester || activeYear.semester;
              const norm = condenseForEraporTp(t.text).trim().toLowerCase();
              return !existingNorms.has(`${sem}::${norm}`);
            });

      if (filteredPicked.length === 0) {
        setPullAnalyzedKind(null);
        notifySyncOutcome({
          status: "success",
          direction: "pull",
          title: "TP Sudah Sinkron",
          message: `Semua TP yang dipilih sudah ada di ${pullSubject.name}.`,
        });
        return;
      }

      const maxExistingNum = remainingAfterDelete.reduce((max, t) => {
        const m = t.tp_code.match(/(\d+)\s*$/);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 0);
      const startIdx = maxExistingNum;
      const newTpPayloads = filteredPicked.map((t, idx) => ({
        academic_year_id: academicYearId,
        subject_id: pullSubject.id,
        grade_level_id: activeClass.grade_level_id,
        tp_code: `TP.${startIdx + idx + 1}`,
        description: condenseForEraporTp(t.text),
        target_semester: t.semester || activeYear.semester,
      }));

      // Mode add_new: cukup upsert langsung tanpa delete; mode replace: siapkan kompensasi bila insert gagal
      if (scopedToReplace.length > 0) {
        for (const oldTp of scopedToReplace) {
          await api.deleteTujuanPembelajaran(oldTp.id);
        }
      }

      let inserted: TujuanPembelajaran[] = [];
      try {
        inserted = await api.batchUpsertTujuanPembelajaran(newTpPayloads);
      } catch (insertErr) {
        if (deletedTps.length > 0) {
          // Pulihkan TP lama secara darurat agar tidak hilang permanen bila penulisan TP baru gagal
          await api
            .batchUpsertTujuanPembelajaran(
              deletedTps.map((tp) => ({
                academic_year_id: tp.academic_year_id || academicYearId,
                subject_id: tp.subject_id || pullSubject.id,
                grade_level_id: tp.grade_level_id,
                cp_id: tp.cp_id ?? undefined,
                tp_code: tp.tp_code,
                description: tp.description,
                target_semester: tp.target_semester,
              }))
            )
            .catch(() => null);
        }
        throw insertErr;
      }

      const nextPoints = await appendRestorePoint({
        direction: "pull",
        dataType: "tp",
        title: `Tarik TP ${pullSubject.name} (${inserted.length} TP)`,
        summary:
          deletedTps.length > 0
            ? `Mengganti ${deletedTps.length} TP lama dengan ${inserted.length} TP dari E-Raport Dapodik.`
            : `Menambahkan ${inserted.length} TP dari E-Raport Dapodik ke E-Raport WanDrone.`,
        classId: activeClass.id,
        className: activeClass.name,
        academicYearId,
        academicYearLabel: `${activeYear.year_label} Sem ${activeYear.semester}`,
        subjectId: pullSubject.id,
        subjectName: pullSubject.name,
        eraporOrigin: selectedTab?.origin || "-",
        canAutoRollback: true,
        diffItems: inserted.map((tp) => ({
          label: tp.tp_code,
          beforeText: deletedTps.length > 0 ? "(Mengganti daftar TP lama)" : "(Belum ada)",
          afterText: tp.description,
        })),
        wandroneRollback: {
          addedTpIds: inserted.map((tp) => tp.id),
          deletedTps: deletedTps.length > 0 ? deletedTps : undefined,
        },
      });
      setRestorePoints(nextPoints);

      await loadWorkspaceData();
      onRefresh?.();
      setPullAnalyzedKind(null);
      notifySyncOutcome({
        status: "success",
        direction: "pull",
        title: `Tarik TP ${pullSubject.name} Berhasil`,
        message: `${inserted.length} TP dari E-Raport Dapodik berhasil disimpan ke ${pullSubject.name} (titik pemulihan tercatat).`,
      });
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "pull",
        title: `Tarik TP ${pullSubject.name} Gagal`,
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }


  async function handleApplyPullGradesFromErapor() {
    if (!pullSubject || !academicYearId || !activeClass) return;
    const rowsWithEraporScore = pullGradeRows.filter(
      (r) => isPullGradeEligible(r) && pullSelectedGradeKeys.has(String(r.rowIndex))
    );
    if (rowsWithEraporScore.length === 0) {
      setBannerErr("Tidak ada nilai terpilih dari E-Raport Dapodik untuk disimpan.");
      return;
    }

    if (
      !beginBusyAction(
        "apply_pull",
        `Menyimpan ${rowsWithEraporScore.length} nilai dari E-Raport Dapodik ke E-Raport WanDrone...`
      )
    ) {
      return;
    }
    try {
      const [freshGradesBeforeSave, freshAllTps] = await Promise.all([
        api.listSubjectGrades(
          academicYearId,
          activeClass.id,
          pullSubject.id,
          "AKHIR_SEMESTER"
        ),
        api.listTujuanPembelajaran(academicYearId),
      ]);
      const gradeMap = new Map(
        (freshGradesBeforeSave.length > 0 ? freshGradesBeforeSave : pullSubjectGradeRows).map((g) => [
          g.student_enrollment_id,
          g,
        ])
      );
      const freshSubjTpsAllSem = freshAllTps.filter(
        (t) => t.subject_id === pullSubject.id && t.grade_level_id === activeClass.grade_level_id
      );
      const activeSem = activeYear?.semester;
      // Hanya cocokkan ke TP semester aktif karena Input Nilai Akhir Semester memfilter TP per target_semester.
      const scopedSubjTps = activeSem
        ? freshSubjTpsAllSem.filter((t) => t.target_semester === activeSem)
        : [...freshSubjTpsAllSem];
      const effectiveTps: TujuanPembelajaran[] = [...scopedSubjTps];
      let autoAddedTpCount = 0;
      const colToTp = new Map<number, TujuanPembelajaran>();

      const getEffectiveRowTrStatuses = (r: PushGradeDiffRow) =>
        pullTrRowOverrides[r.rowIndex] ?? r.eraporTpStatuses;

      // Bila T/R disertakan, selesaikan pemetaan manual/otomatis & buat TP yang belum ada di semester aktif agar centang T & R tersimpan.
      if (pullIncludeTr && (pullParsedTemplate?.tpColumns.length ?? 0) > 0) {
        const tpColumns = pullParsedTemplate!.tpColumns;
        const byId = new Map(effectiveTps.map((t) => [t.id, t]));
        const skippedCols = new Set<number>();
        const usedTpIds = new Set<string>();

        for (const col of tpColumns) {
          const ov = pullTpColTargetOverrides[col.colIndex];
          if (ov === "__SKIP__") {
            skippedCols.add(col.colIndex);
          } else if (ov && ov !== "__AUTO__" && byId.has(ov) && !usedTpIds.has(ov)) {
            const hit = byId.get(ov)!;
            colToTp.set(col.colIndex, hit);
            usedTpIds.add(hit.id);
          }
        }

        const remainingCols = tpColumns.filter((c) => !skippedCols.has(c.colIndex) && !colToTp.has(c.colIndex));
        const remainingTps = effectiveTps.filter((t) => !usedTpIds.has(t.id));
        const autoMap = mapEraporTpColumnsToWandroneTps(remainingCols, remainingTps);
        for (const [colIdx, tp] of autoMap.entries()) {
          colToTp.set(colIdx, tp);
          usedTpIds.add(tp.id);
        }

        const activeUnmappedCols = tpColumns.filter((col) => {
          if (skippedCols.has(col.colIndex) || colToTp.has(col.colIndex)) return false;
          return rowsWithEraporScore.some((r) => {
            const flag = getEffectiveRowTrStatuses(r)[col.colIndex];
            return flag === "T" || flag === "R";
          });
        });

        if (activeUnmappedCols.length > 0) {
          const usedCodes = new Set(freshSubjTpsAllSem.map((t) => t.tp_code.trim().toUpperCase()));
          let nextNum =
            freshSubjTpsAllSem.reduce((max, t) => {
              const m = t.tp_code.match(/(\d+)\s*$/);
              return m ? Math.max(max, Number(m[1])) : max;
            }, 0) + 1;
          const newTpPayloads = activeUnmappedCols.map((col, idx) => {
            const rawCode = (col.tpCode || "").trim();
            let chosenCode = rawCode;
            if (!chosenCode || usedCodes.has(chosenCode.toUpperCase())) {
              while (
                usedCodes.has(`TP.${nextNum}`.toUpperCase()) ||
                usedCodes.has(`TP${nextNum}`.toUpperCase())
              ) {
                nextNum += 1;
              }
              chosenCode = `TP.${nextNum}`;
              nextNum += 1;
            }
            usedCodes.add(chosenCode.toUpperCase());
            const cleanText = (col.tpText || "").trim();
            const isFallbackLabel = !cleanText || /^tp\s*\d+\s*\(input web/i.test(cleanText);
            return {
              academic_year_id: academicYearId,
              subject_id: pullSubject.id,
              grade_level_id: activeClass.grade_level_id,
              tp_code: chosenCode,
              description: condenseForEraporTp(
                isFallbackLabel ? `${pullSubject.name} — TP ${idx + 1} (E-Raport Dapodik)` : cleanText
              ),
              target_semester: activeSem ?? 1,
            };
          });
          const insertedTps = await api.batchUpsertTujuanPembelajaran(newTpPayloads);
          effectiveTps.push(...insertedTps);
          autoAddedTpCount = insertedTps.length;
          activeUnmappedCols.forEach((col, idx) => {
            const created = insertedTps[idx];
            if (created) {
              colToTp.set(col.colIndex, created);
            }
          });
        }
      }

      const previousGrades = rowsWithEraporScore.map((r) => {
        const prev = gradeMap.get(r.studentEnrollmentId!);
        return prev
          ? snapshotGradeForRestore(prev)
          : {
              student_enrollment_id: r.studentEnrollmentId!,
              student_name: r.studentName,
              final_score: null,
              highest_tp_id: null,
              lowest_tp_id: null,
              optimal_tp_ids: [],
              improvement_tp_ids: [],
              highest_description: null,
              lowest_description: null,
              final_description: null,
              is_manual_override: false,
            };
      });

      let totalTPulled = 0;
      let totalRPulled = 0;

      await api.saveSubjectGrades(
        academicYearId,
        pullSubject.id,
        "AKHIR_SEMESTER",
        rowsWithEraporScore.map((r) => {
          const prev = gradeMap.get(r.studentEnrollmentId!);
          const targetScore =
            pullNilaiMode === "overwrite"
              ? r.eraporScore ?? prev?.final_score ?? null
              : prev?.final_score ?? r.eraporScore ?? null;
          const rowTrStatuses = getEffectiveRowTrStatuses(r);
          const optimalTpIds: string[] = [];
          const improvementTpIds: string[] = [];
          if (pullIncludeTr) {
            for (const col of pullParsedTemplate?.tpColumns ?? []) {
              const mappedTp = colToTp.get(col.colIndex);
              if (!mappedTp) continue;
              const flag = rowTrStatuses[col.colIndex];
              if (flag === "T" && !optimalTpIds.includes(mappedTp.id)) {
                optimalTpIds.push(mappedTp.id);
              } else if (
                flag === "R" &&
                targetScore !== 100 &&
                !optimalTpIds.includes(mappedTp.id) &&
                !improvementTpIds.includes(mappedTp.id)
              ) {
                improvementTpIds.push(mappedTp.id);
              }
            }
          } else {
            optimalTpIds.push(...(prev?.optimal_tp_ids ?? []));
            if (targetScore !== 100) {
              improvementTpIds.push(...(prev?.improvement_tp_ids ?? []));
            }
          }
          totalTPulled += optimalTpIds.length;
          totalRPulled += targetScore === 100 ? 0 : improvementTpIds.length;
          const hasPulledTr = optimalTpIds.length > 0 || (targetScore !== 100 && improvementTpIds.length > 0);
          return {
            student_enrollment_id: r.studentEnrollmentId!,
            final_score: targetScore,
            highest_tp_id: optimalTpIds[0] ?? null,
            lowest_tp_id: targetScore === 100 ? null : improvementTpIds[0] ?? null,
            optimal_tp_ids: optimalTpIds,
            improvement_tp_ids: targetScore === 100 ? [] : improvementTpIds,
            highest_description: prev?.highest_description ?? null,
            lowest_description: prev?.lowest_description ?? null,
            final_description: prev?.final_description ?? null,
            is_manual_override: pullIncludeTr && hasPulledTr ? false : (prev?.is_manual_override ?? false),
          };
        })
      );

      const nextPoints = await appendRestorePoint({
        direction: "pull",
        dataType: "nilai",
        title: `Tarik Nilai ${pullSubject.name} (${rowsWithEraporScore.length} siswa)`,
        summary: `Menarik ${rowsWithEraporScore.length} nilai (${totalTPulled} T, ${totalRPulled} R) dari E-Raport Dapodik ke E-Raport WanDrone.${
          autoAddedTpCount > 0 ? ` ${autoAddedTpCount} TP baru otomatis disinkronkan.` : ""
        }`,
        classId: activeClass.id,
        className: activeClass.name,
        academicYearId,
        academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
        subjectId: pullSubject.id,
        subjectName: pullSubject.name,
        eraporOrigin: selectedTab?.origin || "-",
        canAutoRollback: true,
        diffItems: rowsWithEraporScore.map((r) => {
          const prev = gradeMap.get(r.studentEnrollmentId!);
          return {
            label: r.studentName,
            sublabel: `NISN: ${r.nisn || "-"}`,
            beforeText:
              prev?.final_score !== null && prev?.final_score !== undefined
                ? `${prev.final_score}${r.wandroneTpSummary !== "-" ? ` (${r.wandroneTpSummary})` : ""}`
                : "(Kosong)",
            afterText: `${r.eraporScore ?? prev?.final_score ?? "-"}${
              pullIncludeTr && r.eraporTpSummary !== "-" ? ` (${r.eraporTpSummary})` : ""
            }`,
          };
        }),
        wandroneRollback: {
          previousGrades,
        },
      });
      setRestorePoints(nextPoints);

      if (autoAddedTpCount > 0) {
        await loadWorkspaceData();
      } else {
        setAllTps(freshAllTps);
      }
      const freshGrades = await api.listSubjectGrades(
        academicYearId,
        activeClass.id,
        pullSubject.id,
        "AKHIR_SEMESTER"
      );
      setPullSubjectGradeRows(freshGrades);
      setPullAnalyzedKind(null);
      setPullTpColTargetOverrides({});
      setPullTrRowOverrides({});
      onRefresh?.();
      const expectedTrRows = pullIncludeTr
        ? rowsWithEraporScore.filter((r) => {
            const trMap = getEffectiveRowTrStatuses(r);
            return Object.values(trMap).some((v) => v === "T" || v === "R");
          }).length
        : 0;
      const trMappingIncomplete = expectedTrRows > 0 && totalTPulled === 0 && totalRPulled === 0;
      notifySyncOutcome({
        status: trMappingIncomplete ? "warning" : "success",
        direction: "pull",
        title: trMappingIncomplete
          ? `Nilai ${pullSubject.name} Tersimpan, T/R Belum Terpetakan`
          : `Tarik Nilai ${pullSubject.name} Berhasil`,
        message: `${rowsWithEraporScore.length} nilai (${totalTPulled} T, ${totalRPulled} R) dari E-Raport Dapodik berhasil ditarik ke E-Raport WanDrone (${pullSubject.name}).${
          autoAddedTpCount > 0
            ? ` ${autoAddedTpCount} TP baru yang belum ada ikut ditambahkan ke Semester ${activeSem ?? 1} agar penanda T/R tersimpan lengkap.`
            : ""
        }${
          trMappingIncomplete
            ? ` Peringatan: ${expectedTrRows} siswa di Dapodik memiliki penanda T/R, namun belum ada TP semester aktif yang cocok. Jalankan "Tarik TP" atau pastikan redaksi TP Dapodik terbaca lalu klik Periksa & Tarik Nilai ulang.`
            : ""
        }`,
      });
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "pull",
        title: `Tarik Nilai ${pullSubject.name} Gagal`,
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function handleApplyPullEkskul() {
    if (!activeClass || !academicYearId) return;
    const candidates = pullEkskulItems.filter(
      (r) =>
        pullSelectedEkskulRowIdxs.has(r.rowIndex) &&
        Boolean((r.eraporPredicate || "").trim() || (r.eraporDescription || "").trim())
    );
    if (candidates.length === 0) {
      setBannerErr("Tidak ada data ekstrakurikuler terpilih untuk disimpan.");
      return;
    }

    if (!beginBusyAction("apply_pull", `Menyimpan ${candidates.length} data ekstrakurikuler ke E-Raport WanDrone...`)) {
      return;
    }
    try {
      const existingEks = await api.listExtracurriculars();
      const eksByNormalized = [...existingEks];
      const stuByNisn = new Map<string, Student>();
      const nameCounts = new Map<string, number>();
      for (const s of students) {
        const nNisn = normalizeNisn(s.nisn);
        if (nNisn) stuByNisn.set(nNisn, s);
        const nName = normalizeStudentName(s.full_name);
        if (nName) nameCounts.set(nName, (nameCounts.get(nName) ?? 0) + 1);
      }
      const stuByUniqueName = new Map<string, Student>();
      for (const s of students) {
        const nName = normalizeStudentName(s.full_name);
        if (nName && nameCounts.get(nName) === 1) stuByUniqueName.set(nName, s);
      }

      const diffItems: RestorePointRecord["diffItems"] = [];
      const previousEkskuls: NonNullable<RestorePointRecord["wandroneRollback"]>["previousEkskuls"] = [];
      let saved = 0;
      for (const row of candidates) {
        const nNisn = normalizeNisn(row.nisn);
        const nName = normalizeStudentName(row.studentName);
        const stu =
          (nNisn ? stuByNisn.get(nNisn) : undefined) ||
          (nName ? stuByUniqueName.get(nName) : undefined);
        if (!stu?.enrollment_id) continue;

        let eksRec = eksByNormalized.find((e) => matchEkskulName(e.name, row.ekskulName));
        if (!eksRec && row.ekskulName && row.ekskulName !== "-") {
          eksRec = await api.createExtracurricular(row.ekskulName.trim());
          eksByNormalized.push(eksRec);
        }
        if (!eksRec) continue;

        const existingRow = ekskulRows.find(
          (e) =>
            e.student_enrollment_id === stu.enrollment_id &&
            (e.extracurricular_id === eksRec!.id || matchEkskulName(e.extracurricular_name, eksRec!.name))
        );
        if (pullEkskulMode === "fill_empty" && existingRow) continue;

        const normalizedPredicate = normalizeEkskulPredicate(row.eraporPredicate) || "Baik";
        if (existingRow) {
          previousEkskuls.push({
            id: existingRow.id || undefined,
            student_enrollment_id: existingRow.student_enrollment_id,
            extracurricular_id: existingRow.extracurricular_id,
            predicate: existingRow.predicate,
            description: existingRow.description ?? null,
          });
        }
        await api.saveStudentExtracurricular({
          student_enrollment_id: stu.enrollment_id,
          extracurricular_id: eksRec.id,
          predicate: normalizedPredicate,
          description: row.eraporDescription?.trim() || undefined,
        });
        diffItems.push({
          label: `${stu.full_name} · ${eksRec.name}`,
          sublabel: `NISN: ${stu.nisn || "-"}`,
          beforeText: existingRow
            ? `${existingRow.predicate}${existingRow.description ? ` — ${existingRow.description}` : ""}`
            : "(Belum ada)",
          afterText: `${normalizedPredicate}${row.eraporDescription?.trim() ? ` — ${row.eraporDescription.trim()}` : ""}`,
        });
        saved++;
      }

      if (saved > 0) {
        const pts = await appendRestorePoint({
          direction: "pull",
          dataType: "ekskul",
          title: `Tarik Ekstrakurikuler (${saved} baris)`,
          summary: `Menyimpan ${saved} data ekstrakurikuler dari E-Raport Dapodik ke E-Raport WanDrone.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          eraporOrigin: selectedTab?.origin || "-",
          canAutoRollback: previousEkskuls.length > 0,
          rollbackLimitNote:
            previousEkskuls.length > 0
              ? undefined
              : "Data ekstrakurikuler baru ditambahkan dan dapat dikelola kembali lewat menu Ekstrakurikuler.",
          diffItems,
          wandroneRollback: previousEkskuls.length > 0 ? { previousEkskuls } : undefined,
        });
        setRestorePoints(pts);
      }

      await loadWorkspaceData();
      onRefresh?.();
      setPullAnalyzedKind(null);
      notifySyncOutcome({
        status: "success",
        direction: "pull",
        title: "Tarik Ekstrakurikuler Berhasil",
        message: `${saved} data ekstrakurikuler dari E-Raport Dapodik berhasil disimpan ke E-Raport WanDrone.`,
      });
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "pull",
        title: "Tarik Ekstrakurikuler Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function handleApplyPullAbsensi() {
    if (!activeClass || !academicYearId) return;
    const candidates = pullAttendanceRows.filter(
      (r) => isPullAbsensiEligible(r) && pullSelectedAbsensiKeys.has(r.rowKey)
    );
    if (candidates.length === 0) {
      setBannerErr("Tidak ada data kehadiran/catatan terpilih yang perlu disimpan.");
      return;
    }

    if (!beginBusyAction("apply_pull", `Menyimpan ${candidates.length} baris kehadiran/catatan ke E-Raport WanDrone...`)) {
      return;
    }
    try {
      const freshAttRows = await api.listAttendanceAndNotes(activeClass.id, "AKHIR_SEMESTER").catch(() => attRows);
      const prevMap = new Map(freshAttRows.map((a) => [a.student_enrollment_id, a]));
      const previousAttendance = candidates.map((r) => {
        const old = prevMap.get(r.studentEnrollmentId);
        return {
          student_enrollment_id: r.studentEnrollmentId,
          student_name: r.studentName,
          sick_days: old?.sick_days ?? 0,
          permission_days: old?.permission_days ?? 0,
          absent_days: old?.absent_days ?? 0,
          teacher_note: old?.teacher_note ?? null,
          promotion_status: old?.promotion_status ?? null,
          next_grade_label: old?.next_grade_label ?? null,
        };
      });

      await api.saveAttendanceAndNotes(
        academicYearId,
        "AKHIR_SEMESTER",
        candidates.map((r) => {
          const old = prevMap.get(r.studentEnrollmentId);
          return {
            student_enrollment_id: r.studentEnrollmentId,
            sick_days: r.eraporSick ?? r.wandroneSick,
            permission_days: r.eraporPermission ?? r.wandronePermission,
            absent_days: r.eraporAbsent ?? r.wandroneAbsent,
            teacher_note: r.eraporNote ?? r.wandroneNote,
            promotion_status: old?.promotion_status ?? null,
            next_grade_label: old?.next_grade_label ?? null,
          };
        })
      );

      const pts = await appendRestorePoint({
        direction: "pull",
        dataType: "absensi",
        title: `Tarik Kehadiran & Catatan (${candidates.length} siswa)`,
        summary: `Menyimpan ${candidates.length} data kehadiran & catatan dari E-Raport Dapodik ke E-Raport WanDrone (status kenaikan kelas tetap utuh).`,
        classId: activeClass.id,
        className: activeClass.name,
        academicYearId,
        academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
        eraporOrigin: selectedTab?.origin || "-",
        canAutoRollback: true,
        diffItems: candidates.map((r) => ({
          label: r.studentName,
          sublabel: `NISN: ${r.nisn || "-"}`,
          beforeText: `S/I/A ${r.wandroneSick}/${r.wandronePermission}/${r.wandroneAbsent}`,
          afterText: `S/I/A ${r.eraporSick ?? r.wandroneSick}/${r.eraporPermission ?? r.wandronePermission}/${r.eraporAbsent ?? r.wandroneAbsent}`,
        })),
        wandroneRollback: { previousAttendance },
      });
      setRestorePoints(pts);

      await loadWorkspaceData();
      onRefresh?.();
      setPullAnalyzedKind(null);
      notifySyncOutcome({
        status: "success",
        direction: "pull",
        title: "Tarik Kehadiran & Catatan Berhasil",
        message: `${candidates.length} data kehadiran & catatan berhasil ditarik ke E-Raport WanDrone (titik pemulihan tercatat).`,
      });
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "pull",
        title: "Tarik Kehadiran & Catatan Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function runFullSyncAudit() {
    if (!activeClass || !academicYearId) return;
    setBannerErr(null);
    setBannerMsg(null);
    if (!preflight.canOperate) {
      notifySyncOutcome({
        status: "warning",
        direction: "sync",
        title: "Pemeriksaan Menyeluruh Belum Siap",
        message: preflight.hardBlocks[0] || "Prasyarat kesiapan Tab E-Raport Dapodik belum terpenuhi.",
      });
      return;
    }

    setAuditBusy(true);
    setProgressText("Memeriksa kesesuaian seluruh data antara E-Raport WanDrone dan Tab E-Raport Dapodik...");
    try {
      const freshTab = await assertTabSessionFresh();
      const sections: SyncAuditSection[] = [];

      // 1. Peserta Didik
      let stuIncoming: IncomingEraporStudent[] = [];
      if (siteMap?.pages.siswa && siteMap.pages.siswa.tableRows.length > 0) {
        stuIncoming = parseStudentsFromHtmlTable(
          siteMap.pages.siswa.tableHeaders,
          siteMap.pages.siswa.tableRows
        );
      } else if (freshTab.detectedRoutes.siswa) {
        const fetched = await fetchTabResource(freshTab.tabId, freshTab.detectedRoutes.siswa.url, "text");
        if (fetched.ok && fetched.text) {
          const pickedTbl = extractMatchingTableFromHtmlDoc(fetched.text, "siswa");
          if (pickedTbl.rows.length > 0) {
            stuIncoming = parseStudentsFromHtmlTable(pickedTbl.headers, pickedTbl.rows);
          }
        }
      }
      const siswaCandidates = collectCandidateRouteUrls("siswa", freshTab, siteMap);
      if (stuIncoming.length === 0 && siswaCandidates.length > 0) {
        const shadowStu = await shadowSyncExtract({
          tabId: freshTab.tabId,
          targetUrl: siswaCandidates[0],
          candidateUrls: siswaCandidates,
          stopCriteria: "rows",
          preferredKind: "siswa",
          className: activeClass.name,
          useActiveTab: !useShadowTab,
        }).catch(() => null);
        if (shadowStu?.ok && shadowStu.rows.length > 0) {
          stuIncoming = parseStudentsFromHtmlTable(shadowStu.headers, shadowStu.rows);
        }
      }
      if (stuIncoming.length === 0) {
        sections.push({
          key: "siswa",
          title: "Peserta Didik",
          status: "unscanned",
          matchedCount: 0,
          diffCount: 0,
          note: "Tabel siswa belum terbaca otomatis. Buka menu Data Siswa di Tab E-Raport Dapodik lalu pindai ulang.",
          diffs: [],
        });
      } else {
        const ana = analyzePullStudents(stuIncoming, students);
        const diffs: SyncAuditDiffItem[] = [];
        ana.rows.forEach((r) => {
          if (r.matchKind === "NEW_IN_ERAPOR") {
            diffs.push({
              id: `aud-stu-new-${r.rowKey}`,
              label: r.incoming.full_name,
              wandroneValue: "(Belum terdaftar)",
              eraporValue: `NISN ${r.incoming.nisn || "-"} · ${r.incoming.gender || "-"}`,
              note: "Siswa sudah ada di E-Raport Dapodik, belum ada di E-Raport WanDrone.",
              fixKind: "pull_siswa",
            });
          } else if (r.hasConflictDiff || r.matchKind === "AMBIGUOUS") {
            diffs.push({
              id: `aud-stu-diff-${r.rowKey}`,
              label: r.incoming.full_name,
              wandroneValue: r.matchedStudent ? `${r.matchedStudent.full_name} (${r.matchedStudent.nisn || "-"})` : "(Mirip)",
              eraporValue: `${r.incoming.full_name} (${r.incoming.nisn || "-"})`,
              note: r.conflictNote || "Ada perbedaan biodata.",
              fixKind: "pull_siswa",
            });
          }
        });
        ana.onlyInWandrone.forEach((s) => {
          diffs.push({
            id: `aud-stu-w-${s.id}`,
            label: s.full_name,
            wandroneValue: `Terdaftar di E-Raport WanDrone (${s.nisn || "-"})`,
            eraporValue: "(Tidak ditemukan di tabel E-Raport Dapodik)",
            note: "Siswa tidak tercantum di tabel E-Raport Dapodik kelas ini.",
            fixKind: "pull_siswa",
          });
        });
        sections.push({
          key: "siswa",
          title: "Peserta Didik",
          status: diffs.length === 0 ? "synced" : "diff",
          matchedCount: ana.rows.filter((r) => r.matchedStudent && !r.hasConflictDiff).length,
          diffCount: diffs.length,
          note:
            diffs.length === 0
              ? `Semua ${stuIncoming.length} peserta didik sudah cocok.`
              : `Ditemukan ${diffs.length} perbedaan data peserta didik.`,
          diffs,
        });
      }

      // 2. Tujuan Pembelajaran (TP) seluruh mapel (batch 1 tab bayangan, filter semester aktif)
      const tpDiffs: SyncAuditDiffItem[] = [];
      let tpMatchedTotal = 0;
      let tpScannedSubjects = 0;
      const tpBatchUrl =
        siteMap?.routeUrls?.tp ||
        freshTab.detectedRoutes.tp?.url ||
        collectCandidateRouteUrls("tp", freshTab, siteMap)[0] ||
        "";
      const tpBatchBySubject = new Map<string, { text: string; semester?: number }[]>();
      if (tpBatchUrl && subjects.length > 0) {
        setProgressText(`Memindai TP seluruh ${subjects.length} mapel lewat 1 Tab Bayangan...`);
        const batchTpRes = await shadowBatchExtractNilai({
          tabId: freshTab.tabId,
          pageUrl: tpBatchUrl,
          preferredKind: "tp",
          stopCriteria: "rows",
          className: activeClass.name,
          subjects: subjects.map((s) => ({
            id: s.id,
            name: s.name,
            code: s.code || "",
            dapodikCode: inferDapodikSubjectCode(s) || "",
          })),
          useActiveTab: !useShadowTab,
        }).catch(() => null);
        if (batchTpRes?.sessionExpired) {
          throw new Error(batchTpRes.error || "Sesi login guru di E-Raport Dapodik habis.");
        }
        if (batchTpRes?.ok && Array.isArray(batchTpRes.items)) {
          const subjById = new Map(subjects.map((s) => [s.id, s]));
          for (const item of batchTpRes.items) {
            const subjObj = subjById.get(item.subjectId);
            if (!subjObj || !item.result?.ok) continue;
            if ((item.result.tpWebRows?.length || 0) > 0) {
              tpBatchBySubject.set(
                subjObj.id,
                item.result.tpWebRows!.map((r) => ({ text: r.text, semester: r.semester }))
              );
            } else if ((item.result.rows?.length || 0) > 0) {
              tpBatchBySubject.set(
                subjObj.id,
                parseTpsFromHtmlTable(item.result.headers, item.result.rows, subjObj)
              );
            }
          }
        }
      }

      for (let i = 0; i < subjects.length; i++) {
        const s = subjects[i];
        const wTps = allTps.filter(
          (t) =>
            t.subject_id === s.id &&
            t.grade_level_id === activeClass.grade_level_id &&
            (!activeYear || t.target_semester === activeYear.semester)
        );
        let eraporTpsForSubj = tpBatchBySubject.get(s.id);
        if (!eraporTpsForSubj && (s.id === (selectedSubject?.id || pullSubject?.id) || !tpBatchUrl)) {
          const singleRes = await loadEraporTpsForSubject({
            tab: freshTab,
            targetSubj: s,
            strictMismatchError: false,
          }).catch(() => ({ tps: [] }));
          if (singleRes.tps.length > 0) eraporTpsForSubj = singleRes.tps;
        }
        if (!eraporTpsForSubj || eraporTpsForSubj.length === 0) continue;
        tpScannedSubjects++;
        const tpAna = analyzePushTps(
          eraporTpsForSubj.map((t) => t.text),
          wTps
        );
        for (const d of tpAna) {
          if (d.category === "SAME") {
            tpMatchedTotal++;
          } else {
            tpDiffs.push({
              id: `aud-tp-${s.id}-${d.tpId}`,
              label: `${s.short_name || s.code} · ${d.tpCode}`,
              wandroneValue: d.condensedText,
              eraporValue: d.existingEraporMatch || "(Belum ada di E-Raport Dapodik)",
              note:
                d.category === "READY_NEW"
                  ? "TP belum dikirim ke E-Raport Dapodik."
                  : "Rumusan TP mirip namun sedikit berbeda.",
              fixKind: "push_tp",
              subjectId: s.id,
            });
          }
        }
      }

      sections.push({
        key: "tp",
        title: `Tujuan Pembelajaran (${tpScannedSubjects}/${subjects.length} Mapel Terpindai)`,
        status: tpScannedSubjects === 0 ? "unscanned" : tpDiffs.length === 0 ? "synced" : "diff",
        matchedCount: tpMatchedTotal,
        diffCount: tpDiffs.length,
        note:
          tpScannedSubjects === 0
            ? "Tabel TP belum terbaca di Tab E-Raport Dapodik."
            : tpDiffs.length === 0
            ? `Semua TP semester aktif pada ${tpScannedSubjects} mapel sudah sama.`
            : `Ditemukan ${tpDiffs.length} TP berbeda di ${tpScannedSubjects} mapel.`,
        diffs: tpDiffs,
      });

      // 3. Nilai & T/R seluruh Mapel via 1 Tab Bayangan yang dipakai ulang (+ fallback per mapel)
      const nilaiDiffs: SyncAuditDiffItem[] = [];
      let nilaiMatchedTotal = 0;
      let nilaiScannedSubjects = 0;
      const nilaiBatchUrl =
        siteMap?.routeUrls?.nilai ||
        freshTab.detectedRoutes.nilai?.url ||
        collectCandidateRouteUrls("nilai", freshTab, siteMap)[0] ||
        "";
      const batchNilaiMap = new Map<string, NonNullable<Awaited<ReturnType<typeof shadowBatchExtractNilai>>["items"]>[number]["result"]>();
      if (nilaiBatchUrl && subjects.length > 0) {
        setProgressText(`Memindai Nilai & T/R seluruh ${subjects.length} mapel lewat 1 Tab Bayangan...`);
        const batchNilaiRes = await shadowBatchExtractNilai({
          tabId: freshTab.tabId,
          pageUrl: nilaiBatchUrl,
          preferredKind: "nilai",
          stopCriteria: "web_or_excel",
          className: activeClass.name,
          subjects: subjects.map((s) => ({
            id: s.id,
            name: s.name,
            code: s.code || "",
            dapodikCode: inferDapodikSubjectCode(s) || "",
          })),
          useActiveTab: !useShadowTab,
        }).catch(() => null);
        if (batchNilaiRes?.sessionExpired) {
          throw new Error(batchNilaiRes.error || "Sesi login guru di E-Raport Dapodik habis.");
        }
        if (batchNilaiRes?.ok && Array.isArray(batchNilaiRes.items)) {
          for (const item of batchNilaiRes.items) {
            if (item.result?.ok) {
              batchNilaiMap.set(item.subjectId, item.result);
            }
          }
        }
      }

      for (let i = 0; i < subjects.length; i++) {
        const s = subjects[i];
        setProgressText(`Memeriksa Nilai & T/R ${s.name} (${i + 1}/${subjects.length})...`);
        try {
          const [gRows, sTps] = await Promise.all([
            api.listSubjectGrades(academicYearId, activeClass.id, s.id, "AKHIR_SEMESTER"),
            Promise.resolve(
              allTps.filter(
                (t) =>
                  t.subject_id === s.id &&
                  t.grade_level_id === activeClass.grade_level_id &&
                  (!activeYear || t.target_semester === activeYear.semester)
              )
            ),
          ]);
          const batchRes = batchNilaiMap.get(s.id);
          let parsedForSubj: ParsedEraporNilaiTemplate | null = null;
          if (batchRes && (batchRes.nilaiWebRows?.length || 0) > 0) {
            parsedForSubj = buildParsedTemplateFromWebRows({
              webRows: batchRes.nilaiWebRows!,
              tpHeaders: batchRes.nilaiWebTpHeaders,
              tpUuids: batchRes.nilaiWebTpUuids,
              subject: s,
              wandroneTps: sTps,
              activeClass,
            });
            eraporTemplateCacheRef.current.set(`${freshTab.origin || ""}::${activeClass.id}::${s.id}`, {
              cachedAt: Date.now(),
              parsed: parsedForSubj,
              buffer: null,
              webPageUrl: batchRes.pageUrl || nilaiBatchUrl,
              uploadForm: null,
            });
          } else {
            const loadedNilai = await loadEraporNilaiForSubject({
              tab: freshTab,
              subject: s,
              wandroneTps: sTps,
              allowShadow: batchNilaiMap.size === 0,
            });
            parsedForSubj = loadedNilai.parsed;
          }
          if (!parsedForSubj) continue;
          nilaiScannedSubjects++;
          const ana = analyzePushGrades({
            parsed: parsedForSubj,
            gradeRows: gRows,
            tps: sTps,
            mode: "audit",
          });
          for (const r of ana.rows) {
            if (r.category === "SAME") {
              nilaiMatchedTotal++;
            } else {
              nilaiDiffs.push({
                id: `aud-nil-${s.id}-${r.rowIndex}`,
                label: `${s.short_name || s.code} · ${r.studentName}`,
                wandroneValue: `${r.wandroneScore ?? "-"} (${r.wandronePredicateLabel} · ${r.wandroneTpSummary})${
                  r.wandroneDescription ? ` · ${r.wandroneDescription.slice(0, 75)}${r.wandroneDescription.length > 75 ? "..." : ""}` : ""
                }`,
                eraporValue: `${r.eraporScore ?? "-"} (${r.eraporPredicateLabel} · ${r.eraporTpSummary})${
                  r.eraporDescription ? ` · ${r.eraporDescription.slice(0, 75)}${r.eraporDescription.length > 75 ? "..." : ""}` : ""
                }`,
                note: r.reason,
                fixKind: r.eraporScore !== null && r.wandroneScore === null ? "pull_nilai" : "push_nilai",
                subjectId: s.id,
              });
            }
          }
        } catch {
          // Skip mapel yang gagal diakses saat audit read-only
        }
      }
      sections.push({
        key: "nilai",
        title: `Nilai & T/R (${nilaiScannedSubjects} Mapel Terpindai)`,
        status: nilaiScannedSubjects === 0 ? "unscanned" : nilaiDiffs.length === 0 ? "synced" : "diff",
        matchedCount: nilaiMatchedTotal,
        diffCount: nilaiDiffs.length,
        note:
          nilaiScannedSubjects === 0
            ? "Tabel Input Nilai Web maupun template nilai belum terbaca otomatis. Buka halaman Input Nilai Rapor di Tab E-Raport Dapodik lalu klik Pindai Ulang."
            : nilaiDiffs.length === 0
            ? `Semua nilai pada ${nilaiScannedSubjects} mapel sudah sama.`
            : `Ditemukan ${nilaiDiffs.length} baris nilai/T/R berbeda di ${nilaiScannedSubjects} mapel.`,
        diffs: nilaiDiffs,
      });

      // 4. Ekstrakurikuler (Web table / Excel via Tab Bayangan)
      setProgressText("Memeriksa kesesuaian Ekstrakurikuler...");
      const auditEks = await loadEraporEkskulData({
        tab: freshTab,
        overwriteMode: "fill_empty",
      }).catch(() => ({ previewRows: [] as MatchedEraporEkskulRow[], buffer: null, uploadForm: null, visitedCount: 0 }));
      if (auditEks.previewRows.length > 0) {
        const eksDiffs: SyncAuditDiffItem[] = [];
        let eksSame = 0;
        for (const r of auditEks.previewRows) {
          if (!r.matched && !(r.eraporPredicate || "").trim()) continue;
          const eVal = `${r.eraporPredicate || "-"}${r.eraporDescription ? ` · ${r.eraporDescription}` : ""}`;
          const wVal = r.matched ? `${r.predicate || "-"}${r.description ? ` · ${r.description}` : ""}` : "(Kosong)";
          if (eVal.toLowerCase() === wVal.toLowerCase()) {
            eksSame++;
          } else {
            eksDiffs.push({
              id: `aud-eks-${r.rowIndex}`,
              label: `${r.studentName} (${r.ekskulName})`,
              wandroneValue: wVal,
              eraporValue: eVal,
              note: r.matched ? "Predikat atau deskripsi berbeda." : "Sudah ada di E-Raport Dapodik, belum di E-Raport WanDrone.",
              fixKind: r.matched ? "push_ekskul" : "pull_ekskul",
            });
          }
        }
        sections.push({
          key: "ekskul",
          title: "Ekstrakurikuler",
          status: eksDiffs.length === 0 ? "synced" : "diff",
          matchedCount: eksSame,
          diffCount: eksDiffs.length,
          note: eksDiffs.length === 0 ? "Semua data ekstrakurikuler sudah sesuai." : `${eksDiffs.length} baris ekstrakurikuler berbeda.`,
          diffs: eksDiffs,
        });
      } else {
        sections.push({
          key: "ekskul",
          title: "Ekstrakurikuler",
          status: "unscanned",
          matchedCount: 0,
          diffCount: 0,
          note: "Data ekstrakurikuler (tabel web / template) belum terbaca otomatis di Tab E-Raport Dapodik.",
          diffs: [],
        });
      }

      // 5. Kehadiran & Catatan Wali Kelas (gabung /input_absensi + /input_catatan_wali)
      setProgressText("Memeriksa Kehadiran & Catatan Wali Kelas...");
      const auditAtt = await loadEraporAttendanceMerged({
        tab: freshTab,
        allowActiveTableFallback: true,
      }).catch(() => ({ headers: [] as string[], rows: [] as string[][], visitedCount: 0 }));
      const absHeaders = auditAtt.headers;
      const absRows = auditAtt.rows;
      if (absRows.length > 0 && isValidAttendanceTableHeaders(absHeaders)) {
        const attAna = analyzePushAttendanceAndNotes({
          eraporHeaders: absHeaders,
          eraporRows: absRows,
          wandroneRows: attRows,
          students,
        });
        const attDiffs: SyncAuditDiffItem[] = attAna
          .filter((r) => r.category !== "SAME")
          .map((r) => ({
            id: `aud-att-${r.rowKey}`,
            label: r.studentName,
            wandroneValue: `S/I/A: ${r.wandroneSick}/${r.wandronePermission}/${r.wandroneAbsent}${r.wandroneNote ? ` · "${r.wandroneNote.slice(0, 40)}"` : ""}`,
            eraporValue: `S/I/A: ${r.eraporSick ?? 0}/${r.eraporPermission ?? 0}/${r.eraporAbsent ?? 0}${r.eraporNote ? ` · "${r.eraporNote.slice(0, 40)}"` : ""}`,
            note: r.reason,
            fixKind: "push_absensi",
          }));
        sections.push({
          key: "absensi",
          title: "Kehadiran & Catatan Wali Kelas",
          status: attDiffs.length === 0 ? "synced" : "diff",
          matchedCount: attAna.filter((r) => r.category === "SAME").length,
          diffCount: attDiffs.length,
          note: attDiffs.length === 0 ? "Kehadiran & catatan sudah sama." : `${attDiffs.length} siswa memiliki selisih kehadiran/catatan.`,
          diffs: attDiffs,
        });
      } else {
        sections.push({
          key: "absensi",
          title: "Kehadiran & Catatan Wali Kelas",
          status: "unscanned",
          matchedCount: 0,
          diffCount: 0,
          note: "Tabel kehadiran belum terbaca di Tab E-Raport Dapodik.",
          diffs: [],
        });
      }

      // 6. Kokurikuler (8 Dimensi)
      setProgressText("Memeriksa kesesuaian Kokurikuler (8 Dimensi)...");
      const kokUrl = siteMap?.routeUrls?.kokurikuler || freshTab.url;
      const kokPulled = await shadowPullKokurikuler({
        tabId: freshTab.tabId,
        targetUrl: kokUrl,
        deskripsiUrl: siteMap?.routeUrls?.deskripsi ?? undefined,
        className: activeClass.name,
      }).catch(() => null);
      if (kokPulled?.ok && kokPulled.activities.length > 0) {
        const normK = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
        const [dims, existingProjects] = await Promise.all([
          api.listP5Dimensions(),
          api.listP5Projects(academicYearId, activeClass.grade_level_id),
        ]);
        const stuEnrByNisn = new Map<string, string>();
        const stuEnrByName = new Map<string, string>();
        for (const s of students) {
          if (!s.enrollment_id) continue;
          const nn = normalizeNisn(s.nisn);
          if (nn) stuEnrByNisn.set(nn, s.enrollment_id);
          stuEnrByName.set(normK(s.full_name), s.enrollment_id);
        }
        const kokDiffs: SyncAuditDiffItem[] = [];
        let kokMatched = 0;
        for (const act of kokPulled.activities) {
          const proj = existingProjects.find((p) => normK(p.project_title) === normK(act.name));
          const existingRows = proj ? await api.listP5Assessments(activeClass.id, proj.id).catch(() => []) : [];
          const exMap = new Map(
            existingRows.filter((r) => r.has_saved_record).map((r) => [`${r.student_enrollment_id}:${r.p5_dimension_id}`, r.achievement_level])
          );
          for (const d of act.dimensions) {
            const foundDim =
              dims.find((x) => normK(x.dimension_name).includes(normK(d.name)) || normK(d.name).includes(normK(x.dimension_name))) ||
              dims[0];
            for (const r of d.rows) {
              const eLevel = r.level || "";
              if (!eLevel) continue;
              const nn = normalizeNisn(r.nisn);
              const enrId = (nn && stuEnrByNisn.get(nn)) || stuEnrByName.get(normK(r.studentName));
              const wLevel = enrId && foundDim ? exMap.get(`${enrId}:${foundDim.id}`) || "" : "";
              const normWLevel = wLevel === "MB" ? "SB" : wLevel;
              if (normWLevel === eLevel) {
                kokMatched++;
              } else {
                kokDiffs.push({
                  id: `aud-kok-${kokDiffs.length}`,
                  label: `${r.studentName} · ${d.name}`,
                  wandroneValue: wLevel || "(Belum dinilai)",
                  eraporValue: `${eLevel}${r.rawLabel ? ` (${r.rawLabel})` : ""}`,
                  note: wLevel ? "Capaian kokurikuler berbeda." : "Sudah terisi di E-Raport Dapodik, belum di E-Raport WanDrone.",
                  fixKind: wLevel ? "push_kokurikuler" : "pull_kokurikuler",
                });
              }
            }
          }
        }
        sections.push({
          key: "kokurikuler",
          title: `Kokurikuler (${kokPulled.activities.length} Kegiatan)`,
          status: kokDiffs.length === 0 ? "synced" : "diff",
          matchedCount: kokMatched,
          diffCount: kokDiffs.length,
          note:
            kokDiffs.length === 0
              ? `Semua ${kokMatched} nilai kokurikuler sudah cocok.`
              : `Ditemukan ${kokDiffs.length} perbedaan capaian kokurikuler.`,
          diffs: kokDiffs,
        });
      } else {
        sections.push({
          key: "kokurikuler",
          title: "Kokurikuler (8 Dimensi)",
          status: "unscanned",
          matchedCount: 0,
          diffCount: 0,
          note: "Halaman kokurikuler belum memiliki kegiatan aktif atau belum terbaca.",
          diffs: [],
        });
      }

      // 7. Kelengkapan Biodata Siswa (/data_siswa_walas)
      const kelUrl = siteMap?.routeUrls?.siswa || freshTab.detectedRoutes.siswa?.url || "";
      if (kelUrl) {
        setProgressText("Memeriksa Kelengkapan Biodata Siswa (/data_siswa_walas)...");
        const kelRes = await shadowExtractSiswaKelengkapan({
          tabId: freshTab.tabId,
          pageUrl: kelUrl,
          className: activeClass.name,
          useActiveTab: !useShadowTab,
        }).catch(() => null);
        if (kelRes?.ok && kelRes.rows.length > 0) {
          const kelDiffs: SyncAuditDiffItem[] = [];
          let kelComplete = 0;
          for (const row of kelRes.rows) {
            const missingLabels: string[] = [];
            if (!row.current?.status_dalam_kel?.trim()) missingLabels.push("Status Keluarga");
            if (!row.current?.anak_ke?.trim()) missingLabels.push("Anak Ke");
            if (!row.current?.sekolah_asal?.trim()) missingLabels.push("Sekolah Asal");
            if (!row.current?.diterima_kelas?.trim()) missingLabels.push("Diterima Kelas");
            if (!row.current?.alamat_ortu?.trim()) missingLabels.push("Alamat Ortu");
            if (missingLabels.length === 0) {
              kelComplete++;
            } else {
              kelDiffs.push({
                id: `aud-kel-${row.pesertaDidikId}`,
                label: row.name,
                wandroneValue: "Siap dilengkapi via Update Kelengkapan",
                eraporValue: `Kosong: ${missingLabels.join(", ")}`,
                note: "Kolom wajib kelengkapan biodata rapor belum terisi di E-Raport Dapodik.",
                fixKind: "pull_kelengkapan",
              });
            }
          }
          sections.push({
            key: "kelengkapan",
            title: "Kelengkapan Biodata Rapor Siswa",
            status: kelDiffs.length === 0 ? "synced" : "diff",
            matchedCount: kelComplete,
            diffCount: kelDiffs.length,
            note:
              kelDiffs.length === 0
                ? `Seluruh ${kelRes.rows.length} siswa sudah lengkap kolom rapornya.`
                : `${kelDiffs.length} siswa masih memiliki kolom biodata rapor kosong di E-Raport Dapodik.`,
            diffs: kelDiffs,
          });
        }
      }

      const totalDiffs = sections.reduce((acc, s) => acc + s.diffCount, 0);
      const anyScanned = sections.some((s) => s.status !== "unscanned");
      setAuditReport({
        checkedAt: new Date().toLocaleTimeString("id-ID"),
        overallSynced: anyScanned && totalDiffs === 0,
        totalDiffs,
        sections,
      });
      notifySyncOutcome({
        status: totalDiffs === 0 && anyScanned ? "success" : "warning",
        direction: "sync",
        title:
          totalDiffs === 0 && anyScanned
            ? "Periksa Menyeluruh Berhasil (Sesuai)"
            : "Periksa Menyeluruh Selesai",
        message:
          totalDiffs === 0 && anyScanned
            ? "Pemeriksaan selesai: Semua data yang terpindai sudah sesuai!"
            : `Pemeriksaan selesai: Ditemukan ${totalDiffs} selisih untuk ditinjau.`,
        details: sections.map((s) => `${s.title}: ${s.note}`),
      });
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "sync",
        title: "Periksa Menyeluruh Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setAuditBusy(false);
      setProgressText(null);
    }
  }


  // ============================================================================
  // PUSH: Inspect, Diff & Safeguarded Execution
  // ============================================================================

  async function handleInspectForPush(
    subjectIdOverride?: string,
    kindOverride?: PushDataKind
  ) {
    const targetSubjId = subjectIdOverride || selectedSubjectId;
    const targetKind = kindOverride || pushKind;
    const targetSubj = subjects.find((s) => s.id === targetSubjId) ?? selectedSubject;
    if (!activeClass) return;
    if ((targetKind === "tp" || targetKind === "nilai") && !targetSubj) {
      notifySyncOutcome({
        status: "warning",
        direction: "push",
        title: "Pilih Mata Pelajaran",
        message: "Pilih mata pelajaran terlebih dahulu untuk memeriksa atau mengirim TP atau Nilai.",
      });
      return;
    }

    if (subjectIdOverride && subjectIdOverride !== selectedSubjectId) {
      setSelectedSubjectId(subjectIdOverride);
    }
    if (kindOverride && kindOverride !== pushKind) {
      setPushKind(kindOverride);
    }

    setDirection("push");
    setLastCompletedStage(null);
    setPushMissingEraporTpWarn(false);
    setBannerErr(null);
    setBannerMsg(null);
    const pushLockReason = getPushLockReason(targetKind, targetSubj, Boolean(subjectIdOverride));
    if (pushLockReason) {
      notifySyncOutcome({
        status: "warning",
        direction: "push",
        title: "Kirim Data Terkunci",
        message: pushLockReason,
      });
      return;
    }

    if (
      !beginBusyAction(
        subjectIdOverride ? "inspect_push_next" : "inspect_push",
        `Memeriksa ${
          targetKind === "tp"
            ? `TP ${targetSubj?.name || ""}`
            : targetKind === "nilai"
            ? `nilai ${targetSubj?.name || ""}`
            : targetKind === "ekskul"
            ? "Ekstrakurikuler"
            : targetKind === "kokurikuler"
            ? "Kokurikuler (8 Dimensi)"
            : targetKind === "siswa"
            ? "Kelengkapan Siswa"
            : "Kehadiran & Catatan"
        } dengan Tab E-Raport Dapodik...`
      )
    ) {
      return;
    }
    try {
      const freshTab = await assertTabSessionFresh();

      const freshGrades = targetSubj
        ? await api.listSubjectGrades(academicYearId, activeClass.id, targetSubj.id, "AKHIR_SEMESTER")
        : [];
      const freshTps = targetSubj
        ? allTps.filter(
            (t) =>
              t.subject_id === targetSubj.id &&
              t.grade_level_id === activeClass.grade_level_id &&
              (pushTpSemFilter === "ALL"
                ? !activeYear || t.target_semester === activeYear.semester
                : t.target_semester === pushTpSemFilter)
          )
        : [];
      if (targetSubj) setGradeRows(freshGrades);

      if (targetKind === "nilai" && targetSubj) {
        if (freshGrades.every((g) => g.final_score === null)) {
          throw new Error(`Belum ada nilai terisi pada ${targetSubj.name} di E-Raport WanDrone.`);
        }
        setProgressText(
          `Memeriksa nilai & T/R ${targetSubj.name} langsung (tanpa Excel / fallback) di ${
            useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"
          }...`
        );
        const loadedNilai = await loadEraporNilaiForSubject({
          tab: freshTab,
          subject: targetSubj,
          wandroneTps: freshTps,
          customUrl: customTemplateUrl,
          allowShadow: true,
        });
        if (!loadedNilai.parsed) {
          throw new Error(
            "Tabel Input Nilai Web maupun template f_nilai_*.xlsx untuk mapel ini belum ditemukan di peta menu E-Raport Dapodik. Buka halaman Input Nilai atau Import Nilai mapel terkait di Tab E-Raport Dapodik lalu coba lagi."
          );
        }

        setResolvedUploadForm(loadedNilai.uploadForm);
        setPushNilaiWebPageUrl(loadedNilai.webPageUrl);

        const analysis = analyzePushGrades({
          parsed: loadedNilai.parsed,
          gradeRows: freshGrades,
          tps: freshTps,
          mode: loadedNilai.webPageUrl && !loadedNilai.buffer ? "push_web" : "push_excel",
        });
        const tunedPushRows =
          pushNilaiDefaultChoice === "overwrite_all_diff"
            ? analysis.rows.map((r) =>
                r.category === "CONFLICT" ? { ...r, choice: "overwrite_erapor" as const } : r
              )
            : analysis.rows;

        setLoadedTemplateBuffer(loadedNilai.buffer);
        setParsedTemplate(loadedNilai.parsed);
        setPushGradeRows(tunedPushRows);
        setPushRombelMismatch(analysis.rombelMismatchBlock);
        setPushMissingEraporTpWarn(loadedNilai.parsed.tpColumns.length === 0 && freshTps.length > 0);
        setPushAnalyzedKind("nilai");

        const nextState: SubjectSyncState =
          analysis.rombelMismatchBlock || analysis.summary.blocked > 0
            ? "blocked"
            : analysis.summary.conflict > 0
            ? "conflict"
            : analysis.summary.readyNew === 0 && analysis.summary.same > 0
            ? "synced"
            : "idle";
        setSubjectNilaiStatuses((prev) => ({ ...prev, [targetSubj.id]: nextState }));

        if (analysis.rombelMismatchBlock) {
          notifySyncOutcome({
            status: "error",
            direction: "push",
            title: `Periksa Kirim Nilai ${targetSubj.name} Diblokir`,
            message: `DIBLOKIR: Kecocokan siswa antara kelas aktif E-Raport WanDrone dan data E-Raport Dapodik di bawah 50% (${Math.round(
              analysis.matchedRatio * 100
            )}%). Kemungkinan salah pilih rombel atau semester!`,
          });
        } else {
          notifySyncOutcome({
            status: "success",
            direction: "push",
            title: `Periksa Kirim Nilai ${targetSubj.name} Berhasil`,
            message: `Langkah 3 siap (${loadedNilai.webPageUrl ? "Form Web Tanpa Excel · " : ""}Nilai ${targetSubj.name}): ${
              analysis.summary.readyNew
            } siap isi baru, ${analysis.summary.conflict} konflik berbeda, ${analysis.summary.same} sudah sama, ${
              analysis.summary.blocked
            } tertahan.`,
          });
        }
      } else if (targetKind === "tp" && targetSubj) {
        const tpRes = await loadEraporTpsForSubject({
          tab: freshTab,
          targetSubj,
          customTpExcelUrl: customTemplateUrl,
          strictMismatchError: true,
          preferWebRows: true,
        });
        setResolvedUploadForm(tpRes.uploadForm);
        setLoadedTpTemplateBuffer(tpRes.templateBuffer ?? null);
        setPushTpWebPageUrl(tpRes.webPageUrl ?? null);
        setPushTpEraporPool(tpRes.tps);
        const plan = analyzePushTpPlan(tpRes.tps, freshTps);
        const diff = pushTpOnlyNew
          ? plan.rows
          : plan.rows.map((d) =>
              d.category === "CONFLICT" && d.action === "KEEP" && d.targetEraporIdKomp
                ? { ...d, action: "EDIT_IN_PLACE" as const, includeInPush: true }
                : d
            );
        setPushTpRows(diff);
        setPushTpOrphans(plan.orphans);
        setConfirmPushTpReviewOpen(false);
        setConfirmPushTpDangerAck(false);
        setPushAnalyzedKind("tp");

        const editCnt = diff.filter((d) => d.includeInPush && d.action === "EDIT_IN_PLACE").length;
        const addCnt = diff.filter((d) => d.includeInPush && d.action === "ADD_NEW").length;
        const hasConflict = diff.some((d) => d.category === "CONFLICT");
        const allSame = diff.length > 0 && diff.every((d) => d.category === "SAME");
        setSubjectTpStatuses((prev) => ({
          ...prev,
          [targetSubj.id]: allSame && plan.orphans.length === 0 ? "synced" : hasConflict ? "conflict" : "idle",
        }));

        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: `Periksa Kirim TP ${targetSubj.name} Berhasil`,
          message: `Langkah 3 siap (Review TP ${targetSubj.name}): ${editCnt} edit di tempat, ${addCnt} tambah baru, ${
            diff.filter((d) => d.category === "SAME").length
          } sudah sama, ${plan.orphans.length} hanya ada di E-Raport Dapodik.`,
        });
      } else if (targetKind === "ekskul") {
        setProgressText(
          `Menyiapkan data ekstrakurikuler via ${useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"}...`
        );
        const eksData = await loadEraporEkskulData({
          tab: freshTab,
          customUrl: customTemplateUrl,
          overwriteMode: pushEkskulMode,
        });
        setResolvedUploadForm(eksData.uploadForm);
        if (eksData.previewRows.length === 0) {
          throw new Error(
            "Data tabel maupun template f_nilai_ekskulwalas_*.xlsx belum ditemukan di Tab E-Raport Dapodik. Buka halaman Input Nilai Ekstrakurikuler di Tab E-Raport Dapodik lalu pilih kelas."
          );
        }
        setEkskulTemplateBuffer(eksData.buffer);
        setMatchedEkskulRows(eksData.previewRows);
        setPushAnalyzedKind("ekskul");
        const matchedCnt = eksData.previewRows.filter((r) => r.matched).length;
        const existingEraporCnt = eksData.previewRows.filter(
          (r) => Boolean((r.eraporPredicate || "").trim() || (r.eraporDescription || "").trim())
        ).length;
        notifySyncOutcome({
          status: matchedCnt === 0 ? "warning" : "success",
          direction: "push",
          title:
            matchedCnt === 0
              ? "Periksa Kirim Ekskul: Belum Ada Baris Cocok"
              : "Periksa Kirim Ekstrakurikuler Berhasil",
          message: `Langkah 3 siap (Ekstrakurikuler${eksData.buffer ? "" : " Web"}): ${matchedCnt} dari ${
            eksData.previewRows.length
          } baris cocok dengan data E-Raport WanDrone${
            existingEraporCnt > 0
              ? ` (${existingEraporCnt} baris sudah memiliki data di E-Raport Dapodik).`
              : " (belum ada data terisi di E-Raport Dapodik)."
          }`,
        });
      } else if (targetKind === "absensi") {
        setProgressText(
          `Membaca tabel kehadiran & catatan di ${useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"}...`
        );
        const attRes = await loadEraporAttendanceMerged({
          tab: freshTab,
          allowActiveTableFallback: true,
        });
        const { headers, rows } = attRes;
        const analyzed =
          rows.length > 0 && isValidAttendanceTableHeaders(headers)
            ? analyzePushAttendanceAndNotes({
                eraporHeaders: headers,
                eraporRows: rows,
                wandroneRows: attRows,
                students,
                scope: pushAbsensiScope,
              })
            : analyzePushAttendanceAndNotes({
                eraporHeaders: [],
                eraporRows: [],
                wandroneRows: attRows,
                students,
                scope: pushAbsensiScope,
              });
        setPushAttendanceRows(analyzed);
        setPushAnalyzedKind("absensi");
        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: "Periksa Kirim Absensi & Catatan Berhasil",
          message: `Langkah 3 siap (Absensi & Catatan): ${
            analyzed.filter((r) => r.category === "READY_NEW").length
          } siap isi baru, ${analyzed.filter((r) => r.category === "CONFLICT").length} beda, ${
            analyzed.filter((r) => r.category === "SAME").length
          } sama.`,
        });
      } else if (targetKind === "siswa") {
        setProgressText(
          `Membaca data & kelengkapan siswa (/data_siswa_walas) di ${
            useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"
          }...`
        );
        const candidateUrls = collectCandidateRouteUrls("siswa", freshTab, siteMap);
        const siswaUrl = candidateUrls[0] || `${freshTab.origin}/data_siswa_walas`;
        const extractRes = await shadowExtractSiswaKelengkapan({
          tabId: freshTab.tabId,
          pageUrl: siswaUrl,
          className: activeClass.name,
          useActiveTab: !useShadowTab,
        });
        if (extractRes.sessionExpired) throw new Error(extractRes.error);
        if (!extractRes.ok || extractRes.rows.length === 0) {
          throw new Error(
            extractRes.error ||
              "Data siswa dan modal edit_siswa() pada /data_siswa_walas tidak ditemukan di Tab E-Raport Dapodik."
          );
        }

        let savedDrafts: Record<string, Partial<SiswaKelengkapanFields>> = {};
        try {
          const rawSaved = localStorage.getItem(siswaDraftStorageKey);
          if (rawSaved) savedDrafts = JSON.parse(rawSaved) || {};
        } catch {
          savedDrafts = {};
        }

        const stuByNisn = new Map<string, Student>();
        const stuByName = new Map<string, Student[]>();
        for (const s of students) {
          const nn = normalizeNisn(s.nisn);
          if (nn) stuByNisn.set(nn, s);
          const nm = normalizeStudentName(s.full_name);
          if (nm) {
            const arr = stuByName.get(nm) ?? [];
            arr.push(s);
            stuByName.set(nm, arr);
          }
        }

        const mergedRows: PushSiswaKelengkapanRow[] = extractRes.rows.map((er: ShadowSiswaKelengkapanRow) => {
          const normN = normalizeNisn(er.nisn);
          let wanMatch: Student | undefined = normN ? stuByNisn.get(normN) : undefined;
          if (!wanMatch) {
            const cands = stuByName.get(normalizeStudentName(er.name)) ?? [];
            const validCands = cands.filter((c) => {
              const cn = normalizeNisn(c.nisn);
              return !normN || !cn || cn === normN;
            });
            if (validCands.length === 1) wanMatch = validCands[0];
          }

          const eraporCurrent: SiswaKelengkapanFields = {
            nm_siswa: (er.current.nm_siswa || er.name || "").trim(),
            alamat_siswa: (er.current.alamat_siswa || "").trim(),
            status_dalam_kel: (er.current.status_dalam_kel || "").trim(),
            anak_ke: (er.current.anak_ke || "").trim(),
            sekolah_asal: (er.current.sekolah_asal || "").trim(),
            diterima_kelas: (er.current.diterima_kelas || "").trim(),
            alamat_ortu: (er.current.alamat_ortu || "").trim(),
            telepon_ortu: (er.current.telepon_ortu || "").trim(),
            alamat_wali: (er.current.alamat_wali || "").trim(),
            telepon_wali: (er.current.telepon_wali || "").trim(),
          };

          const wanAddr = (wanMatch?.address || "").trim();
          const wanPhone = (wanMatch?.guardian_phone || "").trim();
          const wanName = (wanMatch?.full_name || "").trim();
          const saved = savedDrafts[er.pesertaDidikId] || {};

          const pickField = (
            key: keyof SiswaKelengkapanFields,
            wanVal = ""
          ): string => {
            if (typeof saved[key] === "string") return saved[key]!;
            const cur = eraporCurrent[key] ?? "";
            if (pushSiswaMode === "overwrite_from_wandrone" && wanVal) return wanVal;
            if (!cur && wanVal) return wanVal;
            return cur;
          };

          const draft: SiswaKelengkapanFields = {
            nm_siswa: pickField("nm_siswa", pushSiswaSyncName ? wanName : ""),
            alamat_siswa: pickField("alamat_siswa", wanAddr),
            status_dalam_kel: pickField("status_dalam_kel"),
            anak_ke: pickField("anak_ke"),
            sekolah_asal: pickField("sekolah_asal"),
            diterima_kelas: pickField("diterima_kelas"),
            alamat_ortu: pickField("alamat_ortu", wanAddr),
            telepon_ortu: pickField("telepon_ortu", wanPhone),
            alamat_wali: pickField("alamat_wali"),
            telepon_wali: pickField("telepon_wali"),
          };

          const row: PushSiswaKelengkapanRow = {
            pesertaDidikId: er.pesertaDidikId,
            no: er.no,
            studentName: er.name,
            nis: er.nis,
            nisn: normN || er.nisn,
            rombel: er.rombel,
            matchedStudentId: wanMatch?.id ?? null,
            eraporCurrent,
            draft,
            selected: false,
          };
          row.selected = Object.keys(computeSiswaChangedFields(row, pushSiswaSyncName)).length > 0;
          return row;
        });

        setPushSiswaPageUrl(extractRes.pageUrl || siswaUrl);
        setPushSiswaRows(mergedRows);
        setPushAnalyzedKind("siswa");
        const readyCnt = mergedRows.filter((r) => r.selected).length;
        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: "Periksa Kirim Kelengkapan Siswa Berhasil",
          message: `Langkah 3 siap (Kelengkapan Siswa): ${mergedRows.length} siswa terbaca dari /data_siswa_walas (${readyCnt} siswa memiliki perubahan siap kirim). Anda dapat mengedit kolom langsung atau mengisi massal sebelum mengirim.`,
        });
      } else if (targetKind === "kokurikuler") {
        setProgressText("Menyiapkan data Kokurikuler (8 Dimensi) dari E-Raport WanDrone...");
        const [dims, projects, classStudents] = await Promise.all([
          api.listP5Dimensions(),
          api.listP5Projects(academicYearId, activeClass.grade_level_id),
          api.listStudents(academicYearId, activeClass.id),
        ]);
        if (projects.length === 0) {
          throw new Error(
            "Belum ada kegiatan/proyek kokurikuler pada semester & kelas ini di E-Raport WanDrone."
          );
        }
        const stuByEnr = new Map<string, Student>();
        for (const st of classStudents) {
          if (st.enrollment_id) stuByEnr.set(st.enrollment_id, st);
        }
        const levelToErapor = (
          lvl: string
        ): { code: "1" | "2" | "3"; label: "Berkembang" | "Cakap" | "Mahir" } => {
          const u = String(lvl || "").trim().toUpperCase();
          if (u === "SAB" || u === "MAHIR" || u === "3") return { code: "3", label: "Mahir" };
          if (u === "BSH" || u === "CAKAP" || u === "2") return { code: "2", label: "Cakap" };
          return { code: "1", label: "Berkembang" };
        };

        const preview: PushKokurikulerPreviewRow[] = [];
        for (const proj of projects) {
          const rows = await api.listP5Assessments(activeClass.id, proj.id).catch(() => []);
          for (const r of rows) {
            if (!r.has_saved_record) continue;
            const stu = stuByEnr.get(r.student_enrollment_id);
            const dimObj = dims.find((d) => d.id === r.p5_dimension_id);
            const mapped = levelToErapor(r.achievement_level);
            preview.push({
              rowKey: `pkok_${proj.id}_${r.p5_dimension_id}_${r.student_enrollment_id}`,
              projectId: proj.id,
              projectTitle: proj.project_title,
              dimensionId: r.p5_dimension_id,
              dimensionName: dimObj?.dimension_name || r.dimension_name || "-",
              studentEnrollmentId: r.student_enrollment_id,
              studentName: stu?.full_name || r.student_name,
              nisn: normalizeNisn(stu?.nisn) || stu?.nisn || "",
              wandroneLevel: r.achievement_level,
              eraporCode: mapped.code,
              eraporLabel: mapped.label,
              processNote: r.process_note ?? null,
              selected: true,
            });
          }
        }
        if (preview.length === 0) {
          throw new Error(
            "Belum ada nilai asesmen kokurikuler yang tersimpan di E-Raport WanDrone untuk kelas ini."
          );
        }
        setPushKokurikulerProjectTitle(projects.map((p) => p.project_title).join(", "));
        setPushKokurikulerRows(preview);
        setPushAnalyzedKind("kokurikuler");
        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: "Periksa Kirim Kokurikuler Berhasil",
          message: `Langkah 3 siap (Kokurikuler): ${preview.length} nilai capaian siap dikirim ke e-Rapor SD Dapodik (MB / SB → 1 (Berkembang), BSH → 2 (Cakap), SAB → 3 (Mahir)).`,
        });
      }
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: "Gagal Memeriksa Data Kirim",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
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
      isWandroneLocked
        ? []
        : pushGradeRows.filter(
            (r) =>
              r.category === "CONFLICT" && r.choice === "pull_to_wandrone" && r.studentEnrollmentId
          ),
    [pushGradeRows, isWandroneLocked]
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
    } else if (pushKind === "tp") {
      if (pushTpActionSummary.totalChanges === 0) {
        setBannerErr("Tidak ada perubahan TP yang dipilih (semua item berstatus Pertahankan/Lewati).");
        return;
      }
      setConfirmPushTpDangerAck(false);
      setConfirmPushTpReviewOpen(true);
    } else if (pushKind === "ekskul") {
      if (!ekskulTemplateBuffer) {
        setConfirmEkskulWebOpen(true);
        return;
      }
      executePushEkskul();
    } else if (pushKind === "kokurikuler") {
      executePushKokurikuler();
    } else if (pushKind === "siswa") {
      executePushSiswa();
    } else {
      executePushAbsensi();
    }
  }

  async function executePushKokurikuler() {
    if (!selectedTab || !activeClass) return;
    const picked = pushKokurikulerRows.filter((r) => r.selected);
    if (picked.length === 0) {
      setBannerErr("Pilih minimal 1 nilai kokurikuler untuk dikirim.");
      return;
    }
    if (
      !beginBusyAction(
        "exec_push",
        `Mengirim ${picked.length} nilai Kokurikuler (8 Dimensi) ke Tab E-Raport Dapodik...`
      )
    ) {
      return;
    }
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const freshTab = await assertTabSessionFresh();
      const actMap = new Map<
        string,
        {
          id: string;
          name: string;
          dimMap: Map<string, { id: string; name: string; rows: { studentName: string; nisn?: string; level: string }[] }>;
        }
      >();
      const descByStudent = new Map<string, { studentName: string; nisn?: string; parts: string[]; customNotes: string[] }>();

      for (const r of picked) {
        let act = actMap.get(r.projectId);
        if (!act) {
          act = { id: r.projectId, name: r.projectTitle, dimMap: new Map() };
          actMap.set(r.projectId, act);
        }
        let dim = act.dimMap.get(r.dimensionId);
        if (!dim) {
          dim = { id: r.dimensionId, name: r.dimensionName, rows: [] };
          act.dimMap.set(r.dimensionId, dim);
        }
        dim.rows.push({
          studentName: r.studentName,
          nisn: r.nisn || undefined,
          level: r.eraporCode,
        });

        const stuKey = r.nisn || r.studentName;
        let descEntry = descByStudent.get(stuKey);
        if (!descEntry) {
          descEntry = { studentName: r.studentName, nisn: r.nisn || undefined, parts: [], customNotes: [] };
          descByStudent.set(stuKey, descEntry);
        }
        descEntry.parts.push(
          `${r.dimensionName} (${r.eraporCode} ${r.eraporLabel})`
        );
        if (r.processNote?.trim()) {
          descEntry.customNotes.push(r.processNote.trim());
        }
      }

      const activitiesPayload = Array.from(actMap.values()).map((a) => ({
        id: a.id,
        name: a.name,
        dimensions: Array.from(a.dimMap.values()),
      }));
      const descriptionsPayload = Array.from(descByStudent.values()).map((d) => ({
        studentName: d.studentName,
        nisn: d.nisn,
        description:
          d.customNotes.length > 0
            ? d.customNotes.join(" ")
            : `Pada semester ini, peserta didik menunjukkan capaian penguatan profil lulusan pada dimensi: ${d.parts.join(", ")}.`,
      }));

      const kokPageUrl = siteMap?.routeUrls?.kokurikuler || freshTab.url;
      const deskripsiUrl = siteMap?.routeUrls?.deskripsi || undefined;
      const res = await shadowSubmitKokurikuler({
        tabId: freshTab.tabId,
        pageUrl: kokPageUrl,
        deskripsiUrl,
        className: activeClass.name,
        activities: activitiesPayload,
        descriptions: descriptionsPayload,
        useActiveTab: !useShadowTab,
      });
      if (res.sessionExpired) {
        throw new Error(res.error || "Sesi login guru di E-Raport Dapodik habis.");
      }
      if (!res.ok) {
        throw new Error(res.error || "Gagal mengirim data kokurikuler ke E-Raport Dapodik.");
      }

      const pts = await appendRestorePoint({
        direction: "push",
        dataType: "kokurikuler",
        title: `Kirim Kokurikuler (${res.savedCount ?? picked.length} capaian)`,
        summary: `Mengirim ${res.savedCount ?? picked.length} nilai kokurikuler ke /input_nilkokurikuler${
          res.descriptionCount ? ` & ${res.descriptionCount} deskripsi` : ""
        }.`,
        classId: activeClass.id,
        className: activeClass.name,
        academicYearId,
        academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
        eraporOrigin: freshTab.origin,
        canAutoRollback: false,
        rollbackLimitNote:
          res.failedDims?.length
            ? `Catatan dimensi: ${res.failedDims.join(", ")}`
            : "Perubahan kokurikuler dikirim langsung melalui form web E-Raport Dapodik.",
        diffItems: picked.map((r) => ({
          label: `${r.studentName} · ${r.dimensionName}`,
          sublabel: `${r.projectTitle} · NISN ${r.nisn || "-"}`,
          beforeText: "(Nilai web E-Raport Dapodik)",
          afterText: `${r.wandroneLevel} → ${r.eraporCode} (${r.eraporLabel})`,
        })),
      });
      setRestorePoints(pts);
      setPushAnalyzedKind(null);
      notifySyncOutcome({
        status: res.failedDims?.length ? "warning" : "success",
        direction: "push",
        title: res.failedDims?.length
          ? "Kirim Kokurikuler Selesai dengan Catatan"
          : "Kirim Kokurikuler Berhasil",
        message: `Berhasil mengirim ${res.savedCount ?? picked.length} nilai kokurikuler ke E-Raport Dapodik${
          res.failedDims?.length ? ` (Peringatan dimensi: ${res.failedDims.join(", ")})` : "!"
        }`,
        details: res.failedDims?.length ? res.failedDims : undefined,
      });
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: "Kirim Kokurikuler Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function inspectBatchPushAllSubjectsNilai() {
    if (!selectedTab || !activeClass || subjects.length === 0) return;
    if (!preflight.canOperate) {
      notifySyncOutcome({
        status: "warning",
        direction: "push",
        title: "Kirim Semua Mapel Belum Siap",
        message: preflight.hardBlocks[0] || "Prasyarat koneksi Tab E-Raport Dapodik belum terpenuhi.",
      });
      return;
    }
    if (
      !beginBusyAction(
        "batch_inspect_nilai",
        `Memeriksa kesiapan Nilai & T/R seluruh ${subjects.length} mapel sebelum dikirim...`
      )
    ) {
      return;
    }
    setBannerErr(null);
    setBannerMsg(null);
    try {
      const freshTab = await assertTabSessionFresh();
      const batchUrl =
        siteMap?.routeUrls?.nilai ||
        freshTab.detectedRoutes.nilai?.url ||
        collectCandidateRouteUrls("nilai", freshTab, siteMap)[0] ||
        "";

      const batchExtract = batchUrl
        ? await shadowBatchExtractNilai({
            tabId: freshTab.tabId,
            pageUrl: batchUrl,
            preferredKind: "nilai",
            stopCriteria: "web_or_excel",
            className: activeClass.name,
            subjects: subjects.map((s) => ({
              id: s.id,
              name: s.name,
              code: s.code || "",
              dapodikCode: inferDapodikSubjectCode(s) || "",
            })),
            useActiveTab: !useShadowTab,
          }).catch(() => null)
        : null;

      if (batchExtract?.sessionExpired) {
        throw new Error(batchExtract.error || "Sesi login guru di E-Raport Dapodik habis.");
      }
      const extractedMap = new Map(
        (batchExtract?.items || []).map((it) => [it.subjectId, it.result])
      );

      const buildNonSendableReviewItem = (
        subj: Subject,
        note: string,
        extra?: Partial<BatchNilaiReviewItem>
      ): BatchNilaiReviewItem => ({
        subject: subj,
        ready: false,
        canSend: false,
        selected: false,
        includeConflicts: false,
        parsed: null,
        targetPageUrl: null,
        readyNewRows: [],
        conflictRows: [],
        toSend: [],
        readyNewCount: 0,
        conflictCount: 0,
        sameCount: 0,
        blockedCount: 0,
        rombelMismatch: false,
        note,
        ...extra,
      });

      const reviewed: BatchNilaiReviewItem[] = [];
      for (let i = 0; i < subjects.length; i++) {
        const subj = subjects[i];
        setProgressText(`Review Semua Mapel (${i + 1}/${subjects.length}): ${subj.name}...`);
        try {
          const [gRows, sTps] = await Promise.all([
            api.listSubjectGrades(academicYearId, activeClass.id, subj.id, "AKHIR_SEMESTER"),
            Promise.resolve(
              allTps.filter(
                (t) =>
                  t.subject_id === subj.id &&
                  t.grade_level_id === activeClass.grade_level_id &&
                  (!activeYear || t.target_semester === activeYear.semester)
              )
            ),
          ]);
          if (gRows.every((g) => g.final_score === null)) {
            reviewed.push(buildNonSendableReviewItem(subj, "Belum ada nilai di E-Raport WanDrone."));
            continue;
          }

          const extRes = extractedMap.get(subj.id);
          let parsedSubj: ParsedEraporNilaiTemplate | null = null;
          let targetPageUrl: string | null = null;
          if (extRes?.ok && (extRes.nilaiWebRows?.length || 0) > 0) {
            targetPageUrl = extRes.pageUrl || batchUrl;
            parsedSubj = buildParsedTemplateFromWebRows({
              webRows: extRes.nilaiWebRows!,
              tpHeaders: extRes.nilaiWebTpHeaders,
              tpUuids: extRes.nilaiWebTpUuids,
              subject: subj,
              wandroneTps: sTps,
              activeClass,
            });
          } else {
            const loaded = await loadEraporNilaiForSubject({
              tab: freshTab,
              subject: subj,
              wandroneTps: sTps,
              allowShadow: true,
            });
            parsedSubj = loaded.parsed;
            targetPageUrl = loaded.webPageUrl;
          }

          if (!parsedSubj || !targetPageUrl) {
            reviewed.push(
              buildNonSendableReviewItem(subj, "Form Input Nilai Web mapel ini belum ditemukan di E-Raport Dapodik.")
            );
            continue;
          }

          const analysis = analyzePushGrades({
            parsed: parsedSubj,
            gradeRows: gRows,
            tps: sTps,
            mode: "push_web",
          });
          if (analysis.rombelMismatchBlock) {
            reviewed.push(
              buildNonSendableReviewItem(
                subj,
                `Kecocokan rombel rendah (${Math.round(analysis.matchedRatio * 100)}%), dilewati demi keamanan.`,
                {
                  parsed: parsedSubj,
                  targetPageUrl,
                  readyNewCount: analysis.summary.readyNew,
                  conflictCount: analysis.summary.conflict,
                  sameCount: analysis.summary.same,
                  blockedCount: analysis.summary.blocked,
                  rombelMismatch: true,
                }
              )
            );
            continue;
          }

          const readyNewRows = analysis.rows.filter((r) => r.category === "READY_NEW");
          const conflictRows = analysis.rows.filter((r) => r.category === "CONFLICT");
          const canSend = readyNewRows.length > 0 || conflictRows.length > 0;
          const includeConflicts = pushNilaiDefaultChoice === "overwrite_all_diff" && conflictRows.length > 0;
          const toSend = [...readyNewRows, ...(includeConflicts ? conflictRows : [])];

          if (!canSend) {
            setSubjectNilaiStatuses((prev) => ({ ...prev, [subj.id]: "synced" }));
            reviewed.push(
              buildNonSendableReviewItem(subj, "Sudah sama semua.", {
                parsed: parsedSubj,
                targetPageUrl,
                readyNewCount: analysis.summary.readyNew,
                conflictCount: analysis.summary.conflict,
                sameCount: analysis.summary.same,
                blockedCount: analysis.summary.blocked,
              })
            );
            continue;
          }

          const ready = toSend.length > 0;
          if (!ready && conflictRows.length > 0) {
            setSubjectNilaiStatuses((prev) => ({ ...prev, [subj.id]: "conflict" }));
          }
          reviewed.push({
            subject: subj,
            ready,
            canSend,
            selected: ready,
            includeConflicts,
            parsed: parsedSubj,
            targetPageUrl,
            readyNewRows,
            conflictRows,
            toSend,
            readyNewCount: analysis.summary.readyNew,
            conflictCount: analysis.summary.conflict,
            sameCount: analysis.summary.same,
            blockedCount: analysis.summary.blocked,
            rombelMismatch: false,
            note: ready
              ? `${toSend.length} nilai siap dikirim (${analysis.summary.readyNew} baru, ${analysis.summary.conflict} konflik, ${analysis.summary.same} sama).`
              : `${analysis.summary.conflict} nilai berbeda — centang mapel atau pilih mode "Timpa semua perbedaan" untuk mengirim.`,
          });
        } catch (subjErr) {
          reviewed.push(
            buildNonSendableReviewItem(subj, subjErr instanceof Error ? subjErr.message : String(subjErr))
          );
        }
      }

      setBatchNilaiReviewItems(reviewed);
      setBatchNilaiReviewOpen(true);
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: "Review Kirim Semua Mapel Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function verifySubjectNilaiReadBack(params: {
    tabInfo: EraporTabInfo;
    subject: Subject;
    tpsList: TujuanPembelajaran[];
    sentRows: PushGradeDiffRow[];
    customUrl?: string;
  }): Promise<PostWriteVerificationResult | null> {
    if (!activeClass) return null;
    try {
      setProgressText(`Memverifikasi read-back nilai ${params.subject.name} pasca-kirim...`);
      eraporTemplateCacheRef.current.delete(
        `${params.tabInfo.origin || ""}::${activeClass.id}::${params.subject.id}`
      );
      const readBack = await loadEraporNilaiForSubject({
        tab: params.tabInfo,
        subject: params.subject,
        wandroneTps: params.tpsList,
        customUrl: params.customUrl || "",
        allowShadow: true,
        forceRefresh: true,
      });
      if (!readBack.parsed) return null;
      const actualByNisn = new Map<string, string>();
      const actualByName = new Map<string, string>();
      for (const st of readBack.parsed.students) {
        const scoreStr =
          st.existingScore !== null && st.existingScore !== undefined ? String(st.existingScore) : "";
        const nn = normalizeNisn(st.nisn);
        if (nn) actualByNisn.set(nn, scoreStr);
        const nm = normalizeStudentName(st.studentName);
        if (nm) actualByName.set(nm, scoreStr);
      }
      const expected = params.sentRows.map((r) => ({
        key: r.studentEnrollmentId || r.studentName,
        studentName: r.studentName,
        nisn: r.nisn,
        expectedValue: String(r.wandroneScore ?? ""),
      }));
      const res = verifyPostWriteDiff(expected, actualByNisn, actualByName);
      setPostPushVerify({ subjectName: params.subject.name, result: res });
      return res;
    } catch {
      return null;
    }
  }

  async function executeBatchPushAllSubjectsNilai(confirmedItems?: BatchNilaiReviewItem[]) {
    if (!selectedTab || !activeClass || subjects.length === 0) return;
    if (!preflight.canOperate) {
      notifySyncOutcome({
        status: "warning",
        direction: "push",
        title: "Kirim Semua Mapel Belum Siap",
        message: preflight.hardBlocks[0] || "Prasyarat koneksi Tab E-Raport Dapodik belum terpenuhi.",
      });
      return;
    }
    const sourceItems = confirmedItems && confirmedItems.length > 0 ? confirmedItems : batchNilaiReviewItems;
    const queue = sourceItems.filter((it) => it.selected && it.ready && it.parsed && it.targetPageUrl && it.toSend.length > 0);
    if (queue.length === 0) {
      notifySyncOutcome({
        status: "warning",
        direction: "push",
        title: "Tidak Ada Mapel Dipilih",
        message: "Pilih minimal 1 mata pelajaran siap kirim sebelum melanjutkan pengiriman batch.",
      });
      return;
    }
    if (!beginBusyAction("batch_push_nilai", `Mengirim Nilai & T/R untuk ${queue.length} mapel terpilih...`)) {
      return;
    }
    setBatchNilaiReviewOpen(false);
    setBannerErr(null);
    setBannerMsg(null);
    const items: { subjectName: string; status: "synced" | "skipped" | "error"; note: string }[] = [];
    setBatchPushReport({ running: true, kind: "nilai", done: 0, total: queue.length, items: [] });

    try {
      const freshTab = await assertTabSessionFresh();

      for (let i = 0; i < queue.length; i++) {
        const entry = queue[i];
        const subj = entry.subject;
        const parsedSubj = entry.parsed!;
        const targetPageUrl = entry.targetPageUrl!;
        const toSend = entry.toSend;
        setProgressText(`Batch Kirim Nilai (${i + 1}/${queue.length}): ${subj.name}...`);
        try {
          const tpUuids = parsedSubj.tpColumns.map((c) => c.tpUuid);
          const submitRes = await shadowSubmitNilaiWeb({
            tabId: freshTab.tabId,
            pageUrl: targetPageUrl,
            className: activeClass.name,
            subjectName: subj.name,
            subjectCode: subj.code || "",
            dapodikCode: inferDapodikSubjectCode(subj) || "",
            includeDescription: pushIncludeDescription,
            deskripsiCandidateUrls: collectCandidateRouteUrls("deskripsi", freshTab, siteMap),
            useActiveTab: !useShadowTab,
            rows: toSend.map((row) => {
              const flagsObj = pushIncludeTr ? row.wandroneTpStatuses : row.eraporTpStatuses ?? {};
              return {
                nisn: row.nisn,
                name: row.studentName,
                score: row.wandroneScore ?? 0,
                predicate: row.wandronePredicate,
                predicateLabel: row.wandronePredicateLabel,
                tpOptimalFlags: parsedSubj.tpColumns.map((col) => flagsObj[col.colIndex] === "T"),
                tpNeedsHelpFlags: parsedSubj.tpColumns.map((col) => flagsObj[col.colIndex] === "R"),
                tpUuids,
                highestDescription: pushIncludeDescription ? row.wandroneHighestDescription : undefined,
                lowestDescription: pushIncludeDescription ? row.wandroneLowestDescription : undefined,
                finalDescription: pushIncludeDescription ? row.wandroneDescription : undefined,
                isManualDescription: row.isManualDescription,
              };
            }),
          });
          if (submitRes.sessionExpired) {
            throw new Error(submitRes.error || "Sesi login guru habis di tengah batch.");
          }
          if (!submitRes.ok) {
            items.push({ subjectName: subj.name, status: "error", note: submitRes.error || "Gagal kirim web." });
          } else {
            const batchSubjTps = allTps.filter(
              (t) =>
                t.subject_id === subj.id &&
                t.grade_level_id === activeClass.grade_level_id &&
                (!activeYear || t.target_semester === activeYear.semester)
            );
            const verifyRes = await verifySubjectNilaiReadBack({
              tabInfo: freshTab,
              subject: subj,
              tpsList: batchSubjTps,
              sentRows: toSend,
            });
            if (verifyRes && !verifyRes.passed && verifyRes.verifiedCount === 0) {
              setSubjectNilaiStatuses((prev) => ({ ...prev, [subj.id]: "conflict" }));
              items.push({
                subjectName: subj.name,
                status: "error",
                note: `Nilai di E-Raport Dapodik belum berubah saat baca-ulang (0/${verifyRes.checkedCount} cocok).`,
              });
            } else {
              const hasPartialDiff = Boolean(verifyRes && !verifyRes.passed);
              setSubjectNilaiStatuses((prev) => ({
                ...prev,
                [subj.id]: hasPartialDiff || submitRes.unmatchedStudents?.length ? "conflict" : "synced",
              }));
              const pts = await appendRestorePoint({
                direction: "push",
                dataType: "nilai",
                title: `Batch Nilai Web ${subj.name} (${submitRes.filledCount || toSend.length} siswa)`,
                summary: hasPartialDiff
                  ? `${verifyRes!.verifiedCount}/${verifyRes!.checkedCount} nilai terverifikasi berubah lewat batch (${verifyRes!.mismatchCount} selisih).`
                  : `${submitRes.filledCount || toSend.length} nilai dikirim melalui batch semua mapel.`,
                classId: activeClass.id,
                className: activeClass.name,
                academicYearId,
                academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
                subjectId: subj.id,
                subjectName: subj.name,
                eraporOrigin: freshTab.origin,
                canAutoRollback: false,
                diffItems: toSend.map((r) => ({
                  label: r.studentName,
                  sublabel: `NISN ${r.nisn || "-"}`,
                  beforeText: r.eraporScore !== null ? String(r.eraporScore) : "(Kosong)",
                  afterText: String(r.wandroneScore ?? "-"),
                })),
              });
              setRestorePoints(pts);
              const verifyTag = verifyRes
                ? verifyRes.passed
                  ? ` · Baca-ulang ${verifyRes.verifiedCount}/${verifyRes.checkedCount} cocok`
                  : ` · Baca-ulang ${verifyRes.verifiedCount}/${verifyRes.checkedCount} cocok (${verifyRes.mismatchCount} selisih)`
                : "";
              items.push({
                subjectName: subj.name,
                status: hasPartialDiff ? "error" : "synced",
                note: `${submitRes.filledCount || toSend.length} nilai diproses${
                  submitRes.unmatchedStudents?.length ? ` (${submitRes.unmatchedStudents.length} tidak cocok)` : ""
                }${verifyTag}.`,
              });
            }
          }
        } catch (subjErr) {
          const msg = subjErr instanceof Error ? subjErr.message : String(subjErr);
          if (/sesi login|session/i.test(msg)) throw subjErr;
          items.push({ subjectName: subj.name, status: "error", note: msg });
        }
        setBatchPushReport({ running: true, kind: "nilai", done: i + 1, total: queue.length, items: [...items] });
      }

      const okCnt = items.filter((x) => x.status === "synced").length;
      const errCnt = items.filter((x) => x.status === "error").length;
      setBatchPushReport({ running: false, kind: "nilai", done: queue.length, total: queue.length, items });
      notifySyncOutcome({
        status: errCnt > 0 && okCnt === 0 ? "error" : errCnt > 0 ? "warning" : "success",
        direction: "push",
        title:
          errCnt > 0 && okCnt === 0
            ? "Batch Kirim Semua Mapel Gagal"
            : errCnt > 0
            ? "Batch Kirim Semua Mapel Selesai Sebagian"
            : "Batch Kirim Semua Mapel Berhasil",
        message: `Batch Kirim Semua Mapel selesai: ${okCnt} mapel sukses/sesuai, ${errCnt} gagal.`,
        details: items.map(
          (x) => `[${x.status === "error" ? "GAGAL" : "OK"}] ${x.subjectName}${x.note ? ` — ${x.note}` : ""}`
        ),
      });
    } catch (e) {
      setBatchPushReport((prev) => (prev ? { ...prev, running: false } : null));
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: "Batch Kirim Semua Mapel Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  const siswaDraftStorageKey = `wandrone_siswa_kelengkapan_v1:${effectiveSchoolId || "noschool"}:${
    activeClass?.id || "noclass"
  }`;

  function persistSiswaDrafts(rows: PushSiswaKelengkapanRow[]) {
    try {
      const payload: Record<string, Partial<SiswaKelengkapanFields>> = {};
      for (const r of rows) {
        const changed = computeSiswaChangedFields(r, true);
        if (Object.keys(changed).length > 0) {
          payload[r.pesertaDidikId] = changed;
        }
      }
      if (Object.keys(payload).length === 0) {
        localStorage.removeItem(siswaDraftStorageKey);
      } else {
        localStorage.setItem(siswaDraftStorageKey, JSON.stringify(payload));
      }
    } catch {
      // ignore storage errors
    }
  }

  function updatePushSiswaField(
    pesertaDidikId: string,
    field: keyof SiswaKelengkapanFields,
    value: string
  ) {
    setPushSiswaRows((prev) => {
      const next = prev.map((r) => {
        if (r.pesertaDidikId !== pesertaDidikId) return r;
        const updated: PushSiswaKelengkapanRow = {
          ...r,
          draft: { ...r.draft, [field]: value },
        };
        updated.selected = Object.keys(computeSiswaChangedFields(updated, pushSiswaSyncName)).length > 0;
        return updated;
      });
      persistSiswaDrafts(next);
      return next;
    });
  }

  function applyBulkSiswaAction(mode: "defaults" | "status" | "diterima" | "sekolah_asal") {
    setPushSiswaRows((prev) => {
      const next = prev.map((r) => {
        const d = { ...r.draft };
        if (mode === "defaults") {
          if (!d.status_dalam_kel.trim()) d.status_dalam_kel = "Anak Kandung";
          if (!d.diterima_kelas.trim()) d.diterima_kelas = "I";
          if (!d.alamat_ortu.trim() && d.alamat_siswa.trim()) d.alamat_ortu = d.alamat_siswa.trim();
        } else if (mode === "status") {
          if (!d.status_dalam_kel.trim()) d.status_dalam_kel = bulkStatusKeluarga;
        } else if (mode === "diterima") {
          if (!d.diterima_kelas.trim()) d.diterima_kelas = bulkDiterimaKelas;
        } else if (mode === "sekolah_asal") {
          if (!d.sekolah_asal.trim() && bulkSekolahAsal.trim()) d.sekolah_asal = bulkSekolahAsal.trim();
        }
        const updated: PushSiswaKelengkapanRow = { ...r, draft: d };
        updated.selected = Object.keys(computeSiswaChangedFields(updated, pushSiswaSyncName)).length > 0;
        return updated;
      });
      persistSiswaDrafts(next);
      return next;
    });
  }

  async function executePushSiswa() {
    if (!selectedTab || !activeClass || !pushSiswaPageUrl) return;
    const rowsToSubmit = pushSiswaRows
      .filter((r) => r.selected)
      .map((r) => ({
        row: r,
        fields: computeSiswaChangedFields(r, pushSiswaSyncName),
      }))
      .filter((item) => Object.keys(item.fields).length > 0);

    if (rowsToSubmit.length === 0) {
      setBannerErr("Pilih minimal 1 siswa yang memiliki perubahan kelengkapan untuk dikirim.");
      return;
    }

    if (
      !beginBusyAction(
        "exec_push",
        `Mengirim pembaruan kelengkapan ${rowsToSubmit.length} siswa ke /data_siswa_walas (${
          useShadowTab ? "Tab Bayangan" : "Tab Utama"
        })...`
      )
    ) {
      return;
    }
    setBannerErr(null);
    setBannerMsg(null);

    try {
      const freshTab = await assertTabSessionFresh();
      const submitRes = await shadowSubmitSiswaKelengkapan({
        tabId: freshTab.tabId,
        pageUrl: pushSiswaPageUrl,
        rows: rowsToSubmit.map(({ row, fields }) => ({
          pesertaDidikId: row.pesertaDidikId,
          nisn: row.nisn,
          name: row.studentName,
          fields,
        })),
        useActiveTab: !useShadowTab,
      });

      if (submitRes.sessionExpired) {
        throw new Error(submitRes.error || "Sesi login guru di Tab E-Raport Dapodik habis.");
      }

      const updatedIdSet = new Set(submitRes.updatedIds || []);
      const succeededItems = rowsToSubmit.filter(({ row }) => updatedIdSet.has(row.pesertaDidikId));
      const failedItems = submitRes.failedItems || [];

      if (succeededItems.length > 0) {
        const pts = await appendRestorePoint({
          direction: "push",
          dataType: "siswa",
          title: `Update Kelengkapan Siswa (${succeededItems.length} siswa)`,
          summary: `Memperbarui data kelengkapan ${succeededItems.length} siswa di /data_siswa_walas E-Raport Dapodik.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          eraporOrigin: freshTab.origin,
          canAutoRollback: false,
          rollbackLimitNote:
            "Perubahan kelengkapan siswa pada /data_siswa_walas E-Raport Dapodik langsung disimpan ke server Dapodik. Gunakan menu Update Data Siswa di Tab E-Raport Dapodik jika ingin mengubah kembali.",
          diffItems: succeededItems.map(({ row, fields }) => {
            const changedKeys = Object.keys(fields) as (keyof SiswaKelengkapanFields)[];
            return {
              label: row.studentName,
              sublabel: `NISN: ${row.nisn || "-"}`,
              beforeText: changedKeys
                .map((k) => `${k}: ${(row.eraporCurrent[k] || "").trim() || "(Kosong)"}`)
                .join(" · "),
              afterText: changedKeys
                .map((k) => `${k}: ${(fields[k] || "").trim() || "(Kosong)"}`)
                .join(" · "),
            };
          }),
        });
        setRestorePoints(pts);

        setPushSiswaRows((prev) => {
          const next = prev.map((r) => {
            if (!updatedIdSet.has(r.pesertaDidikId)) return r;
            const sent = computeSiswaChangedFields(r, pushSiswaSyncName);
            return {
              ...r,
              eraporCurrent: { ...r.eraporCurrent, ...sent },
              selected: false,
            };
          });
          persistSiswaDrafts(next);
          return next;
        });

        setLastCompletedStage({
          subjectId: "",
          subjectName: activeClass.name,
          kind: "siswa",
          detail: `${succeededItems.length} siswa berhasil diperbarui pada /data_siswa_walas E-Raport Dapodik.`,
        });
      }

      if (failedItems.length > 0 && succeededItems.length === 0) {
        throw new Error(failedItems[0].reason || "Gagal mengirim update kelengkapan siswa.");
      }

      if (failedItems.length > 0) {
        notifySyncOutcome({
          status: "warning",
          direction: "push",
          title: "Kirim Kelengkapan Siswa Selesai Sebagian",
          message: `Berhasil memperbarui ${succeededItems.length} siswa. ${failedItems.length} siswa gagal (${failedItems
            .slice(0, 3)
            .map((f) => `${f.name}: ${f.reason}`)
            .join("; ")}).`,
          details: failedItems.map((f) => `${f.name}: ${f.reason}`),
        });
      } else {
        setPushAnalyzedKind(null);
        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: "Kirim Kelengkapan Siswa Berhasil",
          message: `Berhasil memperbarui kelengkapan ${succeededItems.length} siswa di /data_siswa_walas Tab E-Raport Dapodik!`,
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: "Kirim Kelengkapan Siswa Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function executePushNilai() {
    setConfirmOverwriteOpen(false);
    if (!selectedTab || !parsedTemplate || !activeClass || !selectedSubject || (!loadedTemplateBuffer && !pushNilaiWebPageUrl)) {
      return;
    }

    if (!beginBusyAction("exec_push", `Memproses pengiriman nilai ${selectedSubject.name}...`)) {
      return;
    }
    setBannerErr(null);
    setBannerMsg(null);
    let pullBackApplied = false;

    const runPostPushVerification = (
      tabInfo: EraporTabInfo,
      sentRows: PushGradeDiffRow[]
    ): Promise<PostWriteVerificationResult | null> =>
      verifySubjectNilaiReadBack({
        tabInfo,
        subject: selectedSubject,
        tpsList: subjectTps,
        sentRows,
        customUrl: customTemplateUrl,
      });

    try {
      const freshTab = await assertTabSessionFresh();

      // 1. Handle conflict pull-back rows first (and save restore point if any!)
      if (pullBackConflictRows.length > 0) {
        setProgressText(`Menarik ${pullBackConflictRows.length} nilai pilihan ke E-Raport WanDrone...`);
        const gradeMap = new Map(gradeRows.map((g) => [g.student_enrollment_id, g]));
        const previousGrades = pullBackConflictRows.map((r) => {
          const prev = gradeMap.get(r.studentEnrollmentId!);
          return prev
            ? snapshotGradeForRestore(prev)
            : {
                student_enrollment_id: r.studentEnrollmentId!,
                student_name: r.studentName,
                final_score: null,
                highest_tp_id: null,
                lowest_tp_id: null,
                optimal_tp_ids: [],
                improvement_tp_ids: [],
                highest_description: null,
                lowest_description: null,
                final_description: null,
                is_manual_override: false,
              };
        });

        await api.saveSubjectGrades(
          academicYearId,
          selectedSubject.id,
          "AKHIR_SEMESTER",
          pullBackConflictRows.map((r) => {
            const prev = gradeMap.get(r.studentEnrollmentId!);
            const mappedFlags = mapEraporTpFlagsToWandroneIds(
              r.eraporTpStatuses,
              parsedTemplate.tpColumns,
              subjectTps
            );
            return {
              student_enrollment_id: r.studentEnrollmentId!,
              final_score: r.eraporScore,
              highest_tp_id: mappedFlags.optimalTpIds[0] ?? null,
              lowest_tp_id: mappedFlags.improvementTpIds[0] ?? null,
              optimal_tp_ids: mappedFlags.optimalTpIds,
              improvement_tp_ids: mappedFlags.improvementTpIds,
              highest_description: prev?.highest_description ?? null,
              lowest_description: prev?.lowest_description ?? null,
              final_description: prev?.final_description ?? null,
              is_manual_override: prev?.is_manual_override ?? false,
            };
          })
        );
        pullBackApplied = true;

        const pullPoints = await appendRestorePoint({
          direction: "pull",
          dataType: "nilai",
          title: `Tarik Balik Konflik Nilai ${selectedSubject.name}`,
          summary: `Mengambil ${pullBackConflictRows.length} nilai dari E-Raport Dapodik ke E-Raport WanDrone.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          subjectId: selectedSubject.id,
          subjectName: selectedSubject.name,
          eraporOrigin: freshTab.origin,
          canAutoRollback: true,
          diffItems: pullBackConflictRows.map((r) => ({
            label: r.studentName,
            sublabel: `NISN: ${r.nisn || "-"}`,
            beforeText: r.wandroneScore !== null ? String(r.wandroneScore) : "(Kosong)",
            afterText: r.eraporScore !== null ? String(r.eraporScore) : "(Kosong)",
          })),
          wandroneRollback: { previousGrades },
        });
        setRestorePoints(pullPoints);
      }

      if (actionablePushRows.length === 0) {
        const reloaded = await api.listSubjectGrades(
          academicYearId,
          activeClass.id,
          selectedSubject.id,
          "AKHIR_SEMESTER"
        );
        setGradeRows(reloaded);
        onRefresh?.();
        setPushAnalyzedKind(null);
        notifySyncOutcome({
          status: "success",
          direction: "pull",
          title: `Tarik Nilai ${selectedSubject.name} Berhasil`,
          message: `${pullBackConflictRows.length} nilai berhasil ditarik dari E-Raport Dapodik ke E-Raport WanDrone.`,
        });
        return;
      }

      // 2. Jalur Utama Tanpa Excel: kirim langsung via Form Input Nilai Web (/input_nil_rapor) bila tersedia
      if (pushNilaiWebPageUrl && !loadedTemplateBuffer) {
        setProgressText(
          `Mengisi & menyimpan Nilai, T/R${pushIncludeDescription ? " & Deskripsi" : ""} (${selectedSubject.name}) langsung ke Input Nilai E-Raport Dapodik...`
        );
        const webTpUuids = parsedTemplate.tpColumns.map((col) => col.tpUuid);
        const webRowsPayload = actionablePushRows.map((row) => {
          const flagsObj = pushIncludeTr ? row.wandroneTpStatuses : row.eraporTpStatuses ?? {};
          const tpOptimalFlags = parsedTemplate.tpColumns.map((col) => flagsObj[col.colIndex] === "T");
          const tpNeedsHelpFlags = parsedTemplate.tpColumns.map((col) => flagsObj[col.colIndex] === "R");
          return {
            nisn: row.nisn,
            name: row.studentName,
            score: row.wandroneScore ?? 0,
            predicate: row.wandronePredicate,
            predicateLabel: row.wandronePredicateLabel,
            tpOptimalFlags,
            tpNeedsHelpFlags,
            tpUuids: webTpUuids,
            highestDescription: pushIncludeDescription ? row.wandroneHighestDescription : undefined,
            lowestDescription: pushIncludeDescription ? row.wandroneLowestDescription : undefined,
            finalDescription: pushIncludeDescription ? row.wandroneDescription : undefined,
            isManualDescription: row.isManualDescription,
          };
        });
        const previousWebRows = actionablePushRows.map((r) => ({
          nisn: r.nisn,
          name: r.studentName,
          score: r.eraporScore,
          tpOptimalFlags: parsedTemplate.tpColumns.map((col) => r.eraporTpStatuses?.[col.colIndex] === "T"),
          tpNeedsHelpFlags: parsedTemplate.tpColumns.map((col) => r.eraporTpStatuses?.[col.colIndex] === "R"),
          tpUuids: webTpUuids,
          highestDescription: r.eraporHighestDescription ?? undefined,
          lowestDescription: r.eraporLowestDescription ?? undefined,
          finalDescription: r.eraporDescription ?? undefined,
        }));
        const webSubmitRes = await shadowSubmitNilaiWeb({
          tabId: freshTab.tabId,
          pageUrl: pushNilaiWebPageUrl,
          rows: webRowsPayload,
          className: activeClass.name,
          subjectName: selectedSubject.name,
          subjectCode: selectedSubject.code || "",
          dapodikCode: inferDapodikSubjectCode(selectedSubject) || "",
          includeDescription: pushIncludeDescription,
          deskripsiCandidateUrls: collectCandidateRouteUrls("deskripsi", freshTab, siteMap),
          useActiveTab: !useShadowTab,
        });
        if (webSubmitRes.sessionExpired) {
          throw new Error(webSubmitRes.error || "Sesi login guru di E-Raport Dapodik habis.");
        }
        if (!webSubmitRes.ok) {
          throw new Error(webSubmitRes.error || "Gagal menyimpan nilai melalui form web E-Raport Dapodik.");
        }

        const sentCount = webSubmitRes.filledCount || actionablePushRows.length;
        const sentDescCount = webSubmitRes.descriptionFilledCount || 0;
        const unmatchedList = webSubmitRes.unmatchedStudents || [];
        const verifyRes = await runPostPushVerification(freshTab, actionablePushRows);

        if (verifyRes && !verifyRes.passed && verifyRes.verifiedCount === 0) {
          setSubjectNilaiStatuses((prev) => ({ ...prev, [selectedSubject.id]: "conflict" }));
          throw new Error(
            `Pengiriman diproses, namun hasil baca-ulang menunjukkan nilai di E-Raport Dapodik belum berubah (0/${verifyRes.checkedCount} cocok). Coba pilih Mode Navigasi "Buka langsung di Tab E-Raport Dapodik utama" atau periksa apakah halaman e-Rapor memerlukan konfirmasi manual.`
          );
        }

        const hasPartialDiff = Boolean(verifyRes && !verifyRes.passed);
        const descSummaryNote =
          sentDescCount > 0
            ? ` + ${sentDescCount} deskripsi capaian (${webSubmitRes.descriptionMode === "edit_page" ? "editor deskripsi" : "form inline"})`
            : pushIncludeDescription
            ? " (deskripsi dibentuk otomatis dari T/R oleh E-Raport Dapodik)"
            : "";

        const nextPoints = await appendRestorePoint({
          direction: "push",
          dataType: "nilai",
          title: `Kirim Nilai Web ${selectedSubject.name} (${
            hasPartialDiff ? `${verifyRes!.verifiedCount}/${verifyRes!.checkedCount}` : sentCount
          } siswa)`,
          summary: hasPartialDiff
            ? `${verifyRes!.verifiedCount}/${verifyRes!.checkedCount} nilai terverifikasi berubah (${verifyRes!.mismatchCount} selisih)${descSummaryNote}.`
            : `${sentCount} nilai + T/R${descSummaryNote} disimpan langsung lewat Input Nilai Web E-Raport Dapodik.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          subjectId: selectedSubject.id,
          subjectName: selectedSubject.name,
          eraporOrigin: freshTab.origin,
          canAutoRollback: true,
          diffItems: actionablePushRows.map((r) => ({
            label: r.studentName,
            sublabel: `NISN: ${r.nisn || "-"} · ${r.wandronePredicateLabel}`,
            beforeText:
              r.eraporScore !== null
                ? `${r.eraporScore} (${r.eraporPredicateLabel} · ${r.eraporTpSummary})${
                    r.eraporDescription ? ` · ${r.eraporDescription}` : ""
                  }`
                : "(Kosong)",
            afterText: `${r.wandroneScore} (${r.wandronePredicateLabel} · ${r.wandroneTpSummary})${
              pushIncludeDescription && r.wandroneDescription ? ` · ${r.wandroneDescription}` : ""
            }`,
          })),
          eraporWebRollback: {
            kind: "nilai",
            subjectName: selectedSubject.name,
            previousRows: previousWebRows as Record<string, unknown>[],
          },
        });
        setRestorePoints(nextPoints);
        setSubjectNilaiStatuses((prev) => ({
          ...prev,
          [selectedSubject.id]: unmatchedList.length > 0 || hasPartialDiff ? "conflict" : "synced",
        }));
        if (!hasPartialDiff) {
          setLastCompletedStage({
            subjectId: selectedSubject.id,
            subjectName: selectedSubject.name,
            kind: "nilai",
          });
        }
        setPushAnalyzedKind(null);
        const verifyNote = verifyRes
          ? verifyRes.passed
            ? ` · Verifikasi baca-ulang 100% cocok (${verifyRes.verifiedCount}/${verifyRes.checkedCount}).`
            : ` · Verifikasi baca-ulang: ${verifyRes.verifiedCount}/${verifyRes.checkedCount} cocok, ${verifyRes.mismatchCount} selisih.`
          : "";
        if (unmatchedList.length > 0) {
          notifySyncOutcome({
            status: "warning",
            direction: "push",
            title: `Kirim Nilai ${selectedSubject.name} Selesai Sebagian`,
            message: `${sentCount} nilai terkirim, namun ${unmatchedList.length} siswa tidak ditemukan di form web: ${unmatchedList
              .slice(0, 5)
              .join(", ")}.`,
            details: unmatchedList.map((name) => `Tidak ditemukan di form web: ${name}`),
          });
        } else {
          notifySyncOutcome({
            status: hasPartialDiff ? "warning" : "success",
            direction: "push",
            title: hasPartialDiff
              ? `Kirim Nilai ${selectedSubject.name} Ada Selisih`
              : `Kirim Nilai ${selectedSubject.name} Berhasil`,
            message:
              (sentDescCount > 0
                ? `Berhasil mengirim ${sentCount} nilai, T/R & ${sentDescCount} deskripsi capaian (${selectedSubject.name}) langsung ke E-Raport Dapodik!`
                : `Berhasil mengirim ${sentCount} nilai & T/R (${selectedSubject.name}) langsung ke Input Nilai E-Raport Dapodik!`) +
              verifyNote,
          });
        }
        return;
      }

      if (!loadedTemplateBuffer) {
        throw new Error("Buffer template Excel belum siap untuk mode unggah file.");
      }

      // 2B. Jalur Cadangan Excel injection respecting per-row choices
      setProgressText("Menyiapkan paket nilai tervalidasi & titik pemulihan...");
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
            ? pushIncludeTr
              ? row.wandroneTpStatuses
              : orig?.existingTpStatuses ?? {}
            : orig?.existingTpStatuses ?? {},
          validStatus: row.validStatus,
          highestDescription:
            shouldWrite && pushIncludeDescription
              ? row.wandroneHighestDescription
              : orig?.existingHighestDescription ?? null,
          lowestDescription:
            shouldWrite && pushIncludeDescription
              ? row.wandroneLowestDescription
              : orig?.existingLowestDescription ?? null,
          description:
            shouldWrite && pushIncludeDescription
              ? row.wandroneDescription
              : orig?.existingDescription ?? null,
        };
      });

      const outBuffer = await injectEraporNilaiExcel({
        templateBuffer: loadedTemplateBuffer,
        rows: rowsForExcel,
        tpColumns: parsedTemplate.tpColumns,
      });

      setProgressText("Memeriksa form upload Nilai resmi di Tab E-Raport Dapodik...");
      const uploadForm = await resolveUploadFormStrict({
        freshTab,
        kind: "nilai",
        subject: selectedSubject,
      });

      const originalTemplateBase64 = arrayBufferToBase64(loadedTemplateBuffer);
      const finalizeNilaiUploadSuccess = async (usedForm: EraporFormInfo) => {
        const nextPoints = await appendRestorePoint({
          direction: "push",
          dataType: "nilai",
          title: `Kirim Nilai ${selectedSubject.name} (${actionablePushRows.length} siswa)`,
          summary: `${actionablePushRows.length} nilai & T/R dikirim ke E-Raport Dapodik (${overwriteConflictRows.length} menimpa nilai lama).`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          subjectId: selectedSubject.id,
          subjectName: selectedSubject.name,
          eraporOrigin: freshTab.origin,
          canAutoRollback: true,
          diffItems: actionablePushRows.map((r) => ({
            label: r.studentName,
            sublabel: `NISN: ${r.nisn || "-"} · ${r.wandronePredicateLabel}`,
            beforeText:
              r.eraporScore !== null
                ? `${r.eraporScore} (${r.eraporPredicateLabel} · ${r.eraporTpSummary})${
                    r.eraporDescription ? ` · ${r.eraporDescription}` : ""
                  }`
                : "(Kosong)",
            afterText: `${r.wandroneScore} (${r.wandronePredicateLabel} · ${r.wandroneTpSummary})${
              pushIncludeDescription && r.wandroneDescription ? ` · ${r.wandroneDescription}` : ""
            }`,
          })),
          eraporRollback: {
            originalTemplateBase64,
            fileName: `restore_nilai_${selectedSubject.code}_lama.xlsx`,
            formAction: usedForm.action,
            formMethod: usedForm.method,
            fileFieldName: usedForm.fileFieldName,
            hiddenFields: usedForm.hiddenFields,
          },
        });
        setRestorePoints(nextPoints);

        setSubjectNilaiStatuses((prev) => ({ ...prev, [selectedSubject.id]: "synced" }));
        setLastCompletedStage({
          subjectId: selectedSubject.id,
          subjectName: selectedSubject.name,
          kind: "nilai",
        });
        setPushAnalyzedKind(null);
        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: `Kirim Nilai ${selectedSubject.name} Berhasil`,
          message: `Berhasil mengirim ${actionablePushRows.length} nilai (${selectedSubject.name}) ke Tab E-Raport Dapodik! Titik pemulihan tercatat di Konsol Riwayat.`,
        });
      };

      if (uploadForm) {
        setProgressText(`Mengirim ke E-Raport Dapodik melalui form resmi (${uploadForm.action})...`);
        const uploadRes = await uploadFileToEraporForm({
          tabId: freshTab.tabId,
          uploadForm,
          kind: "nilai",
          subject: selectedSubject,
          fileName: `f_nilai_${selectedSubject.code}_wandrone_sync.xlsx`,
          buffer: outBuffer,
        });

        if (uploadRes.sessionExpired) {
          throw new Error(uploadRes.error || "Sesi login guru di E-Raport Dapodik habis.");
        }
        if (!uploadRes.ok) {
          throw new Error(uploadRes.error || "Gagal mengunggah ke endpoint form E-Raport Dapodik.");
        }

        await finalizeNilaiUploadSuccess(uploadForm);
        await runPostPushVerification(freshTab, actionablePushRows);
      } else {
        const fillTpUuids = parsedTemplate.tpColumns.map((col) => col.tpUuid);
        const fillRes = await fillActivePageInputs(
          freshTab.tabId,
          actionablePushRows.map((r) => {
            const flagsObj = pushIncludeTr ? r.wandroneTpStatuses : r.eraporTpStatuses ?? {};
            return {
              nisn: r.nisn,
              name: r.studentName,
              score: r.wandroneScore,
              tpOptimalFlags: parsedTemplate.tpColumns.map((col) => flagsObj[col.colIndex] === "T"),
              tpNeedsHelpFlags: parsedTemplate.tpColumns.map((col) => flagsObj[col.colIndex] === "R"),
              tpUuids: fillTpUuids,
              highestDescription: pushIncludeDescription ? r.wandroneHighestDescription : undefined,
              lowestDescription: pushIncludeDescription ? r.wandroneLowestDescription : undefined,
              finalDescription: pushIncludeDescription ? r.wandroneDescription : undefined,
            };
          })
        );
        if (fillRes.ok) {
          const nextPoints = await appendRestorePoint({
            direction: "push",
            dataType: "nilai",
            title: `Isi Kolom Nilai ${selectedSubject.name} (${fillRes.filledCount} siswa)`,
            summary: `Mengisi ${fillRes.filledCount} kolom nilai${pushIncludeDescription ? " & deskripsi" : ""} langsung pada Tab E-Raport Dapodik.`,
            classId: activeClass.id,
            className: activeClass.name,
            academicYearId,
            academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
            subjectId: selectedSubject.id,
            subjectName: selectedSubject.name,
            eraporOrigin: freshTab.origin,
            canAutoRollback: true,
            diffItems: actionablePushRows.map((r) => ({
              label: r.studentName,
              sublabel: `NISN: ${r.nisn || "-"} · ${r.wandronePredicateLabel}`,
              beforeText: r.eraporScore !== null ? String(r.eraporScore) : "(Kosong)",
              afterText: `${r.wandroneScore} (${r.wandronePredicateLabel})${
                pushIncludeDescription && r.wandroneDescription ? ` · ${r.wandroneDescription}` : ""
              }`,
            })),
            eraporRollback: {
              originalTemplateBase64,
              fileName: `restore_nilai_${selectedSubject.code}_lama.xlsx`,
            },
          });
          setRestorePoints(nextPoints);
          setSubjectNilaiStatuses((prev) => ({ ...prev, [selectedSubject.id]: "synced" }));
          setLastCompletedStage({
            subjectId: selectedSubject.id,
            subjectName: selectedSubject.name,
            kind: "nilai",
          });
          setBannerMsg(
            `Berhasil mengisi langsung ${fillRes.filledCount} kolom nilai pada halaman Tab E-Raport Dapodik yang terbuka. Silakan klik tombol Simpan di Tab E-Raport Dapodik.`
          );
          notifySyncOutcome({
            status: "success",
            direction: "push",
            title: `Pengisian Nilai ${selectedSubject.name} Selesai`,
            message: `Berhasil mengisi langsung ${fillRes.filledCount} kolom nilai pada halaman Tab E-Raport Dapodik yang terbuka. Silakan klik tombol Simpan di Tab E-Raport Dapodik.`,
          });
        } else {
          setManualImportFallback({
            kind: "nilai",
            title: `Mode Import Manual — Nilai & T/R (${selectedSubject.name})`,
            subtitle: "Form upload Import Nilai maupun tabel Input Nilai Web otomatis belum ditemukan",
            reason:
              "Pengiriman otomatis dihentikan agar tidak salah sasaran ke form TP/Ekskul maupun kolom identitas siswa.",
            scopeNote:
              "Isolasi terjamin: file hanya mengisi kolom Nilai Akhir dan penanda TP (T/R) siswa yang dipilih.",
            menuGuide: "Import Nilai",
            fileName: `f_nilai_${selectedSubject.code}_siap_upload.xlsx`,
            summaryLabel: `${actionablePushRows.length} siswa siap diisi`,
            buffer: outBuffer,
            subject: selectedSubject,
            onSuccessComplete: finalizeNilaiUploadSuccess,
          });
        }
      }
    } catch (e) {
      if (pullBackApplied) {
        api
          .listSubjectGrades(academicYearId, activeClass.id, selectedSubject.id, "AKHIR_SEMESTER")
          .then(setGradeRows)
          .catch(() => null);
      }
      setBannerErr(e instanceof Error ? e.message : String(e));
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: `Kirim Nilai ${selectedSubject?.name || ""} Gagal`.trim(),
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }


  function rebuildOrphansList(
    nextRows: PushTpDiffRow[],
    prevOrphans: PushTpOrphanRow[],
    overrideOrphanAction?: { idKomp: string; action: PushTpOrphanAction }
  ): PushTpOrphanRow[] {
    const claimedIds = new Set(
      nextRows
        .filter((r) => (r.category === "SAME" || (r.includeInPush && r.action === "EDIT_IN_PLACE")) && r.targetEraporIdKomp)
        .map((r) => r.targetEraporIdKomp!)
    );
    const prevActionByKey = new Map(prevOrphans.map((o) => [o.key, o.action]));
    return pushTpEraporPool
      .filter((item, idx) => {
        const id = (item.idKomp || "").trim();
        if (id && claimedIds.has(id)) return false;
        if (!id) {
          const sameNorm = nextRows.some(
            (r) => r.category === "SAME" && r.existingEraporMatch === item.text
          );
          if (sameNorm) return false;
        }
        return idx >= 0;
      })
      .map((item, idx) => {
        const idKomp = (item.idKomp || "").trim();
        const key = idKomp ? `id:${idKomp}` : `idx:${idx}`;
        let action: PushTpOrphanAction = prevActionByKey.get(key) || "KEEP";
        if (overrideOrphanAction && overrideOrphanAction.idKomp && overrideOrphanAction.idKomp === idKomp) {
          action = overrideOrphanAction.action;
        }
        return {
          key,
          idKomp,
          tingkat: item.tingkat || "",
          fase: item.fase || "",
          semester: item.semester,
          text: item.text,
          status: item.status || "Aktif",
          action,
        };
      });
  }

  function applyPushTpRowsWithOrphans(nextRows: PushTpDiffRow[]) {
    setPushTpRows(nextRows);
    setPushTpOrphans((prevOrp) => rebuildOrphansList(nextRows, prevOrp));
  }

  function handleUpdatePushTpRowAction(
    tpId: string,
    nextAction: PushTpRowAction,
    targetIdKompOverride?: string | null
  ) {
    const targetId = targetIdKompOverride?.trim() || null;
    const pickedPoolItem = targetId
      ? pushTpEraporPool.find((p) => (p.idKomp || "").trim() === targetId) || null
      : null;

    const updated = pushTpRows.map((row) => {
      if (row.tpId === tpId) {
        if (nextAction === "KEEP") {
          return { ...row, action: "KEEP" as const, includeInPush: false };
        }
        if (nextAction === "ADD_NEW") {
          return {
            ...row,
            action: "ADD_NEW" as const,
            includeInPush: true,
            targetEraporIdKomp: null,
            existingEraporMatch: null,
            targetEraporMeta: null,
          };
        }
        const finalTargetId = targetId || row.targetEraporIdKomp || null;
        const poolItem =
          pickedPoolItem ||
          (finalTargetId
            ? pushTpEraporPool.find((p) => (p.idKomp || "").trim() === finalTargetId) || null
            : null);
        if (!finalTargetId || !poolItem) {
          return { ...row, action: "KEEP" as const, includeInPush: false };
        }
        return {
          ...row,
          action: "EDIT_IN_PLACE" as const,
          includeInPush: true,
          targetEraporIdKomp: finalTargetId,
          existingEraporMatch: poolItem.text,
          targetEraporMeta: {
            tingkat: poolItem.tingkat,
            fase: poolItem.fase,
            semester: poolItem.semester,
            status: poolItem.status,
          },
        };
      }

      // Pastikan satu UUID e-Rapor tidak diklaim ganda oleh dua baris EDIT_IN_PLACE
      if (
        nextAction === "EDIT_IN_PLACE" &&
        targetId &&
        row.action === "EDIT_IN_PLACE" &&
        row.targetEraporIdKomp === targetId
      ) {
        return {
          ...row,
          action: "KEEP" as const,
          includeInPush: false,
          targetEraporIdKomp: null,
          existingEraporMatch: null,
          targetEraporMeta: null,
        };
      }
      return row;
    });

    applyPushTpRowsWithOrphans(updated);
  }

  function handleUpdatePushTpOrphanAction(key: string, action: PushTpOrphanAction) {
    setPushTpOrphans((prev) => prev.map((o) => (o.key === key ? { ...o, action } : o)));
  }

  async function executePushTp() {
    if (!selectedTab || !selectedSubject || !activeGrade || !activeClass) return;
    const { editRows, addRows, orphanDeactivate, orphanDelete } = pushTpActionSummary;
    if (editRows.length + addRows.length + orphanDeactivate.length + orphanDelete.length === 0) {
      setBannerErr("Pilih minimal 1 perubahan TP untuk dikirim ke E-Raport Dapodik.");
      return;
    }

    const gradeLvlNum = activeGrade.grade_number;
    const defaultFase =
      activeGrade.phase_code || (gradeLvlNum <= 2 ? "A" : gradeLvlNum <= 4 ? "B" : "C");
    const defaultTingkat = String(gradeLvlNum);
    const subjById = new Map(subjectTps.map((t) => [t.id, t]));
    const pickedAddTps = addRows
      .map((r) => subjById.get(r.tpId))
      .filter((t): t is TujuanPembelajaran => Boolean(t));

    setConfirmPushTpReviewOpen(false);
    if (
      !beginBusyAction(
        "exec_push",
        `Menyiapkan sinkronisasi TP (${selectedSubject.name}) ke Tab E-Raport Dapodik...`
      )
    ) {
      return;
    }
    setBannerErr(null);
    try {
      const freshTab = await assertTabSessionFresh();
      const targetPageUrl =
        pushTpWebPageUrl ||
        siteMap?.routeUrls?.tp ||
        freshTab.detectedRoutes.tp?.url ||
        collectCandidateRouteUrls("tp", freshTab, siteMap)[0] ||
        "";

      const webEdits: ShadowTpEditItem[] = [
        ...editRows.map((r) => ({
          idKomp: r.targetEraporIdKomp!,
          expectedBeforeText: r.existingEraporMatch || undefined,
          tingkat: r.targetEraporMeta?.tingkat || defaultTingkat,
          fase: r.targetEraporMeta?.fase || defaultFase,
          semester: r.semester,
          newText: r.condensedText,
          status: "1" as const,
        })),
        ...orphanDeactivate.map((o) => ({
          idKomp: o.idKomp,
          expectedBeforeText: o.text,
          tingkat: o.tingkat || defaultTingkat,
          fase: o.fase || defaultFase,
          semester: o.semester || (activeYear?.semester === 2 ? 2 : 1),
          newText: o.text,
          status: "2" as const,
        })),
      ];
      const webAdds: ShadowTpAddItem[] = pickedAddTps.map((tp) => ({
        tingkat: defaultTingkat,
        fase: defaultFase,
        semester: tp.target_semester,
        description: condenseForEraporTp(tp.description),
        status: "1",
      }));
      const webDeletes: ShadowTpDeleteItem[] = orphanDelete.map((o) => ({
        idKomp: o.idKomp,
        expectedText: o.text,
      }));

      let webDone = false;
      let leftoverAddTps: TujuanPembelajaran[] = pickedAddTps;
      let webResultSummary = { edited: 0, deactivated: 0, deleted: 0, addedViaWeb: 0 };

      if (targetPageUrl && (webEdits.length > 0 || webDeletes.length > 0 || webAdds.length > 0)) {
        setProgressText(
          `Menjalankan pembaruan TP pada /tujuan_pembelajaran (${webEdits.length} edit/nonaktif, ${webAdds.length} tambah, ${webDeletes.length} hapus)...`
        );
        const webRes = await shadowSyncTpWeb({
          tabId: freshTab.tabId,
          pageUrl: targetPageUrl,
          subjectName: selectedSubject.name,
          subjectCode: selectedSubject.code || "",
          dapodikCode: inferDapodikSubjectCode(selectedSubject) || "",
          edits: webEdits,
          adds: webAdds,
          deletes: webDeletes,
          useActiveTab: !useShadowTab,
        });

        if (webRes.sessionExpired) {
          throw new Error(webRes.error || "Sesi login guru di Tab E-Raport Dapodik habis.");
        }

        if (webRes.ok) {
          webDone = true;
          const editedSet = new Set(webRes.editedIds || []);
          const actualEdited = editRows.filter((r) => editedSet.has(r.targetEraporIdKomp!)).length;
          const actualDeactivated = orphanDeactivate.filter((o) => editedSet.has(o.idKomp)).length;
          webResultSummary = {
            edited: actualEdited,
            deactivated: actualDeactivated,
            deleted: webRes.deletedIds?.length || 0,
            addedViaWeb: webRes.addedCount || 0,
          };
          const remainingCount = webRes.remainingAdds?.length || 0;
          leftoverAddTps = remainingCount > 0 ? pickedAddTps.slice(pickedAddTps.length - remainingCount) : [];
        } else if (webEdits.length > 0 || webDeletes.length > 0) {
          if ((webRes.deletedIds?.length || 0) > 0 || (webRes.editedIds?.length || 0) > 0) {
            const partialPts = await appendRestorePoint({
              direction: "push",
              dataType: "tp",
              title: `Sinkron Parsial TP ${selectedSubject.name}`,
              summary: `Sebagian TP sudah terhapus (${webRes.deletedIds?.length || 0}) atau terubah (${webRes.editedIds?.length || 0}) sebelum proses berhenti.`,
              classId: activeClass.id,
              className: activeClass.name,
              academicYearId,
              academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
              subjectId: selectedSubject.id,
              subjectName: selectedSubject.name,
              eraporOrigin: freshTab.origin,
              canAutoRollback: false,
              rollbackLimitNote:
                "Gunakan log Sebelum → Sesudah di Detail untuk meninjau TP yang sudah sempat terubah.",
              diffItems: [
                ...editRows
                  .filter((r) => webRes.editedIds?.includes(r.targetEraporIdKomp!))
                  .map((r) => ({
                    label: `${r.tpCode} (Edit)`,
                    beforeText: r.existingEraporMatch || "(TP lama)",
                    afterText: r.condensedText,
                  })),
                ...orphanDelete
                  .filter((o) => webRes.deletedIds?.includes(o.idKomp))
                  .map((o) => ({
                    label: `Hapus (${o.idKomp.slice(0, 8)})`,
                    beforeText: o.text,
                    afterText: "(Terhapus)",
                  })),
              ],
            }).catch(() => null);
            if (partialPts) setRestorePoints(partialPts);
          }
          throw new Error(webRes.error || "Gagal menyimpan perubahan TP melalui form Tambah/Edit TP.");
        }
      }

      const buildTpDiffRestoreItems = (
        excelImportedTps: TujuanPembelajaran[]
      ): { label: string; beforeText: string; afterText: string }[] => [
        ...editRows.map((r) => ({
          label: `${r.tpCode} (Edit di Tempat)`,
          beforeText: r.existingEraporMatch || "(TP lama)",
          afterText: r.condensedText,
        })),
        ...orphanDeactivate.map((o) => ({
          label: `Nonaktifkan (${o.idKomp.slice(0, 8)})`,
          beforeText: `${o.text} [Aktif]`,
          afterText: `${o.text} [Tidak Aktif]`,
        })),
        ...orphanDelete.map((o) => ({
          label: `Hapus Permanen (${o.idKomp.slice(0, 8)})`,
          beforeText: o.text,
          afterText: "(Dihapus dari E-Raport Dapodik)",
        })),
        ...pickedAddTps
          .filter((tp) => webResultSummary.addedViaWeb > 0 || excelImportedTps.some((e) => e.id === tp.id))
          .map((tp) => ({
            label: `${tp.tp_code} (Tambah Baru)`,
            beforeText: "(Belum ada di E-Raport Dapodik)",
            afterText: condenseForEraporTp(tp.description),
          })),
      ];

      const finalizeTpUploadSuccess = async (excelImportedTps: TujuanPembelajaran[] = []) => {
        const totalAdded = webResultSummary.addedViaWeb + excelImportedTps.length;
        const summaryParts: string[] = [];
        if (webResultSummary.edited > 0) summaryParts.push(`${webResultSummary.edited} diedit di tempat`);
        if (totalAdded > 0) summaryParts.push(`${totalAdded} ditambah baru`);
        if (webResultSummary.deactivated > 0) summaryParts.push(`${webResultSummary.deactivated} dinonaktifkan`);
        if (webResultSummary.deleted > 0) summaryParts.push(`${webResultSummary.deleted} dihapus`);
        const summaryLabel = summaryParts.join(", ") || "sinkronisasi selesai";

        const nextPoints = await appendRestorePoint({
          direction: "push",
          dataType: "tp",
          title: `Sinkron TP ${selectedSubject.name} (${summaryLabel})`,
          summary: `Sinkronisasi TP ke E-Raport Dapodik: ${summaryLabel}.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          subjectId: selectedSubject.id,
          subjectName: selectedSubject.name,
          eraporOrigin: freshTab.origin,
          canAutoRollback: false,
          rollbackLimitNote:
            "Gunakan daftar Sebelum → Sesudah di Detail Riwayat bila ingin mengedit atau memulihkan teks TP sebelumnya di E-Raport Dapodik.",
          diffItems: buildTpDiffRestoreItems(excelImportedTps),
        });
        setRestorePoints(nextPoints);

        setSubjectTpStatuses((prev) => ({ ...prev, [selectedSubject.id]: "synced" }));
        setLastCompletedStage({
          subjectId: selectedSubject.id,
          subjectName: selectedSubject.name,
          kind: "tp",
        });
        setPushAnalyzedKind(null);
        setPushTpRows([]);
        setPushTpOrphans([]);
        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: `Kirim TP ${selectedSubject.name} Berhasil`,
          message: `TP ${selectedSubject.name} berhasil disinkronkan ke E-Raport Dapodik (${summaryLabel})!`,
        });
      };

      if (leftoverAddTps.length === 0 && webDone) {
        await finalizeTpUploadSuccess([]);
        return;
      }

      if (leftoverAddTps.length > 0) {
        setProgressText(`Memeriksa form upload Import TP untuk ${leftoverAddTps.length} TP tambahan...`);
        const uploadForm = await resolveUploadFormStrict({
          freshTab,
          kind: "tp",
          subject: selectedSubject,
        });

        const onclickMatch = uploadForm?.triggerOnclick?.match(
          /import_tujuan\s*\(\s*['"]?(\d{6,12})['"]?/i
        );
        const hiddenCodeEntry = Object.entries(uploadForm?.hiddenFields || {}).find(
          ([k, v]) => /mapel|kode/i.test(k) && /^\d{6,12}$/.test(String(v || "").trim())
        );
        const candidateServerCode = onclickMatch?.[1] || hiddenCodeEntry?.[1]?.trim() || "";
        const safeServerCode =
          candidateServerCode && checkTpSubjectContextMatch(candidateServerCode, selectedSubject).ok
            ? candidateServerCode
            : null;

        const built = await buildEraporTpExcel({
          subject: selectedSubject,
          tps: leftoverAddTps,
          activeGrade,
          templateBuffer: loadedTpTemplateBuffer,
          overrideDapodikCode: safeServerCode,
        });

        if (!uploadForm) {
          setManualImportFallback({
            kind: "tp",
            title: `Mode Import Manual — Tujuan Pembelajaran (${selectedSubject.name})`,
            subtitle: "Form upload Import TP otomatis belum ditemukan untuk sisa TP baru",
            reason:
              "Perubahan edit/hapus via form web sudah diterapkan (jika ada). Unggah file Excel ini untuk menambahkan sisa TP baru.",
            scopeNote:
              "Isolasi terjamin: hanya mengisi kolom A–E (NO, TINGKAT, FASE, SEMESTER, TUJUAN PEMBELAJARAN).",
            menuGuide: "Import TP",
            fileName: built.fileName,
            summaryLabel: `${leftoverAddTps.length} TP baru siap diimport`,
            buffer: built.buffer,
            subject: selectedSubject,
            onSuccessComplete: async () => finalizeTpUploadSuccess(leftoverAddTps),
          });
          return;
        }

        setProgressText(`Mengirim ${leftoverAddTps.length} TP baru ke form Import TP (${uploadForm.action})...`);
        const res = await uploadFileToEraporForm({
          tabId: freshTab.tabId,
          uploadForm,
          kind: "tp",
          subject: selectedSubject,
          fileName: built.fileName,
          buffer: built.buffer,
        });

        if (res.sessionExpired) {
          throw new Error(res.error || "Sesi login guru di Tab E-Raport Dapodik habis.");
        }
        if (!res.ok) {
          throw new Error(res.error || "Gagal mengirim file TP ke Tab E-Raport Dapodik.");
        }

        await finalizeTpUploadSuccess(leftoverAddTps);
        return;
      }

      throw new Error("Tidak ada aksi sinkronisasi TP yang berhasil dijalankan.");
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: `Kirim TP ${selectedSubject?.name || ""} Gagal`.trim(),
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }


  async function executePushEkskul() {
    setConfirmEkskulWebOpen(false);
    if (!selectedTab || !activeClass) return;
    const matchedList = matchedEkskulRows.filter((r) => r.matched);
    const matchedCount = matchedList.length;
    if (matchedCount === 0) {
      setBannerErr("Tidak ada baris ekstrakurikuler yang cocok untuk dikirim ke E-Raport Dapodik.");
      return;
    }

    if (!ekskulTemplateBuffer) {
      if (
        !beginBusyAction(
          "exec_push",
          `Mengirim ${matchedCount} data ekstrakurikuler langsung via Form Web E-Raport Dapodik...`
        )
      ) {
        return;
      }
      setBannerErr(null);
      setBannerMsg(null);
      try {
        const freshTab = await assertTabSessionFresh();
        const eksWebUrl =
          siteMap?.routeUrls?.ekskul ||
          freshTab.detectedRoutes.ekskul?.url ||
          collectCandidateRouteUrls("ekskul", freshTab, siteMap)[0] ||
          freshTab.url;
        const previousWebRows = matchedList.map((r) => ({
          studentName: r.studentName,
          nisn: r.nisn || undefined,
          ekskulName: r.ekskulName,
          predicate: r.eraporPredicate || "",
          description: r.eraporDescription || "",
        }));
        const webRes = await shadowSubmitEkskulWeb({
          tabId: freshTab.tabId,
          pageUrl: eksWebUrl,
          className: activeClass.name,
          rows: matchedList.map((r) => ({
            studentName: r.studentName,
            nisn: r.nisn || undefined,
            ekskulName: r.ekskulName,
            predicate: r.predicate,
            description: r.description,
          })),
          useActiveTab: !useShadowTab,
        });
        if (webRes.sessionExpired) {
          throw new Error(webRes.error || "Sesi login guru di E-Raport Dapodik habis.");
        }
        if (!webRes.ok) {
          throw new Error(webRes.error || "Gagal menyimpan ekstrakurikuler via form web E-Raport Dapodik.");
        }
        const sent = webRes.filledCount || matchedCount;
        const nextPoints = await appendRestorePoint({
          direction: "push",
          dataType: "ekskul",
          title: `Kirim Ekstrakurikuler Web (${sent} baris)`,
          summary: `Mengirim ${sent} baris ekstrakurikuler langsung melalui /input_nilai_ekskulwalas.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          eraporOrigin: freshTab.origin,
          canAutoRollback: true,
          diffItems: matchedList.map((r) => ({
            label: `${r.studentName} · ${r.ekskulName}`,
            sublabel: `NISN: ${r.nisn || "-"}`,
            beforeText: r.eraporPredicate
              ? `${r.eraporPredicate}${r.eraporDescription ? ` — ${r.eraporDescription}` : ""}`
              : "(Kosong)",
            afterText: `${r.predicate}${r.description ? ` — ${r.description}` : ""}`,
          })),
          eraporWebRollback: {
            kind: "ekskul",
            previousRows: previousWebRows as Record<string, unknown>[],
          },
        });
        setRestorePoints(nextPoints);
        setPushAnalyzedKind(null);
        if (webRes.unmatchedStudents?.length) {
          notifySyncOutcome({
            status: "warning",
            direction: "push",
            title: "Kirim Ekstrakurikuler Selesai Sebagian",
            message: `${sent} baris ekstrakurikuler terkirim, namun ${webRes.unmatchedStudents.length} siswa tidak ditemukan di form web: ${webRes.unmatchedStudents
              .slice(0, 5)
              .join(", ")}.`,
            details: webRes.unmatchedStudents.map((name) => `Tidak ditemukan di form web: ${name}`),
          });
        } else {
          notifySyncOutcome({
            status: "success",
            direction: "push",
            title: "Kirim Ekstrakurikuler Berhasil",
            message: `${sent} data ekstrakurikuler berhasil dikirim ke Tab E-Raport Dapodik via Form Web!`,
          });
        }
      } catch (e) {
        notifySyncOutcome({
          status: "error",
          direction: "push",
          title: "Kirim Ekstrakurikuler Gagal",
          message: e instanceof Error ? e.message : String(e),
        });
      } finally {
        finishBusyAction();
      }
      return;
    }

    if (
      !beginBusyAction(
        "exec_push",
        `Menyiapkan ${matchedCount} data ekstrakurikuler untuk Tab E-Raport Dapodik...`
      )
    ) {
      return;
    }
    setBannerErr(null);
    try {
      const freshTab = await assertTabSessionFresh();
      const injected = await previewAndInjectEraporEkskul({
        templateBuffer: ekskulTemplateBuffer,
        ekskulRows,
        writeFile: true,
        overwriteMode: pushEkskulMode,
      });
      if (!injected.outputBuffer) {
        throw new Error("Gagal membungkus file Excel ekstrakurikuler.");
      }

      const fileName = `f_nilai_ekskulwalas_wandrone_sync.xlsx`;
      setProgressText("Memeriksa form upload Import Ekstrakurikuler di Tab E-Raport Dapodik...");
      const uploadForm = await resolveUploadFormStrict({
        freshTab,
        kind: "ekskul",
      });

      const finalizeEkskulUploadSuccess = async (usedForm: EraporFormInfo) => {
        const nextPoints = await appendRestorePoint({
          direction: "push",
          dataType: "ekskul",
          title: `Kirim Ekstrakurikuler (${matchedCount} baris)`,
          summary: `Mengirim ${matchedCount} baris predikat & deskripsi ekstrakurikuler ke E-Raport Dapodik.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          eraporOrigin: freshTab.origin,
          canAutoRollback: true,
          diffItems: matchedEkskulRows
            .filter((r) => r.matched)
            .map((r) => ({
              label: `${r.studentName} · ${r.ekskulName}`,
              sublabel: `NISN: ${r.nisn || "-"}`,
              beforeText: "(Template E-Raport Dapodik lama)",
              afterText: `${r.predicate} — ${r.description}`,
            })),
          eraporRollback: {
            originalTemplateBase64: arrayBufferToBase64(ekskulTemplateBuffer),
            fileName: "restore_ekskul_lama.xlsx",
            formAction: usedForm.action,
            formMethod: usedForm.method,
            fileFieldName: usedForm.fileFieldName,
            hiddenFields: usedForm.hiddenFields,
          },
        });
        setRestorePoints(nextPoints);
        setPushAnalyzedKind(null);
        notifySyncOutcome({
          status: "success",
          direction: "push",
          title: "Kirim Ekstrakurikuler Berhasil",
          message: `${matchedCount} data ekstrakurikuler berhasil dikirim ke Tab E-Raport Dapodik!`,
        });
      };

      if (!uploadForm) {
        setManualImportFallback({
          kind: "ekskul",
          title: `Mode Import Manual — Ekstrakurikuler (${activeClass.name})`,
          subtitle: "Form upload Import Ekstrakurikuler otomatis belum ditemukan di Tab E-Raport Dapodik",
          reason:
            "Pengiriman otomatis dibatalkan agar tidak salah sasaran ke form Nilai/TP atau kolom lain.",
          scopeNote:
            "Isolasi terjamin: hanya mengisi kolom Predikat & Deskripsi pada baris ekstrakurikuler siswa yang cocok.",
          menuGuide: "Import Ekstrakurikuler",
          fileName,
          summaryLabel: `${matchedCount} baris ekstrakurikuler cocok`,
          buffer: injected.outputBuffer,
          subject: null,
          onSuccessComplete: finalizeEkskulUploadSuccess,
        });
        return;
      }

      setProgressText(`Mengirim data ekstrakurikuler langsung ke form (${uploadForm.action})...`);
      const res = await uploadFileToEraporForm({
        tabId: freshTab.tabId,
        uploadForm,
        kind: "ekskul",
        fileName,
        buffer: injected.outputBuffer,
      });
      if (res.sessionExpired) {
        throw new Error(res.error || "Sesi login guru di Tab E-Raport Dapodik habis.");
      }
      if (!res.ok) {
        throw new Error(res.error || "Gagal mengirim file ekstrakurikuler ke Tab E-Raport Dapodik.");
      }

      await finalizeEkskulUploadSuccess(uploadForm);
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: "Kirim Ekstrakurikuler Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  async function executePushAbsensi() {
    if (!selectedTab || !activeClass) return;
    const toPush = pushAttendanceRows.filter(
      (r) => r.category !== "BLOCKED" && r.choice === "overwrite_erapor"
    );
    const toPull = isWandroneLocked
      ? []
      : pushAttendanceRows.filter(
          (r) => r.category === "CONFLICT" && r.choice === "pull_to_wandrone"
        );
    if (toPush.length === 0 && toPull.length === 0) {
      setBannerErr("Tidak ada baris absensi/catatan yang dipilih untuk dikirim atau ditarik.");
      return;
    }

    if (
      !beginBusyAction(
        "exec_push",
        "Memproses pengiriman Absensi & Catatan Wali Kelas ke Tab E-Raport Dapodik..."
      )
    ) {
      return;
    }
    setBannerErr(null);
    try {
      const freshTab = await assertTabSessionFresh();

      if (toPull.length > 0) {
        const freshAttList = await api.listAttendanceAndNotes(activeClass.id, "AKHIR_SEMESTER").catch(() => attRows);
        const prevMap = new Map(freshAttList.map((a) => [a.student_enrollment_id, a]));
        const previousAttendance = toPull.map((r) => {
          const old = prevMap.get(r.studentEnrollmentId);
          return {
            student_enrollment_id: r.studentEnrollmentId,
            student_name: r.studentName,
            sick_days: old?.sick_days ?? 0,
            permission_days: old?.permission_days ?? 0,
            absent_days: old?.absent_days ?? 0,
            teacher_note: old?.teacher_note ?? null,
            promotion_status: old?.promotion_status ?? null,
            next_grade_label: old?.next_grade_label ?? null,
          };
        });

        await api.saveAttendanceAndNotes(
          academicYearId,
          "AKHIR_SEMESTER",
          toPull.map((r) => {
            const old = prevMap.get(r.studentEnrollmentId);
            return {
              student_enrollment_id: r.studentEnrollmentId,
              sick_days: r.eraporSick ?? undefined,
              permission_days: r.eraporPermission ?? undefined,
              absent_days: r.eraporAbsent ?? undefined,
              teacher_note: r.eraporNote,
              promotion_status: old?.promotion_status ?? null,
              next_grade_label: old?.next_grade_label ?? null,
            };
          })
        );

        const pts = await appendRestorePoint({
          direction: "pull",
          dataType: "absensi",
          title: `Tarik Balik Absensi & Catatan (${toPull.length} siswa)`,
          summary: `Mengambil ${toPull.length} data absensi/catatan dari E-Raport Dapodik ke E-Raport WanDrone.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          eraporOrigin: freshTab.origin,
          canAutoRollback: true,
          diffItems: toPull.map((r) => ({
            label: r.studentName,
            sublabel: `NISN: ${r.nisn || "-"}`,
            beforeText: `S/I/A ${r.wandroneSick}/${r.wandronePermission}/${r.wandroneAbsent}`,
            afterText: `S/I/A ${r.eraporSick ?? 0}/${r.eraporPermission ?? 0}/${r.eraporAbsent ?? 0}`,
          })),
          wandroneRollback: { previousAttendance },
        });
        setRestorePoints(pts);
        await loadWorkspaceData();
        onRefresh?.();
      }

      if (toPush.length > 0) {
        const isNoteOnlyScope = pushAbsensiScope === "note_only";
        const payload = toPush.map((r) => ({
          nisn: r.nisn,
          name: r.studentName,
          sick: isNoteOnlyScope ? undefined : r.wandroneSick,
          permission: isNoteOnlyScope ? undefined : r.wandronePermission,
          absent: isNoteOnlyScope ? undefined : r.wandroneAbsent,
          note: pushAbsensiScope === "attendance_only" ? undefined : r.wandroneNote,
          promotion: pushAbsensiScope === "attendance_only" ? undefined : r.wandronePromotion,
        }));
        const previousWebRows = toPush.map((r) => ({
          nisn: r.nisn,
          name: r.studentName,
          sick: isNoteOnlyScope ? undefined : r.eraporSick ?? 0,
          permission: isNoteOnlyScope ? undefined : r.eraporPermission ?? 0,
          absent: isNoteOnlyScope ? undefined : r.eraporAbsent ?? 0,
          note: pushAbsensiScope === "attendance_only" ? undefined : r.eraporNote ?? "",
        }));

        const absUrl =
          siteMap?.routeUrls.absensi ||
          siteMap?.pages.absensi?.url ||
          freshTab.detectedRoutes.absensi?.url;
        let doneCount = 0;

        if (!isNoteOnlyScope) {
          if (absUrl) {
            const submitRes = await submitAttendanceForm(freshTab.tabId, absUrl, payload);
            if (submitRes.sessionExpired) throw new Error(submitRes.error);
            if (submitRes.ok) {
              doneCount = submitRes.filledCount || payload.length;
            } else if (submitRes.needsActiveTabFill) {
              setProgressText(
                `Mengisi & menyimpan absensi melalui ${useShadowTab ? "Tab Bayangan" : "Tab E-Raport Dapodik"}...`
              );
              const shadowSub = await shadowSubmitAttendance({
                tabId: freshTab.tabId,
                pageUrl: absUrl,
                rows: payload,
                className: activeClass.name,
                useActiveTab: !useShadowTab,
              });
              if (shadowSub.sessionExpired) throw new Error(shadowSub.error);
              if (shadowSub.ok) {
                doneCount = shadowSub.filledCount || payload.length;
              } else {
                const fillRes = await fillAttendancePage(freshTab.tabId, payload);
                if (!fillRes.ok) {
                  throw new Error(shadowSub.error || fillRes.error);
                }
                doneCount = fillRes.filledCount;
              }
            } else {
              throw new Error(submitRes.error || "Gagal mengirim absensi ke Tab E-Raport Dapodik.");
            }
          } else {
            const fillRes = await fillAttendancePage(freshTab.tabId, payload);
            if (!fillRes.ok) {
              throw new Error(
                fillRes.error ||
                  "Buka halaman Kehadiran/Absensi di Tab E-Raport Dapodik lalu klik Kirim Absensi lagi."
              );
            }
            doneCount = fillRes.filledCount;
          }
        }

        // Kirim Catatan Wali Kelas ke halaman /input_catatan_wali terpisah (termasuk menghapus catatan menjadi "")
        const catUrl =
          siteMap?.routeUrls.catatan ||
          siteMap?.pages.catatan?.url ||
          freshTab.detectedRoutes.catatan?.url;
        let catPushError: string | null = null;
        if (
          catUrl &&
          (isNoteOnlyScope || catUrl !== absUrl) &&
          pushAbsensiScope !== "attendance_only"
        ) {
          setProgressText("Mengirim Catatan Wali Kelas ke halaman /input_catatan_wali...");
          try {
            const catRes = await shadowSubmitAttendance({
              tabId: freshTab.tabId,
              pageUrl: catUrl,
              rows: payload.map((p) => ({
                nisn: p.nisn,
                name: p.name,
                note: p.note ?? "",
                promotion: p.promotion,
              })),
              className: activeClass.name,
              useActiveTab: !useShadowTab,
            });
            if (!catRes?.ok) {
              catPushError = catRes?.error || "Catatan wali kelas gagal tersimpan di halaman terpisah.";
            } else if (isNoteOnlyScope) {
              doneCount = catRes.filledCount || payload.length;
            }
          } catch (catErr) {
            catPushError = catErr instanceof Error ? catErr.message : String(catErr);
          }
        } else if (isNoteOnlyScope && absUrl) {
          const shadowNote = await shadowSubmitAttendance({
            tabId: freshTab.tabId,
            pageUrl: absUrl,
            rows: payload,
            className: activeClass.name,
            useActiveTab: !useShadowTab,
          });
          if (!shadowNote.ok) {
            catPushError = shadowNote.error || "Catatan gagal dikirim ke halaman terpadu.";
          } else {
            doneCount = shadowNote.filledCount || payload.length;
          }
        }

        // Kenaikan Kelas (Semester Genap)
        let kenaikanError: string | null = null;
        const promotionRows = toPush.filter((r) => r.wandronePromotion);
        const kenaikanUrl =
          siteMap?.routeUrls?.kenaikan ||
          collectCandidateRouteUrls("kenaikan", freshTab, siteMap)[0] ||
          "";
        if (
          activeYear?.semester === 2 &&
          pushAbsensiScope !== "attendance_only" &&
          promotionRows.length > 0 &&
          kenaikanUrl
        ) {
          setProgressText("Mengirim Status Kenaikan Kelas (Semester Genap)...");
          try {
            const kenRes = await shadowSubmitKenaikan({
              tabId: freshTab.tabId,
              pageUrl: kenaikanUrl,
              rows: promotionRows.map((r) => ({
                nisn: r.nisn,
                name: r.studentName,
                promotion: r.wandronePromotion,
              })),
              className: activeClass.name,
              useActiveTab: !useShadowTab,
            });
            if (!kenRes.ok) {
              kenaikanError = kenRes.error || "Status kenaikan kelas gagal tersimpan.";
            }
          } catch (kenErr) {
            kenaikanError = kenErr instanceof Error ? kenErr.message : String(kenErr);
          }
        }

        const pts = await appendRestorePoint({
          direction: "push",
          dataType: "absensi",
          title: `Kirim Absensi & Catatan (${doneCount} siswa)`,
          summary: `Mengirim ${doneCount} data kehadiran & catatan wali kelas ke E-Raport Dapodik.`,
          classId: activeClass.id,
          className: activeClass.name,
          academicYearId,
          academicYearLabel: `${activeYear?.year_label || ""} Sem ${activeYear?.semester || ""}`,
          eraporOrigin: freshTab.origin,
          canAutoRollback: true,
          diffItems: toPush.map((r) => ({
            label: r.studentName,
            sublabel: `NISN: ${r.nisn || "-"}`,
            beforeText: `S/I/A ${r.eraporSick ?? "-"}/${r.eraporPermission ?? "-"}/${r.eraporAbsent ?? "-"}`,
            afterText: `S/I/A ${r.wandroneSick}/${r.wandronePermission}/${r.wandroneAbsent}`,
          })),
          eraporWebRollback: {
            kind: isNoteOnlyScope ? "catatan" : "absensi",
            previousRows: previousWebRows as Record<string, unknown>[],
          },
        });
        setRestorePoints(pts);
        setPushAnalyzedKind(null);
        const partialWarnings = [catPushError, kenaikanError].filter(Boolean);
        if (partialWarnings.length > 0) {
          notifySyncOutcome({
            status: "warning",
            direction: "push",
            title: "Kirim Absensi & Catatan Selesai dengan Peringatan",
            message: `Absensi (${doneCount} siswa) diproses, namun ada kendala: ${partialWarnings.join(" | ")}`,
            details: partialWarnings.map((w) => String(w)),
          });
        } else {
          notifySyncOutcome({
            status: "success",
            direction: "push",
            title: "Kirim Absensi & Catatan Berhasil",
            message: `Berhasil memproses ${doneCount} data Absensi & Catatan Wali Kelas ke Tab E-Raport Dapodik!`,
          });
        }
      }
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "push",
        title: "Kirim Absensi & Catatan Gagal",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }

  // ============================================================================
  // ROLLBACK HANDLER (From 20-Step Console)
  // ============================================================================

  async function handleRollbackRecord(record: RestorePointRecord) {
    setBannerErr(null);
    setBannerMsg(null);
    if (isWandroneLocked && record.direction === "pull") {
      setBannerErr("Semester berstatus terkunci — rollback ke data E-Raport WanDrone dinonaktifkan.");
      return;
    }
    if (!beginBusyAction("rollback", `Memulihkan data sebelum Langkah #${record.stepNumber}...`)) {
      return;
    }

    try {
      if (record.direction === "pull" && record.wandroneRollback) {
        const rb = record.wandroneRollback;

        if (record.dataType === "siswa") {
          if (activeClass && record.classId !== activeClass.id) {
            throw new Error(
              `Titik pemulihan ini milik kelas ${record.className}, bukan kelas aktif (${activeClass.name}).`
            );
          }
          for (const addedId of rb.addedStudentIds || []) {
            await api.deleteStudent(addedId);
          }
          for (const prevStu of rb.updatedStudents || []) {
            await api.upsertStudent({
              id: prevStu.id,
              academic_year_id: record.academicYearId,
              class_group_id: record.classId,
              attendance_number: prevStu.attendance_number ?? undefined,
              nis: prevStu.nis ?? undefined,
              nisn: prevStu.nisn ?? undefined,
              nik: prevStu.nik ?? undefined,
              full_name: prevStu.full_name,
              gender: prevStu.gender,
              birth_place: prevStu.birth_place ?? undefined,
              birth_date: prevStu.birth_date ?? undefined,
              religion: prevStu.religion ?? undefined,
              address: prevStu.address ?? undefined,
              father_name: prevStu.father_name ?? undefined,
              mother_name: prevStu.mother_name ?? undefined,
              guardian_phone: prevStu.guardian_phone ?? undefined,
            });
          }
        } else if (record.dataType === "tp") {
          for (const tpId of rb.addedTpIds || []) {
            await api.deleteTujuanPembelajaran(tpId);
          }
          if (rb.deletedTps && rb.deletedTps.length > 0) {
            const toRestore = rb.deletedTps
              .map((tp) => ({
                academic_year_id: tp.academic_year_id || record.academicYearId,
                subject_id: tp.subject_id || record.subjectId || "",
                grade_level_id: tp.grade_level_id,
                cp_id: tp.cp_id ?? undefined,
                tp_code: tp.tp_code,
                description: tp.description,
                target_semester: tp.target_semester,
              }))
              .filter((tp) => Boolean(tp.academic_year_id && tp.subject_id));
            if (toRestore.length > 0) {
              await api.batchUpsertTujuanPembelajaran(toRestore);
            }
          }
        } else if (record.dataType === "nilai" && rb.previousGrades && record.subjectId) {
          await api.saveSubjectGrades(
            record.academicYearId,
            record.subjectId,
            "AKHIR_SEMESTER",
            rb.previousGrades.map((g) => ({
              student_enrollment_id: g.student_enrollment_id,
              final_score: g.final_score,
              highest_tp_id: g.highest_tp_id,
              lowest_tp_id: g.lowest_tp_id,
              optimal_tp_ids: g.optimal_tp_ids,
              improvement_tp_ids: g.improvement_tp_ids,
              highest_description: g.highest_description,
              lowest_description: g.lowest_description,
              final_description: g.final_description,
              is_manual_override: g.is_manual_override,
            }))
          );
        } else if (record.dataType === "ekskul" && rb.previousEkskuls?.length) {
          for (const ex of rb.previousEkskuls) {
            await api.saveStudentExtracurricular({
              student_enrollment_id: ex.student_enrollment_id,
              extracurricular_id: ex.extracurricular_id,
              predicate: ex.predicate,
              description: ex.description ?? undefined,
            });
          }
        } else if (record.dataType === "kokurikuler" && rb.previousKokurikuler?.length) {
          await api.saveP5Assessments(
            rb.previousKokurikuler.map((k) => ({
              student_enrollment_id: k.student_enrollment_id,
              p5_project_id: k.p5_project_id,
              p5_dimension_id: k.p5_dimension_id,
              achievement_level: k.achievement_level,
              process_note: k.process_note ?? null,
            }))
          );
        } else if (record.dataType === "absensi" && rb.previousAttendance) {
          await api.saveAttendanceAndNotes(
            record.academicYearId,
            "AKHIR_SEMESTER",
            rb.previousAttendance.map((a) => ({
              student_enrollment_id: a.student_enrollment_id,
              sick_days: a.sick_days,
              permission_days: a.permission_days,
              absent_days: a.absent_days,
              teacher_note: a.teacher_note,
              promotion_status: a.promotion_status,
              next_grade_label: a.next_grade_label,
            }))
          );
        }

        await markRestorePointRolledBack(record.id, historyScopeKey);
        const nextPoints = await appendRestorePoint(
          {
            direction: "rollback",
            dataType: record.dataType,
            title: `Rollback dari Langkah #${record.stepNumber}`,
            summary: `Mengembalikan data E-Raport WanDrone ke kondisi sebelum "${record.title}".`,
            classId: record.classId,
            className: record.className,
            academicYearId: record.academicYearId,
            academicYearLabel: record.academicYearLabel,
            subjectId: record.subjectId,
            subjectName: record.subjectName,
            eraporOrigin: record.eraporOrigin,
            canAutoRollback: false,
            rollbackLimitNote: "Titik ini adalah hasil rollback.",
            diffItems: record.diffItems.map((d) => ({
              label: d.label,
              sublabel: d.sublabel,
              beforeText: d.afterText,
              afterText: d.beforeText,
            })),
          },
          historyScopeKey
        );
        setRestorePoints(nextPoints);
        await loadWorkspaceData();
        onRefresh?.();
        notifySyncOutcome({
          status: "success",
          direction: "rollback",
          title: `Rollback Langkah #${record.stepNumber} Berhasil`,
          message: `Berhasil Rollback Langkah #${record.stepNumber}! Data E-Raport WanDrone sudah dikembalikan ke kondisi sebelumnya.`,
        });
      } else if (record.direction === "push" && record.eraporWebRollback?.previousRows?.length) {
        const wrb = record.eraporWebRollback;
        const freshTab = await assertTabSessionFresh();
        if (wrb.kind === "nilai") {
          const targetSubj = subjects.find((s) => s.id === record.subjectId || s.name === wrb.subjectName);
          const pageUrl =
            siteMap?.routeUrls?.nilai ||
            freshTab.detectedRoutes.nilai?.url ||
            collectCandidateRouteUrls("nilai", freshTab, siteMap)[0] ||
            freshTab.url;
          const res = await shadowSubmitNilaiWeb({
            tabId: freshTab.tabId,
            pageUrl,
            rows: wrb.previousRows as unknown as Parameters<typeof shadowSubmitNilaiWeb>[0]["rows"],
            className: record.className,
            subjectName: wrb.subjectName || record.subjectName || "",
            subjectCode: targetSubj?.code || "",
            dapodikCode: targetSubj ? inferDapodikSubjectCode(targetSubj) || "" : "",
            includeDescription: true,
            useActiveTab: !useShadowTab,
          });
          if (!res.ok) throw new Error(res.error || "Gagal memulihkan nilai web E-Raport Dapodik.");
        } else if (wrb.kind === "ekskul") {
          const pageUrl =
            siteMap?.routeUrls?.ekskul ||
            freshTab.detectedRoutes.ekskul?.url ||
            collectCandidateRouteUrls("ekskul", freshTab, siteMap)[0] ||
            freshTab.url;
          const res = await shadowSubmitEkskulWeb({
            tabId: freshTab.tabId,
            pageUrl,
            className: record.className,
            rows: wrb.previousRows as unknown as Parameters<typeof shadowSubmitEkskulWeb>[0]["rows"],
            useActiveTab: !useShadowTab,
          });
          if (!res.ok) throw new Error(res.error || "Gagal memulihkan ekstrakurikuler web E-Raport Dapodik.");
        } else if (wrb.kind === "absensi" || wrb.kind === "catatan") {
          const pageUrl =
            (wrb.kind === "catatan"
              ? siteMap?.routeUrls?.catatan || freshTab.detectedRoutes.catatan?.url
              : siteMap?.routeUrls?.absensi || freshTab.detectedRoutes.absensi?.url) || freshTab.url;
          const res = await shadowSubmitAttendance({
            tabId: freshTab.tabId,
            pageUrl,
            rows: wrb.previousRows as unknown as Parameters<typeof shadowSubmitAttendance>[0]["rows"],
            className: record.className,
            useActiveTab: !useShadowTab,
          });
          if (!res.ok) throw new Error(res.error || "Gagal memulihkan data absensi/catatan web E-Raport Dapodik.");
        } else {
          throw new Error("Rollback otomatis web untuk tipe data ini belum didukung.");
        }

        await markRestorePointRolledBack(record.id, historyScopeKey);
        const nextPoints = await appendRestorePoint(
          {
            direction: "rollback",
            dataType: record.dataType,
            title: `Restore Web E-Raport Dapodik dari Langkah #${record.stepNumber}`,
            summary: `Mengembalikan data web ${record.dataType} lama ke E-Raport Dapodik.`,
            classId: record.classId,
            className: record.className,
            academicYearId: record.academicYearId,
            academicYearLabel: record.academicYearLabel,
            subjectId: record.subjectId,
            subjectName: record.subjectName,
            eraporOrigin: freshTab.origin,
            canAutoRollback: false,
            rollbackLimitNote: "Titik ini adalah hasil restore web ke E-Raport Dapodik.",
            diffItems: record.diffItems.map((d) => ({
              label: d.label,
              sublabel: d.sublabel,
              beforeText: d.afterText,
              afterText: d.beforeText,
            })),
          },
          historyScopeKey
        );
        setRestorePoints(nextPoints);
        eraporTemplateCacheRef.current.clear();
        notifySyncOutcome({
          status: "success",
          direction: "rollback",
          title: `Pemulihan Langkah #${record.stepNumber} Berhasil`,
          message: `Berhasil memulihkan data web E-Raport Dapodik dari Langkah #${record.stepNumber}!`,
        });
      } else if (record.direction === "push" && record.eraporRollback?.originalTemplateBase64) {
        const erb = record.eraporRollback;
        const freshTab = await assertTabSessionFresh();
        const isSafeSameOriginAction = Boolean(
          erb.formAction &&
            (/^https?:\/\//i.test(erb.formAction)
              ? erb.formAction.startsWith(freshTab.origin)
              : erb.formAction.startsWith("/"))
        );
        const uploadForm =
          (erb.formAction && isSafeSameOriginAction
            ? {
                action: erb.formAction,
                method: erb.formMethod || "POST",
                fileFieldName: erb.fileFieldName || "file",
                hiddenFields: erb.hiddenFields || {},
              }
            : null) || freshTab.forms.find((f) => f.hasFileInput) || null;

        const targetKindLabel = record.dataType === "ekskul" ? "Ekstrakurikuler" : "Nilai";
        if (!uploadForm) {
          triggerExcelDownload(
            base64ToArrayBuffer(erb.originalTemplateBase64),
            erb.fileName
          );
          notifySyncOutcome({
            status: "warning",
            direction: "rollback",
            title: `File Pemulihan ${targetKindLabel} Diunduh`,
            message: `Tab E-Raport Dapodik belum berada di halaman Upload ${targetKindLabel}. File Excel pemulihan berisi data lama (${erb.fileName}) sudah diunduh agar bisa diunggah manual.`,
          });
          return;
        }

        const res = await submitFormUpload(freshTab.tabId, {
          formAction: uploadForm.action,
          method: uploadForm.method,
          fileFieldName: uploadForm.fileFieldName,
          fileName: erb.fileName,
          fileBase64: erb.originalTemplateBase64,
          extraFields: uploadForm.hiddenFields,
        });

        if (!res.ok) {
          throw new Error(res.error || "Gagal mengirim file pemulihan ke Tab E-Raport Dapodik.");
        }

        await markRestorePointRolledBack(record.id, historyScopeKey);
        const nextPoints = await appendRestorePoint(
          {
            direction: "rollback",
            dataType: record.dataType,
            title: `Restore ${targetKindLabel} E-Raport Dapodik dari Langkah #${record.stepNumber}`,
            summary: `Mengembalikan data ${targetKindLabel.toLowerCase()} lama di Tab E-Raport Dapodik${
              record.subjectName ? ` untuk ${record.subjectName}` : ""
            }.`,
            classId: record.classId,
            className: record.className,
            academicYearId: record.academicYearId,
            academicYearLabel: record.academicYearLabel,
            subjectId: record.subjectId,
            subjectName: record.subjectName,
            eraporOrigin: freshTab.origin,
            canAutoRollback: false,
            rollbackLimitNote: `Titik ini adalah hasil restore ${targetKindLabel.toLowerCase()} lama ke E-Raport Dapodik.`,
            diffItems: record.diffItems.map((d) => ({
              label: d.label,
              sublabel: d.sublabel,
              beforeText: d.afterText,
              afterText: d.beforeText,
            })),
          },
          historyScopeKey
        );
        setRestorePoints(nextPoints);
        notifySyncOutcome({
          status: "success",
          direction: "rollback",
          title: `Pemulihan Langkah #${record.stepNumber} Berhasil`,
          message: `Berhasil memulihkan ${targetKindLabel.toLowerCase()} lama ke Tab E-Raport Dapodik dari Langkah #${record.stepNumber}!`,
        });
      } else {
        throw new Error("Titik pemulihan ini tidak memiliki payload rollback otomatis.");
      }
    } catch (e) {
      notifySyncOutcome({
        status: "error",
        direction: "rollback",
        title: `Rollback Langkah #${record.stepNumber} Gagal`,
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      finishBusyAction();
    }
  }


  async function handleRunHealthAndDiagnostics() {
    if (!selectedTab || !extStatus.installed) {
      setBannerErr("Ekstensi dan Tab E-Raport Dapodik harus terhubung terlebih dahulu.");
      return;
    }
    setHealthLoading(true);
    setBannerErr(null);
    try {
      const [h, diag] = await Promise.all([
        checkEraporHealth(selectedTab.tabId),
        diagnoseEraporStructure(selectedTab.tabId, {
          className: activeClass?.name,
          subjectName: selectedSubject?.name,
        }).catch(() => null),
      ]);
      setHealthResult(h);
      if (diag?.ok) setStructureDiag(diag);
      if (h.ok && h.loggedIn) {
        setBannerMsg(
          `Koneksi E-Raport Dapodik sehat (${h.latencyMs} ms · ${h.origin || selectedTab.origin}${
            diag?.ok ? ` · ${diag.totalMenuLinks} menu · ${diag.pages.length} halaman diperiksa` : ""
          }).`
        );
      } else {
        setBannerErr(
          h.error ||
            (!h.loggedIn
              ? "Sesi login guru di Tab E-Raport Dapodik belum aktif / sudah habis."
              : "Gagal menjangkau server E-Raport Dapodik.")
        );
      }
    } catch (e) {
      setBannerErr(e instanceof Error ? e.message : String(e));
    } finally {
      setHealthLoading(false);
    }
  }

  async function handleClearHistory() {
    const empty = await clearRestoreHistory(historyScopeKey);
    setRestorePoints(empty);
    setBannerMsg("Riwayat titik pemulihan telah dibersihkan.");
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
      {/* Top Header & View Toggle (Wizard vs History Console) */}
      <div className="rounded-xl bg-[#0A0E16] border border-[#232B38] p-4 sm:p-5 text-[#E8EEF4] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="h-6 inline-flex items-center gap-1.5 rounded-full bg-[#132229] border border-[#0F766E] px-2.5 text-[11px] font-bold text-[#2DD4BF]">
              <Puzzle className="w-3.5 h-3.5" />
              Sinkronisasi 2-Tab Terpandu
            </span>
            {extStatus.installed ? (
              <span className="h-6 inline-flex items-center gap-1 rounded-full bg-emerald-950 border border-emerald-500/40 px-2.5 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Ekstensi Aktif (v{extStatus.version || REQUIRED_EXTENSION_VERSION})
              </span>
            ) : (
              <span className="h-6 inline-flex items-center gap-1 rounded-full bg-rose-950 border border-rose-500/40 px-2.5 text-[11px] font-bold text-rose-300">
                <XCircle className="w-3.5 h-3.5" />
                Ekstensi Belum Terpasang
              </span>
            )}
          </div>
          <h2 className="font-display font-bold text-base sm:text-lg text-[#E8EEF4]">
            E-Raport WanDrone ↔ E-Raport Dapodik ({activeClass.name})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 lg:justify-end">
          <button
            type="button"
            disabled={headerSyncDisabled}
            title={!extStatus.installed ? "Pasang ekstensi terlebih dahulu" : undefined}
            onClick={() => setActiveMode("pull")}
            className={`inline-flex items-center gap-1.5 h-9 rounded-lg px-3 text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              activeMode === "pull"
                ? "bg-[#2DD4BF] text-[#0A0E16]"
                : "border border-[#334155] bg-[#161F2E] text-[#E8EEF4] hover:bg-[#1E293B]"
            }`}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            Ambil Data
          </button>
          <button
            type="button"
            disabled={headerSyncDisabled}
            title={!extStatus.installed ? "Pasang ekstensi terlebih dahulu" : undefined}
            onClick={() => setActiveMode("push")}
            className={`inline-flex items-center gap-1.5 h-9 rounded-lg px-3 text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              activeMode === "push"
                ? "bg-[#2DD4BF] text-[#0A0E16]"
                : "border border-[#334155] bg-[#161F2E] text-[#E8EEF4] hover:bg-[#1E293B]"
            }`}
          >
            <ArrowUpFromLine className="w-3.5 h-3.5" />
            Kirim Data
          </button>
          <button
            type="button"
            disabled={headerSyncDisabled}
            title={!extStatus.installed ? "Pasang ekstensi terlebih dahulu" : undefined}
            onClick={() => setActiveMode("audit")}
            className={`inline-flex items-center gap-1.5 h-9 rounded-lg px-3 text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              activeMode === "audit"
                ? "bg-[#2DD4BF] text-[#0A0E16]"
                : "border border-[#334155] bg-[#161F2E] text-[#E8EEF4] hover:bg-[#1E293B]"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Cek Kesesuaian Data
            {auditReport && (
              <span
                className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                  auditReport.overallSynced
                    ? "bg-emerald-500 text-white"
                    : "bg-amber-400 text-[#0A0E16]"
                }`}
              >
                {auditReport.overallSynced ? "OK" : `${auditReport.totalDiffs}`}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={controlsLocked}
            onClick={() => setActiveMode("history")}
            className={`inline-flex items-center gap-1.5 h-9 rounded-lg px-3 text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              activeMode === "history"
                ? "bg-[#2DD4BF] text-[#0A0E16]"
                : "border border-[#334155] bg-[#161F2E] text-[#E8EEF4] hover:bg-[#1E293B]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Riwayat ({restorePoints.length})
          </button>
        </div>
      </div>

      {isWandroneLocked && (
        <div className="rounded-lg bg-rose-50 border border-rose-300 px-4 py-2.5 text-xs text-rose-900 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>Semester Terkunci:</strong> Perubahan data ke E-Raport WanDrone (Ambil Data, Tarik Konflik, dan Rollback ke E-Raport WanDrone) dikunci pada{" "}
            {activeYear?.year_label} Semester {activeYear?.semester}. Anda tetap dapat membaca data &amp; mengirim ke Tab E-Raport Dapodik.
          </span>
        </div>
      )}

      {bannerMsg && <AlertBanner tone="success" message={bannerMsg} onClose={() => setBannerMsg(null)} />}
      {bannerErr && <AlertBanner tone="error" message={bannerErr} onClose={() => setBannerErr(null)} />}
      {postPushVerify && (
        <div
          className={`rounded-lg border px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
            postPushVerify.result.passed
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          <span>
            <strong>Verifikasi Baca-Ulang ({postPushVerify.subjectName}):</strong>{" "}
            {postPushVerify.result.verifiedCount}/{postPushVerify.result.checkedCount} siswa terkonfirmasi cocok di E-Raport Dapodik
            {postPushVerify.result.mismatchCount > 0
              ? ` (${postPushVerify.result.mismatchCount} selisih)`
              : ""}
            {postPushVerify.result.missingCount > 0
              ? ` (${postPushVerify.result.missingCount} belum terbaca ulang)`
              : ""}
          </span>
          <button
            type="button"
            onClick={() => setPostPushVerify(null)}
            className="text-[11px] font-bold underline"
          >
            Tutup
          </button>
        </div>
      )}
      <ActionLoadingBar
        active={Boolean(progressText || controlsLocked || checkingExt || scanningTabs)}
        label={
          progressText ||
          (auditBusy
            ? "Memeriksa kesesuaian data antara E-Raport WanDrone dan E-Raport Dapodik..."
            : scanningTabs
            ? "Memindai tab E-Raport Dapodik di latar belakang..."
            : checkingExt
            ? "Memeriksa koneksi ekstensi..."
            : "Sedang memproses sinkronisasi...")
        }
        tone="dark"
      />

      {activeMode === "history" ? (
        <SyncHistoryConsole
          records={restorePoints}
          activeClassId={activeClass.id}
          busy={controlsLocked}
          wandroneLocked={isWandroneLocked}
          onRollback={handleRollbackRecord}
          onClearAll={handleClearHistory}
        />
      ) : !extStatus.installed ? (
        /* LANGKAH 1 KHUSUS JIKA EKSTENSI BELUM TERPASANG + SYARAT WAJIB */
        <div className="space-y-4">
          <div className="rounded-xl bg-white border border-rose-300 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-600 shrink-0" />
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Syarat Wajib Menggunakan Sinkronisasi Live ({preflight.indicators.filter((i) => i.passed).length}/{preflight.indicators.length} Terpenuhi)
                </h3>
              </div>
              <span className="rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-[11px] font-bold text-rose-900">
                Belum Memenuhi Syarat · Fitur Dikunci
              </span>
            </div>
            <p className="text-xs text-wan-slate">
              Semua <strong>{preflight.indicators.length} syarat wajib</strong> di bawah harus terpenuhi sebelum menarik atau mengirim data. Jika 1 syarat saja gagal, tombol sinkronisasi otomatis dikunci demi keamanan data.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {preflight.indicators.map((ind, idx) => (
                <div
                  key={ind.key}
                  className={`rounded-lg border p-2.5 space-y-1 ${toneBadgeClass(ind.tone)}`}
                >
                  <div className="flex items-center justify-between gap-1.5 text-xs font-bold">
                    <span className="flex items-center gap-1.5 truncate">
                      {toneIcon(ind.tone)}
                      <span className="truncate">{idx + 1}. {ind.label}</span>
                    </span>
                    <span className="text-[10px] uppercase shrink-0">
                      {ind.passed ? "Lulus" : "Wajib"}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug">{ind.detail}</p>
                  {!ind.passed && ind.fixHint && (
                    <p className="text-[10px] opacity-90 border-t border-current/15 pt-1">
                      <strong>Solusi:</strong> {ind.fixHint}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white border-2 border-[#0F766E] p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <span className="inline-flex rounded-full bg-[#CCFBF1] text-[#0F766E] px-2.5 py-0.5 text-[11px] font-bold">
                Syarat 1 · Pasang Ekstensi Bridge v{REQUIRED_EXTENSION_VERSION} (1 Kali Saja)
              </span>
              <h3 className="font-display font-bold text-base sm:text-lg text-wan-ink">
                Pasang Ekstensi Browser Terlebih Dahulu
              </h3>
              <p className="text-xs text-wan-slate leading-relaxed max-w-2xl">
                Agar E-Raport WanDrone bisa membaca &amp; mengirim data lewat <strong>Tab Bayangan</strong> tanpa bolak-balik pindah tab di E-Raport Dapodik (<code>localhost</code>, <code>LAN</code>, <strong>Radmin VPN</strong>, maupun <code>HTTPS</code>), cukup pasang ekstensi ini 1 kali saja:
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <a
                href={EXTENSION_DOWNLOAD_URL}
                download="wandrone-erapor-bridge.zip"
                className="flex flex-col justify-between rounded-xl bg-[#0F766E] hover:bg-[#0D625B] text-white p-4 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold opacity-80">TOMBOL 1</span>
                  <Download className="w-5 h-5" />
                </div>
                <div className="mt-3">
                  <div className="font-bold text-sm">Download Ekstensi (.zip)</div>
                  <div className="text-[11px] opacity-90 mt-0.5">Unduh &amp; ekstrak ke folder</div>
                </div>
              </a>

              <button
                type="button"
                onClick={() => setSetupModalOpen(true)}
                className="flex flex-col justify-between text-left rounded-xl border border-[#D6DCE5] bg-[#F3F5F8] hover:bg-slate-200 text-wan-ink p-4 transition-colors"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-[11px] font-bold text-[#0F766E]">TOMBOL 2</span>
                  <Puzzle className="w-5 h-5 text-[#0F766E]" />
                </div>
                <div className="mt-3">
                  <div className="font-bold text-sm">Lihat Panduan Pasang</div>
                  <div className="text-[11px] text-wan-slate mt-0.5">
                    Salin <code>chrome://extensions</code> &amp; Load unpacked
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => reloadReturningToPage("erapor_live_sync")}
                className="flex flex-col justify-between text-left rounded-xl bg-[#0A0E16] hover:bg-[#1E293B] text-[#E8EEF4] p-4 transition-colors"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-[11px] font-bold text-[#2DD4BF]">TOMBOL 3</span>
                  <RotateCw className="w-5 h-5 text-[#2DD4BF]" />
                </div>
                <div className="mt-3">
                  <div className="font-bold text-sm">Refresh Halaman Ini</div>
                  <div className="text-[11px] text-[#9FB0C4] mt-0.5">
                    Klik setelah selesai pasang ekstensi
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* WIZARD TERPANDU LANGKAH 1 -> 2 -> 3 -> 4 */
        <div className="space-y-4">
          {/* LANGKAH 1: SYARAT WAJIB & KONEKSI TAB SEBELAH */}
          <div className={`rounded-xl bg-white border ${preflight.canOperate ? "border-[#D6DCE5]" : "border-rose-300"} p-4 space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold">
                  1
                </span>
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 1 · Syarat Wajib &amp; Koneksi Tab E-Raport Dapodik
                </h3>
                {preflight.canOperate ? (
                  preflight.warnings.length > 0 ? (
                    <span className="h-6 inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2.5 text-[11px] font-bold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {preflight.indicators.filter((i) => i.passed).length}/{preflight.indicators.length} Syarat · Perlu Cek Peringatan
                    </span>
                  ) : (
                    <span className="h-6 inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 text-[11px] font-bold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {preflight.indicators.filter((i) => i.passed).length}/{preflight.indicators.length} Syarat Terpenuhi
                    </span>
                  )
                ) : (
                  <span className="h-6 inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-900 border border-rose-300 px-2.5 text-[11px] font-bold">
                    <Lock className="w-3.5 h-3.5" />
                    {preflight.indicators.filter((i) => i.passed).length}/{preflight.indicators.length} Syarat · Dikunci
                  </span>
                )}
                <span className="h-6 inline-flex items-center gap-1 rounded-full bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E]/30 px-2.5 text-[11px] font-bold">
                  {useShadowTab ? "Mode: Tab Bayangan (Otomatis)" : "Mode: Tab E-Raport Dapodik Utama"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {tabs.length > 0 && (
                  <select
                    value={selectedTab?.tabId ?? ""}
                    disabled={controlsLocked}
                    onChange={(e) => {
                      const nextId = Number(e.target.value);
                      setSelectedTabId(nextId);
                      selectedTabIdRef.current = nextId;
                      setSiteMap(null);
                      const chosen = tabs.find((t) => t.tabId === nextId);
                      if (chosen?.loggedIn) runSiteMapDiscovery(chosen.tabId);
                    }}
                    className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold text-wan-ink disabled:opacity-60"
                  >
                    {tabs.map((t) => (
                      <option key={t.tabId} value={t.tabId}>
                        [{formatHostTypeLabel(t.hostType)}] {t.title || t.origin}
                      </option>
                    ))}
                  </select>
                )}
                {selectedTab && (
                  <button
                    type="button"
                    onClick={() => focusEraporTab(selectedTab.tabId)}
                    className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#D6DCE5] bg-[#F3F5F8] hover:bg-slate-200 px-2.5 text-xs font-semibold text-wan-ink"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Lihat Tab E-Raport Dapodik
                  </button>
                )}
                <button
                  type="button"
                  onClick={refreshExtensionAndTabs}
                  disabled={checkingExt || scanningTabs || controlsLocked}
                  className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 text-xs font-bold text-[#0F766E] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${checkingExt || scanningTabs ? "animate-spin" : ""}`}
                  />
                  Pindai Ulang
                </button>
                <button
                  type="button"
                  onClick={handleRunHealthAndDiagnostics}
                  disabled={healthLoading || controlsLocked || !selectedTab || !extStatus.installed}
                  className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 text-xs font-bold text-wan-ink disabled:opacity-60"
                  title="Cek latensi koneksi, status sesi, dan struktur halaman E-Raport Dapodik"
                >
                  <Wifi className={`w-3.5 h-3.5 ${healthLoading ? "animate-pulse text-[#0F766E]" : ""}`} />
                  {healthLoading ? "Mengecek..." : "Cek Kesehatan"}
                </button>
                {(!extStatus.installed ||
                  isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION)) && (
                  <button
                    type="button"
                    onClick={() => reloadReturningToPage("erapor_live_sync")}
                    disabled={controlsLocked}
                    className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 text-xs font-semibold text-wan-slate disabled:opacity-60"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Refresh
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {preflight.indicators.map((ind, idx) => (
                <div
                  key={ind.key}
                  className={`rounded-lg border p-3 space-y-1 ${toneBadgeClass(ind.tone)}`}
                >
                  <div className="flex items-center justify-between gap-1.5 font-bold text-xs">
                    <span className="flex items-center gap-1.5 truncate">
                      {toneIcon(ind.tone)}
                      <span className="truncate">{idx + 1}. {ind.label}</span>
                    </span>
                    <span className="text-[10px] uppercase shrink-0">
                      {ind.passed ? "Lulus" : "Wajib"}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed font-medium">{ind.detail}</p>
                  <p className="text-[10px] opacity-85 leading-snug border-t border-current/15 pt-1">
                    {!ind.passed && ind.fixHint ? (
                      <>
                        <strong>Solusi:</strong> {ind.fixHint}
                      </>
                    ) : (
                      preflightPurposeHint(ind.key)
                    )}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-wan-slate bg-[#F3F5F8] border border-[#D6DCE5] rounded-lg px-3 py-1.5">
              <span className="font-bold text-wan-ink">Aturan Keamanan:</span>
              <span>🟢 <strong>Lulus</strong> (syarat terpenuhi)</span>
              <span>🟡 <strong>Cek Manual</strong> (pastikan sesuai)</span>
              <span>🔴 <strong>Wajib Diperbaiki</strong> (tombol sinkronisasi dikunci sampai semua syarat lulus)</span>
            </div>

            {isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION) && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Wajib Samakan Versi Ekstensi (v{REQUIRED_EXTENSION_VERSION}):</strong>{" "}
                  Versi Anda saat ini v{extStatus.version}. Perbarui atau muat ulang ekstensi ke
                  v{REQUIRED_EXTENSION_VERSION} agar seluruh fitur deteksi &amp; sinkronisasi sesuai.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSetupModalOpen(true)}
                    className="h-8 inline-flex items-center rounded-lg bg-amber-500 hover:bg-amber-600 text-white px-3 font-bold"
                  >
                    Panduan Update ke v{REQUIRED_EXTENSION_VERSION}
                  </button>
                  <a
                    href={EXTENSION_DOWNLOAD_URL}
                    download="wandrone-erapor-bridge.zip"
                    className="h-8 inline-flex items-center rounded-lg border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 px-3 font-bold"
                  >
                    Download (.zip)
                  </a>
                </div>
              </div>
            )}

            {preflight.warnings.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Peringatan Keamanan Akun / Data:
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {preflight.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {preflight.hardBlocks.length > 0 && (
              <div className="rounded-lg bg-rose-50 border border-rose-300 p-3 text-xs text-rose-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-rose-600" />
                  Langkah 2 &amp; 3 Dikunci Otomatis Karena:
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {preflight.hardBlocks.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* PEMILIH KONTEN BERDASARKAN TAB AKTIF: CEK KESESUAIAN / AMBIL DATA / KIRIM DATA */}
          {activeMode === "audit" ? (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-sm text-wan-ink flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                    Cek Kesesuaian Data (E-Raport WanDrone ↔ E-Raport Dapodik)
                  </h3>
                  <p className="text-xs text-wan-slate">
                    Memeriksa kesesuaian peserta didik, tujuan pembelajaran, nilai, ekstrakurikuler, serta kehadiran secara aman (hanya baca). Jika ada selisih, perbedaannya langsung ditampilkan.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={auditBusy || busyAction || !preflight.canOperate}
                  onClick={runFullSyncAudit}
                  className="h-10 inline-flex items-center gap-2 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${auditBusy ? "animate-spin" : ""}`} />
                  {auditBusy ? "Memeriksa Data..." : "Periksa Kesesuaian Data"}
                </button>
              </div>

              {auditReport ? (
                <div className="space-y-3">
                  <div
                    className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                      auditReport.overallSynced
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-amber-300 bg-amber-50 text-amber-950"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 text-xs font-bold">
                      {auditReport.overallSynced ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                      )}
                      <span>
                        {auditReport.overallSynced
                          ? "Semua data yang terpindai sudah sesuai antara E-Raport WanDrone dan E-Raport Dapodik."
                          : `Ditemukan ${auditReport.totalDiffs} selisih data antara E-Raport WanDrone dan E-Raport Dapodik.`}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono opacity-80">
                      Dicek pukul {auditReport.checkedAt}
                    </span>
                  </div>

                  {auditReport.sections.map((sec) => (
                    <div
                      key={sec.key}
                      className={`rounded-xl border p-3.5 space-y-2.5 ${
                        sec.status === "synced"
                          ? "border-emerald-200 bg-white"
                          : sec.status === "diff"
                          ? "border-amber-300 bg-amber-50/30"
                          : "border-[#D6DCE5] bg-[#F8FAFC]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              sec.status === "synced"
                                ? "bg-emerald-100 text-emerald-800"
                                : sec.status === "diff"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {sec.status === "synced"
                              ? "Sudah Sesuai"
                              : sec.status === "diff"
                              ? `${sec.diffCount} Selisih`
                              : "Belum Terbaca"}
                          </span>
                          <span className="font-display font-bold text-xs text-wan-ink">
                            {sec.title}
                          </span>
                        </div>
                        <span className="text-[11px] text-wan-slate">{sec.note}</span>
                      </div>

                      {sec.diffs.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-[#D6DCE5] bg-white">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                              <tr>
                                <th className="px-3 py-2">Item / Siswa</th>
                                <th className="px-3 py-2">Data E-Raport WanDrone</th>
                                <th className="px-3 py-2">Data E-Raport Dapodik</th>
                                <th className="px-3 py-2">Keterangan Selisih</th>
                                <th className="px-3 py-2 text-right">Perbaikan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D6DCE5]">
                              {sec.diffs.slice(0, 40).map((d) => (
                                <tr key={d.id} className="hover:bg-[#F3F5F8]">
                                  <td className="px-3 py-2 font-semibold text-wan-ink">{d.label}</td>
                                  <td className="px-3 py-2">{d.wandroneValue}</td>
                                  <td className="px-3 py-2">{d.eraporValue}</td>
                                  <td className="px-3 py-2 text-wan-slate">{d.note}</td>
                                  <td className="px-3 py-2 text-right whitespace-nowrap">
                                    {d.fixKind && (
                                      <button
                                        type="button"
                                        disabled={controlsLocked}
                                        onClick={() => {
                                          if (d.fixKind === "pull_siswa") handleInspectForPull("siswa");
                                          else if (d.fixKind === "pull_nilai") handleInspectForPull("nilai", d.subjectId);
                                          else if (d.fixKind === "pull_ekskul") handleInspectForPull("ekskul");
                                          else if (d.fixKind === "pull_kokurikuler") handleInspectForPull("kokurikuler");
                                          else if (d.fixKind === "pull_absensi") handleInspectForPull("absensi");
                                          else if (d.fixKind === "push_tp") handleInspectForPush(d.subjectId, "tp");
                                          else if (d.fixKind === "push_nilai") handleInspectForPush(d.subjectId, "nilai");
                                          else if (d.fixKind === "push_ekskul") handleInspectForPush(undefined, "ekskul");
                                          else if (d.fixKind === "push_kokurikuler") handleInspectForPush(undefined, "kokurikuler");
                                          else if (d.fixKind === "push_absensi") handleInspectForPush(undefined, "absensi");
                                          else if (d.fixKind === "pull_kelengkapan") handleInspectForPush(undefined, "siswa");
                                        }}
                                        className="rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0F766E] px-2.5 py-1 text-[11px] font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                                      >
                                        Perbaiki
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {sec.diffs.length > 40 && (
                            <div className="px-3 py-1.5 bg-[#F8FAFC] border-t border-[#D6DCE5] text-[11px] text-wan-slate font-medium">
                              Menampilkan 40 dari {sec.diffs.length} selisih (+{sec.diffs.length - 40} lainnya). Klik Perbaiki untuk melihat &amp; memproses seluruh baris.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-[#D6DCE5] p-6 text-center text-xs text-wan-slate">
                  Klik tombol <strong>Periksa Kesesuaian Data</strong> di kanan atas untuk melihat perbandingan lengkap dan daftar selisih jika ada data yang belum sinkron.
                </div>
              )}
            </div>
          ) : (
          <>
          <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold">
                  2
                </span>
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  {direction === "pull"
                    ? "Langkah 2 · Pilih Data yang Akan Diambil (E-Raport Dapodik → E-Raport WanDrone)"
                    : "Langkah 2 · Pilih Data yang Akan Dikirim (E-Raport WanDrone → E-Raport Dapodik)"}
                </h3>
              </div>

              <button
                type="button"
                disabled={controlsLocked}
                onClick={() => setShowSyncOptions((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  showSyncOptions
                    ? "border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16]"
                    : "border-[#D6DCE5] bg-[#F8FAFC] hover:bg-slate-200 text-wan-slate"
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Opsi Tambahan</span>
              </button>
            </div>

            {direction === "pull" ? (
              /* TAB AMBIL DATA (PULL) — 1 BARIS PEMILIH + 1 PANEL AKSI AKTIF */
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {(
                    [
                      {
                        key: "siswa" as const,
                        label: "Daftar Siswa",
                        badge: `${students.length} siswa (${studentsWithNisnCount} NISN)`,
                      },
                      { key: "tp" as const, label: "Tujuan Pembelajaran", badge: `${pullSubjectTps.length} TP` },
                      {
                        key: "nilai" as const,
                        label: "Nilai & T/R",
                        badge: `${pullSubjectGradeRows.filter((r) => r.final_score !== null).length}/${students.length}`,
                      },
                      { key: "ekskul" as const, label: "Ekstrakurikuler", badge: `${ekskulRows.length} data` },
                      { key: "absensi" as const, label: "Kehadiran & Catatan", badge: `${attRows.length} siswa` },
                      { key: "kokurikuler" as const, label: "Kokurikuler", badge: "8 Dimensi" },
                    ] as const
                  ).map((item) => {
                    const active = pullKind === item.key;
                    const itemLock = getPullLockReason(item.key);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={controlsLocked}
                        onClick={() => setPullKind(item.key)}
                        className={`rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                          active
                            ? "border-[#0F766E] bg-[#0F766E] text-white shadow-sm"
                            : "border-[#D6DCE5] bg-[#F8FAFC] hover:bg-slate-100 text-wan-ink"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold truncate">{item.label}</span>
                          {itemLock && <Lock className={`w-3 h-3 shrink-0 ${active ? "text-amber-200" : "text-slate-400"}`} />}
                        </div>
                        <div className={`text-[10px] font-mono mt-0.5 ${active ? "text-[#CCFBF1]" : "text-wan-slate"}`}>
                          {item.badge}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* PANEL AKSI TUNGGAL AMBIL DATA */}
                <div className="rounded-xl border border-[#D6DCE5] bg-[#F8FAFC] p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    {(pullKind === "tp" || pullKind === "nilai") && (
                      <select
                        value={pullSubjectId}
                        disabled={controlsLocked}
                        onChange={(e) => setPullSubjectId(e.target.value)}
                        className="h-10 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs font-bold text-wan-ink sm:min-w-[240px] disabled:opacity-50"
                      >
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={controlsLocked || Boolean(getPullLockReason(pullKind))}
                      onClick={() =>
                        handleInspectForPull(
                          pullKind,
                          pullKind === "tp" || pullKind === "nilai" ? pullSubjectId : undefined
                        )
                      }
                      className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-4 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                    >
                      {activeBtnKey === "inspect_pull" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowDownToLine className="w-4 h-4" />
                      )}
                      <span>
                        {activeBtnKey === "inspect_pull"
                          ? "Memeriksa Data..."
                          : `Periksa & Ambil ${
                              pullKind === "siswa"
                                ? "Daftar Siswa"
                                : pullKind === "tp"
                                ? `TP (${pullSubject?.name || "Pilih Mapel"})`
                                : pullKind === "nilai"
                                ? `Nilai (${pullSubject?.name || "Pilih Mapel"})`
                                : pullKind === "ekskul"
                                ? "Ekstrakurikuler"
                                : pullKind === "kokurikuler"
                                ? "Kokurikuler (8 Dimensi)"
                                : "Kehadiran & Catatan"
                            }`}
                      </span>
                    </button>
                  </div>

                  {getPullLockReason(pullKind) && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5 font-medium">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{getPullLockReason(pullKind)}</span>
                    </div>
                  )}

                  {showSyncOptions && (
                    <div className="rounded-lg bg-white border border-[#D6DCE5] p-3 text-xs flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-2 font-semibold text-wan-slate">
                        <span>Mode navigasi E-Raport Dapodik:</span>
                        <select
                          value={useShadowTab ? "shadow" : "active"}
                          disabled={controlsLocked}
                          onChange={(e) => handleToggleShadowTabMode(e.target.value === "shadow")}
                          className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                        >
                          <option value="shadow">Tab Bayangan di latar belakang (disarankan)</option>
                          <option value="active">Buka langsung di Tab E-Raport Dapodik utama</option>
                        </select>
                      </label>
                      {pullKind === "siswa" && (
                        <label className="inline-flex items-center gap-2 font-semibold text-wan-slate">
                          <span>Mode simpan siswa:</span>
                          <select
                            value={pullStudentMode}
                            disabled={controlsLocked}
                            onChange={(e) =>
                              setPullStudentMode(e.target.value as "all" | "fill_empty" | "only_new")
                            }
                            className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                          >
                            <option value="fill_empty">Lengkapi biodata yang kosong saja (aman)</option>
                            <option value="all">Samakan semua biodata sesuai E-Raport Dapodik</option>
                            <option value="only_new">Tambahkan siswa baru saja</option>
                          </select>
                        </label>
                      )}
                      {pullKind === "tp" && (
                        <>
                          <label className="inline-flex items-center gap-2 font-semibold text-wan-slate">
                            <span>Semester TP:</span>
                            <select
                              value={String(pullTpSemFilter)}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                setPullTpSemFilter(
                                  e.target.value === "ALL" ? "ALL" : (Number(e.target.value) as 1 | 2)
                                )
                              }
                              className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                            >
                              <option value="ALL">Semua Semester</option>
                              <option value="1">Semester 1</option>
                              <option value="2">Semester 2</option>
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-2 font-semibold text-wan-slate">
                            <span>Mode simpan TP:</span>
                            <select
                              value={pullTpMode}
                              disabled={controlsLocked}
                              onChange={(e) => setPullTpMode(e.target.value as "add_new" | "replace")}
                              className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                            >
                              <option value="add_new">Tambahkan TP baru saja (aman)</option>
                              <option value="replace">Ganti daftar TP mapel ini</option>
                            </select>
                          </label>
                        </>
                      )}
                      {pullKind === "nilai" && (
                        <>
                          <label className="inline-flex items-center gap-2 font-semibold text-wan-slate">
                            <span>Mode simpan nilai:</span>
                            <select
                              value={pullNilaiMode}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                setPullNilaiMode(e.target.value as "fill_empty" | "overwrite")
                              }
                              className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                            >
                              <option value="fill_empty">Isi nilai E-Raport WanDrone yang kosong saja (aman)</option>
                              <option value="overwrite">Timpa nilai E-Raport WanDrone dengan E-Raport Dapodik</option>
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={controlsLocked}
                              checked={pullIncludeTr}
                              onChange={(e) => setPullIncludeTr(e.target.checked)}
                            />
                            <span>Sertakan penanda T/R otomatis</span>
                          </label>
                          {pullIncludeTr && pullNilaiMode === "fill_empty" && (
                            <label className="inline-flex items-center gap-1.5 font-semibold text-[#0F766E] cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={controlsLocked}
                                checked={pullSyncTrEvenIfFilled}
                                onChange={(e) => setPullSyncTrEvenIfFilled(e.target.checked)}
                              />
                              <span>Samakan centang T/R meski nilai sudah terisi (skor tetap aman)</span>
                            </label>
                          )}
                        </>
                      )}
                      {pullKind === "ekskul" && (
                        <label className="inline-flex items-center gap-2 font-semibold text-wan-slate">
                          <span>Mode simpan ekskul:</span>
                          <select
                            value={pullEkskulMode}
                            disabled={controlsLocked}
                            onChange={(e) =>
                              setPullEkskulMode(e.target.value as "fill_empty" | "overwrite")
                            }
                            className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                          >
                            <option value="fill_empty">Isi siswa yang belum punya ekskul ini (aman)</option>
                            <option value="overwrite">Perbarui predikat &amp; deskripsi semua baris</option>
                          </select>
                        </label>
                      )}
                      {pullKind === "absensi" && (
                        <label className="inline-flex items-center gap-2 font-semibold text-wan-slate">
                          <span>Mode simpan kehadiran:</span>
                          <select
                            value={pullAbsensiMode}
                            disabled={controlsLocked}
                            onChange={(e) =>
                              setPullAbsensiMode(e.target.value as "fill_empty" | "overwrite")
                            }
                            className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                          >
                            <option value="fill_empty">Isi data E-Raport WanDrone yang kosong saja (aman)</option>
                            <option value="overwrite">Timpa kehadiran &amp; catatan dari E-Raport Dapodik</option>
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* TAB KIRIM DATA (PUSH) — 1 BARIS PEMILIH + 1 PANEL AKSI AKTIF */
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {(
                    [
                      {
                        key: "tp" as const,
                        label: "Kirim TP",
                        sub: `Per Mapel · ${syncedTpCount}/${subjects.length} selesai`,
                      },
                      {
                        key: "nilai" as const,
                        label: "Kirim Nilai & T/R",
                        sub: `Per Mapel · ${syncedNilaiCount}/${subjects.length} selesai`,
                      },
                      {
                        key: "ekskul" as const,
                        label: "Kirim Ekskul",
                        sub: `Per Kelas · ${ekskulRows.length} data`,
                      },
                      {
                        key: "kokurikuler" as const,
                        label: "Kirim Kokurikuler",
                        sub: "Per Kelas · 8 Dimensi",
                      },
                      {
                        key: "absensi" as const,
                        label: "Kirim Kehadiran & Catatan",
                        sub: `Per Kelas · ${attRows.length} siswa`,
                      },
                      {
                        key: "siswa" as const,
                        label: "Update Kelengkapan Siswa",
                        sub: `Per Kelas · ${students.length} siswa`,
                      },
                    ] as const
                  ).map((item) => {
                    const active = pushKind === item.key;
                    const itemLock = getPushLockReason(item.key);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={controlsLocked}
                        onClick={() => setPushKind(item.key)}
                        className={`rounded-lg border p-2.5 text-left transition-colors disabled:opacity-50 ${
                          active
                            ? "border-[#0F766E] bg-[#0A0E16] text-[#E8EEF4] shadow-sm"
                            : "border-[#D6DCE5] bg-[#F8FAFC] hover:bg-slate-100 text-wan-ink"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[10px] font-bold uppercase tracking-wide ${active ? "text-[#2DD4BF]" : "text-[#0F766E]"}`}>
                            {item.key === "tp" || item.key === "nilai" ? "Per Mapel" : "Per Kelas"}
                          </span>
                          {itemLock && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                        </div>
                        <div className="text-xs font-bold mt-0.5 truncate">{item.label}</div>
                        <div className={`text-[10px] mt-0.5 truncate ${active ? "text-slate-300" : "text-wan-slate"}`}>
                          {item.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* PANEL AKSI TUNGGAL KIRIM DATA */}
                <div className="rounded-xl border border-[#D6DCE5] bg-[#F8FAFC] p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    {(pushKind === "tp" || pushKind === "nilai") && (
                      <select
                        value={selectedSubjectId}
                        disabled={controlsLocked}
                        onChange={(e) => setSelectedSubjectId(e.target.value)}
                        className="h-10 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs font-bold text-wan-ink sm:min-w-[260px] disabled:opacity-50"
                      >
                        {subjects.map((s) => {
                          const tpDone = subjectTpStatuses[s.id] === "synced";
                          const valDone = subjectNilaiStatuses[s.id] === "synced";
                          const statusTag =
                            pushKind === "tp"
                              ? tpDone
                                ? " (Terkirim)"
                                : ""
                              : valDone
                              ? " (Terkirim)"
                              : "";
                          return (
                            <option key={s.id} value={s.id}>
                              {s.name}
                              {statusTag}
                            </option>
                          );
                        })}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={controlsLocked || Boolean(getPushLockReason(pushKind))}
                      onClick={() => handleInspectForPush()}
                      className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                    >
                      {activeBtnKey === "inspect_push" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowUpFromLine className="w-4 h-4" />
                      )}
                      <span>
                        {activeBtnKey === "inspect_push"
                          ? "Memeriksa Data..."
                          : `Periksa & Siapkan ${
                              pushKind === "tp"
                                ? `Kirim TP (${selectedSubject?.name || "Pilih Mapel"})`
                                : pushKind === "nilai"
                                ? `Kirim Nilai (${selectedSubject?.name || "Pilih Mapel"})`
                                : pushKind === "ekskul"
                                ? `Kirim Ekskul (${activeClass.name})`
                                : pushKind === "kokurikuler"
                                ? `Kirim Kokurikuler (${activeClass.name})`
                                : pushKind === "siswa"
                                ? `Update Kelengkapan Siswa (${activeClass.name})`
                                : `Kirim Kehadiran & Catatan (${activeClass.name})`
                            }`}
                      </span>
                    </button>
                    {pushKind === "nilai" && subjects.length > 1 && (
                      <button
                        type="button"
                        disabled={controlsLocked || !preflight.canOperate || students.length === 0}
                        onClick={inspectBatchPushAllSubjectsNilai}
                        title="Periksa & review Nilai & T/R seluruh mata pelajaran sebelum dikirim lewat 1 Tab Bayangan"
                        className="h-10 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0F766E] px-3.5 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {activeBtnKey === "batch_inspect_nilai" || activeBtnKey === "batch_push_nilai" ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ArrowUpFromLine className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {activeBtnKey === "batch_inspect_nilai"
                            ? "Memeriksa Semua Mapel..."
                            : "Review & Kirim Semua Mapel"}
                        </span>
                      </button>
                    )}
                  </div>

                  {(healthResult || structureDiag) && (
                    <div className="rounded-lg border border-[#D6DCE5] bg-white px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 text-wan-slate">
                      <span>
                        <strong>Diagnostik Koneksi:</strong>{" "}
                        {healthResult
                          ? `${healthResult.ok && healthResult.loggedIn ? "Sesi Aktif" : "Perlu Login"} · ${healthResult.latencyMs} ms · ${healthResult.origin || selectedTab?.origin}`
                          : ""}
                        {structureDiag?.ok
                          ? ` · ${structureDiag.totalMenuLinks} menu (${structureDiag.pages.length} halaman diinspeksi)`
                          : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setHealthResult(null);
                          setStructureDiag(null);
                        }}
                        className="text-[11px] font-semibold underline"
                      >
                        Tutup
                      </button>
                    </div>
                  )}

                  {batchPushReport && (
                    <div className="rounded-lg border border-[#0F766E]/30 bg-white p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-wan-ink">
                          Ringkasan Kirim Semua Mapel ({batchPushReport.done}/{batchPushReport.total})
                        </strong>
                        {!batchPushReport.running && (
                          <button
                            type="button"
                            onClick={() => setBatchPushReport(null)}
                            className="text-[11px] text-wan-slate underline"
                          >
                            Tutup
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                        {batchPushReport.items.map((it, idx) => (
                          <div
                            key={idx}
                            className={`rounded border px-2 py-1 text-[11px] ${
                              it.status === "synced"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                                : it.status === "error"
                                ? "border-rose-200 bg-rose-50 text-rose-900"
                                : "border-slate-200 bg-slate-50 text-slate-700"
                            }`}
                          >
                            <span className="font-bold">{it.subjectName}:</span> {it.note}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {getPushLockReason(pushKind) && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 flex items-center gap-1.5 font-medium">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{getPushLockReason(pushKind)}</span>
                    </div>
                  )}

                  {(pushKind === "tp" || pushKind === "nilai") && selectedSubject && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-wan-slate px-0.5">
                      <span>
                        Data E-Raport WanDrone siap:{" "}
                        <strong className="text-wan-ink">
                          {pushKind === "tp"
                            ? `${subjectTps.length} TP pada ${selectedSubject.name}`
                            : `${filledPushGradeCount}/${students.length} siswa bernilai (${filledPushDescCount} deskripsi & keterangan siap) pada ${selectedSubject.name}`}
                        </strong>
                        {!inferDapodikSubjectCode(selectedSubject) && (
                          <span className="ml-2 text-rose-700 font-semibold">
                            (Kode Dapodik belum diisi di menu Mapel)
                          </span>
                        )}
                      </span>
                      <span>
                        Progres kirim: TP {syncedTpCount}/{subjects.length} · Nilai {syncedNilaiCount}/{subjects.length}
                      </span>
                    </div>
                  )}

                  {/* OPSI TAMBAHAN TERLIPAT UNTUK KIRIM DATA */}
                  {showSyncOptions && (
                    <div className="rounded-lg bg-white border border-[#D6DCE5] p-3 text-xs flex flex-wrap items-center gap-3">
                      {pushKind === "tp" && (
                        <>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate">
                            <span>Semester TP:</span>
                            <select
                              value={String(pushTpSemFilter)}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                setPushTpSemFilter(
                                  e.target.value === "ALL" ? "ALL" : (Number(e.target.value) as 1 | 2)
                                )
                              }
                              className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                            >
                              <option value="ALL">Sesuai Semester Aktif</option>
                              <option value="1">Semester 1</option>
                              <option value="2">Semester 2</option>
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={controlsLocked}
                              checked={pushTpOnlyNew}
                              onChange={(e) => setPushTpOnlyNew(e.target.checked)}
                            />
                            <span>Centang otomatis TP baru saja</span>
                          </label>
                        </>
                      )}
                      {pushKind === "nilai" && (
                        <>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate">
                            <span>Mode konflik default:</span>
                            <select
                              value={pushNilaiDefaultChoice}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                setPushNilaiDefaultChoice(
                                  e.target.value as "only_empty" | "overwrite_all_diff"
                                )
                              }
                              className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                            >
                              <option value="only_empty">Isi yang kosong saja (aman)</option>
                              <option value="overwrite_all_diff">Pilih timpa nilai yang berbeda</option>
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={controlsLocked}
                              checked={pushIncludeTr}
                              onChange={(e) => setPushIncludeTr(e.target.checked)}
                            />
                            <span>Sertakan T/R otomatis</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={controlsLocked}
                              checked={pushIncludeDescription}
                              onChange={(e) => setPushIncludeDescription(e.target.checked)}
                            />
                            <span>Sertakan Deskripsi &amp; Keterangan (sesuai E-Raport WanDrone)</span>
                          </label>
                        </>
                      )}
                      {pushKind === "ekskul" && (
                        <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate">
                          <span>Mode kirim ekskul:</span>
                          <select
                            value={pushEkskulMode}
                            disabled={controlsLocked}
                            onChange={(e) =>
                              setPushEkskulMode(e.target.value as "fill_empty" | "overwrite_all")
                            }
                            className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                          >
                            <option value="fill_empty">Isi baris kosong di E-Raport Dapodik saja (aman)</option>
                            <option value="overwrite_all">Timpa semua data yang cocok</option>
                          </select>
                        </label>
                      )}
                      {pushKind === "absensi" && (
                        <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate">
                          <span>Cakupan pengiriman:</span>
                          <select
                            value={pushAbsensiScope}
                            disabled={controlsLocked}
                            onChange={(e) =>
                              setPushAbsensiScope(
                                e.target.value as "both" | "attendance_only" | "note_only"
                              )
                            }
                            className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                          >
                            <option value="both">Kehadiran &amp; Catatan Wali Kelas</option>
                            <option value="attendance_only">Kehadiran (Sakit/Izin/Alpa) saja</option>
                            <option value="note_only">Catatan Wali Kelas saja</option>
                          </select>
                        </label>
                      )}
                      {pushKind === "siswa" && (
                        <>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate">
                            <span>Sumber data WanDrone:</span>
                            <select
                              value={pushSiswaMode}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                setPushSiswaMode(
                                  e.target.value as "fill_empty" | "overwrite_from_wandrone"
                                )
                              }
                              className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                            >
                              <option value="fill_empty">Isi kolom kosong saja (aman)</option>
                              <option value="overwrite_from_wandrone">Timpa Alamat &amp; HP dari WanDrone</option>
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={controlsLocked}
                              checked={pushSiswaSyncName}
                              onChange={(e) => setPushSiswaSyncName(e.target.checked)}
                            />
                            <span>Ikut perbarui Nama Siswa</span>
                          </label>
                        </>
                      )}
                      <label className="inline-flex items-center gap-1.5 font-semibold text-wan-slate">
                        <span>Mode navigasi E-Raport Dapodik:</span>
                        <select
                          value={useShadowTab ? "shadow" : "active"}
                          disabled={controlsLocked}
                          onChange={(e) => handleToggleShadowTabMode(e.target.value === "shadow")}
                          className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs text-wan-ink"
                        >
                          <option value="shadow">Tab Bayangan di latar belakang (disarankan)</option>
                          <option value="active">Buka langsung di Tab E-Raport Dapodik utama</option>
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* LANGKAH 4 BANNER SUKSES + TOMBOL AJAKAN */}
          {direction === "push" && lastCompletedStage && (
            <div className="rounded-xl bg-emerald-50 border-2 border-emerald-400 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-display font-bold text-sm text-emerald-950">
                    {lastCompletedStage.kind === "tp"
                      ? `TP ${lastCompletedStage.subjectName} Berhasil Masuk ke E-Raport Dapodik!`
                      : lastCompletedStage.kind === "siswa"
                      ? `Kelengkapan Siswa (${lastCompletedStage.subjectName}) Berhasil Diperbarui di E-Raport Dapodik!`
                      : `Nilai ${lastCompletedStage.subjectName} Berhasil Masuk ke E-Raport Dapodik!`}
                  </div>
                  <div className="text-xs text-emerald-900 mt-0.5">
                    {lastCompletedStage.kind === "tp"
                      ? `TP ${lastCompletedStage.subjectName} sudah masuk. Jika siap, Anda dapat langsung mengirim Nilai & T/R untuk mapel yang sama.`
                      : lastCompletedStage.kind === "siswa"
                      ? lastCompletedStage.detail ||
                        "Data kelengkapan peserta didik pada menu Update Data Siswa (/data_siswa_walas) sudah tersimpan."
                      : nextPendingSubject
                      ? `Masih ada mapel lain yang belum selesai dikirim (TP ${syncedTpCount}/${subjects.length} · Nilai ${syncedNilaiCount}/${subjects.length}).`
                      : "Semua TP dan Nilai mata pelajaran di daftar sudah selesai dikirim!"}
                  </div>
                </div>
              </div>
              {lastCompletedStage.kind === "tp" ? (
                <button
                  type="button"
                  disabled={busyAction || !preflight.canOperate}
                  onClick={() => handleInspectForPush(lastCompletedStage.subjectId, "nilai")}
                  className="inline-flex items-center gap-1.5 shrink-0 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {activeBtnKey === "inspect_push_next" && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {activeBtnKey === "inspect_push_next"
                      ? `Menyiapkan Nilai ${lastCompletedStage.subjectName}...`
                      : `Kirim Nilai ${lastCompletedStage.subjectName} Sekarang`}
                  </span>
                  {activeBtnKey !== "inspect_push_next" && <ArrowRight className="w-4 h-4" />}
                </button>
              ) : lastCompletedStage.kind === "siswa" ? (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setPushAnalyzedKind("siswa")}
                  className="inline-flex items-center gap-1.5 shrink-0 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <span>Lihat / Edit Tabel Lagi</span>
                </button>
              ) : lastCompletedStage.kind === "nilai" && nextPendingSubject ? (
                  <button
                    type="button"
                    disabled={busyAction || !preflight.canOperate}
                    onClick={() =>
                      handleInspectForPush(
                        nextPendingSubject.id,
                        subjectTpStatuses[nextPendingSubject.id] === "synced" ? "nilai" : "tp"
                      )
                    }
                    className="inline-flex items-center gap-1.5 shrink-0 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {activeBtnKey === "inspect_push_next" && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {activeBtnKey === "inspect_push_next"
                        ? `Menyiapkan ${nextPendingSubject.name}...`
                        : `Mapel Berikutnya: ${
                            subjectTpStatuses[nextPendingSubject.id] === "synced"
                              ? "Kirim Nilai"
                              : "Kirim TP"
                          } ${nextPendingSubject.name}`}
                    </span>
                    {activeBtnKey !== "inspect_push_next" && <ArrowRight className="w-4 h-4" />}
                  </button>
              ) : null}
            </div>
          )}

          {/* LANGKAH 3: HASIL PEMERIKSAAN & PENYELESAIAN KONFLIK */}
          <div ref={pullReviewSectionRef} className="space-y-4 scroll-mt-4">
          {direction === "pull" && pullAnalyzedKind === "siswa" && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold">
                  3
                </span>
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 3 · Review &amp; Filter Data Siswa Sebelum Disimpan ke E-Raport WanDrone
                </h3>
              </div>

              {pullStudentRombels.length > 0 && (
                <div
                  className={`rounded-lg border p-3 space-y-2 ${
                    pullRombelNeedsSelection
                      ? "bg-amber-50 border-amber-300"
                      : "bg-[#F0FDFA] border-[#0F766E]/30"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-wan-ink flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-[#0F766E]" />
                      Filter Kelas / Rombel (Target Kelas Aktif: {activeClass?.name || "-"})
                    </div>
                    <select
                      value={pullStudentRombelFilter}
                      onChange={(e) => {
                        setPullStudentRombelFilter(e.target.value);
                        setPullStudentRombelConfirmAll(false);
                      }}
                      className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold text-wan-ink"
                    >
                      {pullHasMultipleRombels && (
                        <option value="">-- Wajib Pilih Kelas / Rombel --</option>
                      )}
                      {pullStudentRombels.map((rb) => (
                        <option key={rb.name} value={rb.name}>
                          {rb.name} ({rb.count} siswa)
                        </option>
                      ))}
                      {pullHasMultipleRombels && (
                        <option value="__ALL__">
                          Semua Rombel ({pullStudentRows.length} siswa 1 sekolah)
                        </option>
                      )}
                    </select>
                  </div>
                  {pullHasMultipleRombels && pullStudentRombelFilter === "" && (
                    <div className="text-[11px] text-amber-900 font-medium">
                      Terdeteksi {pullStudentRombels.length} kelas/rombel berbeda. Pilih rombel target di atas agar data sekolah lain tidak ikut masuk ke kelas {activeClass?.name || "aktif"}.
                    </div>
                  )}
                  {pullHasMultipleRombels && pullStudentRombelFilter === "__ALL__" && (
                    <label className="flex items-start gap-2 text-[11px] text-amber-950 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pullStudentRombelConfirmAll}
                        onChange={(e) => setPullStudentRombelConfirmAll(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-[#0F766E]"
                      />
                      <span>
                        Saya yakin ingin memproses SEMUA rombel ({pullStudentRows.length} siswa) ke kelas {activeClass?.name || "aktif"}.
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div className="rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pullStudentSearch}
                      onChange={(e) => setPullStudentSearch(e.target.value)}
                      placeholder="Cari nama siswa, NIS, NISN, atau rombel..."
                      className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#D6DCE5] bg-white text-xs"
                    />
                  </div>
                  <select
                    value={pullStudentMatchFilter}
                    onChange={(e) =>
                      setPullStudentMatchFilter(
                        e.target.value as
                          | "all"
                          | "actionable"
                          | "NEW_IN_ERAPOR"
                          | "MATCH_NISN"
                          | "MATCH_NAME"
                          | "AMBIGUOUS"
                      )
                    }
                    className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="all">Semua Status ({pullScopedStudentRows.length})</option>
                    <option value="actionable">Akan Disimpan</option>
                    <option value="NEW_IN_ERAPOR">Siswa Baru</option>
                    <option value="MATCH_NISN">Cocok NISN</option>
                    <option value="MATCH_NAME">Cocok Nama</option>
                    <option value="AMBIGUOUS">Mirip / Manual</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#D6DCE5]/80 text-[11px]">
                  <span className="text-wan-slate">
                    Menampilkan <strong>{pullFilteredStudentRows.length}</strong> dari{" "}
                    {pullScopedStudentRows.length} siswa pada cakupan filter
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={pullFilteredStudentRows.length === 0}
                      onClick={() => {
                        const visible = new Set(pullFilteredStudentRows.map((x) => x.rowKey));
                        setPullStudentRows((prev) =>
                          prev.map((r) => {
                            if (!visible.has(r.rowKey)) return r;
                            if (r.matchKind === "NEW_IN_ERAPOR") {
                              return { ...r, decision: "import_new" };
                            }
                            if (r.matchedStudent) {
                              return { ...r, decision: "update_existing" };
                            }
                            return r;
                          })
                        );
                      }}
                      className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-bold text-[#0F766E] disabled:opacity-40"
                    >
                      Pilih Semua Tampil
                    </button>
                    <button
                      type="button"
                      disabled={pullFilteredStudentRows.length === 0}
                      onClick={() => {
                        const visible = new Set(pullFilteredStudentRows.map((x) => x.rowKey));
                        setPullStudentRows((prev) =>
                          prev.map((r) => (visible.has(r.rowKey) ? { ...r, decision: "skip" } : r))
                        );
                      }}
                      className="h-7 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Lewati Semua Tampil
                    </button>
                    {pullScopedStudentRows.some((r) => r.matchedStudent && r.hasConflictDiff) && (
                      <button
                        type="button"
                        onClick={() => {
                          const visible = new Set(pullScopedStudentRows.map((x) => x.rowKey));
                          setPullStudentRows((prev) =>
                            prev.map((r) =>
                              visible.has(r.rowKey) && r.matchedStudent && r.hasConflictDiff
                                ? { ...r, decision: "update_existing" }
                                : r
                            )
                          );
                        }}
                        className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-bold text-[#0F766E]"
                      >
                        Samakan Semua Biodata
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 text-[11px] text-wan-slate bg-[#F3F5F8] border border-[#D6DCE5] rounded-lg px-3 py-2">
                <span>🟢 <strong>Siswa Baru:</strong> Belum ada di E-Raport WanDrone, siap ditambahkan.</span>
                <span>⚪ <strong>Cocok NISN/Nama:</strong> Sudah ada di E-Raport WanDrone.</span>
                <span>🟡 <strong>Mirip / Konfirmasi Manual:</strong> Nama mirip tapi NISN beda/kosong — pasangkan manual atau lewati.</span>
              </div>

              {pullOnlyWandrone.length > 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-950 font-medium flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Ada {pullOnlyWandrone.length} siswa di E-Raport WanDrone yang tidak ditemukan di E-Raport Dapodik (
                    {pullOnlyWandrone
                      .slice(0, 3)
                      .map((s) => s.full_name)
                      .join(", ")}
                    {pullOnlyWandrone.length > 3 ? ", ..." : ""}). Data mereka tidak dihapus otomatis.
                  </span>
                </div>
              )}

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 w-12">No</th>
                      <th className="px-3 py-2">Nama di E-Raport Dapodik</th>
                      {pullStudentRombels.length > 0 && <th className="px-3 py-2">Rombel</th>}
                      <th className="px-3 py-2">NIS / NISN</th>
                      <th className="px-3 py-2 text-center">L/P</th>
                      <th className="px-3 py-2">TTL &amp; Agama</th>
                      <th className="px-3 py-2">Status Kecocokan</th>
                      <th className="px-3 py-2">Pilihan Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pullFilteredStudentRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={pullStudentRombels.length > 0 ? 8 : 7}
                          className="px-4 py-8 text-center text-slate-500 bg-white"
                        >
                          {pullRombelNeedsSelection
                            ? "Silakan pilih kelas/rombel terlebih dahulu di kotak filter di atas."
                            : "Tidak ada siswa yang cocok dengan filter pencarian."}
                        </td>
                      </tr>
                    ) : (
                      pullFilteredStudentRows.map((row) => (
                        <tr key={row.rowKey} className="bg-white hover:bg-[#F3F5F8]">
                          <td className="px-3 py-2 font-mono">{row.incoming.attendance_number ?? "-"}</td>
                          <td className="px-3 py-2 font-semibold text-wan-ink">
                            {row.incoming.full_name}
                          </td>
                          {pullStudentRombels.length > 0 && (
                            <td className="px-3 py-2 font-medium text-slate-700">
                              {row.incoming.rombel?.trim() || "(Tanpa Rombel)"}
                            </td>
                          )}
                          <td className="px-3 py-2 font-mono">
                            {row.incoming.nis || "-"} / {row.incoming.nisn || "-"}
                          </td>
                          <td className="px-3 py-2 text-center">{row.incoming.gender || "-"}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {row.incoming.birth_place || row.incoming.birth_date
                              ? `${row.incoming.birth_place || "-"}, ${row.incoming.birth_date || "-"}`
                              : "-"}
                            {row.incoming.religion ? ` · ${row.incoming.religion}` : ""}
                          </td>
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
                              <option value="skip">Lewati (Pertahankan E-Raport WanDrone)</option>
                              {(row.matchKind === "NEW_IN_ERAPOR" || row.matchKind === "AMBIGUOUS") && (
                                <option value="import_new">Tambah sebagai Siswa Baru</option>
                              )}
                              {row.matchedStudent && (
                                <option value="update_existing">Perbarui Data di E-Raport WanDrone</option>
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
                                <option value="">-- Pilih Siswa E-Raport WanDrone --</option>
                                {students.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.full_name} ({s.nisn || "Tanpa NISN"})
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyPullStudents}
                  disabled={
                    controlsLocked ||
                    isWandroneLocked ||
                    !preflight.canOperate ||
                    pullRombelNeedsSelection ||
                    pullStudentActionableCount === 0
                  }
                  className="inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "apply_pull" && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {activeBtnKey === "apply_pull"
                      ? "Menyimpan Siswa..."
                      : `Langkah 4 · Simpan ${pullStudentActionableCount} Siswa ke E-Raport WanDrone`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "pull" && pullAnalyzedKind === "tp" && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 3 · Review, Filter &amp; Pilih TP ({pullSubject?.name ?? "-"})
                </h3>
                <span className="rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#0F766E]">
                  Terpilih {pullTpSelectedCount} dari {pullTpItems.length} TP
                </span>
              </div>

              <div className="rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pullTpSearch}
                      onChange={(e) => setPullTpSearch(e.target.value)}
                      placeholder="Cari teks rumusan TP..."
                      className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#D6DCE5] bg-white text-xs"
                    />
                  </div>
                  <select
                    value={String(pullTpPreviewSemFilter)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPullTpPreviewSemFilter(val === "1" ? 1 : val === "2" ? 2 : "ALL");
                    }}
                    className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="ALL">Semua Semester ({pullTpItems.length})</option>
                    <option value="1">Semester 1 (Ganjil)</option>
                    <option value="2">Semester 2 (Genap)</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#D6DCE5]/80 text-[11px]">
                  <span className="text-wan-slate">
                    Menampilkan <strong>{pullFilteredTpItems.length}</strong> dari {pullTpItems.length} TP
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pullFilteredTpItems.length === 0}
                      onClick={() => {
                        const visibleIdxs = new Set(pullFilteredTpItems.map((x) => x.idx));
                        setPullTpItems((prev) =>
                          prev.map((x, i) => (visibleIdxs.has(i) ? { ...x, selected: true } : x))
                        );
                      }}
                      className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-bold text-[#0F766E] disabled:opacity-40"
                    >
                      Pilih Semua Tampil
                    </button>
                    <button
                      type="button"
                      disabled={pullFilteredTpItems.length === 0}
                      onClick={() => {
                        const visibleIdxs = new Set(pullFilteredTpItems.map((x) => x.idx));
                        setPullTpItems((prev) =>
                          prev.map((x, i) => (visibleIdxs.has(i) ? { ...x, selected: false } : x))
                        );
                      }}
                      className="h-7 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Lewati Semua Tampil
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 w-10">Pilih</th>
                      <th className="px-3 py-2">Rumusan TP di E-Raport Dapodik</th>
                      <th className="px-3 py-2 w-24">Semester</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pullFilteredTpItems.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-6 text-center text-slate-500 bg-white">
                          Tidak ada TP yang cocok dengan filter saat ini.
                        </td>
                      </tr>
                    ) : (
                      pullFilteredTpItems.map(({ item, idx }) => (
                        <tr key={idx} className="bg-white hover:bg-[#F3F5F8]">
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
                          <td className="px-3 py-2">Sem {item.semester || activeYear?.semester || 1}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={requestApplyPullTps}
                  disabled={
                    controlsLocked ||
                    isWandroneLocked ||
                    !preflight.canOperate ||
                    pullTpSelectedCount === 0
                  }
                  className="inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "apply_pull" && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {activeBtnKey === "apply_pull"
                      ? "Menyimpan TP..."
                      : `Langkah 4 · Simpan ${pullTpSelectedCount} TP ke E-Raport WanDrone`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "pull" && pullAnalyzedKind === "nilai" && pullGradeRows.length > 0 && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 3 · Review, Filter &amp; Pilih Nilai dari E-Raport Dapodik ({pullSubject?.name ?? "-"})
                </h3>
                <span className="rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#0F766E]">
                  Terpilih {pullNilaiActionableCount} nilai ·{" "}
                  {pullNilaiMode === "fill_empty" ? "Isi Kosong Saja" : "Timpa Nilai Ada"}
                </span>
              </div>

              {pullNilaiMode === "fill_empty" &&
                pullIncludeTr &&
                !pullSyncTrEvenIfFilled &&
                pullGradeRows.some(
                  (r) =>
                    r.eraporTpSummary !== "-" &&
                    r.wandroneTpSummary !== "-" &&
                    r.eraporTpSummary !== r.wandroneTpSummary
                ) && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                    Sebagian siswa sudah memiliki nilai &amp; centang T/R sebelumnya di WanDrone yang berbeda dari Dapodik. Aktifkan{" "}
                    <strong>Samakan centang T/R meski nilai sudah terisi</strong> atau pilih mode{" "}
                    <strong>Timpa nilai E-Raport WanDrone</strong> lalu klik Periksa agar centang T/R siswa tersebut ikut disamakan.
                  </div>
                )}

              {pullIncludeTr && pullTpPreviewMapping.length > 0 && (
                <div className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#0F766E]">
                      Pemetaan TP E-Raport Dapodik → TP WanDrone (Semester {activeYear?.semester ?? 1})
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const resetMap: Record<number, Record<number, "" | "T" | "R">> = {};
                        for (const r of pullGradeRows) {
                          resetMap[r.rowIndex] = { ...r.eraporTpStatuses };
                        }
                        setPullTrRowOverrides(resetMap);
                        setPullTpColTargetOverrides({});
                      }}
                      className="h-7 rounded border border-[#0F766E]/40 bg-white hover:bg-[#CCFBF1] px-2.5 text-[11px] font-semibold text-[#0F766E]"
                    >
                      Reset T/R &amp; Pemetaan Sesuai Dapodik
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {pullTpPreviewMapping.map((m) => (
                      <div
                        key={m.col.colIndex}
                        className="rounded border border-[#D6DCE5] bg-white p-2 flex flex-col gap-1.5 text-[11px]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-wan-ink leading-snug">
                            <span className="inline-block rounded bg-slate-100 border border-slate-300 px-1.5 py-0.2 font-mono text-[10px] mr-1.5">
                              {m.shortCode}
                            </span>
                            {m.rawText || `TP ${m.idx + 1} (E-Raport Dapodik)`}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.isSkipped ? (
                            <span className="rounded bg-slate-100 border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Dilewati (tidak disinkronkan)
                            </span>
                          ) : m.matchedTp ? (
                            <span className="rounded bg-emerald-50 border border-emerald-300 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                              ✓ Cocok ke {m.matchedTp.tp_code}
                            </span>
                          ) : (
                            <span className="rounded bg-sky-50 border border-sky-300 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                              + Auto-buat TP baru (Sem {activeYear?.semester ?? 1})
                            </span>
                          )}
                          <select
                            value={m.overrideVal}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPullTpColTargetOverrides((prev) => ({
                                ...prev,
                                [m.col.colIndex]: val,
                              }));
                            }}
                            className="ml-auto h-6 max-w-[230px] rounded border border-[#D6DCE5] bg-white px-1.5 text-[10px] text-wan-ink"
                          >
                            <option value="__AUTO__">
                              Otomatis ({m.matchedTp ? `Cocok: ${m.matchedTp.tp_code}` : "Buat TP baru"})
                            </option>
                            {pullActiveSemTps.map((tp) => (
                              <option key={tp.id} value={tp.id}>
                                {tp.tp_code}: {tp.description.length > 42 ? `${tp.description.slice(0, 42)}…` : tp.description}
                              </option>
                            ))}
                            <option value="__SKIP__">Lewati kolom TP ini</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pullNilaiSearch}
                      onChange={(e) => setPullNilaiSearch(e.target.value)}
                      placeholder="Cari nama siswa atau NISN..."
                      className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#D6DCE5] bg-white text-xs"
                    />
                  </div>
                  <select
                    value={pullNilaiStatusFilter}
                    onChange={(e) =>
                      setPullNilaiStatusFilter(
                        e.target.value as "all" | "ready" | "diff" | "empty_erapor" | "unmatched"
                      )
                    }
                    className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="all">Semua Baris ({pullGradeRows.length})</option>
                    <option value="ready">Siap Diambil Sesuai Mode</option>
                    <option value="diff">Nilai Berbeda</option>
                    <option value="empty_erapor">Kosong di Dapodik</option>
                    <option value="unmatched">Tidak Cocok Siswa Aktif</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#D6DCE5]/80 text-[11px]">
                  <span className="text-wan-slate">
                    Menampilkan <strong>{pullFilteredGradeRows.length}</strong> dari {pullGradeRows.length} siswa
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pullFilteredGradeRows.length === 0}
                      onClick={() => {
                        setPullSelectedGradeKeys((prev) => {
                          const next = new Set(prev);
                          for (const r of pullFilteredGradeRows) {
                            if (isPullGradeEligible(r)) next.add(String(r.rowIndex));
                          }
                          return next;
                        });
                      }}
                      className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-bold text-[#0F766E] disabled:opacity-40"
                    >
                      Pilih Semua Tampil
                    </button>
                    <button
                      type="button"
                      disabled={pullFilteredGradeRows.length === 0}
                      onClick={() => {
                        setPullSelectedGradeKeys((prev) => {
                          const next = new Set(prev);
                          for (const r of pullFilteredGradeRows) {
                            next.delete(String(r.rowIndex));
                          }
                          return next;
                        });
                      }}
                      className="h-7 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Lewati Semua Tampil
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2 w-10 text-center">Pilih</th>
                      <th className="px-3 py-2 w-12">No</th>
                      <th className="px-3 py-2">Siswa</th>
                      <th className="px-3 py-2">Nilai &amp; T/R E-Raport Dapodik</th>
                      <th className="px-3 py-2">Nilai &amp; T/R WanDrone Sekarang</th>
                      {pullIncludeTr && pullTpPreviewMapping.length > 0 && (
                        <th className="px-3 py-2 min-w-[260px]">Preview T &amp; R ke WanDrone (Klik untuk Ubah)</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pullFilteredGradeRows.length === 0 ? (
                      <tr>
                        <td colSpan={pullIncludeTr && pullTpPreviewMapping.length > 0 ? 6 : 5} className="px-4 py-6 text-center text-slate-500 bg-white">
                          Tidak ada data nilai yang cocok dengan filter saat ini.
                        </td>
                      </tr>
                    ) : (
                      pullFilteredGradeRows.map((r) => {
                        const eligible = isPullGradeEligible(r);
                        const checked = eligible && pullSelectedGradeKeys.has(String(r.rowIndex));
                        const rowTrMap = pullTrRowOverrides[r.rowIndex] ?? r.eraporTpStatuses;
                        const targetScore =
                          pullNilaiMode === "overwrite"
                            ? r.eraporScore ?? r.wandroneScore
                            : r.wandroneScore ?? r.eraporScore;
                        const is100 = targetScore === 100;
                        return (
                          <tr key={r.rowIndex} className="bg-white hover:bg-[#F3F5F8] align-top">
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!eligible}
                                onChange={(e) => {
                                  const key = String(r.rowIndex);
                                  setPullSelectedGradeKeys((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(key);
                                    else next.delete(key);
                                    return next;
                                  });
                                }}
                              />
                            </td>
                            <td className="px-3 py-2">{r.no}</td>
                            <td className="px-3 py-2 font-semibold">
                              {r.studentName}
                              {!r.studentEnrollmentId && (
                                <div className="text-[10px] text-rose-600 font-normal">
                                  Tidak cocok siswa kelas aktif
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono font-bold text-[#0F766E]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>
                                  {r.eraporScore !== null ? r.eraporScore : <span className="text-slate-400 italic font-normal">Kosong</span>}
                                </span>
                                {r.eraporTpSummary && r.eraporTpSummary !== "-" && (
                                  <span className="rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-1.5 py-0.5 text-[10px] text-[#0F766E]">
                                    {r.eraporTpSummary}
                                  </span>
                                )}
                              </div>
                              {r.eraporTpDetail && r.eraporTpDetail !== "-" && (
                                <div className="text-[10px] font-sans font-normal text-slate-600 mt-0.5">
                                  {r.eraporTpDetail}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>
                                  {r.wandroneScore !== null ? r.wandroneScore : <span className="text-slate-400 italic">Kosong</span>}
                                </span>
                                {r.wandroneTpSummary && r.wandroneTpSummary !== "-" && (
                                  <span className="rounded bg-slate-100 border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-700">
                                    {r.wandroneTpSummary}
                                  </span>
                                )}
                              </div>
                              {r.wandroneTpDetail && r.wandroneTpDetail !== "-" && (
                                <div className="text-[10px] font-sans text-slate-500 mt-0.5">
                                  {r.wandroneTpDetail}
                                </div>
                              )}
                            </td>
                            {pullIncludeTr && pullTpPreviewMapping.length > 0 && (
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap gap-1.5">
                                  {pullTpPreviewMapping.map((m) => {
                                    if (m.isSkipped) return null;
                                    const flag = rowTrMap[m.col.colIndex] || "";
                                    const toggleFlag = (nextMode: "T" | "R") => {
                                      if (!eligible) return;
                                      setPullTrRowOverrides((prev) => {
                                        const curRow = { ...(prev[r.rowIndex] ?? r.eraporTpStatuses) };
                                        curRow[m.col.colIndex] = curRow[m.col.colIndex] === nextMode ? "" : nextMode;
                                        return { ...prev, [r.rowIndex]: curRow };
                                      });
                                    };
                                    return (
                                      <div
                                        key={m.col.colIndex}
                                        title={m.rawText || m.shortCode}
                                        className="inline-flex items-center gap-1 rounded border border-[#D6DCE5] bg-slate-50 px-1.5 py-0.5 text-[10px]"
                                      >
                                        <span className="font-mono font-bold text-slate-700 mr-0.5">
                                          {m.shortCode}
                                        </span>
                                        <button
                                          type="button"
                                          disabled={!eligible}
                                          onClick={() => toggleFlag("T")}
                                          className={`px-1.5 py-0.2 rounded font-bold border ${
                                            flag === "T"
                                              ? "bg-emerald-600 border-emerald-700 text-white"
                                              : "bg-white border-slate-300 text-slate-500 hover:bg-emerald-50"
                                          } disabled:opacity-40`}
                                        >
                                          T
                                        </button>
                                        <button
                                          type="button"
                                          disabled={!eligible || is100}
                                          onClick={() => toggleFlag("R")}
                                          className={`px-1.5 py-0.2 rounded font-bold border ${
                                            flag === "R" && !is100
                                              ? "bg-amber-500 border-amber-600 text-white"
                                              : "bg-white border-slate-300 text-slate-500 hover:bg-amber-50"
                                          } disabled:opacity-40`}
                                        >
                                          R
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyPullGradesFromErapor}
                  disabled={
                    controlsLocked ||
                    isWandroneLocked ||
                    !preflight.canOperate ||
                    pullNilaiActionableCount === 0
                  }
                  className="inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "apply_pull" && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {activeBtnKey === "apply_pull"
                      ? "Menyimpan Nilai..."
                      : `Langkah 4 · Simpan ${pullNilaiActionableCount} Nilai ke E-Raport WanDrone`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "pull" && pullAnalyzedKind === "ekskul" && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 3 · Review, Filter &amp; Pilih Ekstrakurikuler ({pullEkskulItems.length} baris terisi)
                </h3>
                <span className="rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#0F766E]">
                  Terpilih {pullEkskulActionableCount} baris
                </span>
              </div>

              <div className="rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pullEkskulSearch}
                      onChange={(e) => setPullEkskulSearch(e.target.value)}
                      placeholder="Cari nama siswa, ekskul, predikat, atau deskripsi..."
                      className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#D6DCE5] bg-white text-xs"
                    />
                  </div>
                  {pullEkskulNames.length > 1 && (
                    <select
                      value={pullEkskulNameFilter}
                      onChange={(e) => setPullEkskulNameFilter(e.target.value)}
                      className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="all">Semua Ekstrakurikuler ({pullEkskulNames.length})</option>
                      {pullEkskulNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#D6DCE5]/80 text-[11px]">
                  <span className="text-wan-slate">
                    Menampilkan <strong>{pullFilteredEkskulItems.length}</strong> dari {pullEkskulItems.length} baris
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pullFilteredEkskulItems.length === 0}
                      onClick={() => {
                        setPullSelectedEkskulRowIdxs((prev) => {
                          const next = new Set(prev);
                          for (const r of pullFilteredEkskulItems) next.add(r.rowIndex);
                          return next;
                        });
                      }}
                      className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-bold text-[#0F766E] disabled:opacity-40"
                    >
                      Pilih Semua Tampil
                    </button>
                    <button
                      type="button"
                      disabled={pullFilteredEkskulItems.length === 0}
                      onClick={() => {
                        setPullSelectedEkskulRowIdxs((prev) => {
                          const next = new Set(prev);
                          for (const r of pullFilteredEkskulItems) next.delete(r.rowIndex);
                          return next;
                        });
                      }}
                      className="h-7 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Lewati Semua Tampil
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 w-10 text-center">Pilih</th>
                      <th className="px-3 py-2">Nama Siswa</th>
                      <th className="px-3 py-2">Ekstrakurikuler</th>
                      <th className="px-3 py-2">Predikat</th>
                      <th className="px-3 py-2">Deskripsi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pullFilteredEkskulItems.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-500 bg-white">
                          Tidak ada data ekstrakurikuler yang cocok dengan filter saat ini.
                        </td>
                      </tr>
                    ) : (
                      pullFilteredEkskulItems.map((r) => (
                        <tr key={r.rowIndex} className="bg-white hover:bg-[#F3F5F8]">
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={pullSelectedEkskulRowIdxs.has(r.rowIndex)}
                              onChange={(e) => {
                                setPullSelectedEkskulRowIdxs((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(r.rowIndex);
                                  else next.delete(r.rowIndex);
                                  return next;
                                });
                              }}
                            />
                          </td>
                          <td className="px-3 py-2 font-semibold">{r.studentName}</td>
                          <td className="px-3 py-2">{r.ekskulName}</td>
                          <td className="px-3 py-2 font-bold">{r.eraporPredicate || "-"}</td>
                          <td className="px-3 py-2 text-wan-slate">{r.eraporDescription || "-"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyPullEkskul}
                  disabled={
                    controlsLocked ||
                    isWandroneLocked ||
                    !preflight.canOperate ||
                    pullEkskulActionableCount === 0
                  }
                  className="inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "apply_pull" && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {activeBtnKey === "apply_pull"
                      ? "Menyimpan Ekstrakurikuler..."
                      : `Langkah 4 · Simpan ${pullEkskulActionableCount} Ekstrakurikuler ke E-Raport WanDrone`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "pull" && pullAnalyzedKind === "absensi" && pullAttendanceRows.length > 0 && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 3 · Review, Filter &amp; Pilih Kehadiran/Catatan dari E-Raport Dapodik
                </h3>
                <span className="rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#0F766E]">
                  Terpilih {pullAbsensiActionableCount} dari {pullAttendanceRows.length} siswa
                </span>
              </div>

              <div className="rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pullAbsensiSearch}
                      onChange={(e) => setPullAbsensiSearch(e.target.value)}
                      placeholder="Cari nama siswa, NISN, atau catatan..."
                      className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#D6DCE5] bg-white text-xs"
                    />
                  </div>
                  <select
                    value={pullAbsensiStatusFilter}
                    onChange={(e) =>
                      setPullAbsensiStatusFilter(e.target.value as "all" | "ready" | "empty_erapor")
                    }
                    className="h-8 rounded-lg border border-[#D6DCE5] bg-white px-2.5 text-xs font-semibold"
                  >
                    <option value="all">Semua Baris ({pullAttendanceRows.length})</option>
                    <option value="ready">Siap Diambil Sesuai Mode</option>
                    <option value="empty_erapor">Kosong di Dapodik</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#D6DCE5]/80 text-[11px]">
                  <span className="text-wan-slate">
                    Mode: <strong>{pullAbsensiMode === "fill_empty" ? "Isi kosong saja" : "Timpa (status kenaikan kelas tetap utuh)"}</strong> · Tampil <strong>{pullFilteredAttendanceRows.length}</strong> siswa
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pullFilteredAttendanceRows.length === 0}
                      onClick={() => {
                        setPullSelectedAbsensiKeys((prev) => {
                          const next = new Set(prev);
                          for (const r of pullFilteredAttendanceRows) {
                            if (isPullAbsensiEligible(r)) next.add(r.rowKey);
                          }
                          return next;
                        });
                      }}
                      className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-bold text-[#0F766E] disabled:opacity-40"
                    >
                      Pilih Semua Tampil
                    </button>
                    <button
                      type="button"
                      disabled={pullFilteredAttendanceRows.length === 0}
                      onClick={() => {
                        setPullSelectedAbsensiKeys((prev) => {
                          const next = new Set(prev);
                          for (const r of pullFilteredAttendanceRows) next.delete(r.rowKey);
                          return next;
                        });
                      }}
                      className="h-7 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 font-semibold text-slate-700 disabled:opacity-40"
                    >
                      Lewati Semua Tampil
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 w-10 text-center">Pilih</th>
                      <th className="px-3 py-2">Siswa</th>
                      <th className="px-3 py-2">E-Raport Dapodik (S/I/A &amp; Catatan)</th>
                      <th className="px-3 py-2">E-Raport WanDrone Sekarang</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pullFilteredAttendanceRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500 bg-white">
                          Tidak ada data kehadiran/catatan yang cocok dengan filter saat ini.
                        </td>
                      </tr>
                    ) : (
                      pullFilteredAttendanceRows.map((row) => {
                        const eligible = isPullAbsensiEligible(row);
                        const checked = eligible && pullSelectedAbsensiKeys.has(row.rowKey);
                        return (
                          <tr key={row.rowKey} className="bg-white hover:bg-[#F3F5F8]">
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!eligible}
                                onChange={(e) => {
                                  setPullSelectedAbsensiKeys((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(row.rowKey);
                                    else next.delete(row.rowKey);
                                    return next;
                                  });
                                }}
                              />
                            </td>
                            <td className="px-3 py-2 font-semibold text-wan-ink">
                              {row.studentName}
                              <div className="text-[11px] text-wan-slate font-mono">
                                NISN: {row.nisn || "-"}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-mono font-bold text-[#0F766E]">
                                {row.eraporSick !== null ||
                                row.eraporPermission !== null ||
                                row.eraporAbsent !== null
                                  ? `${row.eraporSick ?? 0}/${row.eraporPermission ?? 0}/${row.eraporAbsent ?? 0}`
                                  : "(Kosong)"}
                              </div>
                              {row.eraporNote && (
                                <div className="text-[11px] text-wan-slate truncate max-w-xs">
                                  {row.eraporNote}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-mono">
                                {row.wandroneSick}/{row.wandronePermission}/{row.wandroneAbsent}
                              </div>
                              {row.wandroneNote && (
                                <div className="text-[11px] text-wan-slate truncate max-w-xs">
                                  {row.wandroneNote}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyPullAbsensi}
                  disabled={
                    controlsLocked ||
                    isWandroneLocked ||
                    !preflight.canOperate ||
                    pullAbsensiActionableCount === 0
                  }
                  className="inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "apply_pull" && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {activeBtnKey === "apply_pull"
                      ? "Menyimpan Kehadiran & Catatan..."
                      : `Langkah 4 · Simpan ${pullAbsensiActionableCount} Kehadiran & Catatan ke E-Raport WanDrone`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "pull" &&
            pullAnalyzedKind === "kokurikuler" &&
            (pullKokurikulerActivities.length > 0 || pullKokurikulerRows.length > 0) && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-sm text-wan-ink">
                    Langkah 3 · Sinkronisasi Daftar Kegiatan &amp; Nilai Kokurikuler
                  </h3>
                  <div className="text-[11px] text-wan-slate">
                    1) Seluruh kegiatan &amp; dimensi dari e-Rapor SD Dapodik disinkronkan lengkap ke WanDrone terlebih dahulu ·{" "}
                    2) Capaian penilaian hanya menggunakan 3 tingkatan: <strong>Berkembang</strong>, <strong>Cakap</strong>,{" "}
                    dan <strong>Mahir</strong> beserta <strong>Catatan / Deskripsi Perkembangan</strong>.
                  </div>
                </div>
                <span className="rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#0F766E]">
                  {pullKokurikulerActivities.filter((a) => a.selected).length}/{pullKokurikulerActivities.length} kegiatan ·{" "}
                  {pullKokurikulerRows.filter((r) => r.selected && r.studentEnrollmentId).length} nilai dipilih
                </span>
              </div>

              {pullKokurikulerActivities.length > 0 && (
                <div className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-3 space-y-2">
                  <div className="text-xs font-bold text-[#0F766E]">
                    Daftar Kegiatan Kokurikuler di E-Raport Dapodik ({pullKokurikulerActivities.length} Kegiatan · Sinkron Lengkap ke WanDrone)
                  </div>
                  <div className="overflow-x-auto rounded border border-[#D6DCE5] bg-white">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                        <tr>
                          <th className="px-3 py-2 w-10 text-center">Pilih</th>
                          <th className="px-3 py-2">Nama Kegiatan Kokurikuler</th>
                          <th className="px-3 py-2">Dimensi Profil Lulusan</th>
                          <th className="px-3 py-2">Status di WanDrone</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6DCE5]">
                        {pullKokurikulerActivities.map((act) => (
                          <tr key={act.activityId} className="hover:bg-[#F3F5F8]">
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={act.selected}
                                onChange={(e) =>
                                  setPullKokurikulerActivities((prev) =>
                                    prev.map((item) =>
                                      item.activityId === act.activityId
                                        ? { ...item, selected: e.target.checked }
                                        : item
                                    )
                                  )
                                }
                              />
                            </td>
                            <td className="px-3 py-2 font-semibold text-wan-ink">
                              {act.activityName}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap gap-1">
                                {act.dimensions.map((d) => (
                                  <span
                                    key={`${act.activityId}-${d.eRaporId}`}
                                    className="rounded border border-[#D6DCE5] bg-slate-50 px-1.5 py-0.5 text-[10px]"
                                  >
                                    <strong>{d.wandroneDimName}</strong>{" "}
                                    <span className="text-slate-500">
                                      ({d.filledCount}/{d.totalCount} nilai)
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-[11px]">
                              {act.existingProjectId ? (
                                act.missingDimIds.length > 0 ? (
                                  <span className="rounded bg-amber-50 border border-amber-300 px-1.5 py-0.5 font-semibold text-amber-800">
                                    Sudah ada (+{act.missingDimIds.length} dimensi)
                                  </span>
                                ) : (
                                  <span className="rounded bg-emerald-50 border border-emerald-300 px-1.5 py-0.5 font-semibold text-emerald-800">
                                    ✓ Sudah lengkap
                                  </span>
                                )
                              ) : (
                                <span className="rounded bg-sky-50 border border-sky-300 px-1.5 py-0.5 font-semibold text-sky-800">
                                  + Buat Kegiatan Baru
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {pullKokurikulerRows.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-wan-ink">
                      Pratinjau Nilai &amp; Catatan Siswa ({pullKokurikulerRows.length} baris siap disinkronkan)
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPullKokurikulerRows((prev) =>
                            prev.map((r) => (r.studentEnrollmentId ? { ...r, selected: true } : r))
                          )
                        }
                        className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 text-[11px] font-bold text-[#0F766E]"
                      >
                        Pilih Semua Cocok
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPullKokurikulerRows((prev) => prev.map((r) => ({ ...r, selected: false })))
                        }
                        className="h-7 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 text-[11px] font-semibold text-wan-slate"
                      >
                        Kosongkan Pilihan
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0 z-10">
                        <tr>
                          <th className="px-3 py-2 w-10 text-center">Pilih</th>
                          <th className="px-3 py-2">Siswa</th>
                          <th className="px-3 py-2">Kegiatan &amp; Dimensi</th>
                          <th className="px-3 py-2">Capaian Dapodik</th>
                          <th className="px-3 py-2">Di WanDrone Sekarang</th>
                          <th className="px-3 py-2 min-w-[320px]">Catatan / Deskripsi Perkembangan (Dapat Diedit)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6DCE5]">
                        {pullKokurikulerRows.map((row) => {
                          const formatLevelLabel = (lvl: string) =>
                            lvl === "SAB" || lvl === "Mahir" || lvl === "3"
                              ? "Mahir"
                              : lvl === "BSH" || lvl === "Cakap" || lvl === "2"
                              ? "Cakap"
                              : "Berkembang";
                          return (
                          <tr key={row.rowKey} className="hover:bg-[#F3F5F8] align-top">
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                disabled={!row.studentEnrollmentId}
                                checked={row.selected}
                                onChange={(e) =>
                                  setPullKokurikulerRows((prev) =>
                                    prev.map((r) =>
                                      r.rowKey === row.rowKey ? { ...r, selected: e.target.checked } : r
                                    )
                                  )
                                }
                              />
                            </td>
                            <td className="px-3 py-2 font-semibold text-wan-ink">
                              {row.studentName}
                              <div className="text-[11px] text-wan-slate font-mono">
                                NISN: {row.nisn || "-"}
                                {!row.studentEnrollmentId && (
                                  <span className="ml-1.5 text-rose-600 font-sans">(Belum cocok siswa kelas)</span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-wan-ink">{row.activityName}</div>
                              <div className="text-[11px] text-wan-slate">{row.dimensionName}</div>
                            </td>
                            <td className="px-3 py-2 font-bold text-[#0F766E]">
                              <div>{formatLevelLabel(row.level)}</div>
                              {row.fromDescOnly && (
                                <div className="text-[10px] font-medium text-amber-700 mt-0.5">
                                  Nilai kosong · disimpulkan dari deskripsi
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-wan-slate">
                              {row.existingLevel ? formatLevelLabel(row.existingLevel) : "(Belum ada)"}
                            </td>
                            <td className="px-3 py-2 space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${
                                    row.hasEraporDesc
                                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                                      : "bg-slate-100 border-slate-300 text-slate-600"
                                  }`}
                                >
                                  {row.hasEraporDesc ? "Dari e-Rapor" : "Otomatis"}
                                </span>
                              </div>
                              <textarea
                                rows={3}
                                value={row.processNote}
                                onChange={(e) => {
                                  const nextNote = e.target.value;
                                  setPullKokurikulerRows((prev) =>
                                    prev.map((r) =>
                                      r.rowKey === row.rowKey
                                        ? {
                                            ...r,
                                            processNote: nextNote,
                                            selected: r.studentEnrollmentId ? true : r.selected,
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="w-full min-h-[68px] rounded border border-[#D6DCE5] bg-white px-2 py-1 text-[11px] leading-relaxed resize-y"
                              />
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                  Belum ada nilai capaian siswa (1/2/3) yang terisi pada kegiatan di e-Rapor Dapodik. Klik{" "}
                  <strong>Langkah 4</strong> tetap aman untuk membuat seluruh daftar kegiatan kokurikuler secara lengkap terlebih dahulu di WanDrone.
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyPullKokurikuler}
                  disabled={
                    controlsLocked ||
                    isWandroneLocked ||
                    !preflight.canOperate ||
                    (pullKokurikulerActivities.filter((a) => a.selected).length === 0 &&
                      pullKokurikulerRows.filter((r) => r.selected && r.studentEnrollmentId).length === 0)
                  }
                  className="inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] text-white px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "apply_pull" && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {activeBtnKey === "apply_pull"
                      ? "Menyinkronkan Kokurikuler..."
                      : `Langkah 4 · Sinkronkan ${pullKokurikulerActivities.filter((a) => a.selected).length} Kegiatan & ${
                          pullKokurikulerRows.filter((r) => r.selected && r.studentEnrollmentId).length
                        } Nilai ke WanDrone`}
                  </span>
                </button>
              </div>
            </div>
          )}
          </div>

          <div ref={pushReviewSectionRef} className="space-y-4 scroll-mt-4">
          {direction === "push" && pushAnalyzedKind === "nilai" && pushGradeRows.length > 0 && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#0A0E16] text-[#2DD4BF] text-xs font-bold">
                    3
                  </span>
                  <h3 className="font-display font-bold text-sm text-wan-ink">
                    Langkah 3 · Periksa &amp; Selesaikan Konflik ({selectedSubject?.name})
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyPushBulkMode("only_empty")}
                    className="h-8 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-3 text-xs font-bold text-[#0F766E]"
                  >
                    Mode Aman: Isi yang Kosong Saja
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPushBulkMode("overwrite_all_diff")}
                    className="h-8 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 px-3 text-xs font-bold text-amber-900"
                  >
                    Timpa Semua yang Berbeda
                  </button>
                </div>
              </div>

              {pushMissingEraporTpWarn && (
                <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950">
                  <strong>Info:</strong> Template nilai di Tab E-Raport Dapodik memiliki{" "}
                  <strong>0 kolom TP</strong>, sehingga hanya kolom Nilai Akhir yang terisi (penanda T/R akan terisi bila TP sudah ada di E-Raport Dapodik).
                </div>
              )}

              {!pushIncludeTr && parsedTemplate && parsedTemplate.tpColumns.length > 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950">
                  <strong>Perhatian Opsi T/R Nonaktif:</strong> Anda mematikan opsi <em>Sertakan T/R otomatis</em>. Kolom TP pada file Excel akan mempertahankan isi E-Raport Dapodik sebelumnya — bila masih kosong untuk siswa bernilai &lt; 100, E-Raport Dapodik dapat menandai baris sebagai <strong>Tidak Valid</strong> saat diunggah.
                </div>
              )}

              {pushGradeRows.some(
                (r) => r.trWarning && r.category !== "SAME" && r.category !== "BLOCKED"
              ) && (
                <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950">
                  <strong>Peringatan Aturan T/R E-Raport Dapodik:</strong> Terdapat{" "}
                  <strong>
                    {
                      pushGradeRows.filter(
                        (r) => r.trWarning && r.category !== "SAME" && r.category !== "BLOCKED"
                      ).length
                    }{" "}
                    siswa
                  </strong>{" "}
                  dengan nilai &lt; 100 tanpa penanda <code>R</code> (atau nilai 100 tanpa <code>T</code>). Data tetap dikirim apa adanya sesuai E-Raport WanDrone ke Form Web E-Raport Dapodik, tetapi deskripsi rapor bagian <em>perlu peningkatan</em> bisa kosong atau perlu penyesuaian jika E-Raport Dapodik mewajibkan minimal 1 <code>R</code>.
                </div>
              )}

              {/* 4 Kotak Angka Besar + Keterangan Arti Tiap Indikator */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 space-y-1">
                  <div className="text-[11px] font-bold text-emerald-800">🟢 Siap Isi Baru</div>
                  <div className="text-xl font-display font-bold text-emerald-950">
                    {pushGradeRows.filter((r) => r.category === "READY_NEW").length} Siswa
                  </div>
                  <p className="text-[10px] text-emerald-900 leading-snug">
                    Di E-Raport Dapodik masih kosong &amp; data E-Raport WanDrone valid — aman langsung dikirim.
                  </p>
                </div>
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-1">
                  <div className="text-[11px] font-bold text-amber-800">
                    🟡 Butuh Pilihan (Konflik)
                  </div>
                  <div className="text-xl font-display font-bold text-amber-950">
                    {pushGradeRows.filter((r) => r.category === "CONFLICT").length} Siswa
                  </div>
                  <p className="text-[10px] text-amber-900 leading-snug">
                    Di E-Raport Dapodik sudah ada nilai berbeda — pilih pertahankan, timpa, atau tarik balik.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 space-y-1">
                  <div className="text-[11px] font-bold text-slate-700">⚪ Sudah Sama</div>
                  <div className="text-xl font-display font-bold text-slate-900">
                    {pushGradeRows.filter((r) => r.category === "SAME").length} Siswa
                  </div>
                  <p className="text-[10px] text-slate-700 leading-snug">
                    Nilai &amp; T/R di kedua aplikasi sudah identik — dilewati otomatis.
                  </p>
                </div>
                <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 space-y-1">
                  <div className="text-[11px] font-bold text-rose-800">
                    🔴 Tertahan / Diblokir
                  </div>
                  <div className="text-xl font-display font-bold text-rose-950">
                    {pushGradeRows.filter((r) => r.category === "BLOCKED").length} Siswa
                  </div>
                  <p className="text-[10px] text-rose-900 leading-snug">
                    Siswa tidak cocok atau nilai/T-R belum valid — ditolak otomatis demi keamanan.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                    <tr>
                      <th className="px-3 py-2">No</th>
                      <th className="px-3 py-2">Siswa (Konflik Ditaruh Paling Atas)</th>
                      <th className="px-3 py-2">E-Raport Dapodik Sekarang</th>
                      <th className="px-3 py-2">Nilai &amp; T/R WanDrone</th>
                      <th className="px-3 py-2 min-w-[260px]">Deskripsi &amp; Keterangan (Sistem Anda)</th>
                      <th className="px-3 py-2">Status &amp; Proteksi</th>
                      <th className="px-3 py-2">Keputusan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {sortedPushGradeRows.map((row) => (
                      <tr
                        key={row.rowIndex}
                        className={
                          row.category === "CONFLICT"
                            ? "bg-amber-50/70"
                            : row.category === "BLOCKED"
                            ? "bg-rose-50/60"
                            : "bg-white hover:bg-[#F3F5F8]"
                        }
                      >
                        <td className="px-3 py-2 align-top">{row.no}</td>
                        <td className="px-3 py-2 align-top">
                          <div className="font-semibold text-wan-ink">{row.studentName}</div>
                          <div className="text-[11px] text-wan-slate font-mono">
                            NISN: {row.nisn || "-"} · {row.matchedBy}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-top">
                          {row.eraporScore !== null ? (
                            <div className="space-y-0.5">
                              <span className="font-mono font-semibold">
                                {row.eraporScore} ({row.eraporTpSummary})
                              </span>
                              <div className="text-[11px] text-wan-slate">
                                Keterangan: <strong>{row.eraporPredicateLabel}</strong>
                              </div>
                              {row.eraporDescription && (
                                <div className="text-[11px] text-slate-600 leading-snug max-w-[240px]">
                                  {row.eraporDescription}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Kosong</span>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top">
                          {row.wandroneScore !== null ? (
                            <div className="space-y-0.5">
                              <span className="font-mono font-bold text-[#0F766E]">
                                {row.wandroneScore} ({row.wandroneTpSummary})
                              </span>
                              {row.wandroneTpDetail !== "-" && (
                                <div className="text-[10px] font-mono text-wan-slate">
                                  {row.wandroneTpDetail}
                                </div>
                              )}
                              <div>
                                <span
                                  className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    row.validStatus === "Valid"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : "bg-amber-50 text-amber-800 border border-amber-200"
                                  }`}
                                >
                                  {row.validStatus}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Kosong</span>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top max-w-[340px]">
                          {row.wandroneScore !== null ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
                                  {row.wandronePredicateLabel}
                                </span>
                                {row.isManualDescription && (
                                  <span className="inline-flex rounded bg-sky-100 border border-sky-200 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                                    Manual
                                  </span>
                                )}
                                {!pushIncludeDescription && (
                                  <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                    Deskripsi tidak dikirim
                                  </span>
                                )}
                              </div>
                              {row.wandroneDescription ? (
                                <p className="text-[11px] text-wan-ink leading-relaxed whitespace-pre-line">
                                  {row.wandroneDescription}
                                </p>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">
                                  Deskripsi belum terbentuk (lengkapi centang TP T/R)
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top">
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
                          {row.trWarning && (
                            <div className="text-[11px] font-semibold text-amber-800 mt-0.5">
                              ⚠ {row.trWarning}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top">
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
                              <option value="keep_erapor">Pertahankan E-Raport Dapodik (Jangan Kirim)</option>
                              <option value="overwrite_erapor">
                                {row.category === "READY_NEW"
                                  ? "Kirim ke E-Raport Dapodik"
                                  : "Timpa dengan Nilai E-Raport WanDrone"}
                              </option>
                              {row.category === "CONFLICT" && row.studentEnrollmentId && !isWandroneLocked && (
                                <option value="pull_to_wandrone">
                                  Tarik Nilai E-Raport Dapodik ke E-Raport WanDrone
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
                  <strong>{overwriteConflictRows.length}</strong> menimpa nilai lama ·{" "}
                  <strong>
                    {pushIncludeDescription
                      ? actionablePushRows.filter((r) => Boolean(r.wandroneDescription)).length
                      : 0}
                  </strong>{" "}
                  deskripsi &amp; keterangan) · Tarik balik: <strong>{pullBackConflictRows.length}</strong> siswa
                </div>
                <button
                  type="button"
                  onClick={requestExecutePush}
                  disabled={
                    controlsLocked ||
                    !preflight.canOperate ||
                    pushRombelMismatch ||
                    (actionablePushRows.length === 0 && pullBackConflictRows.length === 0)
                  }
                  className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "exec_push" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )}
                  <span>
                    {activeBtnKey === "exec_push"
                      ? "Mengirim Nilai & Deskripsi..."
                      : pushIncludeDescription
                      ? "Langkah 4 · Kirim Nilai, T/R & Deskripsi ke Tab E-Raport Dapodik"
                      : "Langkah 4 · Kirim Nilai & T/R ke Tab E-Raport Dapodik"}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "push" && pushAnalyzedKind === "tp" && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 3 · Review Rencana Sinkronisasi TP ke E-Raport Dapodik ({selectedSubject?.name})
                </h3>
                {pushTpRows.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        applyPushTpRowsWithOrphans(
                          pushTpRows.map((r) =>
                            r.category === "READY_NEW"
                              ? { ...r, action: "ADD_NEW", includeInPush: true }
                              : r.category === "CONFLICT" && r.targetEraporIdKomp
                              ? { ...r, action: "EDIT_IN_PLACE", includeInPush: true }
                              : r
                          )
                        )
                      }
                      className="text-xs font-semibold px-2.5 py-1 rounded border border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16] hover:bg-[#99F6E4]"
                    >
                      Pilih Semua Perubahan
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyPushTpRowsWithOrphans(
                          pushTpRows.map((r) => ({ ...r, action: "KEEP", includeInPush: false }))
                        )
                      }
                      className="text-xs font-semibold px-2.5 py-1 rounded border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                      Lewati Semua
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-3 text-[11px] text-wan-slate bg-[#F3F5F8] border border-[#D6DCE5] rounded-lg px-3 py-2">
                <span>🔵 <strong>Edit di Tempat ({pushTpActionSummary.editRows.length}):</strong> Menimpa teks TP lama pada ID yang sama — <strong>tidak menumpuk</strong>.</span>
                <span>🟢 <strong>Tambah Baru ({pushTpActionSummary.addRows.length}):</strong> Dimasukkan sebagai TP baru.</span>
                <span>⚪ <strong>Sudah Sama ({pushTpRows.filter((r) => r.category === "SAME").length}):</strong> Tidak disentuh.</span>
                <span>🟣 <strong>Hanya di e-Rapor ({pushTpOrphans.length}):</strong> Tinjau di panel bawah.</span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                    <tr>
                      <th className="px-3 py-2 w-12">Kode</th>
                      <th className="px-3 py-2 min-w-[220px]">Teks Lama di E-Raport Dapodik</th>
                      <th className="px-3 py-2 min-w-[240px]">Teks Baru dari E-Raport WanDrone (Maks 100 Karakter)</th>
                      <th className="px-3 py-2 w-36">Status Deteksi</th>
                      <th className="px-3 py-2 min-w-[230px]">Aksi Saat Kirim</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pushTpRows.map((row) => {
                      const editableTargets = pushTpEraporPool.filter(
                        (item) =>
                          Boolean(item.idKomp) &&
                          (!pushTpRows.some(
                            (other) =>
                              other.tpId !== row.tpId &&
                              other.action === "EDIT_IN_PLACE" &&
                              other.targetEraporIdKomp === item.idKomp
                          ) ||
                            row.targetEraporIdKomp === item.idKomp)
                      );

                      return (
                        <tr key={row.tpId} className="bg-white align-top">
                          <td className="px-3 py-2 font-mono font-bold text-wan-ink">
                            <div>{row.tpCode}</div>
                            <div className="text-[10px] font-normal text-wan-slate">
                              Sem {row.semester}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-wan-slate">
                            {row.existingEraporMatch ? (
                              <div className="space-y-1">
                                <div className="text-wan-ink">{row.existingEraporMatch}</div>
                                {row.targetEraporIdKomp && (
                                  <div className="text-[10px] font-mono text-slate-500">
                                    ID: {row.targetEraporIdKomp.slice(0, 8)}...
                                    {row.targetEraporMeta?.tingkat ? ` · Kls ${row.targetEraporMeta.tingkat}` : ""}
                                    {row.targetEraporMeta?.fase ? ` · Fase ${row.targetEraporMeta.fase}` : ""}
                                    {row.targetEraporMeta?.semester ? ` · Sem ${row.targetEraporMeta.semester}` : ""}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="italic text-slate-400">
                                (Belum ada padanan di E-Raport Dapodik)
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-wan-ink">
                            <div>{row.condensedText}</div>
                            {row.originalLength > 100 && (
                              <div className="text-[10px] text-amber-700 mt-0.5">
                                Diringkas dari {row.originalLength} → {row.condensedText.length} karakter
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {row.category === "READY_NEW" && (
                              <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                                TP Baru
                              </span>
                            )}
                            {row.category === "SAME" && (
                              <span className="inline-block rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 font-bold">
                                Sudah Sama
                              </span>
                            )}
                            {row.category === "CONFLICT" && (
                              <span className="inline-block rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-bold">
                                Revisi / Mirip
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {row.category === "SAME" ? (
                              <span className="text-[11px] font-semibold text-slate-500">
                                Dipertahankan (tidak diubah)
                              </span>
                            ) : (
                              <select
                                value={
                                  row.action === "EDIT_IN_PLACE" && row.targetEraporIdKomp
                                    ? `EDIT:${row.targetEraporIdKomp}`
                                    : row.action
                                }
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v === "KEEP") {
                                    handleUpdatePushTpRowAction(row.tpId, "KEEP");
                                  } else if (v === "ADD_NEW") {
                                    handleUpdatePushTpRowAction(row.tpId, "ADD_NEW");
                                  } else if (v.startsWith("EDIT:")) {
                                    handleUpdatePushTpRowAction(
                                      row.tpId,
                                      "EDIT_IN_PLACE",
                                      v.slice("EDIT:".length)
                                    );
                                  }
                                }}
                                className="w-full h-8 rounded-md border border-[#D6DCE5] bg-white px-2 text-[11px] font-semibold text-wan-ink"
                              >
                                <option value="KEEP">Lewati (Jangan Kirim)</option>
                                {row.targetEraporIdKomp && (
                                  <option value={`EDIT:${row.targetEraporIdKomp}`}>
                                    Edit di Tempat → timpa padanan saat ini
                                  </option>
                                )}
                                <option value="ADD_NEW">Tambah sebagai TP Baru</option>
                                {editableTargets
                                  .filter((it) => it.idKomp !== row.targetEraporIdKomp)
                                  .map((it) => (
                                    <option key={it.idKomp} value={`EDIT:${it.idKomp}`}>
                                      Edit di Tempat → &ldquo;{it.text.slice(0, 36)}
                                      {it.text.length > 36 ? "..." : ""}&rdquo;
                                    </option>
                                  ))}
                              </select>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {pushTpOrphans.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-amber-950">
                      TP Hanya Ada di E-Raport Dapodik ({pushTpOrphans.length} item — tidak ada di daftar WanDrone saat ini)
                    </div>
                    <span className="text-[11px] text-amber-900">
                      Default aman: <strong>Pertahankan</strong>. Hapus permanen hanya disarankan jika belum dipakai pada Nilai Rapor.
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-amber-950 text-amber-50">
                        <tr>
                          <th className="px-3 py-1.5">Teks TP di E-Raport Dapodik</th>
                          <th className="px-3 py-1.5 w-36">Info</th>
                          <th className="px-3 py-1.5 w-52">Keputusan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {pushTpOrphans.map((orp) => (
                          <tr key={orp.key} className="align-top">
                            <td className="px-3 py-2 text-wan-ink">
                              <div>{orp.text}</div>
                              {orp.idKomp && (
                                <div className="text-[10px] font-mono text-slate-500">
                                  ID: {orp.idKomp.slice(0, 8)}...
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-[11px] text-wan-slate">
                              {orp.tingkat ? `Kls ${orp.tingkat}` : "-"}
                              {orp.fase ? ` · Fase ${orp.fase}` : ""}
                              {orp.semester ? ` · Sem ${orp.semester}` : ""}
                              {` · ${orp.status || "Aktif"}`}
                            </td>
                            <td className="px-3 py-2">
                              <select
                                value={orp.action}
                                disabled={!orp.idKomp}
                                onChange={(e) =>
                                  handleUpdatePushTpOrphanAction(
                                    orp.key,
                                    e.target.value as PushTpOrphanAction
                                  )
                                }
                                className="w-full h-8 rounded-md border border-[#D6DCE5] bg-white px-2 text-[11px] font-semibold text-wan-ink disabled:opacity-50"
                              >
                                <option value="KEEP">Pertahankan (Jangan Ubah)</option>
                                <option value="DEACTIVATE">Nonaktifkan (Status → Tidak Aktif)</option>
                                <option value="DELETE">Hapus Permanen (hapus_tujuan)</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="text-[11px] text-wan-slate">
                  Mengklik tombol di kanan akan membuka <strong>Review Final Menyeluruh</strong> sebelum data dikirim.
                </div>
                <button
                  type="button"
                  onClick={requestExecutePush}
                  disabled={
                    controlsLocked || !preflight.canOperate || pushTpSelectedCount === 0
                  }
                  className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "exec_push" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )}
                  <span>
                    {activeBtnKey === "exec_push"
                      ? "Menyinkronkan TP..."
                      : `Langkah 4 · Review Final & Kirim (${pushTpSelectedCount} Perubahan TP)`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "push" && pushAnalyzedKind === "ekskul" && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-wan-ink">
                  Langkah 3 · Pratinjau Kirim Ekstrakurikuler ke Tab E-Raport Dapodik ({activeClass.name})
                </h3>
                <span className="rounded bg-[#CCFBF1] border border-[#0F766E]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#0F766E]">
                  {
                    matchedEkskulRows.filter((r) =>
                      Boolean((r.eraporPredicate || "").trim() || (r.eraporDescription || "").trim())
                    ).length
                  }{" "}
                  sudah ada data di E-Raport Dapodik
                </span>
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-wan-slate bg-[#F3F5F8] border border-[#D6DCE5] rounded-lg px-3 py-2">
                <span>🟢 <strong>Siap Isi Baru:</strong> Data E-Raport Dapodik masih kosong &amp; cocok dengan WanDrone.</span>
                <span>🟡 <strong>Sudah Terisi di e-Rapor:</strong> Data sudah ada di E-Raport Dapodik (tergantung mode timpa/isi kosong).</span>
                <span>⚪ <strong>Dilewati:</strong> Tidak ada data ekskul untuk baris ini di E-Raport WanDrone.</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                    <tr>
                      <th className="px-3 py-2">No</th>
                      <th className="px-3 py-2">Siswa</th>
                      <th className="px-3 py-2">Ekstrakurikuler</th>
                      <th className="px-3 py-2">Data E-Raport Dapodik Sekarang</th>
                      <th className="px-3 py-2">Akan Dikirim (E-Raport WanDrone)</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {matchedEkskulRows.map((row) => {
                      const hasErapor = Boolean(
                        (row.eraporPredicate || "").trim() || (row.eraporDescription || "").trim()
                      );
                      const isSame =
                        hasErapor &&
                        (row.eraporPredicate || "").trim().toLowerCase() ===
                          (row.predicate || "").trim().toLowerCase() &&
                        (row.eraporDescription || "").trim() === (row.description || "").trim();
                      return (
                        <tr key={row.rowIndex} className="bg-white">
                          <td className="px-3 py-2">{row.no}</td>
                          <td className="px-3 py-2 font-semibold text-wan-ink">{row.studentName}</td>
                          <td className="px-3 py-2">{row.ekskulName}</td>
                          <td className="px-3 py-2">
                            {hasErapor ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                                  Sudah Terisi · {row.eraporPredicate || "-"}
                                </span>
                                {row.eraporDescription && (
                                  <div className="text-[11px] text-slate-600 line-clamp-2">
                                    {row.eraporDescription}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">Kosong</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <span className="font-bold text-[#0F766E]">{row.predicate || "-"}</span>
                            {row.description ? (
                              <div className="text-[11px] text-slate-700 line-clamp-2">
                                {row.description}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-2">
                            {!row.matched ? (
                              <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 font-bold">
                                Dilewati
                              </span>
                            ) : isSame ? (
                              <span className="rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 font-bold">
                                Sudah Sama
                              </span>
                            ) : hasErapor ? (
                              <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-bold">
                                Sudah Terisi (Timpa)
                              </span>
                            ) : (
                              <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                                Siap Isi Baru
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={requestExecutePush}
                  disabled={
                    controlsLocked ||
                    !preflight.canOperate ||
                    matchedEkskulRows.filter((r) => r.matched).length === 0
                  }
                  className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "exec_push" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )}
                  <span>
                    {activeBtnKey === "exec_push"
                      ? "Mengirim Ekstrakurikuler..."
                      : "Langkah 4 · Kirim Ekstrakurikuler ke Tab E-Raport Dapodik"}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "push" && pushAnalyzedKind === "absensi" && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <h3 className="font-display font-bold text-sm text-wan-ink">
                Langkah 3 · Pratinjau Kirim Kehadiran &amp; Catatan Wali Kelas ({activeClass.name})
              </h3>
              <div className="flex flex-wrap gap-3 text-[11px] text-wan-slate bg-[#F3F5F8] border border-[#D6DCE5] rounded-lg px-3 py-2">
                <span>🟢 <strong>Siap Isi Baru:</strong> Kolom absensi E-Raport Dapodik masih kosong — siap diisi.</span>
                <span>🟡 <strong>Berbeda:</strong> Angka Sakit/Izin/Alpa atau catatan berbeda — pilih pertahankan, timpa, atau tarik balik.</span>
                <span>⚪ <strong>Sudah Sama:</strong> Data sudah identik.</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                    <tr>
                      <th className="px-3 py-2">Siswa</th>
                      <th className="px-3 py-2">E-Raport Dapodik (S/I/A)</th>
                      <th className="px-3 py-2">E-Raport WanDrone (S/I/A &amp; Catatan)</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Keputusan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pushAttendanceRows.map((row) => (
                      <tr key={row.rowKey} className="bg-white">
                        <td className="px-3 py-2 font-semibold text-wan-ink">
                          {row.studentName}
                          <div className="text-[11px] text-wan-slate font-mono">
                            NISN: {row.nisn || "-"}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {row.eraporSick !== null ||
                          row.eraporPermission !== null ||
                          row.eraporAbsent !== null
                            ? `${row.eraporSick ?? 0}/${row.eraporPermission ?? 0}/${
                                row.eraporAbsent ?? 0
                              }`
                            : "(Kosong)"}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-mono font-bold text-[#0F766E]">
                            {row.wandroneSick}/{row.wandronePermission}/{row.wandroneAbsent}
                            {row.wandronePromotion
                              ? ` · ${formatPromotionLabel(row.wandronePromotion)}`
                              : ""}
                          </div>
                          {row.wandroneNote && (
                            <div className="text-[11px] text-wan-slate truncate max-w-xs">
                              {row.wandroneNote}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span className="text-[11px] font-semibold">{row.reason}</span>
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
                                setPushAttendanceRows((prev) =>
                                  prev.map((r) =>
                                    r.rowKey === row.rowKey
                                      ? { ...r, choice: e.target.value as PushConflictChoice }
                                      : r
                                  )
                                )
                              }
                              className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-xs font-semibold"
                            >
                              <option value="keep_erapor">Pertahankan E-Raport Dapodik</option>
                              <option value="overwrite_erapor">Kirim / Timpa ke E-Raport Dapodik</option>
                              {row.category === "CONFLICT" && !isWandroneLocked && (
                                <option value="pull_to_wandrone">Tarik ke E-Raport WanDrone</option>
                              )}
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
                  onClick={requestExecutePush}
                  disabled={
                    controlsLocked ||
                    !preflight.canOperate ||
                    pushAttendanceRows.filter(
                      (r) =>
                        r.category !== "BLOCKED" &&
                        r.choice !== "keep_erapor" &&
                        !(isWandroneLocked && r.choice === "pull_to_wandrone")
                    ).length === 0
                  }
                  className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "exec_push" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )}
                  <span>
                    {activeBtnKey === "exec_push"
                      ? "Mengirim Kehadiran & Catatan..."
                      : "Langkah 4 · Kirim Kehadiran & Catatan ke Tab E-Raport Dapodik"}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "push" && pushAnalyzedKind === "kokurikuler" && pushKokurikulerRows.length > 0 && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-sm text-wan-ink">
                    Langkah 3 · Pratinjau Kirim Kokurikuler ({activeClass.name})
                  </h3>
                  <div className="text-[11px] text-wan-slate">
                    {pushKokurikulerProjectTitle} ·{" "}
                    <strong>Kirim ke e-Rapor SD:</strong> MB / SB → 1 (Berkembang) · BSH → 2 (Cakap) · SAB → 3 (Mahir)
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPushKokurikulerRows((prev) => prev.map((r) => ({ ...r, selected: true })))}
                    className="h-7 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 text-[11px] font-bold text-[#0F766E]"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setPushKokurikulerRows((prev) => prev.map((r) => ({ ...r, selected: false })))}
                    className="h-7 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 px-2.5 text-[11px] font-semibold text-wan-slate"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                    <tr>
                      <th className="px-3 py-2 w-10 text-center">Pilih</th>
                      <th className="px-3 py-2">Siswa</th>
                      <th className="px-3 py-2">Proyek &amp; Dimensi</th>
                      <th className="px-3 py-2">Skala WanDrone</th>
                      <th className="px-3 py-2">Kode Kirim Dapodik</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pushKokurikulerRows.map((row) => (
                      <tr key={row.rowKey} className="hover:bg-[#F3F5F8]">
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setPushKokurikulerRows((prev) =>
                                prev.map((r) =>
                                  r.rowKey === row.rowKey ? { ...r, selected: e.target.checked } : r
                                )
                              )
                            }
                          />
                        </td>
                        <td className="px-3 py-2 font-semibold text-wan-ink">
                          {row.studentName}
                          <div className="text-[11px] text-wan-slate font-mono">NISN: {row.nisn || "-"}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold">{row.projectTitle}</div>
                          <div className="text-[11px] text-wan-slate">{row.dimensionName}</div>
                        </td>
                        <td className="px-3 py-2 font-bold">
                          {row.wandroneLevel === "MB"
                            ? "MB (Berkembang · Manual)"
                            : row.wandroneLevel === "SB"
                            ? "SB (Berkembang)"
                            : row.wandroneLevel === "BSH"
                            ? "BSH (Cakap)"
                            : row.wandroneLevel === "SAB"
                            ? "SAB (Mahir)"
                            : row.wandroneLevel}
                        </td>
                        <td className="px-3 py-2 font-bold text-[#0F766E]">
                          {row.eraporCode} ({row.eraporLabel})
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
                  disabled={
                    controlsLocked ||
                    !preflight.canOperate ||
                    pushKokurikulerRows.filter((r) => r.selected).length === 0
                  }
                  className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                >
                  {activeBtnKey === "exec_push" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )}
                  <span>
                    {activeBtnKey === "exec_push"
                      ? "Mengirim Kokurikuler..."
                      : `Langkah 4 · Kirim ${pushKokurikulerRows.filter((r) => r.selected).length} Capaian Kokurikuler`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {direction === "push" && pushAnalyzedKind === "siswa" && (
            <div className="rounded-xl bg-white border border-[#D6DCE5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-sm text-wan-ink">
                    Langkah 3 · Pratinjau &amp; Edit Kelengkapan Siswa (/data_siswa_walas · {activeClass.name})
                  </h3>
                  <p className="text-[11px] text-wan-slate mt-0.5">
                    Kolom yang berubah disorot hijau dan tersimpan otomatis sementara di browser hingga terkirim.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setPushSiswaRows((prev) =>
                        prev.map((r) => ({
                          ...r,
                          selected:
                            Object.keys(computeSiswaChangedFields(r, pushSiswaSyncName)).length > 0,
                        }))
                      )
                    }
                    className="text-xs font-semibold px-2.5 py-1 rounded border border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16] hover:bg-[#99F6E4]"
                  >
                    Pilih yang Berubah
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPushSiswaRows((prev) => prev.map((r) => ({ ...r, selected: true })))
                    }
                    className="text-xs font-semibold px-2.5 py-1 rounded border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPushSiswaRows((prev) => prev.map((r) => ({ ...r, selected: false })))
                    }
                    className="text-xs font-semibold px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              {/* Toolbar Isi Massal */}
              <div className="rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-2.5 flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={controlsLocked}
                  onClick={() => applyBulkSiswaAction("defaults")}
                  className="h-8 px-3 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] font-bold text-[11px] disabled:opacity-50"
                >
                  Isi Default Kosong (Anak Kandung, Kelas I, Salin Alamat → Ortu)
                </button>
                <div className="inline-flex items-center gap-1">
                  <select
                    value={bulkStatusKeluarga}
                    disabled={controlsLocked}
                    onChange={(e) => setBulkStatusKeluarga(e.target.value)}
                    className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-[11px]"
                  >
                    <option value="Anak Kandung">Anak Kandung</option>
                    <option value="Anak Angkat">Anak Angkat</option>
                    <option value="Anak Tiri">Anak Tiri</option>
                  </select>
                  <button
                    type="button"
                    disabled={controlsLocked}
                    onClick={() => applyBulkSiswaAction("status")}
                    className="h-8 px-2.5 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 font-semibold text-[11px]"
                  >
                    Isi Status Kosong
                  </button>
                </div>
                <div className="inline-flex items-center gap-1">
                  <select
                    value={bulkDiterimaKelas}
                    disabled={controlsLocked}
                    onChange={(e) => setBulkDiterimaKelas(e.target.value)}
                    className="h-8 rounded border border-[#D6DCE5] bg-white px-2 text-[11px]"
                  >
                    {["I", "II", "III", "IV", "V", "VI"].map((k) => (
                      <option key={k} value={k}>
                        Kelas {k}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={controlsLocked}
                    onClick={() => applyBulkSiswaAction("diterima")}
                    className="h-8 px-2.5 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 font-semibold text-[11px]"
                  >
                    Isi Diterima Kosong
                  </button>
                </div>
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={bulkSekolahAsal}
                    disabled={controlsLocked}
                    onChange={(e) => setBulkSekolahAsal(e.target.value)}
                    placeholder="Sekolah asal (mis. TK ...)"
                    className="h-8 w-40 rounded border border-[#D6DCE5] bg-white px-2 text-[11px]"
                  />
                  <button
                    type="button"
                    disabled={controlsLocked || !bulkSekolahAsal.trim()}
                    onClick={() => applyBulkSiswaAction("sekolah_asal")}
                    className="h-8 px-2.5 rounded border border-[#D6DCE5] bg-white hover:bg-slate-100 font-semibold text-[11px] disabled:opacity-50"
                  >
                    Isi Sekolah Asal Kosong
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
                <table className="w-full text-[11px] text-left min-w-[1250px]">
                  <thead className="bg-[#0A0E16] text-[#E8EEF4]">
                    <tr>
                      <th className="px-2 py-2 w-10 text-center">Kirim</th>
                      <th className="px-2 py-2 w-10 text-center">No</th>
                      <th className="px-2 py-2 min-w-[170px]">Nama Siswa</th>
                      <th className="px-2 py-2 min-w-[160px]">Alamat Siswa</th>
                      <th className="px-2 py-2 min-w-[130px]">Status Keluarga</th>
                      <th className="px-2 py-2 w-16">Anak Ke</th>
                      <th className="px-2 py-2 min-w-[130px]">Sekolah Asal</th>
                      <th className="px-2 py-2 w-24">Diterima Kls</th>
                      <th className="px-2 py-2 min-w-[160px]">Alamat Ortu</th>
                      <th className="px-2 py-2 min-w-[115px]">Telp Ortu</th>
                      <th className="px-2 py-2 min-w-[150px]">Alamat Wali</th>
                      <th className="px-2 py-2 min-w-[115px]">Telp Wali</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6DCE5]">
                    {pushSiswaRows.map((row) => {
                      const changed = computeSiswaChangedFields(row, pushSiswaSyncName);
                      const changedCount = Object.keys(changed).length;
                      const cellBg = (key: keyof SiswaKelengkapanFields) =>
                        key in changed
                          ? "border-emerald-500 bg-emerald-50 font-semibold"
                          : "border-[#D6DCE5] bg-white";
                      return (
                        <tr key={row.pesertaDidikId} className="bg-white align-top">
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                setPushSiswaRows((prev) =>
                                  prev.map((r) =>
                                    r.pesertaDidikId === row.pesertaDidikId
                                      ? { ...r, selected: e.target.checked }
                                      : r
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="px-2 py-2 text-center text-wan-slate">{row.no}</td>
                          <td className="px-2 py-2">
                            {pushSiswaSyncName ? (
                              <input
                                type="text"
                                value={row.draft.nm_siswa || ""}
                                disabled={controlsLocked}
                                onChange={(e) =>
                                  updatePushSiswaField(row.pesertaDidikId, "nm_siswa", e.target.value)
                                }
                                className={`h-7 w-full rounded border px-1.5 text-[11px] font-semibold ${cellBg(
                                  "nm_siswa"
                                )}`}
                              />
                            ) : (
                              <div className="font-semibold text-wan-ink">{row.studentName}</div>
                            )}
                            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-wan-slate">
                              <span>NISN: {row.nisn || "-"}</span>
                              {changedCount > 0 ? (
                                <span className="rounded-full bg-emerald-100 text-emerald-800 px-1.5 py-0.2 font-bold">
                                  {changedCount} ubah
                                </span>
                              ) : (
                                <span className="rounded-full bg-slate-100 text-slate-600 px-1.5 py-0.2">
                                  Sama
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={row.draft.alamat_siswa}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(row.pesertaDidikId, "alamat_siswa", e.target.value)
                              }
                              className={`h-7 w-full rounded border px-1.5 text-[11px] ${cellBg(
                                "alamat_siswa"
                              )}`}
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <select
                              value={row.draft.status_dalam_kel}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(
                                  row.pesertaDidikId,
                                  "status_dalam_kel",
                                  e.target.value
                                )
                              }
                              className={`h-7 w-full rounded border px-1 text-[11px] ${cellBg(
                                "status_dalam_kel"
                              )}`}
                            >
                              <option value="">--</option>
                              <option value="Anak Kandung">Anak Kandung</option>
                              <option value="Anak Angkat">Anak Angkat</option>
                              <option value="Anak Tiri">Anak Tiri</option>
                            </select>
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={row.draft.anak_ke}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(row.pesertaDidikId, "anak_ke", e.target.value)
                              }
                              className={`h-7 w-full rounded border px-1.5 text-[11px] text-center ${cellBg(
                                "anak_ke"
                              )}`}
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={row.draft.sekolah_asal}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(row.pesertaDidikId, "sekolah_asal", e.target.value)
                              }
                              className={`h-7 w-full rounded border px-1.5 text-[11px] ${cellBg(
                                "sekolah_asal"
                              )}`}
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <select
                              value={row.draft.diterima_kelas}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(
                                  row.pesertaDidikId,
                                  "diterima_kelas",
                                  e.target.value
                                )
                              }
                              className={`h-7 w-full rounded border px-1 text-[11px] ${cellBg(
                                "diterima_kelas"
                              )}`}
                            >
                              <option value="">--</option>
                              {["I", "II", "III", "IV", "V", "VI"].map((k) => (
                                <option key={k} value={k}>
                                  {k}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={row.draft.alamat_ortu}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(row.pesertaDidikId, "alamat_ortu", e.target.value)
                              }
                              className={`h-7 w-full rounded border px-1.5 text-[11px] ${cellBg(
                                "alamat_ortu"
                              )}`}
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={row.draft.telepon_ortu}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(row.pesertaDidikId, "telepon_ortu", e.target.value)
                              }
                              className={`h-7 w-full rounded border px-1.5 text-[11px] ${cellBg(
                                "telepon_ortu"
                              )}`}
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={row.draft.alamat_wali}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(row.pesertaDidikId, "alamat_wali", e.target.value)
                              }
                              className={`h-7 w-full rounded border px-1.5 text-[11px] ${cellBg(
                                "alamat_wali"
                              )}`}
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={row.draft.telepon_wali}
                              disabled={controlsLocked}
                              onChange={(e) =>
                                updatePushSiswaField(row.pesertaDidikId, "telepon_wali", e.target.value)
                              }
                              className={`h-7 w-full rounded border px-1.5 text-[11px] ${cellBg(
                                "telepon_wali"
                              )}`}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {bannerMsg && (
                <AlertBanner tone="success" message={bannerMsg} onClose={() => setBannerMsg(null)} />
              )}
              {bannerErr && (
                <AlertBanner tone="error" message={bannerErr} onClose={() => setBannerErr(null)} />
              )}

              {(() => {
                const selectedChangedCount = pushSiswaRows.filter(
                  (r) => r.selected && Object.keys(computeSiswaChangedFields(r, pushSiswaSyncName)).length > 0
                ).length;
                return (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={requestExecutePush}
                      disabled={controlsLocked || !preflight.canOperate || selectedChangedCount === 0}
                      className="inline-flex items-center gap-2 h-10 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-5 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                    >
                      {activeBtnKey === "exec_push" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowUpFromLine className="w-4 h-4" />
                      )}
                      <span>
                        {activeBtnKey === "exec_push"
                          ? "Mengirim Update Kelengkapan..."
                          : `Langkah 4 · Kirim Update Kelengkapan (${selectedChangedCount} Siswa) ke Tab E-Raport Dapodik`}
                      </span>
                    </button>
                  </div>
                );
              })()}
            </div>
          )}
          </div>

          {/* PENGATURAN LANJUTAN (TERSEMBUNYI UNTUK OPERATOR) */}
          <details className="rounded-xl bg-white border border-[#D6DCE5] p-3.5 text-xs">
            <summary className="cursor-pointer font-bold text-wan-slate">
              Pengaturan Lanjutan (Opsional — Override Manual Jika Link Otomatis Tab E-Raport Dapodik Tidak Terdeteksi)
            </summary>
            <div className="mt-3 rounded-lg bg-[#F3F5F8] border border-[#D6DCE5] p-2.5 space-y-1 text-[11px] text-wan-slate">
              <div>
                <strong>Terdeteksi otomatis dari Tab E-Raport Dapodik saat ini:</strong>{" "}
                {selectedTab?.excelLinks.find((l) => /f_nilai|ekskul|f_tp/i.test(`${l.text} ${l.href}`))
                  ?.absUrl || "(Belum ada link template pada halaman yang terbuka)"}
              </div>
              <div>
                <strong>Form upload otomatis:</strong>{" "}
                {selectedTab?.forms.find((f) => f.hasFileInput)?.action ||
                  "(Belum ada form upload file pada halaman yang terbuka)"}
              </div>
            </div>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="font-semibold text-wan-slate">
                      Override Manual URL Template ({direction === "pull" ? "Tab Ambil Data" : "Tab Kirim Data"})
                    </span>
                    <input
                      type="text"
                      value={direction === "pull" ? pullCustomTemplateUrl : customTemplateUrl}
                      onChange={(e) =>
                        direction === "pull"
                          ? setPullCustomTemplateUrl(e.target.value)
                          : setCustomTemplateUrl(e.target.value)
                      }
                      placeholder="Kosong = otomatis ikuti Tab E-Raport Dapodik yang sedang dibuka"
                      className="w-full h-9 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs text-wan-ink"
                    />
                  </label>
                  {direction === "push" && (
                    <label className="space-y-1 block">
                      <span className="font-semibold text-wan-slate">
                        Override Manual URL Form Upload (Tab Kirim Data)
                      </span>
                      <input
                        type="text"
                        value={customUploadAction}
                        onChange={(e) => setCustomUploadAction(e.target.value)}
                        placeholder="Kosong = selalu ikuti form di Tab E-Raport Dapodik"
                        className="w-full h-9 rounded-lg border border-[#D6DCE5] bg-white px-3 text-xs text-wan-ink"
                      />
                    </label>
                  )}
                </div>
                {((direction === "pull" && pullCustomTemplateUrl) ||
                  (direction === "push" && (customTemplateUrl || customUploadAction))) && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (direction === "pull") {
                          setPullCustomTemplateUrl("");
                        } else {
                          setCustomTemplateUrl("");
                          setCustomUploadAction("");
                        }
                      }}
                      className="rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800"
                    >
                      Hapus Override Manual (Kembali ke Mode Otomatis)
                    </button>
                  </div>
                )}
                {selectedTab && selectedTab.excelLinks.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-wan-slate">Klik untuk pilih manual:</span>
                    {selectedTab.excelLinks.slice(0, 6).map((l, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          direction === "pull"
                            ? setPullCustomTemplateUrl(l.absUrl)
                            : setCustomTemplateUrl(l.absUrl)
                        }
                        className="rounded border border-[#0F766E] bg-white hover:bg-[#CCFBF1] px-2 py-0.5 text-[11px] font-semibold text-[#0F766E]"
                      >
                        {l.text || l.href}
                      </button>
                    ))}
                  </div>
                )}
              </details>
          </>
          )}
        </div>
      )}

      <ExtensionSetupModal
        open={setupModalOpen}
        extStatus={extStatus}
        checking={checkingExt}
        onRecheck={refreshExtensionAndTabs}
        onDetected={handleModalExtDetected}
        onClose={() => setSetupModalOpen(false)}
      />

      <ConfirmDialog
        open={confirmPullTpReplaceOpen}
        title="Konfirmasi Ganti Daftar TP E-Raport WanDrone"
        message={`Mode "Ganti daftar TP mapel ini" akan menghapus TP lama ${
          pullTpSemFilter === "ALL" ? "(semua semester)" : `(Semester ${pullTpSemFilter})`
        } pada ${pullSubject?.name || "mapel terpilih"} sebelum menyimpan ${pullTpSelectedCount} TP dari E-Raport Dapodik.`}
        details={[
          "PERINGATAN: Kolom Sumatif Lingkup Materi (SLM) di menu Olah Nilai Sumatif beserta seluruh skor siswa yang terhubung ke TP lama yang dihapus akan ikut terhapus permanen (tidak dipulihkan oleh Rollback TP).",
          "Salinan TP lama akan dicatat ke Konsol Riwayat (20 Langkah) sehingga daftar TP dapat dipulihkan kembali lewat tombol Rollback.",
          "Pilihan TP (T/R) pada input nilai yang merujuk ke TP lama akan dibersihkan secara otomatis agar tidak meninggalkan tautan rusak.",
        ]}
        confirmLabel="Ya, Ganti Daftar TP"
        cancelLabel="Batal"
        tone="warning"
        busy={busyAction}
        onConfirm={handleApplyPullTps}
        onCancel={() => setConfirmPullTpReplaceOpen(false)}
      />

      <ConfirmDialog
        open={confirmOverwriteOpen}
        title="Konfirmasi Menimpa Nilai E-Raport Dapodik"
        message={`Anda memilih untuk menimpa ${overwritePendingCount} nilai yang sudah terisi di E-Raport Dapodik dengan nilai dari E-Raport WanDrone.`}
        details={[
          "Salinan nilai lama di E-Raport Dapodik akan disimpan ke Konsol Riwayat (20 Langkah) sebelum dikirim, sehingga bisa di-rollback kapan saja.",
          "Hanya baris yang Anda pilih 'Timpa' yang akan diubah; baris lain tetap aman.",
        ]}
        confirmLabel="Simpan Titik Pemulihan & Kirim"
        cancelLabel="Periksa Ulang"
        tone="warning"
        busy={busyAction}
        onConfirm={executePushNilai}
        onCancel={() => setConfirmOverwriteOpen(false)}
      />

      <ConfirmDialog
        open={confirmEkskulWebOpen}
        title="Konfirmasi Kirim Ekstrakurikuler via Form Web"
        message={`Template Excel Ekstrakurikuler tidak digunakan — ${matchedEkskulRows.filter((r) => r.matched).length} baris ekstrakurikuler akan dikirim langsung melalui form web E-Raport Dapodik.`}
        details={[
          "Data lama pada form web akan dicatat ke Konsol Riwayat (20 Langkah) sebelum disimpan.",
          "Predikat otomatis dipetakan ke skala web E-Raport (Sangat Baik=4, Baik=3, Cukup=2, Kurang=1).",
        ]}
        confirmLabel="Kirim Langsung via Web"
        cancelLabel="Batal"
        tone="warning"
        busy={busyAction}
        onConfirm={executePushEkskul}
        onCancel={() => setConfirmEkskulWebOpen(false)}
      />

      <ModalDialog
        open={Boolean(syncOutcomePopup)}
        title={syncOutcomePopup?.title || "Status Sinkronisasi Live"}
        subtitle={
          syncOutcomePopup
            ? syncOutcomePopup.direction === "pull"
              ? "Tarik Data (e-Rapor Dapodik → WanDrone)"
              : syncOutcomePopup.direction === "push"
              ? "Kirim Data (WanDrone → e-Rapor Dapodik)"
              : syncOutcomePopup.direction === "rollback"
              ? "Pemulihan / Rollback Data"
              : "Sinkronisasi Live"
            : undefined
        }
        maxWidthClass="max-w-lg"
        onClose={closeSyncOutcomePopup}
      >
        {syncOutcomePopup && (
          <div className="space-y-4">
            <div
              className={`rounded-xl border p-4 flex items-start gap-3 ${
                syncOutcomePopup.status === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                  : syncOutcomePopup.status === "warning"
                  ? "bg-amber-50 border-amber-200 text-amber-950"
                  : "bg-rose-50 border-rose-200 text-rose-950"
              }`}
            >
              <div
                className={`mt-0.5 shrink-0 rounded-full p-1.5 ${
                  syncOutcomePopup.status === "success"
                    ? "bg-emerald-100 text-emerald-700"
                    : syncOutcomePopup.status === "warning"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-rose-100 text-rose-700"
                }`}
              >
                {syncOutcomePopup.status === "success" ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : syncOutcomePopup.status === "warning" ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <XCircle className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                      syncOutcomePopup.status === "success"
                        ? "bg-emerald-200/80 text-emerald-900"
                        : syncOutcomePopup.status === "warning"
                        ? "bg-amber-200/80 text-amber-900"
                        : "bg-rose-200/80 text-rose-900"
                    }`}
                  >
                    {syncOutcomePopup.status === "success"
                      ? "Berhasil"
                      : syncOutcomePopup.status === "warning"
                      ? "Selesai dengan Catatan"
                      : "Gagal"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-medium leading-relaxed break-words">
                  {syncOutcomePopup.message}
                </p>
              </div>
            </div>

            {syncOutcomePopup.details && syncOutcomePopup.details.length > 0 && (
              <div className="rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] p-3">
                <div className="text-[11px] font-bold text-wan-slate uppercase tracking-wide mb-2">
                  Rincian Proses ({syncOutcomePopup.details.length})
                </div>
                <ul className="max-h-48 overflow-y-auto space-y-1.5 text-xs text-wan-ink pr-1">
                  {syncOutcomePopup.details.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 leading-snug">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                      <span className="break-words">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeSyncOutcomePopup}
                className={`inline-flex items-center justify-center px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                  syncOutcomePopup.status === "success"
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : syncOutcomePopup.status === "warning"
                    ? "bg-amber-600 hover:bg-amber-700 text-white"
                    : "bg-rose-600 hover:bg-rose-700 text-white"
                }`}
              >
                {syncOutcomePopup.status !== "error" &&
                ((syncOutcomePopup.direction === "pull" && Boolean(pullAnalyzedKind)) ||
                  (syncOutcomePopup.direction === "push" && Boolean(pushAnalyzedKind)))
                  ? "Lihat Review Data"
                  : "Tutup"}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={batchNilaiReviewOpen}
        title="Review Menyeluruh Sebelum Kirim Semua Mapel"
        subtitle={`Kelas ${activeClass?.name || "-"} · Mode konflik: ${
          pushNilaiDefaultChoice === "overwrite_all_diff"
            ? "Timpa semua perbedaan"
            : "Isi yang kosong di e-Rapor saja (aman)"
        } · ${pushIncludeTr ? "Dengan T/R" : "Tanpa T/R"}`}
        maxWidthClass="max-w-3xl"
        busy={busyAction}
        onClose={() => !busyAction && setBatchNilaiReviewOpen(false)}
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-lg border border-[#0F766E]/30 bg-[#F0FDFA] p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-bold text-[#0F766E]">
                {batchNilaiReviewItems.filter((i) => i.selected && i.ready && i.toSend.length > 0).length} dari{" "}
                {batchNilaiReviewItems.length} mapel akan dikirim (total{" "}
                {batchNilaiReviewItems
                  .filter((i) => i.selected && i.ready)
                  .reduce((acc, i) => acc + i.toSend.length, 0)}{" "}
                baris nilai siswa)
              </div>
              <div className="text-[11px] text-slate-600">
                Centang atau hapus centang mata pelajaran yang ingin dikirim ke Tab E-Raport Dapodik.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={pushNilaiDefaultChoice}
                disabled={busyAction}
                onChange={(e) => {
                  const nextMode = e.target.value as "only_empty" | "overwrite_all_diff";
                  setPushNilaiDefaultChoice(nextMode);
                  const wantOverwrite = nextMode === "overwrite_all_diff";
                  setBatchNilaiReviewItems((prev) =>
                    prev.map((row) =>
                      withBatchItemSelection(row, {
                        includeConflicts: wantOverwrite && row.conflictRows.length > 0,
                        selected: true,
                      })
                    )
                  );
                }}
                aria-label="Mode konflik pengiriman batch"
                className="h-7 rounded border border-[#D6DCE5] bg-white px-2 text-[11px] font-semibold text-wan-ink"
              >
                <option value="only_empty">Mode: Isi Kosong Saja</option>
                <option value="overwrite_all_diff">Mode: Timpa Semua Perbedaan</option>
              </select>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  setBatchNilaiReviewItems((prev) =>
                    prev.map((it) =>
                      withBatchItemSelection(it, {
                        includeConflicts:
                          it.includeConflicts || (it.readyNewRows.length === 0 && it.conflictRows.length > 0),
                        selected: true,
                      })
                    )
                  )
                }
                className="h-7 rounded border border-[#0F766E] bg-white hover:bg-[#CCFBF1] px-2.5 text-[11px] font-bold text-[#0F766E]"
              >
                Pilih Semua Siap
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  setBatchNilaiReviewItems((prev) => prev.map((it) => ({ ...it, selected: false })))
                }
                className="h-7 rounded border border-slate-300 bg-white hover:bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-700"
              >
                Kosongkan
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0">
                <tr>
                  <th className="px-3 py-2 w-10 text-center">Kirim</th>
                  <th className="px-3 py-2">Mata Pelajaran</th>
                  <th className="px-3 py-2 text-center">Baru</th>
                  <th className="px-3 py-2 text-center">Konflik</th>
                  <th className="px-3 py-2 text-center">Sama</th>
                  <th className="px-3 py-2 text-right">Akan Dikirim</th>
                  <th className="px-3 py-2">Keterangan Hasil Periksa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6DCE5]">
                {batchNilaiReviewItems.map((it) => {
                  const isChecked = it.selected && it.ready && it.toSend.length > 0;
                  return (
                    <tr key={it.subject.id} className="bg-white hover:bg-slate-50">
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!it.canSend || busyAction}
                          className={`h-4 w-4 accent-[#0F766E] ${
                            it.canSend && !busyAction ? "cursor-pointer" : "cursor-not-allowed opacity-50"
                          }`}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setBatchNilaiReviewItems((prev) =>
                              prev.map((row) =>
                                row.subject.id === it.subject.id
                                  ? withBatchItemSelection(row, {
                                      selected: checked,
                                      includeConflicts: checked
                                        ? row.includeConflicts ||
                                          (row.readyNewRows.length === 0 && row.conflictRows.length > 0)
                                        : row.includeConflicts,
                                    })
                                  : row
                              )
                            );
                          }}
                        />
                      </td>
                      <td className="px-3 py-2 font-semibold text-wan-ink">
                        <div>{it.subject.name}</div>
                        {it.canSend && it.readyNewRows.length > 0 && it.conflictRows.length > 0 && (
                          <label className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-amber-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={it.includeConflicts}
                              disabled={busyAction}
                              className="h-3 w-3 accent-amber-600 cursor-pointer"
                              onChange={(e) => {
                                const inc = e.target.checked;
                                setBatchNilaiReviewItems((prev) =>
                                  prev.map((row) =>
                                    row.subject.id === it.subject.id
                                      ? withBatchItemSelection(row, { includeConflicts: inc })
                                      : row
                                  )
                                );
                              }}
                            />
                            <span>Ikut timpa {it.conflictCount} konflik</span>
                          </label>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-emerald-700 font-bold">
                        {it.readyNewCount}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-amber-700 font-bold">
                        {it.conflictCount}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-slate-500">
                        {it.sameCount}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#0F766E]">
                        {it.ready && it.toSend.length > 0 ? `${it.toSend.length} siswa` : "-"}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">{it.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#D6DCE5]">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => setBatchNilaiReviewOpen(false)}
              className="h-9 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-4 text-xs font-semibold text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                busyAction ||
                batchNilaiReviewItems.filter((i) => i.selected && i.ready && i.toSend.length > 0)
                  .length === 0
              }
              onClick={() => void executeBatchPushAllSubjectsNilai(batchNilaiReviewItems)}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold disabled:bg-slate-300 disabled:text-slate-600"
            >
              <ArrowUpFromLine className="w-3.5 h-3.5" />
              <span>
                Kirim Sekarang (
                {batchNilaiReviewItems.filter((i) => i.selected && i.ready && i.toSend.length > 0).length}{" "}
                Mapel)
              </span>
            </button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={confirmPushTpReviewOpen}
        title="Review Final Menyeluruh Sebelum Kirim TP"
        subtitle={`${selectedSubject?.name || "-"} · ${activeClass?.name || "-"} · ${
          pushTpSemFilter === "ALL" ? `Semester ${activeYear?.semester || 1}` : `Semester ${pushTpSemFilter}`
        }`}
        maxWidthClass="max-w-3xl"
        busy={busyAction}
        onClose={() => setConfirmPushTpReviewOpen(false)}
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-wan-slate">Host Tujuan E-Raport Dapodik</div>
              <div className="font-mono font-bold text-wan-ink truncate">{selectedTab?.origin || "-"}</div>
            </div>
            <div>
              <div className="text-[11px] text-wan-slate">Mata Pelajaran Target</div>
              <div className="font-bold text-wan-ink">
                {selectedSubject?.name || "-"}{" "}
                <span className="font-mono text-[11px] text-wan-slate">
                  (
                    {selectedSubject
                      ? inferDapodikSubjectCode(selectedSubject) || selectedSubject.code || "-"
                      : "-"}
                  )
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2">
              <div className="text-base font-bold text-slate-700">
                {pushTpActionSummary.keepRows.length + pushTpActionSummary.orphanKeep.length}
              </div>
              <div className="text-[11px] text-slate-600">Dipertahankan</div>
            </div>
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-2">
              <div className="text-base font-bold text-sky-800">{pushTpActionSummary.editRows.length}</div>
              <div className="text-[11px] text-sky-700">Edit di Tempat</div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-2">
              <div className="text-base font-bold text-emerald-800">{pushTpActionSummary.addRows.length}</div>
              <div className="text-[11px] text-emerald-700">Tambah Baru</div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2">
              <div className="text-base font-bold text-amber-800">
                {pushTpActionSummary.orphanDeactivate.length}
              </div>
              <div className="text-[11px] text-amber-700">Dinonaktifkan</div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-2">
              <div className="text-base font-bold text-rose-800">
                {pushTpActionSummary.orphanDelete.length}
              </div>
              <div className="text-[11px] text-rose-700">Hapus Permanen</div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#D6DCE5]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0A0E16] text-[#E8EEF4] sticky top-0">
                <tr>
                  <th className="px-3 py-2 w-28">Aksi</th>
                  <th className="px-3 py-2">Sebelum (E-Raport Dapodik)</th>
                  <th className="px-3 py-2">Sesudah (Yang Akan Tersimpan)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6DCE5]">
                {pushTpActionSummary.editRows.map((r) => (
                  <tr key={`rev-ed-${r.tpId}`} className="bg-sky-50/40 align-top">
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-sky-100 text-sky-900 px-2 py-0.5 font-bold">
                        Edit In-Place
                      </span>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">{r.tpCode}</div>
                    </td>
                    <td className="px-3 py-2 text-wan-slate">{r.existingEraporMatch}</td>
                    <td className="px-3 py-2 font-medium text-wan-ink">{r.condensedText}</td>
                  </tr>
                ))}
                {pushTpActionSummary.addRows.map((r) => (
                  <tr key={`rev-add-${r.tpId}`} className="bg-emerald-50/30 align-top">
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-emerald-100 text-emerald-900 px-2 py-0.5 font-bold">
                        Tambah Baru
                      </span>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">{r.tpCode}</div>
                    </td>
                    <td className="px-3 py-2 italic text-slate-400">(Belum ada di E-Raport Dapodik)</td>
                    <td className="px-3 py-2 font-medium text-wan-ink">{r.condensedText}</td>
                  </tr>
                ))}
                {pushTpActionSummary.orphanDeactivate.map((o) => (
                  <tr key={`rev-deact-${o.key}`} className="bg-amber-50/40 align-top">
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-bold">
                        Nonaktifkan
                      </span>
                    </td>
                    <td className="px-3 py-2 text-wan-slate">{o.text} (Aktif)</td>
                    <td className="px-3 py-2 text-amber-950">{o.text} (Status → Tidak Aktif)</td>
                  </tr>
                ))}
                {pushTpActionSummary.orphanDelete.map((o) => (
                  <tr key={`rev-del-${o.key}`} className="bg-rose-50/50 align-top">
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-rose-100 text-rose-900 px-2 py-0.5 font-bold">
                        Hapus Permanen
                      </span>
                    </td>
                    <td className="px-3 py-2 text-wan-ink">{o.text}</td>
                    <td className="px-3 py-2 font-bold text-rose-700">(Dihapus dari E-Raport Dapodik)</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(pushTpActionSummary.editRows.length > 0 || pushTpActionSummary.orphanDelete.length > 0) && (
            <label className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 cursor-pointer text-amber-950">
              <input
                type="checkbox"
                checked={confirmPushTpDangerAck}
                onChange={(e) => setConfirmPushTpDangerAck(e.target.checked)}
                className="mt-0.5 shrink-0"
              />
              <span className="text-[11px] leading-relaxed">
                Saya sudah meninjau seluruh daftar perubahan TP di atas: aksi{" "}
                <strong>Edit di Tempat</strong> akan memperbarui teks TP lama pada ID yang sama, dan aksi{" "}
                <strong>Hapus Permanen</strong> (jika ada) akan menghapus baris TP dari E-Raport Dapodik.
              </span>
            </label>
          )}

          <div className="pt-2 border-t border-[#D6DCE5] flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => setConfirmPushTpReviewOpen(false)}
              className="h-9 px-3.5 rounded-lg border border-[#D6DCE5] bg-white hover:bg-[#F3F5F8] text-wan-slate font-semibold disabled:opacity-50"
            >
              Kembali Periksa
            </button>
            <button
              type="button"
              disabled={
                busyAction ||
                ((pushTpActionSummary.editRows.length > 0 ||
                  pushTpActionSummary.orphanDelete.length > 0) &&
                  !confirmPushTpDangerAck)
              }
              onClick={executePushTp}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] font-bold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
            >
              <ArrowUpFromLine className="w-3.5 h-3.5" />
              <span>Ya, Konfirmasi &amp; Kirim Sekarang</span>
            </button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(manualImportFallback)}
        title={manualImportFallback?.title || "Mode Import Manual"}
        subtitle={manualImportFallback?.subtitle}
        maxWidthClass="max-w-xl"
        busy={busyAction}
        onClose={() => setManualImportFallback(null)}
      >
        {manualImportFallback && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 space-y-1 text-amber-950">
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{manualImportFallback.reason}</span>
              </div>
              <p className="text-[11px] text-amber-900 pl-6">
                {manualImportFallback.scopeNote}
              </p>
            </div>

            <div className="rounded-lg border border-[#D6DCE5] bg-[#F3F5F8] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-wan-slate">File Excel siap unduh:</div>
                <div className="font-mono font-bold text-wan-ink truncate">
                  {manualImportFallback.fileName}
                </div>
                <div className="text-[11px] text-wan-slate mt-0.5">
                  Isi paket: <strong>{manualImportFallback.summaryLabel}</strong>
                </div>
              </div>
              <div className="text-[11px] text-wan-slate sm:text-right max-w-xs">
                Buka menu <strong className="text-wan-ink">{manualImportFallback.menuGuide}</strong> di Tab E-Raport Dapodik lalu unggah file ini, atau klik{" "}
                <strong className="text-wan-ink">Coba Pindai &amp; Kirim Langsung</strong> setelah halaman dibuka.
              </div>
            </div>

            <ActionLoadingBar
              active={busyAction && activeBtnKey === "retry_fallback"}
              label={progressText || "Memindai ulang & mengirim langsung..."}
              compact
            />

            <div className="pt-2 border-t border-[#D6DCE5] flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setManualImportFallback(null)}
                className="h-9 px-3.5 rounded-lg border border-[#D6DCE5] bg-white hover:bg-[#F3F5F8] text-wan-slate font-semibold disabled:opacity-50"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleRetryManualImportFallback}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-teal-600/40 bg-teal-50 hover:bg-teal-100 text-teal-900 font-semibold disabled:opacity-50"
              >
                {busyAction && activeBtnKey === "retry_fallback" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Coba Pindai &amp; Kirim Langsung</span>
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleDownloadManualImportFallback}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] font-bold disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Excel</span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
