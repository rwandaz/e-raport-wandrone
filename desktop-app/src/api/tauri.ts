import { invoke } from "@tauri-apps/api/core";
import type {
  AcademicYear,
  AdminUserRecord,
  AttendanceAndNoteRow,
  AuditLogItem,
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
  SyncConfig,
  SyncOutboxItem,
  SyncSummary,
  TujuanPembelajaran,
  UserSession,
} from "../types";
import { isTauriRuntime } from "./supabaseClient";
import { webApi } from "./webApi";

const tauriApi = {
  loginOffline: (identifier: string, password: string) =>
    invoke<UserSession>("login_offline", { identifier, password }),
  signUpWeb: async (_input: {
    full_name: string;
    email?: string;
    phone?: string;
    password: string;
    school_name: string;
    education_level_code: string;
  }): Promise<UserSession> => {
    throw new Error("Pendaftaran mandiri hanya tersedia pada versi Web.");
  },
  getCurrentSession: () => invoke<UserSession | null>("get_current_session"),
  logout: () => invoke<void>("logout"),

  adminListUsers: async (): Promise<AdminUserRecord[]> => [],
  adminCreateUser: async (_input: {
    full_name: string;
    email?: string;
    phone?: string;
    password: string;
    school_name: string;
    education_level_code: string;
    role: "user" | "super_admin";
  }): Promise<{ id: string; email: string }> => {
    throw new Error("Halaman Admin hanya tersedia pada versi Web.");
  },
  adminUpdateUser: async (_input: {
    user_id: string;
    full_name?: string;
    phone?: string;
    is_active?: boolean;
    role?: "user" | "super_admin";
    new_password?: string;
  }): Promise<void> => {},
  adminDeleteUser: async (_userId: string): Promise<void> => {},

  getDashboardStats: (academicYearId: string, periodType: PeriodType) =>
    invoke<DashboardStats>("get_dashboard_stats", { academicYearId, periodType }),

  listEducationLevels: () => invoke<EducationLevel[]>("list_education_levels"),
  listGradeLevels: (educationLevelCode?: string) =>
    invoke<GradeLevel[]>("list_grade_levels", { educationLevelCode }),
  getSchoolProfile: () => invoke<School>("get_school_profile"),
  updateSchoolProfile: (payload: Partial<School>) =>
    invoke<School>("update_school_profile", { payload }),

  listAcademicYears: () => invoke<AcademicYear[]>("list_academic_years"),
  createAcademicYear: (input: {
    year_label: string;
    semester: number;
    start_date?: string;
    end_date?: string;
    midterm_report_date?: string;
    final_report_date?: string;
    set_active: boolean;
  }) => invoke<AcademicYear>("create_academic_year", { input }),
  setActiveAcademicYear: (academicYearId: string) =>
    invoke<void>("set_active_academic_year", { academicYearId }),
  toggleAcademicYearLock: (
    academicYearId: string,
    lockType: "midterm" | "final",
    locked: boolean
  ) => invoke<void>("toggle_academic_year_lock", { academicYearId, lockType, locked }),

  listSubjects: () => invoke<Subject[]>("list_subjects"),
  upsertSubject: (input: {
    id?: string;
    code: string;
    name: string;
    short_name?: string;
    subject_group: string;
    sort_order: number;
    is_active: boolean;
  }) => invoke<Subject>("upsert_subject", { input }),

  listCapaianPembelajaran: (phaseCode?: string, educationLevelCode?: string) =>
    invoke<CapaianPembelajaran[]>("list_capaian_pembelajaran", {
      phaseCode,
      educationLevelCode,
    }),
  listTujuanPembelajaran: (
    academicYearId: string,
    subjectId?: string,
    gradeLevelId?: number
  ) =>
    invoke<TujuanPembelajaran[]>("list_tujuan_pembelajaran", {
      academicYearId,
      subjectId,
      gradeLevelId,
    }),
  upsertTujuanPembelajaran: (input: {
    id?: string;
    academic_year_id: string;
    subject_id: string;
    grade_level_id: number;
    cp_id?: string;
    tp_code: string;
    description: string;
    target_semester: number;
  }) => invoke<TujuanPembelajaran>("upsert_tujuan_pembelajaran", { input }),
  generateTpFromCp: (input: {
    academic_year_id: string;
    subject_id: string;
    cp_id?: string;
    custom_cp_text?: string;
    grade_level_ids: number[];
    semester_mode: "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT";
    max_chars?: number;
    style?: "RAPOR" | "ATP";
  }) => invoke<GeneratedTpPreview>("generate_tp_from_cp", { input }),
  batchUpsertTujuanPembelajaran: (
    items: {
      academic_year_id: string;
      subject_id: string;
      grade_level_id: number;
      cp_id?: string;
      tp_code: string;
      description: string;
      target_semester: number;
    }[]
  ) => invoke<TujuanPembelajaran[]>("batch_upsert_tujuan_pembelajaran", { items }),
  deleteTujuanPembelajaran: (tpId: string) =>
    invoke<void>("delete_tujuan_pembelajaran", { tpId }),

  listStaffMembers: () => invoke<StaffMember[]>("list_staff_members"),
  createStaffMember: (input: {
    username: string;
    email: string;
    password: string;
    full_name: string;
    nip?: string;
    nuptk?: string;
    phone?: string;
    role: string;
  }) => invoke<StaffMember>("create_staff_member", { input }),

  listClassGroups: (academicYearId: string) =>
    invoke<ClassGroup[]>("list_class_groups", { academicYearId }),
  upsertClassGroup: (input: {
    id?: string;
    academic_year_id: string;
    grade_level_id: number;
    name: string;
    homeroom_teacher_id?: string;
    capacity: number;
  }) => invoke<ClassGroup>("upsert_class_group", { input }),

  listStudents: (academicYearId: string, classGroupId?: string) =>
    invoke<Student[]>("list_students", { academicYearId, classGroupId }),
  upsertStudent: (input: {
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
  }) => invoke<Student>("upsert_student", { input }),
  deleteStudent: (studentId: string) => invoke<void>("delete_student", { studentId }),

  listSubjectGrades: (
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    periodType: PeriodType
  ) =>
    invoke<SubjectGradeRow[]>("list_subject_grades", {
      academicYearId,
      classGroupId,
      subjectId,
      periodType,
    }),
  saveSubjectGrades: (
    academicYearId: string,
    subjectId: string,
    periodType: PeriodType,
    rows: {
      student_enrollment_id: string;
      final_score?: number | null;
      highest_tp_id?: string | null;
      lowest_tp_id?: string | null;
      final_description?: string | null;
      is_manual_override: boolean;
    }[]
  ) =>
    invoke<number>("save_subject_grades", {
      academicYearId,
      subjectId,
      periodType,
      rows,
    }),

  listP5Dimensions: () => invoke<P5Dimension[]>("list_p5_dimensions"),
  listP5Projects: (academicYearId: string) =>
    invoke<P5Project[]>("list_p5_projects", { academicYearId }),
  createP5Project: (input: {
    academic_year_id: string;
    grade_level_id: number;
    theme_name: string;
    project_title: string;
    description?: string;
    target_dimension_ids: string[];
  }) => invoke<P5Project>("create_p5_project", { input }),
  listP5Assessments: (classGroupId: string, p5ProjectId: string) =>
    invoke<P5AssessmentRow[]>("list_p5_assessments", { classGroupId, p5ProjectId }),
  saveP5Assessments: (
    rows: {
      student_enrollment_id: string;
      p5_project_id: string;
      p5_dimension_id: string;
      achievement_level: string;
      process_note?: string | null;
    }[]
  ) => invoke<number>("save_p5_assessments", { rows }),

  listExtracurriculars: () => invoke<Extracurricular[]>("list_extracurriculars"),
  createExtracurricular: (name: string) =>
    invoke<Extracurricular>("create_extracurricular", { name }),
  listStudentExtracurriculars: (classGroupId: string) =>
    invoke<StudentExtracurricularRow[]>("list_student_extracurriculars", {
      classGroupId,
    }),
  saveStudentExtracurricular: (input: {
    student_enrollment_id: string;
    extracurricular_id: string;
    predicate: string;
    description?: string;
  }) => invoke<void>("save_student_extracurricular", { input }),
  deleteStudentExtracurricular: (id: string) =>
    invoke<void>("delete_student_extracurricular", { id }),

  listAttendanceAndNotes: (classGroupId: string, periodType: PeriodType) =>
    invoke<AttendanceAndNoteRow[]>("list_attendance_and_notes", {
      classGroupId,
      periodType,
    }),
  saveAttendanceAndNotes: (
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
  ) =>
    invoke<number>("save_attendance_and_notes", {
      academicYearId,
      periodType,
      rows,
    }),

  getStudentReportCard: (studentEnrollmentId: string, periodType: PeriodType) =>
    invoke<StudentReportCard>("get_student_report_card", {
      studentEnrollmentId,
      periodType,
    }),
  finalizeReportCardSnapshot: (
    studentEnrollmentId: string,
    reportType: PeriodType
  ) =>
    invoke<StudentReportCard>("finalize_report_card_snapshot", {
      studentEnrollmentId,
      reportType,
    }),
  getClassRecap: (
    academicYearId: string,
    classGroupId: string,
    periodType: PeriodType
  ) =>
    invoke<ClassRecapRow[]>("get_class_recap", {
      academicYearId,
      classGroupId,
      periodType,
    }),
  getBukuInduk: (studentId: string) =>
    invoke<BukuIndukRecord>("get_buku_induk", { studentId }),

  exportGradesExcel: (
    academicYearId: string,
    classGroupId: string,
    subjectId: string,
    periodType: PeriodType
  ) =>
    invoke<string | null>("export_grades_excel", {
      academicYearId,
      classGroupId,
      subjectId,
      periodType,
    }),
  importGradesExcel: (
    academicYearId: string,
    subjectId: string,
    periodType: PeriodType
  ) =>
    invoke<ExcelImportResult | null>("import_grades_excel", {
      academicYearId,
      subjectId,
      periodType,
    }),

  getSyncConfig: () => invoke<SyncConfig>("get_sync_config"),
  saveSyncConfig: (
    supabaseUrl: string,
    supabaseAnonKey: string,
    autoSyncEnabled: boolean
  ) =>
    invoke<SyncConfig>("save_sync_config", {
      supabaseUrl,
      supabaseAnonKey,
      autoSyncEnabled,
    }),
  listSyncOutbox: () => invoke<SyncOutboxItem[]>("list_sync_outbox"),
  listAuditLogs: () => invoke<AuditLogItem[]>("list_audit_logs"),
  testSupabaseConnection: () => invoke<string>("test_supabase_connection"),
  pushOutboxToSupabase: () => invoke<SyncSummary>("push_outbox_to_supabase"),
  backupSqliteDb: () => invoke<string | null>("backup_sqlite_db"),
};

export const api = new Proxy(tauriApi, {
  get(target, prop) {
    if (!isTauriRuntime()) {
      if (prop === "loginOffline") return webApi.loginWeb;
      if (prop in webApi) {
        return (webApi as Record<string, unknown>)[prop as string];
      }
    }
    return (target as Record<string, unknown>)[prop as string];
  },
}) as typeof tauriApi;
