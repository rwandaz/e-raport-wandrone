import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpenText, CheckCircle2, Search, Sparkles } from "lucide-react";
import { api } from "../api/webApi";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import type {
  CapaianPembelajaran,
  ClassGroup,
  PageId,
  Subject,
  TujuanPembelajaran,
} from "../types";

export function CpExplorerPage({
  academicYearId,
  activeClass,
  onNavigateToTp,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  onNavigate: (page: PageId) => void;
  onNavigateToTp: (subjectCode: string, cpId: string) => void;
}) {
  const [cps, setCps] = useState<CapaianPembelajaran[]>([]);
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);

  const [phaseFilter, setPhaseFilter] = useState<string>(activeClass?.phase_code || "ALL");
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [selectedCp, setSelectedCp] = useState<CapaianPembelajaran | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.listCapaianPembelajaran(),
      api.listTujuanPembelajaran(academicYearId),
      api.listSubjects(),
    ])
      .then(([cList, tList, sList]) => {
        setCps(cList);
        setTps(tList);
        setSubjects(sList);
        if (cList[0] && !selectedCp) setSelectedCp(cList[0]);
      })
      .finally(() => setLoading(false));
  }, [academicYearId]);

  useEffect(() => {
    if (activeClass?.phase_code && phaseFilter === "ALL") {
      setPhaseFilter(activeClass.phase_code);
    }
  }, [activeClass?.phase_code]);

  const distinctSubjects = useMemo(() => {
    const map = new Map<string, string>();
    for (const cp of cps) {
      if (!map.has(cp.subject_code)) map.set(cp.subject_code, cp.subject_name);
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [cps]);

  const tpCountByCpId = useMemo(() => {
    const m = new Map<string, number>();
    for (const tp of tps) {
      if (tp.cp_id) m.set(tp.cp_id, (m.get(tp.cp_id) ?? 0) + 1);
    }
    return m;
  }, [tps]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cps.filter((c) => {
      if (phaseFilter !== "ALL" && c.phase_code !== phaseFilter) return false;
      if (subjectFilter !== "ALL" && c.subject_code !== subjectFilter) return false;
      if (q) {
        const hay = `${c.cp_code} ${c.subject_name} ${c.element_name} ${c.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cps, phaseFilter, subjectFilter, search]);

  function findSubjectMatch(cp: CapaianPembelajaran): string {
    const codeUpper = cp.subject_code.toUpperCase();
    const matched = subjects.find(
      (s) =>
        s.code.toUpperCase() === codeUpper ||
        (s.code.toUpperCase() === "SBD" && codeUpper.startsWith("SBD")) ||
        s.name.toLowerCase().includes(cp.subject_name.toLowerCase()) ||
        cp.subject_name.toLowerCase().includes(s.name.toLowerCase())
    );
    return matched?.code || cp.subject_code;
  }

  return (
    <div className="space-y-5 w-full">
      {/* Header Info */}
      <div className="bg-white rounded border border-wan-line p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded bg-wan-ink text-wan-teal flex items-center justify-center shrink-0">
            <BookOpenText className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base text-wan-ink">
              Katalog Capaian Pembelajaran (CP) Resmi Sekolah Dasar
            </h3>
            <p className="text-xs text-wan-slate mt-0.5">
              Jelajahi seluruh CP Fase A (Kelas 1–2), Fase B (Kelas 3–4), dan Fase C (Kelas 5–6)
              dari BSKAP 046/2025 &amp; 020/2026 lalu turunkan langsung menjadi Tujuan
              Pembelajaran.
            </p>
          </div>
        </div>
        {activeClass && (
          <span className="rounded bg-teal-50 border border-teal-200 px-3 py-1.5 text-xs font-semibold text-wan-tealDeep">
            Kelas Anda: {activeClass.name} (Fase {activeClass.phase_code})
          </span>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded border border-wan-line p-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1 bg-wan-mist p-1 rounded border border-wan-line">
          {[
            { val: "ALL", label: "Semua Fase" },
            { val: "A", label: "Fase A (Kls 1–2)" },
            { val: "B", label: "Fase B (Kls 3–4)" },
            { val: "C", label: "Fase C (Kls 5–6)" },
          ].map((ph) => (
            <button
              key={ph.val}
              type="button"
              onClick={() => setPhaseFilter(ph.val)}
              className={`px-3 py-1.5 rounded font-semibold transition-colors ${
                phaseFilter === ph.val
                  ? "bg-wan-ink text-wan-teal"
                  : "text-wan-slate hover:text-wan-ink"
              }`}
            >
              {ph.label}
            </button>
          ))}
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="h-9 rounded border border-wan-line bg-white px-3 font-medium"
        >
          <option value="ALL">Semua Mata Pelajaran CP</option>
          {distinctSubjects.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name} ({s.code})
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode CP, elemen, atau kata kunci materi..."
            className="w-full h-9 rounded border border-wan-line pl-8 pr-3 focus:border-wan-tealDeep focus:outline-none"
          />
        </div>

        <span className="font-mono text-wan-slate">
          {filtered.length} CP ditemukan
        </span>
      </div>

      {loading ? (
        <div className="bg-white rounded border border-wan-line p-8 text-center text-xs text-slate-500">
          Memuat katalog Capaian Pembelajaran SD...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyStateBanner
          tone="info"
          title="Tidak Ada CP yang Cocok dengan Filter"
          description="Ubah pilihan fase, mata pelajaran, atau kata kunci pencarian untuk melihat Capaian Pembelajaran lainnya."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Kolom Kiri: Tabel / Daftar Ringkas CP */}
          <div className="lg:col-span-7 bg-white rounded border border-wan-line overflow-hidden">
            <div className="px-4 py-3 border-b border-wan-line bg-wan-mist/60 text-xs font-bold text-wan-ink flex justify-between">
              <span>Daftar Elemen Capaian Pembelajaran</span>
              <span className="text-wan-slate font-normal">Klik baris untuk detail penuh</span>
            </div>
            <div className="max-h-[560px] overflow-y-auto main-scroll divide-y divide-wan-line">
              {filtered.map((cp) => {
                const active = selectedCp?.id === cp.id;
                const linkedCount = tpCountByCpId.get(cp.id) ?? 0;
                return (
                  <button
                    key={cp.id}
                    type="button"
                    onClick={() => setSelectedCp(cp)}
                    className={`w-full text-left p-4 transition-colors block ${
                      active
                        ? "bg-teal-50/80 border-l-4 border-l-wan-tealDeep"
                        : "hover:bg-wan-mist/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-wan-ink bg-wan-mist border border-wan-line px-2 py-0.5 rounded">
                          {cp.cp_code}
                        </span>
                        <span className="text-[11px] font-semibold text-wan-tealDeep">
                          Fase {cp.phase_code} · {cp.subject_name}
                        </span>
                      </div>
                      {linkedCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" /> {linkedCount} TP dibuat
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-wan-ink">
                      Elemen: {cp.element_name}
                    </div>
                    <p className="text-xs text-wan-slate line-clamp-2 mt-1 leading-relaxed">
                      {cp.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kolom Kanan: Detail Penuh CP Asal & Aksi Cepat */}
          <div className="lg:col-span-5 bg-white rounded border border-wan-line p-5 space-y-4 sticky top-0">
            {selectedCp ? (
              <>
                <div className="border-b border-wan-line pb-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold bg-wan-ink text-wan-teal px-2.5 py-1 rounded">
                      {selectedCp.cp_code}
                    </span>
                    <span className="text-[11px] font-mono text-wan-slate">
                      {selectedCp.regulation_code || "Kurikulum Merdeka SD"}
                    </span>
                  </div>
                  <h4 className="font-display font-bold text-base text-wan-ink">
                    {selectedCp.subject_name} — Fase {selectedCp.phase_code}
                  </h4>
                  <div className="text-xs font-semibold text-wan-tealDeep">
                    Elemen: {selectedCp.element_name}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-wan-slate">
                    Naskah Resmi Capaian Pembelajaran:
                  </div>
                  <div className="rounded border border-wan-line bg-wan-mist/50 p-4 text-xs text-wan-ink leading-relaxed">
                    {selectedCp.description}
                  </div>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateToTp(findSubjectMatch(selectedCp), selectedCp.id)
                    }
                    className="w-full h-10 inline-flex items-center justify-center gap-2 rounded bg-wan-teal hover:bg-wan-tealHover text-wan-ink text-xs font-bold transition-colors"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Buat Tujuan Pembelajaran dari CP Ini</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="text-xs text-wan-slate text-center py-8">
                Klik salah satu CP di daftar sebelah kiri untuk membaca isi lengkap dan
                menjadikannya Tujuan Pembelajaran.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
