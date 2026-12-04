import type { ReactNode } from "react";
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Database,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  LogOut,
  School as SchoolIcon,
  Shield,
  Sparkles,
  Users,
} from "lucide-react";
import { isTauriRuntime } from "../api/supabaseClient";
import type { AcademicYear, PageId, PeriodType, UserSession } from "../types";

interface LayoutProps {
  session: UserSession;
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  academicYears: AcademicYear[];
  activeYearId: string;
  onChangeYear: (id: string) => void;
  periodType: PeriodType;
  onChangePeriod: (p: PeriodType) => void;
  onLogout?: () => void;
  children: ReactNode;
}

const NAV_GROUPS: {
  group: string;
  items: { id: PageId; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    group: "UTAMA",
    items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    group: "DATA MASTER",
    items: [
      { id: "school", label: "Data Sekolah", icon: SchoolIcon },
      { id: "academic_years", label: "Tahun Ajaran", icon: CalendarDays },
      { id: "students", label: "Siswa & Rombel", icon: Users },
      { id: "subjects", label: "Mata Pelajaran", icon: BookOpen },
      { id: "cp_tp", label: "TP Generator", icon: FileText },
      { id: "tp_tersimpan", label: "TP Tersimpan", icon: ListChecks },
    ],
  },
  {
    group: "PENILAIAN",
    items: [
      { id: "input_nilai", label: "Input Nilai", icon: FileSpreadsheet },
      { id: "kokurikuler", label: "Kokurikuler (P5)", icon: Sparkles },
      { id: "ekstrakurikuler", label: "Ekstrakurikuler", icon: Award },
      { id: "kehadiran", label: "Kehadiran & Catatan", icon: CheckSquare },
    ],
  },
  {
    group: "RAPOR & ARSIP",
    items: [
      { id: "rapor_tengah", label: "Rapor Tengah Semester", icon: FileText },
      { id: "rapor_semester", label: "Rapor Semester", icon: GraduationCap },
      { id: "buku_induk", label: "Buku Induk", icon: BookOpen },
      { id: "rekap_nilai", label: "Rekap Nilai", icon: FileSpreadsheet },
    ],
  },
  {
    group: "SISTEM",
    items: [{ id: "backup_lokal", label: "Backup & Log Lokal", icon: Database }],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: "Dashboard Manajemen",
  school: "Data Sekolah",
  academic_years: "Tahun Ajaran & Kunci Rapor",
  students: "Data Siswa, Guru & Rombel",
  subjects: "Mata Pelajaran",
  cp_tp: "TP Generator",
  tp_tersimpan: "TP Tersimpan",
  input_nilai: "Input Nilai Intrakurikuler",
  kokurikuler: "Kokurikuler / Projek P5",
  ekstrakurikuler: "Ekstrakurikuler",
  kehadiran: "Kehadiran & Catatan Wali Kelas",
  rapor_tengah: "Rapor Tengah Semester",
  rapor_semester: "Rapor Akhir Semester",
  buku_induk: "Buku Induk Siswa",
  rekap_nilai: "Rekap Nilai Kelas",
  backup_lokal: "Backup Database & Log Aktivitas Lokal",
  admin_users: "Admin — Manajemen Akun Pengguna",
};

export function Layout({
  session,
  activePage,
  onSelectPage,
  academicYears,
  activeYearId,
  onChangeYear,
  periodType,
  onChangePeriod,
  onLogout,
  children,
}: LayoutProps) {
  const isWeb = !isTauriRuntime();
  const navGroups = NAV_GROUPS.map((grp) => {
    if (grp.group === "SISTEM" && isWeb && session.role === "super_admin") {
      return {
        ...grp,
        items: [
          ...grp.items,
          { id: "admin_users" as PageId, label: "Manajemen Akun", icon: Shield },
        ],
      };
    }
    return grp;
  });
  return (
    <div className="h-screen overflow-hidden flex bg-wan-mist text-wan-slate font-sans print-root-unlock">
      <aside className="no-print w-64 shrink-0 h-full overflow-hidden bg-wan-ink text-wan-inkDark flex flex-col border-r border-white/10">
        <div className="px-4 py-4 border-b border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-wan-teal text-wan-ink flex items-center justify-center shrink-0 shadow-sm">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-base tracking-wide text-white truncate leading-tight">
              E-RAPORT
            </div>
            <div className="text-[11px] font-medium text-wan-teal truncate">
              By WanDrone APP · {session.education_level_code}
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5 sidebar-scroll">
          {navGroups.map((grp) => (
            <div key={grp.group}>
              <div className="px-3 mb-1.5 font-mono text-[10px] font-semibold tracking-widest text-wan-mutedDark/80">
                {grp.group}
              </div>
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onSelectPage(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors text-left ${
                        active
                          ? "bg-wan-teal text-wan-ink font-semibold shadow-sm"
                          : "text-wan-mutedDark hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3.5 border-t border-white/10 flex items-center justify-between text-[11px] text-wan-mutedDark">
          <span>WanDrone APP</span>
          <span className="font-mono text-wan-teal">v0.1</span>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden print-root-unlock">
        <header className="no-print h-16 bg-white border-b border-wan-line px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-xl font-bold text-wan-ink truncate">
              {PAGE_TITLES[activePage]}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <select
              value={activeYearId}
              onChange={(e) => onChangeYear(e.target.value)}
              className="rounded-md border border-wan-line bg-wan-mist px-2.5 py-1.5 text-xs font-medium text-wan-ink focus:border-wan-tealDeep focus:outline-none"
              title="Tahun Ajaran & Semester"
            >
              {academicYears.map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.year_label} - Sem {ay.semester}
                  {ay.is_active ? " (Aktif)" : ""}
                </option>
              ))}
            </select>

            <select
              value={periodType}
              onChange={(e) => onChangePeriod(e.target.value as PeriodType)}
              className="rounded-md border border-wan-line bg-wan-mist px-2.5 py-1.5 text-xs font-medium text-wan-ink focus:border-wan-tealDeep focus:outline-none"
              title="Periode Penilaian"
            >
              <option value="TENGAH_SEMESTER">Tengah Semester</option>
              <option value="AKHIR_SEMESTER">Akhir Semester</option>
            </select>

            <div className="text-xs text-wan-ink font-semibold px-2.5 py-1 rounded-md bg-wan-mist border border-wan-line">
              {session.school_name}
            </div>

            {isWeb && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 rounded-md border border-wan-line hover:bg-wan-mist px-2.5 py-1.5 text-xs font-medium text-wan-ink"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6 main-scroll print-root-unlock">{children}</main>
      </div>
    </div>
  );
}
