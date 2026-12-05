import type { Student, SubjectGradeRow } from "../types";

export const MAX_RESTORE_STEPS = 20;

const IDB_NAME = "wandrone_erapor_sync_console_v1";
const IDB_STORE = "restore_points";
const IDB_KEY = "timeline";
const FALLBACK_LS_KEY = "wandrone_erapor_restore_points_v1";

export interface StudentRestoreSnapshot {
  id: string;
  attendance_number?: number | null;
  nis?: string | null;
  nisn?: string | null;
  full_name: string;
  gender: "L" | "P";
  birth_place?: string | null;
  religion?: string | null;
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

async function readAllFromStorage(): Promise<RestorePointRecord[]> {
  try {
    const db = await openHistoryDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? (val as RestorePointRecord[]) : []);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = window.localStorage.getItem(FALLBACK_LS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as RestorePointRecord[]) : [];
    } catch {
      return [];
    }
  }
}

async function writeAllToStorage(records: RestorePointRecord[]): Promise<void> {
  const capped = records.slice(0, MAX_RESTORE_STEPS);
  try {
    const db = await openHistoryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      store.put(capped, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      // Strip heavy binary buffer when falling back to 5MB localStorage
      const slim = capped.map((r) => ({
        ...r,
        eraporRollback: r.eraporRollback
          ? { ...r.eraporRollback, originalTemplateBase64: "" }
          : undefined,
      }));
      window.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(slim));
    } catch {
      // Ignore quota failures
    }
  }
}

export async function listRestorePoints(): Promise<RestorePointRecord[]> {
  const items = await readAllFromStorage();
  return items.slice(0, MAX_RESTORE_STEPS);
}

export async function appendRestorePoint(
  draft: Omit<RestorePointRecord, "id" | "stepNumber" | "createdAt">
): Promise<RestorePointRecord[]> {
  const existing = await readAllFromStorage();
  const maxStep = existing.reduce((m, r) => Math.max(m, r.stepNumber || 0), 0);
  const entry: RestorePointRecord = {
    ...draft,
    id: `rp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    stepNumber: maxStep + 1,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...existing].slice(0, MAX_RESTORE_STEPS);
  await writeAllToStorage(next);
  return next;
}

export async function markRestorePointRolledBack(id: string): Promise<RestorePointRecord[]> {
  const existing = await readAllFromStorage();
  const now = new Date().toISOString();
  const next = existing.map((r) => (r.id === id ? { ...r, rolledBackAt: now } : r));
  await writeAllToStorage(next);
  return next;
}

export async function clearRestoreHistory(): Promise<RestorePointRecord[]> {
  await writeAllToStorage([]);
  return [];
}

export function snapshotStudentForRestore(student: Student): StudentRestoreSnapshot {
  return {
    id: student.id,
    attendance_number: student.attendance_number ?? null,
    nis: student.nis ?? null,
    nisn: student.nisn ?? null,
    full_name: student.full_name,
    gender: student.gender,
    birth_place: student.birth_place ?? null,
    religion: student.religion ?? null,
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
