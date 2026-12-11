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
  buildSplitDescriptions,
  computeGradePredicate,
  computePredicateDescriptor,
} from "./gradeProcessing";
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
    hardBlocks.push("Ekstensi WanDrone Bridge (E-Raport ↔ E-Raport Dapodik) belum terdeteksi.");
  } else if (isExtensionVersionOlder(extStatus.version, REQUIRED_EXTENSION_VERSION)) {
    indicators.push({
      key: "extension",
      label: `Ekstensi Bridge v${REQUIRED_EXTENSION_VERSION}`,
      tone: "error",
      detail: `Versi ekstensi lebih lama (terpasang v${extStatus.version || "?"}) — wajib perbarui minimal ke v${REQUIRED_EXTENSION_VERSION}.`,
      required: true,
      passed: false,
      fixHint: `Perbarui ekstensi ke v${REQUIRED_EXTENSION_VERSION} (unduh ZIP atau muat ulang folder ekstensi) agar pengaman dan fitur terbaru aktif.`,
      hardBlock: true,
    });
    hardBlocks.push(
      `Versi ekstensi terpasang v${extStatus.version || "?"} lebih lama dari v${REQUIRED_EXTENSION_VERSION}; perbarui ke v${REQUIRED_EXTENSION_VERSION} terlebih dahulu.`
    );
  } else if (isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION)) {
    indicators.push({
      key: "extension",
      label: `Ekstensi Bridge v${REQUIRED_EXTENSION_VERSION}`,
      tone: "warn",
      detail: `Terhubung (v${extStatus.version}, lebih baru dari v${REQUIRED_EXTENSION_VERSION}).`,
      required: true,
      passed: true,
      fixHint: `Versi ekstensi lebih baru dari web (v${REQUIRED_EXTENSION_VERSION}); disarankan menyamakan build jika menemui kejanggalan.`,
      hardBlock: false,
    });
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

  // 2. Tab E-Raport Dapodik Terbuka & Valid (Wajib)
  if (!selectedTab) {
    indicators.push({
      key: "tab",
      label: "Tab E-Raport Dapodik",
      tone: "error",
      detail: "Belum ada tab E-Raport Dapodik (localhost / LAN / Radmin VPN / HTTPS) yang terbuka.",
      required: true,
      passed: false,
      fixHint: "Buka aplikasi E-Raport Dapodik di tab browser sebelah lalu klik Pindai Ulang.",
      hardBlock: true,
    });
    hardBlocks.push("Tab E-Raport Dapodik belum terbuka di tab sebelah.");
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
        label: "Tab E-Raport Dapodik",
        tone: "error",
        detail: `${hostNote} — halaman ini tidak dikenali sebagai aplikasi E-Raport Dapodik.`,
        required: true,
        passed: false,
        fixHint: "Pilih tab E-Raport Dapodik yang benar di daftar tab lalu klik Pindai Ulang.",
        hardBlock: true,
      });
      hardBlocks.push(
        "Tab terpilih bukan halaman E-Raport Dapodik yang valid — diblokir agar tidak menyentuh situs lain."
      );
    } else {
      indicators.push({
        key: "tab",
        label: "Tab E-Raport Dapodik",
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
      label: "Login Guru di E-Raport Dapodik",
      tone: "error",
      detail: "Menunggu Tab E-Raport Dapodik terbuka.",
      required: true,
      passed: false,
      fixHint: "Buka dan login dengan akun Wali Kelas / Guru di Tab E-Raport Dapodik.",
      hardBlock: true,
    });
  } else if (!selectedTab.loggedIn) {
    indicators.push({
      key: "session",
      label: "Login Guru di E-Raport Dapodik",
      tone: "error",
      detail: "Sesi login belum aktif atau habis (masih di halaman login).",
      required: true,
      passed: false,
      fixHint: "Masuk (login) dulu di Tab E-Raport Dapodik sebelah lalu klik Pindai Ulang.",
      hardBlock: true,
    });
    hardBlocks.push("Guru belum login di Tab E-Raport Dapodik (atau sesi login habis).");
  } else {
    const tabTeacher = (selectedTab.teacherName || "").trim();
    const wanTeacher = (teacherFullName || "").trim();
    const teacherMismatch = Boolean(
      tabTeacher && wanTeacher && areTeacherNamesClearlyDifferent(wanTeacher, tabTeacher)
    );
    if (teacherMismatch) {
      indicators.push({
        key: "session",
        label: "Login Guru di E-Raport Dapodik",
        tone: "warn",
        detail: `E-Raport Dapodik: "${tabTeacher}" vs E-Raport WanDrone: "${wanTeacher}" — nama akun guru berbeda.`,
        required: true,
        passed: true,
      });
      warnings.push(
        `Peringatan Keras Akun Guru Berbeda: Login di Tab E-Raport Dapodik tercatat "${tabTeacher}", sedangkan akun E-Raport WanDrone "${wanTeacher}". Pastikan Anda tidak salah akun wali kelas.`
      );
    } else {
      const who = tabTeacher
        ? `Login aktif: ${tabTeacher}`
        : "Sesi login guru aktif di tab E-Raport Dapodik";
      indicators.push({
        key: "session",
        label: "Login Guru di E-Raport Dapodik",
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
        ? `E-Raport WanDrone: ${school.name}${school.npsn ? ` (${school.npsn})` : ""} — menunggu login tab E-Raport Dapodik.`
        : "Menunggu profil sekolah & login tab E-Raport Dapodik.",
      required: true,
      passed: false,
      fixHint: "Pastikan Profil Sekolah (NPSN & Nama Sekolah) di E-Raport WanDrone sesuai dengan E-Raport Dapodik.",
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
        detail: `NPSN tidak cocok: E-Raport WanDrone (${wanNpsn}) vs E-Raport Dapodik (${tabNpsn}).`,
        required: true,
        passed: false,
        fixHint: "Samakan NPSN di Profil Sekolah E-Raport WanDrone atau pastikan Tab E-Raport Dapodik milik sekolah yang benar.",
        hardBlock: true,
      });
      hardBlocks.push(
        `NPSN berbeda (E-Raport WanDrone ${wanNpsn} vs E-Raport Dapodik ${tabNpsn}) — diblokir agar tidak salah sekolah.`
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
        detail: `Sekolah tidak cocok: E-Raport WanDrone "${school.name}" vs E-Raport Dapodik "${tabSchoolNameRaw}".`,
        required: true,
        passed: false,
        fixHint: "Pastikan akun E-Raport WanDrone dan Tab E-Raport Dapodik berasal dari sekolah yang sama.",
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
        detail: `Identitas sekolah / NPSN pada Tab E-Raport Dapodik belum terbaca (E-Raport WanDrone: ${school?.name || "?"} · ${wanNpsn}).`,
        required: true,
        passed: false,
        fixHint: "Buka halaman Profil Sekolah atau Dashboard pada Tab E-Raport Dapodik lalu klik Pindai Ulang.",
        hardBlock: true,
      });
      hardBlocks.push(
        "Identitas sekolah / NPSN di Tab E-Raport Dapodik belum terbaca — buka Profil Sekolah atau Dashboard E-Raport Dapodik lalu klik Pindai Ulang."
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
      detail: `E-Raport WanDrone: ${activeYear.year_label} Sem ${activeYear.semester} — menunggu tab E-Raport Dapodik.`,
      required: true,
      passed: false,
      fixHint: "Buka Tab E-Raport Dapodik pada tahun ajaran & semester yang sama.",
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
        detail: `TIDAK COCOK! E-Raport WanDrone (${wanDesc}) vs E-Raport Dapodik (${tabDesc}).`,
        required: true,
        passed: false,
        fixHint: "Samakan Tahun Ajaran & Semester aktif di E-Raport WanDrone dan E-Raport Dapodik.",
        hardBlock: true,
      });
      hardBlocks.push(
        `Tahun Ajaran/Semester tidak cocok: E-Raport WanDrone ${wanDesc} vs E-Raport Dapodik ${tabDesc}.`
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
      warnings.push("Label semester tidak tampak di halaman tab E-Raport Dapodik saat ini; pastikan sudah sesuai.");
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
  rombel?: string;
  attendance_number?: number;
  birth_place?: string;
  birth_date?: string;
  religion?: string;
  address?: string;
  father_name?: string;
  mother_name?: string;
  guardian_phone?: string;
}

export interface StudentFieldDiff {
  field:
    | "full_name"
    | "nis"
    | "nisn"
    | "nik"
    | "gender"
    | "attendance_number"
    | "birth_place"
    | "birth_date"
    | "religion"
    | "address"
    | "father_name"
    | "mother_name"
    | "guardian_phone";
  label: string;
  oldValue: string;
  newValue: string;
  isFillEmpty: boolean;
}

export function collectStudentDiffs(
  stu: Student,
  inc: IncomingEraporStudent,
  options?: { includeNisn?: boolean; skipAttendanceDiff?: boolean }
): { fieldDiffs: StudentFieldDiff[]; diffFields: string[]; onlyFillsEmpty: boolean } {
  const fieldDiffs: StudentFieldDiff[] = [];
  const diffFields: string[] = [];
  let onlyFillsEmpty = true;

  if (normalizeText(stu.full_name) !== normalizeText(inc.full_name)) {
    diffFields.push(`Nama: "${stu.full_name}" → "${inc.full_name}"`);
    fieldDiffs.push({
      field: "full_name",
      label: "Nama Lengkap",
      oldValue: stu.full_name,
      newValue: inc.full_name,
      isFillEmpty: false,
    });
    onlyFillsEmpty = false;
  }
  const checkStrField = (
    field: StudentFieldDiff["field"],
    label: string,
    oldVal: string | null | undefined,
    newVal: string | undefined,
    normalizeCase = false
  ) => {
    const o = (oldVal || "").trim();
    const n = (newVal || "").trim();
    if (!n) return;
    if (!o) {
      diffFields.push(`Lengkapi ${label}: ${n}`);
      fieldDiffs.push({
        field,
        label,
        oldValue: "",
        newValue: n,
        isFillEmpty: true,
      });
    } else if (normalizeCase ? o.toLowerCase() !== n.toLowerCase() : o !== n) {
      diffFields.push(`${label}: ${o} → ${n}`);
      fieldDiffs.push({
        field,
        label,
        oldValue: o,
        newValue: n,
        isFillEmpty: false,
      });
      onlyFillsEmpty = false;
    }
  };

  checkStrField("nis", "NIS", stu.nis, inc.nis);
  if (options?.includeNisn) {
    const stuNisn = normalizeNisn(stu.nisn) || (stu.nisn || "").trim();
    const incNisn = normalizeNisn(inc.nisn) || (inc.nisn || "").trim();
    checkStrField("nisn", "NISN", stuNisn, incNisn);
  }
  checkStrField("nik", "NIK", stu.nik, inc.nik);
  if (inc.gender && inc.gender !== stu.gender) {
    diffFields.push(`L/P: ${stu.gender} → ${inc.gender}`);
    fieldDiffs.push({
      field: "gender",
      label: "Jenis Kelamin",
      oldValue: stu.gender,
      newValue: inc.gender,
      isFillEmpty: false,
    });
    onlyFillsEmpty = false;
  }
  if (!options?.skipAttendanceDiff) {
    if (
      inc.attendance_number &&
      stu.attendance_number &&
      inc.attendance_number !== stu.attendance_number
    ) {
      diffFields.push(`No Absen: ${stu.attendance_number} → ${inc.attendance_number}`);
      fieldDiffs.push({
        field: "attendance_number",
        label: "No. Absen",
        oldValue: String(stu.attendance_number),
        newValue: String(inc.attendance_number),
        isFillEmpty: false,
      });
      onlyFillsEmpty = false;
    } else if (inc.attendance_number && !stu.attendance_number) {
      diffFields.push(`Lengkapi No Absen: ${inc.attendance_number}`);
      fieldDiffs.push({
        field: "attendance_number",
        label: "No. Absen",
        oldValue: "",
        newValue: String(inc.attendance_number),
        isFillEmpty: true,
      });
    }
  }
  checkStrField("birth_place", "Tempat Lahir", stu.birth_place, inc.birth_place, true);
  checkStrField("birth_date", "Tgl Lahir", stu.birth_date?.slice(0, 10), inc.birth_date?.slice(0, 10));
  checkStrField("religion", "Agama", stu.religion, inc.religion, true);
  checkStrField("address", "Alamat", stu.address, inc.address, true);
  checkStrField("father_name", "Nama Ayah", stu.father_name, inc.father_name, true);
  checkStrField("mother_name", "Nama Ibu", stu.mother_name, inc.mother_name, true);
  checkStrField("guardian_phone", "No HP Wali", stu.guardian_phone, inc.guardian_phone);

  return { fieldDiffs, diffFields, onlyFillsEmpty };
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
  const byNis = new Map<string, Student>();
  const byNameMulti = new Map<string, Student[]>();
  for (const s of existingStudents) {
    const nNisn = normalizeNisn(s.nisn);
    if (nNisn) byNisn.set(nNisn, s);
    const nNis = (s.nis ?? "").replace(/\s+/g, "").toLowerCase();
    if (nNis) byNis.set(nNis, s);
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
    const normNisKey = (inc.nis ?? "").replace(/\s+/g, "").toLowerCase();
    const normName = normalizeText(inc.full_name);

    const matchedByNis = !normNisnKey && normNisKey ? byNis.get(normNisKey) : undefined;

    if ((normNisnKey && byNisn.has(normNisnKey)) || matchedByNis) {
      const stu = (normNisnKey ? byNisn.get(normNisnKey) : undefined) ?? matchedByNis!;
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
          conflictNote: `Nama sama, tapi NISN berbeda (E-Raport Dapodik: ${nisn} vs E-Raport WanDrone: ${stuNisn}).`,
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
      conflictNote: "Siswa baru ditemukan di E-Raport Dapodik, belum ada di E-Raport WanDrone.",
      decision: "import_new",
    };
  });

  const onlyInWandrone = existingStudents.filter((s) => !matchedExistingIds.has(s.id));
  const matchedRatio =
    incomingList.length > 0 ? matchedExistingIds.size / incomingList.length : 1;

  return { rows, onlyInWandrone, matchedRatio };
}

export type StudentExcelImportMatchKind =
  | "NEW"
  | "MATCH_NISN"
  | "MATCH_NIS"
  | "MATCH_NAME"
  | "AMBIGUOUS";

export type StudentExcelEnrollmentScope =
  | "NONE"
  | "CURRENT_CLASS"
  | "OTHER_CLASS"
  | "SCHOOL_MASTER";

export type StudentExcelImportDecision =
  | "import_new"
  | "update_overwrite"
  | "update_fill_empty"
  | "enroll_only"
  | "pair_manual"
  | "skip";

export type StudentImportPolicyMode = "update_overwrite" | "update_fill_empty" | "only_new";

export interface StudentExcelImportRow {
  rowKey: string;
  incoming: IncomingEraporStudent & { rombel?: string };
  assignedAttendanceNumber?: number;
  matchKind: StudentExcelImportMatchKind;
  enrollmentScope: StudentExcelEnrollmentScope;
  matchedStudent: Student | null;
  ambiguousCandidates: Student[];
  fieldDiffs: StudentFieldDiff[];
  hasConflictDiff: boolean;
  onlyFillsEmpty: boolean;
  conflictNote: string;
  decision: StudentExcelImportDecision;
  manualPairStudentId?: string;
}

export function resolveStudentImportDefaultDecision(
  row: Pick<StudentExcelImportRow, "matchKind" | "enrollmentScope" | "fieldDiffs">,
  policy: StudentImportPolicyMode
): StudentExcelImportDecision {
  if (row.matchKind === "NEW") return "import_new";
  if (row.matchKind === "AMBIGUOUS") return "skip";
  if (policy === "only_new") {
    return row.enrollmentScope === "SCHOOL_MASTER" ? "enroll_only" : "skip";
  }
  if (policy === "update_fill_empty") {
    if (row.fieldDiffs.some((d) => d.isFillEmpty)) return "update_fill_empty";
    return row.enrollmentScope === "SCHOOL_MASTER" ? "enroll_only" : "skip";
  }
  if (row.fieldDiffs.length > 0) return "update_overwrite";
  return row.enrollmentScope === "SCHOOL_MASTER" ? "enroll_only" : "skip";
}

export function applyStudentImportPolicy(
  rows: StudentExcelImportRow[],
  policy: StudentImportPolicyMode
): StudentExcelImportRow[] {
  return rows.map((r) => ({
    ...r,
    decision: resolveStudentImportDefaultDecision(r, policy),
  }));
}

export function analyzeStudentExcelImport(params: {
  incomingList: (IncomingEraporStudent & { rombel?: string })[];
  existingStudents: Student[];
  activeClassGroupId: string;
  policy?: StudentImportPolicyMode;
  skipAttendanceDiff?: boolean;
}): StudentExcelImportRow[] {
  const policy = params.policy ?? "update_fill_empty";
  const byNisn = new Map<string, Student>();
  const byNis = new Map<string, Student>();
  const byNameMulti = new Map<string, Student[]>();

  for (const s of params.existingStudents) {
    const nNisn = normalizeNisn(s.nisn);
    if (nNisn && !byNisn.has(nNisn)) byNisn.set(nNisn, s);
    const nNis = (s.nis ?? "").replace(/\s+/g, "").toLowerCase();
    if (nNis && !byNis.has(nNis)) byNis.set(nNis, s);
    const nName = normalizeText(s.full_name);
    if (nName) {
      const arr = byNameMulti.get(nName) ?? [];
      arr.push(s);
      byNameMulti.set(nName, arr);
    }
  }

  const getScope = (stu: Student): StudentExcelEnrollmentScope => {
    if (stu.class_group_id === params.activeClassGroupId) return "CURRENT_CLASS";
    if (stu.class_group_id) return "OTHER_CLASS";
    return "SCHOOL_MASTER";
  };

  return params.incomingList.map((inc, idx) => {
    const nisn = normalizeNisn(inc.nisn) || (inc.nisn?.trim() || "");
    const normNisnKey = normalizeNisn(inc.nisn);
    const normNisKey = (inc.nis ?? "").replace(/\s+/g, "").toLowerCase();
    const normName = normalizeText(inc.full_name);
    const assignedAttendanceNumber = params.skipAttendanceDiff ? idx + 1 : inc.attendance_number;

    let matched: Student | undefined;
    let matchKind: StudentExcelImportMatchKind = "NEW";

    if (normNisnKey && byNisn.has(normNisnKey)) {
      matched = byNisn.get(normNisnKey);
      matchKind = "MATCH_NISN";
    } else if (normNisKey && byNis.has(normNisKey)) {
      matched = byNis.get(normNisKey);
      matchKind = "MATCH_NIS";
    }

    if (matched) {
      const scope = getScope(matched);
      const { fieldDiffs, diffFields, onlyFillsEmpty } = collectStudentDiffs(matched, inc, {
        includeNisn: true,
        skipAttendanceDiff: params.skipAttendanceDiff,
      });
      const base = {
        rowKey: `imp_stu_${idx}`,
        incoming: inc,
        assignedAttendanceNumber,
        matchKind,
        enrollmentScope: scope,
        matchedStudent: matched,
        ambiguousCandidates: [] as Student[],
        fieldDiffs,
        hasConflictDiff: fieldDiffs.length > 0,
        onlyFillsEmpty,
        conflictNote: diffFields.join("; "),
      };
      return {
        ...base,
        decision: resolveStudentImportDefaultDecision(base, policy),
      };
    }

    const nameCandidates = byNameMulti.get(normName) ?? [];
    if (nameCandidates.length > 1) {
      return {
        rowKey: `imp_stu_${idx}`,
        incoming: inc,
        assignedAttendanceNumber,
        matchKind: "AMBIGUOUS",
        enrollmentScope: "NONE",
        matchedStudent: null,
        ambiguousCandidates: nameCandidates,
        fieldDiffs: [],
        hasConflictDiff: true,
        onlyFillsEmpty: false,
        conflictNote: `Terdapat ${nameCandidates.length} siswa bernama sama di aplikasi. Pilih pasangan manual atau impor sebagai siswa baru.`,
        decision: "skip",
      };
    }

    if (nameCandidates.length === 1) {
      const stu = nameCandidates[0];
      const stuNisn = normalizeNisn(stu.nisn) || (stu.nisn?.trim() || "");
      if (normNisnKey && stuNisn && normNisnKey !== stuNisn) {
        return {
          rowKey: `imp_stu_${idx}`,
          incoming: inc,
          assignedAttendanceNumber,
          matchKind: "AMBIGUOUS",
          enrollmentScope: "NONE",
          matchedStudent: null,
          ambiguousCandidates: [stu],
          fieldDiffs: [],
          hasConflictDiff: true,
          onlyFillsEmpty: false,
          conflictNote: `Nama sama, tetapi NISN berbeda (File: ${nisn} vs Aplikasi: ${stuNisn}).`,
          decision: "skip",
        };
      }
      const scope = getScope(stu);
      const { fieldDiffs, diffFields, onlyFillsEmpty } = collectStudentDiffs(stu, inc, {
        includeNisn: true,
        skipAttendanceDiff: params.skipAttendanceDiff,
      });
      const base = {
        rowKey: `imp_stu_${idx}`,
        incoming: inc,
        assignedAttendanceNumber,
        matchKind: "MATCH_NAME" as const,
        enrollmentScope: scope,
        matchedStudent: stu,
        ambiguousCandidates: [] as Student[],
        fieldDiffs,
        hasConflictDiff: fieldDiffs.length > 0,
        onlyFillsEmpty,
        conflictNote: diffFields.join("; "),
      };
      return {
        ...base,
        decision: resolveStudentImportDefaultDecision(base, policy),
      };
    }

    const fuzzyCandidates = params.existingStudents.filter(
      (s) => tokenSimilarity(s.full_name, inc.full_name) >= 0.65
    );
    if (fuzzyCandidates.length > 0) {
      return {
        rowKey: `imp_stu_${idx}`,
        incoming: inc,
        assignedAttendanceNumber,
        matchKind: "AMBIGUOUS",
        enrollmentScope: "NONE",
        matchedStudent: null,
        ambiguousCandidates: fuzzyCandidates,
        fieldDiffs: [],
        hasConflictDiff: true,
        onlyFillsEmpty: false,
        conflictNote: `Nama mirip dengan "${fuzzyCandidates[0].full_name}" (NISN berbeda/kosong). Konfirmasi manual.`,
        decision: "skip",
      };
    }

    return {
      rowKey: `imp_stu_${idx}`,
      incoming: inc,
      assignedAttendanceNumber,
      matchKind: "NEW",
      enrollmentScope: "NONE",
      matchedStudent: null,
      ambiguousCandidates: [],
      fieldDiffs: [],
      hasConflictDiff: false,
      onlyFillsEmpty: false,
      conflictNote: "Siswa baru, belum terdaftar di aplikasi.",
      decision: "import_new",
    };
  });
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
  eraporPredicateLabel: string;
  eraporTpStatuses: Record<number, "" | "T" | "R">;
  eraporTpSummary: string;
  eraporTpDetail: string;
  eraporHighestDescription: string;
  eraporLowestDescription: string;
  eraporDescription: string;
  wandroneScore: number | null;
  wandronePredicate: string;
  wandronePredicateLabel: string;
  wandroneTpStatuses: Record<number, "" | "T" | "R">;
  wandroneTpSummary: string;
  wandroneTpDetail: string;
  wandroneHighestDescription: string;
  wandroneLowestDescription: string;
  wandroneDescription: string;
  isManualDescription: boolean;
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

function summarizeTpCodes(
  map: Record<number, "" | "T" | "R">,
  tpColumns: ParsedEraporTpCol[]
): string {
  const tCodes: string[] = [];
  const rCodes: string[] = [];
  tpColumns.forEach((col, idx) => {
    const flag = map[col.colIndex];
    const label = col.tpCode?.trim() || `TP${idx + 1}`;
    if (flag === "T") tCodes.push(label);
    else if (flag === "R") rCodes.push(label);
  });
  const parts: string[] = [];
  if (tCodes.length > 0) parts.push(`T: ${tCodes.join(", ")}`);
  if (rCodes.length > 0) parts.push(`R: ${rCodes.join(", ")}`);
  return parts.join(" · ") || "-";
}

function splitManualDescription(text: string): { highest: string; lowest: string } {
  const cleaned = text.trim();
  if (!cleaned) return { highest: "", lowest: "" };
  const idx = cleaned.search(/\bPerlu\s+(?:peningkatan|bimbingan)\b/i);
  if (idx > 0) {
    return {
      highest: cleaned.slice(0, idx).trim(),
      lowest: cleaned.slice(idx).trim(),
    };
  }
  return { highest: cleaned, lowest: "" };
}

function resolveGradeDescriptions(
  gradeMatch: SubjectGradeRow | null,
  tpTextById: Map<string, string>,
  wanScore: number | null
): {
  highest: string;
  lowest: string;
  final: string;
  isManual: boolean;
} {
  if (!gradeMatch || wanScore === null) {
    return { highest: "", lowest: "", final: "", isManual: false };
  }
  const optIds =
    gradeMatch.optimal_tp_ids.length > 0
      ? gradeMatch.optimal_tp_ids
      : gradeMatch.highest_tp_id
      ? [gradeMatch.highest_tp_id]
      : [];
  const impIds =
    wanScore === 100
      ? []
      : gradeMatch.improvement_tp_ids.length > 0
      ? gradeMatch.improvement_tp_ids
      : gradeMatch.lowest_tp_id
      ? [gradeMatch.lowest_tp_id]
      : [];

  const optDescs = optIds.map((id) => tpTextById.get(id)).filter((x): x is string => Boolean(x));
  const impDescs = impIds.map((id) => tpTextById.get(id)).filter((x): x is string => Boolean(x));
  const computed = buildSplitDescriptions(optDescs, impDescs, wanScore);

  const rawHighest = (gradeMatch.highest_description || "").trim() || computed.highest || "";
  const rawLowest = (gradeMatch.lowest_description || "").trim() || computed.lowest || "";
  const combinedRaw = [rawHighest, rawLowest].filter(Boolean).join(" ").trim();
  const storedFinal = (gradeMatch.final_description || "").trim();
  const storedAuto = (gradeMatch.auto_description || "").trim();
  const isManual = Boolean(gradeMatch.is_manual_override);

  if (isManual && storedFinal) {
    if (storedFinal !== combinedRaw) {
      const manualSplit = splitManualDescription(storedFinal);
      return {
        highest: manualSplit.highest,
        lowest: manualSplit.lowest,
        final: storedFinal,
        isManual: true,
      };
    }
    return {
      highest: rawHighest,
      lowest: rawLowest,
      final: storedFinal,
      isManual: true,
    };
  }

  const finalDesc = storedFinal || combinedRaw || storedAuto;
  return {
    highest: rawHighest,
    lowest: rawLowest,
    final: finalDesc,
    isManual,
  };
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

  const tpTextById = new Map(params.tps.map((t) => [t.id, t.description]));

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
    const uniqueNameMatch = nameList.length === 1 ? nameList[0] : null;
    const uniqueNameNisn = uniqueNameMatch ? normalizeNisn(uniqueNameMatch.nisn) : "";
    const gradeMatch =
      (stNisnKey && byNisn.get(stNisnKey)) ||
      (uniqueNameMatch && (!stNisnKey || !uniqueNameNisn || stNisnKey === uniqueNameNisn)
        ? uniqueNameMatch
        : null);
    if (filled.matchedBy !== "TIDAK_COCOK") matchedCount++;

    const eraporScore = st.existingScore;
    const wanScore = filled.score;
    const eraporTpSum = summarizeTpMap(st.existingTpStatuses);
    const eraporTpDetail = summarizeTpCodes(st.existingTpStatuses, params.parsed.tpColumns);
    const wanTpSum = summarizeTpMap(filled.tpStatuses);
    const eraporPredicateLabel = computePredicateDescriptor(eraporScore);
    const eraporHighestDescription = (st.existingHighestDescription || "").trim();
    const eraporLowestDescription = (st.existingLowestDescription || "").trim();
    const eraporDescription =
      (st.existingDescription || "").trim() ||
      [eraporHighestDescription, eraporLowestDescription].filter(Boolean).join(" ").trim();

    const wanPredicate =
      (gradeMatch?.predicate || "").trim() || computeGradePredicate(wanScore) || "";
    const wanPredicateLabel = computePredicateDescriptor(wanScore);
    const wanTpDetail = summarizeTpCodes(filled.tpStatuses, params.parsed.tpColumns);
    const resolvedDesc = resolveGradeDescriptions(gradeMatch, tpTextById, wanScore);

    const commonMeta = {
      rowIndex: st.rowIndex,
      no: st.no,
      nisn: st.nisn,
      studentName: st.studentName,
      matchedBy: filled.matchedBy,
      studentEnrollmentId: gradeMatch?.student_enrollment_id ?? null,
      eraporScore,
      eraporPredicateLabel,
      eraporTpStatuses: st.existingTpStatuses,
      eraporTpSummary: eraporTpSum,
      eraporTpDetail,
      eraporHighestDescription,
      eraporLowestDescription,
      eraporDescription,
      wandroneScore: wanScore,
      wandronePredicate: wanPredicate,
      wandronePredicateLabel: wanPredicateLabel,
      wandroneTpStatuses: filled.tpStatuses,
      wandroneTpSummary: wanTpSum,
      wandroneTpDetail: wanTpDetail,
      wandroneHighestDescription: resolvedDesc.highest,
      wandroneLowestDescription: resolvedDesc.lowest,
      wandroneDescription: resolvedDesc.final,
      isManualDescription: resolvedDesc.isManual,
      validStatus: filled.validStatus,
    };

    if (filled.matchedBy === "TIDAK_COCOK") {
      blocked++;
      return {
        ...commonMeta,
        studentEnrollmentId: null,
        category: "BLOCKED",
        reason: "Siswa tidak ditemukan di kelas aktif E-Raport WanDrone.",
        choice: "keep_erapor",
      };
    }

    if (wanScore === null) {
      if (mode === "audit" && eraporScore === null) {
        same++;
        return {
          ...commonMeta,
          category: "SAME",
          reason: "Nilai di E-Raport WanDrone & E-Raport Dapodik sama-sama kosong.",
          choice: "keep_erapor",
        };
      }
      blocked++;
      return {
        ...commonMeta,
        category: "BLOCKED",
        reason:
          eraporScore === null
            ? "Nilai di E-Raport WanDrone & E-Raport Dapodik sama-sama kosong."
            : "Nilai di E-Raport WanDrone masih kosong.",
        choice: "keep_erapor",
      };
    }

    if (filled.validStatus !== "Valid" && mode === "push_excel") {
      blocked++;
      return {
        ...commonMeta,
        category: "BLOCKED",
        reason:
          "Status T/R di E-Raport WanDrone belum valid aturan E-Raport Dapodik (nilai <100 wajib minimal 1 R).",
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
        ...commonMeta,
        trWarning,
        category: "READY_NEW",
        reason: trWarning
          ? "Nilai di E-Raport Dapodik masih kosong, siap diisi beserta deskripsi (dengan catatan T/R)."
          : "Nilai di E-Raport Dapodik masih kosong, siap diisi beserta deskripsi & keterangan.",
        choice: "overwrite_erapor",
      };
    }

    const sameScore = eraporScore === wanScore;
    const sameTp = tpMapsEqual(st.existingTpStatuses, filled.tpStatuses, colIndices);
    const hasComparableEraporDesc = Boolean(eraporDescription && resolvedDesc.final);
    const sameDesc =
      !hasComparableEraporDesc ||
      normalizeText(eraporDescription) === normalizeText(resolvedDesc.final);

    if (sameScore && sameTp && sameDesc) {
      same++;
      return {
        ...commonMeta,
        category: "SAME",
        reason: "Nilai, T/R & keterangan sudah sama persis.",
        choice: "keep_erapor",
      };
    }

    conflict++;
    if (trWarning) trWarningCount++;
    return {
      ...commonMeta,
      trWarning,
      category: "CONFLICT",
      reason: !sameScore
        ? `Nilai berbeda (E-Raport Dapodik: ${eraporScore} vs E-Raport WanDrone: ${wanScore}).`
        : !sameTp
        ? `Penanda TP T/R berbeda (E-Raport Dapodik: ${eraporTpSum} vs E-Raport WanDrone: ${wanTpSum}).`
        : "Deskripsi capaian berbeda antara E-Raport Dapodik dan E-Raport WanDrone.",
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

export interface EraporExistingTpItem {
  idKomp?: string;
  tingkat?: string;
  fase?: string;
  semester?: number;
  text: string;
  status?: string;
}

export type PushTpRowAction = "KEEP" | "EDIT_IN_PLACE" | "ADD_NEW";
export type PushTpOrphanAction = "KEEP" | "DEACTIVATE" | "DELETE";

export interface PushTpDiffRow {
  tpId: string;
  tpCode: string;
  semester: number;
  condensedText: string;
  originalLength: number;
  category: "READY_NEW" | "SAME" | "CONFLICT";
  existingEraporMatch: string | null;
  targetEraporIdKomp?: string | null;
  targetEraporMeta?: {
    tingkat?: string;
    fase?: string;
    semester?: number;
    status?: string;
  } | null;
  similarityScore?: number;
  action: PushTpRowAction;
  includeInPush: boolean;
}

export interface PushTpOrphanRow {
  key: string;
  idKomp: string;
  tingkat: string;
  fase: string;
  semester?: number;
  text: string;
  status: string;
  action: PushTpOrphanAction;
}

export function analyzePushTpPlan(
  eraporItems: EraporExistingTpItem[],
  wandroneTps: TujuanPembelajaran[]
): { rows: PushTpDiffRow[]; orphans: PushTpOrphanRow[] } {
  const pool = eraporItems.map((item, idx) => ({
    idx,
    key: item.idKomp ? `id:${item.idKomp}` : `idx:${idx}`,
    idKomp: (item.idKomp || "").trim(),
    tingkat: item.tingkat || "",
    fase: item.fase || "",
    semester: item.semester,
    raw: item.text,
    norm: normalizeText(item.text),
    status: item.status || "Aktif",
  }));
  const claimedPoolIdx = new Set<number>();
  const rows: PushTpDiffRow[] = new Array(wandroneTps.length);

  // Pass 1: Pasangkan TP yang teksnya sudah identik terlebih dahulu
  wandroneTps.forEach((tp, wIdx) => {
    const condensed = condenseForEraporTp(tp.description);
    const norm = normalizeText(condensed);
    const exact = pool.find(
      (e) =>
        !claimedPoolIdx.has(e.idx) &&
        e.norm === norm &&
        (!e.semester || !tp.target_semester || e.semester === tp.target_semester)
    ) || pool.find((e) => !claimedPoolIdx.has(e.idx) && e.norm === norm);

    if (exact) {
      claimedPoolIdx.add(exact.idx);
      rows[wIdx] = {
        tpId: tp.id,
        tpCode: tp.tp_code,
        semester: tp.target_semester,
        condensedText: condensed,
        originalLength: tp.description.trim().length,
        category: "SAME",
        existingEraporMatch: exact.raw,
        targetEraporIdKomp: exact.idKomp || null,
        targetEraporMeta: {
          tingkat: exact.tingkat,
          fase: exact.fase,
          semester: exact.semester,
          status: exact.status,
        },
        similarityScore: 1,
        action: "KEEP",
        includeInPush: false,
      };
    }
  });

  // Pass 2: Pasangkan TP revisi/mirip ke item e-Rapor tersisa berdasarkan kemiripan tertinggi
  wandroneTps.forEach((tp, wIdx) => {
    if (rows[wIdx]) return;
    const condensed = condenseForEraporTp(tp.description);
    let best: (typeof pool)[number] | null = null;
    let bestScore = 0;

    for (const e of pool) {
      if (claimedPoolIdx.has(e.idx)) continue;
      let sc = tokenSimilarity(e.raw, condensed);
      if (e.semester && tp.target_semester && e.semester !== tp.target_semester) {
        sc *= 0.85;
      }
      if (sc > bestScore) {
        bestScore = sc;
        best = e;
      }
    }

    if (best && bestScore >= 0.55) {
      claimedPoolIdx.add(best.idx);
      const canEditInPlace = Boolean(best.idKomp);
      rows[wIdx] = {
        tpId: tp.id,
        tpCode: tp.tp_code,
        semester: tp.target_semester,
        condensedText: condensed,
        originalLength: tp.description.trim().length,
        category: "CONFLICT",
        existingEraporMatch: best.raw,
        targetEraporIdKomp: best.idKomp || null,
        targetEraporMeta: {
          tingkat: best.tingkat,
          fase: best.fase,
          semester: best.semester,
          status: best.status,
        },
        similarityScore: bestScore,
        action: canEditInPlace ? "EDIT_IN_PLACE" : "KEEP",
        includeInPush: canEditInPlace,
      };
      return;
    }

    rows[wIdx] = {
      tpId: tp.id,
      tpCode: tp.tp_code,
      semester: tp.target_semester,
      condensedText: condensed,
      originalLength: tp.description.trim().length,
      category: "READY_NEW",
      existingEraporMatch: null,
      targetEraporIdKomp: null,
      targetEraporMeta: null,
      similarityScore: 0,
      action: "ADD_NEW",
      includeInPush: true,
    };
  });

  const orphans: PushTpOrphanRow[] = pool
    .filter((e) => !claimedPoolIdx.has(e.idx))
    .map((e) => ({
      key: e.key,
      idKomp: e.idKomp,
      tingkat: e.tingkat,
      fase: e.fase,
      semester: e.semester,
      text: e.raw,
      status: e.status,
      action: "KEEP",
    }));

  return { rows, orphans };
}

export function analyzePushTps(
  eraporExistingTexts: string[],
  wandroneTps: TujuanPembelajaran[]
): PushTpDiffRow[] {
  const { rows } = analyzePushTpPlan(
    eraporExistingTexts.map((text) => ({ text })),
    wandroneTps
  );
  return rows.map((r) =>
    r.category === "CONFLICT" && !r.targetEraporIdKomp
      ? { ...r, action: "KEEP", includeInPush: false }
      : r
  );
}

// ============================================================================
// SUBJECT TEMPLATE MISMATCH GUARD & T/R FLAG REVERSE MAPPING
// ============================================================================

const CORE_SUBJECT_KEYWORDS: { key: string; label: string; regex: RegExp }[] = [
  { key: "PAK", label: "Pendidikan Agama Kristen", regex: /\bkristen\b|\bprotestan\b|\b100021070\b/i },
  { key: "PAKAT", label: "Pendidikan Agama Katolik", regex: /\bkatolik\b|\bpakat\b|\b100031070\b/i },
  { key: "PAH", label: "Pendidikan Agama Hindu", regex: /\bhindu\b|\bpah\b|\b100041070\b/i },
  { key: "PAB", label: "Pendidikan Agama Buddha", regex: /\bbuddha?\b|\bpab\b|\b100051070\b/i },
  { key: "PAKH", label: "Pendidikan Agama Khonghucu", regex: /\bkh?onghucu\b|\bpakh\b|\b100061070\b/i },
  { key: "PAI", label: "Pendidikan Agama Islam", regex: /agama\s+islam|\bislam\b|\bpai\b|\bpabp\b|\bpendidikan\s+agama\b|\b100011070\b/i },
  { key: "PPKN", label: "Pendidikan Pancasila", regex: /\bpancasila\b|\bppkn\b|\bpkn\b|\b200010000\b/i },
  { key: "BIND", label: "Bahasa Indonesia", regex: /\bbahasa\s+indonesia\b|\bb\.?\s*indo\b|\bbind\b|\b300110000\b/i },
  { key: "BING", label: "Bahasa Inggris", regex: /\bbahasa\s+inggris\b|\bb\.?\s*ing\b|\bbing\b|\b300210000\b/i },
  { key: "MTK", label: "Matematika", regex: /\bmatematika\b|\bmtk\b|\b401000000\b/i },
  { key: "IPAS", label: "IPAS", regex: /\bipas\b|alam\s+dan\s+sosial|\b401900000\b/i },
  { key: "PJOK", label: "PJOK", regex: /\bpjok\b|\bpenjas\w*\b|jasmani|olahraga|\b500010000\b/i },
  { key: "SBD_MUSIK", label: "Seni Musik", regex: /\bseni\s+musik\b|\bsbd_musik\b|\b843020200\b/i },
  { key: "SBD_RUPA", label: "Seni Rupa", regex: /\bseni\s+rupa\b|\bsbd_rupa\b|\b843020100\b/i },
  { key: "SBD_TARI", label: "Seni Tari", regex: /\bseni\s+tari\b|\bsbd_tari\b|\b843020300\b/i },
  { key: "SBD_TEATER", label: "Seni Teater", regex: /\bseni\s+teater\b|\bsbd_teater\b|\b843020400\b/i },
  { key: "SBD", label: "Seni dan Budaya", regex: /\bseni\b|\bsbdp\b|\bsbd\b/i },
  { key: "KKA", label: "Koding dan Kecerdasan Artifisial", regex: /\bkoding\b|kecerdasan\s+artifisial|\bkka\b/i },
  { key: "MULOK", label: "Muatan Lokal", regex: /\bmuatan\s+lokal\b|\bmulok\b|\bbahasa\s+(?:jawa|sunda|bali|daerah|madura|minang|batak|bugis|banjar)\b/i },
  { key: "PBP", label: "Pembelajaran Berbasis Projek", regex: /berbasis\s+projek|\bpbp\b|\b200040000\b/i },
];

export function isCompatibleSubjectKeys(keyA: string, keyB: string): boolean {
  if (keyA === keyB) return true;
  // Mapel generik SBD ("Seni dan Budaya") boleh cocok dengan salah satu cabang seni spesifik (Rupa/Musik/Tari/Teater)
  if (keyA === "SBD" && keyB.startsWith("SBD_")) return true;
  if (keyB === "SBD" && keyA.startsWith("SBD_")) return true;
  return false;
}

export function inferCoreSubjectKey(text: string): string | null {
  return CORE_SUBJECT_KEYWORDS.find((c) => c.regex.test(text))?.key ?? null;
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
        reason: `DIBLOKIR: Template di Tab E-Raport Dapodik adalah kode mapel ${tplCode} ("${
          parsed.title || "Template Lain"
        }"), sedangkan Anda memilih ${subject.name} (kode ${subjCode}). Pastikan Anda membuka halaman Import Nilai ${subject.name} di Tab E-Raport Dapodik.`,
      };
    }
  }

  if (tplCore && subjCore && !isCompatibleSubjectKeys(tplCore.key, subjCore.key)) {
    return {
      ok: false,
      reason: `DIBLOKIR: Template di Tab E-Raport Dapodik terbaca untuk "${tplCore.label}", bukan "${subject.name}". Buka halaman ${subject.name} di Tab E-Raport Dapodik terlebih dahulu.`,
    };
  }
  if (tplCore && !subjCore) {
    return {
      ok: false,
      reason: `DIBLOKIR: Template di Tab E-Raport Dapodik milik "${tplCore.label}", sedangkan Anda memilih "${subject.name}". Pastikan memilih mapel yang sama.`,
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
      reason: `DIBLOKIR: Halaman/tabel TP yang terbaca dari E-Raport Dapodik milik "${detectedCore.label}", bukan "${subject.name}". Pastikan sub-menu atau filter "${subject.name}" tersedia di E-Raport Dapodik lalu klik Pindai Ulang.`,
    };
  }
  if (detectedCore && !subjCore) {
    return {
      ok: false,
      detectedLabel: detectedCore.label,
      reason: `DIBLOKIR: Halaman/tabel TP milik "${detectedCore.label}", bukan "${subject.name}".`,
    };
  }

  const subjDap = (inferDapodikSubjectCode(subject) || "").replace(/[^0-9]/g, "");
  if (subjDap.length >= 7 && subjDap.length <= 10) {
    const explicitCodes: string[] = [];
    const codeReList = [
      /import_tujuan\s*\(\s*['"]?(\d{6,10})['"]?/gi,
      /mapel[_-]?(?:id|kode)\s*[=:/]\s*['"]?(\d{6,10})['"]?/gi,
      /(?:f_tp|f_nilai|format_tp|format_nilai)[_/-](\d{7,10})\b/gi,
      /\b(\d{9})\b/g,
    ];
    for (const re of codeReList) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(contextText)) !== null) {
        if (m[1] && !explicitCodes.includes(m[1])) {
          explicitCodes.push(m[1]);
        }
      }
    }
    if (explicitCodes.length > 0 && !explicitCodes.includes(subjDap)) {
      const isCompatSbd =
        (subjCore?.key === "SBD" || subjCore?.key?.startsWith("SBD_")) &&
        subjDap.startsWith("843020") &&
        explicitCodes.some((c) => c.startsWith("843020"));
      if (!isCompatSbd) {
        return {
          ok: false,
          detectedLabel: `Kode Mapel ${explicitCodes[0]}`,
          reason: `DIBLOKIR: Konteks yang terbaca dari E-Raport Dapodik merujuk kode mapel ${explicitCodes[0]}, bukan "${subject.name}" (${subjDap}).`,
        };
      }
    }
  }

  return { ok: true };
}

export function isUploadFormMatchingSubject(
  form: Pick<EraporDiscoveredForm, "action" | "contextText" | "hiddenFields" | "triggerOnclick">,
  subject: Subject | null
): boolean {
  if (!subject) return true;
  const hiddenStr = Object.entries(form.hiddenFields || {})
    .filter(([k]) => !/csrf|token/i.test(k))
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  const haystack = `${stripOriginFromUrl(form.action)} ${form.triggerOnclick || ""} ${hiddenStr} ${
    form.contextText || ""
  }`;
  return checkTpSubjectContextMatch(haystack, subject).ok;
}

const GENERIC_TP_COL_LABEL_RE = /^(?:tp[\s._-]*\d+|tujuan\s+pembelajaran\s*\d*)(?:\s*\(|$)/i;

/** Memetakan setiap kolom TP e-Rapor ke TP WanDrone (UUID -> teks persis/kondensasi -> kemiripan token -> kode/urutan). */
export function mapEraporTpColumnsToWandroneTps(
  tpColumns: ParsedEraporTpCol[],
  wandroneTps: TujuanPembelajaran[]
): Map<number, TujuanPembelajaran> {
  const result = new Map<number, TujuanPembelajaran>();
  if (tpColumns.length === 0 || wandroneTps.length === 0) return result;

  const byId = new Map(wandroneTps.map((t) => [t.id, t]));
  const usedIds = new Set<string>();

  // 1. Prioritas UUID persis, lalu teks normalisasi / kondensasi persis, lalu kecocokan token
  tpColumns.forEach((col) => {
    if (col.tpUuid && byId.has(col.tpUuid)) {
      const hit = byId.get(col.tpUuid)!;
      result.set(col.colIndex, hit);
      usedIds.add(hit.id);
      return;
    }
    const colNorm = normalizeText(col.tpText);
    const colCondNorm = normalizeText(condenseForEraporTp(col.tpText || ""));
    const isGeneric = !colNorm || GENERIC_TP_COL_LABEL_RE.test((col.tpText || "").trim());

    if (!isGeneric) {
      const exactText = wandroneTps.find((tp) => {
        if (usedIds.has(tp.id)) return false;
        const tpNorm = normalizeText(tp.description);
        const tpCond = normalizeText(condenseForEraporTp(tp.description));
        return (
          (colNorm && (tpNorm === colNorm || tpCond === colNorm)) ||
          (colCondNorm && (tpCond === colCondNorm || tpNorm === colCondNorm)) ||
          (colNorm.length >= 14 && tpNorm.length >= 14 && (tpNorm.includes(colNorm) || colNorm.includes(tpNorm)))
        );
      });
      if (exactText) {
        result.set(col.colIndex, exactText);
        usedIds.add(exactText.id);
        return;
      }

      let bestTp: TujuanPembelajaran | null = null;
      let bestSim = 0.25;
      for (const tp of wandroneTps) {
        if (usedIds.has(tp.id)) continue;
        const sim = Math.max(
          tokenSimilarity(col.tpText, tp.description),
          tokenSimilarity(condenseForEraporTp(col.tpText), condenseForEraporTp(tp.description))
        );
        if (sim > bestSim) {
          bestSim = sim;
          bestTp = tp;
        }
      }
      if (bestTp) {
        result.set(col.colIndex, bestTp);
        usedIds.add(bestTp.id);
      }
    }
  });

  // 2. Fallback kode TP atau posisi sejajar (bila label web generic "TP 1" atau redaksi TP diedit total)
  tpColumns.forEach((col, colIdx) => {
    if (result.has(col.colIndex)) return;
    const colCodeNorm = normalizeText(col.tpCode);
    if (colCodeNorm) {
      const byCode = wandroneTps.find(
        (tp) => !usedIds.has(tp.id) && normalizeText(tp.tp_code) === colCodeNorm
      );
      if (byCode) {
        result.set(col.colIndex, byCode);
        usedIds.add(byCode.id);
        return;
      }
    }
    const isGeneric = !col.tpText || GENERIC_TP_COL_LABEL_RE.test(col.tpText.trim());
    const posCandidate = wandroneTps[colIdx];
    if (posCandidate && !usedIds.has(posCandidate.id) && (isGeneric || tpColumns.length === wandroneTps.length)) {
      result.set(col.colIndex, posCandidate);
      usedIds.add(posCandidate.id);
    }
  });

  return result;
}

export function mapEraporTpFlagsToWandroneIds(
  eraporTpStatuses: Record<number, "" | "T" | "R">,
  tpColumns: ParsedEraporTpCol[],
  wandroneTps: TujuanPembelajaran[]
): { optimalTpIds: string[]; improvementTpIds: string[] } {
  const optimalTpIds: string[] = [];
  const improvementTpIds: string[] = [];
  const colToTp = mapEraporTpColumnsToWandroneTps(tpColumns, wandroneTps);

  for (const col of tpColumns) {
    const flag = eraporTpStatuses[col.colIndex];
    if (flag !== "T" && flag !== "R") continue;
    const matchedTp = colToTp.get(col.colIndex);
    if (!matchedTp) continue;
    if (flag === "T" && !optimalTpIds.includes(matchedTp.id)) {
      optimalTpIds.push(matchedTp.id);
    } else if (flag === "R" && !improvementTpIds.includes(matchedTp.id)) {
      improvementTpIds.push(matchedTp.id);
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
  const a = installedVersion.split(".").map((n) => parseInt(n, 10) || 0);
  const b = requiredVersion.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va < vb) return true;
    if (va > vb) return false;
  }
  return false;
}

/**
 * Mengembalikan true jika versi ekstensi yang terpasang berbeda dari versi yang diwajibkan web
 * (baik lebih lama maupun berbeda skema versi), sehingga user diminta menyamakan versi.
 */
export function isExtensionVersionMismatch(
  installedVersion: string | undefined,
  requiredVersion: string
): boolean {
  if (!installedVersion) return true;
  const a = installedVersion.split(".").map((n) => parseInt(n, 10) || 0);
  const b = requiredVersion.split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return true;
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

/**
 * Memastikan form upload hanya dipakai untuk jenis modul sinkronisasi yang sesuai
 * sehingga tidak pernah salah sasaran ke form atau kolom modul lain.
 */
export function isUploadFormMatchingKind(
  form: Pick<EraporDiscoveredForm, "action" | "hasFileInput" | "contextText">,
  kind: "tp" | "nilai" | "ekskul",
  pageUrl = ""
): boolean {
  if (!form.hasFileInput) return false;
  const actionAndUrl = `${stripOriginFromUrl(form.action)} ${stripOriginFromUrl(pageUrl)}`.toLowerCase();
  const hay = `${actionAndUrl} ${(form.contextText || "").toLowerCase()}`;

  if (kind === "tp") {
    if (/f_nilai|f_ekskul|ekskul|absen|kehadiran/.test(actionAndUrl)) return false;
    if (/(?:\btp\b|f_tp|tujuan)/.test(actionAndUrl) && !/nilai/.test(actionAndUrl)) return true;
    if (/f_nilai|f_ekskul|ekskul|absen|kehadiran/.test(hay)) return false;
    if (/nilai/.test(hay) && !/\btp\b|f_tp|tujuan/.test(hay)) return false;
    return true;
  }
  if (kind === "nilai") {
    if (/f_tp|f_ekskul|ekskul|absen|kehadiran/.test(actionAndUrl)) return false;
    if (/(?:nilai|f_nilai)/.test(actionAndUrl) && !/(?:\btp\b|tujuan|ekskul)/.test(actionAndUrl)) return true;
    if (/f_tp|f_ekskul|ekskul|absen|kehadiran/.test(hay)) return false;
    if (/(?:\btp\b|tujuan)/.test(hay) && !/nilai|f_nilai/.test(hay)) return false;
    return true;
  }
  if (/f_tp|absen|kehadiran/.test(actionAndUrl)) return false;
  if (/ekskul/.test(actionAndUrl) && !/f_tp|absen|kehadiran/.test(actionAndUrl)) return true;
  if (/f_tp|absen|kehadiran/.test(hay)) return false;
  if (/f_nilai/.test(hay) && !/ekskul/.test(hay)) return false;
  if (/(?:nilai|\btp\b|tujuan)/.test(hay) && !/ekskul/.test(hay)) return false;
  return true;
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
      if (!isUploadFormMatchingKind(f, kind, page.url)) continue;
      const hiddenStr = Object.entries(f.hiddenFields || {})
        .filter(([k]) => !/csrf|token/i.test(k))
        .map(([k, v]) => `${k}=${v}`)
        .join(" ");
      const formSpecificHay = `${stripOriginFromUrl(f.action)} ${f.triggerOnclick || ""} ${hiddenStr} ${
        f.contextText || ""
      }`;
      const hay = `${formSpecificHay} ${stripOriginFromUrl(page.url)} ${page.title}`;
      if (subject && kind !== "ekskul") {
        // Cek kecocokan mapel pada form/action terlebih dahulu; jika form bersifat umum, cek URL halaman
        const subjectCheckText = formSpecificHay.trim() ? `${formSpecificHay} ${stripOriginFromUrl(page.url)}` : hay;
        if (!checkTpSubjectContextMatch(subjectCheckText, subject).ok) continue;
      }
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
  scope?: "both" | "all" | "attendance_only" | "note_only";
}): PushAttendanceDiffRow[] {
  const scope = params.scope ?? "both";
  if (params.eraporRows.length > 0 && !isValidAttendanceTableHeaders(params.eraporHeaders)) {
    throw new Error(
      "Tabel yang terbaca bukan tabel Kehadiran/Catatan Wali Kelas E-Raport Dapodik (kemungkinan tab masih di halaman Dashboard/menu lain). Buka menu Kehadiran / Catatan Wali Kelas di Tab E-Raport Dapodik lalu klik Pindai Ulang."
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
  const studentsByName = new Map<string, Student[]>();
  for (const s of params.students) {
    if (s.enrollment_id) studentByEnrId.set(s.enrollment_id, s);
    const key = normalizeText(s.full_name);
    if (key) {
      const list = studentsByName.get(key) ?? [];
      list.push(s);
      studentsByName.set(key, list);
    }
  }

  return params.wandroneRows.map((wr, idx) => {
    const nameMatches = studentsByName.get(normalizeText(wr.student_name)) ?? [];
    const stu =
      studentByEnrId.get(wr.student_enrollment_id) ??
      (nameMatches.length === 1 ? nameMatches[0] : undefined);
    const nisn = normalizeNisn(stu?.nisn) || (stu?.nisn?.trim() || "");
    const resolvedNameCol = nameCol;

    // 2-pass matching: NISN lebih dulu di seluruh baris; nama hanya jika unik & tidak ada konflik NISN
    let eRow: string[] | undefined;
    if (nisn && nisnCol >= 0) {
      eRow = params.eraporRows.find((r) => {
        const cellNisn = normalizeNisn(r[nisnCol]);
        return Boolean(cellNisn && cellNisn === nisn);
      });
    }
    if (!eRow && resolvedNameCol >= 0) {
      const targetNorm = normalizeText(wr.student_name);
      const candidates = params.eraporRows.filter((r) => {
        const rName = normalizeText(r[resolvedNameCol]);
        if (!rName || rName !== targetNorm) return false;
        if (nisn && nisnCol >= 0) {
          const cellNisn = normalizeNisn(r[nisnCol]);
          if (cellNisn && cellNisn !== nisn) return false;
        }
        return true;
      });
      if (candidates.length === 1) eRow = candidates[0];
    }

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
        reason: "Siswa tidak ditemukan pada tabel absensi Tab E-Raport Dapodik.",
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
            ? "Tabel absensi E-Raport Dapodik belum terbaca/dinamis — siap diisi saat eksekusi."
            : "Data absensi/catatan E-Raport Dapodik masih kosong — siap diisi.",
        choice: "overwrite_erapor",
      };
    }

    const checkAttendance = scope !== "note_only";
    const checkNote = scope !== "attendance_only";
    const sameCounts =
      !checkAttendance ||
      ((eSick ?? 0) === wr.sick_days &&
        (eIzin ?? 0) === wr.permission_days &&
        (eAlpa ?? 0) === wr.absent_days);
    // Perbaikan bug kritis: gunakan noteCol < 0 (bukan !noteCol yang bernilai false saat -1!)
    const sameNote = !checkNote || noteCol < 0 || normalizeText(eNote) === normalizeText(wNote);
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
        ? `Kehadiran berbeda (E-Raport Dapodik S/I/A: ${eSick ?? 0}/${eIzin ?? 0}/${eAlpa ?? 0} vs E-Raport WanDrone: ${wr.sick_days}/${wr.permission_days}/${wr.absent_days}).`
        : "Catatan wali kelas di E-Raport Dapodik berbeda dengan E-Raport WanDrone.",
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
  fixKind?:
    | "pull_siswa"
    | "push_tp"
    | "push_nilai"
    | "pull_nilai"
    | "push_ekskul"
    | "pull_ekskul"
    | "push_kokurikuler"
    | "pull_kokurikuler"
    | "push_absensi"
    | "pull_absensi"
    | "pull_kelengkapan";
  subjectId?: string;
}

export interface SyncAuditSection {
  key: "siswa" | "tp" | "nilai" | "ekskul" | "kokurikuler" | "absensi" | "kelengkapan";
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

export interface PostWriteExpectedItem {
  key: string;
  studentName: string;
  nisn?: string | null;
  expectedValue: string;
}

export interface PostWriteDiffEntry {
  studentName: string;
  nisn: string;
  expected: string;
  actual: string;
}

export interface PostWriteVerificationResult {
  checkedCount: number;
  verifiedCount: number;
  mismatchCount: number;
  missingCount: number;
  diffs: PostWriteDiffEntry[];
  passed: boolean;
}

/**
 * Verifikasi read-back pasca-push: membandingkan nilai yang seharusnya terkirim
 * terhadap baris tabel aktual yang dibaca ulang dari e-Rapor Dapodik.
 */
export function verifyPostWriteDiff(
  expectedItems: PostWriteExpectedItem[],
  actualByNisn: Map<string, string>,
  actualByName: Map<string, string>
): PostWriteVerificationResult {
  const diffs: PostWriteDiffEntry[] = [];
  let verifiedCount = 0;
  let mismatchCount = 0;
  let missingCount = 0;

  for (const item of expectedItems) {
    const nNisn = normalizeNisn(item.nisn);
    const nName = normalizeText(item.studentName);
    const actualRaw =
      (nNisn && actualByNisn.has(nNisn) ? actualByNisn.get(nNisn) : undefined) ??
      (nName && actualByName.has(nName) ? actualByName.get(nName) : undefined);

    if (actualRaw === undefined) {
      missingCount++;
      diffs.push({
        studentName: item.studentName,
        nisn: item.nisn || "",
        expected: item.expectedValue,
        actual: "(tidak ditemukan saat baca ulang)",
      });
      continue;
    }

    if (normalizeText(actualRaw) === normalizeText(item.expectedValue)) {
      verifiedCount++;
    } else {
      mismatchCount++;
      diffs.push({
        studentName: item.studentName,
        nisn: item.nisn || "",
        expected: item.expectedValue,
        actual: actualRaw,
      });
    }
  }

  return {
    checkedCount: expectedItems.length,
    verifiedCount,
    mismatchCount,
    missingCount,
    diffs,
    passed: mismatchCount === 0 && missingCount === 0,
  };
}
