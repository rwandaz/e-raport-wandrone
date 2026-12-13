import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Eye,
  Globe,
  GraduationCap,
  Laptop,
  RefreshCw,
  School,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { PageHeaderCard } from "../components/PageHeaderCard";
import type { AdminBreakdownItem, AdminTrafficDay, AdminUsageStats, UserSession } from "../types";
import { formatDateId, formatDateShortId } from "../utils/dateFormat";
import { formatRoleLabel, isSuperAdminRole, roleBadgeClass } from "../utils/featureFlags";

const PAGE_LABELS: Record<string, string> = {
  login: "Halaman Masuk / Daftar",
  dashboard: "Dashboard Guru",
  school: "Profil Guru & Sekolah",
  academic_years: "Tahun Ajaran",
  students: "Data Siswa",
  subjects: "Mata Pelajaran",
  cp_tp: "CP & TP",
  input_nilai: "Input Nilai",
  kokurikuler: "Kokurikuler SD",
  ekstrakurikuler: "Ekstrakurikuler",
  kehadiran: "Kehadiran & Catatan",
  rapor_semester: "Rapor Semester",
  rekap_nilai: "Rekap Nilai Kelas",
  buku_induk: "Buku Induk",
  pusat_download: "Pusat Download",
  erapor_live_sync: "Sinkronisasi Live E-Raport",
  erapor_export: "Export Manual E-Raport",
  account_settings: "Pengaturan Akun",
  admin_mode_select: "Pilihan Mode Admin / Guru",
  admin_stats: "Statistik Pengunjung (Admin)",
  admin_users: "Manajemen Akun (Admin)",
  admin_features: "Manajemen Fitur (Super Admin)",
  admin_maintenance: "Pemeliharaan (Super Admin)",
  admin_backup: "Backup & Restore (Super Admin)",
};

function formatNumber(n: number): string {
  return new Intl.NumberFormat("id-ID").format(Math.max(0, Math.round(n || 0)));
}

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const timePart = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${formatDateId(iso)} · ${timePart} WIB`;
}

function formatShortAxisDate(yyyyMmDd: string): string {
  const parts = yyyyMmDd.split("-");
  if (parts.length !== 3) return yyyyMmDd;
  return `${parts[2]}/${parts[1]}`;
}

type ChartMetric = "visitors" | "views" | "users";

function BreakdownBars({
  title,
  items,
  emptyText,
  barColor = "bg-[#0F766E]",
}: {
  title: string;
  items: AdminBreakdownItem[];
  emptyText: string;
  barColor?: string;
}) {
  const total = items.reduce((acc, it) => acc + it.count, 0);
  return (
    <div className="space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-wider text-wan-slate">{title}</div>
      {items.length === 0 || total === 0 ? (
        <div className="text-xs text-slate-400 italic py-1">{emptyText}</div>
      ) : (
        <div className="space-y-1.5">
          {items.map((item) => {
            const pct = Math.round((item.count / total) * 100);
            return (
              <div key={item.label} className="space-y-0.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-wan-ink truncate">{item.label}</span>
                  <span className="font-mono text-[11px] text-wan-slate shrink-0">
                    {formatNumber(item.count)} ({pct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AdminStatsPage({ session }: { session: UserSession }) {
  const isSuperAdmin = isSuperAdminRole(session.role);
  const [days, setDays] = useState<7 | 14 | 30 | 90>(30);
  const [chartMetric, setChartMetric] = useState<ChartMetric>("visitors");
  const [hoveredDay, setHoveredDay] = useState<AdminTrafficDay | null>(null);
  const [stats, setStats] = useState<AdminUsageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadStats = useCallback(async (rangeDays: number) => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const data = await api.adminGetUsageStats(rangeDays);
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setStats(data);
      const lastDay = data.visitors.daily_traffic[data.visitors.daily_traffic.length - 1] ?? null;
      setHoveredDay(lastDay);
    } catch (e) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setErr(e instanceof Error ? e.message : "Gagal memuat statistik admin.");
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadStats(days);
  }, [days, loadStats]);

  const chartSeries = useMemo(() => {
    const rows = stats?.visitors.daily_traffic ?? [];
    return rows.map((row) => {
      if (chartMetric === "views") {
        return {
          row,
          primary: row.page_views,
          secondary: row.auth_visits,
          primaryLabel: "Halaman Dibuka",
          secondaryLabel: "Sesi Login",
        };
      }
      if (chartMetric === "users") {
        return {
          row,
          primary: row.active_users,
          secondary: row.new_signups,
          primaryLabel: "Pengguna Login Aktif",
          secondaryLabel: "Pendaftar Baru",
        };
      }
      return {
        row,
        primary: row.unique_visitors,
        secondary: row.visits,
        primaryLabel: "Pengunjung Unik",
        secondaryLabel: "Total Sesi",
      };
    });
  }, [stats, chartMetric]);

  const maxChartVal = useMemo(() => {
    let max = 1;
    for (const item of chartSeries) {
      if (item.primary > max) max = item.primary;
      if (item.secondary > max) max = item.secondary;
    }
    return max;
  }, [chartSeries]);

  const activeDaySummary = useMemo(() => {
    if (!hoveredDay) return null;
    return chartSeries.find((c) => c.row.date === hoveredDay.date) ?? null;
  }, [hoveredDay, chartSeries]);

  const topPagesMax = useMemo(() => {
    const pages = stats?.visitors.top_pages ?? [];
    return Math.max(1, ...pages.map((p) => p.views));
  }, [stats]);

  const v = stats?.visitors;
  const u = stats?.users_summary;
  const p = stats?.platform_usage;

  const totalSessionsInPeriod = (v?.period_auth_sessions ?? 0) + (v?.period_guest_sessions ?? 0);
  const authPct =
    totalSessionsInPeriod > 0
      ? Math.round(((v?.period_auth_sessions ?? 0) / totalSessionsInPeriod) * 100)
      : 0;
  const guestPct = totalSessionsInPeriod > 0 ? 100 - authPct : 0;

  return (
    <div className="space-y-4 w-full">
      <PageHeaderCard
        tone="dark"
        title="Statistik Pengunjung & Pengguna Aplikasi"
        subtitle={
          isSuperAdmin
            ? "Pantau trafik pengunjung web (halaman login hingga menu aktif), pengguna aktif, pertumbuhan pendaftaran, serta adopsi data sekolah secara real-time."
            : "Pantau trafik pengunjung web, pengguna Guru aktif, pertumbuhan akun Guru, dan ringkasan pemakaian aplikasi."
        }
        icon={<BarChart3 className="w-5 h-5 text-[#2DD4BF]" />}
        badges={
          stats ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#161F2E] border border-[#232B38] px-2.5 py-0.5 text-[11px] font-semibold text-[#2DD4BF]">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {formatNumber(v?.online_visitors_15m ?? 0)} Online (15m)
            </span>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#232B38] bg-[#111827] p-0.5 text-xs">
              {([7, 14, 30, 90] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDays(opt)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    days === opt
                      ? "bg-[#2DD4BF] text-[#0A0E16]"
                      : "text-[#CBD5E1] hover:text-white"
                  }`}
                >
                  {opt}H
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadStats(days)}
              className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-[#2DD4BF]/50 bg-[#132229] hover:bg-[#2DD4BF] text-[#2DD4BF] hover:text-[#0A0E16] px-3 text-xs font-bold transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Muat Ulang</span>
            </button>
          </div>
        }
      />

      <ActionLoadingBar
        active={loading}
        label="Menghitung statistik pengunjung dan pengguna aplikasi..."
        tone="dark"
      />

      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {stats?.edge_function_outdated && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950 leading-relaxed">
          Edge Function <code>admin-users</code> di Supabase belum diperbarui ke versi statistik. Saat ini ditampilkan ringkasan akun dari daftar pengguna; deploy ulang <code>supabase/functions/admin-users/index.ts</code> dan jalankan migrasi SQL <code>025_app_visitor_and_usage_stats.sql</code> agar statistik pengunjung &amp; pemakaian sekolah tampil lengkap.
        </div>
      )}

      {stats && !stats.edge_function_outdated && !stats.visitor_tracking_ready && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950 leading-relaxed">
          Tabel pelacakan pengunjung belum aktif di database Supabase. Jalankan file migrasi{" "}
          <code>supabase/migrations/025_app_visitor_and_usage_stats.sql</code> melalui SQL Editor Supabase agar statistik pengunjung real-time mulai tercatat.
        </div>
      )}

      {/* Bagian 1: Statistik Pengunjung Web */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-wan-slate">
            <Globe className="w-4 h-4 text-[#0F766E]" />
            <span>Statistik Pengunjung Web</span>
          </div>
          {stats?.generated_at && (
            <span className="text-[11px] text-wan-slate">
              Diperbarui: {formatDateTimeId(stats.generated_at)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="bg-[#0A0E16] rounded-lg border border-[#232B38] p-4 text-[#E8EEF4]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#9FB0C4]">Online Sekarang (15 Menit)</span>
              <span className="w-8 h-8 rounded-lg bg-[#161F2E] border border-[#232B38] text-[#2DD4BF] flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-white mt-2">
              {formatNumber(v?.online_visitors_15m ?? 0)}{" "}
              <span className="text-sm font-medium text-[#9FB0C4]">Pengunjung</span>
            </div>
            <div className="text-[11px] text-[#2DD4BF] font-semibold mt-1">
              {formatNumber(v?.online_users_15m ?? 0)} akun login sedang aktif
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#D6DCE5] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wan-slate">Pengunjung Hari Ini</span>
              <span className="w-8 h-8 rounded-lg bg-[#CCFBF1] text-[#0F766E] flex items-center justify-center">
                <Eye className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-wan-ink mt-2">
              {formatNumber(v?.today_unique_visitors ?? 0)}{" "}
              <span className="text-sm font-medium text-wan-slate">Unik</span>
            </div>
            <div className="text-[11px] text-wan-slate mt-1">
              {formatNumber(v?.today_visits ?? 0)} sesi · {formatNumber(v?.today_page_views ?? 0)} halaman dibuka
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#D6DCE5] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wan-slate">
                Pengunjung ({days} Hari Terakhir)
              </span>
              <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-wan-ink mt-2">
              {formatNumber(v?.period_unique_visitors ?? 0)}{" "}
              <span className="text-sm font-medium text-wan-slate">Unik</span>
            </div>
            <div className="text-[11px] text-wan-slate mt-1">
              <span className="text-[#0F766E] font-semibold">
                {formatNumber(v?.period_new_visitors ?? 0)} baru
              </span>{" "}
              · {formatNumber(v?.period_returning_visitors ?? 0)} kembali ·{" "}
              {formatNumber(v?.period_visits ?? 0)} sesi
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#D6DCE5] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wan-slate">Total Sepanjang Waktu</span>
              <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-wan-ink mt-2">
              {formatNumber(v?.total_visits_all_time ?? 0)}{" "}
              <span className="text-sm font-medium text-wan-slate">Kunjungan</span>
            </div>
            <div className="text-[11px] text-wan-slate mt-1">
              {formatNumber(v?.total_unique_visitors_all_time ?? 0)} pengunjung unik ·{" "}
              {formatNumber(v?.total_page_views_all_time ?? 0)} tayangan
            </div>
          </div>
        </div>
      </div>

      {/* Grafik Tren Harian */}
      <div className="bg-white rounded-lg border border-[#D6DCE5] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9F0] pb-3">
          <div>
            <h4 className="font-display font-bold text-sm sm:text-base text-wan-ink">
              Grafik Tren Harian ({days} Hari Terakhir)
            </h4>
            <p className="text-xs text-wan-slate">
              Arahkan kursor atau ketuk batang tanggal untuk melihat rincian harian (zona waktu WIB).
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-wan-line bg-wan-mist p-0.5 text-xs">
            {(
              [
                { id: "visitors", label: "Pengunjung & Sesi" },
                { id: "views", label: "Halaman Dibuka" },
                { id: "users", label: "Pengguna & Daftar" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChartMetric(tab.id)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  chartMetric === tab.id
                    ? "bg-[#0A0E16] text-[#2DD4BF]"
                    : "text-wan-slate hover:text-wan-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activeDaySummary && (
          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-wan-ink">
              {formatDateId(activeDaySummary.row.date)} ({formatShortAxisDate(activeDaySummary.row.date)})
            </div>
            <div className="flex flex-wrap items-center gap-3 text-wan-slate">
              <span>
                Pengunjung Unik:{" "}
                <strong className="text-wan-ink">
                  {formatNumber(activeDaySummary.row.unique_visitors)}
                </strong>
              </span>
              <span>
                Sesi:{" "}
                <strong className="text-wan-ink">{formatNumber(activeDaySummary.row.visits)}</strong>
              </span>
              <span>
                Halaman:{" "}
                <strong className="text-wan-ink">
                  {formatNumber(activeDaySummary.row.page_views)}
                </strong>
              </span>
              <span>
                Login Aktif:{" "}
                <strong className="text-[#0F766E]">
                  {formatNumber(activeDaySummary.row.active_users)}
                </strong>
              </span>
              <span>
                Daftar Baru:{" "}
                <strong className="text-indigo-700">
                  {formatNumber(activeDaySummary.row.new_signups)}
                </strong>
              </span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto pb-1">
          <div
            className="h-44 flex items-end gap-1 min-w-[460px] pt-3 px-1 border-b border-slate-200"
            role="img"
            aria-label="Grafik statistik pengunjung harian"
          >
            {chartSeries.map(({ row, primary, secondary }, idx) => {
              const primaryH = primary > 0 ? Math.max(6, Math.round((primary / maxChartVal) * 100)) : 2;
              const secondaryH =
                secondary > 0 ? Math.max(6, Math.round((secondary / maxChartVal) * 100)) : 2;
              const isSelected = hoveredDay?.date === row.date;
              const showLabel =
                days <= 14 ||
                idx === 0 ||
                idx === chartSeries.length - 1 ||
                idx % (days <= 30 ? 5 : 15) === 0;

              return (
                <button
                  key={row.date}
                  type="button"
                  onMouseEnter={() => setHoveredDay(row)}
                  onFocus={() => setHoveredDay(row)}
                  onClick={() => setHoveredDay(row)}
                  className={`flex-1 min-w-[10px] h-full flex flex-col justify-end items-center gap-1 rounded-t px-0.5 transition-colors ${
                    isSelected ? "bg-[#CCFBF1]/50" : "hover:bg-slate-100"
                  }`}
                  title={`${formatDateShortId(row.date)}: ${primary} / ${secondary}`}
                >
                  <div className="w-full flex-1 flex items-end justify-center gap-0.5">
                    <div
                      className={`w-1/2 max-w-[12px] rounded-t transition-all ${
                        chartMetric === "users" ? "bg-[#0F766E]" : "bg-[#2DD4BF]"
                      }`}
                      style={{ height: `${primaryH}%` }}
                    />
                    <div
                      className={`w-1/2 max-w-[12px] rounded-t transition-all ${
                        chartMetric === "users" ? "bg-indigo-500" : "bg-[#0A0E16]"
                      }`}
                      style={{ height: `${secondaryH}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-slate-500 h-3 leading-none whitespace-nowrap">
                    {showLabel ? formatShortAxisDate(row.date) : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-wan-slate">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-2.5 h-2.5 rounded-sm ${
                chartMetric === "users" ? "bg-[#0F766E]" : "bg-[#2DD4BF]"
              }`}
            />
            {chartSeries[0]?.primaryLabel ?? "Utama"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-2.5 h-2.5 rounded-sm ${
                chartMetric === "users" ? "bg-indigo-500" : "bg-[#0A0E16]"
              }`}
            />
            {chartSeries[0]?.secondaryLabel ?? "Pembanding"}
          </span>
        </div>
      </div>

      {/* Bagian 2: Statistik Pengguna & Adopsi Aplikasi */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-wan-slate px-0.5">
          <Users className="w-4 h-4 text-[#0F766E]" />
          <span>Statistik Pengguna &amp; Adopsi Aplikasi</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="bg-white rounded-lg border border-[#D6DCE5] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wan-slate">
                {isSuperAdmin ? "Total Akun Terdaftar" : "Total Akun Guru"}
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-wan-ink mt-2">
              {formatNumber(u?.total_accounts ?? 0)}{" "}
              <span className="text-sm font-medium text-wan-slate">Akun</span>
            </div>
            <div className="text-[11px] text-wan-slate mt-1">
              <span className="text-emerald-700 font-semibold">
                {formatNumber(u?.active_accounts ?? 0)} aktif
              </span>{" "}
              · {formatNumber(u?.inactive_accounts ?? 0)} non-aktif ·{" "}
              <span className="text-[#0F766E] font-semibold">+{formatNumber(u?.new_30d ?? 0)} (30H)</span>
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#D6DCE5] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wan-slate">Pengguna Aktif Login</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <UserCheck className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-wan-ink mt-2">
              {formatNumber(u?.logged_in_7d ?? 0)}{" "}
              <span className="text-sm font-medium text-wan-slate">/ 7 Hari</span>
            </div>
            <div className="text-[11px] text-wan-slate mt-1">
              Hari ini: <strong>{formatNumber(u?.logged_in_today ?? 0)}</strong> · 30H:{" "}
              <strong>{formatNumber(u?.logged_in_30d ?? 0)}</strong> · Belum login:{" "}
              <strong>{formatNumber(u?.never_logged_in ?? 0)}</strong>
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#D6DCE5] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wan-slate">Sekolah &amp; Peserta Didik</span>
              <span className="w-8 h-8 rounded-lg bg-[#CCFBF1] text-[#0F766E] flex items-center justify-center">
                <School className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-wan-ink mt-2">
              {formatNumber(p?.total_schools ?? 0)}{" "}
              <span className="text-sm font-medium text-wan-slate">Sekolah</span>
            </div>
            <div className="text-[11px] text-wan-slate mt-1">
              {formatNumber(p?.total_students ?? 0)} siswa ·{" "}
              {formatNumber(p?.total_enrollments ?? 0)} keanggotaan kelas
            </div>
          </div>

          <div className="bg-white rounded-lg border border-[#D6DCE5] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-wan-slate">Produktivitas Rapor</span>
              <span className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                <GraduationCap className="w-4 h-4" />
              </span>
            </div>
            <div className="font-display font-bold text-2xl text-wan-ink mt-2">
              {formatNumber(p?.total_summaries ?? 0)}{" "}
              <span className="text-sm font-medium text-wan-slate">Nilai Akhir</span>
            </div>
            <div className="text-[11px] text-wan-slate mt-1">
              {formatNumber(p?.total_assessments ?? 0)} asesmen ·{" "}
              {formatNumber(p?.finalized_snapshots ?? 0)}/{formatNumber(p?.total_snapshots ?? 0)} rapor final
            </div>
          </div>
        </div>
      </div>

      {/* Analitik Rinci: Menu Populer & Perangkat/Platform */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <div className="lg:col-span-2 bg-white rounded-lg border border-[#D6DCE5] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E5E9F0] pb-2.5">
            <div>
              <h4 className="font-display font-bold text-sm text-wan-ink">
                Menu &amp; Halaman Paling Sering Dikunjungi ({days} Hari)
              </h4>
              <p className="text-[11px] text-wan-slate">
                Menunjukkan halaman mana yang paling aktif dibuka oleh tamu maupun pengguna login.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-[#0F766E]">
              {formatNumber(v?.period_page_views ?? 0)} tayangan
            </span>
          </div>

          {(v?.top_pages ?? []).length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Belum ada data kunjungan halaman pada periode ini.
            </div>
          ) : (
            <div className="space-y-2.5">
              {(v?.top_pages ?? []).map((pg, idx) => {
                const pct = Math.round((pg.views / topPagesMax) * 100);
                return (
                  <div key={pg.page_id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded bg-slate-100 text-[10px] font-bold text-slate-700 inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-wan-ink truncate">
                          {PAGE_LABELS[pg.page_id] || pg.page_id}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-wan-slate shrink-0">
                        <strong className="text-wan-ink">{formatNumber(pg.views)}</strong>{" "}
                        <span className="text-slate-400">
                          ({formatNumber(pg.auth_views)} login · {formatNumber(pg.anon_views)} tamu)
                        </span>
                      </div>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0F766E]"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg border border-[#D6DCE5] p-4 space-y-4">
          <div className="border-b border-[#E5E9F0] pb-2.5 flex items-center justify-between">
            <h4 className="font-display font-bold text-sm text-wan-ink">
              Perangkat, Sesi &amp; Peran
            </h4>
            <div className="flex items-center gap-1 text-wan-slate">
              <Laptop className="w-3.5 h-3.5" />
              <Smartphone className="w-3.5 h-3.5" />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-wan-slate">
              Status Sesi Pengunjung ({days}H)
            </div>
            {totalSessionsInPeriod === 0 ? (
              <div className="text-xs text-slate-400 italic">Belum ada sesi tercatat.</div>
            ) : (
              <>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                  <div
                    className="h-full bg-[#0F766E]"
                    style={{ width: `${authPct}%` }}
                    title={`Login: ${authPct}%`}
                  />
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${guestPct}%` }}
                    title={`Tamu / Belum Login: ${guestPct}%`}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-wan-slate">
                  <span>
                    Login: <strong className="text-[#0F766E]">{formatNumber(v?.period_auth_sessions ?? 0)} ({authPct}%)</strong>
                  </span>
                  <span>
                    Tamu: <strong className="text-amber-700">{formatNumber(v?.period_guest_sessions ?? 0)} ({guestPct}%)</strong>
                  </span>
                </div>
              </>
            )}
          </div>

          <BreakdownBars
            title="Perangkat"
            items={v?.device_breakdown ?? []}
            emptyText="Belum ada data perangkat."
            barColor="bg-[#0F766E]"
          />

          <BreakdownBars
            title="Browser"
            items={v?.browser_breakdown ?? []}
            emptyText="Belum ada data browser."
            barColor="bg-[#0A0E16]"
          />

          <BreakdownBars
            title="Sistem Operasi"
            items={v?.os_breakdown ?? []}
            emptyText="Belum ada data OS."
            barColor="bg-indigo-600"
          />

          <BreakdownBars
            title="Sumber Kunjungan (Referrer)"
            items={v?.referrer_breakdown ?? []}
            emptyText="Belum ada data sumber."
            barColor="bg-amber-500"
          />

          <div className="pt-2 border-t border-[#E5E9F0] space-y-1.5 text-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-wan-slate">
              Ringkasan Peran &amp; Fitur
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                Guru: {formatNumber(u?.guru_count ?? 0)}
              </span>
              {isSuperAdmin && (
                <>
                  <span className="rounded bg-indigo-100 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-900">
                    Admin: {formatNumber(u?.admin_count ?? 0)}
                  </span>
                  <span className="rounded bg-[#0A0E16] px-2 py-0.5 text-[11px] font-semibold text-[#2DD4BF]">
                    Super Admin: {formatNumber(u?.super_admin_count ?? 0)}
                  </span>
                </>
              )}
              <span className="rounded bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 text-[11px] font-semibold text-[#0F766E] inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Live Sync: {formatNumber(u?.live_sync_enabled_count ?? 0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bagian 3: Pengguna Aktif Terbaru & Pendaftaran Terbaru */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <div className="bg-white rounded-lg border border-[#D6DCE5] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E9F0] bg-wan-mist flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-wan-ink">
              <UserCheck className="w-4 h-4 text-[#0F766E]" />
              <span>Aktivitas Pengguna Terbaru</span>
            </div>
            <span className="text-[11px] text-wan-slate">
              {(stats?.recent_active_users ?? []).length} akun terakhir aktif
            </span>
          </div>

          {(stats?.recent_active_users ?? []).length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              Belum ada riwayat aktivitas pengguna.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {(stats?.recent_active_users ?? []).map((item) => (
                <div
                  key={`active-${item.id}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-wan-ink truncate">{item.full_name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${roleBadgeClass(
                          item.role
                        )}`}
                      >
                        {formatRoleLabel(item.role, "Guru")}
                      </span>
                    </div>
                    <div className="text-[11px] text-wan-slate truncate mt-0.5">
                      {item.school_name} · {item.username ? `@${item.username}` : item.email}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-semibold text-[#0F766E]">
                      {formatDateTimeId(item.last_activity_at)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {item.period_visits > 0
                        ? `${formatNumber(item.period_visits)} sesi · ${formatNumber(item.period_page_views)} hal`
                        : "Dari login terakhir"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg border border-[#D6DCE5] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E9F0] bg-wan-mist flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-wan-ink">
              <UserPlus className="w-4 h-4 text-indigo-600" />
              <span>Pendaftaran Akun Terbaru</span>
            </div>
            <span className="text-[11px] text-wan-slate">
              Hari ini: <strong>{formatNumber(u?.new_today ?? 0)}</strong> · 7H:{" "}
              <strong>{formatNumber(u?.new_7d ?? 0)}</strong>
            </span>
          </div>

          {(stats?.recent_signups ?? []).length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              Belum ada data pendaftaran akun.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {(stats?.recent_signups ?? []).map((item) => (
                <div
                  key={`signup-${item.id}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-wan-ink truncate">{item.full_name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          item.is_active
                            ? "bg-emerald-100 text-emerald-900 border border-emerald-200"
                            : "bg-rose-100 text-rose-900 border border-rose-200"
                        }`}
                      >
                        {item.is_active ? "Aktif" : "Non-aktif"}
                      </span>
                    </div>
                    <div className="text-[11px] text-wan-slate truncate mt-0.5">
                      {item.school_name} · {item.username ? `@${item.username}` : item.email}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-semibold text-wan-ink">
                      {formatDateId(item.created_at)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {formatRoleLabel(item.role, "Guru")}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
