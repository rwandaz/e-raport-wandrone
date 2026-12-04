import { useEffect, useMemo, useState } from "react";
import { Check, Edit3, Plus, Search, Trash2, X } from "lucide-react";
import { api } from "../api/webApi";
import type { GradeLevel, PageId, Subject, TujuanPembelajaran } from "../types";

export function TpTersimpanPage({
  academicYearId,
  onRefresh,
  onNavigate,
}: {
  academicYearId: string;
  onRefresh: () => void;
  onNavigate?: (page: PageId) => void;
}) {
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);

  const [filterSubjectId, setFilterSubjectId] = useState("");
  const [filterGradeId, setFilterGradeId] = useState<number>(0);
  const [filterSemester, setFilterSemester] = useState<number>(0);
  const [searchText, setSearchText] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editSemester, setEditSemester] = useState<number>(1);
  const [editDesc, setEditDesc] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const [tList, sList, gList] = await Promise.all([
      api.listTujuanPembelajaran(academicYearId),
      api.listSubjects(),
      api.listGradeLevels(),
    ]);
    setTps(tList);
    setSubjects(sList);
    setGrades(gList);
  }

  useEffect(() => {
    load();
  }, [academicYearId]);

  const filteredTps = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return tps.filter((tp) => {
      if (filterSubjectId && tp.subject_id !== filterSubjectId) return false;
      if (filterGradeId !== 0 && tp.grade_level_id !== filterGradeId) return false;
      if (filterSemester !== 0 && tp.target_semester !== filterSemester) return false;
      if (q) {
        const hay = `${tp.tp_code} ${tp.subject_name ?? ""} ${tp.grade_label ?? ""} ${tp.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tps, filterSubjectId, filterGradeId, filterSemester, searchText]);

  const sem1Count = filteredTps.filter((t) => t.target_semester === 1).length;
  const sem2Count = filteredTps.filter((t) => t.target_semester === 2).length;

  function startEdit(tp: TujuanPembelajaran) {
    setEditingId(tp.id);
    setEditCode(tp.tp_code);
    setEditSemester(tp.target_semester);
    setEditDesc(tp.description);
    setMsg(null);
  }

  async function saveEdit(tp: TujuanPembelajaran) {
    if (!editCode.trim() || !editDesc.trim()) return;
    setSavingEdit(true);
    try {
      await api.upsertTujuanPembelajaran({
        id: tp.id,
        academic_year_id: academicYearId,
        subject_id: tp.subject_id,
        grade_level_id: tp.grade_level_id,
        cp_id: tp.cp_id ?? undefined,
        tp_code: editCode.trim(),
        description: editDesc.trim(),
        target_semester: editSemester,
      });
      setEditingId(null);
      setMsg(`TP ${editCode.trim()} berhasil diperbarui.`);
      await load();
      onRefresh();
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="bg-white rounded-lg border border-wan-line p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-display font-bold text-lg text-wan-ink">
            Review Tujuan Pembelajaran (TP) Tersimpan
          </h3>
          <p className="text-xs text-wan-slate mt-0.5">
            Tinjau, saring, ubah kalimat, atau hapus TP yang sudah dibuat sebelum digunakan di Input Nilai.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="rounded-md bg-wan-mist border border-wan-line px-3 py-1.5 text-xs">
            <span className="text-wan-slate">Total: </span>
            <strong className="font-mono text-wan-ink">{filteredTps.length}</strong>
            <span className="mx-1.5 text-slate-300">|</span>
            <span className="text-wan-slate">Sem 1: </span>
            <strong className="font-mono text-wan-tealDeep">{sem1Count}</strong>
            <span className="mx-1.5 text-slate-300">|</span>
            <span className="text-wan-slate">Sem 2: </span>
            <strong className="font-mono text-wan-tealDeep">{sem2Count}</strong>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("cp_tp")}
              className="inline-flex items-center gap-1.5 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-3.5 py-2 text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" /> Buat TP Baru
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="rounded-lg bg-teal-50 border border-teal-200 px-4 py-2.5 text-xs text-teal-900 font-medium">
          {msg}
        </div>
      )}

      <div className="bg-white rounded-lg border border-wan-line overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-wan-line bg-wan-mist flex flex-wrap items-center gap-2.5 text-xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Cari kode TP atau isi kalimat TP..."
              className="w-full rounded-md border border-wan-line bg-white pl-8 pr-3 py-1.5 focus:border-wan-tealDeep focus:outline-none"
            />
          </div>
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
          <select
            value={filterSemester}
            onChange={(e) => setFilterSemester(Number(e.target.value))}
            className="rounded-md border border-wan-line bg-white px-2.5 py-1.5"
          >
            <option value={0}>Semua Semester</option>
            <option value={1}>Semester 1</option>
            <option value={2}>Semester 2</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-wan-mist/50 text-xs text-wan-slate border-b border-wan-line">
              <tr>
                <th className="px-4 py-3 text-left w-36">Kode TP</th>
                <th className="px-4 py-3 text-left w-44">Mapel &amp; Kelas</th>
                <th className="px-4 py-3 text-left w-24">Semester</th>
                <th className="px-4 py-3 text-left">Deskripsi TP</th>
                <th className="px-4 py-3 text-right w-24">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-wan-line">
              {filteredTps.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-wan-slate">
                    Belum ada TP yang sesuai filter. Gunakan menu{" "}
                    <strong>TP Generator</strong> untuk membuat TP secara otomatis.
                  </td>
                </tr>
              ) : (
                filteredTps.map((tp) => {
                  const isEditing = editingId === tp.id;
                  return (
                    <tr key={tp.id} className="hover:bg-wan-mist/30 align-top">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-wan-ink">
                        {isEditing ? (
                          <input
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                            className="w-full rounded border border-wan-tealDeep px-2 py-1 text-xs font-mono"
                          />
                        ) : (
                          tp.tp_code
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-wan-ink">{tp.subject_name}</div>
                        <div className="text-slate-500">{tp.grade_label}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {isEditing ? (
                          <select
                            value={editSemester}
                            onChange={(e) => setEditSemester(Number(e.target.value))}
                            className="rounded border border-wan-tealDeep px-2 py-1 text-xs"
                          >
                            <option value={1}>Sem 1</option>
                            <option value={2}>Sem 2</option>
                          </select>
                        ) : (
                          <span className="font-mono px-2 py-0.5 rounded bg-wan-mist border border-wan-line">
                            Sem {tp.target_semester}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs leading-relaxed text-wan-ink">
                        {isEditing ? (
                          <textarea
                            rows={2}
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            className="w-full rounded border border-wan-tealDeep px-2.5 py-1.5 text-xs"
                          />
                        ) : (
                          tp.description
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => saveEdit(tp)}
                              className="text-wan-tealDeep hover:text-wan-ink"
                              title="Simpan perubahan"
                            >
                              <Check className="w-4 h-4 inline" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="text-slate-400 hover:text-slate-700"
                              title="Batal"
                            >
                              <X className="w-4 h-4 inline" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(tp)}
                              className="text-wan-tealDeep hover:text-wan-ink"
                              title="Edit TP"
                            >
                              <Edit3 className="w-4 h-4 inline" />
                            </button>
                            <button
                              type="button"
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
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
