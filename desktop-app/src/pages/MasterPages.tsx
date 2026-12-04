import { FormEvent, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Lock, Plus, Save, Trash2, Unlock } from "lucide-react";
import { api } from "../api/tauri";
import { TpGeneratorPanel } from "../components/TpGeneratorPanel";
import type {
  AcademicYear,
  CapaianPembelajaran,
  ClassGroup,
  EducationLevel,
  GradeLevel,
  School,
  StaffMember,
  Student,
  Subject,
  TujuanPembelajaran,
} from "../types";

export function SchoolSettingsPage({ onRefresh }: { onRefresh: () => void }) {
  const [school, setSchool] = useState<School | null>(null);
  const [levels, setLevels] = useState<EducationLevel[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getSchoolProfile(), api.listEducationLevels()]).then(([s, l]) => {
      setSchool(s);
      setLevels(l);
    });
  }, []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!school) return;
    setSaving(true);
    setMsg(null);
    try {
      const updated = await api.updateSchoolProfile(school);
      setSchool(updated);
      setMsg("Data sekolah tersimpan ke database SQLite lokal.");
      onRefresh();
    } catch (err) {
      setMsg(String(err));
    } finally {
      setSaving(false);
    }
  }

  if (!school) return <div className="text-sm text-slate-500">Memuat data sekolah...</div>;

  return (
    <form onSubmit={handleSave} className="max-w-4xl bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-900">Identitas Satuan Pendidikan</h3>
        {msg && <span className="text-xs text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">{msg}</span>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        <div>
          <label className="block font-medium text-slate-700 mb-1">Nama Sekolah</label>
          <input
            value={school.name}
            onChange={(e) => setSchool({ ...school, name: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
            required
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Jenjang Pendidikan</label>
          <select
            value={school.education_level_code}
            onChange={(e) => setSchool({ ...school, education_level_code: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            {levels.map((lv) => (
              <option key={lv.code} value={lv.code}>
                {lv.code} - {lv.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">NPSN</label>
          <input
            value={school.npsn ?? ""}
            onChange={(e) => setSchool({ ...school, npsn: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">NSS</label>
          <input
            value={school.nss ?? ""}
            onChange={(e) => setSchool({ ...school, nss: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block font-medium text-slate-700 mb-1">Alamat</label>
          <input
            value={school.address}
            onChange={(e) => setSchool({ ...school, address: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
            required
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Desa / Kelurahan</label>
          <input
            value={school.village ?? ""}
            onChange={(e) => setSchool({ ...school, village: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Kecamatan</label>
          <input
            value={school.district ?? ""}
            onChange={(e) => setSchool({ ...school, district: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Kabupaten / Kota</label>
          <input
            value={school.city}
            onChange={(e) => setSchool({ ...school, city: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
            required
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Provinsi</label>
          <input
            value={school.province}
            onChange={(e) => setSchool({ ...school, province: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
            required
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Nama Kepala Sekolah</label>
          <input
            value={school.principal_name ?? ""}
            onChange={(e) => setSchool({ ...school, principal_name: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">NIP Kepala Sekolah</label>
          <input
            value={school.principal_nip ?? ""}
            onChange={(e) => setSchool({ ...school, principal_nip: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 text-sm font-semibold transition-colors"
      >
        <Save className="w-4 h-4" />
        <span>{saving ? "Menyimpan..." : "Simpan Data Sekolah"}</span>
      </button>
    </form>
  );
}

export function AcademicYearsPage({ onRefresh }: { onRefresh: () => void }) {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [yearLabel, setYearLabel] = useState("2026/2027");
  const [semester, setSemester] = useState(2);
  const [midDate, setMidDate] = useState("2027-03-20");
  const [finDate, setFinDate] = useState("2027-06-18");

  async function load() {
    setYears(await api.listAcademicYears());
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    await api.createAcademicYear({
      year_label: yearLabel,
      semester,
      midterm_report_date: midDate,
      final_report_date: finDate,
      set_active: true,
    });
    await load();
    onRefresh();
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <form onSubmit={handleAdd} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tahun Ajaran</label>
          <input value={yearLabel} onChange={(e) => setYearLabel(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" required />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Semester</label>
          <select value={semester} onChange={(e) => setSemester(Number(e.target.value))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            <option value={1}>Semester 1 (Ganjil)</option>
            <option value={2}>Semester 2 (Genap)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tgl Rapor Tengah Sem</label>
          <input type="date" value={midDate} onChange={(e) => setMidDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tgl Rapor Akhir Sem</label>
          <input type="date" value={finDate} onChange={(e) => setFinDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <button type="submit" className="inline-flex items-center gap-1.5 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 text-sm font-semibold">
          <Plus className="w-4 h-4" /> Tambah &amp; Aktifkan
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs">
            <tr>
              <th className="text-left px-4 py-3">Tahun Ajaran</th>
              <th className="text-left px-4 py-3">Semester</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Kunci PTS</th>
              <th className="text-left px-4 py-3">Kunci PAS/SAS</th>
              <th className="text-right px-4 py-3">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {years.map((y) => (
              <tr key={y.id}>
                <td className="px-4 py-3 font-medium">{y.year_label}</td>
                <td className="px-4 py-3">Semester {y.semester}</td>
                <td className="px-4 py-3">
                  {y.is_active ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">Aktif</span>
                  ) : (
                    <span className="text-xs text-slate-400">Non-aktif</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => api.toggleAcademicYearLock(y.id, "midterm", !y.is_midterm_locked).then(load)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs ${y.is_midterm_locked ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-700"}`}
                  >
                    {y.is_midterm_locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    {y.is_midterm_locked ? "Terkunci" : "Terbuka"}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => api.toggleAcademicYearLock(y.id, "final", !y.is_final_locked).then(load)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs ${y.is_final_locked ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-700"}`}
                  >
                    {y.is_final_locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    {y.is_final_locked ? "Terkunci" : "Terbuka"}
                  </button>
                </td>
                <td className="px-4 py-3 text-right">
                  {!y.is_active && (
                    <button
                      onClick={() => api.setActiveAcademicYear(y.id).then(() => { load(); onRefresh(); })}
                      className="text-xs font-semibold text-wan-tealDeep hover:underline"
                    >
                      Aktifkan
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

export function StudentsAndClassesPage({
  academicYearId,
  onRefresh,
}: {
  academicYearId: string;
  onRefresh: () => void;
}) {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("");

  const [className, setClassName] = useState("");
  const [gradeId, setGradeId] = useState<number>(0);

  const [stuName, setStuName] = useState("");
  const [stuNis, setStuNis] = useState("");
  const [stuNisn, setStuNisn] = useState("");
  const [stuGender, setStuGender] = useState<"L" | "P">("L");
  const [stuAbsen, setStuAbsen] = useState<string>("");

  async function loadAll() {
    const [cg, gl, stf] = await Promise.all([
      api.listClassGroups(academicYearId),
      api.listGradeLevels(),
      api.listStaffMembers(),
    ]);
    setClasses(cg);
    setGrades(gl);
    setStaff(stf);
    if (gl.length > 0 && gradeId === 0) setGradeId(gl[0].id);
    const cls = selectedClass || cg[0]?.id || "";
    if (!selectedClass && cg[0]) setSelectedClass(cg[0].id);
    setStudents(await api.listStudents(academicYearId, cls || undefined));
  }

  useEffect(() => {
    loadAll();
  }, [academicYearId]);

  useEffect(() => {
    api.listStudents(academicYearId, selectedClass || undefined).then(setStudents);
  }, [selectedClass, academicYearId]);

  async function handleAddClass(e: FormEvent) {
    e.preventDefault();
    if (!className.trim() || !gradeId) return;
    await api.upsertClassGroup({
      academic_year_id: academicYearId,
      grade_level_id: gradeId,
      name: className,
      homeroom_teacher_id: staff[0]?.user_id,
      capacity: 36,
    });
    setClassName("");
    await loadAll();
    onRefresh();
  }

  async function handleAddStudent(e: FormEvent) {
    e.preventDefault();
    if (!stuName.trim()) return;
    await api.upsertStudent({
      academic_year_id: academicYearId,
      class_group_id: selectedClass || classes[0]?.id,
      attendance_number: stuAbsen ? Number(stuAbsen) : undefined,
      nis: stuNis || undefined,
      nisn: stuNisn || undefined,
      full_name: stuName,
      gender: stuGender,
    });
    setStuName("");
    setStuNis("");
    setStuNisn("");
    setStuAbsen("");
    await loadAll();
    onRefresh();
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h3 className="font-bold text-slate-900">Rombongan Belajar (Kelas)</h3>
          <form onSubmit={handleAddClass} className="space-y-2.5 text-sm">
            <select
              value={gradeId}
              onChange={(e) => setGradeId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label} (Fase {g.phase_code})
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="Nama rombel, mis: 4B"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <button type="submit" className="rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-3 py-1.5 font-semibold">
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </form>

          <div className="space-y-1.5">
            <button
              onClick={() => setSelectedClass("")}
              className={`w-full text-left px-3 py-2 rounded-md text-sm ${
                selectedClass === "" ? "bg-teal-50 text-wan-tealDeep font-semibold border border-teal-200" : "hover:bg-wan-mist"
              }`}
            >
              Semua Rombel
            </button>
            {classes.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedClass(c.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm ${
                  selectedClass === c.id ? "bg-teal-50 text-wan-tealDeep font-semibold border border-teal-200" : "hover:bg-wan-mist"
                }`}
              >
                <span>
                  {c.name} · {c.grade_label}
                </span>
                <span className="text-xs text-slate-500">{c.student_count} siswa</span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h3 className="font-bold text-slate-900">Tambah Peserta Didik</h3>
          <form onSubmit={handleAddStudent} className="grid grid-cols-2 md:grid-cols-6 gap-2.5 text-sm">
            <input
              value={stuAbsen}
              onChange={(e) => setStuAbsen(e.target.value)}
              placeholder="No"
              type="number"
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            />
            <input
              value={stuNis}
              onChange={(e) => setStuNis(e.target.value)}
              placeholder="NIS"
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            />
            <input
              value={stuNisn}
              onChange={(e) => setStuNisn(e.target.value)}
              placeholder="NISN"
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            />
            <input
              value={stuName}
              onChange={(e) => setStuName(e.target.value)}
              placeholder="Nama Lengkap Siswa"
              className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5"
              required
            />
            <div className="flex gap-1.5">
              <select
                value={stuGender}
                onChange={(e) => setStuGender(e.target.value as "L" | "P")}
                className="rounded-lg border border-slate-300 px-2 py-1.5"
              >
                <option value="L">L</option>
                <option value="P">P</option>
              </select>
              <button type="submit" className="flex-1 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-3 py-1.5 font-semibold">
                Tambah
              </button>
            </div>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left">No</th>
                  <th className="px-3 py-2 text-left">NIS / NISN</th>
                  <th className="px-3 py-2 text-left">Nama Lengkap</th>
                  <th className="px-3 py-2 text-left">L/P</th>
                  <th className="px-3 py-2 text-left">Kelas</th>
                  <th className="px-3 py-2 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2">{s.attendance_number ?? "-"}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">
                      {s.nis || "-"} / {s.nisn || "-"}
                    </td>
                    <td className="px-3 py-2 font-medium">{s.full_name}</td>
                    <td className="px-3 py-2">{s.gender}</td>
                    <td className="px-3 py-2">{s.class_name ?? "-"}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() => api.deleteStudent(s.id).then(() => { loadAll(); onRefresh(); })}
                        className="text-rose-500 hover:text-rose-700"
                        title="Hapus siswa"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
                {students.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                      Belum ada siswa pada filter ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SubjectsPage({ onRefresh }: { onRefresh: () => void }) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [group, setGroup] = useState("UMUM");

  async function load() {
    setSubjects(await api.listSubjects());
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    await api.upsertSubject({
      code,
      name,
      short_name: code,
      subject_group: group,
      sort_order: subjects.length + 1,
      is_active: true,
    });
    setCode("");
    setName("");
    await load();
    onRefresh();
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <form onSubmit={handleAdd} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap gap-3 items-end text-sm">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Kode</label>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="MULOK" className="rounded-lg border border-slate-300 px-3 py-1.5 w-28" required />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-600 mb-1">Nama Mata Pelajaran</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bahasa Sunda" className="w-full rounded-lg border border-slate-300 px-3 py-1.5" required />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Kelompok</label>
          <select value={group} onChange={(e) => setGroup(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5">
            <option value="UMUM">UMUM</option>
            <option value="AGAMA">AGAMA</option>
            <option value="MUATAN_LOKAL">MUATAN_LOKAL</option>
            <option value="PILIHAN">PILIHAN</option>
          </select>
        </div>
        <button type="submit" className="rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 font-semibold">
          Tambah Mapel
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-3 text-left">Urutan</th>
              <th className="px-4 py-3 text-left">Kode</th>
              <th className="px-4 py-3 text-left">Nama Mata Pelajaran</th>
              <th className="px-4 py-3 text-left">Kelompok</th>
              <th className="px-4 py-3 text-left">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subjects.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2.5">{s.sort_order}</td>
                <td className="px-4 py-2.5 font-mono text-xs">{s.code}</td>
                <td className="px-4 py-2.5 font-medium">{s.name}</td>
                <td className="px-4 py-2.5 text-xs">{s.subject_group}</td>
                <td className="px-4 py-2.5">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs">
                    {s.is_active ? "Aktif" : "Non-aktif"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CpTpPage({
  academicYearId,
  onRefresh,
}: {
  academicYearId: string;
  onRefresh: () => void;
}) {
  const [cps, setCps] = useState<CapaianPembelajaran[]>([]);
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);

  const [filterSubjectId, setFilterSubjectId] = useState("");
  const [filterGradeId, setFilterGradeId] = useState<number>(0);
  const [showManualForm, setShowManualForm] = useState(false);

  const [subjectId, setSubjectId] = useState("");
  const [gradeId, setGradeId] = useState<number>(0);
  const [cpId, setCpId] = useState("");
  const [tpCode, setTpCode] = useState("");
  const [desc, setDesc] = useState("");
  const [targetSemester, setTargetSemester] = useState<number>(1);

  async function load() {
    const [cList, tList, sList, gList] = await Promise.all([
      api.listCapaianPembelajaran(),
      api.listTujuanPembelajaran(academicYearId),
      api.listSubjects(),
      api.listGradeLevels(),
    ]);
    setCps(cList);
    setTps(tList);
    setSubjects(sList);
    setGrades(gList);
    if (!subjectId && sList[0]) setSubjectId(sList[0].id);
    if (gradeId === 0 && gList[0]) setGradeId(gList[0].id);
  }

  useEffect(() => {
    load();
  }, [academicYearId]);

  async function handleAddTp(e: FormEvent) {
    e.preventDefault();
    if (!subjectId || !gradeId) return;
    await api.upsertTujuanPembelajaran({
      academic_year_id: academicYearId,
      subject_id: subjectId,
      grade_level_id: gradeId,
      cp_id: cpId || undefined,
      tp_code: tpCode,
      description: desc,
      target_semester: targetSemester,
    });
    setTpCode("");
    setDesc("");
    await load();
    onRefresh();
  }

  const filteredTps = tps.filter((tp) => {
    if (filterSubjectId && tp.subject_id !== filterSubjectId) return false;
    if (filterGradeId !== 0 && tp.grade_level_id !== filterGradeId) return false;
    return true;
  });

  return (
    <div className="space-y-6 max-w-6xl">
      <TpGeneratorPanel
        academicYearId={academicYearId}
        subjects={subjects}
        grades={grades}
        cps={cps}
        onSaved={async () => {
          await load();
          onRefresh();
        }}
      />

      <div className="bg-white rounded-lg border border-wan-line overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-wan-line bg-wan-mist flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base text-wan-ink">
              Daftar Tujuan Pembelajaran (TP) Tersimpan ({filteredTps.length})
            </h3>
            <p className="text-xs text-wan-slate">
              Semua TP di bawah ini otomatis muncul di halaman Input Nilai untuk deskripsi rapor.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              value={filterSubjectId}
              onChange={(e) => setFilterSubjectId(e.target.value)}
              className="rounded-md border border-wan-line bg-white px-2.5 py-1.5"
            >
              <option value="">Semua Mapel</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={filterGradeId}
              onChange={(e) => setFilterGradeId(Number(e.target.value))}
              className="rounded-md border border-wan-line bg-white px-2.5 py-1.5"
            >
              <option value={0}>Semua Kelas</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-wan-mist/50 text-xs text-wan-slate border-b border-wan-line">
            <tr>
              <th className="px-4 py-3 text-left">Kode TP</th>
              <th className="px-4 py-3 text-left">Mapel &amp; Kelas</th>
              <th className="px-4 py-3 text-left">Semester</th>
              <th className="px-4 py-3 text-left">Deskripsi TP</th>
              <th className="px-4 py-3 text-right">Hapus</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-wan-line">
            {filteredTps.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-wan-slate">
                  Belum ada Tujuan Pembelajaran. Ikuti <strong>4 Langkah Mudah</strong> di atas untuk membuat TP otomatis.
                </td>
              </tr>
            ) : (
              filteredTps.map((tp) => (
                <tr key={tp.id} className="hover:bg-wan-mist/30">
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-wan-ink">
                    {tp.tp_code}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    {tp.subject_name} · {tp.grade_label}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs">Sem {tp.target_semester}</td>
                  <td className="px-4 py-2.5 text-xs leading-relaxed text-wan-ink">
                    {tp.description}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() =>
                        api.deleteTujuanPembelajaran(tp.id).then(() => {
                          load();
                          onRefresh();
                        })
                      }
                      className="text-rose-500 hover:text-rose-700"
                      title="Hapus TP"
                    >
                      <Trash2 className="w-4 h-4 inline" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-lg border border-wan-line overflow-hidden">
        <button
          type="button"
          onClick={() => setShowManualForm((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between text-left hover:bg-wan-mist/50 transition-colors"
        >
          <span className="text-xs font-semibold text-wan-ink">
            Mode Lanjutan: Tambah 1 Tujuan Pembelajaran Secara Manual
          </span>
          {showManualForm ? (
            <ChevronUp className="w-4 h-4 text-wan-slate" />
          ) : (
            <ChevronDown className="w-4 h-4 text-wan-slate" />
          )}
        </button>
        {showManualForm && (
          <form onSubmit={handleAddTp} className="p-5 pt-2 border-t border-wan-line space-y-3 text-sm">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="rounded-md border border-wan-line px-3 py-2 text-xs"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={gradeId}
                onChange={(e) => setGradeId(Number(e.target.value))}
                className="rounded-md border border-wan-line px-3 py-2 text-xs"
              >
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
              <select
                value={targetSemester}
                onChange={(e) => setTargetSemester(Number(e.target.value))}
                className="rounded-md border border-wan-line px-3 py-2 text-xs"
              >
                <option value={1}>Semester 1</option>
                <option value={2}>Semester 2</option>
              </select>
              <select
                value={cpId}
                onChange={(e) => setCpId(e.target.value)}
                className="rounded-md border border-wan-line px-3 py-2 text-xs"
              >
                <option value="">(Opsional) CP Induk</option>
                {cps.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cp_code} - {c.subject_name}
                  </option>
                ))}
              </select>
              <input
                value={tpCode}
                onChange={(e) => setTpCode(e.target.value)}
                placeholder="Kode TP, mis: TP.MTK.4.1"
                className="rounded-md border border-wan-line px-3 py-2 font-mono text-xs"
                required
              />
            </div>
            <div className="flex gap-3">
              <input
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Deskripsi Tujuan Pembelajaran..."
                className="flex-1 rounded-md border border-wan-line px-3 py-2 text-xs"
                required
              />
              <button
                type="submit"
                className="rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-5 py-2 text-xs font-semibold"
              >
                Simpan TP Manual
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
