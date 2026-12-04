use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSession {
    pub user_id: String,
    pub username: Option<String>,
    pub email: String,
    pub full_name: String,
    pub nip: Option<String>,
    pub role: String,
    pub school_id: String,
    pub school_name: String,
    pub education_level_code: String,
    pub is_demo: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct School {
    pub id: String,
    pub npsn: Option<String>,
    pub nss: Option<String>,
    pub name: String,
    pub education_level_code: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub website: Option<String>,
    pub address: String,
    pub village: Option<String>,
    pub district: Option<String>,
    pub city: String,
    pub province: String,
    pub postal_code: Option<String>,
    pub logo_url: Option<String>,
    pub principal_name: Option<String>,
    pub principal_nip: Option<String>,
    pub is_demo: bool,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AcademicYear {
    pub id: String,
    pub school_id: String,
    pub year_label: String,
    pub semester: i64,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub midterm_report_date: Option<String>,
    pub final_report_date: Option<String>,
    pub is_active: bool,
    pub is_midterm_locked: bool,
    pub is_final_locked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GradeLevel {
    pub id: i64,
    pub education_level_code: String,
    pub phase_code: String,
    pub grade_number: i64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EducationLevel {
    pub code: String,
    pub name: String,
    pub min_grade: i64,
    pub max_grade: i64,
    pub ministry: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Subject {
    pub id: String,
    pub school_id: String,
    pub code: String,
    pub name: String,
    pub short_name: Option<String>,
    pub subject_group: String,
    pub education_level_code: String,
    pub sort_order: i64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegulationVersion {
    pub id: String,
    pub code: String,
    pub title: String,
    pub issuing_body: String,
    pub effective_date: String,
    pub scope_note: Option<String>,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapaianPembelajaran {
    pub id: String,
    pub regulation_version_id: String,
    pub regulation_code: Option<String>,
    pub education_level_code: String,
    pub phase_code: String,
    pub subject_code: String,
    pub subject_name: String,
    pub element_name: String,
    pub cp_code: String,
    pub description: String,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TujuanPembelajaran {
    pub id: String,
    pub school_id: String,
    pub academic_year_id: String,
    pub subject_id: String,
    pub subject_name: Option<String>,
    pub grade_level_id: i64,
    pub grade_label: Option<String>,
    pub cp_id: Option<String>,
    pub tp_code: String,
    pub description: String,
    pub target_semester: i64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassGroup {
    pub id: String,
    pub school_id: String,
    pub academic_year_id: String,
    pub grade_level_id: i64,
    pub grade_label: Option<String>,
    pub phase_code: Option<String>,
    pub name: String,
    pub homeroom_teacher_id: Option<String>,
    pub homeroom_teacher_name: Option<String>,
    pub capacity: i64,
    pub student_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StaffMember {
    pub user_id: String,
    pub username: Option<String>,
    pub email: String,
    pub full_name: String,
    pub nip: Option<String>,
    pub nuptk: Option<String>,
    pub phone: Option<String>,
    pub role: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Student {
    pub id: String,
    pub school_id: String,
    pub nis: Option<String>,
    pub nisn: Option<String>,
    pub nik: Option<String>,
    pub full_name: String,
    pub gender: String,
    pub birth_place: Option<String>,
    pub birth_date: Option<String>,
    pub religion: Option<String>,
    pub family_status: Option<String>,
    pub child_order: Option<i64>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub previous_school: Option<String>,
    pub accepted_date: Option<String>,
    pub accepted_grade: Option<String>,
    pub father_name: Option<String>,
    pub father_job: Option<String>,
    pub mother_name: Option<String>,
    pub mother_job: Option<String>,
    pub guardian_name: Option<String>,
    pub guardian_job: Option<String>,
    pub guardian_phone: Option<String>,
    pub parent_address: Option<String>,
    pub status: String,
    pub enrollment_id: Option<String>,
    pub class_group_id: Option<String>,
    pub class_name: Option<String>,
    pub attendance_number: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgressMetric {
    pub filled: i64,
    pub total: i64,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkflowStepStatus {
    pub key: String,
    pub title: String,
    pub description: String,
    pub completed: bool,
    pub target_page: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardStats {
    pub intrakurikuler: ProgressMetric,
    pub kokurikuler: ProgressMetric,
    pub ekstrakurikuler: ProgressMetric,
    pub kehadiran: ProgressMetric,
    pub student_count: i64,
    pub class_count: i64,
    pub subject_count: i64,
    pub tp_count: i64,
    pub pending_sync_count: i64,
    pub db_path: String,
    pub db_size_bytes: u64,
    pub workflow_steps: Vec<WorkflowStepStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubjectGradeRow {
    pub student_enrollment_id: String,
    pub attendance_number: Option<i64>,
    pub nis: Option<String>,
    pub nisn: Option<String>,
    pub student_name: String,
    pub summary_id: Option<String>,
    pub final_score: Option<f64>,
    pub predicate: Option<String>,
    pub highest_tp_id: Option<String>,
    pub lowest_tp_id: Option<String>,
    pub auto_description: Option<String>,
    pub final_description: Option<String>,
    pub is_manual_override: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct P5Dimension {
    pub id: String,
    pub code: String,
    pub dimension_name: String,
    pub element_name: String,
    pub sub_element_name: String,
    pub phase_code: String,
    pub target_description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct P5Project {
    pub id: String,
    pub school_id: String,
    pub academic_year_id: String,
    pub grade_level_id: i64,
    pub grade_label: Option<String>,
    pub theme_name: String,
    pub project_title: String,
    pub description: Option<String>,
    pub target_dimension_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct P5AssessmentRow {
    pub student_enrollment_id: String,
    pub student_name: String,
    pub nis: Option<String>,
    pub p5_project_id: String,
    pub p5_dimension_id: String,
    pub dimension_name: String,
    pub achievement_level: String,
    pub process_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Extracurricular {
    pub id: String,
    pub school_id: String,
    pub name: String,
    pub coach_user_id: Option<String>,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudentExtracurricularRow {
    pub id: Option<String>,
    pub student_enrollment_id: String,
    pub student_name: String,
    pub nis: Option<String>,
    pub extracurricular_id: String,
    pub extracurricular_name: String,
    pub predicate: String,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttendanceAndNoteRow {
    pub student_enrollment_id: String,
    pub attendance_number: Option<i64>,
    pub nis: Option<String>,
    pub student_name: String,
    pub sick_days: i64,
    pub permission_days: i64,
    pub absent_days: i64,
    pub teacher_note: Option<String>,
    pub promotion_status: Option<String>,
    pub next_grade_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportSubjectLine {
    pub subject_code: String,
    pub subject_name: String,
    pub subject_group: String,
    pub final_score: Option<f64>,
    pub predicate: Option<String>,
    pub final_description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportP5Line {
    pub project_title: String,
    pub theme_name: String,
    pub dimension_name: String,
    pub sub_element_name: String,
    pub achievement_level: String,
    pub process_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportExtracurricularLine {
    pub name: String,
    pub predicate: String,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudentReportCard {
    pub school: School,
    pub academic_year: AcademicYear,
    pub class_name: String,
    pub grade_label: String,
    pub phase_code: String,
    pub homeroom_teacher_name: Option<String>,
    pub homeroom_teacher_nip: Option<String>,
    pub student: Student,
    pub student_enrollment_id: String,
    pub period_type: String,
    pub subjects: Vec<ReportSubjectLine>,
    pub p5_assessments: Vec<ReportP5Line>,
    pub extracurriculars: Vec<ReportExtracurricularLine>,
    pub sick_days: i64,
    pub permission_days: i64,
    pub absent_days: i64,
    pub teacher_note: Option<String>,
    pub promotion_status: Option<String>,
    pub next_grade_label: Option<String>,
    pub is_finalized: bool,
    pub finalized_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassRecapRow {
    pub student_enrollment_id: String,
    pub attendance_number: Option<i64>,
    pub nis: Option<String>,
    pub nisn: Option<String>,
    pub student_name: String,
    pub scores: std::collections::HashMap<String, f64>,
    pub average_score: f64,
    pub rank: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BukuIndukHistory {
    pub year_label: String,
    pub semester: i64,
    pub grade_label: String,
    pub class_name: String,
    pub enrollment_status: String,
    pub is_finalized: bool,
    pub finalized_at: Option<String>,
    pub average_score: Option<f64>,
    pub sick_days: i64,
    pub permission_days: i64,
    pub absent_days: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BukuIndukRecord {
    pub student: Student,
    pub history: Vec<BukuIndukHistory>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncConfig {
    pub supabase_url: String,
    pub supabase_anon_key: String,
    pub last_pulled_at: Option<String>,
    pub last_pushed_at: Option<String>,
    pub auto_sync_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncOutboxItem {
    pub id: String,
    pub table_name: String,
    pub record_id: String,
    pub operation: String,
    pub created_at: String,
    pub attempts: i64,
    pub last_error: Option<String>,
    pub synced_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLogItem {
    pub id: String,
    pub user_name: Option<String>,
    pub action: String,
    pub table_name: String,
    pub record_id: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncSummary {
    pub pushed_count: usize,
    pub failed_count: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExcelImportResult {
    pub total_rows: usize,
    pub success_rows: usize,
    pub failed_rows: usize,
    pub errors: Vec<String>,
}
