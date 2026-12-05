import type {
  AcademicYear,
  AdminUserRecord,
  AttendanceAndNoteRow,
  BukuIndukRecord,
  CapaianPembelajaran,
  ClassGroup,
  ClassRecapRow,
  DashboardStats,
  EducationLevel,
  ExcelImportResult,
  Extracurricular,
  GeneratedTpPreview,
  GradeLevel,
  P5AssessmentRow,
  P5Dimension,
  P5Project,
  PeriodType,
  School,
  StaffMember,
  Student,
  StudentExtracurricularRow,
  StudentReportCard,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
  UserSession,
} from "../types";
import {
  buildEraporTpExcel,
  cellText,
  DAPODIK_SD_SUBJECT_DEFAULTS,
  getDapodikSubjectRank,
  inferDapodikSubjectCode,
  mapTpFlagsFromColumns,
  parseEraporNilaiTemplate,
  parseFlexibleDateToIso,
  parseStudentsFromEraporExcel,
  parseTpsFromEraporExcel,
  sortSubjectsDapodikOrder,
} from "../utils/eraporSdBridge";
import { generateTpPreviewFromCp } from "../utils/tpGenerator";
import { getSupabase, hasSupabaseEnv } from "./supabaseClient";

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

function formatTpForSentence(tpDesc: string | null | undefined): string {
  if (!tpDesc) return "";
  let s = tpDesc.trim().replace(/[.]+$/, "").trim();
  const prefixes = [
    "peserta didik mampu ",
    "peserta didik dapat ",
    "peserta didik ",
    "murid mampu ",
    "murid dapat ",
    "siswa mampu ",
    "siswa dapat ",
  ];
  const lower = s.toLowerCase();
  for (const p of prefixes) {
    if (lower.startsWith(p)) {
      s = s.slice(p.length).trim();
      break;
    }
  }
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : "";
}

function generateAutoDescription(
  studentName: string,
  highestTpDesc: string | null | undefined,
  lowestTpDesc: string | null | undefined,
  score: number
): string {
  const firstName = studentName.split(/\s+/)[0] || studentName;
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
    return `Ananda ${firstName} menunjukkan penguasaan ${level} dalam ${high}. Perlu bimbingan lebih lanjut dalam ${low}.`;
  }
  if (high) {
    return `Ananda ${firstName} menunjukkan penguasaan ${level} dalam ${high}.`;
  }
  return `Ananda ${firstName} menunjukkan capaian ${level} pada mata pelajaran ini di semester berjalan.`;
}

function buildSplitDescriptions(
  optimalDescs: string[],
  improvementDescs: string[]
): { highest: string | null; lowest: string | null } {
  const cleanOpt = optimalDescs.map((d) => formatTpForSentence(d)).filter(Boolean);
  const cleanImp = improvementDescs.map((d) => formatTpForSentence(d)).filter(Boolean);
  const highest =
    cleanOpt.length > 0
      ? `Mencapai Kompetensi dengan sangat baik dalam hal ${cleanOpt.join("; ")}.`
      : null;
  const lowest =
    cleanImp.length > 0
      ? `Perlu peningkatan dalam hal ${cleanImp.join("; ")}.`
      : null;
  return { highest, lowest };
}

export function triggerExcelDownload(buf: ArrayBuffer | Uint8Array, fileName: string) {
  const bytes = buf instanceof Uint8Array ? new Uint8Array(buf) : new Uint8Array(buf);
  downloadBlob(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    fileName
  );
}

async function requireWebSession(): Promise<UserSession> {
  const s = await webApi.getCurrentSession();
  if (!s) throw new Error("Silakan login terlebih dahulu");
  return s;
}

function pickExcelFileFromBrowser(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xlsx,.xls";
    input.onchange = () => {
      resolve(input.files?.[0] ?? null);
    };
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
  URL.revokeObjectURL(url);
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
  const { data: cur } = await sb
    .from("academic_years")
    .select("*")
    .eq("id", academicYearId)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (!cur) return { current: null, siblingIds: [academicYearId], bySemester: {} };

  const { data: siblings } = await sb
    .from("academic_years")
    .select("*")
    .eq("school_id", schoolId)
    .eq("year_label", cur.year_label);

  const list = (siblings ?? [cur]) as AcademicYear[];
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
  const { data } = await sb
    .from("academic_years")
    .select("year_label, semester, is_final_locked")
    .eq("id", academicYearId)
    .eq("school_id", session.school_id)
    .maybeSingle();
  if (data?.is_final_locked) {
    throw new Error(
      `Tahun Ajaran ${data.year_label} Semester ${data.semester} berstatus TERKUNCI. Buka kunci nilai di menu Tahun Ajaran terlebih dahulu untuk menyimpan perubahan.`
    );
  }
}

async function assertEnrollmentUnlocked(enrollmentId: string): Promise<void> {
  const sb = getSupabase();
  const { data } = await sb
    .from("student_enrollments")
    .select("academic_year_id")
    .eq("id", enrollmentId)
    .maybeSingle();
  if (data?.academic_year_id) {
    await assertAcademicYearUnlocked(data.academic_year_id);
  }
}

async function syncStudentsFromSiblingSemester(
  schoolId: string,
  targetYearId: string,
  targetClassId: string
): Promise<void> {
  const sb = getSupabase();
  const { count } = await sb
    .from("student_enrollments")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("academic_year_id", targetYearId);
  if ((count ?? 0) > 0) return;

  const ctx = await getSiblingYearContext(schoolId, targetYearId);
  const otherYearId = ctx.siblingIds.find((id) => id !== targetYearId);
  if (!otherYearId) return;

  const { data: siblingEnrs } = await sb
    .from("student_enrollments")
    .select("student_id, attendance_number, enrollment_status")
    .eq("school_id", schoolId)
    .eq("academic_year_id", otherYearId);

  if (!siblingEnrs || siblingEnrs.length === 0) return;

  await sb.from("student_enrollments").upsert(
    siblingEnrs.map((e) => ({
      school_id: schoolId,
      academic_year_id: targetYearId,
      class_group_id: targetClassId,
      student_id: e.student_id,
      attendance_number: e.attendance_number,
      enrollment_status: e.enrollment_status || "AKTIF",
    })),
    { onConflict: "academic_year_id,student_id", ignoreDuplicates: true }
  );
}

export const webApi = {
  async loginWeb(identifier: string, password: string): Promise<UserSession> {
    const sb = getSupabase();
    const raw = identifier.trim();
    if (!raw || !password) {
      throw new Error("Username, email, atau nomor telepon serta kata sandi wajib diisi.");
    }

    const { data: resolved, error: rpcErr } = await sb.rpc("resolve_login_email", {
      p_identifier: raw,
    });
    if (rpcErr) throw new Error(rpcErr.message);

    const emailToUse = resolved
      ? String(resolved)
      : raw.includes("@")
      ? raw.toLowerCase()
      : "";
    if (!emailToUse) {
      throw new Error("Akun tidak ditemukan atau sedang dinonaktifkan.");
    }

    const { data: authData, error: authErr } = await sb.auth.signInWithPassword({
      email: emailToUse,
      password,
    });
    if (authErr || !authData.user) {
      throw new Error("Username / email / nomor telepon atau kata sandi salah.");
    }

    const session = await webApi.getCurrentSession();
    if (!session) {
      await sb.auth.signOut();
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
    if (input.password.length < 6) {
      throw new Error("Kata sandi minimal 6 karakter.");
    }

    const authEmail = rawEmail || `${normPhone}@phone.eraport.local`;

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
      throw new Error(error.message);
    }
    if (!data.session) {
      throw new Error(
        "Pendaftaran berhasil, namun Supabase Auth masih mewajibkan konfirmasi email. Nonaktifkan 'Confirm email' di pengaturan Supabase Auth agar langsung aktif."
      );
    }

    const session = await webApi.getCurrentSession();
    if (!session) {
      throw new Error("Gagal memuat profil sekolah baru.");
    }
    return session;
  },

  async getCurrentSession(): Promise<UserSession | null> {
    if (!hasSupabaseEnv) return null;
    const sb = getSupabase();
    const { data: userRes } = await sb.auth.getUser();
    const user = userRes?.user;
    if (!user) return null;

    const { data: profile, error: profErr } = await sb
      .from("users")
      .select("id, email, username, phone, full_name, nip, role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profErr || !profile || !profile.is_active) {
      return null;
    }

    const { data: membership } = await sb
      .from("school_memberships")
      .select("school_id, role, schools(id, name, education_level_code)")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    const school = unwrapOne(
      membership?.schools as unknown as
        | { id: string; name: string; education_level_code: string }
        | { id: string; name: string; education_level_code: string }[]
        | null
    );
    if (!school) return null;

    return {
      user_id: profile.id,
      username: profile.username || profile.phone || profile.email,
      email: profile.email,
      full_name: profile.full_name,
      nip: profile.nip,
      role: profile.role,
      school_id: school.id,
      school_name: school.name,
      education_level_code: school.education_level_code,
    };
  },

  async logout(): Promise<void> {
    const sb = getSupabase();
    await sb.auth.signOut();
  },

  // Admin Edge Function actions
  async adminListUsers(): Promise<AdminUserRecord[]> {
    const sb = getSupabase();
    const { data, error } = await sb.functions.invoke("admin-users", {
      body: { action: "list" },
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    return data.users ?? [];
  },

  async adminCreateUser(input: {
    full_name: string;
    email?: string;
    phone?: string;
    password: string;
    school_name: string;
    education_level_code: string;
    role: "user" | "super_admin";
  }): Promise<{ id: string; email: string }> {
    const sb = getSupabase();
    const { data, error } = await sb.functions.invoke("admin-users", {
      body: { action: "create", ...input },
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    return data;
  },

  async adminUpdateUser(input: {
    user_id: string;
    full_name?: string;
    phone?: string;
    is_active?: boolean;
    role?: "user" | "super_admin";
    new_password?: string;
  }): Promise<void> {
    const sb = getSupabase();
    const { data, error } = await sb.functions.invoke("admin-users", {
      body: { action: "update", ...input },
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
  },

  async adminDeleteUser(userId: string): Promise<void> {
    const sb = getSupabase();
    const { data, error } = await sb.functions.invoke("admin-users", {
      body: { action: "delete", user_id: userId },
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
  },

  async getDashboardStats(
    academicYearId: string,
    periodType: PeriodType
  ): Promise<DashboardStats> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const sid = session.school_id;

    const { data: enrRows } = await sb
      .from("student_enrollments")
      .select("id")
      .eq("school_id", sid)
      .eq("academic_year_id", academicYearId);
    const activeEnrIds = new Set((enrRows ?? []).map((e) => e.id));

    const ctx = await getSiblingYearContext(sid, academicYearId);
    const tpYearIds = ctx.siblingIds.length > 0 ? ctx.siblingIds : [academicYearId];
    const tpFilter =
      ctx.current && tpYearIds.length > 0
        ? tpYearIds
        : [academicYearId];

    const [clsRes, subRes, tpRes, sumRes, p5Res, eksRes, attRes, schRes, snapRes] =
      await Promise.all([
        sb
          .from("class_groups")
          .select("id", { count: "exact", head: true })
          .eq("school_id", sid)
          .eq("academic_year_id", academicYearId),
        sb
          .from("subjects")
          .select("id", { count: "exact", head: true })
          .eq("school_id", sid)
          .eq("is_active", true),
        sb
          .from("tujuan_pembelajaran")
          .select("id", { count: "exact", head: true })
          .eq("school_id", sid)
          .in("academic_year_id", tpFilter)
          .eq("is_active", true),
        sb
          .from("student_subject_summaries")
          .select("id", { count: "exact", head: true })
          .eq("school_id", sid)
          .eq("academic_year_id", academicYearId)
          .eq("period_type", periodType)
          .not("final_score", "is", null),
        sb
          .from("p5_student_assessments")
          .select("student_enrollment_id")
          .eq("school_id", sid),
        sb
          .from("student_extracurriculars")
          .select("student_enrollment_id")
          .eq("school_id", sid),
        sb
          .from("student_attendance")
          .select("student_enrollment_id")
          .eq("school_id", sid)
          .eq("period_type", periodType),
        sb
          .from("schools")
          .select("npsn, principal_name")
          .eq("id", sid)
          .single(),
        sb
          .from("report_card_snapshots")
          .select("id", { count: "exact", head: true })
          .eq("school_id", sid)
          .eq("academic_year_id", academicYearId)
          .eq("report_type", periodType)
          .eq("is_finalized", true),
      ]);

    const studentCount = activeEnrIds.size;
    const classCount = clsRes.count ?? 0;
    const subjectCount = subRes.count ?? 0;
    const tpCount = tpRes.count ?? 0;
    const intraTotal = studentCount * subjectCount;
    const intraFilled = sumRes.count ?? 0;

    const p5Filled = new Set(
      (p5Res.data ?? []).map((r) => r.student_enrollment_id).filter((id) => activeEnrIds.has(id))
    ).size;
    const eksFilled = new Set(
      (eksRes.data ?? []).map((r) => r.student_enrollment_id).filter((id) => activeEnrIds.has(id))
    ).size;
    const hadirFilled = new Set(
      (attRes.data ?? []).map((r) => r.student_enrollment_id).filter((id) => activeEnrIds.has(id))
    ).size;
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
            ? `Profil sekolah (NPSN / Kepala Sekolah) belum lengkap · ${studentCount} siswa terdaftar`
            : `${studentCount} siswa terdaftar di kelas aktif`,
          completed: schoolFilled && studentCount > 0,
          target_page: !schoolFilled ? "school" : "students",
        },
        {
          key: "subjects_tp",
          title: "Atur Mata Pelajaran & Susun Tujuan Pembelajaran (TP)",
          description: `${subjectCount} mata pelajaran aktif, ${tpCount} tujuan pembelajaran`,
          completed: subjectCount > 0 && tpCount > 0,
          target_page: "cp_tp",
        },
        {
          key: "grades",
          title: "Input Nilai Intrakurikuler & Pilih TP Tertinggi/Terendah",
          description: `${intraFilled} dari ${intraTotal} nilai terisi`,
          completed: intraTotal > 0 && intraFilled >= intraTotal,
          target_page: "input_nilai",
        },
        {
          key: "extras",
          title: "Lengkapi Kokurikuler (8 Dimensi), Ekstrakurikuler & Kehadiran",
          description: `Kokurikuler: ${p5Filled}/${studentCount}, Ekstrakurikuler: ${eksFilled}/${studentCount}, Kehadiran: ${hadirFilled}/${studentCount}`,
          completed: studentCount > 0 && hadirFilled >= studentCount && p5Filled > 0,
          target_page: "kehadiran",
        },
        {
          key: "reports",
          title: "Finalisasi & Cetak Rapor / Buku Induk Siswa",
          description: `${raporFinalized} arsip rapor telah difinalisasi`,
          completed: raporFinalized > 0,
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
    const sb = getSupabase();
    const { data, error } = await sb
      .from("schools")
      .update({
        npsn: payload.npsn || null,
        nss: payload.nss || null,
        name: payload.name?.trim(),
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
        principal_name: payload.principal_name || null,
        principal_nip: payload.principal_nip || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", session.school_id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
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
    if (input.set_active) {
      await sb
        .from("academic_years")
        .update({ is_active: false })
        .eq("school_id", session.school_id);
    }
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
          is_active: input.set_active,
        },
        { onConflict: "school_id,year_label,semester" }
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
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

    if (input.set_active) {
      await sb
        .from("academic_years")
        .update({ is_active: false })
        .eq("school_id", session.school_id);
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
            is_active: input.set_active && input.active_semester === 1,
          },
          {
            school_id: session.school_id,
            year_label: label,
            semester: 2,
            final_report_date: input.sem2_report_date || null,
            is_active: input.set_active && input.active_semester === 2,
          },
        ],
        { onConflict: "school_id,year_label,semester" }
      )
      .select("*");
    if (error) throw new Error(error.message);
    const list = (data ?? []) as AcademicYear[];
    const sem1 = list.find((y) => y.semester === 1) ?? list[0];
    const sem2 = list.find((y) => y.semester === 2) ?? list[1] ?? list[0];
    return { sem1, sem2 };
  },

  async setActiveAcademicYear(academicYearId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    await sb
      .from("academic_years")
      .update({ is_active: false })
      .eq("school_id", session.school_id);
    const { error } = await sb
      .from("academic_years")
      .update({ is_active: true })
      .eq("id", academicYearId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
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
    await sb
      .from("report_card_snapshots")
      .delete()
      .eq("academic_year_id", academicYearId)
      .eq("school_id", session.school_id);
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
      .select("id, is_active")
      .eq("school_id", session.school_id)
      .eq("year_label", yearLabel);
    const targets = rows ?? [];
    if (targets.some((r) => r.is_active)) {
      throw new Error("Tidak dapat menghapus Tahun Ajaran yang sedang aktif. Aktifkan tahun lain dahulu.");
    }
    const ids = targets.map((r) => r.id);
    if (ids.length === 0) return;
    await sb
      .from("report_card_snapshots")
      .delete()
      .in("academic_year_id", ids)
      .eq("school_id", session.school_id);
    const { error } = await sb
      .from("academic_years")
      .delete()
      .in("id", ids)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listSubjects(): Promise<Subject[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("subjects")
      .select("*")
      .eq("school_id", session.school_id)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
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
    const resolvedDapodik =
      input.dapodik_code !== undefined
        ? input.dapodik_code?.trim() || null
        : inferDapodikSubjectCode({
            code: upperCode,
            name: input.name.trim(),
            dapodik_code: null,
          }) || DAPODIK_SD_SUBJECT_DEFAULTS[upperCode] || null;
    const canonicalSortOrder = getDapodikSubjectRank({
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
      .select("*, regulation_versions(code)")
      .eq("education_level_code", "SD")
      .order("sort_order", { ascending: true })
      .order("cp_code", { ascending: true });
    if (phaseCode) q = q.eq("phase_code", phaseCode);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const rows: CapaianPembelajaran[] = (data ?? []).map((row) => ({
      id: row.id,
      regulation_version_id: row.regulation_version_id,
      regulation_code: (row.regulation_versions as { code?: string } | null)?.code ?? null,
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
    }));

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
    const existingAll = await api.listCapaianPembelajaran(input.phase_code);
    const existingForSub = existingAll.filter(
      (c) => c.is_custom && c.subject_code.toUpperCase() === subCode
    );
    const seq = existingForSub.length + 1;
    const cpCode =
      input.cp_code?.trim().toUpperCase() || `CP-${input.phase_code}-${subCode}-M${seq}`;

    // Cari regulation_version_id aktif (fallback ke ID standar seed)
    const { data: regRow } = await sb
      .from("regulation_versions")
      .select("id, code")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    const regId = regRow?.id ?? "reg-bskap-046-2025";
    const regCode = regRow?.code ?? "CP-MANDIRI";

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

    // Fallback lokal terisolasi per school_id jika migrasi 008 belum dijalankan di Supabase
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
      const key = `${item.subject_id}:${item.grade_level_id}:${item.tp_code}`;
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
    await assertAcademicYearUnlocked(input.academic_year_id);
    const sb = getSupabase();
    const ctx = await getSiblingYearContext(session.school_id, input.academic_year_id);
    const routedYearId =
      (!input.id && ctx.bySemester[input.target_semester]?.id) || input.academic_year_id;
    const payload = {
      ...(input.id ? { id: input.id } : {}),
      school_id: session.school_id,
      academic_year_id: routedYearId,
      subject_id: input.subject_id,
      grade_level_id: input.grade_level_id,
      cp_id: input.cp_id || null,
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
    if (error) throw new Error(error.message);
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
    const { data: row } = await sb
      .from("tujuan_pembelajaran")
      .select("academic_year_id")
      .eq("id", tpId)
      .maybeSingle();
    if (row?.academic_year_id) {
      await assertAcademicYearUnlocked(row.academic_year_id);
    }
    const { error } = await sb
      .from("tujuan_pembelajaran")
      .delete()
      .eq("id", tpId)
      .eq("school_id", session.school_id);
    if (error) throw new Error(error.message);
  },

  async listStaffMembers(): Promise<StaffMember[]> {
    const session = await requireWebSession();
    return [
      {
        user_id: session.user_id,
        username: session.username,
        email: session.email,
        full_name: session.full_name,
        nip: session.nip,
        role: session.role,
        is_active: true,
      },
    ];
  },

  async createStaffMember(): Promise<StaffMember> {
    throw new Error("Penambahan akun dilakukan oleh Admin di menu Manajemen Akun.");
  },

  async listClassGroups(academicYearId: string): Promise<ClassGroup[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const [{ data: classes, error }, { data: enrollments }] = await Promise.all([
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
    const counts = new Map<string, number>();
    for (const e of enrollments ?? []) {
      counts.set(e.class_group_id, (counts.get(e.class_group_id) ?? 0) + 1);
    }
    return (classes ?? []).map((c) => {
      const gl = c.grade_levels as { label?: string; phase_code?: string } | null;
      return {
        id: c.id,
        school_id: c.school_id,
        academic_year_id: c.academic_year_id,
        grade_level_id: c.grade_level_id,
        grade_label: gl?.label ?? null,
        phase_code: gl?.phase_code ?? null,
        name: c.name,
        homeroom_teacher_id: c.homeroom_teacher_id,
        homeroom_teacher_name: session.full_name,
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

  async exportStudentsTemplateExcel(
    studentsToPrefill?: Student[],
    fileNameOverride?: string
  ): Promise<string> {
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
      ? "DATA PESERTA DIDIK SD (1:1 DAPODIK) — E-RAPORT BY WANDRONE APP"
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
          stu.nis ?? "",
          stu.nisn ?? "",
          stu.nik ?? "",
          stu.full_name,
          stu.gender,
          stu.birth_place ?? "",
          formatDdMmYyyy(stu.birth_date),
          stu.religion ?? "",
          stu.address ?? "",
          stu.father_name ?? "",
          stu.mother_name ?? "",
          stu.guardian_phone ?? "",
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

    const buf = await wb.xlsx.writeBuffer();
    const fileName = fileNameOverride || "template_import_siswa_sd.xlsx";
    downloadBlob(
      new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      fileName
    );
    return fileName;
  },

  async exportStudentsDataExcel(
    academicYearId: string,
    classGroupId: string,
    className: string
  ): Promise<string> {
    const list = await webApi.listStudents(academicYearId, classGroupId);
    const slug = className.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    return webApi.exportStudentsTemplateExcel(list, `data_siswa_${slug}_wandrone.xlsx`);
  },

  async importStudentsExcel(
    academicYearId: string,
    classGroupId: string
  ): Promise<ExcelImportResult | null> {
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const buf = await file.arrayBuffer();
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Sheet Excel tidak ditemukan.");

    const session = await requireWebSession();
    const sb = getSupabase();

    // Gunakan parser terpadu untuk mendukung template 13-kolom, template lama 12-kolom,
    // file hasil ekspor Data Siswa, maupun format e-Rapor SD
    let hasHeaderDetected = false;
    for (let probe = 1; probe <= Math.min(12, ws.rowCount); probe++) {
      const vals: string[] = [];
      for (let c = 1; c <= Math.min(16, ws.columnCount); c++) {
        vals.push(cellText(ws.getRow(probe).getCell(c).value).toLowerCase());
      }
      if (vals.some((v) => v.includes("nama") && !v.includes("ayah") && !v.includes("ibu")) && vals.some((v) => v.includes("nisn") || v === "nis")) {
        hasHeaderDetected = true;
        break;
      }
    }

    const parsedRows = hasHeaderDetected ? await parseStudentsFromEraporExcel(buf) : [];

    const { data: existingStudents } = await sb
      .from("students")
      .select("id, nis, nisn, full_name, gender")
      .eq("school_id", session.school_id);

    const byNisn = new Map<string, { id: string; gender: "L" | "P" }>();
    const byNis = new Map<string, { id: string; gender: "L" | "P" }>();
    const byName = new Map<string, { id: string; gender: "L" | "P" }>();
    for (const s of existingStudents ?? []) {
      const meta = { id: s.id, gender: (s.gender === "P" ? "P" : "L") as "L" | "P" };
      if (s.nisn) byNisn.set(String(s.nisn).trim(), meta);
      if (s.nis) byNis.set(String(s.nis).trim(), meta);
      if (s.full_name) byName.set(String(s.full_name).trim().toLowerCase(), meta);
    }

    const errors: string[] = [];
    let successRows = 0;

    if (parsedRows.length > 0) {
      for (const row of parsedRows) {
        const matched =
          (row.nisn ? byNisn.get(row.nisn) : undefined) ??
          (row.nis ? byNis.get(row.nis) : undefined) ??
          byName.get(row.full_name.toLowerCase());
        try {
          const resolvedGender: "L" | "P" = row.gender ?? matched?.gender ?? "L";
          const saved = await webApi.upsertStudent({
            id: matched?.id,
            academic_year_id: academicYearId,
            class_group_id: classGroupId,
            attendance_number: row.attendance_number,
            nis: row.nis,
            nisn: row.nisn,
            nik: row.nik,
            full_name: row.full_name,
            gender: resolvedGender,
            birth_place: row.birth_place,
            birth_date: row.birth_date,
            religion: row.religion,
            address: row.address,
            father_name: row.father_name,
            mother_name: row.mother_name,
            guardian_phone: row.guardian_phone,
          });
          const savedMeta = { id: saved.id, gender: resolvedGender };
          if (row.nisn) byNisn.set(row.nisn, savedMeta);
          if (row.nis) byNis.set(row.nis, savedMeta);
          successRows++;
        } catch (err) {
          errors.push(`${row.full_name}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return {
        total_rows: parsedRows.length,
        success_rows: successRows,
        failed_rows: errors.length,
        errors,
      };
    }

    // Fallback positional (jika sheet tanpa baris header standar)
    let totalRows = 0;
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const fullNameRaw = cellText(row.getCell(4).value);
      const nis = cellText(row.getCell(2).value);
      const nisn = cellText(row.getCell(3).value);
      const absenRaw = cellText(row.getCell(1).value);
      const genderRaw = cellText(row.getCell(5).value).toUpperCase();

      if (!fullNameRaw && !nis && !nisn && !absenRaw) continue;
      if (fullNameRaw.startsWith("Contoh:")) continue;

      totalRows++;
      if (!fullNameRaw) {
        errors.push(`Baris ${r}: Nama Lengkap Siswa wajib diisi.`);
        continue;
      }
      const matched =
        (nisn ? byNisn.get(nisn) : undefined) ?? (nis ? byNis.get(nis) : undefined);
      const gender: "L" | "P" =
        genderRaw === "P" || genderRaw === "PEREMPUAN"
          ? "P"
          : genderRaw === "L" || genderRaw === "LAKI-LAKI"
          ? "L"
          : matched?.gender ?? "L";
      const attendanceNumber =
        absenRaw && !Number.isNaN(Number(absenRaw)) ? Number(absenRaw) : undefined;
      const birthDate = parseFlexibleDateToIso(cellText(row.getCell(7).value));

      try {
        const saved = await webApi.upsertStudent({
          id: matched?.id,
          academic_year_id: academicYearId,
          class_group_id: classGroupId,
          attendance_number: attendanceNumber,
          nis: nis || undefined,
          nisn: nisn || undefined,
          full_name: fullNameRaw,
          gender,
          birth_place: cellText(row.getCell(6).value) || undefined,
          birth_date: birthDate,
          religion: cellText(row.getCell(8).value) || undefined,
          address: cellText(row.getCell(9).value) || undefined,
          father_name: cellText(row.getCell(10).value) || undefined,
          mother_name: cellText(row.getCell(11).value) || undefined,
          guardian_phone: cellText(row.getCell(12).value) || undefined,
        });
        const savedMeta = { id: saved.id, gender };
        if (nisn) byNisn.set(nisn, savedMeta);
        if (nis) byNis.set(nis, savedMeta);
        successRows++;
      } catch (err) {
        errors.push(`Baris ${r} (${fullNameRaw}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return {
      total_rows: totalRows,
      success_rows: successRows,
      failed_rows: errors.length,
      errors,
    };
  },

  async importStudentsFromEraporExcel(
    academicYearId: string,
    classGroupId: string
  ): Promise<ExcelImportResult | null> {
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const parsed = await parseStudentsFromEraporExcel(await file.arrayBuffer());
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: existingStudents } = await sb
      .from("students")
      .select("id, nis, nisn, full_name, gender")
      .eq("school_id", session.school_id);

    const byNisn = new Map<string, { id: string; gender: "L" | "P" }>();
    const byNis = new Map<string, { id: string; gender: "L" | "P" }>();
    const byName = new Map<string, { id: string; gender: "L" | "P" }>();
    for (const s of existingStudents ?? []) {
      const meta = { id: s.id, gender: (s.gender === "P" ? "P" : "L") as "L" | "P" };
      if (s.nisn) byNisn.set(String(s.nisn).trim(), meta);
      if (s.nis) byNis.set(String(s.nis).trim(), meta);
      if (s.full_name) byName.set(String(s.full_name).trim().toLowerCase(), meta);
    }

    const errors: string[] = [];
    let successRows = 0;

    for (const row of parsed) {
      const matched =
        (row.nisn ? byNisn.get(row.nisn) : undefined) ??
        (row.nis ? byNis.get(row.nis) : undefined) ??
        byName.get(row.full_name.toLowerCase());
      try {
        const resolvedGender: "L" | "P" = row.gender ?? matched?.gender ?? "L";
        const saved = await webApi.upsertStudent({
          id: matched?.id,
          academic_year_id: academicYearId,
          class_group_id: classGroupId,
          attendance_number: row.attendance_number,
          nis: row.nis,
          nisn: row.nisn,
          nik: row.nik,
          full_name: row.full_name,
          gender: resolvedGender,
          birth_place: row.birth_place,
          birth_date: row.birth_date,
          religion: row.religion,
          address: row.address,
          father_name: row.father_name,
          mother_name: row.mother_name,
          guardian_phone: row.guardian_phone,
        });
        const savedMeta = { id: saved.id, gender: resolvedGender };
        if (row.nisn) byNisn.set(row.nisn, savedMeta);
        if (row.nis) byNis.set(row.nis, savedMeta);
        successRows++;
      } catch (e) {
        errors.push(`${row.full_name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    return {
      total_rows: parsed.length,
      success_rows: successRows,
      failed_rows: errors.length,
      errors,
    };
  },

  async importEraporTpExcel(
    academicYearId: string,
    subjectId: string,
    activeGrade: GradeLevel
  ): Promise<{ importedCount: number; skippedDuplicates: number } | null> {
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const parsed = await parseTpsFromEraporExcel(await file.arrayBuffer());
    const existingTps = await webApi.listTujuanPembelajaran(academicYearId, subjectId);
    const existingSet = new Set(
      existingTps.map(
        (t) => `${t.target_semester}::${t.description.trim().toLowerCase().replace(/\s+/g, " ")}`
      )
    );

    let nextNum = existingTps.length + 1;
    const toCreate: {
      academic_year_id: string;
      subject_id: string;
      grade_level_id: number;
      tp_code: string;
      description: string;
      target_semester: number;
    }[] = [];
    let skippedDuplicates = 0;

    for (const row of parsed) {
      const key = `${row.semester}::${row.description.trim().toLowerCase().replace(/\s+/g, " ")}`;
      if (existingSet.has(key)) {
        skippedDuplicates++;
        continue;
      }
      existingSet.add(key);
      toCreate.push({
        academic_year_id: academicYearId,
        subject_id: subjectId,
        grade_level_id: activeGrade.id,
        tp_code: `TP-${String(nextNum).padStart(2, "0")}`,
        description: row.description.trim(),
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

  async downloadEraporTpExcel(params: {
    subject: Subject;
    tps: TujuanPembelajaran[];
    activeGrade: GradeLevel;
    templateBuffer?: ArrayBuffer | null;
  }): Promise<{ fileName: string; exportedCount: number; truncatedCount: number }> {
    const res = await buildEraporTpExcel(params);
    triggerExcelDownload(res.buffer, res.fileName);
    return {
      fileName: res.fileName,
      exportedCount: res.exportedCount,
      truncatedCount: res.truncatedCount,
    };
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
        const st = row.students as unknown as Student | null;
        if (!st) return null;
        const cg = row.class_groups as { name?: string } | null;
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
          full_name: input.full_name.trim(),
          gender: input.gender,
          birth_place: input.birth_place || null,
          birth_date: input.birth_date || null,
          religion: input.religion || null,
          address: input.address || null,
          father_name: input.father_name || null,
          mother_name: input.mother_name || null,
          guardian_phone: input.guardian_phone || null,
          ...(input.status ? { status: input.status } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    if (input.class_group_id) {
      const { error: enrErr } = await sb.from("student_enrollments").upsert(
        {
          school_id: session.school_id,
          academic_year_id: input.academic_year_id,
          class_group_id: input.class_group_id,
          student_id: student.id,
          attendance_number: input.attendance_number ?? null,
        },
        { onConflict: "academic_year_id,student_id" }
      );
      if (enrErr) throw new Error(enrErr.message);
    }

    return student;
  },

  async removeStudentFromClass(enrollmentId: string): Promise<void> {
    const session = await requireWebSession();
    await assertEnrollmentUnlocked(enrollmentId);
    const sb = getSupabase();
    await sb
      .from("report_card_snapshots")
      .delete()
      .eq("student_enrollment_id", enrollmentId)
      .eq("school_id", session.school_id);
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
    const { data: enrs } = await sb
      .from("student_enrollments")
      .select("id")
      .eq("student_id", studentId)
      .eq("school_id", session.school_id);
    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length > 0) {
      await sb
        .from("report_card_snapshots")
        .delete()
        .in("student_enrollment_id", enrIds)
        .eq("school_id", session.school_id);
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
    const [{ data: enrs }, { data: sums }] = await Promise.all([
      sb
        .from("student_enrollments")
        .select("id")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("class_group_id", classGroupId),
      sb
        .from("student_subject_summaries")
        .select("subject_id, student_enrollment_id, final_score")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("period_type", periodType)
        .not("final_score", "is", null),
    ]);
    const validEnrs = new Set((enrs ?? []).map((e) => e.id));
    const counts: Record<string, number> = {};
    for (const s of sums ?? []) {
      if (!validEnrs.has(s.student_enrollment_id)) continue;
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

    const [{ data: enrollments, error: eErr }, { data: summaries }] = await Promise.all([
      sb
        .from("student_enrollments")
        .select("id, attendance_number, students(nis, nisn, full_name)")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("class_group_id", classGroupId)
        .order("attendance_number", { ascending: true }),
      sb
        .from("student_subject_summaries")
        .select("*")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("subject_id", subjectId)
        .eq("period_type", periodType),
    ]);
    if (eErr) throw new Error(eErr.message);

    const sumMap = new Map((summaries ?? []).map((s) => [s.student_enrollment_id, s]));
    return (enrollments ?? []).map((enr) => {
      const st = unwrapOne(enr.students as unknown as { nis?: string; nisn?: string; full_name: string } | null);
      const sum = sumMap.get(enr.id);
      const optIds: string[] = Array.isArray(sum?.optimal_tp_ids) && sum.optimal_tp_ids.length > 0
        ? sum.optimal_tp_ids
        : sum?.highest_tp_id
        ? [sum.highest_tp_id]
        : [];
      const impIds: string[] = Array.isArray(sum?.improvement_tp_ids) && sum.improvement_tp_ids.length > 0
        ? sum.improvement_tp_ids
        : sum?.lowest_tp_id
        ? [sum.lowest_tp_id]
        : [];

      return {
        student_enrollment_id: enr.id,
        attendance_number: enr.attendance_number,
        nis: st?.nis ?? null,
        nisn: st?.nisn ?? null,
        student_name: st?.full_name ?? "-",
        summary_id: sum?.id ?? null,
        final_score: sum?.final_score ?? null,
        predicate: sum?.predicate ?? null,
        highest_tp_id: sum?.highest_tp_id ?? optIds[0] ?? null,
        lowest_tp_id: sum?.lowest_tp_id ?? impIds[0] ?? null,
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
    const sb = getSupabase();

    const [{ data: tps }, { data: enrs }] = await Promise.all([
      sb
        .from("tujuan_pembelajaran")
        .select("id, description")
        .eq("school_id", session.school_id),
      sb
        .from("student_enrollments")
        .select("id, students(full_name)")
        .in(
          "id",
          rows.map((r) => r.student_enrollment_id)
        ),
    ]);

    const tpMap = new Map((tps ?? []).map((t) => [t.id, t.description]));
    const stuNameMap = new Map(
      (enrs ?? []).map((e) => [
        e.id,
        (e.students as { full_name?: string } | null)?.full_name ?? "Siswa",
      ])
    );

    const payload = rows.map((r) => {
      const score = r.final_score ?? null;
      const predicate = score !== null ? computePredicate(score) : null;
      const optIds =
        r.optimal_tp_ids && r.optimal_tp_ids.length > 0
          ? r.optimal_tp_ids
          : r.highest_tp_id
          ? [r.highest_tp_id]
          : [];
      const impIds =
        score === 100
          ? []
          : r.improvement_tp_ids && r.improvement_tp_ids.length > 0
          ? r.improvement_tp_ids
          : r.lowest_tp_id
          ? [r.lowest_tp_id]
          : [];

      const optDescs = optIds.map((id) => tpMap.get(id)).filter((x): x is string => Boolean(x));
      const impDescs = impIds.map((id) => tpMap.get(id)).filter((x): x is string => Boolean(x));
      const split = buildSplitDescriptions(optDescs, impDescs);

      const autoDesc =
        score !== null
          ? generateAutoDescription(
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
        : combinedManual || autoDesc;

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

  async listP5Projects(academicYearId: string): Promise<P5Project[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data, error } = await sb
      .from("p5_projects")
      .select("*, grade_levels(label), p5_project_targets(p5_dimension_id)")
      .eq("school_id", session.school_id)
      .eq("academic_year_id", academicYearId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((p) => ({
      id: p.id,
      school_id: p.school_id,
      academic_year_id: p.academic_year_id,
      grade_level_id: p.grade_level_id,
      grade_label: (p.grade_levels as { label?: string } | null)?.label ?? null,
      activity_form: (p as { activity_form?: string | null }).activity_form ?? null,
      theme_name: p.theme_name,
      project_title: p.project_title,
      description: p.description,
      target_dimension_ids: (
        (p.p5_project_targets as { p5_dimension_id: string }[]) ?? []
      ).map((t) => t.p5_dimension_id),
    }));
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
    const sb = getSupabase();
    const { data: proj, error } = await sb
      .from("p5_projects")
      .insert({
        school_id: session.school_id,
        academic_year_id: input.academic_year_id,
        grade_level_id: input.grade_level_id,
        activity_form:
          input.activity_form?.trim() || "Pembelajaran Kolaboratif Lintas Disiplin Ilmu",
        theme_name: input.theme_name.trim(),
        project_title: input.project_title.trim(),
        description: input.description || null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    if (input.target_dimension_ids.length > 0) {
      const { error: tgtErr } = await sb.from("p5_project_targets").insert(
        input.target_dimension_ids.map((dimId) => ({
          school_id: session.school_id,
          p5_project_id: proj.id,
          p5_dimension_id: dimId,
        }))
      );
      if (tgtErr) throw new Error(tgtErr.message);
    }
    return { ...proj, target_dimension_ids: input.target_dimension_ids };
  },

  async deleteP5Project(projectId: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: proj } = await sb
      .from("p5_projects")
      .select("academic_year_id")
      .eq("id", projectId)
      .maybeSingle();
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
    const [{ data: enrs }, { data: targets }, { data: existing }] = await Promise.all([
      sb
        .from("student_enrollments")
        .select("id, attendance_number, students(nis, full_name)")
        .eq("school_id", session.school_id)
        .eq("class_group_id", classGroupId)
        .order("attendance_number", { ascending: true }),
      sb
        .from("p5_project_targets")
        .select("p5_dimension_id, p5_dimensions(dimension_name)")
        .eq("p5_project_id", p5ProjectId),
      sb
        .from("p5_student_assessments")
        .select("*")
        .eq("school_id", session.school_id)
        .eq("p5_project_id", p5ProjectId),
    ]);

    const exMap = new Map(
      (existing ?? []).map((a) => [`${a.student_enrollment_id}:${a.p5_dimension_id}`, a])
    );
    const out: P5AssessmentRow[] = [];
    for (const enr of enrs ?? []) {
      const st = unwrapOne(enr.students as unknown as { nis?: string; full_name: string } | null);
      for (const t of targets ?? []) {
        const key = `${enr.id}:${t.p5_dimension_id}`;
        const prev = exMap.get(key);
        const dim = t.p5_dimensions as { dimension_name?: string } | null;
        out.push({
          student_enrollment_id: enr.id,
          student_name: st?.full_name ?? "-",
          nis: st?.nis ?? null,
          p5_project_id: p5ProjectId,
          p5_dimension_id: t.p5_dimension_id,
          dimension_name: dim?.dimension_name ?? "-",
          achievement_level: (prev?.achievement_level as P5AssessmentRow["achievement_level"]) ?? "BSH",
          process_note: prev?.process_note ?? null,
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
    if (rows[0]?.student_enrollment_id) {
      await assertEnrollmentUnlocked(rows[0].student_enrollment_id);
    }
    const sb = getSupabase();
    const payload = rows.map((r) => ({
      school_id: session.school_id,
      student_enrollment_id: r.student_enrollment_id,
      p5_project_id: r.p5_project_id,
      p5_dimension_id: r.p5_dimension_id,
      achievement_level: r.achievement_level,
      process_note: r.process_note || null,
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
    const sb = getSupabase();
    const { data, error } = await sb
      .from("extracurriculars")
      .insert({ school_id: session.school_id, name: name.trim(), is_active: true })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  async listStudentExtracurriculars(
    classGroupId: string
  ): Promise<StudentExtracurricularRow[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: enrs } = await sb
      .from("student_enrollments")
      .select("id")
      .eq("school_id", session.school_id)
      .eq("class_group_id", classGroupId);
    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length === 0) return [];

    const { data, error } = await sb
      .from("student_extracurriculars")
      .select("*, student_enrollments(students(full_name, nis, nisn)), extracurriculars(name)")
      .in("student_enrollment_id", enrIds);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => {
      const enr = row.student_enrollments as {
        students?: { full_name?: string; nis?: string; nisn?: string };
      } | null;
      const eks = row.extracurriculars as { name?: string } | null;
      return {
        id: row.id,
        student_enrollment_id: row.student_enrollment_id,
        student_name: enr?.students?.full_name ?? "-",
        nis: enr?.students?.nis ?? null,
        nisn: enr?.students?.nisn ?? null,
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
    const sb = getSupabase();
    const { error } = await sb.from("student_extracurriculars").upsert(
      {
        school_id: session.school_id,
        student_enrollment_id: input.student_enrollment_id,
        extracurricular_id: input.extracurricular_id,
        predicate: input.predicate,
        description: input.description || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_enrollment_id,extracurricular_id" }
    );
    if (error) throw new Error(error.message);
  },

  async deleteStudentExtracurricular(id: string): Promise<void> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const { data: row } = await sb
      .from("student_extracurriculars")
      .select("student_enrollment_id")
      .eq("id", id)
      .maybeSingle();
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
      .select("id, attendance_number, students(nis, full_name)")
      .eq("school_id", session.school_id)
      .eq("class_group_id", classGroupId)
      .order("attendance_number", { ascending: true });
    if (error) throw new Error(error.message);

    const enrIds = (enrs ?? []).map((e) => e.id);
    if (enrIds.length === 0) return [];

    const [{ data: atts }, { data: notes }] = await Promise.all([
      sb
        .from("student_attendance")
        .select("*")
        .in("student_enrollment_id", enrIds)
        .eq("period_type", periodType),
      sb
        .from("homeroom_notes")
        .select("*")
        .in("student_enrollment_id", enrIds)
        .eq("period_type", periodType),
    ]);

    const attMap = new Map((atts ?? []).map((a) => [a.student_enrollment_id, a]));
    const noteMap = new Map((notes ?? []).map((n) => [n.student_enrollment_id, n]));

    return (enrs ?? []).map((e) => {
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
      sick_days: number;
      permission_days: number;
      absent_days: number;
      teacher_note?: string | null;
      promotion_status?: string | null;
      next_grade_label?: string | null;
    }[]
  ): Promise<number> {
    const session = await requireWebSession();
    if (academicYearId) {
      await assertAcademicYearUnlocked(academicYearId);
    }
    const sb = getSupabase();
    const now = new Date().toISOString();

    const attPayload = rows.map((r) => ({
      school_id: session.school_id,
      student_enrollment_id: r.student_enrollment_id,
      period_type: periodType,
      sick_days: r.sick_days,
      permission_days: r.permission_days,
      absent_days: r.absent_days,
      updated_at: now,
    }));
    const notePayload = rows.map((r) => ({
      school_id: session.school_id,
      student_enrollment_id: r.student_enrollment_id,
      period_type: periodType,
      teacher_note: r.teacher_note || null,
      promotion_status: r.promotion_status || null,
      next_grade_label: r.next_grade_label || null,
      updated_by_user_id: session.user_id,
      updated_at: now,
    }));

    const [aRes, nRes] = await Promise.all([
      sb
        .from("student_attendance")
        .upsert(attPayload, { onConflict: "student_enrollment_id,period_type" }),
      sb
        .from("homeroom_notes")
        .upsert(notePayload, { onConflict: "student_enrollment_id,period_type" }),
    ]);
    if (aRes.error) throw new Error(aRes.error.message);
    if (nRes.error) throw new Error(nRes.error.message);
    return rows.length;
  },

  async getStudentReportCard(
    studentEnrollmentId: string,
    periodType: PeriodType
  ): Promise<StudentReportCard> {
    const session = await requireWebSession();
    const sb = getSupabase();

    const { data: enr, error } = await sb
      .from("student_enrollments")
      .select(
        "*, students(*), class_groups(name, grade_levels(label, phase_code)), academic_years(*)"
      )
      .eq("id", studentEnrollmentId)
      .eq("school_id", session.school_id)
      .single();
    if (error || !enr) throw new Error("Data enrollment siswa tidak ditemukan.");

    const [school, subjects, summaries, p5Rows, eksRows, attRes, noteRes, snapRes] =
      await Promise.all([
        webApi.getSchoolProfile(),
        webApi.listSubjects(),
        sb
          .from("student_subject_summaries")
          .select("*")
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("period_type", periodType),
        sb
          .from("p5_student_assessments")
          .select("*, p5_projects(activity_form, project_title, theme_name), p5_dimensions(dimension_name, sub_element_name)")
          .eq("student_enrollment_id", studentEnrollmentId),
        sb
          .from("student_extracurriculars")
          .select("*, extracurriculars(name)")
          .eq("student_enrollment_id", studentEnrollmentId),
        sb
          .from("student_attendance")
          .select("*")
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("period_type", periodType)
          .maybeSingle(),
        sb
          .from("homeroom_notes")
          .select("*")
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("period_type", periodType)
          .maybeSingle(),
        sb
          .from("report_card_snapshots")
          .select("*")
          .eq("student_enrollment_id", studentEnrollmentId)
          .eq("report_type", periodType)
          .maybeSingle(),
      ]);

    const sumMap = new Map((summaries.data ?? []).map((s) => [s.subject_id, s]));
    const cg = enr.class_groups as {
      name: string;
      grade_levels?: { label?: string; phase_code?: string };
    } | null;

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
      };
      homeroom_teacher_name?: string | null;
      homeroom_teacher_nip?: string | null;
    } | null;

    if (snap?.is_finalized && Array.isArray(snap.scores_snapshot)) {
      const attSnap = snap.attendance_snapshot ?? {};
      return {
        school: snap.school_snapshot ?? school,
        academic_year: enr.academic_years as AcademicYear,
        class_name: cg?.name ?? "-",
        grade_label: cg?.grade_levels?.label ?? "-",
        phase_code: cg?.grade_levels?.phase_code ?? "-",
        homeroom_teacher_name: snap.homeroom_teacher_name ?? session.full_name,
        homeroom_teacher_nip: snap.homeroom_teacher_nip ?? session.nip ?? null,
        student: snap.student_snapshot ?? (enr.students as Student),
        student_enrollment_id: studentEnrollmentId,
        period_type: periodType,
        subjects: snap.scores_snapshot,
        p5_assessments: Array.isArray(snap.p5_snapshot) ? snap.p5_snapshot : [],
        extracurriculars: Array.isArray(attSnap.extracurriculars)
          ? attSnap.extracurriculars
          : (eksRows.data ?? []).map((e) => ({
              name: (e.extracurriculars as { name?: string } | null)?.name ?? "-",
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

    return {
      school,
      academic_year: enr.academic_years as AcademicYear,
      class_name: cg?.name ?? "-",
      grade_label: cg?.grade_levels?.label ?? "-",
      phase_code: cg?.grade_levels?.phase_code ?? "-",
      homeroom_teacher_name: session.full_name,
      homeroom_teacher_nip: session.nip ?? null,
      student: enr.students as Student,
      student_enrollment_id: studentEnrollmentId,
      period_type: periodType,
      subjects: subjects.map((s) => {
        const sm = sumMap.get(s.id);
        return {
          subject_code: s.code,
          subject_name: s.name,
          subject_group: s.subject_group,
          final_score: sm?.final_score ?? null,
          predicate: sm?.predicate ?? null,
          final_description: sm?.final_description ?? null,
        };
      }),
      p5_assessments: (p5Rows.data ?? []).map((p) => {
        const pr = p.p5_projects as {
          activity_form?: string | null;
          project_title?: string;
          theme_name?: string;
        } | null;
        const dm = p.p5_dimensions as { dimension_name?: string; sub_element_name?: string } | null;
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
        name: (e.extracurriculars as { name?: string } | null)?.name ?? "-",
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
    const sb = getSupabase();
    await sb
      .from("report_card_snapshots")
      .delete()
      .eq("student_enrollment_id", studentEnrollmentId)
      .eq("report_type", reportType)
      .eq("school_id", session.school_id);
    const card = await webApi.getStudentReportCard(studentEnrollmentId, reportType);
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
        },
        principal_name: card.school.principal_name ?? null,
        principal_nip: card.school.principal_nip ?? null,
        homeroom_teacher_name: card.homeroom_teacher_name ?? null,
        homeroom_teacher_nip: card.homeroom_teacher_nip ?? null,
        report_place: card.school.city ?? null,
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

  async getClassRecap(
    academicYearId: string,
    classGroupId: string,
    periodType: PeriodType
  ): Promise<ClassRecapRow[]> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const [{ data: enrs }, subjects, { data: summaries }] = await Promise.all([
      sb
        .from("student_enrollments")
        .select("id, attendance_number, students(nis, nisn, full_name)")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("class_group_id", classGroupId),
      webApi.listSubjects(),
      sb
        .from("student_subject_summaries")
        .select("student_enrollment_id, subject_id, final_score")
        .eq("school_id", session.school_id)
        .eq("academic_year_id", academicYearId)
        .eq("period_type", periodType),
    ]);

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

    const rows: ClassRecapRow[] = (enrs ?? []).map((e) => {
      const st = unwrapOne(e.students as unknown as { nis?: string; nisn?: string; full_name: string } | null);
      const scores = byEnr.get(e.id) ?? {};
      const vals = Object.values(scores);
      const avg =
        vals.length > 0
          ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10
          : 0;
      return {
        student_enrollment_id: e.id,
        attendance_number: e.attendance_number,
        nis: st?.nis ?? null,
        nisn: st?.nisn ?? null,
        student_name: st?.full_name ?? "-",
        scores,
        average_score: avg,
        rank: 0,
      };
    });

    const gradedRows = [...rows]
      .filter((r) => Object.keys(r.scores).length > 0)
      .sort((a, b) => b.average_score - a.average_score);
    let currentRank = 0;
    let lastAvg: number | null = null;
    gradedRows.forEach((r, idx) => {
      if (lastAvg === null || r.average_score < lastAvg) {
        currentRank = idx + 1;
        lastAvg = r.average_score;
      }
      r.rank = currentRank;
    });
    return rows.sort((a, b) => (a.attendance_number ?? 999) - (b.attendance_number ?? 999));
  },

  async getBukuInduk(studentId: string): Promise<BukuIndukRecord> {
    const session = await requireWebSession();
    const sb = getSupabase();
    const [{ data: student, error }, { data: enrs }] = await Promise.all([
      sb
        .from("students")
        .select("*")
        .eq("id", studentId)
        .eq("school_id", session.school_id)
        .single(),
      sb
        .from("student_enrollments")
        .select(
          "id, enrollment_status, academic_years(year_label, semester), class_groups(name, grade_levels(label)), report_card_snapshots(is_finalized, finalized_at, report_type), student_subject_summaries(final_score), student_attendance(sick_days, permission_days, absent_days, period_type)"
        )
        .eq("student_id", studentId)
        .eq("school_id", session.school_id),
    ]);
    if (error || !student) throw new Error("Data siswa tidak ditemukan.");

    return {
      student,
      history: (enrs ?? []).map((e) => {
        const ay = e.academic_years as { year_label?: string; semester?: number } | null;
        const cg = e.class_groups as { name?: string; grade_levels?: { label?: string } } | null;
        const snaps = (e.report_card_snapshots as {
          is_finalized: boolean;
          finalized_at?: string;
          report_type: string;
        }[]) ?? [];
        const finSnap = snaps.find((s) => s.report_type === "AKHIR_SEMESTER") ?? snaps[0];
        const scores = ((e.student_subject_summaries as { final_score: number | null }[]) ?? [])
          .map((s) => s.final_score)
          .filter((x): x is number => x !== null);
        const avg =
          scores.length > 0
            ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
            : null;
        const atts = (e.student_attendance as {
          sick_days: number;
          permission_days: number;
          absent_days: number;
          period_type: string;
        }[]) ?? [];
        const finAtt = atts.find((a) => a.period_type === "AKHIR_SEMESTER") ?? atts[0];
        return {
          year_label: ay?.year_label ?? "-",
          semester: ay?.semester ?? 1,
          grade_label: cg?.grade_levels?.label ?? "-",
          class_name: cg?.name ?? "-",
          enrollment_status: e.enrollment_status,
          is_finalized: finSnap?.is_finalized ?? false,
          finalized_at: finSnap?.finalized_at ?? null,
          average_score: avg,
          sick_days: finAtt?.sick_days ?? 0,
          permission_days: finAtt?.permission_days ?? 0,
          absent_days: finAtt?.absent_days ?? 0,
        };
      }),
    };
  },

  async exportGradesExcel(
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    periodType: PeriodType
  ): Promise<string | null> {
    const session = await requireWebSession();
    const [rows, subjects] = await Promise.all([
      webApi.listSubjectGrades(academicYearId, classGroupId, subjectId, periodType),
      webApi.listSubjects(),
    ]);
    const sub = subjects.find((s) => s.id === subjectId);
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
        r.nis ?? "",
        r.nisn ?? "",
        r.student_name,
        r.final_score ?? "",
        r.final_description ?? "",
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

    const buf = await wb.xlsx.writeBuffer();
    const safeCode = (sub?.code || "mapel").toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const fileName = `template_nilai_${safeCode}.xlsx`;
    downloadBlob(
      new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      fileName
    );
    return fileName;
  },

  async importGradesExcel(
    academicYearId: string,
    subjectId: string,
    periodType: PeriodType,
    classGroupId?: string
  ): Promise<ExcelImportResult | null> {
    const file = await pickExcelFileFromBrowser();
    if (!file) return null;

    const buf = await file.arrayBuffer();
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Sheet Excel tidak ditemukan.");

    // Deteksi format resmi e-Rapor SD (f_nilai_*.xlsx: A3=NO, E3=NISN, F3=NAMA SISWA)
    const isOfficialEraporNilai =
      cellText(ws.getCell("A3").value).toUpperCase() === "NO" &&
      cellText(ws.getCell("E3").value).toUpperCase() === "NISN" &&
      cellText(ws.getCell("F3").value).toUpperCase().includes("NAMA");

    if (isOfficialEraporNilai) {
      const parsed = await parseEraporNilaiTemplate(buf);
      const [studentsList, tps] = await Promise.all([
        webApi.listStudents(academicYearId, classGroupId),
        webApi.listTujuanPembelajaran(academicYearId, subjectId),
      ]);
      const byNisn = new Map<string, Student>();
      const byName = new Map<string, Student>();
      for (const s of studentsList) {
        if (s.nisn?.trim()) byNisn.set(s.nisn.trim(), s);
        byName.set(s.full_name.trim().toLowerCase().replace(/\s+/g, " "), s);
      }

      const validRows: {
        student_enrollment_id: string;
        final_score: number | null;
        highest_tp_id?: string | null;
        lowest_tp_id?: string | null;
        optimal_tp_ids?: string[];
        improvement_tp_ids?: string[];
        is_manual_override: boolean;
      }[] = [];
      const errors: string[] = [];
      let totalRows = 0;

      for (const st of parsed.students) {
        if (st.existingScore === null) continue;
        totalRows++;
        const matched =
          (st.nisn ? byNisn.get(st.nisn.trim()) : undefined) ??
          byName.get(st.studentName.trim().toLowerCase().replace(/\s+/g, " "));
        if (!matched?.enrollment_id) {
          errors.push(`Baris ${st.rowIndex} (${st.studentName}): Siswa tidak ditemukan di kelas aktif.`);
          continue;
        }
        const mapped = mapTpFlagsFromColumns(st.existingTpStatuses, parsed.tpColumns, tps);
        validRows.push({
          student_enrollment_id: matched.enrollment_id,
          final_score: st.existingScore,
          highest_tp_id: mapped.optimalTpIds[0] ?? null,
          lowest_tp_id: mapped.improvementTpIds[0] ?? null,
          optimal_tp_ids: mapped.optimalTpIds,
          improvement_tp_ids: mapped.improvementTpIds,
          is_manual_override: false,
        });
      }

      if (validRows.length > 0) {
        await webApi.saveSubjectGrades(academicYearId, subjectId, periodType, validRows);
      }
      return {
        total_rows: totalRows,
        success_rows: validRows.length,
        failed_rows: errors.length,
        errors,
      };
    }

    let startRow = 2;
    for (let probe = 1; probe <= Math.min(10, ws.rowCount); probe++) {
      const c1 = cellText(ws.getRow(probe).getCell(1).value).toLowerCase();
      if (c1 === "enrollment id") {
        startRow = probe + 1;
        break;
      }
    }

    const validRows: {
      student_enrollment_id: string;
      final_score: number;
      final_description: string | null;
      is_manual_override: boolean;
    }[] = [];
    const errors: string[] = [];
    let totalRows = 0;

    for (let rowIdx = startRow; rowIdx <= ws.rowCount; rowIdx++) {
      const row = ws.getRow(rowIdx);
      const enrId = cellText(row.getCell(1).value);
      const scoreRawText = cellText(row.getCell(6).value);
      const rawDesc = cellText(row.getCell(7).value);

      if (!enrId && !scoreRawText) continue;
      if (enrId && !scoreRawText) continue;

      totalRows++;
      const rawScore = Number(scoreRawText);
      if (!enrId || Number.isNaN(rawScore) || rawScore < 0 || rawScore > 100) {
        errors.push(`Baris ${rowIdx}: ID atau Nilai (0-100) tidak valid.`);
        continue;
      }
      validRows.push({
        student_enrollment_id: enrId,
        final_score: rawScore,
        final_description: rawDesc || null,
        is_manual_override: Boolean(rawDesc),
      });
    }

    if (validRows.length > 0) {
      await webApi.saveSubjectGrades(academicYearId, subjectId, periodType, validRows);
    }
    return {
      total_rows: totalRows,
      success_rows: validRows.length,
      failed_rows: errors.length,
      errors,
    };
  },

  async exportClassRecapExcel(
    academicYearId: string,
    classGroupId: string,
    className: string
  ): Promise<string> {
    const session = await requireWebSession();
    const [subjects, rows] = await Promise.all([
      webApi.listSubjects(),
      webApi.getClassRecap(academicYearId, classGroupId, "AKHIR_SEMESTER"),
    ]);

    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "E-RAPORT By WanDrone APP";
    const ws = wb.addWorksheet("Leger Nilai", {
      views: [{ state: "frozen", ySplit: 4 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, paperSize: 9 },
    });

    const thinBorder = {
      top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    };

    const totalCols = 5 + subjects.length;
    ws.mergeCells(1, 1, 1, totalCols);
    ws.getCell(1, 1).value = `LEGER & REKAPITULASI NILAI ${className.toUpperCase()} — E-RAPORT`;
    ws.getCell(1, 1).font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    ws.getCell(1, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A0E16" } };
    ws.getCell(1, 1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(1).height = 26;

    ws.mergeCells(2, 1, 2, totalCols);
    ws.getCell(2, 1).value = `${session.school_name} | Wali Kelas: ${session.full_name}`;
    ws.getCell(2, 1).font = { italic: true, size: 10, color: { argb: "FF0F766E" } };
    ws.getCell(2, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDFA" } };
    ws.getCell(2, 1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(2).height = 22;

    ws.getRow(3).height = 8;

    const headerRow = ws.addRow([
      "No",
      "NIS",
      "Nama Peserta Didik",
      ...subjects.map((s) => s.short_name || s.code),
      "Rata-rata",
      "Peringkat",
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
        r.attendance_number ?? idx + 1,
        r.nis ?? "-",
        r.student_name,
        ...subjects.map((s) => r.scores[s.code] ?? "-"),
        Object.keys(r.scores).length > 0 ? r.average_score : "-",
        r.rank > 0 ? r.rank : "-",
      ]);
      dataRow.height = 21;
      const zebra = idx % 2 === 1;
      dataRow.eachCell((cell, colIdx) => {
        cell.border = thinBorder;
        if (zebra) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
        cell.alignment = {
          vertical: "middle",
          horizontal: colIdx === 3 ? "left" : "center",
        };
      });
    });

    ws.getColumn(1).width = 6;
    ws.getColumn(2).width = 14;
    ws.getColumn(3).width = 30;
    subjects.forEach((_, i) => {
      ws.getColumn(4 + i).width = 11;
    });
    ws.getColumn(4 + subjects.length).width = 12;
    ws.getColumn(5 + subjects.length).width = 12;

    const buf = await wb.xlsx.writeBuffer();
    const safeCls = className.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const fileName = `leger_nilai_${safeCls}.xlsx`;
    downloadBlob(
      new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      fileName
    );
    return fileName;
  },

  async exportSchoolBackupJson(): Promise<string | null> {
    const session = await requireWebSession();
    const school = await webApi.getSchoolProfile();
    const years = await webApi.listAcademicYears();
    const payload = JSON.stringify({ exported_at: new Date().toISOString(), school, years }, null, 2);
    const fileName = `backup_erapor_${session.school_name.replace(/\s+/g, "_").toLowerCase()}.json`;
    downloadBlob(new Blob([payload], { type: "application/json" }), fileName);
    return fileName;
  },
};

export const api = webApi;
