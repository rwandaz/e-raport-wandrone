import type {
  AcademicYear,
  AttendanceAndNoteRow,
  ClassGroup,
  School,
  Student,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";
import type {
  EraporDiscoveredForm,
  EraporDiscoveredPage,
  EraporSiteMap,
  EraporTabInfo,
  ExtensionStatus,
} from "./eraporExtensionBridge";
import {
  condenseForEraporTp,
  evaluateEraporValidation,
  inferDapodikSubjectCode,
  matchAndFillEraporNilai,
  type MatchedEraporNilaiRow,
  type ParsedEraporNilaiTemplate,
  type ParsedEraporTpCol,
} from "./eraporSdBridge";

export type IndicatorTone = "ok" | "warn" | "error" | "idle";

export interface PreflightIndicator {
  key: "extension" | "tab" | "session" | "semester" | "class_subject";
  label: string;
  tone: IndicatorTone;
  detail: string;
  hardBlock?: boolean;
}

export interface PreflightEvaluation {
  indicators: PreflightIndicator[];
  hardBlocks: string[];
  warnings: string[];
  canOperate: boolean;
}

function normalizeText(s: string | null | undefined): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[.,'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSimilarity(a: string, b: string): number {
  const wordsA = new Set(normalizeText(a).split(" ").filter((w) => w.length >= 2));
  const wordsB = new Set(normalizeText(b).split(" ").filter((w) => w.length >= 2));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let hits = 0;
  wordsA.forEach((w) => {
    if (wordsB.has(w)) hits++;
  });
  return hits / Math.max(wordsA.size, wordsB.size);
}

const UI_NON_SCHOOL_TOKENS = new Set([
  "dashboard",
  "beranda",
  "home",
  "login",
  "masuk",
  "versi",
  "terbaru",
  "resmi",
  "kurikulum",
  "merdeka",
  "dapodik",
  "kemendikbud",
  "kemdikbud",
  "kemendikdasmen",
  "semester",
  "tahun",
  "ajaran",
  "pelajaran",
  "ganjil",
  "genap",
  "aplikasi",
  "sistem",
  "menu",
  "profil",
  "pengaturan",
  "berbasis",
  "erapor",
  "e-rapor",
]);

function normalizeSchoolTokens(raw: string | null | undefined): string[] {
  const cleaned = normalizeText(raw)
    .replace(/\bmadrasah\s+ibtidaiyah\s+negeri\b/g, "min")
    .replace(/\bmadrasah\s+ibtidaiyah\b/g, "mi")
    .replace(/\bsd\s+negeri\b/g, "sdn")
    .replace(/\bsd\s+n\b/g, "sdn")
    .replace(/\bsd\s+swasta\b/g, "sds");
  return cleaned
    .split(" ")
    .filter(Boolean)
    .map((w) => (/^\d+$/.test(w) ? String(Number(w)) : w))
    .filter((w) => /^\d+$/.test(w) || w.length >= 2);
}

export function isPlausibleDetectedSchoolName(raw: string | null | undefined): boolean {
  const norm = normalizeText(raw);
  if (!norm || norm.length < 4 || /\be-?rapor\b/i.test(norm)) return false;
  const tailTokens = normalizeSchoolTokens(
    norm.replace(/^(?:uptd\s+)?(?:sdn|sd\s+negeri|sd\s+swasta|sds|sdit|min|mis|mi|sd)\b\s*/i, "")
  );
  if (tailTokens.length === 0) return false;
  return !tailTokens.every((tok) => UI_NON_SCHOOL_TOKENS.has(tok) || /^v\d+$/.test(tok));
}

function schoolTokenSimilarity(a: string, b: string): number {
  const wordsA = new Set(normalizeSchoolTokens(a));
  const wordsB = new Set(normalizeSchoolTokens(b));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let hits = 0;
  wordsA.forEach((w) => {
    if (wordsB.has(w)) hits++;
  });
  return hits / Math.max(wordsA.size, wordsB.size);
}

export function evaluatePreflightChecks(params: {
  extStatus: ExtensionStatus;
  selectedTab: EraporTabInfo | null;
  activeYear: AcademicYear | null;
  activeClass: ClassGroup | null;
  school: School | null;
  subjects: Subject[];
}): PreflightEvaluation {
  const { extStatus, selectedTab, activeYear, activeClass, school, subjects } = params;
  const indicators: PreflightIndicator[] = [];
  const hardBlocks: string[] = [];
  const warnings: string[] = [];

  // 1. Extension status
  if (!extStatus.installed) {
    indicators.push({
      key: "extension",
      label: "Ekstensi Browser",
      tone: "error",
      detail: "Ekstensi belum terpasang atau belum aktif di browser ini.",
      hardBlock: true,
    });
    hardBlocks.push("Ekstensi WanDrone e-Rapor SD Bridge belum terdeteksi.");
  } else {
    indicators.push({
      key: "extension",
      label: "Ekstensi Browser",
      tone: "ok",
      detail: `Terhubung (v${extStatus.version || "1.0.0"}).`,
    });
  }

  // 2. Tab & Connection
  if (!selectedTab) {
    indicators.push({
      key: "tab",
      label: "Tab e-Rapor Dapodik",
      tone: "error",
      detail: "Belum ada tab e-Rapor (localhost / Radmin VPN) yang terbuka.",
      hardBlock: true,
    });
    hardBlocks.push("Tab e-Rapor Dapodik belum terbuka di tab sebelah.");
  } else {
    const pingNote =
      selectedTab.latencyMs > 1200
        ? `Latensi tinggi (${selectedTab.latencyMs} ms — periksa kestabilan Radmin VPN)`
        : `Ping ${selectedTab.latencyMs} ms`;
    const hostNote = `${selectedTab.origin} · ${pingNote}`;
    if (selectedTab.latencyMs > 1800) {
      warnings.push(`Koneksi ke ${selectedTab.origin} cukup lambat (${selectedTab.latencyMs} ms).`);
    }
    indicators.push({
      key: "tab",
      label: "Tab e-Rapor Dapodik",
      tone: selectedTab.looksLikeErapor ? "ok" : "warn",
      detail: selectedTab.looksLikeErapor
        ? hostNote
        : `${hostNote} (halaman belum dikenali sebagai e-Rapor — pastikan tab benar)`,
    });
    if (!selectedTab.looksLikeErapor) {
      warnings.push("Tab terpilih belum terdeteksi ciri khas halaman e-Rapor Dapodik.");
    }
  }

  // 3. Teacher login session
  if (!selectedTab) {
    indicators.push({
      key: "session",
      label: "Sesi Login Guru",
      tone: "idle",
      detail: "Menunggu tab e-Rapor terbuka.",
    });
  } else if (!selectedTab.loggedIn) {
    indicators.push({
      key: "session",
      label: "Sesi Login Guru",
      tone: "error",
      detail: "Sesi login belum aktif atau habis (masih di halaman login).",
      hardBlock: true,
    });
    hardBlocks.push("Guru belum login di Tab e-Rapor Dapodik (atau sesi login habis).");
  } else {
    const who = selectedTab.teacherName
      ? `Login aktif: ${selectedTab.teacherName}`
      : "Sesi login aktif di tab e-Rapor";
    if (
      school?.name &&
      isPlausibleDetectedSchoolName(selectedTab.schoolName) &&
      schoolTokenSimilarity(school.name, selectedTab.schoolName) < 0.35
    ) {
      indicators.push({
        key: "session",
        label: "Sesi Login Guru",
        tone: "error",
        detail: `Sekolah tidak cocok: Wandrone "${school.name}" vs e-Rapor "${selectedTab.schoolName}".`,
        hardBlock: true,
      });
      hardBlocks.push(
        `Nama sekolah berbeda (${school.name} vs ${selectedTab.schoolName}) — diblokir agar tidak salah sekolah.`
      );
    } else {
      indicators.push({
        key: "session",
        label: "Sesi Login Guru",
        tone: "ok",
        detail: who,
      });
    }
  }

  // 4. Semester & Academic Year match
  if (!selectedTab || !activeYear) {
    indicators.push({
      key: "semester",
      label: "Tahun Ajaran & Semester",
      tone: "idle",
      detail: activeYear
        ? `Wandrone: ${activeYear.year_label} Sem ${activeYear.semester}`
        : "Tahun ajaran Wandrone belum dipilih.",
    });
  } else {
    const tabYear = selectedTab.yearLabel.replace(/\s+/g, "");
    const wanYear = activeYear.year_label.replace(/\s+/g, "");
    const yearMismatch = Boolean(tabYear && wanYear && tabYear !== wanYear);
    const semMismatch = Boolean(
      selectedTab.semester && selectedTab.semester !== activeYear.semester
    );

    if (yearMismatch || semMismatch) {
      const tabDesc = `${tabYear || "?"} Sem ${selectedTab.semester ?? "?"}`;
      const wanDesc = `${wanYear} Sem ${activeYear.semester}`;
      indicators.push({
        key: "semester",
        label: "Tahun Ajaran & Semester",
        tone: "error",
        detail: `TIDAK COCOK! Wandrone (${wanDesc}) vs e-Rapor (${tabDesc}).`,
        hardBlock: true,
      });
      hardBlocks.push(
        `Tahun Ajaran/Semester tidak cocok: Wandrone ${wanDesc} vs e-Rapor ${tabDesc}.`
      );
    } else if (tabYear || selectedTab.semester) {
      indicators.push({
        key: "semester",
        label: "Tahun Ajaran & Semester",
        tone: "ok",
        detail: `Cocok: ${wanYear} Semester ${activeYear.semester}.`,
      });
    } else {
      indicators.push({
        key: "semester",
        label: "Tahun Ajaran & Semester",
        tone: "warn",
        detail: `Wandrone: ${wanYear} Sem ${activeYear.semester} (semester e-Rapor tidak terbaca di halaman ini, pastikan manual).`,
      });
      warnings.push("Label semester tidak tampak di halaman tab e-Rapor saat ini; pastikan sudah sesuai.");
    }
  }

  // 5. Class & Subject readiness
  const mappedSubjectsCount = subjects.filter((s) => Boolean(inferDapodikSubjectCode(s))).length;
  if (!activeClass) {
    indicators.push({
      key: "class_subject",
      label: "Kelas & Kode Mapel",
      tone: "error",
      detail: "Kelas aktif di Wandrone belum tersedia.",
      hardBlock: true,
    });
    hardBlocks.push("Kelas aktif di Wandrone belum tersedia.");
  } else {
    indicators.push({
      key: "class_subject",
      label: "Kelas & Kode Mapel",
      tone: mappedSubjectsCount > 0 ? "ok" : "warn",
      detail: `${activeClass.name} (Fase ${activeClass.phase_code}) · ${mappedSubjectsCount}/${subjects.length} mapel punya Kode Dapodik.`,
    });
  }

  return {
    indicators,
    hardBlocks,
    warnings,
    canOperate: hardBlocks.length === 0,
  };
}

// ============================================================================
// PRE-PULL ANALYSIS (Siswa, TP, Nilai dari e-Rapor -> Wandrone)
// ============================================================================

export interface IncomingEraporStudent {
  nisn?: string;
  nis?: string;
  nik?: string;
  full_name: string;
  gender?: "L" | "P";
  attendance_number?: number;
  birth_place?: string;
  birth_date?: string;
  religion?: string;
  address?: string;
  father_name?: string;
  mother_name?: string;
  guardian_phone?: string;
}

function collectStudentDiffs(
  stu: Student,
  inc: IncomingEraporStudent
): { diffFields: string[]; onlyFillsEmpty: boolean } {
  const diffFields: string[] = [];
  let onlyFillsEmpty = true;

  if (normalizeText(stu.full_name) !== normalizeText(inc.full_name)) {
    diffFields.push(`Nama: "${stu.full_name}" → "${inc.full_name}"`);
    onlyFillsEmpty = false;
  }
  const checkStrField = (label: string, oldVal: string | null | undefined, newVal: string | undefined, normalizeCase = false) => {
    const o = (oldVal || "").trim();
    const n = (newVal || "").trim();
    if (!n) return;
    if (!o) {
      diffFields.push(`Lengkapi ${label}: ${n}`);
    } else if ((normalizeCase ? o.toLowerCase() !== n.toLowerCase() : o !== n)) {
      diffFields.push(`${label}: ${o} → ${n}`);
      onlyFillsEmpty = false;
    }
  };

  checkStrField("NIS", stu.nis, inc.nis);
  checkStrField("NIK", stu.nik, inc.nik);
  if (inc.gender && inc.gender !== stu.gender) {
    diffFields.push(`L/P: ${stu.gender} → ${inc.gender}`);
    onlyFillsEmpty = false;
  }
  if (
    inc.attendance_number &&
    stu.attendance_number &&
    inc.attendance_number !== stu.attendance_number
  ) {
    diffFields.push(`No Absen: ${stu.attendance_number} → ${inc.attendance_number}`);
    onlyFillsEmpty = false;
  } else if (inc.attendance_number && !stu.attendance_number) {
    diffFields.push(`Lengkapi No Absen: ${inc.attendance_number}`);
  }
  checkStrField("Tempat Lahir", stu.birth_place, inc.birth_place, true);
  checkStrField("Tgl Lahir", stu.birth_date?.slice(0, 10), inc.birth_date?.slice(0, 10));
  checkStrField("Agama", stu.religion, inc.religion, true);
  checkStrField("Alamat", stu.address, inc.address, true);
  checkStrField("Nama Ayah", stu.father_name, inc.father_name, true);
  checkStrField("Nama Ibu", stu.mother_name, inc.mother_name, true);
  checkStrField("No HP Wali", stu.guardian_phone, inc.guardian_phone);

  return { diffFields, onlyFillsEmpty };
}

export type PullStudentMatchKind =
  | "MATCH_NISN"
  | "MATCH_NAME"
  | "AMBIGUOUS"
  | "NEW_IN_ERAPOR";

export type PullStudentDecision = "import_new" | "update_existing" | "pair_manual" | "skip";

export interface PullStudentAnalysisRow {
  rowKey: string;
  incoming: IncomingEraporStudent;
  matchKind: PullStudentMatchKind;
  matchedStudent: Student | null;
  ambiguousCandidates: Student[];
  hasConflictDiff: boolean;
  conflictNote: string;
  decision: PullStudentDecision;
  manualPairStudentId?: string;
}

export function analyzePullStudents(
  incomingList: IncomingEraporStudent[],
  existingStudents: Student[]
): {
  rows: PullStudentAnalysisRow[];
  onlyInWandrone: Student[];
  matchedRatio: number;
} {
  const byNisn = new Map<string, Student>();
  const byName = new Map<string, Student>();
  for (const s of existingStudents) {
    if (s.nisn?.trim()) byNisn.set(s.nisn.trim(), s);
    byName.set(normalizeText(s.full_name), s);
  }

  const matchedExistingIds = new Set<string>();
  const rows: PullStudentAnalysisRow[] = incomingList.map((inc, idx) => {
    const nisn = inc.nisn?.trim() || "";
    const normName = normalizeText(inc.full_name);

    if (nisn && byNisn.has(nisn)) {
      const stu = byNisn.get(nisn)!;
      matchedExistingIds.add(stu.id);
      const { diffFields, onlyFillsEmpty } = collectStudentDiffs(stu, inc);
      const hasConflictDiff = diffFields.length > 0;
      return {
        rowKey: `pull_stu_${idx}`,
        incoming: inc,
        matchKind: "MATCH_NISN",
        matchedStudent: stu,
        ambiguousCandidates: [],
        hasConflictDiff,
        conflictNote: diffFields.join("; "),
        decision: hasConflictDiff && onlyFillsEmpty ? "update_existing" : "skip",
      };
    }

    if (byName.has(normName)) {
      const stu = byName.get(normName)!;
      const stuNisn = stu.nisn?.trim() || "";
      if (nisn && stuNisn && nisn !== stuNisn) {
        // Same name, DIFFERENT NISN -> AMBIGUOUS! Never auto-merge!
        return {
          rowKey: `pull_stu_${idx}`,
          incoming: inc,
          matchKind: "AMBIGUOUS",
          matchedStudent: null,
          ambiguousCandidates: [stu],
          hasConflictDiff: true,
          conflictNote: `Nama sama, tapi NISN berbeda (e-Rapor: ${nisn} vs Wandrone: ${stuNisn}).`,
          decision: "skip",
        };
      }
      matchedExistingIds.add(stu.id);
      const { diffFields, onlyFillsEmpty } = collectStudentDiffs(stu, inc);
      const needsNisnFill = Boolean(nisn && !stuNisn);
      if (needsNisnFill) diffFields.unshift(`Lengkapi NISN: ${nisn}`);
      const hasDiff = diffFields.length > 0;
      return {
        rowKey: `pull_stu_${idx}`,
        incoming: inc,
        matchKind: "MATCH_NAME",
        matchedStudent: stu,
        ambiguousCandidates: [],
        hasConflictDiff: hasDiff,
        conflictNote: diffFields.join("; "),
        decision: hasDiff && onlyFillsEmpty ? "update_existing" : "skip",
      };
    }

    // Check fuzzy similarity (>= 0.6) -> AMBIGUOUS candidate
    const candidates = existingStudents.filter(
      (s) => tokenSimilarity(s.full_name, inc.full_name) >= 0.6
    );
    if (candidates.length > 0) {
      return {
        rowKey: `pull_stu_${idx}`,
        incoming: inc,
        matchKind: "AMBIGUOUS",
        matchedStudent: null,
        ambiguousCandidates: candidates,
        hasConflictDiff: true,
        conflictNote: `Nama mirip dengan "${candidates[0].full_name}" (NISN berbeda/kosong). Pilih manual.`,
        decision: "skip",
      };
    }

    return {
      rowKey: `pull_stu_${idx}`,
      incoming: inc,
      matchKind: "NEW_IN_ERAPOR",
      matchedStudent: null,
      ambiguousCandidates: [],
      hasConflictDiff: false,
      conflictNote: "Siswa baru ditemukan di e-Rapor, belum ada di Wandrone.",
      decision: "import_new",
    };
  });

  const onlyInWandrone = existingStudents.filter((s) => !matchedExistingIds.has(s.id));
  const matchedRatio =
    incomingList.length > 0 ? matchedExistingIds.size / incomingList.length : 1;

  return { rows, onlyInWandrone, matchedRatio };
}

// ============================================================================
// PRE-PUSH ANALYSIS (Wandrone -> e-Rapor)
// ============================================================================

export type PushRowCategory = "READY_NEW" | "CONFLICT" | "SAME" | "BLOCKED";
export type PushConflictChoice = "keep_erapor" | "overwrite_erapor" | "pull_to_wandrone";

export interface PushGradeDiffRow {
  rowIndex: number;
  no: number;
  nisn: string;
  studentName: string;
  matchedBy: MatchedEraporNilaiRow["matchedBy"];
  studentEnrollmentId: string | null;
  eraporScore: number | null;
  eraporTpStatuses: Record<number, "" | "T" | "R">;
  eraporTpSummary: string;
  wandroneScore: number | null;
  wandroneTpStatuses: Record<number, "" | "T" | "R">;
  wandroneTpSummary: string;
  validStatus: "Valid" | "Tidak Valid" | "Kosong";
  category: PushRowCategory;
  reason: string;
  choice: PushConflictChoice;
}

function summarizeTpMap(map: Record<number, "" | "T" | "R">): string {
  const entries = Object.entries(map)
    .filter(([, v]) => v === "T" || v === "R")
    .sort(([a], [b]) => Number(a) - Number(b));
  if (entries.length === 0) return "-";
  const tCount = entries.filter(([, v]) => v === "T").length;
  const rCount = entries.filter(([, v]) => v === "R").length;
  return `${tCount}T / ${rCount}R`;
}

function tpMapsEqual(
  a: Record<number, "" | "T" | "R">,
  b: Record<number, "" | "T" | "R">,
  colIndices: number[]
): boolean {
  for (const col of colIndices) {
    if ((a[col] || "") !== (b[col] || "")) return false;
  }
  return true;
}

export function analyzePushGrades(params: {
  parsed: ParsedEraporNilaiTemplate;
  gradeRows: SubjectGradeRow[];
  tps: TujuanPembelajaran[];
}): {
  rows: PushGradeDiffRow[];
  matchedRatio: number;
  rombelMismatchBlock: boolean;
  summary: {
    readyNew: number;
    conflict: number;
    same: number;
    blocked: number;
  };
} {
  const filledRows = matchAndFillEraporNilai({
    parsed: params.parsed,
    gradeRows: params.gradeRows,
    tps: params.tps,
  });

  const colIndices = params.parsed.tpColumns.map((c) => c.colIndex);
  const byNisn = new Map<string, SubjectGradeRow>();
  const byName = new Map<string, SubjectGradeRow>();
  for (const gr of params.gradeRows) {
    if (gr.nisn?.trim()) byNisn.set(gr.nisn.trim(), gr);
    byName.set(normalizeText(gr.student_name), gr);
  }

  let matchedCount = 0;
  let readyNew = 0;
  let conflict = 0;
  let same = 0;
  let blocked = 0;

  const rows: PushGradeDiffRow[] = params.parsed.students.map((st, idx) => {
    const filled = filledRows[idx];
    const gradeMatch =
      (st.nisn && byNisn.get(st.nisn)) || byName.get(normalizeText(st.studentName)) || null;
    if (filled.matchedBy !== "TIDAK_COCOK") matchedCount++;

    const eraporScore = st.existingScore;
    const wanScore = filled.score;
    const eraporTpSum = summarizeTpMap(st.existingTpStatuses);
    const wanTpSum = summarizeTpMap(filled.tpStatuses);

    if (filled.matchedBy === "TIDAK_COCOK") {
      blocked++;
      return {
        rowIndex: st.rowIndex,
        no: st.no,
        nisn: st.nisn,
        studentName: st.studentName,
        matchedBy: filled.matchedBy,
        studentEnrollmentId: null,
        eraporScore,
        eraporTpStatuses: st.existingTpStatuses,
        eraporTpSummary: eraporTpSum,
        wandroneScore: wanScore,
        wandroneTpStatuses: filled.tpStatuses,
        wandroneTpSummary: wanTpSum,
        validStatus: filled.validStatus,
        category: "BLOCKED",
        reason: "Siswa tidak ditemukan di kelas aktif Wandrone.",
        choice: "keep_erapor",
      };
    }

    if (filled.validStatus !== "Valid" || wanScore === null) {
      blocked++;
      return {
        rowIndex: st.rowIndex,
        no: st.no,
        nisn: st.nisn,
        studentName: st.studentName,
        matchedBy: filled.matchedBy,
        studentEnrollmentId: gradeMatch?.student_enrollment_id ?? null,
        eraporScore,
        eraporTpStatuses: st.existingTpStatuses,
        eraporTpSummary: eraporTpSum,
        wandroneScore: wanScore,
        wandroneTpStatuses: filled.tpStatuses,
        wandroneTpSummary: wanTpSum,
        validStatus: filled.validStatus,
        category: "BLOCKED",
        reason:
          filled.validStatus === "Kosong"
            ? "Nilai di Wandrone masih kosong."
            : "Status T/R di Wandrone belum valid aturan e-Rapor (nilai <100 wajib minimal 1 R).",
        choice: "keep_erapor",
      };
    }

    if (eraporScore === null) {
      readyNew++;
      return {
        rowIndex: st.rowIndex,
        no: st.no,
        nisn: st.nisn,
        studentName: st.studentName,
        matchedBy: filled.matchedBy,
        studentEnrollmentId: gradeMatch?.student_enrollment_id ?? null,
        eraporScore,
        eraporTpStatuses: st.existingTpStatuses,
        eraporTpSummary: eraporTpSum,
        wandroneScore: wanScore,
        wandroneTpStatuses: filled.tpStatuses,
        wandroneTpSummary: wanTpSum,
        validStatus: filled.validStatus,
        category: "READY_NEW",
        reason: "Nilai di e-Rapor masih kosong, siap diisi.",
        choice: "overwrite_erapor",
      };
    }

    const sameScore = eraporScore === wanScore;
    const sameTp = tpMapsEqual(st.existingTpStatuses, filled.tpStatuses, colIndices);
    if (sameScore && sameTp) {
      same++;
      return {
        rowIndex: st.rowIndex,
        no: st.no,
        nisn: st.nisn,
        studentName: st.studentName,
        matchedBy: filled.matchedBy,
        studentEnrollmentId: gradeMatch?.student_enrollment_id ?? null,
        eraporScore,
        eraporTpStatuses: st.existingTpStatuses,
        eraporTpSummary: eraporTpSum,
        wandroneScore: wanScore,
        wandroneTpStatuses: filled.tpStatuses,
        wandroneTpSummary: wanTpSum,
        validStatus: filled.validStatus,
        category: "SAME",
        reason: "Nilai & T/R sudah sama persis.",
        choice: "keep_erapor",
      };
    }

    conflict++;
    return {
      rowIndex: st.rowIndex,
      no: st.no,
      nisn: st.nisn,
      studentName: st.studentName,
      matchedBy: filled.matchedBy,
      studentEnrollmentId: gradeMatch?.student_enrollment_id ?? null,
      eraporScore,
      eraporTpStatuses: st.existingTpStatuses,
      eraporTpSummary: eraporTpSum,
      wandroneScore: wanScore,
      wandroneTpStatuses: filled.tpStatuses,
      wandroneTpSummary: wanTpSum,
      validStatus: filled.validStatus,
      category: "CONFLICT",
      reason: !sameScore
        ? `Nilai berbeda (e-Rapor: ${eraporScore} vs Wandrone: ${wanScore}).`
        : `Penanda TP T/R berbeda (e-Rapor: ${eraporTpSum} vs Wandrone: ${wanTpSum}).`,
      choice: "keep_erapor",
    };
  });

  const total = params.parsed.students.length;
  const matchedRatio = total > 0 ? matchedCount / total : 1;
  const rombelMismatchBlock = total >= 3 && matchedRatio < 0.5;

  return {
    rows,
    matchedRatio,
    rombelMismatchBlock,
    summary: { readyNew, conflict, same, blocked },
  };
}

export interface PushTpDiffRow {
  tpId: string;
  tpCode: string;
  semester: number;
  condensedText: string;
  originalLength: number;
  category: "READY_NEW" | "SAME" | "CONFLICT";
  existingEraporMatch: string | null;
  includeInPush: boolean;
}

export function analyzePushTps(
  eraporExistingTexts: string[],
  wandroneTps: TujuanPembelajaran[]
): PushTpDiffRow[] {
  const normErapor = eraporExistingTexts.map((t) => ({
    raw: t,
    norm: normalizeText(t),
  }));

  return wandroneTps.map((tp) => {
    const condensed = condenseForEraporTp(tp.description);
    const norm = normalizeText(condensed);
    const exact = normErapor.find((e) => e.norm === norm);
    if (exact) {
      return {
        tpId: tp.id,
        tpCode: tp.tp_code,
        semester: tp.target_semester,
        condensedText: condensed,
        originalLength: tp.description.trim().length,
        category: "SAME",
        existingEraporMatch: exact.raw,
        includeInPush: false,
      };
    }

    const near = normErapor.find((e) => tokenSimilarity(e.raw, condensed) >= 0.65);
    if (near) {
      return {
        tpId: tp.id,
        tpCode: tp.tp_code,
        semester: tp.target_semester,
        condensedText: condensed,
        originalLength: tp.description.trim().length,
        category: "CONFLICT",
        existingEraporMatch: near.raw,
        includeInPush: false,
      };
    }

    return {
      tpId: tp.id,
      tpCode: tp.tp_code,
      semester: tp.target_semester,
      condensedText: condensed,
      originalLength: tp.description.trim().length,
      category: "READY_NEW",
      existingEraporMatch: null,
      includeInPush: true,
    };
  });
}

// ============================================================================
// SNAPSHOT / UNDO BACKUP LOG
// ============================================================================

const SNAPSHOT_STORAGE_KEY = "wandrone_erapor_sync_snapshots_v1";

export interface SyncSnapshotRecord {
  id: string;
  createdAt: string;
  direction: "pull" | "push";
  dataType: "siswa" | "tp" | "nilai" | "ekskul";
  subjectName?: string;
  className: string;
  academicYearLabel: string;
  eraporOrigin: string;
  overwrittenCount: number;
  summary: string;
  previousValues: {
    studentName: string;
    nisn: string;
    oldValue: string;
    newValue: string;
  }[];
}

export function loadSyncSnapshotHistory(): SyncSnapshotRecord[] {
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SyncSnapshotRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveSyncSnapshotRecord(record: SyncSnapshotRecord): SyncSnapshotRecord[] {
  const list = loadSyncSnapshotHistory();
  const next = [record, ...list].slice(0, 20);
  try {
    window.localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function downloadSyncSnapshotJson(record: SyncSnapshotRecord): void {
  const blob = new Blob([JSON.stringify(record, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `cadangan_sync_${record.dataType}_${record.createdAt.slice(0, 19).replace(/[:T]/g, "-")}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================================
// SUBJECT TEMPLATE MISMATCH GUARD & T/R FLAG REVERSE MAPPING
// ============================================================================

const CORE_SUBJECT_KEYWORDS: { key: string; label: string; regex: RegExp }[] = [
  { key: "PAI", label: "Pendidikan Agama", regex: /\bagama\b|\bpai\b|\bpabp\b/i },
  { key: "PPKN", label: "Pendidikan Pancasila", regex: /\bpancasila\b|\bppkn\b/i },
  { key: "BIND", label: "Bahasa Indonesia", regex: /\bbahasa\s+indonesia\b/i },
  { key: "MTK", label: "Matematika", regex: /\bmatematika\b/i },
  { key: "IPAS", label: "IPAS", regex: /\bipas\b|alam\s+dan\s+sosial/i },
  { key: "PJOK", label: "PJOK", regex: /\bpjok\b|jasmani|olahraga/i },
  { key: "SBD", label: "Seni Budaya", regex: /\bseni\b|\bsbdp\b/i },
  { key: "BING", label: "Bahasa Inggris", regex: /\bbahasa\s+inggris\b/i },
];

export function checkTemplateSubjectMatch(
  parsed: ParsedEraporNilaiTemplate,
  subject: Subject
): { ok: boolean; reason?: string } {
  const tplCode = parsed.dapodikSubjectCode?.trim() || "";
  const subjCode = inferDapodikSubjectCode(subject);
  if (tplCode && subjCode && tplCode !== subjCode) {
    return {
      ok: false,
      reason: `DIBLOKIR: Template di Tab e-Rapor adalah kode mapel ${tplCode} ("${
        parsed.title || "Template Lain"
      }"), sedangkan Anda memilih ${subject.name} (kode ${subjCode}). Pastikan Anda membuka halaman Import Nilai ${subject.name} di Tab sebelah.`,
    };
  }

  const title = parsed.title || "";
  if (title) {
    const tplCore = CORE_SUBJECT_KEYWORDS.find((c) => c.regex.test(title));
    const subjCore = CORE_SUBJECT_KEYWORDS.find((c) => c.regex.test(`${subject.name} ${subject.code}`));
    if (tplCore && subjCore && tplCore.key !== subjCore.key) {
      return {
        ok: false,
        reason: `DIBLOKIR: Template di Tab e-Rapor terbaca untuk "${tplCore.label}", bukan "${subject.name}". Buka halaman ${subject.name} di Tab e-Rapor terlebih dahulu.`,
      };
    }
  }

  return { ok: true };
}

export function checkTpSubjectContextMatch(
  contextText: string,
  subject: Subject
): { ok: boolean; detectedLabel?: string; reason?: string } {
  if (!contextText.trim()) return { ok: true };
  const detectedCore = CORE_SUBJECT_KEYWORDS.find((c) => c.regex.test(contextText));
  const subjCore = CORE_SUBJECT_KEYWORDS.find((c) => c.regex.test(`${subject.name} ${subject.code}`));
  if (detectedCore && subjCore && detectedCore.key !== subjCore.key) {
    return {
      ok: false,
      detectedLabel: detectedCore.label,
      reason: `DIBLOKIR: Halaman/tabel TP yang terbaca dari e-Rapor milik "${detectedCore.label}", bukan "${subject.name}". Pastikan sub-menu atau filter "${subject.name}" tersedia di e-Rapor lalu klik Pindai Ulang.`,
    };
  }
  return { ok: true };
}

export function mapEraporTpFlagsToWandroneIds(
  eraporTpStatuses: Record<number, "" | "T" | "R">,
  tpColumns: ParsedEraporTpCol[],
  wandroneTps: TujuanPembelajaran[]
): { optimalTpIds: string[]; improvementTpIds: string[] } {
  const optimalTpIds: string[] = [];
  const improvementTpIds: string[] = [];

  for (const col of tpColumns) {
    const flag = eraporTpStatuses[col.colIndex];
    if (flag !== "T" && flag !== "R") continue;
    if (!col.tpText) continue;

    let bestTp: TujuanPembelajaran | null = null;
    let bestSim = 0.35;
    for (const tp of wandroneTps) {
      const sim = tokenSimilarity(col.tpText, tp.description);
      if (sim > bestSim) {
        bestSim = sim;
        bestTp = tp;
      }
    }
    if (bestTp) {
      if (flag === "T" && !optimalTpIds.includes(bestTp.id)) {
        optimalTpIds.push(bestTp.id);
      } else if (flag === "R" && !improvementTpIds.includes(bestTp.id)) {
        improvementTpIds.push(bestTp.id);
      }
    }
  }

  return { optimalTpIds, improvementTpIds };
}

// ============================================================================
// ZERO TAB-SWITCHING: RESOLVE TEMPLATE & FORM FROM BACKGROUND SITE MAP
// ============================================================================

export function isExtensionVersionOlder(
  installedVersion: string | undefined,
  requiredVersion: string
): boolean {
  if (!installedVersion) return false;
  const a = installedVersion.split(".").map((n) => Number(n) || 0);
  const b = requiredVersion.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va < vb) return true;
    if (va > vb) return false;
  }
  return false;
}

function scoreContextMatchForSubject(
  haystack: string,
  subject: Subject,
  activeClass: ClassGroup | null
): number {
  const h = haystack.toLowerCase();
  let score = 0;
  const dapCode = inferDapodikSubjectCode(subject);
  if (dapCode && h.includes(dapCode.toLowerCase())) score += 100;
  if (subject.name && h.includes(subject.name.toLowerCase())) score += 60;
  if (subject.code && subject.code.length >= 2 && h.includes(subject.code.toLowerCase())) {
    score += 30;
  }

  const core = CORE_SUBJECT_KEYWORDS.find((c) =>
    c.regex.test(`${subject.name} ${subject.code}`)
  );
  if (core && core.regex.test(h)) score += 45;

  if (activeClass?.name && h.includes(activeClass.name.toLowerCase())) score += 15;
  return score;
}

export function resolveSubjectArtifactsFromSiteMap(params: {
  siteMap: EraporSiteMap | null;
  subject: Subject | null;
  kind: "tp" | "nilai" | "ekskul";
  activeClass: ClassGroup | null;
}): {
  page: EraporDiscoveredPage | null;
  templateUrl: string | null;
  uploadForm: EraporDiscoveredForm | null;
  matchNote: string;
} {
  const { siteMap, subject, kind, activeClass } = params;
  if (!siteMap) {
    return { page: null, templateUrl: null, uploadForm: null, matchNote: "" };
  }

  const primaryPage = siteMap.pages[kind] ?? siteMap.pages.active ?? null;
  const candidatePages = [
    siteMap.pages[kind],
    siteMap.pages.active,
    ...Object.values(siteMap.pages),
  ].filter((p, idx, arr): p is EraporDiscoveredPage => Boolean(p) && arr.indexOf(p) === idx);

  let bestTemplateUrl: string | null = null;
  let bestTemplateScore = -1;
  let bestTemplateLabel = "";

  for (const page of candidatePages) {
    for (const link of page.excelLinks) {
      const hay = `${link.contextText} ${link.text} ${link.href}`;
      if (kind === "ekskul" && !/ekskul/i.test(hay)) continue;
      if (kind === "nilai" && !/f_nilai|nilai/i.test(hay)) continue;
      if (kind === "nilai" && /ekskul/i.test(hay)) continue;
      if (kind === "tp" && !/f_tp|tujuan|tp/i.test(hay)) continue;
      if (subject && kind !== "ekskul" && !checkTpSubjectContextMatch(hay, subject).ok) continue;

      const s =
        (page === siteMap.pages[kind] ? 20 : 0) +
        (kind === "ekskul"
          ? /ekskul/i.test(hay)
            ? 80
            : 0
          : subject
          ? scoreContextMatchForSubject(hay, subject, activeClass)
          : 10);

      if (s > bestTemplateScore) {
        bestTemplateScore = s;
        bestTemplateUrl = link.absUrl;
        bestTemplateLabel = link.contextText || link.text || link.href;
      }
    }
  }

  let bestForm: EraporDiscoveredForm | null = null;
  let bestFormScore = -1;
  for (const page of candidatePages) {
    for (const f of page.forms) {
      if (!f.hasFileInput) continue;
      const hay = `${f.action} ${f.contextText || ""} ${page.url} ${page.title}`;
      if (subject && kind !== "ekskul" && !checkTpSubjectContextMatch(hay, subject).ok) continue;
      const s =
        (page === siteMap.pages[kind] ? 30 : 0) +
        (kind === "ekskul" && /ekskul/i.test(hay) ? 70 : 0) +
        (kind === "tp" && /tp|tujuan/i.test(hay) ? 70 : 0) +
        (kind === "nilai" && /nilai/i.test(hay) && !/ekskul/i.test(hay) ? 70 : 0) +
        (subject && kind !== "ekskul" ? scoreContextMatchForSubject(hay, subject, activeClass) : 0);
      if (s > bestFormScore) {
        bestFormScore = s;
        bestForm = f;
      }
    }
  }

  return {
    page: primaryPage,
    templateUrl: bestTemplateUrl,
    uploadForm: bestForm,
    matchNote: bestTemplateLabel,
  };
}

// ============================================================================
// ATTENDANCE & HOMEROOM NOTES DIFF ANALYSIS
// ============================================================================

export interface PushAttendanceDiffRow {
  rowKey: string;
  studentName: string;
  nisn: string;
  studentEnrollmentId: string;
  eraporSick: number | null;
  eraporPermission: number | null;
  eraporAbsent: number | null;
  eraporNote: string | null;
  wandroneSick: number;
  wandronePermission: number;
  wandroneAbsent: number;
  wandroneNote: string;
  wandronePromotion: string;
  category: PushRowCategory;
  reason: string;
  choice: PushConflictChoice;
}

export function analyzePushAttendanceAndNotes(params: {
  eraporHeaders: string[];
  eraporRows: string[][];
  wandroneRows: AttendanceAndNoteRow[];
  students: Student[];
}): PushAttendanceDiffRow[] {
  const lower = params.eraporHeaders.map((h) => h.toLowerCase());
  const nameCol = lower.findIndex((h) => h.includes("nama"));
  const nisnCol = lower.findIndex((h) => h.includes("nisn"));
  const sakitCol = lower.findIndex((h) => h.includes("sakit"));
  const izinCol = lower.findIndex((h) => h.includes("izin"));
  const alpaCol = lower.findIndex((h) => h.includes("alpa") || h.includes("tanpa"));
  const noteCol = lower.findIndex((h) => h.includes("catatan"));

  const studentByName = new Map<string, Student>();
  for (const s of params.students) {
    studentByName.set(normalizeText(s.full_name), s);
  }

  return params.wandroneRows.map((wr, idx) => {
    const stu = studentByName.get(normalizeText(wr.student_name));
    const nisn = stu?.nisn?.trim() || "";
    const resolvedNameCol = nameCol >= 0 ? nameCol : 1;

    const eRow = params.eraporRows.find((r) => {
      if (nisn && nisnCol >= 0 && (r[nisnCol] || "").includes(nisn)) return true;
      const rName = normalizeText(r[resolvedNameCol]);
      return Boolean(rName && rName === normalizeText(wr.student_name));
    });

    const parseNum = (v: string | undefined): number | null => {
      if (v === undefined || v === "") return null;
      const n = Number(v.replace(/[^0-9-]/g, ""));
      return Number.isFinite(n) ? n : null;
    };

    const eSick = eRow && sakitCol >= 0 ? parseNum(eRow[sakitCol]) : null;
    const eIzin = eRow && izinCol >= 0 ? parseNum(eRow[izinCol]) : null;
    const eAlpa = eRow && alpaCol >= 0 ? parseNum(eRow[alpaCol]) : null;
    const eNote = eRow && noteCol >= 0 ? (eRow[noteCol] || "").trim() || null : null;

    const wNote = (wr.teacher_note || "").trim();
    const wPromo = (wr.promotion_status || "").trim();

    if (params.eraporRows.length > 0 && !eRow) {
      return {
        rowKey: `att_${idx}`,
        studentName: wr.student_name,
        nisn,
        studentEnrollmentId: wr.student_enrollment_id,
        eraporSick: null,
        eraporPermission: null,
        eraporAbsent: null,
        eraporNote: null,
        wandroneSick: wr.sick_days,
        wandronePermission: wr.permission_days,
        wandroneAbsent: wr.absent_days,
        wandroneNote: wNote,
        wandronePromotion: wPromo,
        category: "BLOCKED",
        reason: "Siswa tidak ditemukan pada tabel absensi Tab e-Rapor.",
        choice: "keep_erapor",
      };
    }

    const eraporHasAny =
      eSick !== null || eIzin !== null || eAlpa !== null || Boolean(eNote);
    if (!eraporHasAny) {
      return {
        rowKey: `att_${idx}`,
        studentName: wr.student_name,
        nisn,
        studentEnrollmentId: wr.student_enrollment_id,
        eraporSick: eSick,
        eraporPermission: eIzin,
        eraporAbsent: eAlpa,
        eraporNote: eNote,
        wandroneSick: wr.sick_days,
        wandronePermission: wr.permission_days,
        wandroneAbsent: wr.absent_days,
        wandroneNote: wNote,
        wandronePromotion: wPromo,
        category: "READY_NEW",
        reason: "Data absensi/catatan e-Rapor masih kosong — siap diisi.",
        choice: "overwrite_erapor",
      };
    }

    const sameCounts =
      (eSick ?? 0) === wr.sick_days &&
      (eIzin ?? 0) === wr.permission_days &&
      (eAlpa ?? 0) === wr.absent_days;
    const sameNote = !noteCol || normalizeText(eNote) === normalizeText(wNote);
    if (sameCounts && sameNote) {
      return {
        rowKey: `att_${idx}`,
        studentName: wr.student_name,
        nisn,
        studentEnrollmentId: wr.student_enrollment_id,
        eraporSick: eSick,
        eraporPermission: eIzin,
        eraporAbsent: eAlpa,
        eraporNote: eNote,
        wandroneSick: wr.sick_days,
        wandronePermission: wr.permission_days,
        wandroneAbsent: wr.absent_days,
        wandroneNote: wNote,
        wandronePromotion: wPromo,
        category: "SAME",
        reason: "Absensi & catatan sudah sama persis.",
        choice: "keep_erapor",
      };
    }

    return {
      rowKey: `att_${idx}`,
      studentName: wr.student_name,
      nisn,
      studentEnrollmentId: wr.student_enrollment_id,
      eraporSick: eSick,
      eraporPermission: eIzin,
      eraporAbsent: eAlpa,
      eraporNote: eNote,
      wandroneSick: wr.sick_days,
      wandronePermission: wr.permission_days,
      wandroneAbsent: wr.absent_days,
      wandroneNote: wNote,
      wandronePromotion: wPromo,
      category: "CONFLICT",
      reason: `Berbeda (e-Rapor S/I/A: ${eSick ?? 0}/${eIzin ?? 0}/${eAlpa ?? 0} vs WanDrone: ${wr.sick_days}/${wr.permission_days}/${wr.absent_days}).`,
      choice: "keep_erapor",
    };
  });
}

// Re-export evaluateEraporValidation so UI uses consistent validation
export { evaluateEraporValidation };

export interface SyncAuditDiffItem {
  id: string;
  label: string;
  wandroneValue: string;
  eraporValue: string;
  note: string;
  fixKind?: "pull_siswa" | "push_tp" | "push_nilai" | "pull_nilai" | "push_ekskul" | "pull_ekskul" | "push_absensi" | "pull_absensi";
  subjectId?: string;
}

export interface SyncAuditSection {
  key: "siswa" | "tp" | "nilai" | "ekskul" | "absensi";
  title: string;
  status: "synced" | "diff" | "unscanned";
  matchedCount: number;
  diffCount: number;
  note: string;
  diffs: SyncAuditDiffItem[];
}

export interface SyncAuditReport {
  checkedAt: string;
  overallSynced: boolean;
  totalDiffs: number;
  sections: SyncAuditSection[];
}
