import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  DatabaseBackup,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Users,
} from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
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
  const [backupErr, setBackupErr] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [reloadTick, setReloadTick] = useState(0);

  const loadStats = useCallback(() => {
    if (!academicYearId) {
      setStats(null);
      setLoadErr(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadErr(null);
    api
      .getDashboardStats(academicYearId, "AKHIR_SEMESTER", activeClass?.id ?? null)
      .then((res) => {
        if (!cancelled) setStats(res);
      })
      .catch((e) => {
        if (!cancelled) {
          setStats(null);
          setLoadErr(e instanceof Error ? e.message : "Gagal memuat statistik dashboard.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [academicYearId, activeClass?.id, reloadTick]);

  useEffect(() => {
    return loadStats();
  }, [loadStats]);

  async function handleBackup() {
    setBackupMsg(null);
    setBackupErr(null);
    setBackingUp(true);
    try {
      const path = await api.exportSchoolBackupJson();
      if (path) {
        setBackupMsg(`Cadangan lengkap JSON berhasil diunduh: ${path}`);
      }
    } catch (e) {
      setBackupErr(e instanceof Error ? e.message : "Gagal mengunduh cadangan JSON.");
    } finally {
      setBackingUp(false);
    }
  }

  if (!academicYearId && !loading) {
    return (
      <EmptyStateBanner
        title="Belum Ada Tahun Ajaran Aktif"
        description="Buat paket Tahun Ajaran (Semester 1 & 2) terlebih dahulu agar dashboard, daftar siswa, dan penilaian dapat digunakan."
        actionLabel="Buka Tahun Ajaran"
        targetPage="academic_years"
        onNavigate={onNavigate}
      />
    );
  }

  if (loading) {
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

  if (loadErr || !stats) {
    return (
      <div className="space-y-3">
        <AlertBanner
          tone="error"
          message={loadErr || "Data statistik dashboard tidak tersedia."}
          onClose={() => setLoadErr(null)}
        />
        <button
          type="button"
          onClick={() => setReloadTick((x) => x + 1)}
          className="h-9 rounded-lg bg-[#0A0E16] hover:bg-[#1E293B] text-[#2DD4BF] px-4 text-xs font-bold"
        >
          Muat Ulang Dashboard
        </button>
      </div>
    );
  }

  const cards = [
    {
      label: "Penilaian Intrakurikuler",
      metric: stats.intrakurikuler,
      icon: ClipboardCheck,
      accent: "text-[#2DD4BF] bg-[#0A0E16] border-[#0A0E16]",
      cardBorder: "border border-[#D6DCE5] hover:border-[#0F766E]",
      bar: "bg-[#2DD4BF]",
      linkColor: "text-[#0F766E]",
      target: "input_nilai" as PageId,
    },
    {
      label: "Kokurikuler SD (8 Dimensi)",
      metric: stats.kokurikuler,
      icon: Layers,
      accent: "text-white bg-[#0F766E] border-[#0F766E]",
      cardBorder: "border border-[#D6DCE5] hover:border-[#0F766E]",
      bar: "bg-[#0F766E]",
      linkColor: "text-[#0F766E]",
      target: "kokurikuler" as PageId,
    },
    {
      label: "Nilai Ekstrakurikuler",
      metric: stats.ekstrakurikuler,
      icon: GraduationCap,
      accent: "text-white bg-amber-600 border-amber-700",
      cardBorder: "border border-[#D6DCE5] hover:border-[#0F766E]",
      bar: "bg-amber-500",
      linkColor: "text-[#0F766E]",
      target: "ekstrakurikuler" as PageId,
    },
    {
      label: "Kehadiran & Catatan Wali Kelas",
      metric: stats.kehadiran,
      icon: Users,
      accent: "text-white bg-emerald-600 border-emerald-700",
      cardBorder: "border border-[#D6DCE5] hover:border-[#0F766E]",
      bar: "bg-emerald-600",
      linkColor: "text-[#0F766E]",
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
          description="Anda sudah memiliki daftar siswa. Sekarang buka menu CP & TP untuk menyusun TP per mata pelajaran dari database CP resmi SD."
          actionLabel="Buka CP & TP"
          targetPage="cp_tp"
          onNavigate={onNavigate}
        />
      )}

      {/* Ringkasan Kelas Individu */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="bg-[#0A0E16] rounded-lg border border-[#232B38] p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-[#9FB0C4]">Kelas Aktif</div>
          <div className="font-display font-bold text-lg sm:text-xl text-[#E8EEF4] mt-1 truncate">
            {activeClass?.name ?? "-"}
          </div>
          <div className="text-[11px] font-bold text-[#2DD4BF] mt-0.5 truncate">
            {activeClass?.grade_label ?? "SD"} · Fase {activeClass?.phase_code ?? "-"}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-[#D6DCE5] hover:border-[#0F766E] transition-colors p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-[#3A4657]">Peserta Didik</div>
          <div className="font-display font-bold text-lg sm:text-xl text-[#0A0E16] mt-1">
            {stats.student_count} Siswa
          </div>
          <div className="text-[11px] font-medium text-[#0F766E] mt-0.5">Terdaftar semester aktif</div>
        </div>
        <div className="bg-white rounded-lg border border-[#D6DCE5] hover:border-[#0F766E] transition-colors p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-[#3A4657]">Mata Pelajaran</div>
          <div className="font-display font-bold text-lg sm:text-xl text-[#0A0E16] mt-1">
            {stats.subject_count} Pelajaran
          </div>
          <div className="text-[11px] font-medium text-[#0F766E] mt-0.5">Kurikulum Merdeka SD</div>
        </div>
        <div className="bg-white rounded-lg border border-[#D6DCE5] hover:border-[#0F766E] transition-colors p-3 sm:p-4">
          <div className="text-[11px] sm:text-xs font-semibold text-[#3A4657]">Tujuan Pembelajaran</div>
          <div className="font-display font-bold text-lg sm:text-xl text-[#0A0E16] mt-1">
            {stats.tp_count} TP
          </div>
          <div className="text-[11px] font-medium text-[#0F766E] mt-0.5">Siap untuk deskripsi</div>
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
                    style={{ width: `${Math.max(0, Math.min(100, c.metric.percent))}%` }}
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
        <div className="lg:col-span-2 bg-white rounded-lg border border-[#D6DCE5] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#D6DCE5] pb-2.5">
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
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 rounded-lg border border-[#D6DCE5] bg-wan-mist px-3.5 sm:px-4 py-3 hover:border-[#0F766E] transition-colors"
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
                    <div className="text-[11px] text-wan-slate mt-0.5 leading-relaxed">{step.description}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(step.target_page)}
                  className="shrink-0 w-full sm:w-auto h-9 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#2DD4BF] text-[#0A0E16] px-3.5 text-xs font-bold transition-colors"
                >
                  Kerjakan
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-[#D6DCE5] p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <h3 className="font-display font-bold text-base text-wan-ink">
              Siap Cetak &amp; Arsip Lokal
            </h3>
            <p className="text-xs text-wan-slate leading-relaxed">
              Seluruh nilai tersimpan otomatis secara cloud di Supabase dan terisolasi khusus untuk
              akun guru Anda. Anda juga dapat mengunduh cadangan JSON lengkap (profil, tahun ajaran,
              siswa, mata pelajaran, TP, kokurikuler, dan ekstrakurikuler) kapan saja.
            </p>
            {backupMsg && (
              <div className="rounded bg-[#CCFBF1] border border-[#2DD4BF] px-3 py-2 text-[11px] text-[#0A0E16]">
                {backupMsg}
              </div>
            )}
            {backupErr && (
              <div className="rounded bg-rose-50 border border-rose-300 px-3 py-2 text-[11px] text-rose-800">
                {backupErr}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("rapor_semester")}
              className="w-full h-9 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] active:bg-[#1FA896] text-[#0A0E16] text-xs font-bold transition-colors"
            >
              Buka Pratinjau &amp; Cetak Rapor →
            </button>
            <button
              type="button"
              disabled={backingUp}
              onClick={handleBackup}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg border border-[#0A0E16] bg-white hover:bg-[#D6DCE5] text-xs font-semibold text-[#0A0E16] transition-colors disabled:opacity-50"
            >
              {backingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <DatabaseBackup className="w-4 h-4" />}
              <span>{backingUp ? "Menyiapkan Cadangan..." : "Unduh Cadangan JSON"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
