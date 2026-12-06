import { BookOpen } from "lucide-react";

const GLOSSARY_ITEMS: { code: string; tone?: "opt" | "imp"; title: string; desc: string }[] = [
  { code: "TP", title: "Tujuan Pembelajaran", desc: "kompetensi turunan dari CP per semester" },
  { code: "CP", title: "Capaian Pembelajaran", desc: "standar kompetensi fase SD" },
  { code: "SLM", title: "Sumatif Lingkup Materi", desc: "penilaian sumatif per TP" },
  { code: "STS", title: "Sumatif Tengah Semester", desc: "opsional sesuai kebijakan sekolah" },
  { code: "SAS", title: "Sumatif Akhir Semester", desc: "penilaian akhir semester" },
  { code: "F1, F2", title: "Asesmen Formatif", desc: "pantauan proses belajar, tidak masuk nilai rapor" },
  { code: "KKTP", title: "Kriteria Ketercapaian TP", desc: "acuan interval rekomendasi T/R, bukan KKM kaku" },
  { code: "T", tone: "opt", title: "TP Tercapai Optimal", desc: "kompetensi yang paling dikuasai siswa" },
  { code: "R", tone: "imp", title: "TP Perlu Peningkatan", desc: "kompetensi yang perlu pendampingan" },
  { code: "PPA", title: "Panduan Pembelajaran & Asesmen", desc: "regulasi asesmen Kemendikdasmen" },
  { code: "NISN", title: "Nomor Induk Siswa Nasional", desc: "kunci pencocokan data E-Raport Dapodik" },
  { code: "E-Raport Dapodik", title: "e-Rapor SD Dapodik", desc: "aplikasi rapor resmi Kemendikdasmen" },
];

/**
 * Panel keterangan singkatan & istilah yang ditempatkan di bagian bawah halaman penilaian.
 */
export function GradeGlossaryFooter({ defaultOpen = false }: { defaultOpen?: boolean }) {
  return (
    <details
      open={defaultOpen}
      className="no-print bg-white rounded-lg border border-wan-line shadow-sm px-4 py-3 text-xs"
    >
      <summary className="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 font-bold text-wan-ink">
        <span className="inline-flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#0F766E]" />
          <span>Keterangan Singkatan &amp; Istilah Penilaian (Klik untuk buka/tutup)</span>
        </span>
        <span className="text-[11px] font-semibold text-[#0F766E]">
          Glosarium Standar Kemendikdasmen
        </span>
      </summary>
      <div className="mt-3 pt-3 border-t border-wan-line grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2 text-[11px] text-wan-slate">
        {GLOSSARY_ITEMS.map((item) => {
          const codeClass =
            item.tone === "opt"
              ? "text-emerald-700"
              : item.tone === "imp"
              ? "text-amber-700"
              : "text-[#0F766E]";
          return (
            <div key={item.code} className="leading-snug">
              <strong className={`font-mono ${codeClass}`}>{item.code}</strong> :{" "}
              <strong className="text-wan-ink">{item.title}</strong> ({item.desc})
            </div>
          );
        })}
      </div>
    </details>
  );
}
