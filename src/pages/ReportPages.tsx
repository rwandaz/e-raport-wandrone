import { useEffect, useState } from "react";
import { CheckCircle2, Lock, Printer } from "lucide-react";
import { api } from "../api/webApi";
import type {
  BukuIndukRecord,
  ClassGroup,
  ClassRecapRow,
  PeriodType,
  Student,
  StudentReportCard,
  Subject,
} from "../types";

export function RaporViewPage({
  academicYearId,
  periodType,
  onRefresh,
}: {
  academicYearId: string;
  periodType: PeriodType;
  onRefresh: () => void;
}) {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classId, setClassId] = useState("");
  const [enrollmentId, setEnrollmentId] = useState("");
  const [card, setCard] = useState<StudentReportCard | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.listClassGroups(academicYearId).then((cg) => {
      setClasses(cg);
      if (!classId && cg[0]) setClassId(cg[0].id);
    });
  }, [academicYearId]);

  useEffect(() => {
    if (!classId) return;
    api.listStudents(academicYearId, classId).then((st) => {
      setStudents(st);
      const firstEnr = st.find((s) => s.enrollment_id)?.enrollment_id ?? "";
      setEnrollmentId(firstEnr);
    });
  }, [classId, academicYearId]);

  useEffect(() => {
    if (enrollmentId) {
      api.getStudentReportCard(enrollmentId, periodType).then(setCard);
    } else {
      setCard(null);
    }
  }, [enrollmentId, periodType]);

  async function handleFinalize() {
    if (!enrollmentId) return;
    const updated = await api.finalizeReportCardSnapshot(enrollmentId, periodType);
    setCard(updated);
    setMsg("Snapshot Rapor permanen disimpan ke arsip lokal.");
    onRefresh();
  }

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3 text-sm">
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 font-medium">
            {classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}
          </select>
          <select value={enrollmentId} onChange={(e) => setEnrollmentId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 font-medium">
            {students.filter((s) => s.enrollment_id).map((s) => (
              <option key={s.enrollment_id!} value={s.enrollment_id!}>
                {s.full_name} ({s.nis || "-"})
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleFinalize}
            disabled={!card}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-semibold"
          >
            <Lock className="w-4 h-4" /> Finalisasi Snapshot
          </button>
          <button
            onClick={() => window.print()}
            disabled={!card}
            className="inline-flex items-center gap-1.5 rounded-md bg-wan-ink text-wan-teal px-4 py-2 text-xs font-semibold"
          >
            <Printer className="w-4 h-4" /> Cetak / PDF A4
          </button>
        </div>
      </div>

      {msg && (
        <div className="no-print rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs text-emerald-800">
          {msg}
        </div>
      )}

      {card && (
        <div className="print-container bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-sm text-slate-900 space-y-6">
          {card.is_finalized && (
            <div className="no-print inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" /> Terfinalisasi ({card.finalized_at})
            </div>
          )}

          <div className="text-center border-b-2 border-slate-800 pb-4">
            <h1 className="text-lg font-bold uppercase">
              LAPORAN HASIL BELAJAR ({periodType === "TENGAH_SEMESTER" ? "TENGAH SEMESTER" : "AKHIR SEMESTER"})
            </h1>
            <div className="font-semibold text-base mt-0.5">{card.school.name}</div>
            <div className="text-xs text-slate-600">
              {card.school.address}, {card.school.city}, {card.school.province}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 text-xs">
            <div className="flex justify-between"><span>Nama Peserta Didik</span><span className="font-semibold">: {card.student.full_name}</span></div>
            <div className="flex justify-between"><span>Kelas / Fase</span><span className="font-semibold">: {card.class_name} / Fase {card.phase_code}</span></div>
            <div className="flex justify-between"><span>NIS / NISN</span><span>: {card.student.nis || "-"} / {card.student.nisn || "-"}</span></div>
            <div className="flex justify-between"><span>Semester</span><span>: {card.academic_year.semester}</span></div>
            <div className="flex justify-between"><span>Sekolah</span><span>: {card.school.name}</span></div>
            <div className="flex justify-between"><span>Tahun Pelajaran</span><span>: {card.academic_year.year_label}</span></div>
          </div>

          <div>
            <h3 className="font-bold text-xs uppercase mb-2">A. Nilai Intrakurikuler</h3>
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1.5 w-10">No</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left">Mata Pelajaran</th>
                  <th className="border border-slate-400 px-2 py-1.5 w-20">Nilai Akhir</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left">Capaian Kompetensi</th>
                </tr>
              </thead>
              <tbody>
                {card.subjects.map((sub, i) => (
                  <tr key={sub.subject_code}>
                    <td className="border border-slate-400 px-2 py-1.5 text-center">{i + 1}</td>
                    <td className="border border-slate-400 px-2 py-1.5 font-medium">{sub.subject_name}</td>
                    <td className="border border-slate-400 px-2 py-1.5 text-center font-bold">
                      {sub.final_score ?? "-"}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5">
                      {sub.final_description || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {periodType === "AKHIR_SEMESTER" && card.p5_assessments.length > 0 && (
            <div>
              <h3 className="font-bold text-xs uppercase mb-2">B. Kokurikuler (Projek Penguatan Profil Pelajar Pancasila)</h3>
              <table className="w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-400 px-2 py-1.5 text-left">Projek / Dimensi</th>
                    <th className="border border-slate-400 px-2 py-1.5 w-24">Capaian</th>
                    <th className="border border-slate-400 px-2 py-1.5 text-left">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {card.p5_assessments.map((p, i) => (
                    <tr key={i}>
                      <td className="border border-slate-400 px-2 py-1.5">
                        <div className="font-semibold">{p.project_title}</div>
                        <div className="text-slate-600">{p.dimension_name} — {p.sub_element_name}</div>
                      </td>
                      <td className="border border-slate-400 px-2 py-1.5 text-center font-bold">{p.achievement_level}</td>
                      <td className="border border-slate-400 px-2 py-1.5">{p.process_note || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <h3 className="font-bold uppercase mb-1.5">Ekstrakurikuler</h3>
              <table className="w-full border-collapse border border-slate-400">
                <tbody>
                  {card.extracurriculars.length === 0 ? (
                    <tr><td className="border border-slate-400 px-2 py-1.5 text-slate-500">Belum ada data ekstrakurikuler</td></tr>
                  ) : (
                    card.extracurriculars.map((ex, i) => (
                      <tr key={i}>
                        <td className="border border-slate-400 px-2 py-1.5 font-medium">{ex.name}</td>
                        <td className="border border-slate-400 px-2 py-1.5 w-24">{ex.predicate}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="font-bold uppercase mb-1.5">Ketidakhadiran</h3>
              <table className="w-full border-collapse border border-slate-400">
                <tbody>
                  <tr><td className="border border-slate-400 px-2 py-1">Sakit</td><td className="border border-slate-400 px-2 py-1 w-24 text-center">{card.sick_days} hari</td></tr>
                  <tr><td className="border border-slate-400 px-2 py-1">Izin</td><td className="border border-slate-400 px-2 py-1 text-center">{card.permission_days} hari</td></tr>
                  <tr><td className="border border-slate-400 px-2 py-1">Tanpa Keterangan</td><td className="border border-slate-400 px-2 py-1 text-center">{card.absent_days} hari</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-slate-400 p-3 text-xs">
            <div className="font-bold mb-1">Catatan Wali Kelas:</div>
            <p>{card.teacher_note || "-"}</p>
            {card.promotion_status && (
              <div className="mt-2 font-semibold">
                Keputusan: {card.promotion_status.replace("_", " ")} {card.next_grade_label ?? ""}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-6 pt-6 text-xs text-center">
            <div>
              <div>Orang Tua / Wali</div>
              <div className="h-16" />
              <div className="border-t border-slate-500 pt-1">( ............................ )</div>
            </div>
            <div>
              <div>Mengetahui, Kepala Sekolah</div>
              <div className="h-16" />
              <div className="font-bold underline">{card.school.principal_name || "........................"}</div>
              <div>NIP. {card.school.principal_nip || "-"}</div>
            </div>
            <div>
              <div>
                {card.school.city},{" "}
                {(periodType === "TENGAH_SEMESTER"
                  ? card.academic_year.midterm_report_date
                  : card.academic_year.final_report_date) || "-"}
              </div>
              <div>Wali Kelas {card.class_name}</div>
              <div className="h-12" />
              <div className="font-bold underline">{card.homeroom_teacher_name || "........................"}</div>
              <div>NIP. {card.homeroom_teacher_nip || "-"}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function RekapNilaiPage({
  academicYearId,
  periodType,
}: {
  academicYearId: string;
  periodType: PeriodType;
}) {
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classId, setClassId] = useState("");
  const [rows, setRows] = useState<ClassRecapRow[]>([]);

  useEffect(() => {
    Promise.all([api.listClassGroups(academicYearId), api.listSubjects()]).then(
      ([cg, sb]) => {
        setClasses(cg);
        setSubjects(sb);
        if (!classId && cg[0]) setClassId(cg[0].id);
      }
    );
  }, [academicYearId]);

  useEffect(() => {
    if (classId) {
      api.getClassRecap(academicYearId, classId, periodType).then(setRows);
    }
  }, [classId, academicYearId, periodType]);

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
        <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">
          {classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}
        </select>
        <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-md bg-wan-ink text-wan-teal px-4 py-2 text-xs font-semibold">
          <Printer className="w-4 h-4" /> Cetak Rekap Nilai
        </button>
      </div>

      <div className="print-container bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-700">
            <tr>
              <th className="px-3 py-2.5 text-left">No</th>
              <th className="px-3 py-2.5 text-left">Nama Siswa</th>
              {subjects.map((s) => (
                <th key={s.id} className="px-2 py-2.5 text-center">{s.short_name || s.code}</th>
              ))}
              <th className="px-3 py-2.5 text-center">Rata-rata</th>
              <th className="px-3 py-2.5 text-center">Peringkat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={r.student_enrollment_id}>
                <td className="px-3 py-2">{r.attendance_number ?? i + 1}</td>
                <td className="px-3 py-2 font-medium">{r.student_name}</td>
                {subjects.map((s) => (
                  <td key={s.id} className="px-2 py-2 text-center">
                    {r.scores[s.code] ?? "-"}
                  </td>
                ))}
                <td className="px-3 py-2 text-center font-bold text-wan-tealDeep">{r.average_score}</td>
                <td className="px-3 py-2 text-center font-semibold">{r.rank}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BukuIndukPage({ academicYearId }: { academicYearId: string }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState("");
  const [record, setRecord] = useState<BukuIndukRecord | null>(null);

  useEffect(() => {
    api.listStudents(academicYearId).then((list) => {
      setStudents(list);
      if (!studentId && list[0]) setStudentId(list[0].id);
    });
  }, [academicYearId]);

  useEffect(() => {
    if (studentId) {
      api.getBukuInduk(studentId).then(setRecord);
    }
  }, [studentId]);

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
        <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">
          {students.map((s) => (
            <option key={s.id} value={s.id}>{s.full_name} ({s.nis || "-"})</option>
          ))}
        </select>
        <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-md bg-wan-ink text-wan-teal px-4 py-2 text-xs font-semibold">
          <Printer className="w-4 h-4" /> Cetak Buku Induk
        </button>
      </div>

      {record && (
        <div className="print-container bg-white rounded-2xl border border-slate-200 p-6 space-y-5 text-sm">
          <h3 className="font-bold text-base border-b pb-2">BUKU INDUK PESERTA DIDIK — {record.student.full_name}</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>NIS / NISN: <strong>{record.student.nis || "-"} / {record.student.nisn || "-"}</strong></div>
            <div>Jenis Kelamin: <strong>{record.student.gender}</strong></div>
            <div>TTL: <strong>{record.student.birth_place || "-"}, {record.student.birth_date || "-"}</strong></div>
            <div>Agama: <strong>{record.student.religion || "-"}</strong></div>
            <div>Orang Tua: <strong>{record.student.father_name || "-"} / {record.student.mother_name || "-"}</strong></div>
            <div>Status: <strong>{record.student.status}</strong></div>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="border border-slate-300 px-3 py-2 text-left">Tahun Ajaran</th>
                <th className="border border-slate-300 px-3 py-2 text-left">Kelas</th>
                <th className="border border-slate-300 px-3 py-2 text-center">Rata-rata Nilai</th>
                <th className="border border-slate-300 px-3 py-2 text-center">S / I / A</th>
                <th className="border border-slate-300 px-3 py-2 text-center">Arsip Rapor</th>
              </tr>
            </thead>
            <tbody>
              {record.history.map((h, i) => (
                <tr key={i}>
                  <td className="border border-slate-300 px-3 py-2">{h.year_label} - Sem {h.semester}</td>
                  <td className="border border-slate-300 px-3 py-2">{h.class_name} ({h.grade_label})</td>
                  <td className="border border-slate-300 px-3 py-2 text-center font-semibold">{h.average_score ?? "-"}</td>
                  <td className="border border-slate-300 px-3 py-2 text-center">{h.sick_days} / {h.permission_days} / {h.absent_days}</td>
                  <td className="border border-slate-300 px-3 py-2 text-center">{h.is_finalized ? "Final" : "Draft"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
