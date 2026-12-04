import { FormEvent, useEffect, useState } from "react";
import { Download, Plus, Save, Trash2, Upload } from "lucide-react";
import { api } from "../api/webApi";
import type {
  AttendanceAndNoteRow,
  ClassGroup,
  Extracurricular,
  GradeLevel,
  P5AssessmentRow,
  P5Dimension,
  P5Project,
  PeriodType,
  Student,
  StudentExtracurricularRow,
  Subject,
  SubjectGradeRow,
  TujuanPembelajaran,
} from "../types";

export function InputNilaiPage({
  academicYearId,
  periodType,
  onRefresh,
}: {
  academicYearId: string;
  periodType: PeriodType;
  onRefresh: () => void;
}) {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [rows, setRows] = useState<SubjectGradeRow[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api.listClassGroups(academicYearId), api.listSubjects()]).then(
      ([cg, sb]) => {
        setClasses(cg);
        setSubjects(sb);
        if (!classId && cg[0]) setClassId(cg[0].id);
        if (!subjectId && sb[0]) setSubjectId(sb[0].id);
      }
    );
  }, [academicYearId]);

  async function loadGrades() {
    if (!classId || !subjectId) return;
    const [gradeRows, tpList] = await Promise.all([
      api.listSubjectGrades(academicYearId, classId, subjectId, periodType),
      api.listTujuanPembelajaran(academicYearId, subjectId),
    ]);
    setRows(gradeRows);
    setTps(tpList);
  }

  useEffect(() => {
    loadGrades();
  }, [academicYearId, classId, subjectId, periodType]);

  function updateRow(idx: number, patch: Partial<SubjectGradeRow>) {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, ...patch } : r))
    );
  }

  async function handleSave() {
    if (!subjectId) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const count = await api.saveSubjectGrades(
        academicYearId,
        subjectId,
        periodType,
        rows.map((r) => ({
          student_enrollment_id: r.student_enrollment_id,
          final_score: r.final_score,
          highest_tp_id: r.highest_tp_id,
          lowest_tp_id: r.lowest_tp_id,
          final_description: r.final_description,
          is_manual_override: r.is_manual_override,
        }))
      );
      setStatusMsg(`${count} nilai siswa berhasil disimpan ke database lokal.`);
      await loadGrades();
      onRefresh();
    } catch (err) {
      setStatusMsg(String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleExportExcel() {
    if (!classId || !subjectId) return;
    const path = await api.exportGradesExcel(
      academicYearId,
      classId,
      subjectId,
      periodType
    );
    if (path) {
      setStatusMsg(`Template Excel diekspor ke: ${path}`);
    }
  }

  async function handleImportExcel() {
    if (!subjectId) return;
    const res = await api.importGradesExcel(academicYearId, subjectId, periodType);
    if (res) {
      setStatusMsg(
        `Import Excel selesai: ${res.success_rows}/${res.total_rows} berhasil, ${res.failed_rows} gagal.`
      );
      await loadGrades();
      onRefresh();
    }
  }

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3 text-sm">
          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 font-medium"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name} ({c.grade_label})
              </option>
            ))}
          </select>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 font-medium"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700"
          >
            <Download className="w-4 h-4" /> Export Excel
          </button>
          <button
            onClick={handleImportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs font-semibold text-emerald-800"
          >
            <Upload className="w-4 h-4" /> Import Excel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 text-xs font-semibold"
          >
            <Save className="w-4 h-4" /> {saving ? "Menyimpan..." : "Simpan Nilai & Hitung Deskripsi"}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg bg-teal-50 border border-teal-200 px-4 py-2.5 text-xs text-teal-900">
          {statusMsg}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-3 py-3 text-left">No</th>
              <th className="px-3 py-3 text-left">Siswa</th>
              <th className="px-3 py-3 text-left w-24">Nilai (0-100)</th>
              <th className="px-3 py-3 text-left w-16">Pred</th>
              <th className="px-3 py-3 text-left">TP Tertinggi</th>
              <th className="px-3 py-3 text-left">TP Terendah</th>
              <th className="px-3 py-3 text-left min-w-[260px]">Deskripsi Rapor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, idx) => (
              <tr key={r.student_enrollment_id} className="align-top">
                <td className="px-3 py-3 text-xs">{r.attendance_number ?? idx + 1}</td>
                <td className="px-3 py-3">
                  <div className="font-medium text-slate-900">{r.student_name}</div>
                  <div className="text-[11px] text-slate-500">NIS: {r.nis || "-"}</div>
                </td>
                <td className="px-3 py-3">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={r.final_score ?? ""}
                    onChange={(e) =>
                      updateRow(idx, {
                        final_score: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                    className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-semibold"
                  />
                </td>
                <td className="px-3 py-3 font-bold text-wan-tealDeep">{r.predicate ?? "-"}</td>
                <td className="px-3 py-3">
                  <select
                    value={r.highest_tp_id ?? ""}
                    onChange={(e) =>
                      updateRow(idx, { highest_tp_id: e.target.value || null })
                    }
                    className="w-40 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  >
                    <option value="">-- Otomatis --</option>
                    {tps.map((tp) => (
                      <option key={tp.id} value={tp.id}>
                        {tp.tp_code} - {tp.description.slice(0, 32)}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-3">
                  <select
                    value={r.lowest_tp_id ?? ""}
                    onChange={(e) =>
                      updateRow(idx, { lowest_tp_id: e.target.value || null })
                    }
                    className="w-40 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  >
                    <option value="">-- Otomatis --</option>
                    {tps.map((tp) => (
                      <option key={tp.id} value={tp.id}>
                        {tp.tp_code} - {tp.description.slice(0, 32)}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-3 space-y-1">
                  <textarea
                    rows={2}
                    value={r.final_description ?? ""}
                    onChange={(e) =>
                      updateRow(idx, {
                        final_description: e.target.value,
                        is_manual_override: true,
                      })
                    }
                    placeholder="Otomatis terisi saat disimpan..."
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <input
                      type="checkbox"
                      checked={r.is_manual_override}
                      onChange={(e) =>
                        updateRow(idx, { is_manual_override: e.target.checked })
                      }
                    />
                    Override manual deskripsi
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function KokurikulerP5Page({
  academicYearId,
  onRefresh,
}: {
  academicYearId: string;
  onRefresh: () => void;
}) {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [dims, setDims] = useState<P5Dimension[]>([]);
  const [projects, setProjects] = useState<P5Project[]>([]);
  const [classId, setClassId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [rows, setRows] = useState<P5AssessmentRow[]>([]);

  const [theme, setTheme] = useState("Gaya Hidup Berkelanjutan");
  const [title, setTitle] = useState("");
  const [selectedDim, setSelectedDim] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function loadInit() {
    const [cg, gl, dm, pj] = await Promise.all([
      api.listClassGroups(academicYearId),
      api.listGradeLevels(),
      api.listP5Dimensions(),
      api.listP5Projects(academicYearId),
    ]);
    setClasses(cg);
    setGrades(gl);
    setDims(dm);
    setProjects(pj);
    if (!classId && cg[0]) setClassId(cg[0].id);
    if (!projectId && pj[0]) setProjectId(pj[0].id);
    if (!selectedDim && dm[0]) setSelectedDim(dm[0].id);
  }

  useEffect(() => {
    loadInit();
  }, [academicYearId]);

  useEffect(() => {
    if (classId && projectId) {
      api.listP5Assessments(classId, projectId).then(setRows);
    }
  }, [classId, projectId]);

  async function handleAddProject(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !selectedDim || !grades[0]) return;
    const p = await api.createP5Project({
      academic_year_id: academicYearId,
      grade_level_id: grades[0].id,
      theme_name: theme,
      project_title: title,
      target_dimension_ids: [selectedDim],
    });
    setTitle("");
    await loadInit();
    setProjectId(p.id);
  }

  async function handleSave() {
    const count = await api.saveP5Assessments(
      rows.map((r) => ({
        student_enrollment_id: r.student_enrollment_id,
        p5_project_id: r.p5_project_id,
        p5_dimension_id: r.p5_dimension_id,
        achievement_level: r.achievement_level,
        process_note: r.process_note,
      }))
    );
    setMsg(`${count} penilaian P5 tersimpan.`);
    onRefresh();
  }

  return (
    <div className="space-y-5 max-w-6xl">
      <form onSubmit={handleAddProject} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end text-sm">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Tema P5</label>
          <input value={theme} onChange={(e) => setTheme(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5" required />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs text-slate-600 mb-1">Judul Projek Baru</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Mis: Kebun Sekolah Hijau" className="w-full rounded-lg border border-slate-300 px-3 py-1.5" required />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Dimensi Target</label>
          <select value={selectedDim} onChange={(e) => setSelectedDim(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 max-w-xs">
            {dims.map((d) => (
              <option key={d.id} value={d.id}>{d.code} - {d.dimension_name}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="inline-flex items-center gap-1 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 font-semibold">
          <Plus className="w-4 h-4" /> Buat Projek
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-3 text-sm">
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
            {classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}
          </select>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.project_title}</option>)}
          </select>
        </div>
        <button onClick={handleSave} className="inline-flex items-center gap-1.5 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 text-xs font-semibold">
          <Save className="w-4 h-4" /> Simpan Penilaian P5
        </button>
      </div>

      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs text-emerald-800">{msg}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-3 text-left">Siswa</th>
              <th className="px-4 py-3 text-left">Dimensi P5</th>
              <th className="px-4 py-3 text-left">Capaian (MB/SB/BSH/SAB)</th>
              <th className="px-4 py-3 text-left">Catatan Proses</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={`${r.student_enrollment_id}-${r.p5_dimension_id}`}>
                <td className="px-4 py-2.5 font-medium">{r.student_name}</td>
                <td className="px-4 py-2.5 text-xs">{r.dimension_name}</td>
                <td className="px-4 py-2.5">
                  <select
                    value={r.achievement_level}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x, idx) =>
                          idx === i
                            ? { ...x, achievement_level: e.target.value as P5AssessmentRow["achievement_level"] }
                            : x
                        )
                      )
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="MB">MB (Mulai Berkembang)</option>
                    <option value="SB">SB (Sedang Berkembang)</option>
                    <option value="BSH">BSH (Berkembang Sesuai Harapan)</option>
                    <option value="SAB">SAB (Sangat Berkembang)</option>
                  </select>
                </td>
                <td className="px-4 py-2.5">
                  <input
                    value={r.process_note ?? ""}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x, idx) => (idx === i ? { ...x, process_note: e.target.value } : x))
                      )
                    }
                    placeholder="Catatan proses..."
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function EkstrakurikulerPage({
  academicYearId,
  onRefresh,
}: {
  academicYearId: string;
  onRefresh: () => void;
}) {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [ekskuls, setEkskuls] = useState<Extracurricular[]>([]);
  const [rows, setRows] = useState<StudentExtracurricularRow[]>([]);
  const [classId, setClassId] = useState("");
  const [newEkskul, setNewEkskul] = useState("");

  const [enrId, setEnrId] = useState("");
  const [eksId, setEksId] = useState("");
  const [predicate, setPredicate] = useState("Baik");
  const [desc, setDesc] = useState("");

  async function loadAll() {
    const [cg, ex] = await Promise.all([
      api.listClassGroups(academicYearId),
      api.listExtracurriculars(),
    ]);
    setClasses(cg);
    setEkskuls(ex);
    const cid = classId || cg[0]?.id || "";
    if (!classId && cg[0]) setClassId(cg[0].id);
    if (!eksId && ex[0]) setEksId(ex[0].id);
    if (cid) {
      const [st, sx] = await Promise.all([
        api.listStudents(academicYearId, cid),
        api.listStudentExtracurriculars(cid),
      ]);
      setStudents(st);
      setRows(sx);
      if (!enrId && st[0]?.enrollment_id) setEnrId(st[0].enrollment_id);
    }
  }

  useEffect(() => {
    loadAll();
  }, [academicYearId, classId]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!enrId || !eksId) return;
    await api.saveStudentExtracurricular({
      student_enrollment_id: enrId,
      extracurricular_id: eksId,
      predicate,
      description: desc || undefined,
    });
    setDesc("");
    await loadAll();
    onRefresh();
  }

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center justify-between text-sm">
        <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 font-medium">
          {classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}
        </select>

        <div className="flex gap-2">
          <input value={newEkskul} onChange={(e) => setNewEkskul(e.target.value)} placeholder="Tambah Ekskul baru..." className="rounded-lg border border-slate-300 px-3 py-1.5" />
          <button
            type="button"
            onClick={() => {
              if (!newEkskul.trim()) return;
              api.createExtracurricular(newEkskul).then(() => { setNewEkskul(""); loadAll(); });
            }}
            className="rounded-xl bg-slate-800 text-white px-3.5 py-1.5 text-xs font-semibold"
          >
            + Ekskul
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-5 gap-3 text-sm">
        <select value={enrId} onChange={(e) => setEnrId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
          {students.filter((s) => s.enrollment_id).map((s) => (
            <option key={s.enrollment_id!} value={s.enrollment_id!}>{s.full_name}</option>
          ))}
        </select>
        <select value={eksId} onChange={(e) => setEksId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
          {ekskuls.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
        </select>
        <select value={predicate} onChange={(e) => setPredicate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
          <option value="Sangat Baik">Sangat Baik</option>
          <option value="Baik">Baik</option>
          <option value="Cukup">Cukup</option>
          <option value="Kurang">Kurang</option>
        </select>
        <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Keterangan kegiatan..." className="rounded-lg border border-slate-300 px-3 py-2" />
        <button type="submit" className="rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 font-semibold">Simpan Nilai Ekskul</button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-3 text-left">Siswa</th>
              <th className="px-4 py-3 text-left">Ekstrakurikuler</th>
              <th className="px-4 py-3 text-left">Predikat</th>
              <th className="px-4 py-3 text-left">Keterangan</th>
              <th className="px-4 py-3 text-right">Hapus</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id ?? `${r.student_enrollment_id}-${r.extracurricular_id}`}>
                <td className="px-4 py-2.5 font-medium">{r.student_name}</td>
                <td className="px-4 py-2.5">{r.extracurricular_name}</td>
                <td className="px-4 py-2.5 font-semibold text-wan-tealDeep">{r.predicate}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{r.description || "-"}</td>
                <td className="px-4 py-2.5 text-right">
                  {r.id && (
                    <button onClick={() => api.deleteStudentExtracurricular(r.id!).then(() => { loadAll(); onRefresh(); })} className="text-rose-500">
                      <Trash2 className="w-4 h-4 inline" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function KehadiranNotesPage({
  academicYearId,
  periodType,
  onRefresh,
}: {
  academicYearId: string;
  periodType: PeriodType;
  onRefresh: () => void;
}) {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [classId, setClassId] = useState("");
  const [rows, setRows] = useState<AttendanceAndNoteRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.listClassGroups(academicYearId).then((cg) => {
      setClasses(cg);
      if (!classId && cg[0]) setClassId(cg[0].id);
    });
  }, [academicYearId]);

  useEffect(() => {
    if (classId) {
      api.listAttendanceAndNotes(classId, periodType).then(setRows);
    }
  }, [classId, periodType]);

  async function handleSave() {
    try {
      const count = await api.saveAttendanceAndNotes(
        academicYearId,
        periodType,
        rows.map((r) => ({
          student_enrollment_id: r.student_enrollment_id,
          sick_days: r.sick_days,
          permission_days: r.permission_days,
          absent_days: r.absent_days,
          teacher_note: r.teacher_note,
          promotion_status: r.promotion_status,
          next_grade_label: r.next_grade_label,
        }))
      );
      setMsg(`${count} data kehadiran & catatan wali kelas tersimpan.`);
      onRefresh();
    } catch (err) {
      setMsg(String(err));
    }
  }

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
        <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">
          {classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}
        </select>
        <button onClick={handleSave} className="inline-flex items-center gap-1.5 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 text-xs font-semibold">
          <Save className="w-4 h-4" /> Simpan Kehadiran & Catatan
        </button>
      </div>

      {msg && <div className="rounded-lg bg-teal-50 border border-teal-200 px-4 py-2 text-xs text-teal-900">{msg}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-3 py-3 text-left">Siswa</th>
              <th className="px-3 py-3 text-left w-20">Sakit</th>
              <th className="px-3 py-3 text-left w-20">Izin</th>
              <th className="px-3 py-3 text-left w-20">Alpa</th>
              <th className="px-3 py-3 text-left">Catatan Wali Kelas</th>
              <th className="px-3 py-3 text-left">Keputusan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={r.student_enrollment_id}>
                <td className="px-3 py-2.5 font-medium">{r.student_name}</td>
                <td className="px-3 py-2.5">
                  <input
                    type="number"
                    min={0}
                    value={r.sick_days}
                    onChange={(e) =>
                      setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, sick_days: Number(e.target.value) } : x)))
                    }
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1"
                  />
                </td>
                <td className="px-3 py-2.5">
                  <input
                    type="number"
                    min={0}
                    value={r.permission_days}
                    onChange={(e) =>
                      setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, permission_days: Number(e.target.value) } : x)))
                    }
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1"
                  />
                </td>
                <td className="px-3 py-2.5">
                  <input
                    type="number"
                    min={0}
                    value={r.absent_days}
                    onChange={(e) =>
                      setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, absent_days: Number(e.target.value) } : x)))
                    }
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1"
                  />
                </td>
                <td className="px-3 py-2.5">
                  <input
                    value={r.teacher_note ?? ""}
                    onChange={(e) =>
                      setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, teacher_note: e.target.value } : x)))
                    }
                    placeholder="Tingkatkan semangat belajar..."
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </td>
                <td className="px-3 py-2.5">
                  <select
                    value={r.promotion_status ?? ""}
                    onChange={(e) =>
                      setRows((prev) => prev.map((x, idx) => (idx === i ? { ...x, promotion_status: e.target.value || null } : x)))
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value="">-- Belum ditentukan --</option>
                    <option value="NAIK_KELAS">Naik Kelas</option>
                    <option value="TINGGAL_KELAS">Tinggal Kelas</option>
                    <option value="LULUS">Lulus</option>
                    <option value="TIDAK_LULUS">Tidak Lulus</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
