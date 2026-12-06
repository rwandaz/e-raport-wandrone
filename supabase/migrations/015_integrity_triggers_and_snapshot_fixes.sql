-- ============================================================================
-- MIGRATION 015: INTEGRITAS LINTAS-TENANT TABEL OLAH SUMATIF (013)
-- Idempoten & aman dijalankan ulang. Menambahkan trigger validasi lintas-tabel
-- agar seluruh FK pada grade_weight_configs, assessments, dan assessment_scores
-- dijamin berasal dari school_id yang sama (selaras dengan migrasi 010).
-- ============================================================================

CREATE OR REPLACE FUNCTION private.enforce_grade_weight_config_school()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.academic_years ay
        WHERE ay.id = NEW.academic_year_id AND ay.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: academic_year_id bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.class_groups cg
        WHERE cg.id = NEW.class_group_id AND cg.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: class_group_id bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.subjects sb
        WHERE sb.id = NEW.subject_id AND sb.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: subject_id bukan milik sekolah ini.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_gwc_school ON public.grade_weight_configs;
CREATE TRIGGER trg_enforce_gwc_school
BEFORE INSERT OR UPDATE ON public.grade_weight_configs
FOR EACH ROW EXECUTE FUNCTION private.enforce_grade_weight_config_school();

CREATE OR REPLACE FUNCTION private.enforce_assessment_school()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.academic_years ay
        WHERE ay.id = NEW.academic_year_id AND ay.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: academic_year_id bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.class_groups cg
        WHERE cg.id = NEW.class_group_id AND cg.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: class_group_id bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.subjects sb
        WHERE sb.id = NEW.subject_id AND sb.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: subject_id bukan milik sekolah ini.';
    END IF;

    IF NEW.tp_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tujuan_pembelajaran tp
        WHERE tp.id = NEW.tp_id AND tp.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: tp_id bukan milik sekolah ini.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_assessment_school ON public.assessments;
CREATE TRIGGER trg_enforce_assessment_school
BEFORE INSERT OR UPDATE ON public.assessments
FOR EACH ROW EXECUTE FUNCTION private.enforce_assessment_school();

CREATE OR REPLACE FUNCTION private.enforce_assessment_score_school()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.assessments asm
        WHERE asm.id = NEW.assessment_id AND asm.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: assessment_id bukan milik sekolah ini.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.student_enrollments enr
        WHERE enr.id = NEW.student_enrollment_id AND enr.school_id = NEW.school_id
    ) THEN
        RAISE EXCEPTION 'Pelanggaran isolasi tenant: student_enrollment_id bukan milik sekolah ini.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_assessment_score_school ON public.assessment_scores;
CREATE TRIGGER trg_enforce_assessment_score_school
BEFORE INSERT OR UPDATE ON public.assessment_scores
FOR EACH ROW EXECUTE FUNCTION private.enforce_assessment_score_school();
