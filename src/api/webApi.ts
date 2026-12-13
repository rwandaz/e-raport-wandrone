import type {
  AcademicYear,
  AdminUsageStats,
  AdminUserRecord,
  AssessmentCategory,
  AssessmentColumn,
  AttendanceAndNoteRow,
  BukuIndukRecord,
  CapaianPembelajaran,
  ClassGroup,
  ClassRecapRow,
  DashboardStats,
  EducationLevel,
  ExcelImportResult,
  ExcelImportUpdateDetail,
  Extracurricular,
  FeatureKey,
  GeneratedTpPreview,
  GradeImportPreviewData,
  GradeImportPreviewRow,
  GradeLevel,
  GradeWeightConfig,
  GradebookData,
  GradebookImportPreviewData,
  GradebookImportPreviewRow,
  GradebookImportScoreDiff,
  GradebookStudentRow,
  P5AssessmentRow,
  P5Dimension,
  P5Project,
  PeriodType,
  School,
  SelfAccountProfile,
  Student,
  StudentExtracurricularRow,
  StudentReportCard,
  Subject,
  SubjectGradeRow,
  TpImportPreviewData,
  TpImportPreviewRow,
  TujuanPembelajaran,
  UserSession,
} from "../types";
import {
  buildSplitDescriptions,
  computeGradebookRow,
  computeGradebookStats,
  computePredicateDescriptor,
  createDefaultGradeWeightConfig,
  formatTpForSentence,
} from "../utils/gradeProcessing";
import {
  buildEraporTpExcel,
  cellText,
  DAPODIK_SD_SUBJECT_DEFAULTS,
  getDapodikSubjectRank,
  inferDapodikSubjectCode,
  normalizeNisn,
  normalizeStudentName,
  parseEraporNilaiTemplate,
  parseStudentsExcelWithMeta,
  parseTpsFromEraporExcel,
  sanitizeExcelText,
  sortSubjectsDapodikOrder,
  subjectMatchesStudentReligion,
  type ParsedStudentsExcelResult,
} from "../utils/eraporSdBridge";
import { formatDateShortId } from "../utils/dateFormat";
import {
  buildBukuNilaiExcelFileName,
  buildDataSiswaExcelFileName,
  buildEraporTpExcelFileName,
  buildLegerExcelFileName,
  buildRekapEkskulExcelFileName,
  buildRekapKehadiranExcelFileName,
  buildRekapKokurikulerExcelFileName,
  buildTemplateNilaiExcelFileName,
  buildTemplateSiswaExcelFileName,
} from "../utils/downloadFilename";
import {
  buildAttendanceAndNotesExcel,
  buildEkskulRecapExcel,
  buildKokurikulerRecapExcel,
} from "../utils/eraporZipExport";
import { setSyncHistoryScope } from "../utils/eraporSyncHistory";
import { normalizeEnabledFeatures } from "../utils/featureFlags";
import { resolveSchoolReportPlace } from "../utils/textFormat";
import {
  checkTemplateSubjectMatch,
  mapEraporTpFlagsToWandroneIds,
  type StudentExcelImportRow,
} from "../utils/eraporSyncProtections";
import { formatSubjectShortLabel, toTitleCase } from "../utils/textFormat";
import { generateTpPreviewFromCp } from "../utils/tpGenerator";
import { clearLocalSupabaseSession, getSupabase, hasSupabaseEnv } from "./supabaseClient";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

function customCpStorageKey(schoolId: string): string {
  return `eraport_custom_cp_${schoolId}`;
}

function readLocalCustomCps(schoolId: string): CapaianPembelajaran[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(customCpStorageKey(schoolId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CapaianPembelajaran[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCustomCps(schoolId: string, items: CapaianPembelajaran[]): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(customCpStorageKey(schoolId), JSON.stringify(items));
  } catch {
    // Abaikan jika penyimpanan browser penuh/terbatas
  }
}

function normalizePhoneId(raw: string): string {
  let digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return digits;
}

function computePredicate(score: number): string {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  return "D";
}

function getStudentCallName(studentName: string): string {
  const parts = studentName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return studentName;
  if (parts.length >= 2 && parts[0].replace(/\./g, "").length <= 2) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

function generateAutoDescription(
  studentName: string,
  highestTpDesc: string | null | undefined,
  lowestTpDesc: string | null | undefined,
  score: number
): string {
  const callName = getStudentCallName(studentName);
  const level =
    score >= 90
      ? "sangat baik"
      : score >= 80
      ? "baik"
      : score >= 70
      ? "cukup baik"
      : "perlu penguatan";

  const high = formatTpForSentence(highestTpDesc);
  const low = formatTpForSentence(lowestTpDesc);

  if (high && low && high !== low) {
    return `Ananda ${callName} menunjukkan penguasaan ${level} dalam ${high}. Perlu bimbingan lebih lanjut dalam ${low}.`;
  }
  if (high) {
    return `Ananda ${callName} menunjukkan penguasaan ${level} dalam ${high}.`;
  }
  if (low) {
    return `Ananda ${callName} menunjukkan capaian ${level} dan perlu bimbingan lebih lanjut dalam ${low}.`;
  }
  return `Ananda ${callName} menunjukkan capaian ${level} pada mata pelajaran ini di semester berjalan.`;
}

export function triggerExcelDownload(buf: ArrayBuffer | Uint8Array, fileName: string) {
  const bytes = new Uint8Array(buf);
  downloadBlob(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    fileName
  );
}

let cachedSession: { value: UserSession | null; expiresAt: number } | null = null;
let inFlightSessionPromise: Promise<UserSession | null> | null = null;

function invalidateSessionCache() {
  cachedSession = null;
  inFlightSessionPromise = null;
}

function isJwtAuthError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: string; message?: string };
  if (
    e.status === 401 ||
    e.status === 403 ||
    e.code === "PGRST303" ||
    e.code === "PGRST301"
  ) {
    return true;
  }
  const msg = (e.message ?? "").toLowerCase();
  return (
    msg.includes("jwt expired") ||
    msg.includes("invalid jwt") ||
    msg.includes("jwt") ||
    msg.includes("session missing") ||
    msg.includes("invalid claim") ||
    msg.includes("user from sub claim") ||
    msg.includes("token is expired")
  );
}

function isMissingSessionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const msg = String((err as { message?: string }).message ?? "").toLowerCase();
  return msg.includes("session missing");
}

async function requireWebSession(): Promise<UserSession> {
  const s = await webApi.getCurrentSession();
  if (!s) throw new Error("Silakan login terlebih dahulu");
  return s;
}

async function fetchAllSchoolStudents(schoolId: string): Promise<Student[]> {
  const sb = getSupabase();
  const pageSize = 1000;
  const all: Student[] = [];
  for (let page = 0; page < 50; page++) {
    const from = page * pageSize;
    const { data, error } = await sb
      .from("students")
      .select("*")
      .eq("school_id", schoolId)
      .order("full_name", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...(data as Student[]));
    if (data.length < pageSize) break;
  }
  return all;
}

function arraysSameMembers(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((x) => setB.has(x));
}

function pickExcelFileFromBrowser(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xlsx,.xls";
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("focus", onWindowFocus);
      resolve(file);
    };
    const onWindowFocus = () => {
      // Fallback untuk browser yang belum menembakkan event cancel saat user menutup dialog file
      window.setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish(null);
        }
      }, 450);
    };
    input.onchange = () => {
      finish(input.files?.[0] ?? null);
    };
    input.addEventListener("cancel", () => finish(null));
    window.addEventListener("focus", onWindowFocus, { once: true });
    input.click();
  });
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function getSiblingYearContext(
  schoolId: string,
  academicYearId: string
): Promise<{
  current: AcademicYear | null;
  siblingIds: string[];
  bySemester: Record<number, AcademicYear>;
}> {
  const sb = getSupabase();
  const { data: cur, error: curErr } = await sb
    .from("academic_years")
    .select("*")
    .eq("id", academicYearId)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (curErr) throw new Error(curErr.message);
  if (!cur) return { current: null, siblingIds: [academicYearId], bySemester: {} };

  const { data: siblings, error: sibErr } = await sb
    .from("academic_years")
    .select("*")
    .eq("school_id", schoolId)
    .eq("year_label", cur.year_label);
  if (sibErr) throw new Error(sibErr.message);

  const list = (siblings && siblings.length > 0 ? siblings : [cur]) as AcademicYear[];
  const bySemester: Record<number, AcademicYear> = {};
  for (const row of list) bySemester[row.semester] = row;
  return {
    current: cur as AcademicYear,
    siblingIds: list.map((r) => r.id),
    bySemester,
  };
}

async function assertAcademicYearUnlocked(academicYearId: string): Promise<void> {
  const session = await requireWebSession();
  const sb = getSupabase();
  const { data, error } = await sb
    .from("academic_years")
    .select("year_label, semester, is_final_locked")
    .eq("id", academicYearId)
    .eq("school_id", session.school_id)
    .maybeSingle();
  if (error) throw new Error(`Gagal memeriksa status kunci semester: ${error.message}`);
  if (!data) {
    throw new Error("Tahun ajaran tidak ditemukan atau tidak dapat diverifikasi status kuncinya.");
  }
  if (data.is_final_locked) {
    throw new Error(
      `Tahun Ajaran ${data.year_label} Semester ${data.semester} berstatus TERKUNCI. Buka kunci nilai di menu Tahun Ajaran terlebih dahulu untuk menyimpan perubahan.`
    );
  }
}

async function assertEnrollmentUnlocked(enrollmentId: string): Promise<void> {
  const session = await requireWebSession();
  const sb = getSupabase();
  const { data, error } = await sb
    .from("student_enrollments")
    .select("academic_year_id")
    .eq("id", enrollmentId)
    .eq("school_id", session.school_id)
    .maybeSingle();
  if (error) throw new Error(`Gagal memeriksa status kunci enrollment siswa: ${error.message}`);
  if (!data?.academic_year_id) {
    throw new Error("Data keikutsertaan siswa tidak ditemukan pada sekolah aktif.");
  }
  await assertAcademicYearUnlocked(data.academic_year_id);
}

async function assertNoFinalizedSnapshots(
  schoolId: string,
  enrollmentIds: string[]
): Promise<void> {
  const uniqueIds = Array.from(new Set(enrollmentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  const sb = getSupabase();
  const { count, error } = await sb
    .from("report_card_snapshots")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("is_finalized", true)
    .in("student_enrollment_id", uniqueIds);
  if (error) {
    throw new Error(`Gagal memeriksa arsip finalisasi rapor: ${error.message}`);
  }
  if ((count ?? 0) > 0) {
    throw new Error(
      "Siswa memiliki arsip rapor yang sudah difinalisasi. Batalkan finalisasi rapor terkait terlebih dahulu sebelum menghapus siswa atau keanggotaan kelas."
    );
  }
}

async function syncStudentsFromSiblingSemester(
  schoolId: string,
  targetYearId: string,
  targetClassId: string
): Promise<void> {
  const sb = getSupabase();
  // Jangan otomatis menyisipkan siswa ke semester yang sudah terkunci
  const { data: targetYear, error: tyErr } = await sb
    .from("academic_years")
    .select("is_final_locked")
    .eq("id", targetYearId)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (tyErr || !targetYear || targetYear.is_final_locked) return;

  const { count, error: cntErr } = await sb
    .from("student_enrollments")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("academic_year_id", targetYearId);
  if (cntErr || count === null || count > 0) return;

  const ctx = await getSiblingYearContext(schoolId, targetYearId);
  const otherYearId = ctx.siblingIds.find((id) => id !== targetYearId);
  if (!otherYearId) return;

  const { data: siblingEnrs, error: sibErr } = await sb
    .from("student_enrollments")
    .select("student_id, attendance_number, enrollment_status, students(status)")
    .eq("school_id", schoolId)
    .eq("academic_year_id", otherYearId);
  if (sibErr) return;

  const activeOnly = (siblingEnrs ?? []).filter((e) => {
    const st = unwrapOne(e.students as unknown as { status?: string } | { status?: string }[] | null);
    return !st?.status || st.status === "AKTIF";
  });
  if (activeOnly.length === 0) return;

  const { error: upsErr } = await sb.from("student_enrollments").upsert(
    activeOnly.map((e) => ({
      school_id: schoolId,
      academic_year_id: targetYearId,
      class_group_id: targetClassId,
      student_id: e.student_id,
      attendance_number: e.attendance_number,
      enrollment_status: "AKTIF",
    })),
    { onConflict: "academic_year_id,student_id", ignoreDuplicates: true }
  );
  if (upsErr) throw new Error(upsErr.message);
}

async function invokeEdgeFunction<T = Record<string, unknown>>(
  functionName: string,
  body: Record<string, unknown>,
  fallbackMessage: string
): Promise<T> {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke(functionName, { body });
  if (error) {
    // Ekstrak pesan error JSON bahasa Indonesia dari respons non-2xx Edge Function
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const parsed = (await ctx.clone().json()) as { error?: string; message?: string };
        if (parsed?.error) throw new Error(parsed.error);
        if (parsed?.message) throw new Error(parsed.message);
      } catch (inner) {
        if (inner instanceof Error && inner.message && !inner.message.includes("JSON")) {
          throw inner;
        }
      }
    }
    throw new Error(error.message || fallbackMessage);
  }
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

async function invokeAdminUsers<T = Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<T> {
  return invokeEdgeFunction<T>("admin-users", body, "Gagal menghubungi layanan admin.");
}

async function invokeAccountSelf<T = Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<T> {
  return invokeEdgeFunction<T>("account-self", body, "Gagal menghubungi layanan pengaturan akun.");
}

async function invokeAdminBackup<T = Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<T> {
  return invokeEdgeFunction<T>("admin-backup", body, "Gagal menghubungi layanan backup database.");
}

export const webApi = {
  async loginWeb(identifier: string, password: string): Promise<UserSession> {
    const sb = getSupabase();
    const raw = identifier.trim();
    if (!raw || !password) {
      throw new Error("Username, email, atau nomor telepon serta kata sandi wajib diisi.");
    }

    invalidateSessionCache();
    await clearLocalSupabaseSession();

    let { data: resolved, error: rpcErr } = await sb.rpc("resolve_login_email", {
      p_identifier: raw,
    });
    if (rpcErr && isJwtAuthError(rpcErr)) {
      await clearLocalSupabaseSession();
      const retryRpc = await sb.rpc("resolve_login_email", {
        p_identifier: raw,
      });
      resolved = retryRpc.data;
      rpcErr = retryRpc.error;
    }
    if (rpcErr) throw new Error(rpcErr.message);

    const emailToUse = resolved ? String(resolved) : "";
    if (!emailToUse) {
      throw new Error("Username / email / nomor telepon atau kata sandi salah, atau akun sedang dinonaktifkan.");
    }

    const { data: authData, error: authErr } = await sb.auth.signInWithPassword({
      email: emailToUse,
      password,
    });
    if (authErr || !authData.user) {
      throw new Error("Username / email / nomor telepon atau kata sandi salah.");
    }

    invalidateSessionCache();
    const session = await webApi.getCurrentSession(true);
    if (!session) {
      await clearLocalSupabaseSession();
      throw new Error("Akun Anda sedang dinonaktifkan atau belum memiliki ruang sekolah.");
    }

    await sb
      .from("users")
      .update({ last_login_at: new Date().toISOString() })
      .eq("id", authData.user.id);

    return session;
  },

  async signUpWeb(input: {
    full_name: string;
    email?: string;
    phone?: string;
    password: string;
    school_name: string;
    education_level_code?: string;
    grade_number?: number;
    class_name?: string;
  }): Promise<UserSession> {
    const sb = getSupabase();
    const fullName = input.full_name.trim();
    const rawEmail = input.email?.trim().toLowerCase() ?? "";
    const normPhone = input.phone?.trim() ? normalizePhoneId(input.phone) : "";
    const schoolName = input.school_name.trim() || "SDN Nusantara";
    const gradeNum = input.grade_number && input.grade_number >= 1 && input.grade_number <= 6 ? input.grade_number : 4;
    const className = input.class_name?.trim() || `Kelas ${gradeNum}`;

    if (!fullName) throw new Error("Nama lengkap wajib diisi.");
    if (!rawEmail && !normPhone) {
      throw new Error("Isi minimal Email atau Nomor Telepon.");
    }
    if (rawEmail && (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) === false || /@phone\.eraport\.local$/i.test(rawEmail))) {
      throw new Error("Format email tidak valid.");
    }
    if (input.phone?.trim() && (normPhone.length < 9 || normPhone.length > 16)) {
      throw new Error("Nomor telepon tidak valid (minimal 9 digit).");
    }
    if (input.password.trim().length < 6 || input.password.length > 72) {
      throw new Error("Kata sandi harus 6–72 karakter (tidak boleh hanya spasi).");
    }

    invalidateSessionCache();
    await clearLocalSupabaseSession();

    const authEmail = rawEmail || `${normPhone}@phone.eraport.local`;

    // Pre-check konflik email/no. HP agar tidak jatuh ke pesan generik "Database error saving new user"
    try {
      const { data: conflictData, error: conflictErr } = await sb.rpc("check_signup_conflicts", {
        p_email: authEmail,
        p_phone: normPhone || null,
      });
      if (!conflictErr && conflictData && typeof conflictData === "object") {
        const res = conflictData as { ok?: boolean; message?: string };
        if (res.ok === false && res.message) {
          throw new Error(res.message);
        }
      }
    } catch (err) {
      if (err instanceof Error && /terdaftar|digunakan/i.test(err.message)) {
        throw err;
      }
      // Abaikan jika RPC migrasi 021 belum tersedia di database remote
    }

    const { data, error } = await sb.auth.signUp({
      email: authEmail,
      password: input.password,
      options: {
        data: {
          full_name: fullName,
          phone: normPhone || null,
          school_name: schoolName,
          education_level_code: "SD",
          grade_number: gradeNum,
          class_name: className,
        },
      },
    });

    if (error) {
      if (/database error saving new user/i.test(error.message)) {
        throw new Error(
          "Gagal menyimpan akun baru di database (trigger pendaftaran). Pastikan migrasi database 018/021 sudah dijalankan di Supabase dan nomor telepon/email belum terdaftar."
        );
      }
      if (/already registered|already exists/i.test(error.message)) {
        throw new Error("Email atau nomor telepon sudah terdaftar. Silakan masuk atau gunakan akun lain.");
      }
      throw new Error(error.message);
    }
    if (!data.session) {
      throw new Error(
        "Pendaftaran berhasil, namun Supabase Auth masih mewajibkan konfirmasi email. Nonaktifkan 'Confirm email' di pengaturan Supabase Auth agar langsung aktif."
      );
    }

    invalidateSessionCache();
    const session = await webApi.getCurrentSession(true);
    if (!session) {
      throw new Error("Gagal memuat profil sekolah baru.");
    }
    return session;
  },

  async getCurrentSession(forceRefresh = false): Promise<UserSession | null> {
    if (!hasSupabaseEnv) return null;
    if (!forceRefresh && cachedSession && Date.now() < cachedSession.expiresAt) {
      return cachedSession.value;
    }
    if (!forceRefresh && inFlightSessionPromise) {
      return inFlightSessionPromise;
    }

    const runner = (async (): Promise<UserSession | null> => {
      const sb = getSupabase();
      let { data: userRes, error: authErr } = await sb.auth.getUser();
      if (authErr) {
        if (!isJwtAuthError(authErr)) {
          throw new Error(authErr.message);
        }
        if (!isMissingSessionError(authErr)) {
          const { data: refreshed, error: refreshErr } = await sb.auth.refreshSession();
          if (!refreshErr && refreshed?.session?.access_token) {
            const retryUser = await sb.auth.getUser(refreshed.session.access_token);
            if (!retryUser.error && retryUser.data?.user) {
              userRes = retryUser.data;
              authErr = null;
            }
          }
        }
        if (authErr) {
          if (!isMissingSessionError(authErr)) {
            await clearLocalSupabaseSession();
          }
          setSyncHistoryScope(null, null);
          cachedSession = { value: null, expiresAt: Date.now() + 3000 };
          return null;
        }
      }
      const user = userRes?.user;
      if (!user) {
        setSyncHistoryScope(null, null);
        cachedSession = { value: null, expiresAt: Date.now() + 3000 };
        return null;
      }

      async function loadProfileAndMembership(userId: string) {
        const { data: profile, error: profErr } = await sb
          .from("users")
          .select("id, email, username, phone, full_name, nip, role, is_active, enabled_features")
          .eq("id", userId)
          .maybeSingle();

        if (profErr) {
          return { profile: null, membership: null, error: profErr };
        }
        if (!profile || !profile.is_active) {
          return { profile, membership: null, error: null };
        }

        const { data: membership, error: memErr } = await sb
          .from("school_memberships")
          .select("school_id, role, schools(id, name, education_level_code)")
          .eq("user_id", userId)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();

        if (memErr) {
          return { profile, membership: null, error: memErr };
        }

        return { profile, membership, error: null };
      }

      let loaded = await loadProfileAndMembership(user.id);
      if (loaded.error && isJwtAuthError(loaded.error)) {
        const { data: refreshed, error: refreshErr } = await sb.auth.refreshSession();
        if (!refreshErr && refreshed?.session?.access_token) {
          loaded = await loadProfileAndMembership(user.id);
        }
        if (loaded.error && isJwtAuthError(loaded.error)) {
          await clearLocalSupabaseSession();
          setSyncHistoryScope(null, null);
          cachedSession = { value: null, expiresAt: Date.now() + 3000 };
          return null;
        }
      }
      if (loaded.error) {
        throw new Error(loaded.error.message);
      }

      const { profile, membership } = loaded;
      if (!profile || !profile.is_active) {
        setSyncHistoryScope(null, null);
        cachedSession = { value: null, expiresAt: Date.now() + 3000 };
        return null;
      }

      const school = unwrapOne(
        membership?.schools as unknown as
          | { id: string; name: string; education_level_code: string }
          | { id: string; name: string; education_level_code: string }[]
          | null
      );
      if (!school) {
        setSyncHistoryScope(null, null);
        cachedSession = { value: null, expiresAt: Date.now() + 3000 };
        return null;
      }

      const sessionObj: UserSession = {
        user_id: profile.id,
        username: profile.username || profile.phone || profile.email,
        email: profile.email,
        full_name: profile.full_name,
        nip: profile.nip,
        role: profile.role,
        school_id: school.id,
        school_name: school.name,
        education_level_code: school.education_level_code,
        enabled_features: normalizeEnabledFeatures(profile.enabled_features),
      };
      setSyncHistoryScope(sessionObj.school_id, sessionObj.user_id);
      cachedSession = { value: sessionObj, expiresAt: Date.now() + 15000 };
      return sessionObj;
    })();

    inFlightSessionPromise = runner;
    try {
      return await runner;
    } finally {
      if (inFlightSessionPromise === runner) {
        inFlightSessionPromise = null;
      }
    }
  },

  async logout(): Promise<void> {
    invalidateSessionCache();
    setSyncHistoryScope(null, null);
    const sb = getSupabase();
    await sb.auth.signOut().catch(() => {});
    await clearLocalSupabaseSession();
  },

  // Pengaturan Akun Pribadi (Self-Service)
  async getMyAccountProfile(): Promise<SelfAccountProfile> {
    const data = await invokeAccountSelf<{ profile: SelfAccountProfile }>({
      action: "get_profile",
    });
    return data.profile;
  },

  async updateMyAccountProfile(input: {
    username?: string | null;
    email?: string | null;
    phone?: string | null;
  }): Promise<SelfAccountProfile> {
    const data = await invokeAccountSelf<{ ok: boolean; profile: SelfAccountProfile }>({
      action: "update_profile",
      ...input,
    });
    invalidateSessionCache();
    return data.profile;
  },

  async changeMyPassword(input: {
    current_password: string;
    new_password: string;
  }): Promise<void> {
    await invokeAccountSelf({
      action: "change_password",
      ...input,
    });
  },

  async signOutOtherSessions(): Promise<void> {
    const sb = getSupabase();
    const { error } = await sb.auth.signOut({ scope: "others" });
    if (error) throw new Error(error.message);
  },

  async deactivateMyAccount(currentPassword: string): Promise<void> {
    await invokeAccountSelf({
      action: "deactivate_self",
      current_password: currentPassword,
    });
    invalidateSessionCache();
    setSyncHistoryScope(null, null);
    await getSupabase().auth.signOut().catch(() => {});
  },

  async deleteMyAccount(currentPassword: string): Promise<void> {
    await invokeAccountSelf({
      action: "delete_self",
      current_password: currentPassword,
    });
    invalidateSessionCache();
    setSyncHistoryScope(null, null);
    await getSupabase().auth.signOut().catch(() => {});
  },

  // Admin Edge Function actions
  async adminListUsers(): Promise<AdminUserRecord[]> {
    const data = await invokeAdminUsers<{ users?: AdminUserRecord[] }>({ action: "list" });
    return data?.users ?? [];
  },

  async adminUpdateUser(input: {
    user_id: string;
    full_name?: string;
    username?: string | null;
    email?: string | null;
    phone?: string | null;
    is_active?: boolean;
    role?: "user" | "admin" | "super_admin";
    new_password?: string;
    enabled_features?: Record<string, boolean>;
  }): Promise<void> {
    await invokeAdminUsers({ action: "update", ...input });
    invalidateSessionCache();
  },

  async adminBulkToggleFeature(input: {
    feature_key: FeatureKey;
    enabled: boolean;
    target_role: "all" | "super_admin" | "admin" | "user";
  }): Promise<{ updated_count: number }> {
    const res = await invokeAdminUsers<{ ok: boolean; updated_count?: number }>({
      action: "bulk_feature",
      ...input,
    });
    invalidateSessionCache();
    return { updated_count: Number(res?.updated_count ?? 0) };
  },

  async adminDeleteUser(userId: string): Promise<void> {
    await invokeAdminUsers({ action: "delete", user_id: userId });
  },

  async adminGetUsageStats(days = 30): Promise<AdminUsageStats> {
    const clampedDays = Math.max(1, Math.min(90, Math.round(days || 30)));
    try {
      return await invokeAdminUsers<AdminUsageStats>({
        action: "stats",
        days: clampedDays,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/aksi tidak dikenal/i.test(msg)) {
        throw err;
      }
      // Fallback aman bila Edge Function admin-users di server belum di-redeploy
      const users = await webApi.adminListUsers();
      const jakartaOffsetMs = 7 * 60 * 60 * 1000;
      const toJakartaKey = (iso: string) => {
        const ms = Date.parse(iso);
        return Number.isFinite(ms)
          ? new Date(ms + jakartaOffsetMs).toISOString().slice(0, 10)
          : "";
      };
      const nowMs = Date.now();
      const todayKey = toJakartaKey(new Date(nowMs).toISOString());
      const ms7dAgo = nowMs - 7 * 86400000;
      const ms30dAgo = nowMs - 30 * 86400000;
      const signupsByDate = new Map<string, number>();

      let activeAccounts = 0;
      let inactiveAccounts = 0;
      let guruCount = 0;
      let adminCount = 0;
      let superAdminCount = 0;
      let newToday = 0;
      let new7d = 0;
      let new30d = 0;
      let loggedInToday = 0;
      let loggedIn7d = 0;
      let loggedIn30d = 0;
      let neverLoggedIn = 0;
      let liveSyncEnabledCount = 0;

      for (const u of users) {
        if (u.is_active) activeAccounts += 1;
        else inactiveAccounts += 1;
        if (u.role === "super_admin") superAdminCount += 1;
        else if (u.role === "admin") adminCount += 1;
        else guruCount += 1;
        if (u.enabled_features?.erapor_live_sync) liveSyncEnabledCount += 1;

        const cKey = toJakartaKey(u.created_at);
        if (cKey) {
          signupsByDate.set(cKey, (signupsByDate.get(cKey) ?? 0) + 1);
          if (cKey === todayKey) newToday += 1;
        }
        const cMs = Date.parse(u.created_at);
        if (Number.isFinite(cMs)) {
          if (cMs >= ms7dAgo) new7d += 1;
          if (cMs >= ms30dAgo) new30d += 1;
        }
        if (!u.last_login_at) {
          neverLoggedIn += 1;
        } else {
          if (toJakartaKey(u.last_login_at) === todayKey) loggedInToday += 1;
          const lMs = Date.parse(u.last_login_at);
          if (Number.isFinite(lMs)) {
            if (lMs >= ms7dAgo) loggedIn7d += 1;
            if (lMs >= ms30dAgo) loggedIn30d += 1;
          }
        }
      }

      const dailyTraffic = Array.from({ length: clampedDays }, (_, idx) => {
        const d = new Date(
          nowMs + jakartaOffsetMs - (clampedDays - 1 - idx) * 86400000
        )
          .toISOString()
          .slice(0, 10);
        return {
          date: d,
          visits: 0,
          unique_visitors: 0,
          page_views: 0,
          active_users: 0,
          auth_visits: 0,
          guest_visits: 0,
          new_signups: signupsByDate.get(d) ?? 0,
        };
      });

      const recentActiveUsers = users
        .filter((u) => Boolean(u.last_login_at))
        .sort(
          (a, b) =>
            (Date.parse(b.last_login_at ?? "") || 0) -
            (Date.parse(a.last_login_at ?? "") || 0)
        )
        .slice(0, 12)
        .map((u) => ({
          id: u.id,
          full_name: u.full_name,
          username: u.username,
          email: u.email,
          role: u.role,
          is_active: u.is_active,
          school_name: u.school_name,
          last_login_at: u.last_login_at,
          last_seen_at: null,
          last_activity_at: u.last_login_at ?? null,
          period_visits: 0,
          period_page_views: 0,
        }));

      const recentSignups = [...users]
        .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0))
        .slice(0, 10)
        .map((u) => ({
          id: u.id,
          full_name: u.full_name,
          username: u.username,
          email: u.email,
          role: u.role,
          is_active: u.is_active,
          school_name: u.school_name,
          created_at: u.created_at,
        }));

      const uniqueSchools = new Set(
        users.map((u) => u.school_name).filter((s) => s && s !== "-")
      ).size;

      return {
        generated_at: new Date().toISOString(),
        visitor_tracking_ready: false,
        edge_function_outdated: true,
        period_days: clampedDays,
        visitors: {
          online_visitors_15m: 0,
          online_users_15m: 0,
          today_visits: 0,
          today_unique_visitors: 0,
          today_page_views: 0,
          period_visits: 0,
          period_unique_visitors: 0,
          period_new_visitors: 0,
          period_returning_visitors: 0,
          period_page_views: 0,
          period_auth_sessions: 0,
          period_guest_sessions: 0,
          total_visits_all_time: 0,
          total_unique_visitors_all_time: 0,
          total_page_views_all_time: 0,
          daily_traffic: dailyTraffic,
          device_breakdown: [],
          browser_breakdown: [],
          os_breakdown: [],
          referrer_breakdown: [],
          top_pages: [],
        },
        users_summary: {
          total_accounts: users.length,
          active_accounts: activeAccounts,
          inactive_accounts: inactiveAccounts,
          guru_count: guruCount,
          admin_count: adminCount,
          super_admin_count: superAdminCount,
          new_today: newToday,
          new_7d: new7d,
          new_30d: new30d,
          logged_in_today: loggedInToday,
          logged_in_7d: loggedIn7d,
          logged_in_30d: loggedIn30d,
          never_logged_in: neverLoggedIn,
          live_sync_enabled_count: liveSyncEnabledCount,
        },
        platform_usage: {
          total_schools: uniqueSchools,
          total_students: 0,
          total_enrollments: 0,
          total_assessments: 0,
          total_summaries: 0,
          total_snapshots: 0,
          finalized_snapshots: 0,
        },
        recent_active_users: recentActiveUsers,
        recent_signups: recentSignups,
      };
    }
  },

  async adminBackupManifest(): Promise<{
    app_version: string;
    schema_version: number;
    schema_hash: string;
  }> {
    return invokeAdminBackup({ action: "manifest" });
  },

  async adminBackupExportPayload(pin: string) {
    return invokeAdminBackup<{
      ok: boolean;
      format: string;
      format_version: number;
      app_version: string;
      schema_version: number;
      schema_hash: string;
      exported_at: string;
      ordered_tables: string[];
      catalog: Record<string, { name: string; data_type: string; udt_name: string; is_nullable: boolean; column_default: string | null }[]>;
      tables: Record<string, Record<string, unknown>[]>;
    }>({ action: "export", pin });
  },

  async adminBackupPreviewPayload(payload: unknown) {
    return invokeAdminBackup<{
      ok: boolean;
      backup_app_version: string;
      backup_schema_version: number;
      live_app_version: string;
      live_schema_version: number;
      schema_match: boolean;
      exported_at: string | null;
      counts: { schools: number; users: number; students: number; summaries: number };
      schools: {
        id: string;
        name: string;
        npsn: string | null;
        owner_name?: string | null;
        username?: string | null;
        email?: string | null;
        role?: string | null;
      }[];
    }>({ action: "preview", payload });
  },

  async adminBackupRestorePayload(input: {
    pin: string;
    confirm_phrase: string;
    scope: "school" | "all";
    school_id?: string;
    payload: unknown;
  }) {
    return invokeAdminBackup<{
      ok: boolean;
      scope: string;
      restored_rows: number;
      app_version: string;
    }>({ action: "restore", ...input });
  },

  downloadUint8File(bytes: Uint8Array, fileName: string) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    downloadBlob(new Blob([copy], { type: "application/octet-stream" }), fileName);
  },

  async getDashboardStats(
    academicYearId: string,
    periodType: PeriodType,
    classGroupId?: string | null
  ): Promise<DashboardStats> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const sid = session.school_id;

    let enrQuery = sb
      .from("student_enrollments")
      .select("id, students(status, religion)")
      .eq("school_id", sid)
      .eq("academic_year_id", academicYearId);
    if (classGroupId) {
      enrQuery = enrQuery.eq("class_group_id", classGroupId);
    }
    const { data: enrRows, error: enrErr } = await enrQuery;
    if (enrErr) throw new Error(enrErr.message);

    const activeEnrs = (enrRows ?? []).filter((e) => {
      const st = unwrapOne(e.students as unknown as { status?: string; religion?: string | null } | null);
      return !st?.status || st.status === "AKTIF";
    });
    const activeEnrIds = new Set(activeEnrs.map((e) => e.id));
    const activeEnrIdList = Array.from(activeEnrIds);
    const studentReligionByEnrId = new Map<string, string | null>();
    for (const enr of activeEnrs) {
      const st = unwrapOne(enr.students as unknown as { status?: string; religion?: string | null } | null);
      studentReligionByEnrId.set(enr.id, st?.religion ?? null);
    }

    const ctx = await getSiblingYearContext(sid, academicYearId);
    const tpYearIds = ctx.siblingIds.length > 0 ? ctx.siblingIds : [academicYearId];
    const tpFilter = ctx.current && tpYearIds.length > 0 ? tpYearIds : [academicYearId];

    const { data: clsData, error: clsErr } = await sb
      .from("class_groups")
      .select("id, grade_level_id")
      .eq("school_id", sid)
      .eq("academic_year_id", academicYearId)
      .order("created_at", { ascending: true });
    if (clsErr) throw new Error(clsErr.message);

    const classRows = clsData ?? [];
    const targetClass = classGroupId
      ? classRows.find((c) => c.id === classGroupId) ?? classRows[0]
      : classRows[0];
    const activeGradeLevelId = targetClass?.grade_level_id ?? null;

    let tpQuery = sb
      .from("tujuan_pembelajaran")
      .select("id", { count: "exact", head: true })
      .eq("school_id", sid)
      .in("academic_year_id", tpFilter)
      .eq("is_active", true);
    if (activeGradeLevelId) {
      tpQuery = tpQuery.eq("grade_level_id", activeGradeLevelId);
    }

    const fetchAllEnrRefs = async (
      table: "p5_student_assessments" | "student_extracurriculars" | "student_attendance",
      extraPeriod?: PeriodType
    ): Promise<Set<string>> => {
      const out = new Set<string>();
      if (activeEnrIdList.length === 0) return out;
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        let q = sb
          .from(table)
          .select("student_enrollment_id")
          .eq("school_id", sid)
          .in("student_enrollment_id", activeEnrIdList)
          .range(from, from + pageSize - 1);
        if (extraPeriod) {
          q = q.eq("period_type", extraPeriod);
        }
        const { data: chunk, error } = await q;
        if (error) throw new Error(error.message);
        if (!chunk || chunk.length === 0) break;
        for (const r of chunk) {
          if (activeEnrIds.has(r.student_enrollment_id)) {
            out.add(r.student_enrollment_id);
          }
        }
        if (chunk.length < pageSize) break;
      }
      return out;
    };

    const [activeSubsRes, tpRes, p5Set, eksSet, attSet, schRes, snapRes] = await Promise.all([
      sb
        .from("subjects")
        .select("id, code, name, subject_group")
        .eq("school_id", sid)
        .eq("is_active", true),
      tpQuery,
      fetchAllEnrRefs("p5_student_assessments"),
      fetchAllEnrRefs("student_extracurriculars"),
      fetchAllEnrRefs("student_attendance", periodType),
      sb.from("schools").select("npsn, principal_name").eq("id", sid).single(),
      activeEnrIdList.length > 0
        ? sb
            .from("report_card_snapshots")
            .select("id", { count: "exact", head: true })
            .eq("school_id", sid)
            .eq("academic_year_id", academicYearId)
            .eq("report_type", periodType)
            .eq("is_finalized", true)
            .in("student_enrollment_id", activeEnrIdList)
        : Promise.resolve({ count: 0, error: null }),
    ]);

    if (activeSubsRes.error) throw new Error(activeSubsRes.error.message);
    if (tpRes.error) throw new Error(tpRes.error.message);
    if (schRes.error) throw new Error(schRes.error.message);
    if (snapRes.error) throw new Error(snapRes.error.message);

    const activeSubjects = (activeSubsRes.data ?? []) as {
      id: string;
      code: string;
      name: string;
      subject_group: string;
    }[];
    const activeSubjectIds = activeSubjects.map((s) => s.id);
    const activeSubjectMap = new Map(activeSubjects.map((s) => [s.id, s]));

    let intraFilled = 0;
    if (activeEnrIdList.length > 0 && activeSubjectIds.length > 0) {
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        const { data: sumChunk, error: intraErr } = await sb
          .from("student_subject_summaries")
          .select("student_enrollment_id, subject_id")
          .eq("school_id", sid)
          .eq("academic_year_id", academicYearId)
          .eq("period_type", periodType)
          .in("student_enrollment_id", activeEnrIdList)
          .in("subject_id", activeSubjectIds)
          .not("final_score", "is", null)
          .range(from, from + pageSize - 1);
        if (intraErr) throw new Error(intraErr.message);
        if (!sumChunk || sumChunk.length === 0) break;
        for (const row of sumChunk) {
          const sub = activeSubjectMap.get(row.subject_id);
          if (!sub) continue;
          const rel = studentReligionByEnrId.get(row.student_enrollment_id);
          if (subjectMatchesStudentReligion(sub, rel)) {
            intraFilled += 1;
          }
        }
        if (sumChunk.length < pageSize) break;
      }
    }

    const studentCount = activeEnrIds.size;
    const classCount = classRows.length;
    const subjectCount = activeSubjects.length;
    const tpCount = tpRes.count ?? 0;
    // Hitung denominator intrakurikuler berdasarkan mapel yang berlaku untuk agama tiap siswa
    let intraTotal = 0;
    for (const enr of activeEnrs) {
      const rel = studentReligionByEnrId.get(enr.id);
      const applicableCount = activeSubjects.filter((sub) =>
        subjectMatchesStudentReligion(sub, rel)
      ).length;
      intraTotal += applicableCount;
    }

    const p5Filled = p5Set.size;
    const eksFilled = eksSet.size;
    const hadirFilled = attSet.size;
    const raporFinalized = snapRes.count ?? 0;
    const schoolFilled =
      Boolean(schRes.data?.npsn?.trim()) && Boolean(schRes.data?.principal_name?.trim());

    const makeMetric = (filled: number, total: number) => ({
      filled,
      total,
      percent: total > 0 ? Math.round(Math.min(100, (filled / total) * 100) * 10) / 10 : 0,
    });

    return {
      intrakurikuler: makeMetric(intraFilled, intraTotal),
      kokurikuler: makeMetric(p5Filled, studentCount),
      ekstrakurikuler: makeMetric(eksFilled, studentCount),
      kehadiran: makeMetric(hadirFilled, studentCount),
      student_count: studentCount,
      class_count: classCount,
      subject_count: subjectCount,
      tp_count: tpCount,
      workflow_steps: [
        {
          key: "school_students",
          title: "Lengkapi Profil Guru/Sekolah & Daftar Siswa Kelas Anda",
          description: !schoolFilled
            ? `Profil sekolah (NPSN / Kepala Sekolah) belum lengkap · ${studentCount} siswa aktif terdaftar`
            : `${studentCount} siswa aktif terdaftar di kelas aktif`,
          completed: schoolFilled && studentCount > 0,
          target_page: !schoolFilled ? "school" : "students",
        },
        {
          key: "subjects_tp",
          title: "Atur Mata Pelajaran & Susun Tujuan Pembelajaran (TP)",
          description: `${subjectCount} mata pelajaran aktif, ${tpCount} tujuan pembelajaran`,
          completed: subjectCount > 0 && tpCount > 0,
          target_page: subjectCount === 0 ? "subjects" : "cp_tp",
        },
        {
          key: "grades",
          title: "Input Nilai Intrakurikuler & Tandai TP Optimal (T) / Peningkatan (R)",
          description: `${intraFilled} dari ${intraTotal} nilai terisi`,
          completed: intraTotal > 0 && intraFilled >= intraTotal,
          target_page: "input_nilai",
        },
        {
          key: "extras",
          title: "Lengkapi Kokurikuler (8 Dimensi), Ekstrakurikuler & Kehadiran",
          description: `Kokurikuler: ${p5Filled}/${studentCount}, Ekstrakurikuler: ${eksFilled}/${studentCount}, Kehadiran: ${hadirFilled}/${studentCount}`,
          completed:
            studentCount > 0 && hadirFilled >= studentCount && p5Filled > 0 && eksFilled > 0,
          target_page:
            p5Filled === 0 ? "kokurikuler" : eksFilled === 0 ? "ekstrakurikuler" : "kehadiran",
        },
        {
          key: "reports",
          title: "Finalisasi & Cetak Rapor / Buku Induk Siswa",
          description: `${raporFinalized} dari ${studentCount} arsip rapor telah difinalisasi`,
          completed: studentCount > 0 && raporFinalized >= studentCount,
          target_page: "rapor_semester",
        },
      ],
    };
  },

  async listEducationLevels(): Promise<EducationLevel[]> {
    const sb = getSupabase();
    const { data, error } = await sb
      .from("education_levels")
      .select("*")
      .eq("code", "SD")
      .order("min_grade", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async listGradeLevels(): Promise<GradeLevel[]> {
    const sb = getSupabase();
    const { data, error } = await sb
      .from("grade_levels")
      .select("*")
      .eq("education_level_code", "SD")
      .order("grade_number", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async getSchoolProfile(): Promise<School> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("schools")
      .select("*")
      .eq("id", session.school_id)
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  async updateSchoolProfile(payload: Partial<School>): Promise<School> {
    const session = await requireWebSession();
    const trimmedName = payload.name?.trim() ?? "";
    if (!trimmedName) {
      throw new Error("Nama satuan pendidikan wajib diisi.");
    }
    const sb = getSupabase();
    const { data, error } = await sb
      .from("schools")
      .update({
        npsn: payload.npsn || null,
        nss: payload.nss || null,
        name: trimmedName,
        education_level_code: "SD",
        email: payload.email || null,
        phone: payload.phone || null,
        website: payload.website || null,
        address: payload.address?.trim() || "-",
        village: payload.village || null,
        district: payload.district || null,
        city: payload.city?.trim() || "-",
        province: payload.province?.trim() || "-",
        postal_code: payload.postal_code || null,
        logo_url: payload.logo_url || null,
        principal_name: payload.principal_name || null,
        principal_nip: payload.principal_nip || null,
        report_place_mode:
          payload.report_place_mode === "village" || payload.report_place_mode === "district"
            ? payload.report_place_mode
            : "city",
        updated_at: new Date().toISOString(),
      })
      .eq("id", session.school_id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    invalidateSessionCache();
    return data;
  },

  async updateTeacherAccount(fullName: string, nip?: string | null): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { error } = await sb
      .from("users")
      .update({
        full_name: fullName.trim() || session.full_name,
        nip: nip?.trim() || null,
      })
      .eq("id", session.user_id);
    if (error) throw new Error(error.message);
    invalidateSessionCache();
  },

  async listAcademicYears(): Promise<AcademicYear[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("academic_years")
      .select("*")
      .eq("school_id", session.school_id)
      .order("year_label", { ascending: false })
      .order("semester", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async createAcademicYear(input: {
    year_label: string;
    semester: number;
    start_date?: string;
    end_date?: string;
    midterm_report_date?: string;
    final_report_date?: string;
    set_active: boolean;
  }): Promise<AcademicYear> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const label = input.year_label.trim();
    const { data, error } = await sb
      .from("academic_years")
      .upsert(
        {
          school_id: session.school_id,
          year_label: label,
          semester: input.semester,
          start_date: input.start_date || null,
          end_date: input.end_date || null,
          midterm_report_date: input.midterm_report_date || null,
          final_report_date: input.final_report_date || null,
          is_active: false,
        },
        { onConflict: "school_id,year_label,semester" }
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    if (input.set_active) {
      await webApi.setActiveAcademicYear(data.id);
      return { ...data, is_active: true };
    }
    return data;
  },

  async createAcademicYearPackage(input: {
    year_label: string;
    sem1_report_date?: string;
    sem2_report_date?: string;
    active_semester: 1 | 2;
    set_active: boolean;
  }): Promise<{ sem1: AcademicYear; sem2: AcademicYear }> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const label = input.year_label.trim();
    if (!label) throw new Error("Label Tahun Ajaran wajib diisi.");

    const { data: existingYears, error: exErr } = await sb
      .from("academic_years")
      .select("id, semester, is_final_locked")
      .eq("school_id", session.school_id)
      .eq("year_label", label);
    if (exErr) throw new Error(exErr.message);
    const lockedExisting = (existingYears ?? []).find((y) => y.is_final_locked);
    if (lockedExisting) {
      throw new Error(
        `Tahun Ajaran ${label} Semester ${lockedExisting.semester} sudah ada dan berstatus TERKUNCI. Buka kunci terlebih dahulu jika ingin mengubahnya.`
      );
    }

    const { data, error } = await sb
      .from("academic_years")
      .upsert(
        [
          {
            school_id: session.school_id,
            year_label: label,
            semester: 1,
            final_report_date: input.sem1_report_date || null,
            is_active: false,
          },
          {
            school_id: session.school_id,
            year_label: label,
            semester: 2,
            final_report_date: input.sem2_report_date || null,
            is_active: false,
          },
        ],
        { onConflict: "school_id,year_label,semester" }
      )
      .select("*");
    if (error) throw new Error(error.message);
    const list = (data ?? []) as AcademicYear[];
    let sem1 = list.find((y) => y.semester === 1) ?? list[0];
    let sem2 = list.find((y) => y.semester === 2) ?? list[1] ?? list[0];
    if (input.set_active) {
      const targetYear = input.active_semester === 2 ? sem2 : sem1;
      await webApi.setActiveAcademicYear(targetYear.id);
      if (sem1.id === targetYear.id) sem1 = { ...sem1, is_active: true };
      if (sem2.id === targetYear.id) sem2 = { ...sem2, is_active: true };
    }
    return { sem1, sem2 };
  },

  async setActiveAcademicYear(academicYearId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    // Gunakan RPC atomik (migrasi 010) jika tersedia agar tidak pernah menyisakan 0 atau 2 tahun aktif
    const { error: rpcErr } = await sb.rpc("activate_academic_year", {
      p_academic_year_id: academicYearId,
    });
    if (rpcErr) {
      const isMissingRpc =
        rpcErr.code === "PGRST202" ||
        rpcErr.code === "42883" ||
        /activate_academic_year/i.test(rpcErr.message ?? "");
      if (!isMissingRpc) {
        throw new Error(rpcErr.message);
      }
      const { error: deactErr } = await sb
        .from("academic_years")
        .update({ is_active: false })
        .eq("school_id", session.school_id)
        .eq("is_active", true);
      if (deactErr) throw new Error(deactErr.message);
      const { error } = await sb
        .from("academic_years")
        .update({ is_active: true })
        .eq("id", academicYearId)
        .eq("school_id", session.school_id);
      if (error) throw new Error(error.message);
    }
    await webApi.ensureActiveClass(academicYearId);
  },

  async toggleAcademicYearLock(
    academicYearId: string,
    _lockType: "midterm" | "final",
    locked: boolean
  ): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { error } = await sb
      .from("academic_years")
      .update({ is_final_locked: locked })
      .eq("id", academicYearId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async updateAcademicYear(
    academicYearId: string,
    input: {
      year_label: string;
      semester: number;
      start_date?: string;
      end_date?: string;
      final_report_date?: string | null;
    }
  ): Promise<void> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(academicYearId);
    const sb = getSupabase();
    const { error } = await sb
      .from("academic_years")
      .update({
        year_label: input.year_label.trim(),
        semester: input.semester,
        start_date: input.start_date || null,
        end_date: input.end_date || null,
        final_report_date: input.final_report_date || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", academicYearId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async deleteAcademicYear(academicYearId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: targetYear } = await sb
      .from("academic_years")
      .select("id, is_active, is_final_locked")
      .eq("id", academicYearId)
      .eq("school_id", session.school_id)
      .maybeSingle();
    if (!targetYear) throw new Error("Tahun ajaran tidak ditemukan.");
    if (targetYear.is_active) {
      throw new Error("Tidak dapat menghapus Tahun Ajaran yang sedang aktif. Aktifkan tahun lain dahulu.");
    }
    if (targetYear.is_final_locked) {
      throw new Error("Semester berstatus TERKUNCI. Buka kunci terlebih dahulu sebelum menghapus.");
    }
    const { error: snapErr } = await sb
      .from("report_card_snapshots")
      .delete()
      .eq("academic_year_id", academicYearId)
      .eq("school_id", session.school_id);
    if (snapErr) throw new Error(snapErr.message);
    const { error } = await sb
      .from("academic_years")
      .delete()
      .eq("id", academicYearId)
      .eq("school_id", session.school_id)
      .eq("is_active", false);
    if (error) throw new Error(error.message);
  },

  async deleteAcademicYearPackage(yearLabel: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: rows } = await sb
      .from("academic_years")
      .select("id, is_active, is_final_locked")
      .eq("school_id", session.school_id)
      .eq("year_label", yearLabel);
    const targets = rows ?? [];
    if (targets.some((r) => r.is_active)) {
      throw new Error("Tidak dapat menghapus Tahun Ajaran yang sedang aktif. Aktifkan tahun lain dahulu.");
    }
    if (targets.some((r) => r.is_final_locked)) {
      throw new Error("Salah satu semester pada Tahun Ajaran ini berstatus TERKUNCI. Buka kunci terlebih dahulu.");
    }
    const ids = targets.map((r) => r.id);
    if (ids.length === 0) return;
    const { error: snapErr } = await sb
      .from("report_card_snapshots")
      .delete()
      .in("academic_year_id", ids)
      .eq("school_id", session.school_id);
    if (snapErr) throw new Error(snapErr.message);
    const { error } = await sb
      .from("academic_years")
      .delete()
      .in("id", ids)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listSubjects(includeInactive = false): Promise<Subject[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    let q = sb
      .from("subjects")
      .select("*")
      .eq("school_id", session.school_id)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
    if (!includeInactive) {
      q = q.eq("is_active", true);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const enriched = (data ?? []).map((row) => ({
      ...row,
      dapodik_code: row.dapodik_code?.trim() || inferDapodikSubjectCode(row) || null,
    }));
    return sortSubjectsDapodikOrder(enriched);
  },

  async upsertSubject(input: {
    id?: string;
    code: string;
    dapodik_code?: string | null;
    name: string;
    short_name?: string;
    subject_group: string;
    sort_order: number;
    is_active: boolean;
  }): Promise<Subject> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const upperCode = input.code.trim().toUpperCase();
    if (!upperCode || !input.name.trim()) {
      throw new Error("Kode dan Nama Mata Pelajaran wajib diisi.");
    }

    // Cegah penimpaan diam-diam bila guru menambah mapel baru dengan kode yang sudah ada
    if (!input.id) {
      const { data: dup } = await sb
        .from("subjects")
        .select("id, name")
        .eq("school_id", session.school_id)
        .eq("code", upperCode)
        .maybeSingle();
      if (dup) {
        throw new Error(
          `Kode mata pelajaran "${upperCode}" sudah digunakan oleh "${dup.name}". Gunakan tombol Edit pada mapel tersebut atau pilih kode lain.`
        );
      }
    }

    const resolvedDapodik =
      input.dapodik_code !== undefined
        ? input.dapodik_code?.trim() || null
        : inferDapodikSubjectCode({
            code: upperCode,
            name: input.name.trim(),
            dapodik_code: null,
          }) || DAPODIK_SD_SUBJECT_DEFAULTS[upperCode] || null;
    const canonicalSortOrder =
      input.sort_order > 0
        ? input.sort_order
        : getDapodikSubjectRank({
            code: upperCode,
            name: input.name.trim(),
            dapodik_code: resolvedDapodik,
            subject_group: input.subject_group,
            sort_order: input.sort_order,
          });
    const payload = {
      ...(input.id ? { id: input.id } : {}),
      school_id: session.school_id,
      code: upperCode,
      dapodik_code: resolvedDapodik,
      name: input.name.trim(),
      short_name: input.short_name?.trim() || null,
      subject_group: input.subject_group,
      education_level_code: session.education_level_code,
      sort_order: canonicalSortOrder,
      is_active: input.is_active,
    };
    const { data, error } = await sb
      .from("subjects")
      .upsert(payload, { onConflict: input.id ? "id" : "school_id,code" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  async deleteSubject(subjectId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    // Cegah penghapusan mapel jika sudah memiliki nilai pada semester berstatus TERKUNCI
    const { data: lockedYears, error: lyErr } = await sb
      .from("academic_years")
      .select("id, year_label, semester")
      .eq("school_id", session.school_id)
      .eq("is_final_locked", true);
    if (lyErr) throw new Error(lyErr.message);
    const lockedIds = (lockedYears ?? []).map((y) => y.id);
    if (lockedIds.length > 0) {
      const { count, error: cntErr } = await sb
        .from("student_subject_summaries")
        .select("id", { count: "exact", head: true })
        .eq("school_id", session.school_id)
        .eq("subject_id", subjectId)
        .in("academic_year_id", lockedIds);
      if (cntErr) throw new Error(cntErr.message);
      if ((count ?? 0) > 0) {
        throw new Error(
          "Mata pelajaran ini memiliki nilai pada semester berstatus TERKUNCI dan tidak dapat dihapus. Buka kunci semester terkait terlebih dahulu."
        );
      }
    }
    const { error } = await sb
      .from("subjects")
      .delete()
      .eq("id", subjectId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listCapaianPembelajaran(
    phaseCode?: string,
    _educationLevelCode?: string
  ): Promise<CapaianPembelajaran[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    let q = sb
      .from("capaian_pembelajaran")
      .select("*, regulation_versions(code, title)")
      .eq("education_level_code", "SD")
      .order("sort_order", { ascending: true })
      .order("cp_code", { ascending: true });
    if (phaseCode) q = q.eq("phase_code", phaseCode);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const rows: CapaianPembelajaran[] = (data ?? []).map((row) => {
      const regMeta = row.regulation_versions as { code?: string; title?: string } | null;
      return {
        id: row.id,
        regulation_version_id: row.regulation_version_id,
        regulation_code: regMeta?.code ?? null,
        regulation_title: regMeta?.title ?? null,
        education_level_code: row.education_level_code,
        phase_code: row.phase_code,
        subject_code: row.subject_code,
        subject_name: row.subject_name,
        element_name: row.element_name,
        cp_code: row.cp_code,
        description: row.description,
        sort_order: row.sort_order,
        school_id: (row as { school_id?: string | null }).school_id ?? null,
        is_custom: Boolean((row as { school_id?: string | null }).school_id),
      };
    });

    // Gabungkan CP Mandiri lokal (jika ada sebelum migrasi 008 dijalankan di Supabase)
    const localCustom = readLocalCustomCps(session.school_id).filter(
      (c) => !phaseCode || c.phase_code === phaseCode
    );
    const seenIds = new Set(rows.map((r) => r.id));
    for (const lc of localCustom) {
      if (!seenIds.has(lc.id)) {
        rows.unshift(lc);
      }
    }
    return rows;
  },

  async createCustomCapaianPembelajaran(input: {
    phase_code: string;
    subject_code: string;
    subject_name: string;
    element_name: string;
    cp_code?: string;
    description: string;
  }): Promise<CapaianPembelajaran> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const desc = input.description.trim();
    if (desc.length < 15) {
      throw new Error("Naskah CP Mandiri minimal 15 karakter.");
    }
    const element = input.element_name.trim() || "Mandiri";
    const subCode = input.subject_code.trim().toUpperCase() || "UMUM";
    const existingAll = await webApi.listCapaianPembelajaran(input.phase_code);
    const existingForSub = existingAll.filter(
      (c) => c.is_custom && c.subject_code.toUpperCase() === subCode
    );
    const maxM = existingForSub.reduce((max, c) => {
      const m = c.cp_code.match(/-M(\d+)$/i);
      const n = m ? Number.parseInt(m[1], 10) : 0;
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    const seq = Math.max(existingForSub.length, maxM) + 1;
    const cpCode =
      input.cp_code?.trim().toUpperCase() || `CP-${input.phase_code}-${subCode}-M${seq}`;

    // Cari regulation_version_id aktif (fallback ke ID standar seed)
    const { data: regRow } = await sb
      .from("regulation_versions")
      .select("id, code, title")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    const regId = regRow?.id ?? "reg-bskap-046-2025";
    const regCode = regRow?.code ?? "CP-MANDIRI";
    const regTitle = regRow?.title ?? null;

    const cloudId = `cp-custom-${crypto.randomUUID()}`;
    const payload = {
      id: cloudId,
      regulation_version_id: regId,
      education_level_code: "SD",
      phase_code: input.phase_code,
      subject_code: subCode,
      subject_name: input.subject_name.trim(),
      element_name: element,
      cp_code: cpCode,
      description: desc,
      sort_order: 900 + seq,
      school_id: session.school_id,
      created_by_user_id: session.user_id,
    };

    const { data, error } = await sb
      .from("capaian_pembelajaran")
      .insert(payload)
      .select("*")
      .single();

    if (!error && data) {
      return {
        id: data.id,
        regulation_version_id: data.regulation_version_id,
        regulation_code: regCode,
        regulation_title: regTitle,
        education_level_code: data.education_level_code,
        phase_code: data.phase_code,
        subject_code: data.subject_code,
        subject_name: data.subject_name,
        element_name: data.element_name,
        cp_code: data.cp_code,
        description: data.description,
        sort_order: data.sort_order,
        school_id: session.school_id,
        is_custom: true,
      };
    }

    // Hanya fallback lokal jika migrasi 008 belum dijalankan (kolom school_id tidak ada)
    const errText = error?.message || "";
    const isMissingMigration008 =
      error?.code === "42703" ||
      /column .*school_id.* does not exist|Could not find the 'school_id' column/i.test(errText);
    if (!isMissingMigration008) {
      throw new Error(errText || "Gagal menyimpan CP Mandiri ke database.");
    }

    const localItem: CapaianPembelajaran = {
      id: `cp-local-${crypto.randomUUID()}`,
      regulation_version_id: regId,
      regulation_code: "CP-MANDIRI",
      education_level_code: "SD",
      phase_code: input.phase_code,
      subject_code: subCode,
      subject_name: input.subject_name.trim(),
      element_name: element,
      cp_code: cpCode,
      description: desc,
      sort_order: 900 + seq,
      school_id: session.school_id,
      is_custom: true,
    };
    const existingLocal = readLocalCustomCps(session.school_id);
    writeLocalCustomCps(session.school_id, [localItem, ...existingLocal]);
    return localItem;
  },

  async deleteCustomCapaianPembelajaran(cpId: string): Promise<void> {
    const session = await requireWebSession();
    const existingLocal = readLocalCustomCps(session.school_id);
    const wasLocal = existingLocal.some((c) => c.id === cpId);
    if (wasLocal) {
      writeLocalCustomCps(
        session.school_id,
        existingLocal.filter((c) => c.id !== cpId)
      );
      if (cpId.startsWith("cp-local-")) return;
    }

    const sb = getSupabase();
    const { error } = await sb
      .from("capaian_pembelajaran")
      .delete()
      .eq("id", cpId)
      .eq("school_id", session.school_id);
    if (error && !wasLocal) throw new Error(error.message);
  },

  async listTujuanPembelajaran(
    academicYearId: string,
    subjectId?: string,
    gradeLevelId?: number,
    semesterFilter?: 1 | 2
  ): Promise<TujuanPembelajaran[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const ctx = await getSiblingYearContext(session.school_id, academicYearId);
    const yearIds = ctx.siblingIds.length > 0 ? ctx.siblingIds : [academicYearId];

    let q = sb
      .from("tujuan_pembelajaran")
      .select("*, subjects(name, sort_order), grade_levels(label), capaian_pembelajaran(cp_code, element_name, description)")
      .eq("school_id", session.school_id)
      .in("academic_year_id", yearIds)
      .order("target_semester", { ascending: true })
      .order("tp_code", { ascending: true });
    if (subjectId) q = q.eq("subject_id", subjectId);
    if (gradeLevelId) q = q.eq("grade_level_id", gradeLevelId);
    if (semesterFilter) q = q.eq("target_semester", semesterFilter);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    // Deduplikasi aman jika ada tp_code sama di 2 UUID semester pada year_label yang sama
    const dedup = new Map<string, TujuanPembelajaran>();
    for (const row of data ?? []) {
      const cp = unwrapOne(
        row.capaian_pembelajaran as unknown as
          | { cp_code?: string; element_name?: string; description?: string }
          | { cp_code?: string; element_name?: string; description?: string }[]
          | null
      );
      const item: TujuanPembelajaran = {
        id: row.id,
        school_id: row.school_id,
        academic_year_id: row.academic_year_id,
        subject_id: row.subject_id,
        subject_name: (row.subjects as { name?: string } | null)?.name ?? null,
        grade_level_id: row.grade_level_id,
        grade_label: (row.grade_levels as { label?: string } | null)?.label ?? null,
        cp_id: row.cp_id,
        cp_code: cp?.cp_code ?? null,
        cp_element: cp?.element_name ?? null,
        cp_description: cp?.description ?? null,
        tp_code: row.tp_code,
        description: row.description,
        target_semester: row.target_semester,
        is_active: row.is_active,
      };
      // Sertakan target_semester agar TP dengan kode sama di Semester 1 dan Semester 2 tidak saling menyembunyikan
      const key = `${item.subject_id}:${item.grade_level_id}:${item.target_semester}:${item.tp_code.toUpperCase()}`;
      const existing = dedup.get(key);
      if (!existing || item.academic_year_id === academicYearId) {
        dedup.set(key, item);
      }
    }
    return Array.from(dedup.values());
  },

  async upsertTujuanPembelajaran(input: {
    id?: string;
    academic_year_id: string;
    subject_id: string;
    grade_level_id: number;
    cp_id?: string;
    tp_code: string;
    description: string;
    target_semester: number;
  }): Promise<TujuanPembelajaran> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const ctx = await getSiblingYearContext(session.school_id, input.academic_year_id);

    let routedYearId =
      (!input.id && ctx.bySemester[input.target_semester]?.id) || input.academic_year_id;

    if (input.id) {
      const { data: existingTp, error: exTpErr } = await sb
        .from("tujuan_pembelajaran")
        .select("academic_year_id")
        .eq("id", input.id)
        .eq("school_id", session.school_id)
        .maybeSingle();
      if (exTpErr) throw new Error(exTpErr.message);
      if (existingTp?.academic_year_id) {
        await assertAcademicYearUnlocked(existingTp.academic_year_id);
        routedYearId = ctx.bySemester[input.target_semester]?.id || existingTp.academic_year_id;
      }
    }
    await assertAcademicYearUnlocked(input.academic_year_id);
    if (routedYearId !== input.academic_year_id) {
      await assertAcademicYearUnlocked(routedYearId);
    }

    const safeCpId =
      input.cp_id && !input.cp_id.startsWith("cp-local-") ? input.cp_id : null;

    const payload = {
      ...(input.id ? { id: input.id } : {}),
      school_id: session.school_id,
      academic_year_id: routedYearId,
      subject_id: input.subject_id,
      grade_level_id: input.grade_level_id,
      cp_id: safeCpId,
      tp_code: input.tp_code.trim(),
      description: input.description.trim(),
      target_semester: input.target_semester,
      created_by_user_id: session.user_id,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await sb
      .from("tujuan_pembelajaran")
      .upsert(payload, {
        onConflict: input.id
          ? "id"
          : "school_id,academic_year_id,subject_id,grade_level_id,tp_code",
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505" || /duplicate key/i.test(error.message)) {
        throw new Error(
          `Kode TP "${input.tp_code.trim()}" sudah dipakai pada semester target tersebut. Gunakan kode TP lain.`
        );
      }
      throw new Error(error.message);
    }
    return data;
  },

  async generateTpFromCp(input: {
    academic_year_id: string;
    subject_id: string;
    cp_id?: string;
    custom_cp_text?: string;
    grade_level_ids: number[];
    semester_mode: "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT";
    max_chars?: number;
    style?: "RAPOR" | "ATP";
  }): Promise<GeneratedTpPreview> {
    const session = await requireWebSession();
    const sb = getSupabase();

    const { data: sub, error: subErr } = await sb
      .from("subjects")
      .select("code")
      .eq("id", input.subject_id)
      .eq("school_id", session.school_id)
      .single();
    if (subErr || !sub) throw new Error("Mata pelajaran tidak ditemukan.");

    let sourceCpCode: string | null = null;
    let sourceElement: string | null = null;
    let cpText = input.custom_cp_text?.trim() ?? "";

    if (input.cp_id) {
      if (input.cp_id.startsWith("cp-local-")) {
        const localRow = readLocalCustomCps(session.school_id).find((c) => c.id === input.cp_id);
        if (localRow) {
          sourceCpCode = localRow.cp_code;
          sourceElement = localRow.element_name;
          if (!cpText) cpText = localRow.description;
        }
      } else {
        const { data: cpRow } = await sb
          .from("capaian_pembelajaran")
          .select("cp_code, element_name, description")
          .eq("id", input.cp_id)
          .maybeSingle();
        if (cpRow) {
          sourceCpCode = cpRow.cp_code;
          sourceElement = cpRow.element_name;
          if (!cpText) cpText = cpRow.description;
        }
      }
    }

    if (!cpText) {
      throw new Error("Pilih CP Induk atau masukkan teks CP terlebih dahulu.");
    }

    const { data: gradeRows } = await sb
      .from("grade_levels")
      .select("id, grade_number, label")
      .in("id", input.grade_level_ids);

    const ctx = await getSiblingYearContext(session.school_id, input.academic_year_id);
    const yearIds = ctx.siblingIds.length > 0 ? ctx.siblingIds : [input.academic_year_id];
    const { data: existingTps } = await sb
      .from("tujuan_pembelajaran")
      .select("grade_level_id, tp_code")
      .eq("school_id", session.school_id)
      .in("academic_year_id", yearIds)
      .eq("subject_id", input.subject_id)
      .in("grade_level_id", input.grade_level_ids);

    const existingCodesByGrade: Record<number, string[]> = {};
    for (const row of existingTps ?? []) {
      existingCodesByGrade[row.grade_level_id] ??= [];
      existingCodesByGrade[row.grade_level_id].push(row.tp_code);
    }

    return generateTpPreviewFromCp({
      cpText,
      sourceCpCode,
      sourceElement,
      subjectCode: sub.code,
      grades: gradeRows ?? [],
      existingCodesByGrade,
      semesterMode: input.semester_mode,
      activeSemester: ctx.current?.semester === 2 ? 2 : 1,
      maxChars: input.max_chars ?? 100,
      style: input.style ?? "RAPOR",
    });
  },

  async batchUpsertTujuanPembelajaran(
    items: {
      academic_year_id: string;
      subject_id: string;
      grade_level_id: number;
      cp_id?: string;
      tp_code: string;
      description: string;
      target_semester: number;
    }[]
  ): Promise<TujuanPembelajaran[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const ctx = items[0]?.academic_year_id
      ? await getSiblingYearContext(session.school_id, items[0].academic_year_id)
      : { current: null, siblingIds: [], bySemester: {} as Record<number, AcademicYear> };
    const now = new Date().toISOString();
    const rows = items
      .filter((i) => i.tp_code.trim() && i.description.trim())
      .map((i) => ({
        school_id: session.school_id,
        academic_year_id: ctx.bySemester[i.target_semester]?.id || i.academic_year_id,
        subject_id: i.subject_id,
        grade_level_id: i.grade_level_id,
        cp_id: i.cp_id && !i.cp_id.startsWith("cp-local-") ? i.cp_id : null,
        tp_code: i.tp_code.trim(),
        description: i.description.trim(),
        target_semester: i.target_semester,
        created_by_user_id: session.user_id,
        updated_at: now,
      }));
    if (rows.length === 0) throw new Error("Tidak ada TP yang dipilih untuk disimpan.");

    // Pastikan seluruh semester target (termasuk semester pasangan pada Auto Split) tidak terkunci
    const targetYearIds = Array.from(new Set(rows.map((r) => r.academic_year_id)));
    for (const yId of targetYearIds) {
      await assertAcademicYearUnlocked(yId);
    }

    // Cegah duplikat kode TP pada semester & kelas yang sama agar upsert PostgreSQL tidak gagal
    const seenKeys = new Set<string>();
    for (const r of rows) {
      const key = `${r.academic_year_id}|${r.subject_id}|${r.grade_level_id}|${r.tp_code.toUpperCase()}`;
      if (seenKeys.has(key)) {
        throw new Error(
          `Terdapat kode TP ganda ("${r.tp_code}") pada Semester ${r.target_semester}. Ubah salah satu kode TP sebelum menyimpan.`
        );
      }
      seenKeys.add(key);
    }

    const { data, error } = await sb
      .from("tujuan_pembelajaran")
      .upsert(rows, {
        onConflict: "school_id,academic_year_id,subject_id,grade_level_id,tp_code",
      })
      .select("*");
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async deleteTujuanPembelajaran(tpId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: row, error: rowErr } = await sb
      .from("tujuan_pembelajaran")
      .select("academic_year_id, subject_id")
      .eq("id", tpId)
      .eq("school_id", session.school_id)
      .maybeSingle();
    if (rowErr) throw new Error(rowErr.message);
    if (row?.academic_year_id) {
      await assertAcademicYearUnlocked(row.academic_year_id);
    }
    // Cek terlebih dahulu apakah ada nilai asesmen terkait TP ini pada semester lain yang terkunci
    const { data: linkedAsms, error: linkErr } = await sb
      .from("assessments")
      .select("id")
      .eq("school_id", session.school_id)
      .eq("tp_id", tpId);
    if (
      linkErr &&
      !linkErr.message.toLowerCase().includes("does not exist") &&
      !linkErr.message.toLowerCase().includes("schema cache")
    ) {
      throw new Error(linkErr.message);
    }
    const linkedAsmIds = (linkedAsms ?? []).map((a) => a.id).filter(Boolean);
    if (linkedAsmIds.length > 0) {
      const { data: scoreEnrs } = await sb
        .from("student_scores")
        .select("student_enrollment_id")
        .eq("school_id", session.school_id)
        .in("assessment_id", linkedAsmIds);
      const enrIds = Array.from(
        new Set((scoreEnrs ?? []).map((s) => s.student_enrollment_id).filter(Boolean))
      );
      if (enrIds.length > 0) {
        const { data: enrYears, error: eyErr } = await sb
          .from("student_enrollments")
          .select("academic_year_id")
          .eq("school_id", session.school_id)
          .in("id", enrIds);
        if (eyErr) throw new Error(eyErr.message);
        const siblingYearIds = Array.from(
          new Set(
            (enrYears ?? [])
              .map((e) => e.academic_year_id)
              .filter((yid) => yid && yid !== row?.academic_year_id)
          )
        );
        for (const yid of siblingYearIds) {
          await assertAcademicYearUnlocked(yid);
        }
      }
    }
    // Mirroring TP -> SLM: hapus kolom SUMATIF_TP terkait secara eksplisit (defense-in-depth bersama FK ON DELETE CASCADE migrasi 017)
    const { error: asmErr } = await sb
      .from("assessments")
      .delete()
      .eq("school_id", session.school_id)
      .eq("tp_id", tpId);
    if (
      asmErr &&
      !asmErr.message.toLowerCase().includes("does not exist") &&
      !asmErr.message.toLowerCase().includes("schema cache")
    ) {
      throw new Error(asmErr.message);
    }
    const { error } = await sb
      .from("tujuan_pembelajaran")
      .delete()
      .eq("id", tpId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);

    // Pertahanan berlapis (selain trigger DB migrasi 010): bersihkan UUID TP terhapus dari array optimal_tp_ids/improvement_tp_ids
    if (row?.subject_id) {
      const { data: affected, error: affErr } = await sb
        .from("student_subject_summaries")
        .select("id, optimal_tp_ids, improvement_tp_ids")
        .eq("school_id", session.school_id)
        .eq("subject_id", row.subject_id);
      if (affErr) throw new Error(affErr.message);
      for (const s of affected ?? []) {
        const opt: string[] = Array.isArray(s.optimal_tp_ids) ? s.optimal_tp_ids : [];
        const imp: string[] = Array.isArray(s.improvement_tp_ids) ? s.improvement_tp_ids : [];
        if (opt.includes(tpId) || imp.includes(tpId)) {
          const nextOpt = opt.filter((id) => id !== tpId);
          const nextImp = imp.filter((id) => id !== tpId);
          const { error: updErr } = await sb
            .from("student_subject_summaries")
            .update({
              optimal_tp_ids: nextOpt,
              improvement_tp_ids: nextImp,
              highest_tp_id: nextOpt[0] ?? null,
              lowest_tp_id: nextImp[0] ?? null,
            })
            .eq("id", s.id)
            .eq("school_id", session.school_id);
          if (updErr) throw new Error(updErr.message);
        }
      }
    }
  },

  async listClassGroups(academicYearId: string): Promise<ClassGroup[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const [{ data: classes, error }, { data: enrollments, error: enrErr }] = await Promise.all([
      sb
        .from("class_groups")
        .select("*, grade_levels(label, phase_code)")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .order("name", { ascending: true }),
      sb
        .from("student_enrollments")
        .select("class_group_id")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId),
    ]);
    if (error) throw new Error(error.message);
    if (enrErr) throw new Error(enrErr.message);

    const teacherIds = Array.from(
      new Set(
        (classes ?? [])
          .map((c) => c.homeroom_teacher_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const teacherMap = new Map<string, { full_name: string; nip: string | null }>();
    if (teacherIds.length > 0) {
      const { data: teachers } = await sb
        .from("users")
        .select("id, full_name, nip")
        .in("id", teacherIds);
      for (const t of teachers ?? []) {
        if (t.id && t.full_name) {
          teacherMap.set(t.id, { full_name: t.full_name, nip: t.nip ?? null });
        }
      }
    }

    const counts = new Map<string, number>();
    for (const e of enrollments ?? []) {
      counts.set(e.class_group_id, (counts.get(e.class_group_id) ?? 0) + 1);
    }
    return (classes ?? []).map((c) => {
      const gl = unwrapOne(c.grade_levels as { label?: string; phase_code?: string } | null);
      const tInfo = c.homeroom_teacher_id ? teacherMap.get(c.homeroom_teacher_id) : undefined;
      return {
        id: c.id,
        school_id: c.school_id,
        academic_year_id: c.academic_year_id,
        grade_level_id: c.grade_level_id,
        grade_label: gl?.label ?? null,
        phase_code: gl?.phase_code ?? null,
        name: c.name,
        homeroom_teacher_id: c.homeroom_teacher_id,
        homeroom_teacher_name: tInfo?.full_name ?? session.full_name,
        homeroom_teacher_nip: tInfo?.nip ?? session.nip ?? null,
        capacity: c.capacity ?? 36,
        student_count: counts.get(c.id) ?? 0,
      };
    });
  },

  async upsertClassGroup(input: {
    id?: string;
    academic_year_id: string;
    grade_level_id: number;
    name: string;
    homeroom_teacher_id?: string;
    capacity: number;
  }): Promise<ClassGroup> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("class_groups")
      .upsert(
        {
          ...(input.id ? { id: input.id } : {}),
          school_id: session.school_id,
          academic_year_id: input.academic_year_id,
          grade_level_id: input.grade_level_id,
          name: input.name.trim(),
          homeroom_teacher_id: input.homeroom_teacher_id || session.user_id,
          capacity: input.capacity || 36,
        },
        { onConflict: input.id ? "id" : "school_id,academic_year_id,name" }
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return { ...data, student_count: 0 };
  },

  async ensureActiveClass(academicYearId: string): Promise<ClassGroup> {
    const session = await requireWebSession();
    const existing = await webApi.listClassGroups(academicYearId);
    if (existing.length > 0) {
      if (existing[0].student_count === 0) {
        await syncStudentsFromSiblingSemester(session.school_id, academicYearId, existing[0].id);
        const reloaded = await webApi.listClassGroups(academicYearId);
        if (reloaded.length > 0) return reloaded[0];
      }
      return existing[0];
    }

    const sb = getSupabase();
    const grades = await webApi.listGradeLevels();

    // Cek kelas dari semester saudara (year_label sama) dulu agar konsisten Sem 1 <-> Sem 2
    const ctx = await getSiblingYearContext(session.school_id, academicYearId);
    const otherId = ctx.siblingIds.find((id) => id !== academicYearId);
    let prevClass: { grade_level_id: number; name: string } | null = null;
    if (otherId) {
      const { data: sibCls } = await sb
        .from("class_groups")
        .select("grade_level_id, name")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", otherId)
        .limit(1)
        .maybeSingle();
      if (sibCls) prevClass = sibCls;
    }
    if (!prevClass) {
      const { data: anyPrev } = await sb
        .from("class_groups")
        .select("grade_level_id, name")
        .eq("school_id", session.school_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (anyPrev) prevClass = anyPrev;
    }

    const defaultGrade =
      grades.find((g) => g.id === prevClass?.grade_level_id) ??
      grades.find((g) => g.grade_number === 4) ??
      grades[0];

    if (!defaultGrade) {
      throw new Error("Master tingkat kelas SD belum tersedia di database.");
    }

    const created = await webApi.upsertClassGroup({
      academic_year_id: academicYearId,
      grade_level_id: defaultGrade.id,
      name: prevClass?.name || defaultGrade.label,
      homeroom_teacher_id: session.user_id,
      capacity: 36,
    });
    await syncStudentsFromSiblingSemester(session.school_id, academicYearId, created.id);
    const afterSync = await webApi.listClassGroups(academicYearId);
    if (afterSync.length > 0) return afterSync[0];
    return {
      ...created,
      grade_label: defaultGrade.label,
      phase_code: defaultGrade.phase_code,
    };
  },

  async updateActiveClass(input: {
    id?: string;
    academic_year_id: string;
    grade_level_id: number;
    name: string;
  }): Promise<ClassGroup> {
    await assertAcademicYearUnlocked(input.academic_year_id);
    const updated = await webApi.upsertClassGroup({
      id: input.id,
      academic_year_id: input.academic_year_id,
      grade_level_id: input.grade_level_id,
      name: input.name,
      capacity: 36,
    });
    const grades = await webApi.listGradeLevels();
    const gl = grades.find((g) => g.id === updated.grade_level_id);
    return {
      ...updated,
      grade_label: gl?.label ?? null,
      phase_code: gl?.phase_code ?? null,
    };
  },

  async buildStudentsTemplateExcelBuffer(
    studentsToPrefill?: Student[],
    fileNameOverride?: string
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const session = await requireWebSession();
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "E-RAPORT By WanDrone APP";
    const ws = wb.addWorksheet("Data Siswa", {
      views: [{ state: "frozen", ySplit: 4 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
    });

    const thinBorder = {
      top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    };
    const headerBorder = {
      top: { style: "medium" as const, color: { argb: "FF0A0E16" } },
      left: { style: "thin" as const, color: { argb: "FF0A0E16" } },
      bottom: { style: "medium" as const, color: { argb: "FF0A0E16" } },
      right: { style: "thin" as const, color: { argb: "FF0A0E16" } },
    };

    const formatDdMmYyyy = (iso: string | null | undefined): string => {
      if (!iso) return "";
      const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
    };

    ws.mergeCells("A1:M1");
    ws.getCell("A1").value = studentsToPrefill?.length
      ? "DATA PESERTA DIDIK SD — E-RAPORT WANDRONE"
      : "TEMPLATE IMPORT PESERTA DIDIK SD — E-RAPORT BY WANDRONE APP";
    ws.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
    ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
    ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 28;

    ws.mergeCells("A2:M2");
    ws.getCell("A2").value = `Satuan Pendidikan: ${session.school_name} | Format Tanggal Lahir: DD/MM/YYYY (contoh: 14/05/2016)`;
    ws.getCell("A2").font = { italic: true, size: 10, color: { argb: "FF0F766E" } };
    ws.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDFA" } };
    ws.getCell("A2").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(2).height = 22;

    ws.getRow(3).height = 8;

    const headers = [
      "No Absen",
      "NIS",
      "NISN",
      "NIK",
      "Nama Lengkap Siswa",
      "L/P",
      "Tempat Lahir",
      "Tanggal Lahir (DD/MM/YYYY)",
      "Agama",
      "Alamat",
      "Nama Ayah",
      "Nama Ibu",
      "No HP Wali",
    ];
    const headerRow = ws.addRow(headers);
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = headerBorder;
    });

    const styleStudentRow = (rowObj: ReturnType<typeof ws.addRow>, zebra: boolean, isSample = false) => {
      rowObj.height = 22;
      for (let c = 1; c <= 13; c++) {
        const cell = rowObj.getCell(c);
        cell.border = thinBorder;
        if (isSample) {
          cell.font = { italic: true, size: 10, color: { argb: "FF475569" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } };
        } else if (zebra) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
        cell.alignment = {
          vertical: "middle",
          horizontal: c === 1 || c === 6 || c === 8 ? "center" : "left",
        };
        if ([2, 3, 4, 8, 13].includes(c)) {
          cell.numFmt = "@";
        }
        if (c === 6) {
          cell.dataValidation = {
            type: "list",
            allowBlank: true,
            formulae: ['"L,P"'],
          };
        }
      }
    };

    if (studentsToPrefill && studentsToPrefill.length > 0) {
      studentsToPrefill.forEach((stu, idx) => {
        const rowObj = ws.addRow([
          stu.attendance_number ?? idx + 1,
          sanitizeExcelText(stu.nis ?? ""),
          sanitizeExcelText(stu.nisn ?? ""),
          sanitizeExcelText(stu.nik ?? ""),
          sanitizeExcelText(stu.full_name),
          stu.gender,
          sanitizeExcelText(stu.birth_place ?? ""),
          formatDdMmYyyy(stu.birth_date),
          sanitizeExcelText(stu.religion ?? ""),
          sanitizeExcelText(stu.address ?? ""),
          sanitizeExcelText(stu.father_name ?? ""),
          sanitizeExcelText(stu.mother_name ?? ""),
          sanitizeExcelText(stu.guardian_phone ?? ""),
        ]);
        styleStudentRow(rowObj, idx % 2 === 1);
      });
    } else {
      const sampleRow = ws.addRow([
        1,
        "2026001",
        "0123456789",
        "1610011405160001",
        "Contoh: Ahmad Fauzan",
        "L",
        "Bandung",
        "14/05/2016",
        "Islam",
        "Jl. Pendidikan No. 10",
        "Budi Santoso",
        "Siti Aminah",
        "081234567890",
      ]);
      styleStudentRow(sampleRow, false, true);

      for (let r = 0; r < 35; r++) {
        const emptyRow = ws.addRow(["", "", "", "", "", "", "", "", "", "", "", "", ""]);
        styleStudentRow(emptyRow, r % 2 === 1);
      }
    }

    const widths = [10, 15, 16, 20, 30, 8, 18, 22, 14, 30, 22, 22, 18];
    widths.forEach((w, idx) => {
      ws.getColumn(idx + 1).width = w;
    });

    const guide = wb.addWorksheet("Panduan Pengisian");
    guide.addRow(["PANDUAN PENGISIAN TEMPLATE PESERTA DIDIK — E-RAPORT SD"]);
    guide.getRow(1).font = { bold: true, size: 12, color: { argb: "FF0A0E16" } };
    const rules = [
      "1. Kolom wajib diisi: Nama Lengkap Siswa (kolom E) dan Jenis Kelamin L/P (kolom F).",
      "2. Baris contoh berwarna kuning pada template kosong akan otomatis dilewati saat impor.",
      "3. Format Tanggal Lahir mendukung DD/MM/YYYY (contoh: 14/05/2016), YYYY-MM-DD, maupun 14 Mei 2016.",
      "4. Kolom NIS, NISN, NIK, dan No HP diformat Teks (@) agar angka nol di depan tidak hilang.",
      "5. File hasil ekspor siswa bisa diedit di Excel lalu diimpor ulang tanpa kehilangan data.",
    ];
    rules.forEach((txt) => {
      const r = guide.addRow([txt]);
      r.height = 20;
    });
    guide.getColumn(1).width = 88;

    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const fileName = fileNameOverride || buildTemplateSiswaExcelFileName();
    return { fileName, buffer: buf };
  },

  async exportStudentsTemplateExcel(
    studentsToPrefill?: Student[],
    fileNameOverride?: string
  ): Promise<string> {
    const { fileName, buffer } = await webApi.buildStudentsTemplateExcelBuffer(
      studentsToPrefill,
      fileNameOverride
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async buildStudentsDataExcelBuffer(
    academicYearId: string,
    classGroupId: string,
    className: string
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const [list, years] = await Promise.all([
      webApi.listStudents(academicYearId, classGroupId),
      webApi.listAcademicYears(),
    ]);
    const year = years.find((y) => y.id === academicYearId) ?? null;
    return webApi.buildStudentsTemplateExcelBuffer(
      list,
      buildDataSiswaExcelFileName({ className, academicYear: year })
    );
  },

  async exportStudentsDataExcel(
    academicYearId: string,
    classGroupId: string,
    className: string
  ): Promise<string> {
    const { fileName, buffer } = await webApi.buildStudentsDataExcelBuffer(
      academicYearId,
      classGroupId,
      className
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async pickAndParseStudentsExcel(
    academicYearId: string,
    classGroupId: string,
    mode: "erapor" | "excel"
  ): Promise<{
    fileName: string;
    parsed: ParsedStudentsExcelResult;
    existingStudents: Student[];
  } | null> {
    await assertAcademicYearUnlocked(academicYearId);
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const buf = await file.arrayBuffer();
    const parsed = await parseStudentsExcelWithMeta(buf, {
      allowPositionalFallback: mode === "excel",
    });

    const session = await requireWebSession();
    const [enrolledYearStudents, schoolStudents] = await Promise.all([
      webApi.listStudents(academicYearId),
      fetchAllSchoolStudents(session.school_id),
    ]);

    const enrolledById = new Map(enrolledYearStudents.map((s) => [s.id, s]));
    const merged: Student[] = schoolStudents.map((stu) => {
      const enr = enrolledById.get(stu.id);
      if (!enr) return stu;
      return {
        ...stu,
        enrollment_id: enr.enrollment_id,
        class_group_id: enr.class_group_id,
        class_name: enr.class_name,
        attendance_number: enr.attendance_number,
      };
    });

    // Prioritaskan siswa kelas aktif di urutan terdepan
    merged.sort((a, b) => {
      const score = (s: Student) =>
        s.class_group_id === classGroupId ? 0 : s.class_group_id ? 1 : 2;
      return score(a) - score(b);
    });

    return {
      fileName: file.name,
      parsed,
      existingStudents: merged,
    };
  },

  async applyStudentImportPlan(params: {
    academicYearId: string;
    classGroupId: string;
    rows: StudentExcelImportRow[];
    existingStudents: Student[];
    skipAttendanceOverwrite?: boolean;
  }): Promise<ExcelImportResult> {
    await assertAcademicYearUnlocked(params.academicYearId);
    const existingById = new Map(params.existingStudents.map((s) => [s.id, s]));

    const errors: string[] = [];
    const updatedDetails: ExcelImportUpdateDetail[] = [];
    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let successRows = 0;

    for (const row of params.rows) {
      if (row.decision === "skip") {
        skippedCount++;
        continue;
      }

      let targetStudent: Student | undefined;
      if (row.decision === "pair_manual") {
        if (!row.manualPairStudentId) {
          skippedCount++;
          continue;
        }
        targetStudent = existingById.get(row.manualPairStudentId);
        if (!targetStudent) {
          errors.push(`${row.incoming.full_name}: Siswa pasangan manual tidak ditemukan.`);
          continue;
        }
      } else if (row.decision !== "import_new" && row.matchedStudent) {
        targetStudent = row.matchedStudent;
      }

      const inc = row.incoming;
      const fillEmptyOnly = row.decision === "update_fill_empty";
      const enrollOnly = row.decision === "enroll_only";

      const pickStr = (incVal?: string, curVal?: string | null): string | undefined => {
        if (enrollOnly) return curVal?.trim() || undefined;
        if (fillEmptyOnly) return curVal?.trim() || incVal?.trim() || undefined;
        return incVal?.trim() || curVal?.trim() || undefined;
      };

      const resolvedName = enrollOnly || fillEmptyOnly
        ? targetStudent?.full_name || inc.full_name
        : inc.full_name || targetStudent?.full_name || "";
      const resolvedGender: "L" | "P" = enrollOnly || fillEmptyOnly
        ? targetStudent?.gender || inc.gender || "L"
        : inc.gender ?? targetStudent?.gender ?? "L";
      const resolvedAbsen = enrollOnly || fillEmptyOnly || params.skipAttendanceOverwrite
        ? targetStudent?.attendance_number ?? row.assignedAttendanceNumber
        : row.assignedAttendanceNumber ?? targetStudent?.attendance_number ?? undefined;

      try {
        await webApi.upsertStudent({
          id: targetStudent?.id,
          academic_year_id: params.academicYearId,
          class_group_id: params.classGroupId,
          attendance_number: resolvedAbsen,
          nis: pickStr(inc.nis, targetStudent?.nis),
          nisn: pickStr(inc.nisn, targetStudent?.nisn),
          nik: pickStr(inc.nik, targetStudent?.nik),
          full_name: resolvedName,
          gender: resolvedGender,
          birth_place: pickStr(inc.birth_place, targetStudent?.birth_place),
          birth_date: pickStr(inc.birth_date, targetStudent?.birth_date),
          religion: pickStr(inc.religion, targetStudent?.religion),
          address: pickStr(inc.address, targetStudent?.address),
          father_name: pickStr(inc.father_name, targetStudent?.father_name),
          mother_name: pickStr(inc.mother_name, targetStudent?.mother_name),
          guardian_phone: pickStr(inc.guardian_phone, targetStudent?.guardian_phone),
        });

        successRows++;
        if (!targetStudent) {
          addedCount++;
          updatedDetails.push({
            student_name: resolvedName,
            nisn: inc.nisn || null,
            action: "added",
            changes: ["Ditambahkan sebagai peserta didik baru"],
          });
        } else if (enrollOnly) {
          updatedCount++;
          updatedDetails.push({
            student_name: resolvedName,
            nisn: targetStudent.nisn || inc.nisn || null,
            action: "enrolled",
            changes: ["Didaftarkan ke kelas aktif tanpa mengubah biodata"],
          });
        } else {
          updatedCount++;
          const appliedDiffs = row.fieldDiffs
            .filter((d) => (!fillEmptyOnly ? true : d.isFillEmpty))
            .map((d) =>
              d.isFillEmpty
                ? `Lengkapi ${d.label}: ${d.newValue}`
                : `${d.label}: ${d.oldValue} → ${d.newValue}`
            );
          updatedDetails.push({
            student_name: resolvedName,
            nisn: pickStr(inc.nisn, targetStudent.nisn) || null,
            action: "updated",
            changes:
              appliedDiffs.length > 0
                ? appliedDiffs
                : ["Biodata & pendaftaran kelas diperbarui"],
          });
        }
      } catch (e) {
        errors.push(`${inc.full_name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    return {
      total_rows: params.rows.length,
      success_rows: successRows,
      failed_rows: errors.length,
      errors,
      added_count: addedCount,
      updated_count: updatedCount,
      skipped_count: skippedCount,
      updated_details: updatedDetails,
    };
  },

  async pickAndParseEraporTpExcel(
    academicYearId: string,
    subjectId: string,
    activeGrade: GradeLevel
  ): Promise<TpImportPreviewData | null> {
    await assertAcademicYearUnlocked(academicYearId);
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: ayRow } = await sb
      .from("academic_years")
      .select("semester")
      .eq("id", academicYearId)
      .eq("school_id", session.school_id)
      .maybeSingle();
    const defaultSem: 1 | 2 = ayRow?.semester === 2 ? 2 : 1;

    const parsed = await parseTpsFromEraporExcel(await file.arrayBuffer(), defaultSem);
    const existingTps = await webApi.listTujuanPembelajaran(
      academicYearId,
      subjectId,
      activeGrade.id
    );
    const existingSet = new Set(
      existingTps.map(
        (t) => `${t.target_semester}::${t.description.trim().toLowerCase().replace(/\s+/g, " ")}`
      )
    );

    const maxExistingNum = existingTps.reduce((max, t) => {
      const m = t.tp_code.match(/(\d+)\s*$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    let nextNum = maxExistingNum + 1;

    const seenInFile = new Set<string>();
    const rows: TpImportPreviewRow[] = parsed.map((row, idx) => {
      const desc = row.description.trim();
      const key = `${row.semester}::${desc.toLowerCase().replace(/\s+/g, " ")}`;
      const isDuplicate = existingSet.has(key) || seenInFile.has(key);
      if (!isDuplicate) {
        seenInFile.add(key);
      }
      return {
        rowKey: `tp-${idx}-${row.semester}`,
        tingkat: row.tingkat,
        fase: row.fase,
        semester: row.semester,
        description: desc,
        isDuplicate,
        tpCode: isDuplicate ? "-" : `TP-${String(nextNum++).padStart(2, "0")}`,
      };
    });

    return {
      fileName: file.name,
      rows,
      existingCount: existingTps.length,
    };
  },

  async applyEraporTpImportPlan(params: {
    academicYearId: string;
    subjectId: string;
    gradeLevelId: number;
    rows: TpImportPreviewRow[];
  }): Promise<{ importedCount: number; skippedDuplicates: number }> {
    await assertAcademicYearUnlocked(params.academicYearId);
    const existingTps = await webApi.listTujuanPembelajaran(
      params.academicYearId,
      params.subjectId,
      params.gradeLevelId
    );
    const existingSet = new Set(
      existingTps.map(
        (t) => `${t.target_semester}::${t.description.trim().toLowerCase().replace(/\s+/g, " ")}`
      )
    );

    const maxExistingNum = existingTps.reduce((max, t) => {
      const m = t.tp_code.match(/(\d+)\s*$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    let nextNum = maxExistingNum + 1;
    const toCreate: {
      academic_year_id: string;
      subject_id: string;
      grade_level_id: number;
      tp_code: string;
      description: string;
      target_semester: number;
    }[] = [];
    let skippedDuplicates = 0;

    for (const row of params.rows) {
      const desc = row.description.trim();
      const key = `${row.semester}::${desc.toLowerCase().replace(/\s+/g, " ")}`;
      if (row.isDuplicate || existingSet.has(key)) {
        skippedDuplicates++;
        continue;
      }
      existingSet.add(key);
      toCreate.push({
        academic_year_id: params.academicYearId,
        subject_id: params.subjectId,
        grade_level_id: params.gradeLevelId,
        tp_code: `TP-${String(nextNum).padStart(2, "0")}`,
        description: desc,
        target_semester: row.semester,
      });
      nextNum++;
    }

    if (toCreate.length > 0) {
      await webApi.batchUpsertTujuanPembelajaran(toCreate);
    }

    return {
      importedCount: toCreate.length,
      skippedDuplicates,
    };
  },

  async buildEraporTpExcelBuffer(params: {
    subject: Subject;
    tps: TujuanPembelajaran[];
    activeGrade: GradeLevel;
    className?: string;
    templateBuffer?: ArrayBuffer | null;
  }): Promise<{
    fileName: string;
    buffer: ArrayBuffer;
    exportedCount: number;
    truncatedCount: number;
    droppedCount: number;
  }> {
    const res = await buildEraporTpExcel(params);
    const fileName = params.className
      ? buildEraporTpExcelFileName({
          subjectName: params.subject.name,
          className: params.className,
        })
      : res.fileName;
    return {
      fileName,
      buffer: res.buffer,
      exportedCount: res.exportedCount,
      truncatedCount: res.truncatedCount,
      droppedCount: res.droppedCount,
    };
  },

  async downloadEraporTpExcel(params: {
    subject: Subject;
    tps: TujuanPembelajaran[];
    activeGrade: GradeLevel;
    className?: string;
    templateBuffer?: ArrayBuffer | null;
  }): Promise<{ fileName: string; exportedCount: number; truncatedCount: number; droppedCount: number }> {
    const res = await webApi.buildEraporTpExcelBuffer(params);
    triggerExcelDownload(res.buffer, res.fileName);
    return {
      fileName: res.fileName,
      exportedCount: res.exportedCount,
      truncatedCount: res.truncatedCount,
      droppedCount: res.droppedCount,
    };
  },

  async listAllSchoolStudents(): Promise<Student[]> {
    const session = await requireWebSession();
    return fetchAllSchoolStudents(session.school_id);
  },

  async listStudents(academicYearId: string, classGroupId?: string): Promise<Student[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    let q = sb
      .from("student_enrollments")
      .select("id, class_group_id, attendance_number, class_groups(name), students(*)")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .order("attendance_number", { ascending: true });
    if (classGroupId) q = q.eq("class_group_id", classGroupId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? [])
      .map((row) => {
        const st = unwrapOne(row.students as unknown as Student | null);
        if (!st) return null;
        const cg = unwrapOne(row.class_groups as { name?: string } | null);
        return {
          ...st,
          enrollment_id: row.id,
          class_group_id: row.class_group_id,
          class_name: cg?.name ?? null,
          attendance_number: row.attendance_number,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null) as Student[];
  },

  async upsertStudent(input: {
    id?: string;
    academic_year_id: string;
    class_group_id?: string;
    attendance_number?: number;
    nis?: string;
    nisn?: string;
    nik?: string;
    full_name: string;
    gender: "L" | "P";
    birth_place?: string;
    birth_date?: string;
    religion?: string;
    address?: string;
    father_name?: string;
    mother_name?: string;
    guardian_phone?: string;
    status?: string;
  }): Promise<Student> {
    const session = await requireWebSession();
    if (input.academic_year_id) {
      await assertAcademicYearUnlocked(input.academic_year_id);
    }
    const cleanName = input.full_name.trim();
    if (!cleanName) throw new Error("Nama lengkap siswa wajib diisi.");
    const isNewStudent = !input.id;
    const sb = getSupabase();
    const { data: student, error } = await sb
      .from("students")
      .upsert(
        {
          ...(input.id ? { id: input.id } : {}),
          school_id: session.school_id,
          nis: input.nis?.trim() || null,
          nisn: input.nisn?.trim() || null,
          nik: input.nik?.trim() || null,
          full_name: cleanName,
          gender: input.gender === "P" ? "P" : "L",
          birth_place: input.birth_place?.trim() || null,
          birth_date: input.birth_date || null,
          religion: input.religion?.trim() || null,
          address: input.address?.trim() || null,
          father_name: input.father_name?.trim() || null,
          mother_name: input.mother_name?.trim() || null,
          guardian_phone: input.guardian_phone?.trim() || null,
          ...(input.status ? { status: input.status } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    if (input.class_group_id) {
      const enrPayload: Record<string, unknown> = {
        school_id: session.school_id,
        academic_year_id: input.academic_year_id,
        class_group_id: input.class_group_id,
        student_id: student.id,
      };
      if (input.attendance_number !== undefined) {
        enrPayload.attendance_number = input.attendance_number;
      }
      const { error: enrErr } = await sb
        .from("student_enrollments")
        .upsert(enrPayload, { onConflict: "academic_year_id,student_id" });
      if (enrErr) {
        // Kompensasi atomik: cegah data siswa yatim bila pendaftaran kelas gagal
        if (isNewStudent && student?.id) {
          await sb
            .from("students")
            .delete()
            .eq("id", student.id)
            .eq("school_id", session.school_id);
        }
        throw new Error(enrErr.message);
      }
    }

    return student;
  },

  async removeStudentFromClass(enrollmentId: string): Promise<void> {
    const session = await requireWebSession();
    await assertEnrollmentUnlocked(enrollmentId);
    await assertNoFinalizedSnapshots(session.school_id, [enrollmentId]);
    const sb = getSupabase();
    const { error: snapErr } = await sb
      .from("report_card_snapshots")
      .delete()
      .eq("student_enrollment_id", enrollmentId)
      .eq("school_id", session.school_id);
    if (snapErr) throw new Error(snapErr.message);
    const { error } = await sb
      .from("student_enrollments")
      .delete()
      .eq("id", enrollmentId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async deleteStudent(studentId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: enrs, error: enrErr } = await sb
      .from("student_enrollments")
      .select("id, academic_year_id")
      .eq("student_id", studentId)
      .eq("school_id", session.school_id);
    if (enrErr) throw new Error(enrErr.message);
    const yearIds = Array.from(
      new Set((enrs ?? []).map((e) => e.academic_year_id).filter(Boolean))
    );
    for (const yid of yearIds) {
      await assertAcademicYearUnlocked(yid);
    }
    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length > 0) {
      await assertNoFinalizedSnapshots(session.school_id, enrIds);
      const { error: snapErr } = await sb
        .from("report_card_snapshots")
        .delete()
        .in("student_enrollment_id", enrIds)
        .eq("school_id", session.school_id);
      if (snapErr) throw new Error(snapErr.message);
    }
    const { error } = await sb
      .from("students")
      .delete()
      .eq("id", studentId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listSubjectGradeProgress(
    academicYearId: string,
    classGroupId: string,
    periodType: PeriodType
  ): Promise<Record<string, number>> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: enrs, error: enrErr } = await sb
      .from("student_enrollments")
      .select("id")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .eq("class_group_id", classGroupId);
    if (enrErr) throw new Error(enrErr.message);

    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length === 0) return {};

    const { data: sums, error: sumErr } = await sb
      .from("student_subject_summaries")
      .select("subject_id, student_enrollment_id, final_score")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .eq("period_type", periodType)
      .in("student_enrollment_id", enrIds)
      .not("final_score", "is", null);
    if (sumErr) throw new Error(sumErr.message);

    const counts: Record<string, number> = {};
    for (const s of sums ?? []) {
      counts[s.subject_id] = (counts[s.subject_id] ?? 0) + 1;
    }
    return counts;
  },

  async listSubjectGrades(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    periodType: PeriodType
  ): Promise<SubjectGradeRow[]> {
    const session = await requireWebSession();
    const sb = getSupabase();

    const { data: enrollments, error: eErr } = await sb
      .from("student_enrollments")
      .select("id, attendance_number, students(nis, nisn, full_name, status)")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .eq("class_group_id", classGroupId)
      .order("attendance_number", { ascending: true });
    if (eErr) throw new Error(eErr.message);

    const enrIds = (enrollments ?? []).map((e) => e.id);
    if (enrIds.length === 0) return [];

    const ctx = await getSiblingYearContext(session.school_id, academicYearId);
    const tpYearIds = ctx.siblingIds.length > 0 ? ctx.siblingIds : [academicYearId];

    const [{ data: summaries, error: sErr }, { data: validTps, error: tpErr }] = await Promise.all([
      sb
        .from("student_subject_summaries")
        .select("*")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("subject_id", subjectId)
        .eq("period_type", periodType)
        .in("student_enrollment_id", enrIds),
      sb
        .from("tujuan_pembelajaran")
        .select("id")
        .eq("school_id", session.school_id)
        .eq("subject_id", subjectId)
        .in("academic_year_id", tpYearIds),
    ]);
    if (sErr) throw new Error(sErr.message);
    if (tpErr) throw new Error(tpErr.message);

    const validTpIds = new Set((validTps ?? []).map((t) => t.id));
    // Sertakan TP yang dirujuk pada summaries namun mungkin berada di tahun ajaran lain agar tidak terhapus diam-diam
    const extraReferencedTpIds = new Set<string>();
    for (const s of summaries ?? []) {
      const ids = [
        ...(Array.isArray(s.optimal_tp_ids) ? s.optimal_tp_ids : []),
        ...(Array.isArray(s.improvement_tp_ids) ? s.improvement_tp_ids : []),
        ...(s.highest_tp_id ? [s.highest_tp_id] : []),
        ...(s.lowest_tp_id ? [s.lowest_tp_id] : []),
      ];
      for (const id of ids) {
        if (id && !validTpIds.has(id)) extraReferencedTpIds.add(id);
      }
    }
    if (extraReferencedTpIds.size > 0) {
      const { data: extraTps, error: exTpErr } = await sb
        .from("tujuan_pembelajaran")
        .select("id")
        .eq("school_id", session.school_id)
        .eq("subject_id", subjectId)
        .in("id", Array.from(extraReferencedTpIds));
      if (exTpErr) throw new Error(exTpErr.message);
      for (const t of extraTps ?? []) validTpIds.add(t.id);
    }
    const sumMap = new Map((summaries ?? []).map((s) => [s.student_enrollment_id, s]));

    return (enrollments ?? [])
      .filter((enr) => {
        const st = unwrapOne(
          enr.students as unknown as { status?: string | null } | null
        );
        const sum = sumMap.get(enr.id);
        return !st?.status || st.status === "AKTIF" || Boolean(sum);
      })
      .map((enr) => {
        const st = unwrapOne(
          enr.students as unknown as { nis?: string; nisn?: string; full_name: string } | null
        );
        const sum = sumMap.get(enr.id);
        const rawOptIds: string[] =
          Array.isArray(sum?.optimal_tp_ids) && sum.optimal_tp_ids.length > 0
            ? sum.optimal_tp_ids
            : sum?.highest_tp_id
            ? [sum.highest_tp_id]
            : [];
        const rawImpIds: string[] =
          Array.isArray(sum?.improvement_tp_ids) && sum.improvement_tp_ids.length > 0
            ? sum.improvement_tp_ids
            : sum?.lowest_tp_id
            ? [sum.lowest_tp_id]
            : [];
        const optIds = rawOptIds.filter((id) => validTpIds.has(id));
        const optSet = new Set(optIds);
        const impIds = rawImpIds.filter((id) => validTpIds.has(id) && !optSet.has(id));

        return {
          student_enrollment_id: enr.id,
          attendance_number: enr.attendance_number,
          nis: st?.nis ?? null,
          nisn: st?.nisn ?? null,
          student_name: st?.full_name ?? "-",
          summary_id: sum?.id ?? null,
          final_score:
            sum?.final_score !== null && sum?.final_score !== undefined
              ? Number(sum.final_score)
              : null,
          predicate: sum?.predicate ?? null,
          highest_tp_id: optIds[0] ?? null,
          lowest_tp_id: impIds[0] ?? null,
          optimal_tp_ids: optIds,
          improvement_tp_ids: impIds,
          highest_description: sum?.highest_description ?? null,
          lowest_description: sum?.lowest_description ?? null,
          auto_description: sum?.auto_description ?? null,
          final_description: sum?.final_description ?? null,
          is_manual_override: sum?.is_manual_override ?? false,
        };
      });
  },

  async saveSubjectGrades(
    academicYearId: string,
    subjectId: string,
    periodType: PeriodType,
    rows: {
      student_enrollment_id: string;
      final_score?: number | null;
      highest_tp_id?: string | null;
      lowest_tp_id?: string | null;
      optimal_tp_ids?: string[];
      improvement_tp_ids?: string[];
      highest_description?: string | null;
      lowest_description?: string | null;
      final_description?: string | null;
      is_manual_override: boolean;
    }[]
  ): Promise<number> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(academicYearId);
    if (rows.length === 0) return 0;

    // Deduplikasi per student_enrollment_id agar ON CONFLICT DO UPDATE tidak error pada baris ganda
    const dedupMap = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      if (r.student_enrollment_id) {
        dedupMap.set(r.student_enrollment_id, r);
      }
    }
    const uniqueRows = Array.from(dedupMap.values());
    if (uniqueRows.length === 0) return 0;

    const sb = getSupabase();
    const ctx = await getSiblingYearContext(session.school_id, academicYearId);
    const tpYearIds = ctx.siblingIds.length > 0 ? ctx.siblingIds : [academicYearId];

    const [{ data: tps, error: tpsErr }, { data: enrs, error: enrsErr }] = await Promise.all([
      sb
        .from("tujuan_pembelajaran")
        .select("id, description")
        .eq("school_id", session.school_id)
        .eq("subject_id", subjectId)
        .in("academic_year_id", tpYearIds),
      sb
        .from("student_enrollments")
        .select("id, students(full_name)")
        .eq("school_id", session.school_id)
        .in(
          "id",
          uniqueRows.map((r) => r.student_enrollment_id)
        ),
    ]);
    if (tpsErr) throw new Error(tpsErr.message);
    if (enrsErr) throw new Error(enrsErr.message);

    const tpMap = new Map((tps ?? []).map((t) => [t.id, t.description]));
    // Verifikasi TP tambahan yang dirujuk di payload jika berasal dari tahun ajaran lain
    const missingRefIds = new Set<string>();
    for (const r of uniqueRows) {
      const refs = [
        ...(r.optimal_tp_ids ?? []),
        ...(r.improvement_tp_ids ?? []),
        ...(r.highest_tp_id ? [r.highest_tp_id] : []),
        ...(r.lowest_tp_id ? [r.lowest_tp_id] : []),
      ];
      for (const id of refs) {
        if (id && !tpMap.has(id)) missingRefIds.add(id);
      }
    }
    if (missingRefIds.size > 0) {
      const { data: extraTps, error: exTpErr } = await sb
        .from("tujuan_pembelajaran")
        .select("id, description")
        .eq("school_id", session.school_id)
        .eq("subject_id", subjectId)
        .in("id", Array.from(missingRefIds));
      if (exTpErr) throw new Error(exTpErr.message);
      for (const t of extraTps ?? []) tpMap.set(t.id, t.description);
    }
    const stuNameMap = new Map(
      (enrs ?? []).map((e) => {
        const st = unwrapOne(e.students as unknown as { full_name?: string } | null);
        return [e.id, st?.full_name ?? "Siswa"];
      })
    );

    const payload = uniqueRows.map((r) => {
      let score: number | null = null;
      if (r.final_score !== null && r.final_score !== undefined) {
        const num = Number(r.final_score);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          const stuLabel = stuNameMap.get(r.student_enrollment_id) ?? r.student_enrollment_id;
          throw new Error(`Nilai untuk ${stuLabel} harus berupa angka antara 0 sampai 100.`);
        }
        score = Math.round(num);
      }
      const predicate = score !== null ? computePredicate(score) : null;
      const rawOptIds =
        r.optimal_tp_ids && r.optimal_tp_ids.length > 0
          ? r.optimal_tp_ids
          : r.highest_tp_id
          ? [r.highest_tp_id]
          : [];
      const optIds = Array.from(new Set(rawOptIds)).filter((id) => tpMap.has(id));
      const optSet = new Set(optIds);

      const rawImpIds =
        score === 100
          ? []
          : r.improvement_tp_ids && r.improvement_tp_ids.length > 0
          ? r.improvement_tp_ids
          : r.lowest_tp_id
          ? [r.lowest_tp_id]
          : [];
      const impIds = Array.from(new Set(rawImpIds)).filter(
        (id) => tpMap.has(id) && !optSet.has(id)
      );

      const optDescs = optIds.map((id) => tpMap.get(id)).filter((x): x is string => Boolean(x));
      const impDescs = impIds.map((id) => tpMap.get(id)).filter((x): x is string => Boolean(x));
      const split =
        score !== null
          ? buildSplitDescriptions(optDescs, impDescs, score)
          : { highest: null, lowest: null };
      const splitAuto = [split.highest, split.lowest].filter(Boolean).join(" ").trim();

      const autoDesc =
        score !== null
          ? splitAuto ||
            generateAutoDescription(
              stuNameMap.get(r.student_enrollment_id) ?? "Siswa",
              optDescs[0] ?? null,
              impDescs[0] ?? null,
              score
            )
          : null;
      const highDesc = r.is_manual_override
        ? r.highest_description ?? split.highest
        : split.highest;
      const lowDesc = r.is_manual_override
        ? r.lowest_description ?? split.lowest
        : split.lowest;
      const combinedManual = [highDesc, lowDesc].filter(Boolean).join(" ").trim();
      const finalDesc = r.is_manual_override
        ? r.final_description ?? (combinedManual || autoDesc)
        : score !== null
        ? combinedManual || autoDesc
        : null;

      return {
        school_id: session.school_id,
        academic_year_id: academicYearId,
        student_enrollment_id: r.student_enrollment_id,
        subject_id: subjectId,
        period_type: periodType,
        final_score: score,
        predicate,
        highest_tp_id: optIds[0] || null,
        lowest_tp_id: impIds[0] || null,
        optimal_tp_ids: optIds,
        improvement_tp_ids: impIds,
        highest_description: highDesc,
        lowest_description: lowDesc,
        auto_description: autoDesc,
        final_description: finalDesc,
        is_manual_override: r.is_manual_override,
        updated_by_user_id: session.user_id,
        updated_at: new Date().toISOString(),
      };
    });

    const { error } = await sb
      .from("student_subject_summaries")
      .upsert(payload, { onConflict: "student_enrollment_id,subject_id,period_type" });
    if (error) throw new Error(error.message);
    return payload.length;
  },

  async listP5Dimensions(): Promise<P5Dimension[]> {
    const sb = getSupabase();
    const { data, error } = await sb
      .from("p5_dimensions")
      .select("*")
      .eq("is_active", true)
      .order("code");
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async listP5Projects(academicYearId: string, gradeLevelId?: number): Promise<P5Project[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    let q = sb
      .from("p5_projects")
      .select("*, grade_levels(label), p5_project_targets(p5_dimension_id)")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .order("created_at", { ascending: false });
    if (gradeLevelId) {
      q = q.eq("grade_level_id", gradeLevelId);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []).map((p) => ({
      id: p.id,
      school_id: p.school_id,
      academic_year_id: p.academic_year_id,
      grade_level_id: p.grade_level_id,
      grade_label: unwrapOne(p.grade_levels as { label?: string } | null)?.label ?? null,
      activity_form: (p as { activity_form?: string | null }).activity_form ?? null,
      theme_name: p.theme_name,
      project_title: p.project_title,
      description: p.description,
      target_dimension_ids: (
        (p.p5_project_targets as { p5_dimension_id: string }[]) ?? []
      ).map((t) => t.p5_dimension_id),
    }));
  },

  async listP5ProjectSavedCounts(
    classGroupId: string,
    projectIds: string[]
  ): Promise<Record<string, number>> {
    const uniqueIds = Array.from(new Set(projectIds.filter(Boolean)));
    if (!classGroupId || uniqueIds.length === 0) return {};
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: enrs, error: enrErr } = await sb
      .from("student_enrollments")
      .select("id")
      .eq("school_id", session.school_id)
      .eq("class_group_id", classGroupId);
    if (enrErr) throw new Error(enrErr.message);
    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length === 0) return {};
    const { data: savedRows, error: sErr } = await sb
      .from("p5_student_assessments")
      .select("p5_project_id")
      .eq("school_id", session.school_id)
      .in("p5_project_id", uniqueIds)
      .in("student_enrollment_id", enrIds);
    if (sErr) throw new Error(sErr.message);
    const counts: Record<string, number> = {};
    for (const r of savedRows ?? []) {
      counts[r.p5_project_id] = (counts[r.p5_project_id] ?? 0) + 1;
    }
    return counts;
  },

  async createP5Project(input: {
    academic_year_id: string;
    grade_level_id: number;
    activity_form?: string;
    theme_name: string;
    project_title: string;
    description?: string;
    target_dimension_ids: string[];
  }): Promise<P5Project> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(input.academic_year_id);
    const cleanTitle = input.project_title.trim();
    const cleanTheme = input.theme_name.trim();
    if (!cleanTitle) throw new Error("Judul kegiatan kokurikuler wajib diisi.");
    if (!cleanTheme) throw new Error("Tema kegiatan kokurikuler wajib diisi.");

    const sb = getSupabase();
    const { data: proj, error } = await sb
      .from("p5_projects")
      .insert({
        school_id: session.school_id,
        academic_year_id: input.academic_year_id,
        grade_level_id: input.grade_level_id,
        activity_form:
          input.activity_form?.trim() || "Pembelajaran Kolaboratif Lintas Disiplin Ilmu",
        theme_name: cleanTheme,
        project_title: cleanTitle,
        description: input.description?.trim() || null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    const uniqueDimIds = Array.from(new Set(input.target_dimension_ids.filter(Boolean)));
    if (uniqueDimIds.length > 0) {
      const { error: tgtErr } = await sb.from("p5_project_targets").insert(
        uniqueDimIds.map((dimId) => ({
          school_id: session.school_id,
          p5_project_id: proj.id,
          p5_dimension_id: dimId,
        }))
      );
      if (tgtErr) {
        // Rollback orphan project bila gagal menyimpan target dimensi
        await sb
          .from("p5_projects")
          .delete()
          .eq("id", proj.id)
          .eq("school_id", session.school_id);
        throw new Error(tgtErr.message);
      }
    }
    return { ...proj, target_dimension_ids: uniqueDimIds };
  },

  async updateP5Project(
    projectId: string,
    input: {
      activity_form?: string;
      theme_name: string;
      project_title: string;
      description?: string;
      target_dimension_ids: string[];
    }
  ): Promise<P5Project> {
    const session = await requireWebSession();
    const cleanTitle = input.project_title.trim();
    const cleanTheme = input.theme_name.trim();
    const uniqueDimIds = Array.from(new Set(input.target_dimension_ids.filter(Boolean)));
    if (!cleanTitle) throw new Error("Judul kegiatan kokurikuler wajib diisi.");
    if (!cleanTheme) throw new Error("Tema kegiatan kokurikuler wajib diisi.");
    if (uniqueDimIds.length === 0) {
      throw new Error("Pilih minimal 1 Dimensi Profil Lulusan.");
    }

    const sb = getSupabase();
    const { data: existingProj, error: exErr } = await sb
      .from("p5_projects")
      .select("id, academic_year_id")
      .eq("id", projectId)
      .eq("school_id", session.school_id)
      .maybeSingle();
    if (exErr) throw new Error(exErr.message);
    if (!existingProj) throw new Error("Kegiatan kokurikuler tidak ditemukan.");
    await assertAcademicYearUnlocked(existingProj.academic_year_id);

    const { data: updated, error: updErr } = await sb
      .from("p5_projects")
      .update({
        activity_form:
          input.activity_form?.trim() || "Pembelajaran Kolaboratif Lintas Disiplin Ilmu",
        theme_name: cleanTheme,
        project_title: cleanTitle,
        ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
      })
      .eq("id", projectId)
      .eq("school_id", session.school_id)
      .select("*")
      .single();
    if (updErr) throw new Error(updErr.message);

    const { error: delTgtErr } = await sb
      .from("p5_project_targets")
      .delete()
      .eq("p5_project_id", projectId)
      .eq("school_id", session.school_id);
    if (delTgtErr) throw new Error(delTgtErr.message);

    const { error: insTgtErr } = await sb.from("p5_project_targets").insert(
      uniqueDimIds.map((dimId) => ({
        school_id: session.school_id,
        p5_project_id: projectId,
        p5_dimension_id: dimId,
      }))
    );
    if (insTgtErr) throw new Error(insTgtErr.message);

    return { ...updated, target_dimension_ids: uniqueDimIds };
  },

  async syncP5ProjectTargets(projectId: string, dimensionIds: string[]): Promise<void> {
    const session = await requireWebSession();
    const uniqueDimIds = Array.from(new Set(dimensionIds.filter(Boolean)));
    if (!projectId || uniqueDimIds.length === 0) return;

    const sb = getSupabase();
    const { data: proj, error: projErr } = await sb
      .from("p5_projects")
      .select("id, academic_year_id")
      .eq("id", projectId)
      .eq("school_id", session.school_id)
      .maybeSingle();
    if (projErr) throw new Error(projErr.message);
    if (!proj) throw new Error("Kegiatan kokurikuler tidak ditemukan.");
    await assertAcademicYearUnlocked(proj.academic_year_id);

    const { data: existingTargets, error: exErr } = await sb
      .from("p5_project_targets")
      .select("p5_dimension_id")
      .eq("school_id", session.school_id)
      .eq("p5_project_id", projectId);
    if (exErr) throw new Error(exErr.message);

    const existingSet = new Set((existingTargets ?? []).map((t) => t.p5_dimension_id));
    const missing = uniqueDimIds.filter((id) => !existingSet.has(id));
    if (missing.length === 0) return;

    const { error: insErr } = await sb.from("p5_project_targets").insert(
      missing.map((dimId) => ({
        school_id: session.school_id,
        p5_project_id: projectId,
        p5_dimension_id: dimId,
      }))
    );
    if (insErr) throw new Error(insErr.message);
  },

  async deleteP5Project(projectId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: proj, error: projErr } = await sb
      .from("p5_projects")
      .select("academic_year_id")
      .eq("id", projectId)
      .eq("school_id", session.school_id)
      .maybeSingle();
    if (projErr) throw new Error(projErr.message);
    if (proj?.academic_year_id) {
      await assertAcademicYearUnlocked(proj.academic_year_id);
    }
    const { error } = await sb
      .from("p5_projects")
      .delete()
      .eq("id", projectId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listP5Assessments(
    classGroupId: string,
    p5ProjectId: string
  ): Promise<P5AssessmentRow[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const [
      { data: enrs, error: enrErr },
      { data: targets, error: tgtErr },
      { data: existing, error: exErr },
    ] = await Promise.all([
      sb
        .from("student_enrollments")
        .select("id, attendance_number, students(nis, full_name, status)")
        .eq("school_id", session.school_id)
        .eq("class_group_id", classGroupId)
        .order("attendance_number", { ascending: true }),
      sb
        .from("p5_project_targets")
        .select("p5_dimension_id, p5_dimensions(dimension_name)")
        .eq("school_id", session.school_id)
        .eq("p5_project_id", p5ProjectId),
      sb
        .from("p5_student_assessments")
        .select("*")
        .eq("school_id", session.school_id)
        .eq("p5_project_id", p5ProjectId),
    ]);
    if (enrErr) throw new Error(enrErr.message);
    if (tgtErr) throw new Error(tgtErr.message);
    if (exErr) throw new Error(exErr.message);

    const exMap = new Map(
      (existing ?? []).map((a) => [`${a.student_enrollment_id}:${a.p5_dimension_id}`, a])
    );
    const out: P5AssessmentRow[] = [];
    for (const enr of enrs ?? []) {
      const st = unwrapOne(
        enr.students as unknown as { nis?: string; full_name: string; status?: string } | null
      );
      const hasAnyExisting = (targets ?? []).some((t) => exMap.has(`${enr.id}:${t.p5_dimension_id}`));
      if (st?.status && st.status !== "AKTIF" && !hasAnyExisting) continue;
      for (const t of targets ?? []) {
        const key = `${enr.id}:${t.p5_dimension_id}`;
        const prev = exMap.get(key);
        const dim = unwrapOne(t.p5_dimensions as { dimension_name?: string } | null);
        out.push({
          student_enrollment_id: enr.id,
          student_name: st?.full_name ?? "-",
          nis: st?.nis ?? null,
          p5_project_id: p5ProjectId,
          p5_dimension_id: t.p5_dimension_id,
          dimension_name: dim?.dimension_name ?? "-",
          achievement_level:
            (prev?.achievement_level as P5AssessmentRow["achievement_level"]) ?? "BSH",
          process_note: prev?.process_note ?? null,
          has_saved_record: Boolean(prev),
        });
      }
    }
    return out;
  },

  async saveP5Assessments(
    rows: {
      student_enrollment_id: string;
      p5_project_id: string;
      p5_dimension_id: string;
      achievement_level: string;
      process_note?: string | null;
    }[]
  ): Promise<number> {
    const session = await requireWebSession();
    if (rows.length === 0) return 0;

    const sb = getSupabase();
    const uniqueEnrIds = Array.from(new Set(rows.map((r) => r.student_enrollment_id)));
    const { data: enrYears, error: eyErr } = await sb
      .from("student_enrollments")
      .select("academic_year_id")
      .eq("school_id", session.school_id)
      .in("id", uniqueEnrIds);
    if (eyErr) throw new Error(eyErr.message);
    const yearIds = Array.from(
      new Set((enrYears ?? []).map((e) => e.academic_year_id).filter(Boolean))
    );
    for (const yid of yearIds) {
      await assertAcademicYearUnlocked(yid);
    }

    const normalizeAchievementLevel = (raw: string): "MB" | "SB" | "BSH" | "SAB" => {
      const key = String(raw || "").trim().toUpperCase();
      if (key === "1" || key === "BERKEMBANG" || key === "SB" || key === "SEDANG BERKEMBANG") {
        return "SB";
      }
      if (key === "2" || key === "CAKAP" || key === "BSH" || key === "BERKEMBANG SESUAI HARAPAN") {
        return "BSH";
      }
      if (key === "3" || key === "MAHIR" || key === "SAB" || key === "SANGAT BERKEMBANG") {
        return "SAB";
      }
      if (key === "MB" || key === "MULAI BERKEMBANG") {
        return "MB";
      }
      throw new Error(`Predikat capaian kokurikuler tidak valid: "${raw}".`);
    };

    const dedup = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      dedup.set(`${r.student_enrollment_id}:${r.p5_project_id}:${r.p5_dimension_id}`, r);
    }

    const payload = Array.from(dedup.values()).map((r) => ({
      school_id: session.school_id,
      student_enrollment_id: r.student_enrollment_id,
      p5_project_id: r.p5_project_id,
      p5_dimension_id: r.p5_dimension_id,
      achievement_level: normalizeAchievementLevel(r.achievement_level),
      process_note: r.process_note?.trim() || null,
      updated_by_user_id: session.user_id,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await sb
      .from("p5_student_assessments")
      .upsert(payload, { onConflict: "student_enrollment_id,p5_project_id,p5_dimension_id" });
    if (error) throw new Error(error.message);
    return payload.length;
  },

  async listExtracurriculars(): Promise<Extracurricular[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("extracurriculars")
      .select("*")
      .eq("school_id", session.school_id)
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async createExtracurricular(name: string): Promise<Extracurricular> {
    const session = await requireWebSession();
    const clean = name.trim();
    if (!clean) throw new Error("Nama ekstrakurikuler wajib diisi.");
    const sb = getSupabase();
    const { data, error } = await sb
      .from("extracurriculars")
      .insert({ school_id: session.school_id, name: clean, is_active: true })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505" || /duplicate key/i.test(error.message)) {
        throw new Error(`Ekstrakurikuler "${clean}" sudah ada.`);
      }
      throw new Error(error.message);
    }
    return data;
  },

  async deleteExtracurricular(id: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    // Cegah penghapusan jenis ekstrakurikuler bila sudah dipakai pada semester berstatus TERKUNCI
    const { data: lockedYears, error: lyErr } = await sb
      .from("academic_years")
      .select("id")
      .eq("school_id", session.school_id)
      .eq("is_final_locked", true);
    if (lyErr) throw new Error(lyErr.message);

    const lockedYearIds = (lockedYears ?? []).map((y) => y.id);
    if (lockedYearIds.length > 0) {
      const { data: usedRows, error: urErr } = await sb
        .from("student_extracurriculars")
        .select("student_enrollment_id")
        .eq("school_id", session.school_id)
        .eq("extracurricular_id", id);
      if (urErr) throw new Error(urErr.message);

      const usedEnrIds = Array.from(
        new Set((usedRows ?? []).map((r) => r.student_enrollment_id).filter(Boolean))
      );
      if (usedEnrIds.length > 0) {
        const { count, error: cntErr } = await sb
          .from("student_enrollments")
          .select("id", { count: "exact", head: true })
          .eq("school_id", session.school_id)
          .in("id", usedEnrIds)
          .in("academic_year_id", lockedYearIds);
        if (cntErr) throw new Error(cntErr.message);
        if ((count ?? 0) > 0) {
          throw new Error(
            "Jenis ekstrakurikuler ini memiliki nilai pada semester berstatus TERKUNCI dan tidak dapat dihapus. Buka kunci semester terkait terlebih dahulu."
          );
        }
      }
    }

    const { error } = await sb
      .from("extracurriculars")
      .delete()
      .eq("id", id)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listStudentExtracurriculars(
    classGroupId: string
  ): Promise<StudentExtracurricularRow[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: enrs, error: enrErr } = await sb
      .from("student_enrollments")
      .select("id")
      .eq("school_id", session.school_id)
      .eq("class_group_id", classGroupId);
    if (enrErr) throw new Error(enrErr.message);
    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length === 0) return [];

    const { data, error } = await sb
      .from("student_extracurriculars")
      .select("*, student_enrollments(students(full_name, nis, nisn)), extracurriculars(name)")
      .eq("school_id", session.school_id)
      .in("student_enrollment_id", enrIds);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => {
      const enr = unwrapOne(
        row.student_enrollments as {
          students?: { full_name?: string; nis?: string; nisn?: string };
        } | null
      );
      const stu = unwrapOne(enr?.students);
      const eks = unwrapOne(row.extracurriculars as { name?: string } | null);
      return {
        id: row.id,
        student_enrollment_id: row.student_enrollment_id,
        student_name: stu?.full_name ?? "-",
        nis: stu?.nis ?? null,
        nisn: stu?.nisn ?? null,
        extracurricular_id: row.extracurricular_id,
        extracurricular_name: eks?.name ?? "-",
        predicate: row.predicate,
        description: row.description,
      };
    });
  },

  async saveStudentExtracurricular(input: {
    student_enrollment_id: string;
    extracurricular_id: string;
    predicate: string;
    description?: string;
  }): Promise<void> {
    const session = await requireWebSession();
    await assertEnrollmentUnlocked(input.student_enrollment_id);
    const VALID_PREDICATES = new Set(["Sangat Baik", "Baik", "Cukup", "Kurang"]);
    if (!VALID_PREDICATES.has(input.predicate)) {
      throw new Error(`Predikat ekstrakurikuler tidak valid: "${input.predicate}".`);
    }
    const sb = getSupabase();
    const { error } = await sb.from("student_extracurriculars").upsert(
      {
        school_id: session.school_id,
        student_enrollment_id: input.student_enrollment_id,
        extracurricular_id: input.extracurricular_id,
        predicate: input.predicate,
        description: input.description?.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_enrollment_id,extracurricular_id" }
    );
    if (error) throw new Error(error.message);
  },

  async saveStudentExtracurricularsBatch(input: {
    academic_year_id?: string;
    extracurricular_id: string;
    upserts: {
      student_enrollment_id: string;
      predicate: string;
      description?: string | null;
    }[];
    delete_ids?: string[];
  }): Promise<{ saved: number; deleted: number }> {
    const session = await requireWebSession();
    const upserts = input.upserts.filter((u) => u.student_enrollment_id);
    const deleteIds = Array.from(new Set((input.delete_ids ?? []).filter(Boolean)));
    if (upserts.length === 0 && deleteIds.length === 0) {
      return { saved: 0, deleted: 0 };
    }

    const sb = getSupabase();
    if (input.academic_year_id) {
      await assertAcademicYearUnlocked(input.academic_year_id);
    } else {
      const enrIds = Array.from(new Set(upserts.map((u) => u.student_enrollment_id)));
      if (deleteIds.length > 0) {
        const { data: delRows, error: delLookupErr } = await sb
          .from("student_extracurriculars")
          .select("student_enrollment_id")
          .eq("school_id", session.school_id)
          .in("id", deleteIds);
        if (delLookupErr) throw new Error(delLookupErr.message);
        for (const r of delRows ?? []) {
          if (r.student_enrollment_id) enrIds.push(r.student_enrollment_id);
        }
      }
      if (enrIds.length > 0) {
        const { data: enrYears, error: eyErr } = await sb
          .from("student_enrollments")
          .select("academic_year_id")
          .eq("school_id", session.school_id)
          .in("id", Array.from(new Set(enrIds)));
        if (eyErr) throw new Error(eyErr.message);
        const yids = Array.from(
          new Set((enrYears ?? []).map((e) => e.academic_year_id).filter(Boolean))
        );
        for (const yid of yids) {
          await assertAcademicYearUnlocked(yid);
        }
      }
    }

    const VALID_PREDICATES = new Set(["Sangat Baik", "Baik", "Cukup", "Kurang"]);
    const now = new Date().toISOString();
    let saved = 0;
    let deleted = 0;

    if (upserts.length > 0) {
      const dedup = new Map<string, (typeof upserts)[number]>();
      for (const item of upserts) {
        dedup.set(item.student_enrollment_id, item);
      }
      const payload = Array.from(dedup.values()).map((item) => {
        if (!VALID_PREDICATES.has(item.predicate)) {
          throw new Error(`Predikat ekstrakurikuler tidak valid: "${item.predicate}".`);
        }
        return {
          school_id: session.school_id,
          student_enrollment_id: item.student_enrollment_id,
          extracurricular_id: input.extracurricular_id,
          predicate: item.predicate,
          description: item.description?.trim() || null,
          updated_at: now,
        };
      });
      const { error } = await sb
        .from("student_extracurriculars")
        .upsert(payload, { onConflict: "student_enrollment_id,extracurricular_id" });
      if (error) throw new Error(error.message);
      saved = payload.length;
    }

    if (deleteIds.length > 0) {
      const { error } = await sb
        .from("student_extracurriculars")
        .delete()
        .in("id", deleteIds)
        .eq("school_id", session.school_id);
      if (error) throw new Error(error.message);
      deleted = deleteIds.length;
    }

    return { saved, deleted };
  },

  async deleteStudentExtracurricular(id: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: row, error: rowErr } = await sb
      .from("student_extracurriculars")
      .select("student_enrollment_id")
      .eq("id", id)
      .eq("school_id", session.school_id)
      .maybeSingle();
    if (rowErr) throw new Error(rowErr.message);
    if (row?.student_enrollment_id) {
      await assertEnrollmentUnlocked(row.student_enrollment_id);
    }
    const { error } = await sb
      .from("student_extracurriculars")
      .delete()
      .eq("id", id)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listAttendanceAndNotes(
    classGroupId: string,
    periodType: PeriodType
  ): Promise<AttendanceAndNoteRow[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: enrs, error } = await sb
      .from("student_enrollments")
      .select("id, attendance_number, students(nis, full_name, status)")
      .eq("school_id", session.school_id)
      .eq("class_group_id", classGroupId)
      .order("attendance_number", { ascending: true });
    if (error) throw new Error(error.message);

    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length === 0) return [];

    const [{ data: atts, error: attErr }, { data: notes, error: noteErr }] = await Promise.all([
      sb
        .from("student_attendance")
        .select("*")
        .eq("school_id", session.school_id)
        .in("student_enrollment_id", enrIds)
        .eq("period_type", periodType),
      sb
        .from("homeroom_notes")
        .select("*")
        .eq("school_id", session.school_id)
        .in("student_enrollment_id", enrIds)
        .eq("period_type", periodType),
    ]);
    if (attErr) throw new Error(attErr.message);
    if (noteErr) throw new Error(noteErr.message);

    const attMap = new Map((atts ?? []).map((a) => [a.student_enrollment_id, a]));
    const noteMap = new Map((notes ?? []).map((n) => [n.student_enrollment_id, n]));

    return (enrs ?? [])
      .filter((e) => {
        const st = unwrapOne(e.students as unknown as { status?: string } | null);
        return !st?.status || st.status === "AKTIF" || attMap.has(e.id) || noteMap.has(e.id);
      })
      .map((e) => {
        const st = unwrapOne(e.students as unknown as { nis?: string; full_name: string } | null);
        const att = attMap.get(e.id);
        const nt = noteMap.get(e.id);
        return {
          student_enrollment_id: e.id,
          attendance_number: e.attendance_number,
          nis: st?.nis ?? null,
          student_name: st?.full_name ?? "-",
          sick_days: att?.sick_days ?? 0,
          permission_days: att?.permission_days ?? 0,
          absent_days: att?.absent_days ?? 0,
          teacher_note: nt?.teacher_note ?? null,
          promotion_status: nt?.promotion_status ?? null,
          next_grade_label: nt?.next_grade_label ?? null,
        };
      });
  },

  async saveAttendanceAndNotes(
    academicYearId: string,
    periodType: PeriodType,
    rows: {
      student_enrollment_id: string;
      sick_days?: number;
      permission_days?: number;
      absent_days?: number;
      teacher_note?: string | null;
      promotion_status?: string | null;
      next_grade_label?: string | null;
    }[]
  ): Promise<number> {
    const session = await requireWebSession();
    if (rows.length === 0) return 0;

    const sb = getSupabase();
    if (academicYearId) {
      await assertAcademicYearUnlocked(academicYearId);
    } else {
      const uniqueEnrIds = Array.from(new Set(rows.map((r) => r.student_enrollment_id)));
      const { data: enrYears, error: eyErr } = await sb
        .from("student_enrollments")
        .select("academic_year_id")
        .eq("school_id", session.school_id)
        .in("id", uniqueEnrIds);
      if (eyErr) throw new Error(eyErr.message);
      const yids = Array.from(
        new Set((enrYears ?? []).map((e) => e.academic_year_id).filter(Boolean))
      );
      for (const yid of yids) {
        await assertAcademicYearUnlocked(yid);
      }
    }

    const VALID_PROMOTION = new Set(["NAIK_KELAS", "TINGGAL_KELAS", "LULUS", "TIDAK_LULUS"]);
    const dedup = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      if (r.student_enrollment_id) dedup.set(r.student_enrollment_id, r);
    }
    const uniqueRows = Array.from(dedup.values());
    const now = new Date().toISOString();

    const sanitizeInt = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

    const attPayload = uniqueRows
      .filter(
        (r) =>
          r.sick_days !== undefined ||
          r.permission_days !== undefined ||
          r.absent_days !== undefined
      )
      .map((r) => ({
        school_id: session.school_id,
        student_enrollment_id: r.student_enrollment_id,
        period_type: periodType,
        sick_days: sanitizeInt(r.sick_days),
        permission_days: sanitizeInt(r.permission_days),
        absent_days: sanitizeInt(r.absent_days),
        updated_at: now,
      }));
    const notePayload = uniqueRows
      .filter(
        (r) =>
          r.teacher_note !== undefined ||
          r.promotion_status !== undefined ||
          r.next_grade_label !== undefined
      )
      .map((r) => ({
        school_id: session.school_id,
        student_enrollment_id: r.student_enrollment_id,
        period_type: periodType,
        teacher_note: r.teacher_note?.trim() || null,
        promotion_status:
          r.promotion_status && VALID_PROMOTION.has(r.promotion_status)
            ? r.promotion_status
            : null,
        next_grade_label: r.next_grade_label?.trim() || null,
        updated_by_user_id: session.user_id,
        updated_at: now,
      }));

    if (attPayload.length > 0 && notePayload.length > 0) {
      const [aRes, nRes] = await Promise.all([
        sb
          .from("student_attendance")
          .upsert(attPayload, { onConflict: "student_enrollment_id,period_type" }),
        sb
          .from("homeroom_notes")
          .upsert(notePayload, { onConflict: "student_enrollment_id,period_type" }),
      ]);
      if (aRes.error && nRes.error) {
        throw new Error(`Kehadiran: ${aRes.error.message} | Catatan: ${nRes.error.message}`);
      }
      if (aRes.error) {
        throw new Error(`Catatan tersimpan, namun kehadiran gagal disimpan: ${aRes.error.message}`);
      }
      if (nRes.error) {
        throw new Error(`Kehadiran tersimpan, namun catatan gagal disimpan: ${nRes.error.message}`);
      }
    } else if (attPayload.length > 0) {
      const { error } = await sb
        .from("student_attendance")
        .upsert(attPayload, { onConflict: "student_enrollment_id,period_type" });
      if (error) throw new Error(error.message);
    } else if (notePayload.length > 0) {
      const { error } = await sb
        .from("homeroom_notes")
        .upsert(notePayload, { onConflict: "student_enrollment_id,period_type" });
      if (error) throw new Error(error.message);
    }
    return uniqueRows.length;
  },

  async getStudentReportCard(
    studentEnrollmentId: string,
    periodType: PeriodType,
    options?: { forceLive?: boolean }
  ): Promise<StudentReportCard> {
    const session = await requireWebSession();
    const sb = getSupabase();

    const { data: enr, error } = await sb
      .from("student_enrollments")
      .select(
        "*, students(*), class_groups(name, homeroom_teacher_id, grade_levels(label, phase_code)), academic_years(*)"
      )
      .eq("id", studentEnrollmentId)
      .eq("school_id", session.school_id)
      .single();
    if (error || !enr) throw new Error("Data enrollment siswa tidak ditemukan.");

    const cg = unwrapOne(
      enr.class_groups as {
        name: string;
        homeroom_teacher_id?: string | null;
        grade_levels?: { label?: string; phase_code?: string };
      } | null
    );
    const cgGrade = unwrapOne(cg?.grade_levels);

    const [school, subjects, summaries, p5Rows, eksRows, attRes, noteRes, snapRes, homeroomRes] =
      await Promise.all([
        webApi.getSchoolProfile(),
        webApi.listSubjects(true),
        sb
          .from("student_subject_summaries")
          .select("*")
          .eq("school_id", session.school_id)
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("period_type", periodType),
        sb
          .from("p5_student_assessments")
          .select(
            "*, p5_projects(activity_form, project_title, theme_name), p5_dimensions(dimension_name, sub_element_name)"
          )
          .eq("school_id", session.school_id)
          .eq("student_enrollment_id", studentEnrollmentId),
        sb
          .from("student_extracurriculars")
          .select("*, extracurriculars(name)")
          .eq("school_id", session.school_id)
          .eq("student_enrollment_id", studentEnrollmentId),
        sb
          .from("student_attendance")
          .select("*")
          .eq("school_id", session.school_id)
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("period_type", periodType)
          .maybeSingle(),
        sb
          .from("homeroom_notes")
          .select("*")
          .eq("school_id", session.school_id)
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("period_type", periodType)
          .maybeSingle(),
        sb
          .from("report_card_snapshots")
          .select("*")
          .eq("school_id", session.school_id)
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("report_type", periodType)
          .maybeSingle(),
        cg?.homeroom_teacher_id
          ? sb
              .from("users")
              .select("full_name, nip")
              .eq("id", cg.homeroom_teacher_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

    if (summaries.error) throw new Error(summaries.error.message);
    if (p5Rows.error) throw new Error(p5Rows.error.message);
    if (eksRows.error) throw new Error(eksRows.error.message);
    if (attRes.error) throw new Error(attRes.error.message);
    if (noteRes.error) throw new Error(noteRes.error.message);
    if (snapRes.error) throw new Error(snapRes.error.message);

    const resolvedHomeroomName = homeroomRes.data?.full_name || session.full_name;
    const resolvedHomeroomNip = homeroomRes.data?.nip ?? session.nip ?? null;

    const sumMap = new Map((summaries.data ?? []).map((s) => [s.subject_id, s]));
    const liveAy = unwrapOne(enr.academic_years as AcademicYear | null) as AcademicYear;
    const liveStudent = unwrapOne(enr.students as Student | null) as Student;

    const snap = snapRes.data as {
      is_finalized?: boolean;
      finalized_at?: string | null;
      school_snapshot?: School;
      student_snapshot?: Student;
      scores_snapshot?: StudentReportCard["subjects"];
      p5_snapshot?: StudentReportCard["p5_assessments"];
      attendance_snapshot?: {
        sick_days?: number;
        permission_days?: number;
        absent_days?: number;
        teacher_note?: string | null;
        promotion_status?: string | null;
        next_grade_label?: string | null;
        extracurriculars?: StudentReportCard["extracurriculars"];
        class_meta?: {
          class_name?: string;
          grade_label?: string;
          phase_code?: string;
        };
      };
      principal_name?: string | null;
      principal_nip?: string | null;
      homeroom_teacher_name?: string | null;
      homeroom_teacher_nip?: string | null;
      report_place?: string | null;
      report_date?: string | null;
    } | null;

    if (snap?.is_finalized && !options?.forceLive && Array.isArray(snap.scores_snapshot)) {
      const attSnap = snap.attendance_snapshot ?? {};
      const baseSchool = snap.school_snapshot ?? school;
      const frozenSchool: School = {
        ...baseSchool,
        report_place_override: snap.report_place ?? null,
        principal_name: snap.principal_name ?? baseSchool.principal_name,
        principal_nip: snap.principal_nip ?? baseSchool.principal_nip,
      };
      const frozenAy: AcademicYear = {
        ...liveAy,
        final_report_date: snap.report_date ?? liveAy.final_report_date,
      };
      return {
        school: frozenSchool,
        academic_year: frozenAy,
        class_name: attSnap.class_meta?.class_name ?? cg?.name ?? "-",
        grade_label: attSnap.class_meta?.grade_label ?? cgGrade?.label ?? "-",
        phase_code: attSnap.class_meta?.phase_code ?? cgGrade?.phase_code ?? "-",
        homeroom_teacher_name: snap.homeroom_teacher_name ?? resolvedHomeroomName,
        homeroom_teacher_nip: snap.homeroom_teacher_nip ?? resolvedHomeroomNip,
        student: snap.student_snapshot ?? liveStudent,
        student_enrollment_id: studentEnrollmentId,
        period_type: periodType,
        subjects: snap.scores_snapshot,
        p5_assessments: Array.isArray(snap.p5_snapshot) ? snap.p5_snapshot : [],
        extracurriculars: Array.isArray(attSnap.extracurriculars)
          ? attSnap.extracurriculars
          : (eksRows.data ?? []).map((e) => ({
              name: unwrapOne(e.extracurriculars as { name?: string } | null)?.name ?? "-",
              predicate: e.predicate,
              description: e.description ?? null,
            })),
        sick_days: attSnap.sick_days ?? 0,
        permission_days: attSnap.permission_days ?? 0,
        absent_days: attSnap.absent_days ?? 0,
        teacher_note: attSnap.teacher_note ?? null,
        promotion_status: attSnap.promotion_status ?? null,
        next_grade_label: attSnap.next_grade_label ?? null,
        is_finalized: true,
        finalized_at: snap.finalized_at ?? null,
      };
    }

    const applicableSubjects = subjects.filter(
      (s) =>
        (s.is_active && subjectMatchesStudentReligion(s, liveStudent?.religion)) ||
        sumMap.has(s.id)
    );

    return {
      school,
      academic_year: liveAy,
      class_name: cg?.name ?? "-",
      grade_label: cgGrade?.label ?? "-",
      phase_code: cgGrade?.phase_code ?? "-",
      homeroom_teacher_name: resolvedHomeroomName,
      homeroom_teacher_nip: resolvedHomeroomNip,
      student: liveStudent,
      student_enrollment_id: studentEnrollmentId,
      period_type: periodType,
      subjects: applicableSubjects.map((s) => {
        const sm = sumMap.get(s.id);
        return {
          subject_code: s.code,
          subject_name: s.name,
          subject_group: s.subject_group,
          final_score:
            sm?.final_score !== null && sm?.final_score !== undefined
              ? Number(sm.final_score)
              : null,
          predicate: sm?.predicate ?? null,
          final_description: sm?.final_description ?? null,
        };
      }),
      p5_assessments: (p5Rows.data ?? []).map((p) => {
        const pr = unwrapOne(
          p.p5_projects as {
            activity_form?: string | null;
            project_title?: string;
            theme_name?: string;
          } | null
        );
        const dm = unwrapOne(
          p.p5_dimensions as { dimension_name?: string; sub_element_name?: string } | null
        );
        return {
          activity_form: pr?.activity_form ?? null,
          project_title: pr?.project_title ?? "-",
          theme_name: pr?.theme_name ?? "-",
          dimension_name: dm?.dimension_name ?? "-",
          sub_element_name: dm?.sub_element_name ?? "-",
          achievement_level: p.achievement_level,
          process_note: p.process_note ?? null,
        };
      }),
      extracurriculars: (eksRows.data ?? []).map((e) => ({
        name: unwrapOne(e.extracurriculars as { name?: string } | null)?.name ?? "-",
        predicate: e.predicate,
        description: e.description ?? null,
      })),
      sick_days: attRes.data?.sick_days ?? 0,
      permission_days: attRes.data?.permission_days ?? 0,
      absent_days: attRes.data?.absent_days ?? 0,
      teacher_note: noteRes.data?.teacher_note ?? null,
      promotion_status: noteRes.data?.promotion_status ?? null,
      next_grade_label: noteRes.data?.next_grade_label ?? null,
      is_finalized: snapRes.data?.is_finalized ?? false,
      finalized_at: snapRes.data?.finalized_at ?? null,
    };
  },

  async listFinalizedEnrollmentIds(
    academicYearId: string,
    reportType: PeriodType
  ): Promise<string[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("report_card_snapshots")
      .select("student_enrollment_id")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .eq("report_type", reportType)
      .eq("is_finalized", true);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => r.student_enrollment_id);
  },

  async finalizeReportCardSnapshot(
    studentEnrollmentId: string,
    reportType: PeriodType
  ): Promise<StudentReportCard> {
    const session = await requireWebSession();
    await assertEnrollmentUnlocked(studentEnrollmentId);
    const sb = getSupabase();
    // Ambil data live terlebih dahulu, lalu lakukan atomic upsert tanpa pre-delete
    const card = await webApi.getStudentReportCard(studentEnrollmentId, reportType, {
      forceLive: true,
    });
    const now = new Date().toISOString();

    const { error } = await sb.from("report_card_snapshots").upsert(
      {
        school_id: session.school_id,
        academic_year_id: card.academic_year.id,
        student_enrollment_id: studentEnrollmentId,
        report_type: reportType,
        school_snapshot: card.school,
        student_snapshot: card.student,
        scores_snapshot: card.subjects,
        p5_snapshot: card.p5_assessments,
        attendance_snapshot: {
          sick_days: card.sick_days,
          permission_days: card.permission_days,
          absent_days: card.absent_days,
          teacher_note: card.teacher_note,
          promotion_status: card.promotion_status,
          next_grade_label: card.next_grade_label,
          extracurriculars: card.extracurriculars,
          class_meta: {
            class_name: card.class_name,
            grade_label: card.grade_label,
            phase_code: card.phase_code,
          },
        },
        principal_name: card.school.principal_name ?? null,
        principal_nip: card.school.principal_nip ?? null,
        homeroom_teacher_name: card.homeroom_teacher_name ?? null,
        homeroom_teacher_nip: card.homeroom_teacher_nip ?? null,
        report_place: resolveSchoolReportPlace(card.school, "") || null,
        report_date: card.academic_year.final_report_date ?? null,
        is_finalized: true,
        finalized_by_user_id: session.user_id,
        finalized_at: now,
      },
      { onConflict: "student_enrollment_id,report_type" }
    );
    if (error) throw new Error(error.message);
    return { ...card, is_finalized: true, finalized_at: now };
  },

  async unfinalizeReportCardSnapshot(
    studentEnrollmentId: string,
    reportType: PeriodType
  ): Promise<void> {
    const session = await requireWebSession();
    await assertEnrollmentUnlocked(studentEnrollmentId);
    const sb = getSupabase();
    const { error } = await sb
      .from("report_card_snapshots")
      .update({
        is_finalized: false,
        finalized_at: null,
        finalized_by_user_id: null,
      })
      .eq("school_id", session.school_id)
      .eq("student_enrollment_id", studentEnrollmentId)
      .eq("report_type", reportType);
    if (error) throw new Error(error.message);
  },

  async getClassRecap(
    academicYearId: string,
    classGroupId: string,
    periodType: PeriodType
  ): Promise<ClassRecapRow[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const [{ data: enrs, error: eErr }, subjects] = await Promise.all([
      sb
        .from("student_enrollments")
        .select(
          "id, attendance_number, students(nis, nisn, full_name, gender, birth_place, birth_date, father_name, mother_name, status)"
        )
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("class_group_id", classGroupId),
      webApi.listSubjects(),
    ]);
    if (eErr) throw new Error(eErr.message);

    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length === 0) return [];

    const { data: summaries, error: sErr } = await sb
      .from("student_subject_summaries")
      .select("student_enrollment_id, subject_id, final_score")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .eq("period_type", periodType)
      .in("student_enrollment_id", enrIds);
    if (sErr) throw new Error(sErr.message);

    const subCodeMap = new Map(subjects.map((s) => [s.id, s.code]));
    const byEnr = new Map<string, Record<string, number>>();
    for (const sm of summaries ?? []) {
      if (sm.final_score === null || sm.final_score === undefined) continue;
      const code = subCodeMap.get(sm.subject_id);
      if (!code) continue;
      const rec = byEnr.get(sm.student_enrollment_id) ?? {};
      rec[code] = Number(sm.final_score);
      byEnr.set(sm.student_enrollment_id, rec);
    }

    interface RankedRow extends ClassRecapRow {
      _exactAvg: number;
      _gradedCount: number;
    }

    const rows: RankedRow[] = (enrs ?? [])
      .filter((e) => {
        const st = unwrapOne(e.students as unknown as { status?: string } | null);
        return !st?.status || st.status === "AKTIF" || byEnr.has(e.id);
      })
      .map((e) => {
        const st = unwrapOne(
          e.students as unknown as {
            nis?: string;
            nisn?: string;
            full_name: string;
            gender?: "L" | "P";
            birth_place?: string;
            birth_date?: string;
            father_name?: string;
            mother_name?: string;
          } | null
        );
        const scores = byEnr.get(e.id) ?? {};
        const vals = Object.values(scores);
        const exactAvg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        const avg = vals.length > 0 ? Math.round(exactAvg * 10) / 10 : 0;
        return {
          student_enrollment_id: e.id,
          attendance_number: e.attendance_number,
          nis: st?.nis ?? null,
          nisn: st?.nisn ?? null,
          student_name: st?.full_name ?? "-",
          gender: st?.gender ?? null,
          birth_place: st?.birth_place ?? null,
          birth_date: st?.birth_date ?? null,
          father_name: st?.father_name ?? null,
          mother_name: st?.mother_name ?? null,
          scores,
          average_score: avg,
          rank: 0,
          _exactAvg: exactAvg,
          _gradedCount: vals.length,
        };
      });

    const gradedRows = [...rows]
      .filter((r) => r._gradedCount > 0)
      .sort((a, b) => {
        if (Math.abs(b._exactAvg - a._exactAvg) > 1e-9) {
          return b._exactAvg - a._exactAvg;
        }
        return b._gradedCount - a._gradedCount;
      });
    let currentRank = 0;
    let lastExact: number | null = null;
    let lastCount: number | null = null;
    gradedRows.forEach((r) => {
      if (
        lastExact === null ||
        Math.abs(r._exactAvg - lastExact) > 1e-9 ||
        r._gradedCount !== lastCount
      ) {
        currentRank += 1;
        lastExact = r._exactAvg;
        lastCount = r._gradedCount;
      }
      r.rank = currentRank;
    });

    return rows
      .sort((a, b) => (a.attendance_number ?? 999) - (b.attendance_number ?? 999))
      .map(({ _exactAvg: _ea, _gradedCount: _gc, ...rest }) => rest);
  },

  async getBukuInduk(studentId: string): Promise<BukuIndukRecord> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const [{ data: student, error }, { data: enrs, error: enrErr }, school, allSubjects] =
      await Promise.all([
        sb
          .from("students")
          .select("*")
          .eq("id", studentId)
          .eq("school_id", session.school_id)
          .single(),
        sb
          .from("student_enrollments")
          .select(
            "id, enrollment_status, academic_years(year_label, semester), class_groups(name, grade_levels(label)), report_card_snapshots(is_finalized, finalized_at, report_type, scores_snapshot, attendance_snapshot), student_subject_summaries(subject_id, final_score, period_type), student_attendance(sick_days, permission_days, absent_days, period_type), homeroom_notes(promotion_status, next_grade_label, period_type)"
          )
          .eq("student_id", studentId)
          .eq("school_id", session.school_id),
        webApi.getSchoolProfile(),
        webApi.listSubjects(true),
      ]);
    if (error || !student) throw new Error("Data siswa tidak ditemukan.");
    if (enrErr) throw new Error(enrErr.message);

    const subjectById = new Map(allSubjects.map((s) => [s.id, s]));

    const history = (enrs ?? [])
      .map((e) => {
        const ay = unwrapOne(e.academic_years as { year_label?: string; semester?: number } | null);
        const cg = unwrapOne(
          e.class_groups as { name?: string; grade_levels?: { label?: string } } | null
        );
        const cgGrade = unwrapOne(cg?.grade_levels);
        const snaps =
          (e.report_card_snapshots as {
            is_finalized: boolean;
            finalized_at?: string;
            report_type: string;
            scores_snapshot?: {
              subject_code?: string;
              subject_name?: string;
              final_score?: number | null;
            }[];
            attendance_snapshot?: {
              sick_days?: number;
              permission_days?: number;
              absent_days?: number;
              promotion_status?: string | null;
              next_grade_label?: string | null;
            };
          }[]) ?? [];
        const finSnap = snaps.find((s) => s.report_type === "AKHIR_SEMESTER") ?? snaps[0];

        let subjectScores: {
          subject_code: string;
          subject_name: string;
          final_score?: number | null;
        }[] = [];

        if (finSnap?.is_finalized && Array.isArray(finSnap.scores_snapshot)) {
          subjectScores = finSnap.scores_snapshot
            .filter((s) => Boolean(s.subject_code || s.subject_name))
            .map((s) => ({
              subject_code: s.subject_code || s.subject_name || "-",
              subject_name: s.subject_name || s.subject_code || "-",
              final_score:
                s.final_score !== null && s.final_score !== undefined
                  ? Number(s.final_score)
                  : null,
            }));
        } else {
          const allSums =
            (e.student_subject_summaries as {
              subject_id?: string;
              final_score: number | null;
              period_type?: string;
            }[]) ?? [];
          const semSums = allSums.filter(
            (s) => !s.period_type || s.period_type === "AKHIR_SEMESTER"
          );
          const sumMap = new Map<string, number | null>();
          for (const sm of semSums) {
            if (!sm.subject_id) continue;
            sumMap.set(
              sm.subject_id,
              sm.final_score !== null && sm.final_score !== undefined
                ? Number(sm.final_score)
                : null
            );
          }
          const applicable = allSubjects.filter(
            (sub) =>
              (sub.is_active && subjectMatchesStudentReligion(sub, student.religion)) ||
              sumMap.has(sub.id)
          );
          subjectScores = applicable.map((sub) => ({
            subject_code: sub.code,
            subject_name: sub.name,
            final_score: sumMap.get(sub.id) ?? null,
          }));
          for (const [subId, val] of sumMap.entries()) {
            if (!applicable.some((s) => s.id === subId)) {
              const found = subjectById.get(subId);
              if (found) {
                subjectScores.push({
                  subject_code: found.code,
                  subject_name: found.name,
                  final_score: val,
                });
              }
            }
          }
        }

        const scores = subjectScores
          .map((s) => (s.final_score !== null && s.final_score !== undefined ? Number(s.final_score) : NaN))
          .filter((n) => Number.isFinite(n));
        const avg =
          scores.length > 0
            ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
            : null;

        const atts =
          (e.student_attendance as {
            sick_days: number;
            permission_days: number;
            absent_days: number;
            period_type: string;
          }[]) ?? [];
        const finAtt = atts.find((a) => a.period_type === "AKHIR_SEMESTER") ?? atts[0];

        const notes =
          (e.homeroom_notes as {
            promotion_status?: string | null;
            next_grade_label?: string | null;
            period_type: string;
          }[]) ?? [];
        const finNote = notes.find((n) => n.period_type === "AKHIR_SEMESTER") ?? notes[0];
        const snapAtt = finSnap?.is_finalized ? finSnap.attendance_snapshot : undefined;

        return {
          year_label: ay?.year_label ?? "-",
          semester: ay?.semester ?? 1,
          grade_label: cgGrade?.label ?? "-",
          class_name: cg?.name ?? "-",
          enrollment_status: e.enrollment_status,
          is_finalized: finSnap?.is_finalized ?? false,
          finalized_at: finSnap?.finalized_at ?? null,
          average_score: avg,
          sick_days: snapAtt?.sick_days ?? finAtt?.sick_days ?? 0,
          permission_days: snapAtt?.permission_days ?? finAtt?.permission_days ?? 0,
          absent_days: snapAtt?.absent_days ?? finAtt?.absent_days ?? 0,
          promotion_status: snapAtt?.promotion_status ?? finNote?.promotion_status ?? null,
          next_grade_label: snapAtt?.next_grade_label ?? finNote?.next_grade_label ?? null,
          subjects: subjectScores,
        };
      })
      .sort((a, b) => a.year_label.localeCompare(b.year_label) || a.semester - b.semester);

    return {
      school,
      student,
      history,
    };
  },

  async buildGradesExcelBuffer(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    periodType: PeriodType
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const session = await requireWebSession();
    const [rows, subjects, classes, years] = await Promise.all([
      webApi.listSubjectGrades(academicYearId, classGroupId, subjectId, periodType),
      webApi.listSubjects(),
      webApi.listClassGroups(academicYearId),
      webApi.listAcademicYears(),
    ]);
    const sub = subjects.find((s) => s.id === subjectId);
    const cls = classes.find((c) => c.id === classGroupId);
    const year = years.find((y) => y.id === academicYearId) ?? null;
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "E-RAPORT By WanDrone APP";
    const ws = wb.addWorksheet("Nilai Mata Pelajaran", {
      views: [{ state: "frozen", ySplit: 4 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
    });

    const thinBorder = {
      top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    };

    ws.mergeCells("A1:G1");
    ws.getCell("A1").value = `TEMPLATE INPUT NILAI ${sub?.name?.toUpperCase() ?? "MATA PELAJARAN"} — E-RAPORT`;
    ws.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
    ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 26;

    ws.mergeCells("A2:G2");
    ws.getCell("A2").value = `${session.school_name} | Jangan ubah kolom A (Enrollment ID) agar pemetaan nilai siswa akurat.`;
    ws.getCell("A2").font = { italic: true, size: 10, color: { argb: "FF0F766E" } };
    ws.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDFA" } };
    ws.getCell("A2").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(2).height = 22;

    ws.getRow(3).height = 8;

    const headerRow = ws.addRow([
      "Enrollment ID",
      "No Absen",
      "NIS",
      "NISN",
      "Nama Siswa",
      "Nilai Akhir (0-100)",
      "Catatan Deskripsi (Opsional)",
    ]);
    headerRow.height = 26;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = thinBorder;
    });

    rows.forEach((r, idx) => {
      const dataRow = ws.addRow([
        r.student_enrollment_id,
        r.attendance_number ?? idx + 1,
        sanitizeExcelText(r.nis ?? ""),
        sanitizeExcelText(r.nisn ?? ""),
        sanitizeExcelText(r.student_name),
        r.final_score ?? "",
        sanitizeExcelText(r.final_description ?? ""),
      ]);
      dataRow.height = 22;
      const zebra = idx % 2 === 1;
      dataRow.eachCell((cell, colIdx) => {
        cell.border = thinBorder;
        if (zebra) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
        cell.alignment = {
          vertical: "middle",
          horizontal: colIdx === 2 || colIdx === 6 ? "center" : "left",
          wrapText: colIdx === 7,
        };
        if (colIdx === 1) {
          cell.font = { size: 8, color: { argb: "FF94A3B8" } };
        }
        if (colIdx === 6) {
          cell.dataValidation = {
            type: "whole",
            operator: "between",
            allowBlank: true,
            formulae: [0, 100],
          };
        }
      });
    });

    const widths = [38, 10, 14, 15, 30, 18, 44];
    widths.forEach((w, idx) => {
      ws.getColumn(idx + 1).width = w;
    });

    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const fileName = buildTemplateNilaiExcelFileName({
      subjectName: sub?.name || sub?.code || "Mapel",
      className: cls?.name,
      academicYear: year,
    });
    return { fileName, buffer: buf };
  },

  async exportGradesExcel(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    periodType: PeriodType
  ): Promise<string | null> {
    const { fileName, buffer } = await webApi.buildGradesExcelBuffer(
      academicYearId,
      classGroupId,
      subjectId,
      periodType
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async pickAndParseGradesExcel(
    academicYearId: string,
    subjectId: string,
    periodType: PeriodType,
    classGroupId?: string
  ): Promise<GradeImportPreviewData | null> {
    await assertAcademicYearUnlocked(academicYearId);
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const buf = await file.arrayBuffer();
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Sheet Excel tidak ditemukan.");

    const subjects = await webApi.listSubjects(true);
    const currentSub = subjects.find((s) => s.id === subjectId);

    // Deteksi format resmi e-Rapor SD (f_nilai_*.xlsx: A3=NO, E3=NISN, F3=NAMA SISWA)
    const isOfficialEraporNilai =
      cellText(ws.getCell("A3").value).toUpperCase() === "NO" &&
      cellText(ws.getCell("E3").value).toUpperCase() === "NISN" &&
      cellText(ws.getCell("F3").value).toUpperCase().includes("NAMA");

    if (isOfficialEraporNilai) {
      const parsed = await parseEraporNilaiTemplate(buf);
      const [studentsList, tps, currentGradeRows] = await Promise.all([
        webApi.listStudents(academicYearId, classGroupId),
        webApi.listTujuanPembelajaran(academicYearId, subjectId),
        classGroupId
          ? webApi.listSubjectGrades(academicYearId, classGroupId, subjectId, periodType)
          : Promise.resolve([] as SubjectGradeRow[]),
      ]);

      if (currentSub) {
        const subCheck = checkTemplateSubjectMatch(parsed, currentSub);
        if (!subCheck.ok) {
          throw new Error(
            subCheck.reason ||
              `File Excel ini milik mapel "${parsed.title || "Lain"}", tidak cocok dengan mapel yang sedang dibuka (${currentSub.name}).`
          );
        }
      }

      const byNisn = new Map<string, Student>();
      const nameCounts = new Map<string, number>();
      for (const s of studentsList) {
        const normNisn = normalizeNisn(s.nisn);
        if (normNisn) byNisn.set(normNisn, s);
        const normName = normalizeStudentName(s.full_name);
        if (normName) nameCounts.set(normName, (nameCounts.get(normName) ?? 0) + 1);
      }
      const byUniqueName = new Map<string, Student>();
      for (const s of studentsList) {
        const normName = normalizeStudentName(s.full_name);
        if (normName && nameCounts.get(normName) === 1) {
          byUniqueName.set(normName, s);
        }
      }
      const currentByEnr = new Map(currentGradeRows.map((g) => [g.student_enrollment_id, g]));

      const rows: GradeImportPreviewRow[] = [];
      for (const st of parsed.students) {
        if (st.existingScore === null) continue;
        const score = Number(st.existingScore);
        if (!Number.isFinite(score) || score < 0 || score > 100) {
          rows.push({
            rowKey: `erapor-${st.rowIndex}`,
            rowIndex: st.rowIndex,
            studentEnrollmentId: null,
            studentName: st.studentName || "-",
            nisn: st.nisn || null,
            currentScore: null,
            incomingScore: null,
            currentDescription: null,
            incomingDescription: null,
            optimalTpIds: [],
            improvementTpIds: [],
            isManualOverride: false,
            status: "error",
            errorReason: `Nilai "${st.existingScore}" di luar rentang 0-100.`,
          });
          continue;
        }
        const normNisn = normalizeNisn(st.nisn);
        const normName = normalizeStudentName(st.studentName);
        const matched =
          (normNisn ? byNisn.get(normNisn) : undefined) ??
          (normName ? byUniqueName.get(normName) : undefined);
        if (!matched?.enrollment_id) {
          const isAmbiguous = Boolean(normName && (nameCounts.get(normName) ?? 0) > 1);
          rows.push({
            rowKey: `erapor-${st.rowIndex}`,
            rowIndex: st.rowIndex,
            studentEnrollmentId: null,
            studentName: st.studentName || "-",
            nisn: st.nisn || null,
            currentScore: null,
            incomingScore: Math.round(score),
            currentDescription: null,
            incomingDescription: null,
            optimalTpIds: [],
            improvementTpIds: [],
            isManualOverride: false,
            status: "error",
            errorReason: isAmbiguous
              ? "Nama ganda tanpa kecocokan NISN — dilewati demi keamanan."
              : "Siswa tidak ditemukan di kelas aktif.",
          });
          continue;
        }

        const mapped = mapEraporTpFlagsToWandroneIds(st.existingTpStatuses, parsed.tpColumns, tps);
        const cur = currentByEnr.get(matched.enrollment_id);
        const curScore = cur?.final_score ?? null;
        const nextScore = Math.round(score);
        const curOptIds =
          Array.isArray(cur?.optimal_tp_ids) && cur.optimal_tp_ids.length > 0
            ? cur.optimal_tp_ids
            : cur?.highest_tp_id
            ? [cur.highest_tp_id]
            : [];
        const curImpIds =
          Array.isArray(cur?.improvement_tp_ids) && cur.improvement_tp_ids.length > 0
            ? cur.improvement_tp_ids
            : cur?.lowest_tp_id
            ? [cur.lowest_tp_id]
            : [];
        const changed =
          curScore !== nextScore ||
          !arraysSameMembers(curOptIds, mapped.optimalTpIds) ||
          !arraysSameMembers(curImpIds, mapped.improvementTpIds);
        const tpParts: string[] = [];
        if (mapped.optimalTpIds.length > 0) tpParts.push(`${mapped.optimalTpIds.length} Optimal (T)`);
        if (mapped.improvementTpIds.length > 0) tpParts.push(`${mapped.improvementTpIds.length} Bimbingan (R)`);

        rows.push({
          rowKey: `erapor-${st.rowIndex}-${matched.enrollment_id}`,
          rowIndex: st.rowIndex,
          attendanceNumber: matched.attendance_number ?? null,
          studentEnrollmentId: matched.enrollment_id,
          studentName: matched.full_name,
          nis: matched.nis ?? null,
          nisn: matched.nisn ?? st.nisn ?? null,
          currentScore: curScore,
          incomingScore: nextScore,
          currentDescription: cur?.final_description ?? cur?.auto_description ?? null,
          incomingDescription: null,
          highestTpId: mapped.optimalTpIds[0] ?? null,
          lowestTpId: mapped.improvementTpIds[0] ?? null,
          optimalTpIds: mapped.optimalTpIds,
          improvementTpIds: mapped.improvementTpIds,
          isManualOverride: false,
          tpSummaryLabel: tpParts.length > 0 ? tpParts.join(", ") : "Tanpa T/R",
          status: curScore === null ? "new" : changed ? "changed" : "same",
        });
      }

      return {
        fileName: file.name,
        sourceFormat: "erapor_nilai",
        subjectName: parsed.title || currentSub?.name || "Mata Pelajaran",
        rows,
      };
    }

    // Format Excel WanDrone — pertahankan pilihan TP (TR/OP) yang sudah ada dan hanya aktifkan manual override jika deskripsi benar-benar diubah
    const session = await requireWebSession();
    const sb = getSupabase();
    const studentsList = classGroupId
      ? await webApi.listStudents(academicYearId, classGroupId)
      : await webApi.listStudents(academicYearId);
    const studentByEnr = new Map(
      studentsList
        .filter((s) => Boolean(s.enrollment_id))
        .map((s) => [s.enrollment_id as string, s])
    );

    let enrQ = sb
      .from("student_enrollments")
      .select("id")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId);
    if (classGroupId) enrQ = enrQ.eq("class_group_id", classGroupId);
    const { data: validEnrRows, error: enrQErr } = await enrQ;
    if (enrQErr) throw new Error(enrQErr.message);
    const validEnrIdSet = new Set((validEnrRows ?? []).map((e) => e.id));

    const existingSummaryMap = new Map<
      string,
      {
        final_score?: number | null;
        highest_tp_id?: string | null;
        lowest_tp_id?: string | null;
        optimal_tp_ids?: string[] | null;
        improvement_tp_ids?: string[] | null;
        highest_description?: string | null;
        lowest_description?: string | null;
        final_description?: string | null;
        is_manual_override?: boolean | null;
      }
    >();
    if (validEnrIdSet.size > 0) {
      const { data: existingSums, error: exSumErr } = await sb
        .from("student_subject_summaries")
        .select(
          "student_enrollment_id, final_score, highest_tp_id, lowest_tp_id, optimal_tp_ids, improvement_tp_ids, highest_description, lowest_description, final_description, is_manual_override"
        )
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("subject_id", subjectId)
        .eq("period_type", periodType)
        .in("student_enrollment_id", Array.from(validEnrIdSet));
      if (exSumErr) throw new Error(exSumErr.message);
      for (const s of existingSums ?? []) {
        existingSummaryMap.set(s.student_enrollment_id, s);
      }
    }

    let startRow = 2;
    for (let probe = 1; probe <= Math.min(10, ws.rowCount); probe++) {
      const c1 = cellText(ws.getRow(probe).getCell(1).value).toLowerCase();
      if (c1 === "enrollment id") {
        startRow = probe + 1;
        break;
      }
    }

    const rows: GradeImportPreviewRow[] = [];
    for (let rowIdx = startRow; rowIdx <= ws.rowCount; rowIdx++) {
      const row = ws.getRow(rowIdx);
      const enrId = cellText(row.getCell(1).value).trim();
      const absenText = cellText(row.getCell(2).value).trim();
      const nisText = cellText(row.getCell(3).value).trim();
      const nisnText = cellText(row.getCell(4).value).trim();
      const nameText = cellText(row.getCell(5).value).trim();
      const scoreRawText = cellText(row.getCell(6).value).trim();
      const rawDesc = cellText(row.getCell(7).value).trim();

      if (!enrId && !scoreRawText) continue;
      if (enrId && !scoreRawText) continue;

      const stu = enrId ? studentByEnr.get(enrId) : undefined;
      const normalizedScoreText = scoreRawText.replace(",", ".");
      const rawScore = Number(normalizedScoreText);
      if (!enrId || !Number.isFinite(rawScore) || rawScore < 0 || rawScore > 100) {
        rows.push({
          rowKey: `tpl-${rowIdx}`,
          rowIndex: rowIdx,
          attendanceNumber: absenText && Number.isFinite(Number(absenText)) ? Number(absenText) : null,
          studentEnrollmentId: null,
          studentName: stu?.full_name || nameText || "-",
          nis: nisText || null,
          nisn: nisnText || null,
          currentScore: null,
          incomingScore: null,
          currentDescription: null,
          incomingDescription: rawDesc || null,
          optimalTpIds: [],
          improvementTpIds: [],
          isManualOverride: false,
          status: "error",
          errorReason: "Enrollment ID atau Nilai (0-100) tidak valid.",
        });
        continue;
      }
      if (!validEnrIdSet.has(enrId)) {
        rows.push({
          rowKey: `tpl-${rowIdx}-${enrId}`,
          rowIndex: rowIdx,
          attendanceNumber: absenText && Number.isFinite(Number(absenText)) ? Number(absenText) : null,
          studentEnrollmentId: null,
          studentName: nameText || "-",
          nis: nisText || null,
          nisn: nisnText || null,
          currentScore: null,
          incomingScore: Math.round(rawScore),
          currentDescription: null,
          incomingDescription: rawDesc || null,
          optimalTpIds: [],
          improvementTpIds: [],
          isManualOverride: false,
          status: "error",
          errorReason: "Enrollment ID tidak cocok dengan kelas/semester aktif.",
        });
        continue;
      }

      const prev = existingSummaryMap.get(enrId);
      const curScore =
        prev?.final_score !== null && prev?.final_score !== undefined
          ? Number(prev.final_score)
          : null;
      const nextScore = Math.round(rawScore);
      const prevFinalDesc = (prev?.final_description ?? "").trim();
      const descChanged = Boolean(rawDesc) && rawDesc !== prevFinalDesc;
      const keepPrevManual = Boolean(rawDesc) && !descChanged && Boolean(prev?.is_manual_override);
      const isManual = descChanged || keepPrevManual;
      const changed = curScore !== nextScore || descChanged;

      rows.push({
        rowKey: `tpl-${rowIdx}-${enrId}`,
        rowIndex: rowIdx,
        attendanceNumber:
          stu?.attendance_number ??
          (absenText && Number.isFinite(Number(absenText)) ? Number(absenText) : null),
        studentEnrollmentId: enrId,
        studentName: stu?.full_name || nameText || "-",
        nis: stu?.nis ?? (nisText || null),
        nisn: stu?.nisn ?? (nisnText || null),
        currentScore: curScore,
        incomingScore: nextScore,
        currentDescription: prevFinalDesc || null,
        incomingDescription: isManual ? rawDesc : null,
        highestTpId: prev?.highest_tp_id ?? null,
        lowestTpId: prev?.lowest_tp_id ?? null,
        optimalTpIds: Array.isArray(prev?.optimal_tp_ids) ? prev.optimal_tp_ids : [],
        improvementTpIds: Array.isArray(prev?.improvement_tp_ids) ? prev.improvement_tp_ids : [],
        highestDescription: isManual ? prev?.highest_description ?? null : null,
        lowestDescription: isManual ? prev?.lowest_description ?? null : null,
        isManualOverride: isManual,
        status: curScore === null ? "new" : changed ? "changed" : "same",
      });
    }

    return {
      fileName: file.name,
      sourceFormat: "template_wandrone",
      subjectName: currentSub?.name || "Mata Pelajaran",
      rows,
    };
  },

  async applyGradesImportPlan(params: {
    academicYearId: string;
    subjectId: string;
    periodType: PeriodType;
    selectedRows: GradeImportPreviewRow[];
    totalRows: number;
    errorMessages: string[];
    skippedCount: number;
  }): Promise<ExcelImportResult> {
    await assertAcademicYearUnlocked(params.academicYearId);
    const validMap = new Map<
      string,
      {
        student_enrollment_id: string;
        final_score: number | null;
        highest_tp_id?: string | null;
        lowest_tp_id?: string | null;
        optimal_tp_ids?: string[];
        improvement_tp_ids?: string[];
        highest_description?: string | null;
        lowest_description?: string | null;
        final_description?: string | null;
        is_manual_override: boolean;
      }
    >();

    for (const r of params.selectedRows) {
      if (r.status === "error" || !r.studentEnrollmentId || r.incomingScore === null) continue;
      validMap.set(r.studentEnrollmentId, {
        student_enrollment_id: r.studentEnrollmentId,
        final_score: r.incomingScore,
        highest_tp_id: r.highestTpId ?? r.optimalTpIds[0] ?? null,
        lowest_tp_id: r.lowestTpId ?? r.improvementTpIds[0] ?? null,
        optimal_tp_ids: r.optimalTpIds,
        improvement_tp_ids: r.improvementTpIds,
        highest_description: r.highestDescription ?? null,
        lowest_description: r.lowestDescription ?? null,
        final_description: r.incomingDescription ?? null,
        is_manual_override: r.isManualOverride,
      });
    }

    const validRows = Array.from(validMap.values());
    if (validRows.length > 0) {
      await webApi.saveSubjectGrades(
        params.academicYearId,
        params.subjectId,
        params.periodType,
        validRows
      );
    }
    return {
      total_rows: params.totalRows,
      success_rows: validRows.length,
      failed_rows: params.errorMessages.length,
      errors: params.errorMessages,
      skipped_count: params.skippedCount,
    };
  },

  async buildClassRecapExcelBuffer(
    academicYearId: string,
    classGroupId: string,
    className: string
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const session = await requireWebSession();
    const [subjects, rows, classes, years] = await Promise.all([
      webApi.listSubjects(),
      webApi.getClassRecap(academicYearId, classGroupId, "AKHIR_SEMESTER"),
      webApi.listClassGroups(academicYearId),
      webApi.listAcademicYears(),
    ]);
    const activeCls = classes.find((c) => c.id === classGroupId);
    const year = years.find((y) => y.id === academicYearId) ?? null;
    const homeroomName = activeCls?.homeroom_teacher_name || session.full_name;

    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "E-RAPORT By WanDrone APP";
    const hasSubjects = subjects.length > 0;
    const ws = wb.addWorksheet("Leger Nilai", {
      views: [{ state: "frozen", ySplit: 5 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
    });

    const thinBorder = {
      top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    };

    const totalCols = 11 + subjects.length;
    ws.mergeCells(1, 1, 1, totalCols);
    ws.getCell(1, 1).value = `LEGER & REKAPITULASI NILAI ${className.toUpperCase()} — E-RAPORT`;
    ws.getCell(1, 1).font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    ws.getCell(1, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
    ws.getCell(1, 1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 26;

    ws.mergeCells(2, 1, 2, totalCols);
    ws.getCell(2, 1).value = `${toTitleCase(session.school_name)} | Wali Kelas: ${toTitleCase(homeroomName)}`;
    ws.getCell(2, 1).font = { italic: true, size: 10, color: { argb: "FF0F766E" } };
    ws.getCell(2, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDFA" } };
    ws.getCell(2, 1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(2).height = 22;

    ws.getRow(3).height = 8;

    const topHeaderRow = ws.addRow([
      "No",
      "NIS",
      "NISN",
      "Nama Peserta Didik",
      "Jenis Kelamin",
      "Tempat Lahir",
      "Tanggal Lahir",
      "Orang Tua",
      "",
      ...(hasSubjects ? ["Nilai", ...subjects.slice(1).map(() => "")] : []),
      "Rata-Rata",
      "Peringkat",
    ]);
    topHeaderRow.height = 22;

    const subHeaderRow = ws.addRow([
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "Ayah",
      "Ibu",
      ...subjects.map((s) => sanitizeExcelText(formatSubjectShortLabel(s))),
      "",
      "",
    ]);
    subHeaderRow.height = 24;

    for (const colIdx of [1, 2, 3, 4, 5, 6, 7, 10 + subjects.length, 11 + subjects.length]) {
      ws.mergeCells(4, colIdx, 5, colIdx);
    }
    ws.mergeCells(4, 8, 4, 9);
    if (hasSubjects) {
      ws.mergeCells(4, 10, 4, 9 + subjects.length);
    }

    for (const rowObj of [topHeaderRow, subHeaderRow]) {
      rowObj.eachCell((cell) => {
        cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = thinBorder;
      });
    }

    rows.forEach((r, idx) => {
      const formattedName = sanitizeExcelText(toTitleCase(r.student_name));
      const formattedPlace = sanitizeExcelText(toTitleCase(r.birth_place));
      const formattedFather = sanitizeExcelText(toTitleCase(r.father_name));
      const formattedMother = sanitizeExcelText(toTitleCase(r.mother_name));
      const dataRow = ws.addRow([
        r.attendance_number ?? idx + 1,
        sanitizeExcelText(r.nis ?? "-"),
        sanitizeExcelText(r.nisn ?? "-"),
        formattedName,
        r.gender === "L" || r.gender === "P" ? r.gender : "-",
        formattedPlace,
        sanitizeExcelText(formatDateShortId(r.birth_date)),
        formattedFather,
        formattedMother,
        ...subjects.map((s) => r.scores[s.code] ?? "-"),
        Object.keys(r.scores).length > 0 ? r.average_score : "-",
        r.rank > 0 ? r.rank : "-",
      ]);
      const needsExtraHeight =
        formattedName.length > 24 ||
        formattedPlace.length > 15 ||
        formattedFather.length > 18 ||
        formattedMother.length > 18;
      dataRow.height = needsExtraHeight ? 28 : 21;
      const zebra = idx % 2 === 1;
      const leftCols = new Set([4, 6, 8, 9]);
      dataRow.eachCell((cell, colIdx) => {
        cell.border = thinBorder;
        if (zebra) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
        cell.alignment = {
          vertical: "middle",
          horizontal: leftCols.has(colIdx) ? "left" : "center",
          wrapText: leftCols.has(colIdx),
        };
      });
    });

    const hasParentData = rows.some(
      (r) => Boolean(r.father_name?.trim()) || Boolean(r.mother_name?.trim())
    );
    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 13;
    ws.getColumn(3).width = 15;
    ws.getColumn(4).width = 25;
    ws.getColumn(5).width = 8;
    ws.getColumn(6).width = 16;
    ws.getColumn(7).width = 13;
    ws.getColumn(8).width = hasParentData ? 17 : 10;
    ws.getColumn(9).width = hasParentData ? 17 : 10;
    const excelSubWidth = subjects.length <= 8 ? 8 : 7;
    subjects.forEach((_, i) => {
      ws.getColumn(10 + i).width = excelSubWidth;
    });
    ws.getColumn(10 + subjects.length).width = 9;
    ws.getColumn(11 + subjects.length).width = 9;

    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const fileName = buildLegerExcelFileName({
      className,
      academicYear: year,
    });
    return { fileName, buffer: buf };
  },

  async exportClassRecapExcel(
    academicYearId: string,
    classGroupId: string,
    className: string
  ): Promise<string> {
    const { fileName, buffer } = await webApi.buildClassRecapExcelBuffer(
      academicYearId,
      classGroupId,
      className
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async getGradebookData(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    gradeLevelId?: number
  ): Promise<GradebookData> {
    const session = await requireWebSession();
    const sb = getSupabase();

    const formatGbError = (raw: string): string => {
      const lower = raw.toLowerCase();
      if (
        lower.includes("grade_weight_configs") ||
        lower.includes("assessments") ||
        lower.includes("assessment_scores") ||
        lower.includes("schema cache") ||
        lower.includes("does not exist")
      ) {
        return "Tabel Pengolahan Nilai (migrasi 013_grade_processing_assessments.sql) belum dijalankan di database Supabase Anda. Jalankan file migrasi tersebut di Supabase SQL Editor lalu muat ulang halaman ini.";
      }
      return raw;
    };

    const [{ data: enrollments, error: eErr }, { data: configRow, error: cErr }, { data: asmRows, error: aErr }, tps] =
      await Promise.all([
        sb
          .from("student_enrollments")
          .select("id, attendance_number, students(nis, nisn, full_name, status)")
          .eq("school_id", session.school_id)
          .eq("academic_year_id", academicYearId)
          .eq("class_group_id", classGroupId)
          .order("attendance_number", { ascending: true }),
        sb
          .from("grade_weight_configs")
          .select("*")
          .eq("school_id", session.school_id)
          .eq("academic_year_id", academicYearId)
          .eq("class_group_id", classGroupId)
          .eq("subject_id", subjectId)
          .maybeSingle(),
        sb
          .from("assessments")
          .select("*, tujuan_pembelajaran(tp_code, description)")
          .eq("school_id", session.school_id)
          .eq("academic_year_id", academicYearId)
          .eq("class_group_id", classGroupId)
          .eq("subject_id", subjectId)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
        webApi.listTujuanPembelajaran(academicYearId, subjectId, gradeLevelId),
      ]);

    if (eErr) throw new Error(eErr.message);
    if (cErr) throw new Error(formatGbError(cErr.message));
    if (aErr) throw new Error(formatGbError(aErr.message));

    const assessments: AssessmentColumn[] = (asmRows ?? []).map((row) => {
      const tp = unwrapOne(
        row.tujuan_pembelajaran as unknown as
          | { tp_code?: string; description?: string }
          | { tp_code?: string; description?: string }[]
          | null
      );
      return {
        id: row.id,
        school_id: row.school_id,
        academic_year_id: row.academic_year_id,
        class_group_id: row.class_group_id,
        subject_id: row.subject_id,
        tp_id: row.tp_id ?? null,
        tp_code: tp?.tp_code ?? null,
        tp_description: tp?.description ?? null,
        category: row.category as AssessmentCategory,
        title: row.title,
        assessment_date: row.assessment_date ?? null,
        sort_order: row.sort_order ?? 1,
      };
    });

    const asmIds = assessments.map((a) => a.id);
    const enrIds = (enrollments ?? []).map((e) => e.id);
    const scoreLookup = new Map<string, number | null>();

    if (asmIds.length > 0 && enrIds.length > 0) {
      const { data: scoreRows, error: sErr } = await sb
        .from("assessment_scores")
        .select("assessment_id, student_enrollment_id, score")
        .eq("school_id", session.school_id)
        .in("assessment_id", asmIds)
        .in("student_enrollment_id", enrIds);
      if (sErr) throw new Error(sErr.message);
      for (const sc of scoreRows ?? []) {
        const parsed =
          sc.score !== null && sc.score !== undefined ? Number(sc.score) : null;
        scoreLookup.set(
          `${sc.student_enrollment_id}:${sc.assessment_id}`,
          parsed !== null && Number.isFinite(parsed) ? parsed : null
        );
      }
    }

    const rows: GradebookStudentRow[] = (enrollments ?? [])
      .filter((enr) => {
        const st = unwrapOne(
          enr.students as unknown as { status?: string | null } | null
        );
        return !st?.status || st.status === "AKTIF";
      })
      .map((enr) => {
        const st = unwrapOne(
          enr.students as unknown as {
            nis?: string;
            nisn?: string;
            full_name: string;
          } | null
        );
        const scores: Record<string, number | null> = {};
        for (const a of assessments) {
          scores[a.id] = scoreLookup.get(`${enr.id}:${a.id}`) ?? null;
        }
        return {
          student_enrollment_id: enr.id,
          attendance_number: enr.attendance_number,
          nis: st?.nis ?? null,
          nisn: st?.nisn ?? null,
          student_name: st?.full_name ?? "-",
          scores,
        };
      });

    let resolvedCfgRow = configRow;
    if (!resolvedCfgRow) {
      const ctx = await getSiblingYearContext(session.school_id, academicYearId);
      const otherYearIds = ctx.siblingIds.filter((id) => id !== academicYearId);
      if (otherYearIds.length > 0) {
        const { data: sibCfg } = await sb
          .from("grade_weight_configs")
          .select("*")
          .eq("school_id", session.school_id)
          .in("academic_year_id", otherYearIds)
          .eq("subject_id", subjectId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (sibCfg) {
          resolvedCfgRow = {
            ...sibCfg,
            id: null,
            academic_year_id: academicYearId,
            class_group_id: classGroupId,
          };
        }
      }
    }

    const defCfg = createDefaultGradeWeightConfig(academicYearId, classGroupId, subjectId);
    const config: GradeWeightConfig = resolvedCfgRow
      ? {
          id: resolvedCfgRow.id ?? null,
          school_id: resolvedCfgRow.school_id,
          academic_year_id: academicYearId,
          class_group_id: classGroupId,
          subject_id: subjectId,
          calculation_mode: resolvedCfgRow.calculation_mode,
          weight_slm: Number(resolvedCfgRow.weight_slm ?? 60),
          weight_sts: Number(resolvedCfgRow.weight_sts ?? 20),
          weight_sas: Number(resolvedCfgRow.weight_sas ?? 20),
          kktp_threshold: Number(resolvedCfgRow.kktp_threshold ?? 75),
          kktp_high_threshold: Math.max(
            Number(resolvedCfgRow.kktp_threshold ?? 75),
            Number(resolvedCfgRow.kktp_high_threshold ?? 85)
          ),
          require_min_one_r: resolvedCfgRow.require_min_one_r !== false,
          rounding_mode: resolvedCfgRow.rounding_mode ?? "ROUND",
        }
      : defCfg;

    return { config, assessments, rows, tps };
  },

  async getGradeWeightConfig(
    academicYearId: string,
    classGroupId: string,
    subjectId: string
  ): Promise<GradeWeightConfig> {
    const session = await requireWebSession();
    const sb = getSupabase();

    const { data: configRow, error } = await sb
      .from("grade_weight_configs")
      .select("*")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .eq("class_group_id", classGroupId)
      .eq("subject_id", subjectId)
      .maybeSingle();

    if (error && !/does not exist|schema cache/i.test(error.message ?? "")) {
      throw new Error(error.message);
    }

    let resolvedCfgRow = configRow;
    if (!resolvedCfgRow) {
      const ctx = await getSiblingYearContext(session.school_id, academicYearId);
      const otherYearIds = ctx.siblingIds.filter((id) => id !== academicYearId);
      if (otherYearIds.length > 0) {
        const { data: sibCfg } = await sb
          .from("grade_weight_configs")
          .select("*")
          .eq("school_id", session.school_id)
          .in("academic_year_id", otherYearIds)
          .eq("subject_id", subjectId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (sibCfg) {
          resolvedCfgRow = {
            ...sibCfg,
            id: null,
            academic_year_id: academicYearId,
            class_group_id: classGroupId,
          };
        }
      }
    }

    const defCfg = createDefaultGradeWeightConfig(academicYearId, classGroupId, subjectId);
    return resolvedCfgRow
      ? {
          id: resolvedCfgRow.id ?? null,
          school_id: resolvedCfgRow.school_id,
          academic_year_id: academicYearId,
          class_group_id: classGroupId,
          subject_id: subjectId,
          calculation_mode: resolvedCfgRow.calculation_mode,
          weight_slm: Number(resolvedCfgRow.weight_slm ?? 60),
          weight_sts: Number(resolvedCfgRow.weight_sts ?? 20),
          weight_sas: Number(resolvedCfgRow.weight_sas ?? 20),
          kktp_threshold: Number(resolvedCfgRow.kktp_threshold ?? 75),
          kktp_high_threshold: Math.max(
            Number(resolvedCfgRow.kktp_threshold ?? 75),
            Number(resolvedCfgRow.kktp_high_threshold ?? 85)
          ),
          require_min_one_r: resolvedCfgRow.require_min_one_r !== false,
          rounding_mode: resolvedCfgRow.rounding_mode ?? "ROUND",
        }
      : defCfg;
  },

  async saveGradeWeightConfig(config: GradeWeightConfig): Promise<GradeWeightConfig> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(config.academic_year_id);
    const sb = getSupabase();
    const kktpLow = Math.max(0, Math.min(100, Math.round(config.kktp_threshold)));
    const kktpHigh = Math.max(
      kktpLow,
      Math.min(100, Math.round(config.kktp_high_threshold ?? Math.min(98, kktpLow + 10)))
    );

    const payload = {
      school_id: session.school_id,
      academic_year_id: config.academic_year_id,
      class_group_id: config.class_group_id,
      subject_id: config.subject_id,
      calculation_mode: config.calculation_mode,
      weight_slm: Math.max(0, Math.min(100, Math.round(config.weight_slm))),
      weight_sts: Math.max(0, Math.min(100, Math.round(config.weight_sts))),
      weight_sas: Math.max(0, Math.min(100, Math.round(config.weight_sas))),
      kktp_threshold: kktpLow,
      kktp_high_threshold: kktpHigh,
      require_min_one_r: config.require_min_one_r !== false,
      rounding_mode: config.rounding_mode,
      updated_by_user_id: session.user_id,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from("grade_weight_configs")
      .upsert(payload, {
        onConflict: "school_id,academic_year_id,class_group_id,subject_id",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return {
      ...config,
      kktp_threshold: kktpLow,
      kktp_high_threshold: kktpHigh,
      require_min_one_r: data.require_min_one_r !== false,
      id: data.id,
      school_id: data.school_id,
    };
  },

  async createAssessmentColumn(input: {
    academic_year_id: string;
    class_group_id: string;
    subject_id: string;
    category: AssessmentCategory;
    tp_id?: string | null;
    title: string;
    assessment_date?: string | null;
    sort_order?: number;
  }): Promise<AssessmentColumn> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(input.academic_year_id);
    const sb = getSupabase();

    const title = input.title.trim();
    if (!title) throw new Error("Judul kolom penilaian tidak boleh kosong.");
    if (input.category === "SUMATIF_TP" && !input.tp_id) {
      throw new Error("Pilih Tujuan Pembelajaran (TP) untuk Sumatif Lingkup Materi (SLM).");
    }

    const { data, error } = await sb
      .from("assessments")
      .insert({
        school_id: session.school_id,
        academic_year_id: input.academic_year_id,
        class_group_id: input.class_group_id,
        subject_id: input.subject_id,
        category: input.category,
        tp_id: input.category === "SUMATIF_TP" ? input.tp_id ?? null : null,
        title: title.slice(0, 120),
        assessment_date: input.assessment_date || null,
        sort_order: input.sort_order ?? 1,
        created_by_user_id: session.user_id,
      })
      .select("*, tujuan_pembelajaran(tp_code, description)")
      .single();
    if (error) throw new Error(error.message);
    const tp = unwrapOne(
      data.tujuan_pembelajaran as unknown as
        | { tp_code?: string; description?: string }
        | { tp_code?: string; description?: string }[]
        | null
    );
    return {
      id: data.id,
      school_id: data.school_id,
      academic_year_id: data.academic_year_id,
      class_group_id: data.class_group_id,
      subject_id: data.subject_id,
      tp_id: data.tp_id ?? null,
      tp_code: tp?.tp_code ?? null,
      tp_description: tp?.description ?? null,
      category: data.category as AssessmentCategory,
      title: data.title,
      assessment_date: data.assessment_date ?? null,
      sort_order: data.sort_order ?? 1,
    };
  },

  async deleteAssessmentColumn(academicYearId: string, assessmentId: string): Promise<void> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(academicYearId);
    const sb = getSupabase();
    const { error } = await sb
      .from("assessments")
      .delete()
      .eq("school_id", session.school_id)
      .eq("id", assessmentId);
    if (error) throw new Error(error.message);
  },

  async generateAssessmentColumnsFromTps(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    tps: TujuanPembelajaran[],
    includeSas = true
  ): Promise<number> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(academicYearId);
    const sb = getSupabase();

    const { data: existing, error: exErr } = await sb
      .from("assessments")
      .select("id, category, tp_id, sort_order")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .eq("class_group_id", classGroupId)
      .eq("subject_id", subjectId);
    if (exErr) throw new Error(exErr.message);

    const existingTpIds = new Set(
      (existing ?? [])
        .filter((a) => a.category === "SUMATIF_TP" && a.tp_id)
        .map((a) => a.tp_id as string)
    );
    const hasSas = (existing ?? []).some((a) => a.category === "SAS");
    let nextSlmNumber =
      (existing ?? []).filter((a) => a.category === "SUMATIF_TP").length + 1;
    let nextOrder =
      (existing ?? []).reduce((max, a) => Math.max(max, Number(a.sort_order ?? 0)), 0) + 1;

    const toInsert: {
      school_id: string;
      academic_year_id: string;
      class_group_id: string;
      subject_id: string;
      category: AssessmentCategory;
      tp_id: string | null;
      title: string;
      sort_order: number;
      created_by_user_id: string;
    }[] = [];

    tps.forEach((tp) => {
      if (!existingTpIds.has(tp.id)) {
        toInsert.push({
          school_id: session.school_id,
          academic_year_id: academicYearId,
          class_group_id: classGroupId,
          subject_id: subjectId,
          category: "SUMATIF_TP",
          tp_id: tp.id,
          title: `SLM ${nextSlmNumber++}`,
          sort_order: nextOrder++,
          created_by_user_id: session.user_id,
        });
      }
    });

    if (includeSas && !hasSas) {
      toInsert.push({
        school_id: session.school_id,
        academic_year_id: academicYearId,
        class_group_id: classGroupId,
        subject_id: subjectId,
        category: "SAS",
        tp_id: null,
        title: "SAS",
        sort_order: nextOrder++,
        created_by_user_id: session.user_id,
      });
    }

    if (toInsert.length === 0) return 0;
    const { error } = await sb.from("assessments").insert(toInsert);
    if (error) throw new Error(error.message);
    return toInsert.length;
  },

  async saveAssessmentScores(
    academicYearId: string,
    entries: {
      assessment_id: string;
      student_enrollment_id: string;
      score: number | null;
    }[]
  ): Promise<number> {
    const session = await requireWebSession();
    await assertAcademicYearUnlocked(academicYearId);
    if (entries.length === 0) return 0;

    const dedup = new Map<string, (typeof entries)[number]>();
    for (const e of entries) {
      if (e.assessment_id && e.student_enrollment_id) {
        dedup.set(`${e.assessment_id}:${e.student_enrollment_id}`, e);
      }
    }
    const unique = Array.from(dedup.values());
    if (unique.length === 0) return 0;

    const nowIso = new Date().toISOString();
    const payload = unique.map((e) => {
      let score: number | null = null;
      if (e.score !== null && e.score !== undefined) {
        const n = Number(e.score);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          throw new Error(`Skor penilaian tidak valid (${e.score}). Harus antara 0 sampai 100.`);
        }
        score = Math.round(n * 100) / 100;
      }
      return {
        school_id: session.school_id,
        assessment_id: e.assessment_id,
        student_enrollment_id: e.student_enrollment_id,
        score,
        updated_by_user_id: session.user_id,
        updated_at: nowIso,
      };
    });

    const sb = getSupabase();
    const { error } = await sb
      .from("assessment_scores")
      .upsert(payload, { onConflict: "assessment_id,student_enrollment_id" });
    if (error) throw new Error(error.message);
    return payload.length;
  },

  async buildGradebookExcelBuffer(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    gradeLevelId?: number,
    includeFormatif = true
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const session = await requireWebSession();
    const [gb, subjects, classes, years] = await Promise.all([
      webApi.getGradebookData(academicYearId, classGroupId, subjectId, gradeLevelId),
      webApi.listSubjects(),
      webApi.listClassGroups(academicYearId),
      webApi.listAcademicYears(),
    ]);
    const sub = subjects.find((s) => s.id === subjectId);
    const cls = classes.find((c) => c.id === classGroupId);
    const year = years.find((y) => y.id === academicYearId) ?? null;
    const cols = gb.assessments.filter(
      (a) => includeFormatif || a.category !== "FORMATIF"
    );
    const tpMap = new Map(gb.tps.map((t) => [t.id, t]));
    const validTpIds = new Set(gb.tps.map((t) => t.id));

    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "E-RAPORT By WanDrone APP";
    const ws = wb.addWorksheet("Buku Nilai Sumatif", {
      views: [{ state: "frozen", xSplit: 5, ySplit: 4 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
    });

    const totalCols = 5 + cols.length + 4;
    const lastColLetter = ws.getColumn(totalCols).letter;

    const thinBorder = {
      top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    };

    ws.mergeCells(`A1:${lastColLetter}1`);
    ws.getCell("A1").value = `BUKU NILAI & PENGOLAHAN ASESMEN — ${sub?.name?.toUpperCase() ?? "MAPEL"} (${cls?.name ?? ""})`;
    ws.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
    ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 26;

    const formulaDesc =
      gb.config.calculation_mode === "WEIGHTED_COMPONENTS"
        ? `Pembobotan (${gb.config.weight_slm}% SLM + ${gb.config.weight_sts}% STS + ${gb.config.weight_sas}% SAS)`
        : "Rata-rata Sumatif (SLM per TP + STS + SAS)";
    ws.mergeCells(`A2:${lastColLetter}2`);
    ws.getCell("A2").value = `${session.school_name} | Rumus: ${formulaDesc} | Acuan Interval KKTP: ${gb.config.kktp_threshold}–${gb.config.kktp_high_threshold}`;
    ws.getCell("A2").font = { italic: true, size: 10, color: { argb: "FF0F766E" } };
    ws.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDFA" } };
    ws.getCell("A2").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(2).height = 22;

    // Baris 3 tersembunyi menyimpan assessment_id untuk impor balik akurat
    const metaRow = ws.addRow([
      "__META_IDS__",
      "",
      "",
      "",
      "",
      ...cols.map((c) => c.id),
      "__FINAL__",
      "__CAPAIAN__",
      "__T__",
      "__R__",
    ]);
    metaRow.hidden = true;

    const headerRow = ws.addRow([
      "Enrollment ID",
      "No",
      "NIS",
      "NISN",
      "Nama Siswa",
      ...cols.map((c) => {
        const tpCode = c.tp_id ? tpMap.get(c.tp_id)?.tp_code ?? c.tp_code : null;
        return tpCode ? `${c.title}\n(${tpCode})` : `${c.title}\n(${c.category})`;
      }),
      "Nilai Akhir\n(Otomatis)",
      "Capaian",
      "TP Optimal (T)",
      "TP Perlu Peningkatan (R)",
    ]);
    headerRow.height = 30;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 9.5, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = thinBorder;
    });

    gb.rows.forEach((r, idx) => {
      const comp = computeGradebookRow(gb.assessments, r.scores, gb.config, validTpIds);
      const tText = comp.optimalTpIds
        .map((id) => tpMap.get(id)?.tp_code)
        .filter(Boolean)
        .join(", ");
      const rText = comp.improvementTpIds
        .map((id) => tpMap.get(id)?.tp_code)
        .filter(Boolean)
        .join(", ");

      const dataRow = ws.addRow([
        r.student_enrollment_id,
        r.attendance_number ?? idx + 1,
        sanitizeExcelText(r.nis ?? ""),
        sanitizeExcelText(r.nisn ?? ""),
        sanitizeExcelText(r.student_name),
        ...cols.map((c) => r.scores[c.id] ?? ""),
        comp.finalScore ?? "",
        computePredicateDescriptor(comp.finalScore),
        tText || "-",
        rText || "-",
      ]);
      dataRow.height = tText.length > 24 || rText.length > 24 ? 32 : 22;
      const zebra = idx % 2 === 1;
      dataRow.eachCell((cell, colIdx) => {
        cell.border = thinBorder;
        if (zebra) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
        const isScoreCol = colIdx >= 6 && colIdx <= 5 + cols.length;
        const isFinalCol = colIdx === 6 + cols.length;
        cell.alignment = {
          vertical: "middle",
          horizontal:
            colIdx === 2 || isScoreCol || isFinalCol || colIdx === 7 + cols.length
              ? "center"
              : "left",
          wrapText: colIdx === 5 || colIdx >= 8 + cols.length,
        };
        if (colIdx === 1) cell.font = { size: 8, color: { argb: "FF94A3B8" } };
        if (isScoreCol) {
          cell.dataValidation = {
            type: "decimal",
            operator: "between",
            allowBlank: true,
            formulae: [0, 100],
          };
        }
        if (isFinalCol) {
          cell.font = { bold: true, color: { argb: "FF0F766E" } };
        }
      });
    });

    // Baris Ringkasan Statistik
    const stats = computeGradebookStats(gb.assessments, gb.rows, gb.config, validTpIds);
    const avgRow = ws.addRow([
      "",
      "",
      "",
      "",
      "Rata-rata Kelas",
      ...cols.map((c) => {
        const s = stats.colStats[c.id];
        return s?.avg !== null && s?.avg !== undefined ? Number(s.avg.toFixed(1)) : "-";
      }),
      stats.finalStats.avg !== null ? Number(stats.finalStats.avg.toFixed(1)) : "-",
      "",
      "",
      "",
    ]);
    avgRow.eachCell((cell) => {
      cell.border = thinBorder;
      cell.font = { bold: true, size: 9.5 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    });

    ws.getColumn(1).width = 36;
    ws.getColumn(2).width = 6;
    ws.getColumn(3).width = 13;
    ws.getColumn(4).width = 14;
    ws.getColumn(5).width = 28;
    cols.forEach((_, idx) => {
      ws.getColumn(6 + idx).width = 13;
    });
    ws.getColumn(6 + cols.length).width = 14;
    ws.getColumn(7 + cols.length).width = 18;
    ws.getColumn(8 + cols.length).width = 18;
    ws.getColumn(9 + cols.length).width = 22;

    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const fileName = buildBukuNilaiExcelFileName({
      subjectName: sub?.name || sub?.code || "Mapel",
      className: cls?.name || "Kelas",
      academicYear: year,
    });
    return { fileName, buffer: buf };
  },

  async exportGradebookExcel(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    gradeLevelId?: number,
    includeFormatif = true
  ): Promise<string | null> {
    const { fileName, buffer } = await webApi.buildGradebookExcelBuffer(
      academicYearId,
      classGroupId,
      subjectId,
      gradeLevelId,
      includeFormatif
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async pickAndParseGradebookExcel(
    academicYearId: string,
    classGroupId: string,
    subjectId: string
  ): Promise<GradebookImportPreviewData | null> {
    await assertAcademicYearUnlocked(academicYearId);
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const buf = await file.arrayBuffer();
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Sheet Excel tidak ditemukan.");

    const gb = await webApi.getGradebookData(academicYearId, classGroupId, subjectId);
    if (gb.assessments.length === 0) {
      throw new Error("Belum ada kolom penilaian pada mapel ini. Buat kolom terlebih dahulu.");
    }

    const asmById = new Map(gb.assessments.map((a) => [a.id, a]));
    const asmByTitle = new Map(
      gb.assessments.map((a) => [a.title.trim().toLowerCase(), a])
    );

    // Cari baris header ("Nama Siswa") & baris metadata ID jika tersedia
    let headerRowIdx = 4;
    for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
      const val5 = cellText(ws.getRow(r).getCell(5).value).toLowerCase();
      if (val5.includes("nama")) {
        headerRowIdx = r;
        break;
      }
    }
    const metaRow = headerRowIdx > 1 ? ws.getRow(headerRowIdx - 1) : null;
    const headerRow = ws.getRow(headerRowIdx);

    const colMappings: { colIdx: number; assessment: AssessmentColumn }[] = [];
    for (let c = 1; c <= headerRow.cellCount; c++) {
      const metaVal = metaRow ? cellText(metaRow.getCell(c).value).trim() : "";
      const headRaw = cellText(headerRow.getCell(c).value).split("\n")[0].trim().toLowerCase();
      const matchedAsm =
        (metaVal ? asmById.get(metaVal) : undefined) ??
        (headRaw ? asmByTitle.get(headRaw) : undefined);
      if (matchedAsm) {
        colMappings.push({ colIdx: c, assessment: matchedAsm });
      }
    }

    if (colMappings.length === 0) {
      throw new Error(
        "Tidak ada kolom penilaian yang cocok dengan Buku Nilai saat ini. Unduh ulang template Excel Buku Nilai terlebih dahulu."
      );
    }

    const rowByEnrId = new Map(gb.rows.map((r) => [r.student_enrollment_id, r]));
    const rowByNisn = new Map(
      gb.rows
        .filter((r) => normalizeNisn(r.nisn))
        .map((r) => [normalizeNisn(r.nisn), r])
    );

    const rows: GradebookImportPreviewRow[] = [];
    for (let rIdx = headerRowIdx + 1; rIdx <= ws.rowCount; rIdx++) {
      const row = ws.getRow(rIdx);
      const colA = cellText(row.getCell(1).value).trim();
      const colNisn = normalizeNisn(cellText(row.getCell(4).value));
      const colName = cellText(row.getCell(5).value).trim();
      if (!colA && !colNisn && (!colName || colName.toLowerCase().includes("rata-rata"))) {
        continue;
      }

      const matched =
        (colA ? rowByEnrId.get(colA) : undefined) ??
        (colNisn ? rowByNisn.get(colNisn) : undefined);
      if (!matched) {
        rows.push({
          rowKey: `gb-${rIdx}`,
          rowIndex: rIdx,
          studentEnrollmentId: null,
          studentName: colName || "-",
          nisn: colNisn || null,
          scores: [],
          changedCount: 0,
          status: "error",
          errorReason: "Siswa tidak ditemukan di kelas aktif.",
        });
        continue;
      }

      let errorReason: string | undefined;
      const scores: GradebookImportScoreDiff[] = [];
      for (const m of colMappings) {
        const rawText = cellText(row.getCell(m.colIdx).value).trim();
        const oldScoreRaw = matched.scores[m.assessment.id];
        const oldScore =
          oldScoreRaw !== null && oldScoreRaw !== undefined ? Number(oldScoreRaw) : null;
        if (!rawText || rawText === "-") {
          scores.push({
            assessmentId: m.assessment.id,
            title: m.assessment.title,
            oldScore,
            newScore: null,
            changed: oldScore !== null,
          });
          continue;
        }
        const num = Number(rawText.replace(",", "."));
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          errorReason = `Kolom ${m.assessment.title}: Nilai "${rawText}" tidak valid (0–100).`;
          break;
        }
        const rounded = Math.round(num * 100) / 100;
        scores.push({
          assessmentId: m.assessment.id,
          title: m.assessment.title,
          oldScore,
          newScore: rounded,
          changed: oldScore !== rounded,
        });
      }

      if (errorReason) {
        rows.push({
          rowKey: `gb-${rIdx}-${matched.student_enrollment_id}`,
          rowIndex: rIdx,
          attendanceNumber: matched.attendance_number ?? null,
          studentEnrollmentId: matched.student_enrollment_id,
          studentName: matched.student_name,
          nisn: matched.nisn ?? (colNisn || null),
          scores: [],
          changedCount: 0,
          status: "error",
          errorReason,
        });
        continue;
      }

      const changedCount = scores.filter((s) => s.changed).length;
      const allOldNull = scores.every((s) => s.oldScore === null);
      const hasAnyNew = scores.some((s) => s.newScore !== null);

      rows.push({
        rowKey: `gb-${rIdx}-${matched.student_enrollment_id}`,
        rowIndex: rIdx,
        attendanceNumber: matched.attendance_number ?? null,
        studentEnrollmentId: matched.student_enrollment_id,
        studentName: matched.student_name,
        nisn: matched.nisn ?? (colNisn || null),
        scores,
        changedCount,
        status:
          changedCount === 0
            ? "same"
            : allOldNull && hasAnyNew
            ? "new"
            : "changed",
      });
    }

    return {
      fileName: file.name,
      matchedColumns: colMappings.map((m) => ({
        id: m.assessment.id,
        title: m.assessment.title,
        category: m.assessment.category,
      })),
      rows,
    };
  },

  async applyGradebookImportPlan(params: {
    academicYearId: string;
    selectedRows: GradebookImportPreviewRow[];
    totalRows: number;
    errorMessages: string[];
    skippedCount: number;
  }): Promise<ExcelImportResult> {
    await assertAcademicYearUnlocked(params.academicYearId);
    const entries: {
      assessment_id: string;
      student_enrollment_id: string;
      score: number | null;
    }[] = [];
    let successRows = 0;

    for (const row of params.selectedRows) {
      if (row.status === "error" || !row.studentEnrollmentId) continue;
      for (const s of row.scores) {
        entries.push({
          assessment_id: s.assessmentId,
          student_enrollment_id: row.studentEnrollmentId,
          score: s.newScore,
        });
      }
      successRows++;
    }

    if (entries.length > 0) {
      await webApi.saveAssessmentScores(params.academicYearId, entries);
    }

    return {
      total_rows: params.totalRows,
      success_rows: successRows,
      failed_rows: params.errorMessages.length,
      errors: params.errorMessages,
      skipped_count: params.skippedCount,
    };
  },

  async buildAttendanceExcelBuffer(
    academicYearId: string,
    classGroupId: string
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const [rows, students, classes, years] = await Promise.all([
      webApi.listAttendanceAndNotes(classGroupId, "AKHIR_SEMESTER"),
      webApi.listStudents(academicYearId, classGroupId),
      webApi.listClassGroups(academicYearId),
      webApi.listAcademicYears(),
    ]);
    const cls = classes.find((c) => c.id === classGroupId);
    const year = years.find((y) => y.id === academicYearId) ?? null;
    const nisnMap: Record<string, string> = {};
    for (const s of students) {
      if (s.enrollment_id && s.nisn) nisnMap[s.enrollment_id] = s.nisn;
    }
    const buf = await buildAttendanceAndNotesExcel({
      className: cls?.name || "Kelas",
      gradeLabel: cls?.grade_label || "SD",
      rows,
      nisnByEnrollmentId: nisnMap,
    });
    const fileName = buildRekapKehadiranExcelFileName({
      className: cls?.name || "Kelas",
      academicYear: year,
    });
    return { fileName, buffer: buf };
  },

  async exportAttendanceExcel(
    academicYearId: string,
    classGroupId: string
  ): Promise<string> {
    const { fileName, buffer } = await webApi.buildAttendanceExcelBuffer(
      academicYearId,
      classGroupId
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async buildExtracurricularExcelBuffer(
    academicYearId: string,
    classGroupId: string
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const [rows, classes, years] = await Promise.all([
      webApi.listStudentExtracurriculars(classGroupId),
      webApi.listClassGroups(academicYearId),
      webApi.listAcademicYears(),
    ]);
    const cls = classes.find((c) => c.id === classGroupId);
    const year = years.find((y) => y.id === academicYearId) ?? null;
    const buf = await buildEkskulRecapExcel({
      className: cls?.name || "Kelas",
      gradeLabel: cls?.grade_label || "SD",
      rows,
    });
    const fileName = buildRekapEkskulExcelFileName({
      className: cls?.name || "Kelas",
      academicYear: year,
    });
    return { fileName, buffer: buf };
  },

  async exportExtracurricularExcel(
    academicYearId: string,
    classGroupId: string
  ): Promise<string> {
    const { fileName, buffer } = await webApi.buildExtracurricularExcelBuffer(
      academicYearId,
      classGroupId
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async buildKokurikulerExcelBuffer(
    academicYearId: string,
    classGroupId: string,
    gradeLevelId?: number
  ): Promise<{ fileName: string; buffer: ArrayBuffer }> {
    const [projects, students, classes, years] = await Promise.all([
      webApi.listP5Projects(academicYearId, gradeLevelId),
      webApi.listStudents(academicYearId, classGroupId),
      webApi.listClassGroups(academicYearId),
      webApi.listAcademicYears(),
    ]);
    const cls = classes.find((c) => c.id === classGroupId);
    const year = years.find((y) => y.id === academicYearId) ?? null;
    const nisnMap: Record<string, string> = {};
    for (const s of students) {
      if (s.enrollment_id && s.nisn) nisnMap[s.enrollment_id] = s.nisn;
    }
    const assessmentsEntries = await Promise.all(
      projects.map(async (p) => [p.id, await webApi.listP5Assessments(classGroupId, p.id)] as const)
    );
    const assessmentsByProject = Object.fromEntries(assessmentsEntries);
    const buf = await buildKokurikulerRecapExcel({
      className: cls?.name || "Kelas",
      gradeLabel: cls?.grade_label || "SD",
      projects,
      assessmentsByProject,
      nisnByEnrollmentId: nisnMap,
    });
    const fileName = buildRekapKokurikulerExcelFileName({
      className: cls?.name || "Kelas",
      academicYear: year,
    });
    return { fileName, buffer: buf };
  },

  async exportKokurikulerExcel(
    academicYearId: string,
    classGroupId: string,
    gradeLevelId?: number
  ): Promise<string> {
    const { fileName, buffer } = await webApi.buildKokurikulerExcelBuffer(
      academicYearId,
      classGroupId,
      gradeLevelId
    );
    triggerExcelDownload(buffer, fileName);
    return fileName;
  },

  async exportSchoolBackupJson(): Promise<string | null> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const fetchAllTps = async () => {
      const out: Record<string, unknown>[] = [];
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await sb
          .from("tujuan_pembelajaran")
          .select("*")
          .eq("school_id", session.school_id)
          .range(from, from + pageSize - 1);
        if (error) throw new Error(error.message);
        if (!data || data.length === 0) break;
        out.push(...data);
        if (data.length < pageSize) break;
      }
      return out;
    };

    const [school, years, students, subjects, extracurriculars, classesRes, allTps, p5Res] =
      await Promise.all([
        webApi.getSchoolProfile(),
        webApi.listAcademicYears(),
        fetchAllSchoolStudents(session.school_id),
        webApi.listSubjects(true),
        webApi.listExtracurriculars(),
        sb.from("class_groups").select("*").eq("school_id", session.school_id),
        fetchAllTps(),
        sb
          .from("p5_projects")
          .select("*, p5_project_targets(p5_dimension_id)")
          .eq("school_id", session.school_id),
      ]);
    if (classesRes.error) throw new Error(classesRes.error.message);
    if (p5Res.error) throw new Error(p5Res.error.message);
    const payload = JSON.stringify(
      {
        schema_version: "2.0",
        exported_at: new Date().toISOString(),
        school,
        years,
        classes: classesRes.data ?? [],
        students,
        subjects,
        tujuan_pembelajaran: allTps,
        p5_projects: p5Res.data ?? [],
        extracurriculars,
      },
      null,
      2
    );
    const fileName = `backup_erapor_${session.school_name.replace(/[^a-z0-9]+/gi, "_").toLowerCase()}.json`;
    downloadBlob(new Blob([payload], { type: "application/json" }), fileName);
    return fileName;
  },
};

export const api = webApi;
