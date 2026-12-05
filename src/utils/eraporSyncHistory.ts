import type { Student, SubjectGradeRow, TujuanPembelajaran } from "../types";

export const MAX_RESTORE_STEPS = 20;

const IDB_NAME = "wandrone_erapor_sync_console_v2";
const IDB_STORE = "restore_points";
const FALLBACK_LS_PREFIX = "wandrone_erapor_restore_points_v2:";

let activeHistoryScope = "default";

/**
 * Mengatur ruang lingkup penyimpanan riwayat per sekolah & akun guru
 * agar komputer bersama tidak membocorkan data antar akun/sekolah.
 */
export function setSyncHistoryScope(schoolId?: string | null, userId?: string | null): void {
  const s = (schoolId || "").trim();
  const u = (userId || "").trim();
  activeHistoryScope = s || u ? `${s || "noschool"}:${u || "nouser"}` : "default";
}

function getScopeKey(overrideScope?: string): string {
  return overrideScope?.trim() || activeHistoryScope || "default";
}

export interface StudentRestoreSnapshot {
  id: string;
  attendance_number?: number | null;
  nis?: string | null;
  nisn?: string | null;
  nik?: string | null;
  full_name: string;
  gender: "L" | "P";
  birth_place?: string | null;
  birth_date?: string | null;
  religion?: string | null;
  address?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  guardian_phone?: string | null;
}

export interface DeletedTpRestoreSnapshot {
  academic_year_id?: string;
  subject_id?: string;
  tp_code: string;
  description: string;
  target_semester: number;
  grade_level_id: number;
  cp_id?: string | null;
}

export interface GradeRestoreSnapshot {
  student_enrollment_id: string;
  student_name: string;
  final_score: number | null;
  highest_tp_id: string | null;
  lowest_tp_id: string | null;
  optimal_tp_ids: string[];
  improvement_tp_ids: string[];
  highest_description: string | null;
  lowest_description: string | null;
  final_description: string | null;
  is_manual_override: boolean;
}

export interface AttendanceRestoreSnapshot {
  student_enrollment_id: string;
  student_name: string;
  sick_days: number;
  permission_days: number;
  absent_days: number;
  teacher_note: string | null;
  promotion_status: string | null;
  next_grade_label: string | null;
}

export interface RestoreDiffItem {
  label: string;
  sublabel?: string;
  beforeText: string;
  afterText: string;
}

export interface RestorePointRecord {
  id: string;
  stepNumber: number;
  createdAt: string;
  direction: "pull" | "push" | "rollback";
  dataType: "siswa" | "tp" | "nilai" | "ekskul" | "absensi";
  title: string;
  summary: string;
  classId: string;
  className: string;
  academicYearId: string;
  academicYearLabel: string;
  subjectId?: string;
  subjectName?: string;
  eraporOrigin: string;
  canAutoRollback: boolean;
  rollbackLimitNote?: string;
  rolledBackAt?: string;
  diffItems: RestoreDiffItem[];
  wandroneRollback?: {
    addedStudentIds?: string[];
    updatedStudents?: StudentRestoreSnapshot[];
    addedTpIds?: string[];
    deletedTps?: DeletedTpRestoreSnapshot[];
    previousGrades?: GradeRestoreSnapshot[];
    previousAttendance?: AttendanceRestoreSnapshot[];
  };
  eraporRollback?: {
    originalTemplateBase64: string;
    fileName: string;
    formAction?: string;
    formMethod?: string;
    fileFieldName?: string;
    hiddenFields?: Record<string, string>;
  };
}

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Gagal membuka IndexedDB"));
  });
}

async function readAllFromStorage(scopeKey?: string): Promise<RestorePointRecord[]> {
  const key = getScopeKey(scopeKey);
  try {
    const db = await openHistoryDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result;
          resolve(Array.isArray(val) ? (val as RestorePointRecord[]) : []);
        };
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    try {
      const raw = window.localStorage.getItem(`${FALLBACK_LS_PREFIX}${key}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as RestorePointRecord[]) : [];
    } catch {
      return [];
    }
  }
}

async function writeAllToStorage(records: RestorePointRecord[], scopeKey?: string): Promise<void> {
  const key = getScopeKey(scopeKey);
  const capped = records.slice(0, MAX_RESTORE_STEPS);
  try {
    const db = await openHistoryDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        const store = tx.objectStore(IDB_STORE);
        store.put(capped, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    try {
      // Strip binary buffer saat fallback ke localStorage 5MB dan nonaktifkan auto-rollback push agar tidak no-op
      const slim = capped.map((r) => ({
        ...r,
        canAutoRollback: r.direction === "push" ? false : r.canAutoRollback,
        rollbackLimitNote:
          r.direction === "push"
            ? "Cadangan Excel biner dipangkas karena keterbatasan penyimpanan lokal browser."
            : r.rollbackLimitNote,
        eraporRollback: r.eraporRollback
          ? { ...r.eraporRollback, originalTemplateBase64: "" }
          : undefined,
      }));
      window.localStorage.setItem(`${FALLBACK_LS_PREFIX}${key}`, JSON.stringify(slim));
    } catch {
      // Ignore quota failures
    }
  }
}

export async function listRestorePoints(scopeKey?: string): Promise<RestorePointRecord[]> {
  const items = await readAllFromStorage(scopeKey);
  return items.slice(0, MAX_RESTORE_STEPS);
}

export async function appendRestorePoint(
  draft: Omit<RestorePointRecord, "id" | "stepNumber" | "createdAt">,
  scopeKey?: string
): Promise<RestorePointRecord[]> {
  const existing = await readAllFromStorage(scopeKey);
  const maxStep = existing.reduce((m, r) => Math.max(m, r.stepNumber || 0), 0);
  const entry: RestorePointRecord = {
    ...draft,
    id: `rp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    stepNumber: maxStep + 1,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...existing].slice(0, MAX_RESTORE_STEPS);
  await writeAllToStorage(next, scopeKey);
  return next;
}

export async function markRestorePointRolledBack(
  id: string,
  scopeKey?: string
): Promise<RestorePointRecord[]> {
  const existing = await readAllFromStorage(scopeKey);
  const now = new Date().toISOString();
  const next = existing.map((r) => (r.id === id ? { ...r, rolledBackAt: now } : r));
  await writeAllToStorage(next, scopeKey);
  return next;
}

export async function clearRestoreHistory(scopeKey?: string): Promise<RestorePointRecord[]> {
  await writeAllToStorage([], scopeKey);
  return [];
}

export function snapshotStudentForRestore(student: Student): StudentRestoreSnapshot {
  return {
    id: student.id,
    attendance_number: student.attendance_number ?? null,
    nis: student.nis ?? null,
    nisn: student.nisn ?? null,
    nik: student.nik ?? null,
    full_name: student.full_name,
    gender: student.gender,
    birth_place: student.birth_place ?? null,
    birth_date: student.birth_date ?? null,
    religion: student.religion ?? null,
    address: student.address ?? null,
    father_name: student.father_name ?? null,
    mother_name: student.mother_name ?? null,
    guardian_phone: student.guardian_phone ?? null,
  };
}

export function snapshotTpForRestore(tp: TujuanPembelajaran): DeletedTpRestoreSnapshot {
  return {
    academic_year_id: tp.academic_year_id,
    subject_id: tp.subject_id,
    tp_code: tp.tp_code,
    description: tp.description,
    target_semester: tp.target_semester,
    grade_level_id: tp.grade_level_id,
    cp_id: tp.cp_id ?? null,
  };
}

export function snapshotGradeForRestore(grade: SubjectGradeRow): GradeRestoreSnapshot {
  return {
    student_enrollment_id: grade.student_enrollment_id,
    student_name: grade.student_name,
    final_score: grade.final_score ?? null,
    highest_tp_id: grade.highest_tp_id ?? null,
    lowest_tp_id: grade.lowest_tp_id ?? null,
    optimal_tp_ids: [...(grade.optimal_tp_ids || [])],
    improvement_tp_ids: [...(grade.improvement_tp_ids || [])],
    highest_description: grade.highest_description ?? null,
    lowest_description: grade.lowest_description ?? null,
    final_description: grade.final_description ?? null,
    is_manual_override: Boolean(grade.is_manual_override),
  };
}

export function downloadRestorePointJson(record: RestorePointRecord): void {
  const exportable = {
    ...record,
    eraporRollback: record.eraporRollback
      ? {
          ...record.eraporRollback,
          originalTemplateBase64: record.eraporRollback.originalTemplateBase64
            ? "(embedded-template-omitted-in-json-preview)"
            : "",
        }
      : undefined,
  };
  const blob = new Blob([JSON.stringify(exportable, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `riwayat_langkah_${record.stepNumber}_${record.dataType}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
