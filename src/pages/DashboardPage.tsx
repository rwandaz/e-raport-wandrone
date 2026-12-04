import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  DatabaseBackup,
  FileText,
  GraduationCap,
  Layers,
  Users,
} from "lucide-react";
import { api } from "../api/webApi";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import type { ClassGroup, DashboardStats, PageId } from "../types";

interface DashboardPageProps {
  academicYearId: string;
  activeClass: ClassGroup | null;
  onNavigate: (page: PageId) => void;
}

export function DashboardPage({ academicYearId, activeClass, onNavigate }: DashboardPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!academicYearId) return;
    setLoading(true);
    api
      .getDashboardStats(academicYearId, "AKHIR_SEMESTER")
      .then(setStats)
      .finally(() => setLoading(false));
  }, [academicYearId, activeClass?.id]);

  async function handleBackup() {
    setBackupMsg(null);
    const path = await api.exportSchoolBackupJson();
    if (path) {
      setBackupMsg(`Cadangan data JSON berhasil diunduh: ${path}`);
    }
  }

  if (loading || !stats) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-32 rounded-xl bg-white border border-wan-line animate-pulse"
          />
        ))}
      </div>
    );
  }

  const cards = [
    {
      label: "Penilaian Intrakurikuler",
      metric: stats.intrakurikuler,
      icon: ClipboardCheck,
      accent: "text-wan-tealDeep bg-teal-50 border-teal-200",
      bar: "bg-wan-tealDeep",
      target: "input_nilai" as PageId,
    },
    {
      label: "Kokurikuler SD (8 Dimensi)",
      metric: stats.kokurikuler,
      icon: Layers,
      accent: "text-sky-700 bg-sky-50 border-sky-200",
      bar: "bg-sky-600",
      target: "kokurikuler" as PageId,
    },
    {
      label: "Nilai Ekstrakurikuler",
      metric: stats.ekstrakurikuler,
      icon: GraduationCap,
      accent: "text-amber-700 bg-amber-50 border-amber-200",
      bar: "bg-amber-500",
      target: "ekstrakurikuler" as PageId,
    },
    {
      label: "Kehadiran & Catatan Guru",
      metric: stats.kehadiran,
      icon: Users,
      accent: "text-emerald-700 bg-emerald-50 border-emerald-200",
      bar: "bg-emerald-600",
      target: "kehadiran" as PageId,
    },
  ];

  return (
    <div className="space-y-6 w-full">
      {stats.student_count === 0 && (
        <EmptyStateBanner
          title="Langkah Pertama: Tambahkan Peserta Didik Kelas Anda"
          description={`Kelas aktif saat ini adalah ${activeClass?.name ?? "Kelas SD"}. Masukkan daftar siswa atau unggah lewat Template Excel agar siap dinilai.`}
          actionLabel="Kelola Data Siswa"
          targetPage="students"
          onNavigate={onNavigate}
        />
      )}

      {stats.student_count > 0 && stats.tp_count === 0 && (
        <EmptyStateBanner
          tone="info"
          title="Susun Tujuan Pembelajaran (TP) Terlebih Dahulu"
          description="Anda sudah memiliki daftar siswa. Sekarang buka menu Tujuan Pembelajaran untuk menyusun TP per mata pelajaran dari database CP resmi SD."
          actionLabel="Buka Tujuan Pembelajaran"
          targetPage="cp_tp"
          onNavigate={onNavigate}
        />
      )}

      {/* Ringkasan Kelas Individu */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-wan-line p-4 shadow-sm">
          <div className="text-xs text-wan-slate">Kelas Aktif</div>
          <div className="font-display font-bold text-xl text-wan-ink mt-1 truncate">
            {activeClass?.name ?? "-"}
          </div>
          <div className="text-[11px] font-medium text-wan-tealDeep mt-0.5">
            {activeClass?.grade_label ?? "SD"} · Fase {activeClass?.phase_code ?? "-"}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-wan-line p-4 shadow-sm">
          <div className="text-xs text-wan-slate">Jumlah Peserta Didik</div>
          <div className="font-display font-bold text-xl text-wan-ink mt-1">
            {stats.student_count} Siswa
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Terdaftar di semester aktif</div>
        </div>
        <div className="bg-white rounded-xl border border-wan-line p-4 shadow-sm">
          <div className="text-xs text-wan-slate">Mata Pelajaran Aktif</div>
          <div className="font-display font-bold text-xl text-wan-ink mt-1">
            {stats.subject_count} Mapel
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Kurikulum Merdeka SD</div>
        </div>
        <div className="bg-white rounded-xl border border-wan-line p-4 shadow-sm">
          <div className="text-xs text-wan-slate">Tujuan Pembelajaran (TP)</div>
          <div className="font-display font-bold text-xl text-wan-ink mt-1">
            {stats.tp_count} TP
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Siap untuk deskripsi rapor</div>
        </div>
      </div>

      {/* 4 Kartu Progres Penilaian Simetris */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={() => onNavigate(c.target)}
              className="text-left bg-white rounded-xl border border-wan-line p-5 hover:border-wan-tealDeep/50 hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-wan-slate">{c.label}</div>
                  <div className="font-display font-bold text-2xl text-wan-ink mt-1">
                    {c.metric.percent}%
                  </div>
                </div>
                <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${c.accent}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-4">
                <div className="h-2 w-full rounded-full bg-wan-mist overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${c.bar}`}
                    style={{ width: `${c.metric.percent}%` }}
                  />
                </div>
                <div className="text-[11px] text-wan-slate mt-2 flex items-center justify-between">
                  <span>
                    Terisi {c.metric.filled} / {c.metric.total}
                  </span>
                  <span className="font-semibold text-wan-tealDeep">Buka →</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Alur Pengerjaan Rapor & Cadangan Data */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-xl border border-wan-line p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-wan-line pb-3">
            <div>
              <h3 className="font-display font-bold text-base text-wan-ink">
                Panduan Alur Penyusunan Rapor SD
              </h3>
              <p className="text-xs text-wan-slate">
                Ikuti 5 tahap berurutan berikut hingga rapor siap dicetak dan diarsipkan.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {stats.workflow_steps.map((step, i) => (
              <div
                key={step.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-wan-line px-4 py-3 hover:bg-wan-mist/40 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {step.completed ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-wan-ink">
                      {i + 1}. {step.title}
                    </div>
                    <div className="text-[11px] text-wan-slate mt-0.5">{step.description}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(step.target_page)}
                  className="shrink-0 h-8 rounded-lg border border-wan-line bg-white hover:bg-wan-ink hover:text-wan-teal px-3 text-xs font-semibold transition-colors"
                >
                  Kerjakan
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-wan-line p-6 flex flex-col justify-between space-y-4 shadow-sm">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-lg bg-wan-ink text-wan-teal flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <h3 className="font-display font-bold text-base text-wan-ink">
              Siap Cetak &amp; Arsip Lokal
            </h3>
            <p className="text-xs text-wan-slate leading-relaxed">
              Seluruh nilai tersimpan otomatis secara cloud di Supabase dan terisolasi khusus untuk
              akun guru Anda. Anda juga dapat mengunduh cadangan JSON profil &amp; tahun ajaran
              kapan saja.
            </p>
            {backupMsg && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800">
                {backupMsg}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("rapor_semester")}
              className="w-full h-10 rounded-lg bg-wan-teal hover:bg-wan-tealHover text-wan-ink text-xs font-bold transition-colors"
            >
              Buka Pratinjau &amp; Cetak Rapor →
            </button>
            <button
              type="button"
              onClick={handleBackup}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg border border-wan-line hover:bg-wan-mist text-xs font-semibold text-wan-slate transition-colors"
            >
              <DatabaseBackup className="w-4 h-4" />
              <span>Unduh Cadangan JSON</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
