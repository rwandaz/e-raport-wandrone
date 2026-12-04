import { useState } from "react";
import { ArrowRight, CheckCircle2, Circle, HardDriveDownload, ShieldCheck } from "lucide-react";
import { api } from "../api/webApi";
import type { DashboardStats, PageId, UserSession } from "../types";

interface DashboardPageProps {
  session: UserSession;
  stats: DashboardStats | null;
  onNavigate: (page: PageId) => void;
}

export function DashboardPage({ session, stats, onNavigate }: DashboardPageProps) {
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  if (!stats) {
    return <div className="text-sm text-wan-slate">Memuat ringkasan dashboard...</div>;
  }

  const cards = [
    {
      title: "Progres Nilai Intrakurikuler",
      metric: stats.intrakurikuler,
      unit: "data terisi",
      accent: "border-l-4 border-l-wan-teal",
      bar: "bg-wan-tealDeep",
      page: "input_nilai" as PageId,
    },
    {
      title: "Progres Kokurikuler (P5)",
      metric: stats.kokurikuler,
      unit: "siswa terisi",
      accent: "border-l-4 border-l-emerald-500",
      bar: "bg-emerald-600",
      page: "kokurikuler" as PageId,
    },
    {
      title: "Progres Ekstrakurikuler",
      metric: stats.ekstrakurikuler,
      unit: "siswa terisi",
      accent: "border-l-4 border-l-amber-500",
      bar: "bg-amber-500",
      page: "ekstrakurikuler" as PageId,
    },
    {
      title: "Progres Kehadiran",
      metric: stats.kehadiran,
      unit: "siswa terisi",
      accent: "border-l-4 border-l-wan-ink",
      bar: "bg-wan-ink",
      page: "kehadiran" as PageId,
    },
  ];

  async function handleExportBackup() {
    const file = await api.exportSchoolBackupJson();
    if (file) {
      setBackupMsg(`Cadangan data sekolah diekspor ke ${file}.`);
    }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="bg-wan-ink text-wan-inkDark rounded-lg p-6 border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-wan-teal mb-1">
            E-RAPORT By WanDrone APP
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Panel Manajemen — {session.school_name}
          </h1>
          <p className="text-sm text-wan-mutedDark mt-1">
            Ringkasan progres penilaian Kurikulum Merdeka jenjang{" "}
            <span className="font-semibold text-white">{session.education_level_code}</span>.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <div className="rounded-md bg-white/10 border border-white/15 px-3.5 py-2 text-center">
            <div className="font-mono text-lg font-bold text-wan-teal">{stats.student_count}</div>
            <div className="text-[11px] text-wan-mutedDark">Siswa</div>
          </div>
          <div className="rounded-md bg-white/10 border border-white/15 px-3.5 py-2 text-center">
            <div className="font-mono text-lg font-bold text-white">{stats.class_count}</div>
            <div className="text-[11px] text-wan-mutedDark">Rombel</div>
          </div>
          <div className="rounded-md bg-white/10 border border-white/15 px-3.5 py-2 text-center">
            <div className="font-mono text-lg font-bold text-white">{stats.tp_count}</div>
            <div className="text-[11px] text-wan-mutedDark">TP Aktif</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((c) => (
          <button
            key={c.title}
            onClick={() => onNavigate(c.page)}
            className={`text-left bg-white rounded-lg border border-wan-line p-5 transition-all hover:border-wan-tealDeep hover:shadow-md ${c.accent}`}
          >
            <div className="text-xs font-semibold uppercase tracking-wide text-wan-slate">
              {c.title}
            </div>
            <div className="font-display text-3xl font-bold text-wan-ink mt-1.5">
              {c.metric.percent}%
            </div>
            <div className="w-full h-2 rounded-full bg-wan-mist mt-3 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${c.bar}`}
                style={{ width: `${c.metric.percent}%` }}
              />
            </div>
            <div className="text-xs text-wan-slate mt-2">
              {c.metric.filled} dari {c.metric.total} {c.unit}
            </div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-wan-line p-5">
          <h3 className="font-display font-bold text-lg text-wan-ink mb-3">
            Alur Kerja Pengolahan E-Rapor
          </h3>
          <div className="space-y-2">
            {stats.workflow_steps.map((step, idx) => (
              <button
                key={step.key}
                onClick={() => onNavigate(step.target_page)}
                className="w-full flex items-start gap-3 p-2.5 rounded-md border border-transparent hover:border-wan-line hover:bg-wan-mist/70 text-left transition-colors group"
              >
                {step.completed ? (
                  <CheckCircle2 className="w-5 h-5 text-wan-tealDeep shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-wan-ink">
                    {idx + 1}. {step.title}
                  </div>
                  <div className="text-xs text-wan-slate mt-0.5">{step.description}</div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-wan-tealDeep shrink-0 mt-1" />
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-wan-line p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2 font-display font-bold text-lg text-wan-ink mb-2">
              <ShieldCheck className="w-5 h-5 text-wan-tealDeep" />
              <h3>Akun Sekolah &amp; Cadangan Data</h3>
            </div>
            <p className="text-sm text-wan-slate leading-relaxed">
              Seluruh data sekolah, TP, nilai siswa, dan arsip rapor tersimpan aman pada ruang data
              pribadi akun Anda di cloud.
            </p>
            <div className="mt-4 rounded-md bg-wan-mist border border-wan-line p-3.5 text-xs space-y-1.5 text-wan-slate">
              <div>
                <span className="font-semibold text-wan-ink">Pengguna Aktif:</span>{" "}
                <span>{session.full_name}</span>
              </div>
              <div>
                <span className="font-semibold text-wan-ink">Identitas Login:</span>{" "}
                <span className="font-mono text-[11px]">{session.username || session.email}</span>
              </div>
              <div>
                <span className="font-semibold text-wan-ink">Mata Pelajaran Aktif:</span>{" "}
                <span className="font-mono">{stats.subject_count}</span>
              </div>
            </div>
            {backupMsg && (
              <div className="mt-3 rounded-md bg-teal-50 border border-teal-200 px-3 py-2 text-xs text-teal-900">
                {backupMsg}
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 text-xs font-semibold transition-colors"
            >
              <HardDriveDownload className="w-4 h-4" />
              <span>Ekspor Backup Profil (.json)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
