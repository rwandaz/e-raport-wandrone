-- Explicit table privileges for Supabase Data API roles (RLS still enforces strict per-user isolation)

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON public.education_levels TO anon, authenticated;
GRANT SELECT ON
    public.phases,
    public.grade_levels,
    public.regulation_versions,
    public.capaian_pembelajaran,
    public.p5_dimensions
TO authenticated;

GRANT SELECT, UPDATE ON public.users, public.schools TO authenticated;
GRANT SELECT ON public.school_memberships TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.academic_years,
    public.subjects,
    public.tujuan_pembelajaran,
    public.class_groups,
    public.students,
    public.student_enrollments,
    public.student_subject_summaries,
    public.p5_projects,
    public.p5_project_targets,
    public.p5_student_assessments,
    public.extracurriculars,
    public.student_extracurriculars,
    public.student_attendance,
    public.homeroom_notes,
    public.report_card_snapshots
TO authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
