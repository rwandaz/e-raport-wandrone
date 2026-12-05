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
            className="h-32 rounded bg-white border border-wan-line animate-pulse"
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
      accent: "text-white bg-sky-600 border-sky-700",
      cardBorder: "border-t-4 border-t-sky-500 border-sky-200 hover:border-sky-500",
      bar: "bg-sky-600",
      linkColor: "text-sky-700",
      target: "input_nilai" as PageId,
    },
    {
      label: "Kokurikuler SD (8 Dimensi)",
      metric: stats.kokurikuler,
      icon: Layers,
      accent: "text-white bg-indigo-600 border-indigo-700",
      cardBorder: "border-t-4 border-t-indigo-500 border-indigo-200 hover:border-indigo-500",
      bar: "bg-indigo-600",
      linkColor: "text-indigo-700",
      target: "kokurikuler" as PageId,
    },
    {
      label: "Nilai Ekstrakurikuler",
      metric: stats.ekstrakurikuler,
      icon: GraduationCap,
      accent: "text-white bg-amber-500 border-amber-600",
      cardBorder: "border-t-4 border-t-amber-500 border-amber-200 hover:border-amber-500",
      bar: "bg-amber-500",
      linkColor: "text-amber-700",
      target: "ekstrakurikuler" as PageId,
    },
    {
      label: "Kehadiran & Catatan Guru",
      metric: stats.kehadiran,
      icon: Users,
      accent: "text-white bg-emerald-600 border-emerald-700",
      cardBorder: "border-t-4 border-t-emerald-500 border-emerald-200 hover:border-emerald-500",
      bar: "bg-emerald-600",
      linkColor: "text-emerald-700",
      target: "kehadiran" as PageId,
    },
  ];

  return (
    <div className="space-y-3.5 w-full">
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-sky-100 rounded-lg border-2 border-sky-300 p-3.5">
          <div className="text-xs font-semibold text-sky-900">Kelas Aktif</div>
          <div className="font-display font-bold text-xl text-sky-950 mt-1 truncate">
            {activeClass?.name ?? "-"}
          </div>
          <div className="text-[11px] font-bold text-sky-700 mt-0.5">
            {activeClass?.grade_label ?? "SD"} · Fase {activeClass?.phase_code ?? "-"}
          </div>
        </div>
        <div className="bg-indigo-100 rounded-lg border-2 border-indigo-300 p-4">
          <div className="text-xs font-semibold text-indigo-900">Jumlah Peserta Didik</div>
          <div className="font-display font-bold text-xl text-indigo-950 mt-1">
            {stats.student_count} Siswa
          </div>
          <div className="text-[11px] font-medium text-indigo-700 mt-0.5">Terdaftar di semester aktif</div>
        </div>
        <div className="bg-emerald-100 rounded-lg border-2 border-emerald-300 p-4">
          <div className="text-xs font-semibold text-emerald-900">Mata Pelajaran Aktif</div>
          <div className="font-display font-bold text-xl text-emerald-950 mt-1">
            {stats.subject_count} Mapel
          </div>
          <div className="text-[11px] font-medium text-emerald-700 mt-0.5">Kurikulum Merdeka SD</div>
        </div>
        <div className="bg-amber-100 rounded-lg border-2 border-amber-300 p-4">
          <div className="text-xs font-semibold text-amber-900">Tujuan Pembelajaran (TP)</div>
          <div className="font-display font-bold text-xl text-amber-950 mt-1">
            {stats.tp_count} TP
          </div>
          <div className="text-[11px] font-medium text-amber-800 mt-0.5">Siap untuk deskripsi rapor</div>
        </div>
      </div>

      {/* 4 Kartu Progres Penilaian Simetris */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={() => onNavigate(c.target)}
              className={`text-left bg-white rounded-lg border p-4 transition-colors flex flex-col justify-between ${c.cardBorder}`}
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
                <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-colors ${c.bar}`}
                    style={{ width: `${c.metric.percent}%` }}
                  />
                </div>
                <div className="text-[11px] text-wan-slate mt-2 flex items-center justify-between">
                  <span>
                    Terisi {c.metric.filled} / {c.metric.total}
                  </span>
                  <span className={`font-semibold ${c.linkColor}`}>Buka →</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Alur Pengerjaan Rapor & Cadangan Data */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <div className="lg:col-span-2 bg-white rounded-lg border border-indigo-200 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-indigo-100 pb-2.5">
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
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 hover:bg-sky-50 transition-colors"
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
                  className="shrink-0 h-8 rounded-md border border-sky-300 bg-sky-50 hover:bg-[#0072BC] text-[#005A9C] hover:text-white px-3 text-xs font-semibold transition-colors"
                >
                  Kerjakan
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-wan-line p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-50 border border-sky-200 text-[#0072BC] flex items-center justify-center">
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
              <div className="rounded bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-800">
                {backupMsg}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("rapor_semester")}
              className="w-full h-9 rounded-lg bg-[#0072BC] hover:bg-[#005A9C] text-white text-xs font-bold transition-colors"
            >
              Buka Pratinjau &amp; Cetak Rapor →
            </button>
            <button
              type="button"
              onClick={handleBackup}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded border border-wan-line hover:bg-wan-mist text-xs font-semibold text-wan-slate transition-colors"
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
