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
import {
  REQUIRED_EXTENSION_VERSION,
  type EraporDiscoveredForm,
  type EraporDiscoveredPage,
  type EraporSiteMap,
  type EraporTabInfo,
  type ExtensionStatus,
} from "./eraporExtensionBridge";
import {
  condenseForEraporTp,
  evaluateEraporValidation,
  inferDapodikSubjectCode,
  matchAndFillEraporNilai,
  normalizeNisn,
  normalizeStudentName,
  type MatchedEraporNilaiRow,
  type ParsedEraporNilaiTemplate,
  type ParsedEraporTpCol,
} from "./eraporSdBridge";

export type IndicatorTone = "ok" | "warn" | "error" | "idle";

export type PreflightIndicatorKey =
  | "extension"
  | "tab"
  | "session"
  | "school_match"
  | "semester"
  | "class_subject";

export interface PreflightIndicator {
  key: PreflightIndicatorKey;
  label: string;
  tone: IndicatorTone;
  detail: string;
  required: boolean;
  passed: boolean;
  fixHint?: string;
  hardBlock?: boolean;
}

export interface PreflightEvaluation {
  indicators: PreflightIndicator[];
  hardBlocks: string[];
  warnings: string[];
  canOperate: boolean;
}

function normalizeText(s: string | null | undefined): string {
  return normalizeStudentName(s);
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

const GENERIC_SCHOOL_PREFIX_TOKENS = new Set([
  "upt",
  "uptd",
  "satuan",
  "pendidikan",
  "sd",
  "sdn",
  "sds",
  "sdk",
  "sdit",
  "mi",
  "min",
  "mis",
  "negeri",
  "swasta",
  "inpres",
]);

function schoolTokenSimilarity(a: string, b: string): number {
  const rawA = normalizeSchoolTokens(a);
  const rawB = normalizeSchoolTokens(b);
  if (rawA.length === 0 || rawB.length === 0) return 0;

  const distA = rawA.filter((t) => !GENERIC_SCHOOL_PREFIX_TOKENS.has(t));
  const distB = rawB.filter((t) => !GENERIC_SCHOOL_PREFIX_TOKENS.has(t));
  const wordsA = new Set(distA.length > 0 ? distA : rawA);
  const wordsB = new Set(distB.length > 0 ? distB : rawB);

  // Jika kedua nama sekolah sama-sama menyebut nomor sekolah (mis. "18" vs "04" -> "4"),
  // nomor sekolah wajib punya minimal 1 irisan; berbeda angka langsung skor 0 agar langsung terblokir.
  const numsA = [...wordsA].filter((w) => /^\d+$/.test(w));
  const numsB = [...wordsB].filter((w) => /^\d+$/.test(w));
  if (numsA.length > 0 && numsB.length > 0) {
    const numSetB = new Set(numsB);
    if (!numsA.some((n) => numSetB.has(n))) {
      return 0;
    }
  }

  // Cocokkan terhadap set yang lebih ringkas agar footer panjang ("SDN 01 Sukamaju Kec. X Kab. Y") tidak false-block,
  // namun pastikan kata non-angka pembeda ("sukamaju" vs "sukamulya") tidak berbeda total!
  const alphaA = [...wordsA].filter((w) => !/^\d+$/.test(w));
  const alphaB = [...wordsB].filter((w) => !/^\d+$/.test(w));
  if (alphaA.length > 0 && alphaB.length > 0) {
    const smallerAlpha = alphaA.length <= alphaB.length ? alphaA : alphaB;
    const largerAlphaSet = new Set(alphaA.length <= alphaB.length ? alphaB : alphaA);
    const alphaHits = smallerAlpha.filter((w) => largerAlphaSet.has(w)).length;
    if (alphaHits === 0) return 0;
  }

  let hits = 0;
  wordsA.forEach((w) => {
    if (wordsB.has(w)) hits++;
  });
  return hits / Math.min(wordsA.size, wordsB.size);
}

const TEACHER_HONORIFIC_OR_DEGREE_TOKENS = new Set([
  "spd",
  "mpd",
  "sag",
  "skom",
  "ssi",
  "se",
  "sh",
  "ssos",
  "gr",
  "sd",
  "mi",
  "drs",
  "dra",
  "ir",
  "prof",
  "dr",
  "hj",
  "ibu",
  "bu",
  "bpk",
  "bapak",
  "pak",
  "guru",
  "wali",
  "kelas",
  "walas",
  "nip",
]);

function extractPersonNameTokens(raw: string | null | undefined): string[] {
  const cleaned = normalizeText(raw)
    .replace(/\bs\.?\s*pd\.?\s*sd\b/g, " ")
    .replace(/\bs\.?\s*(?:pd|ag|kom|si|sos|e|h|psi|hut|ked|ip|tr|i)\b/g, " ")
    .replace(/\bm\.?\s*(?:pd|si|ag|kom|kes|sc|ba|hum|m)\b/g, " ");
  return cleaned
    .split(" ")
    .filter(Boolean)
    .filter((w) => !/^\d+$/.test(w) && w.length >= 2 && !TEACHER_HONORIFIC_OR_DEGREE_TOKENS.has(w));
}

function areTeacherNamesClearlyDifferent(wanName: string, tabName: string): boolean {
  const tokA = extractPersonNameTokens(wanName);
  const tokB = extractPersonNameTokens(tabName);
  if (tokA.length === 0 || tokB.length === 0) return false;
  const setB = new Set(tokB);
  if (tokA.some((a) => setB.has(a))) return false;
  for (const a of tokA) {
    if (a.length < 4) continue;
    for (const b of tokB) {
      if (b.length < 4) continue;
      if (a.startsWith(b) || b.startsWith(a)) return false;
    }
  }
  return true;
}

export function evaluatePreflightChecks(params: {
  extStatus: ExtensionStatus;
  selectedTab: EraporTabInfo | null;
  activeYear: AcademicYear | null;
  activeClass: ClassGroup | null;
  school: School | null;
  subjects: Subject[];
  teacherFullName?: string | null;
  siteMap?: EraporSiteMap | null;
}): PreflightEvaluation {
  const {
    extStatus,
    selectedTab,
    activeYear,
    activeClass,
    school,
    subjects,
    teacherFullName,
    siteMap,
  } = params;
  const indicators: PreflightIndicator[] = [];
  const hardBlocks: string[] = [];
  const warnings: string[] = [];

  // 1. Extension status (Wajib)
  if (!extStatus.installed) {
    indicators.push({
      key: "extension",
      label: `Ekstensi Bridge v${REQUIRED_EXTENSION_VERSION}`,
      tone: "error",
      detail: "Ekstensi belum terpasang atau belum aktif di browser ini.",
      required: true,
      passed: false,
      fixHint: `Unduh ZIP Ekstensi v${REQUIRED_EXTENSION_VERSION}, muat lewat chrome://extensions, lalu Refresh halaman ini.`,
      hardBlock: true,
    });
    hardBlocks.push("Ekstensi WanDrone Bridge (E-Raport ↔ E-Daport) belum terdeteksi.");
  } else if (isExtensionVersionOlder(extStatus.version, REQUIRED_EXTENSION_VERSION)) {
    indicators.push({
      key: "extension",
      label: `Ekstensi Bridge v${REQUIRED_EXTENSION_VERSION}`,
      tone: "error",
      detail: `Versi ekstensi lama (v${extStatus.version || "?"}) — wajib perbarui ke v${REQUIRED_EXTENSION_VERSION}.`,
      required: true,
      passed: false,
      fixHint: `Perbarui ekstensi ke v${REQUIRED_EXTENSION_VERSION} agar Tab Bayangan dan pengaman data aktif.`,
      hardBlock: true,
    });
    hardBlocks.push(
      `Ekstensi masih versi v${extStatus.version || "?"}; perbarui ke v${REQUIRED_EXTENSION_VERSION} agar fitur sinkronisasi & keamanan berjalan penuh.`
    );
  } else {
    indicators.push({
      key: "extension",
      label: `Ekstensi Bridge v${REQUIRED_EXTENSION_VERSION}`,
      tone: "ok",
      detail: `Terhubung (v${extStatus.version || REQUIRED_EXTENSION_VERSION}).`,
      required: true,
      passed: true,
    });
  }

  // 2. Tab E-Daport Dapodik Terbuka & Valid (Wajib)
  if (!selectedTab) {
    indicators.push({
      key: "tab",
      label: "Tab E-Daport Dapodik",
      tone: "error",
      detail: "Belum ada tab E-Daport Dapodik (localhost / Radmin VPN / LAN) yang terbuka.",
      required: true,
      passed: false,
      fixHint: "Buka aplikasi E-Daport Dapodik di tab browser sebelah lalu klik Pindai Ulang.",
      hardBlock: true,
    });
    hardBlocks.push("Tab E-Daport Dapodik belum terbuka di tab sebelah.");
  } else {
    const pingNote =
      selectedTab.latencyMs > 1200
        ? `Latensi tinggi (${selectedTab.latencyMs} ms — periksa kestabilan Radmin VPN)`
        : `Ping ${selectedTab.latencyMs} ms`;
    const hostNote = `${selectedTab.origin} · ${pingNote}`;
    if (selectedTab.latencyMs > 1800) {
      warnings.push(`Koneksi ke ${selectedTab.origin} cukup lambat (${selectedTab.latencyMs} ms).`);
    }
    if (!selectedTab.looksLikeErapor) {
      indicators.push({
        key: "tab",
        label: "Tab E-Daport Dapodik",
        tone: "error",
        detail: `${hostNote} — halaman ini tidak dikenali sebagai aplikasi E-Daport Dapodik.`,
        required: true,
        passed: false,
        fixHint: "Pilih tab E-Daport Dapodik yang benar di daftar tab lalu klik Pindai Ulang.",
        hardBlock: true,
      });
      hardBlocks.push(
        "Tab terpilih bukan halaman E-Daport Dapodik yang valid — diblokir agar tidak menyentuh situs lain."
      );
    } else {
      indicators.push({
        key: "tab",
        label: "Tab E-Daport Dapodik",
        tone: "ok",
        detail: hostNote,
        required: true,
        passed: true,
      });
    }
  }

  // 3. Teacher login session (Wajib)
  if (!selectedTab) {
    indicators.push({
      key: "session",
      label: "Login Guru di E-Daport Dapodik",
      tone: "error",
      detail: "Menunggu Tab E-Daport Dapodik terbuka.",
      required: true,
      passed: false,
      fixHint: "Buka dan login dengan akun Wali Kelas / Guru di Tab E-Daport Dapodik.",
      hardBlock: true,
    });
  } else if (!selectedTab.loggedIn) {
    indicators.push({
      key: "session",
      label: "Login Guru di E-Daport Dapodik",
      tone: "error",
      detail: "Sesi login belum aktif atau habis (masih di halaman login).",
      required: true,
      passed: false,
      fixHint: "Masuk (login) dulu di Tab E-Daport Dapodik sebelah lalu klik Pindai Ulang.",
      hardBlock: true,
    });
    hardBlocks.push("Guru belum login di Tab E-Daport Dapodik (atau sesi login habis).");
  } else {
    const tabTeacher = (selectedTab.teacherName || "").trim();
    const wanTeacher = (teacherFullName || "").trim();
    const teacherMismatch = Boolean(
      tabTeacher && wanTeacher && areTeacherNamesClearlyDifferent(wanTeacher, tabTeacher)
    );
    if (teacherMismatch) {
      indicators.push({
        key: "session",
        label: "Login Guru di E-Daport Dapodik",
        tone: "warn",
        detail: `E-Daport Dapodik: "${tabTeacher}" vs E-Raport WanDrone: "${wanTeacher}" — nama akun guru berbeda.`,
        required: true,
        passed: true,
      });
      warnings.push(
        `Peringatan Keras Akun Guru Berbeda: Login di Tab E-Daport Dapodik tercatat "${tabTeacher}", sedangkan akun E-Raport WanDrone "${wanTeacher}". Pastikan Anda tidak salah akun wali kelas.`
      );
    } else {
      const who = tabTeacher
        ? `Login aktif: ${tabTeacher}`
        : "Sesi login guru aktif di tab E-Daport Dapodik";
      indicators.push({
        key: "session",
        label: "Login Guru di E-Daport Dapodik",
        tone: "ok",
        detail: who,
        required: true,
        passed: true,
      });
    }
  }

  // 4. School / NPSN Identity Match (Wajib)
  if (!selectedTab || !selectedTab.loggedIn) {
    indicators.push({
      key: "school_match",
      label: "Kecocokan Sekolah / NPSN",
      tone: "idle",
      detail: school?.name
        ? `E-Raport WanDrone: ${school.name}${school.npsn ? ` (${school.npsn})` : ""} — menunggu login tab E-Daport Dapodik.`
        : "Menunggu profil sekolah & login tab E-Daport Dapodik.",
      required: true,
      passed: false,
      fixHint: "Pastikan Profil Sekolah (NPSN & Nama Sekolah) di E-Raport WanDrone sesuai dengan E-Daport Dapodik.",
    });
  } else {
    const wanNpsn = (school?.npsn || "").replace(/[^0-9]/g, "");
    const tabNpsnRaw = selectedTab.npsn || siteMap?.detectedNpsn || "";
    const tabNpsn = tabNpsnRaw.replace(/[^0-9]/g, "");
    const tabSchoolNameRaw = isPlausibleDetectedSchoolName(selectedTab.schoolName)
      ? selectedTab.schoolName
      : isPlausibleDetectedSchoolName(siteMap?.detectedSchoolName)
      ? siteMap!.detectedSchoolName!
      : "";
    const npsnMismatch = Boolean(wanNpsn.length === 8 && tabNpsn.length === 8 && wanNpsn !== tabNpsn);
    const npsnExactMatch = Boolean(wanNpsn.length === 8 && tabNpsn.length === 8 && wanNpsn === tabNpsn);
    const hasEraporIdentity = Boolean(tabNpsn.length === 8 || tabSchoolNameRaw);

    if (npsnMismatch) {
      indicators.push({
        key: "school_match",
        label: "Kecocokan Sekolah / NPSN",
        tone: "error",
        detail: `NPSN tidak cocok: E-Raport WanDrone (${wanNpsn}) vs E-Daport Dapodik (${tabNpsn}).`,
        required: true,
        passed: false,
        fixHint: "Samakan NPSN di Profil Sekolah E-Raport WanDrone atau pastikan Tab E-Daport Dapodik milik sekolah yang benar.",
        hardBlock: true,
      });
      hardBlocks.push(
        `NPSN berbeda (E-Raport WanDrone ${wanNpsn} vs E-Daport Dapodik ${tabNpsn}) — diblokir agar tidak salah sekolah.`
      );
    } else if (
      !npsnExactMatch &&
      school?.name &&
      tabSchoolNameRaw &&
      schoolTokenSimilarity(school.name, tabSchoolNameRaw) < 0.5
    ) {
      indicators.push({
        key: "school_match",
        label: "Kecocokan Sekolah / NPSN",
        tone: "error",
        detail: `Sekolah tidak cocok: E-Raport WanDrone "${school.name}" vs E-Daport Dapodik "${tabSchoolNameRaw}".`,
        required: true,
        passed: false,
        fixHint: "Pastikan akun E-Raport WanDrone dan Tab E-Daport Dapodik berasal dari sekolah yang sama.",
        hardBlock: true,
      });
      hardBlocks.push(
        `Nama sekolah berbeda (${school.name} vs ${tabSchoolNameRaw}) — diblokir agar tidak salah sekolah.`
      );
    } else if (!npsnExactMatch && wanNpsn.length !== 8) {
      indicators.push({
        key: "school_match",
        label: "Kecocokan Sekolah / NPSN",
        tone: "error",
        detail: `NPSN di Profil Sekolah E-Raport WanDrone belum diisi (${school?.name || "tanpa nama"}).`,
        required: true,
        passed: false,
        fixHint: "Lengkapi NPSN 8 digit di menu Profil Sekolah E-Raport WanDrone agar kecocokan sekolah dapat diverifikasi.",
        hardBlock: true,
      });
      hardBlocks.push(
        "NPSN (8 digit) pada Profil Sekolah E-Raport WanDrone belum dilengkapi — isi terlebih dahulu agar aman."
      );
    } else if (!npsnExactMatch && !hasEraporIdentity) {
      indicators.push({
        key: "school_match",
        label: "Kecocokan Sekolah / NPSN",
        tone: "error",
        detail: `Identitas sekolah / NPSN pada Tab E-Daport Dapodik belum terbaca (E-Raport WanDrone: ${school?.name || "?"} · ${wanNpsn}).`,
        required: true,
        passed: false,
        fixHint: "Buka halaman Profil Sekolah atau Dashboard pada Tab E-Daport Dapodik lalu klik Pindai Ulang.",
        hardBlock: true,
      });
      hardBlocks.push(
        "Identitas sekolah / NPSN di Tab E-Daport Dapodik belum terbaca — buka Profil Sekolah atau Dashboard E-Daport Dapodik lalu klik Pindai Ulang."
      );
    } else {
      indicators.push({
        key: "school_match",
        label: "Kecocokan Sekolah / NPSN",
        tone: "ok",
        detail: npsnExactMatch
          ? `NPSN cocok (${wanNpsn}) · ${school?.name || tabSchoolNameRaw || ""}`
          : `Cocok · ${school?.name || tabSchoolNameRaw} vs ${tabSchoolNameRaw}`,
        required: true,
        passed: true,
      });
    }
  }

  // 5. Semester & Academic Year match (Wajib)
  if (!activeYear) {
    indicators.push({
      key: "semester",
      label: "Tahun Ajaran & Semester",
      tone: "error",
      detail: "Tahun ajaran aktif di E-Raport WanDrone belum dipilih.",
      required: true,
      passed: false,
      fixHint: "Aktifkan Tahun Ajaran & Semester terlebih dahulu di menu Tahun Ajaran.",
      hardBlock: true,
    });
    hardBlocks.push("Tahun ajaran aktif di E-Raport WanDrone belum tersedia.");
  } else if (!selectedTab) {
    indicators.push({
      key: "semester",
      label: "Tahun Ajaran & Semester",
      tone: "idle",
      detail: `E-Raport WanDrone: ${activeYear.year_label} Sem ${activeYear.semester} — menunggu tab E-Daport Dapodik.`,
      required: true,
      passed: false,
      fixHint: "Buka Tab E-Daport Dapodik pada tahun ajaran & semester yang sama.",
    });
  } else {
    const tabYear = (selectedTab.yearLabel || "").replace(/\s+/g, "");
    const wanYear = (activeYear.year_label || "").replace(/\s+/g, "");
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
        detail: `TIDAK COCOK! E-Raport WanDrone (${wanDesc}) vs E-Daport Dapodik (${tabDesc}).`,
        required: true,
        passed: false,
        fixHint: "Samakan Tahun Ajaran & Semester aktif di E-Raport WanDrone dan E-Daport Dapodik.",
        hardBlock: true,
      });
      hardBlocks.push(
        `Tahun Ajaran/Semester tidak cocok: E-Raport WanDrone ${wanDesc} vs E-Daport Dapodik ${tabDesc}.`
      );
    } else if (tabYear || selectedTab.semester) {
      indicators.push({
        key: "semester",
        label: "Tahun Ajaran & Semester",
        tone: "ok",
        detail: `Cocok: ${wanYear} Semester ${activeYear.semester}.`,
        required: true,
        passed: true,
      });
    } else {
      indicators.push({
        key: "semester",
        label: "Tahun Ajaran & Semester",
        tone: "warn",
        detail: `E-Raport WanDrone: ${wanYear} Sem ${activeYear.semester} (label semester tidak tampil di halaman ini, pastikan sudah sesuai).`,
        required: true,
        passed: true,
      });
      warnings.push("Label semester tidak tampak di halaman tab E-Daport Dapodik saat ini; pastikan sudah sesuai.");
    }
  }

  // 6. Class & Subject Dapodik mapping readiness (Wajib)
  const mappedSubjectsCount = subjects.filter((s) => Boolean(inferDapodikSubjectCode(s))).length;
  if (!activeClass) {
    indicators.push({
      key: "class_subject",
      label: "Kelas & Kode Mapel Dapodik",
      tone: "error",
      detail: "Kelas aktif di E-Raport WanDrone belum tersedia.",
      required: true,
      passed: false,
      fixHint: "Atur Kelas Aktif terlebih dahulu di menu Profil Sekolah & Kelas.",
      hardBlock: true,
    });
    hardBlocks.push("Kelas aktif di E-Raport WanDrone belum tersedia.");
  } else if (subjects.length === 0) {
    indicators.push({
      key: "class_subject",
      label: "Kelas & Kode Mapel Dapodik",
      tone: "error",
      detail: `Kelas ${activeClass.name} belum memiliki daftar Mata Pelajaran.`,
      required: true,
      passed: false,
      fixHint: "Tambahkan mata pelajaran terlebih dahulu di menu Mata Pelajaran.",
      hardBlock: true,
    });
    hardBlocks.push("Belum ada mata pelajaran di E-Raport WanDrone untuk kelas aktif.");
  } else if (mappedSubjectsCount === 0) {
    indicators.push({
      key: "class_subject",
      label: "Kelas & Kode Mapel Dapodik",
      tone: "error",
      detail: `${activeClass.name} (Fase ${activeClass.phase_code}) · 0/${subjects.length} mapel memiliki Kode Dapodik.`,
      required: true,
      passed: false,
      fixHint: "Buka menu Mata Pelajaran lalu lengkapi Kode Mapel Dapodik agar sinkronisasi tidak salah mapel.",
      hardBlock: true,
    });
    hardBlocks.push(
      "Belum ada mata pelajaran yang memiliki Kode Mapel Dapodik — lengkapi di menu Mata Pelajaran terlebih dahulu."
    );
  } else {
    indicators.push({
      key: "class_subject",
      label: "Kelas & Kode Mapel Dapodik",
      tone: "ok",
      detail: `${activeClass.name} (Fase ${activeClass.phase_code}) · ${mappedSubjectsCount}/${subjects.length} mapel punya Kode Dapodik.`,
      required: true,
      passed: true,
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
  const byNameMulti = new Map<string, Student[]>();
  for (const s of existingStudents) {
    const nNisn = normalizeNisn(s.nisn);
    if (nNisn) byNisn.set(nNisn, s);
    const nName = normalizeText(s.full_name);
    if (nName) {
      const arr = byNameMulti.get(nName) ?? [];
      arr.push(s);
      byNameMulti.set(nName, arr);
    }
  }

  const matchedExistingIds = new Set<string>();
  const rows: PullStudentAnalysisRow[] = incomingList.map((inc, idx) => {
    const nisn = normalizeNisn(inc.nisn) || (inc.nisn?.trim() || "");
    const normNisnKey = normalizeNisn(inc.nisn);
    const normName = normalizeText(inc.full_name);

    if (normNisnKey && byNisn.has(normNisnKey)) {
      const stu = byNisn.get(normNisnKey)!;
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

    const nameCandidates = byNameMulti.get(normName) ?? [];
    if (nameCandidates.length > 1) {
      return {
        rowKey: `pull_stu_${idx}`,
        incoming: inc,
        matchKind: "AMBIGUOUS",
        matchedStudent: null,
        ambiguousCandidates: nameCandidates,
        hasConflictDiff: true,
        conflictNote: `Terdapat ${nameCandidates.length} siswa bernama sama di E-Raport WanDrone. Pilih pasangan manual atau impor sebagai siswa baru.`,
        decision: "skip",
      };
    }
    if (nameCandidates.length === 1) {
      const stu = nameCandidates[0];
      const stuNisn = normalizeNisn(stu.nisn) || (stu.nisn?.trim() || "");
      if (normNisnKey && stuNisn && normNisnKey !== stuNisn) {
        // Same name, DIFFERENT NISN -> AMBIGUOUS! Never auto-merge!
        return {
          rowKey: `pull_stu_${idx}`,
          incoming: inc,
          matchKind: "AMBIGUOUS",
          matchedStudent: null,
          ambiguousCandidates: [stu],
          hasConflictDiff: true,
          conflictNote: `Nama sama, tapi NISN berbeda (E-Daport Dapodik: ${nisn} vs E-Raport WanDrone: ${stuNisn}).`,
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
      conflictNote: "Siswa baru ditemukan di E-Daport Dapodik, belum ada di E-Raport WanDrone.",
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
export type PushGradeAnalyzeMode = "audit" | "pull" | "push_web" | "push_excel";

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
  trWarning?: string;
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
  mode?: PushGradeAnalyzeMode;
}): {
  rows: PushGradeDiffRow[];
  matchedRatio: number;
  rombelMismatchBlock: boolean;
  summary: {
    readyNew: number;
    conflict: number;
    same: number;
    blocked: number;
    trWarningCount: number;
  };
} {
  const mode: PushGradeAnalyzeMode = params.mode ?? "push_excel";
  const filledRows = matchAndFillEraporNilai({
    parsed: params.parsed,
    gradeRows: params.gradeRows,
    tps: params.tps,
    preserveRawTpFlags: mode !== "push_excel",
  });

  const colIndices = params.parsed.tpColumns.map((c) => c.colIndex);
  const byNisn = new Map<string, SubjectGradeRow>();
  const byNameMulti = new Map<string, SubjectGradeRow[]>();
  for (const gr of params.gradeRows) {
    const nNisn = normalizeNisn(gr.nisn);
    if (nNisn) byNisn.set(nNisn, gr);
    const nName = normalizeText(gr.student_name);
    if (nName) {
      const arr = byNameMulti.get(nName) ?? [];
      arr.push(gr);
      byNameMulti.set(nName, arr);
    }
  }

  let matchedCount = 0;
  let readyNew = 0;
  let conflict = 0;
  let same = 0;
  let blocked = 0;
  let trWarningCount = 0;

  const rows: PushGradeDiffRow[] = params.parsed.students.map((st, idx) => {
    const filled = filledRows[idx];
    const stNisnKey = normalizeNisn(st.nisn);
    const nameList = byNameMulti.get(normalizeText(st.studentName)) ?? [];
    const gradeMatch =
      (stNisnKey && byNisn.get(stNisnKey)) ||
      (nameList.length === 1 ? nameList[0] : null);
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
        reason: "Siswa tidak ditemukan di kelas aktif E-Raport WanDrone.",
        choice: "keep_erapor",
      };
    }

    if (wanScore === null) {
      if (mode === "audit" && eraporScore === null) {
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
          reason: "Nilai di E-Raport WanDrone & E-Daport Dapodik sama-sama kosong.",
          choice: "keep_erapor",
        };
      }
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
          eraporScore === null
            ? "Nilai di E-Raport WanDrone & E-Daport Dapodik sama-sama kosong."
            : "Nilai di E-Raport WanDrone masih kosong.",
        choice: "keep_erapor",
      };
    }

    if (filled.validStatus !== "Valid" && mode === "push_excel") {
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
          "Status T/R di E-Raport WanDrone belum valid aturan E-Daport Dapodik (nilai <100 wajib minimal 1 R).",
        choice: "keep_erapor",
      };
    }

    const trWarning =
      mode === "push_web" && filled.validStatus !== "Valid"
        ? wanScore === 100
          ? "Peringatan T/R: Nilai 100 sebaiknya minimal 1 T tanpa R."
          : "Peringatan T/R: Nilai <100 belum memiliki R — dikirim apa adanya, namun deskripsi perlu peningkatan bisa kosong."
        : undefined;

    if (eraporScore === null) {
      readyNew++;
      if (trWarning) trWarningCount++;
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
        trWarning,
        category: "READY_NEW",
        reason: trWarning
          ? "Nilai di E-Daport Dapodik masih kosong, siap diisi (dengan catatan T/R)."
          : "Nilai di E-Daport Dapodik masih kosong, siap diisi.",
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
    if (trWarning) trWarningCount++;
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
      trWarning,
      category: "CONFLICT",
      reason: !sameScore
        ? `Nilai berbeda (E-Daport Dapodik: ${eraporScore} vs E-Raport WanDrone: ${wanScore}).`
        : `Penanda TP T/R berbeda (E-Daport Dapodik: ${eraporTpSum} vs E-Raport WanDrone: ${wanTpSum}).`,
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
    summary: { readyNew, conflict, same, blocked, trWarningCount },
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
  { key: "PAK", label: "Pendidikan Agama Kristen", regex: /agama\s+kristen|\bpak\b/i },
  { key: "PAKAT", label: "Pendidikan Agama Katolik", regex: /agama\s+katolik|\bpakat\b/i },
  { key: "PAH", label: "Pendidikan Agama Hindu", regex: /agama\s+hindu|\bpah\b/i },
  { key: "PAB", label: "Pendidikan Agama Buddha", regex: /agama\s+buddha|agama\s+budha|\bpab\b/i },
  { key: "PAKH", label: "Pendidikan Agama Khonghucu", regex: /agama\s+khonghucu|agama\s+konghucu|\bpakh\b/i },
  { key: "PAI", label: "Pendidikan Agama Islam", regex: /agama\s+islam|\bpai\b|\bpabp\b|\bpendidikan\s+agama\b/i },
  { key: "PPKN", label: "Pendidikan Pancasila", regex: /\bpancasila\b|\bppkn\b|\bpkn\b/i },
  { key: "BIND", label: "Bahasa Indonesia", regex: /\bbahasa\s+indonesia\b|\bb\.?\s*indo\b|\bbind\b/i },
  { key: "BING", label: "Bahasa Inggris", regex: /\bbahasa\s+inggris\b|\bb\.?\s*ing\b|\bbing\b/i },
  { key: "MTK", label: "Matematika", regex: /\bmatematika\b|\bmtk\b/i },
  { key: "IPAS", label: "IPAS", regex: /\bipas\b|alam\s+dan\s+sosial/i },
  { key: "PJOK", label: "PJOK", regex: /\bpjok\b|\bpenjas\w*\b|jasmani|olahraga/i },
  { key: "SBD_MUSIK", label: "Seni Musik", regex: /\bseni\s+musik\b|\bsbd_musik\b/i },
  { key: "SBD_RUPA", label: "Seni Rupa", regex: /\bseni\s+rupa\b|\bsbd_rupa\b/i },
  { key: "SBD_TARI", label: "Seni Tari", regex: /\bseni\s+tari\b|\bsbd_tari\b/i },
  { key: "SBD_TEATER", label: "Seni Teater", regex: /\bseni\s+teater\b|\bsbd_teater\b/i },
  { key: "SBD", label: "Seni dan Budaya", regex: /\bseni\b|\bsbdp\b|\bsbd\b/i },
  { key: "KKA", label: "Koding dan Kecerdasan Artifisial", regex: /\bkoding\b|kecerdasan\s+artifisial|\bkka\b/i },
  { key: "MULOK", label: "Muatan Lokal", regex: /\bmuatan\s+lokal\b|\bmulok\b|\bbahasa\s+(?:jawa|sunda|bali|daerah|madura|minang|batak|bugis|banjar)\b/i },
  { key: "PBP", label: "Pembelajaran Berbasis Projek", regex: /berbasis\s+projek|\bpbp\b/i },
];

function isCompatibleSubjectKeys(keyA: string, keyB: string): boolean {
  if (keyA === keyB) return true;
  // Mapel generik SBD ("Seni dan Budaya") boleh cocok dengan salah satu cabang seni spesifik (Rupa/Musik/Tari/Teater)
  if (keyA === "SBD" && keyB.startsWith("SBD_")) return true;
  if (keyB === "SBD" && keyA.startsWith("SBD_")) return true;
  return false;
}

export function checkTemplateSubjectMatch(
  parsed: ParsedEraporNilaiTemplate,
  subject: Subject
): { ok: boolean; reason?: string } {
  const tplCode = parsed.dapodikSubjectCode?.trim() || "";
  const subjCode = inferDapodikSubjectCode(subject);
  const title = parsed.title || "";
  const tplCore = title ? CORE_SUBJECT_KEYWORDS.find((c) => c.regex.test(title)) : undefined;
  const subjCore = CORE_SUBJECT_KEYWORDS.find((c) => c.regex.test(`${subject.name} ${subject.code}`));

  if (tplCode && subjCode && tplCode !== subjCode) {
    // Kecualikan jika keduanya SBD generik vs cabang seni yang kompatibel
    if (!(tplCore && subjCore && isCompatibleSubjectKeys(tplCore.key, subjCore.key))) {
      return {
        ok: false,
        reason: `DIBLOKIR: Template di Tab E-Daport Dapodik adalah kode mapel ${tplCode} ("${
          parsed.title || "Template Lain"
        }"), sedangkan Anda memilih ${subject.name} (kode ${subjCode}). Pastikan Anda membuka halaman Import Nilai ${subject.name} di Tab E-Daport Dapodik.`,
      };
    }
  }

  if (tplCore && subjCore && !isCompatibleSubjectKeys(tplCore.key, subjCore.key)) {
    return {
      ok: false,
      reason: `DIBLOKIR: Template di Tab E-Daport Dapodik terbaca untuk "${tplCore.label}", bukan "${subject.name}". Buka halaman ${subject.name} di Tab E-Daport Dapodik terlebih dahulu.`,
    };
  }
  if (tplCore && !subjCore) {
    return {
      ok: false,
      reason: `DIBLOKIR: Template di Tab E-Daport Dapodik milik "${tplCore.label}", sedangkan Anda memilih "${subject.name}". Pastikan memilih mapel yang sama.`,
    };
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
  if (detectedCore && subjCore && !isCompatibleSubjectKeys(detectedCore.key, subjCore.key)) {
    return {
      ok: false,
      detectedLabel: detectedCore.label,
      reason: `DIBLOKIR: Halaman/tabel TP yang terbaca dari E-Daport Dapodik milik "${detectedCore.label}", bukan "${subject.name}". Pastikan sub-menu atau filter "${subject.name}" tersedia di E-Daport Dapodik lalu klik Pindai Ulang.`,
    };
  }
  if (detectedCore && !subjCore) {
    return {
      ok: false,
      detectedLabel: detectedCore.label,
      reason: `DIBLOKIR: Halaman/tabel TP milik "${detectedCore.label}", bukan "${subject.name}".`,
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
  if (!installedVersion) return true;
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

function stripOriginFromUrl(urlStr: string): string {
  return String(urlStr || "").replace(/^https?:\/\/[^/\s]+/gi, "");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildClassMatchTokens(className?: string | null): string[] {
  const norm = normalizeText(className);
  if (!norm) return [];
  const stripped = norm.replace(/^kelas\s+/, "").trim();
  const romMap: Record<number, string> = { 1: "i", 2: "ii", 3: "iii", 4: "iv", 5: "v", 6: "vi" };
  const out = [norm, stripped];
  const m = stripped.match(/^([1-6])\s*([a-z]?)$/);
  if (m) {
    out.push(`${m[1]}${m[2]}`, `${m[1]} ${m[2]}`.trim());
    const rom = romMap[Number(m[1])];
    if (rom) out.push(`${rom}${m[2]}`, `${rom} ${m[2]}`.trim());
  }
  return Array.from(new Set(out.filter(Boolean)));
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
  if (subject.code && subject.code.length >= 2) {
    const codeRe = new RegExp(`\\b${escapeRegExp(subject.code.toLowerCase())}\\b`, "i");
    if (codeRe.test(h)) score += 30;
  }

  const core = CORE_SUBJECT_KEYWORDS.find((c) =>
    c.regex.test(`${subject.name} ${subject.code}`)
  );
  if (core && core.regex.test(h)) score += 45;

  const classTokens = buildClassMatchTokens(activeClass?.name);
  if (classTokens.some((ct) => new RegExp(`\\b${escapeRegExp(ct)}\\b`, "i").test(h))) {
    score += 20;
  }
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
      // Hapus skema "http://host" agar regex TP tidak pernah cocok ke "http://"
      const linkPath = stripOriginFromUrl(link.absUrl || link.href);
      if (/^\/?(?:dashboard|home|beranda|profil)(?:$|[/?#])/i.test(linkPath)) continue;
      if (/cetak_rapor|\.pdf(?:\?|$)/i.test(linkPath)) continue;
      const hay = `${link.contextText} ${link.text} ${stripOriginFromUrl(link.href)}`;
      if (kind === "ekskul" && !/ekskul/i.test(hay)) continue;
      if (kind === "nilai" && !/f_nilai|nilai/i.test(hay)) continue;
      if (kind === "nilai" && /ekskul/i.test(hay)) continue;
      if (kind === "tp" && !/f_tp|tujuan|\btp\b/i.test(hay)) continue;
      if (kind === "tp" && /f_nilai|ekskul/i.test(hay)) continue;
      if (subject && kind !== "ekskul" && !checkTpSubjectContextMatch(hay, subject).ok) continue;

      const s =
        (page === siteMap.pages[kind] ? 20 : 0) +
        (/f_nilai|f_tp|f_ekskul|\.xlsx?(?:\?|$)/i.test(linkPath) ? 25 : 0) +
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
      const hay = `${stripOriginFromUrl(f.action)} ${f.contextText || ""} ${stripOriginFromUrl(page.url)} ${page.title}`;
      if (subject && kind !== "ekskul" && !checkTpSubjectContextMatch(hay, subject).ok) continue;
      const s =
        (page === siteMap.pages[kind] ? 30 : 0) +
        (kind === "ekskul" && /ekskul/i.test(hay) ? 70 : 0) +
        (kind === "tp" && /\btp\b|f_tp|tujuan/i.test(hay) && !/nilai|ekskul/i.test(hay) ? 70 : 0) +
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

export function isValidAttendanceTableHeaders(headers: string[]): boolean {
  const lower = headers.map((h) => h.toLowerCase().trim()).filter(Boolean);
  if (lower.length < 3) return false;
  const hasAttCol = lower.some((h) =>
    /(sakit|izin|ijin|alpa|alpha|tanpa\s+keterangan|catatan|kehadiran|kenaikan|kelulusan)/.test(h)
  );
  const hasStudentCol = lower.some((h) =>
    /(nisn|\bnis\b|nama\s*(?:siswa|peserta|lengkap)?)/.test(h) &&
    !/(nama\s*(?:sekolah|guru|mapel|mata\s*pelajaran|rombel|kegiatan))/.test(h)
  );
  const looksMapelSummary =
    lower.some((h) => /(mata\s*pelajaran|\bmapel\b|tujuan\s+pembelajaran)/.test(h)) &&
    !lower.some((h) => /(sakit|izin|ijin|alpa|alpha|tanpa\s+keterangan)/.test(h));
  return hasAttCol && hasStudentCol && !looksMapelSummary;
}

export function analyzePushAttendanceAndNotes(params: {
  eraporHeaders: string[];
  eraporRows: string[][];
  wandroneRows: AttendanceAndNoteRow[];
  students: Student[];
}): PushAttendanceDiffRow[] {
  if (params.eraporRows.length > 0 && !isValidAttendanceTableHeaders(params.eraporHeaders)) {
    throw new Error(
      "Tabel yang terbaca bukan tabel Kehadiran/Catatan Wali Kelas E-Daport Dapodik (kemungkinan tab masih di halaman Dashboard/menu lain). Buka menu Kehadiran / Catatan Wali Kelas di Tab E-Daport Dapodik lalu klik Pindai Ulang."
    );
  }
  const lower = params.eraporHeaders.map((h) => h.toLowerCase());
  const nameCol = lower.findIndex(
    (h) =>
      h.includes("nama") &&
      !/(sekolah|guru|mapel|mata\s*pelajaran|rombel|ayah|ibu|wali)/.test(h)
  );
  const nisnCol = lower.findIndex((h) => h.includes("nisn"));
  const sakitCol = lower.findIndex((h) => h.includes("sakit"));
  const izinCol = lower.findIndex((h) => h.includes("izin") || h.includes("ijin"));
  const alpaCol = lower.findIndex(
    (h) => h.includes("alpa") || h.includes("alpha") || h.includes("tanpa")
  );
  const noteCol = lower.findIndex((h) => h.includes("catatan"));

  const studentByEnrId = new Map<string, Student>();
  const studentByName = new Map<string, Student>();
  for (const s of params.students) {
    if (s.enrollment_id) studentByEnrId.set(s.enrollment_id, s);
    studentByName.set(normalizeText(s.full_name), s);
  }

  return params.wandroneRows.map((wr, idx) => {
    const stu =
      studentByEnrId.get(wr.student_enrollment_id) ??
      studentByName.get(normalizeText(wr.student_name));
    const nisn = normalizeNisn(stu?.nisn) || (stu?.nisn?.trim() || "");
    const resolvedNameCol = nameCol;

    const eRow = params.eraporRows.find((r) => {
      if (nisn && nisnCol >= 0) {
        const cellNisn = normalizeNisn(r[nisnCol]);
        if (cellNisn && cellNisn === nisn) return true;
      }
      if (resolvedNameCol < 0) return false;
      const rName = normalizeText(r[resolvedNameCol]);
      return Boolean(rName && rName === normalizeText(wr.student_name));
    });

    const parseNum = (v: string | undefined): number | null => {
      if (v === undefined) return null;
      const cleaned = v.replace(/[^0-9-]/g, "");
      if (!cleaned || cleaned === "-") return null;
      const n = Number(cleaned);
      return Number.isFinite(n) && n >= 0 ? n : null;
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
        reason: "Siswa tidak ditemukan pada tabel absensi Tab E-Daport Dapodik.",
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
        reason:
          params.eraporRows.length === 0
            ? "Tabel absensi E-Daport Dapodik belum terbaca/dinamis — siap diisi saat eksekusi."
            : "Data absensi/catatan E-Daport Dapodik masih kosong — siap diisi.",
        choice: "overwrite_erapor",
      };
    }

    const sameCounts =
      (eSick ?? 0) === wr.sick_days &&
      (eIzin ?? 0) === wr.permission_days &&
      (eAlpa ?? 0) === wr.absent_days;
    // Perbaikan bug kritis: gunakan noteCol < 0 (bukan !noteCol yang bernilai false saat -1!)
    const sameNote = noteCol < 0 || normalizeText(eNote) === normalizeText(wNote);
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
      reason: !sameCounts
        ? `Kehadiran berbeda (E-Daport Dapodik S/I/A: ${eSick ?? 0}/${eIzin ?? 0}/${eAlpa ?? 0} vs E-Raport WanDrone: ${wr.sick_days}/${wr.permission_days}/${wr.absent_days}).`
        : "Catatan wali kelas di E-Daport Dapodik berbeda dengan E-Raport WanDrone.",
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
