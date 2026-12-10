import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.mjs";
import { readSqliteBackupFile } from "./db-engine.mjs";
import { getLatestValidBackup } from "./retention.mjs";

let cachedSnapshot = null;

export function getLatestOfflineData() {
  const cfg = loadConfig();
  const latest = getLatestValidBackup(cfg.backup_dir);
  if (!latest) {
    return null;
  }

  if (
    cachedSnapshot &&
    cachedSnapshot.file_path === latest.file_path &&
    cachedSnapshot.mtime_ms === latest.mtime_ms
  ) {
    return cachedSnapshot.data;
  }

  const full = readSqliteBackupFile(latest.file_path);
  cachedSnapshot = {
    file_path: latest.file_path,
    mtime_ms: latest.mtime_ms,
    data: full,
  };
  return full;
}

export function getOfflineStatusSummary() {
  const data = getLatestOfflineData();
  if (!data) {
    return {
      available: false,
      message: "Belum ada file database backup (.db) yang ditemukan.",
    };
  }
  const users = Array.isArray(data.tables?.users) ? data.tables.users : [];
  const schools = Array.isArray(data.tables?.schools) ? data.tables.schools : [];

  return {
    available: true,
    file_name: data.file_name,
    exported_at: data.exported_at,
    app_version: data.app_version,
    schema_version: data.schema_version,
    counts: data.counts,
    accounts: schools.map((sch) => {
      const owner = users.find((u) => u.id === sch.owner_user_id) || null;
      return {
        school_id: sch.id,
        school_name: sch.name,
        education_level_code: sch.education_level_code,
        user_id: owner?.id || sch.owner_user_id,
        email: owner?.email || "",
        username: owner?.username || "",
        full_name: owner?.full_name || sch.name,
        nip: owner?.nip || null,
        role: owner?.role || "user",
      };
    }),
  };
}

export function getOfflineTenantBundle(schoolId) {
  const data = getLatestOfflineData();
  if (!data) {
    throw new Error("Database backup offline belum tersedia.");
  }
  const t = data.tables || {};
  const filterBySchool = (arr) =>
    (Array.isArray(arr) ? arr : []).filter((row) => String(row.school_id || "") === String(schoolId));

  const schools = (t.schools || []).filter((s) => String(s.id) === String(schoolId));
  if (schools.length === 0) {
    throw new Error("Sekolah tidak ditemukan di database backup terakhir.");
  }
  const school = schools[0];
  const users = (t.users || []).filter(
    (u) =>
      String(u.id) === String(school.owner_user_id) ||
      (t.school_memberships || []).some(
        (m) => String(m.school_id) === String(schoolId) && String(m.user_id) === String(u.id)
      )
  );

  const globalCp = (t.capaian_pembelajaran || []).filter(
    (cp) => !cp.school_id || String(cp.school_id) === String(schoolId)
  );

  return {
    meta: {
      file_name: data.file_name,
      exported_at: data.exported_at,
      app_version: data.app_version,
      schema_version: data.schema_version,
    },
    tables: {
      education_levels: t.education_levels || [],
      phases: t.phases || [],
      grade_levels: t.grade_levels || [],
      regulation_versions: t.regulation_versions || [],
      p5_dimensions: t.p5_dimensions || [],
      capaian_pembelajaran: globalCp,
      users,
      schools,
      school_memberships: filterBySchool(t.school_memberships),
      academic_years: filterBySchool(t.academic_years),
      subjects: filterBySchool(t.subjects),
      tujuan_pembelajaran: filterBySchool(t.tujuan_pembelajaran),
      class_groups: filterBySchool(t.class_groups),
      students: filterBySchool(t.students),
      student_enrollments: filterBySchool(t.student_enrollments),
      grade_weight_configs: filterBySchool(t.grade_weight_configs),
      assessments: filterBySchool(t.assessments),
      assessment_scores: filterBySchool(t.assessment_scores),
      student_subject_summaries: filterBySchool(t.student_subject_summaries),
      p5_projects: filterBySchool(t.p5_projects),
      p5_project_targets: filterBySchool(t.p5_project_targets),
      p5_student_assessments: filterBySchool(t.p5_student_assessments),
      extracurriculars: filterBySchool(t.extracurriculars),
      student_extracurriculars: filterBySchool(t.student_extracurriculars),
      student_attendance: filterBySchool(t.student_attendance),
      homeroom_notes: filterBySchool(t.homeroom_notes),
      report_card_snapshots: filterBySchool(t.report_card_snapshots),
    },
  };
}

export function resolveDistAsset(distDir, urlPathname) {
  const cleanPath = urlPathname.replace(/^\/offline\/?/, "/");
  const candidate = path.join(distDir, cleanPath === "/" ? "index.html" : cleanPath);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  const fallback = path.join(distDir, "index.html");
  return fs.existsSync(fallback) ? fallback : null;
}
