import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  School,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import type { AcademicYear, ClassGroup, PageId, UserSession } from "../types";

interface LayoutProps {
  session: UserSession;
  adminMode: "teacher" | "admin";
  onSwitchMode?: (mode: "teacher" | "admin") => void;
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  academicYears: AcademicYear[];
  activeYearId: string;
  onYearChange: (yearId: string) => void;
  activeClass: ClassGroup | null;
  onRequestLogout: () => void;
  children: ReactNode;
}

const TEACHER_MENU_GROUPS: {
  group: string;
  items: { id: PageId; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    group: "UTAMA",
    items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    group: "PROFIL & MASTER",
    items: [
      { id: "school", label: "Profil Guru & Kelas", icon: School },
      { id: "academic_years", label: "Tahun Ajaran", icon: Calendar },
      { id: "students", label: "Data Siswa", icon: Users },
      { id: "subjects", label: "Mata Pelajaran", icon: BookOpen },
      { id: "cp_tp", label: "Tujuan Pembelajaran", icon: Sparkles },
    ],
  },
  {
    group: "PENILAIAN",
    items: [
      { id: "input_nilai", label: "Input Nilai", icon: ClipboardCheck },
      { id: "kokurikuler", label: "Kokurikuler SD", icon: Layers },
      { id: "ekstrakurikuler", label: "Ekstrakurikuler", icon: Award },
      { id: "kehadiran", label: "Kehadiran & Catatan", icon: GraduationCap },
    ],
  },
  {
    group: "RAPOR & ARSIP",
    items: [
      { id: "rapor_semester", label: "Rapor Semester", icon: FileText },
      { id: "rekap_nilai", label: "Rekap Nilai Kelas", icon: FileSpreadsheet },
      { id: "buku_induk", label: "Buku Induk", icon: FolderArchive },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: "Dashboard Rapor Guru SD",
  school: "Profil Guru, Sekolah & Kelas Aktif",
  academic_years: "Tahun Ajaran & Kunci Rapor",
  students: "Daftar Peserta Didik Kelas",
  subjects: "Mata Pelajaran Kurikulum Merdeka SD",
  cp_tp: "Tujuan Pembelajaran (TP) & Referensi CP",
  input_nilai: "Input Nilai Intrakurikuler",
  kokurikuler: "Kokurikuler SD (8 Dimensi Profil Lulusan)",
  ekstrakurikuler: "Nilai Ekstrakurikuler",
  kehadiran: "Kehadiran & Catatan Wali Kelas",
  rapor_semester: "Rapor Akhir Semester (SAS)",
  rekap_nilai: "Rekapitulasi & Peringkat Nilai Kelas",
  buku_induk: "Buku Induk Peserta Didik",
  admin_users: "Manajemen Akun Pengguna Web",
};

export function Layout({
  session,
  adminMode,
  onSwitchMode,
  activePage,
  onNavigate,
  academicYears,
  activeYearId,
  onYearChange,
  activeClass,
  onRequestLogout,
  children,
}: LayoutProps) {
  const isAdminPanel = session.role === "super_admin" && adminMode === "admin";

  return (
    <div className="min-h-screen flex bg-wan-mist text-wan-ink">
      {/* Sidebar */}
      <aside className="no-print w-64 bg-wan-ink text-slate-300 flex flex-col shrink-0 border-r border-slate-800/80">
        <div className="px-5 py-4 border-b border-white/10 flex items-center gap-3">
          <img
            src="/favicon.png"
            alt="WanDrone Logo"
            className="w-9 h-9 rounded-lg object-contain bg-wan-inkSoft p-1 border border-wan-teal/40 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-white text-base tracking-wide leading-tight truncate">
              E-RAPORT
            </h1>
            <p className="text-[11px] font-medium text-wan-teal tracking-wider truncate">
              By WanDrone APP · SD
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {isAdminPanel ? (
            <div>
              <div className="px-3 mb-1.5 text-[10px] font-bold tracking-wider text-amber-400">
                ADMINISTRATOR WEB
              </div>
              <div className="space-y-0.5">
                <button
                  onClick={() => onNavigate("admin_users")}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-medium bg-wan-inkSoft text-white border-l-2 border-wan-teal"
                >
                  <span className="flex items-center gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-wan-teal" />
                    <span>Manajemen Akun</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-wan-teal" />
                </button>
              </div>
            </div>
          ) : (
            TEACHER_MENU_GROUPS.map((grp) => (
              <div key={grp.group}>
                <div className="px-3 mb-1.5 text-[10px] font-bold tracking-wider text-slate-500">
                  {grp.group}
                </div>
                <div className="space-y-0.5">
                  {grp.items.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => onNavigate(item.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                          active
                            ? "bg-wan-inkSoft text-white border-l-2 border-wan-teal"
                            : "text-slate-300 hover:bg-wan-inkSoft/60 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`w-4 h-4 ${active ? "text-wan-teal" : "text-slate-400"}`}
                          />
                          <span>{item.label}</span>
                        </span>
                        {active && <ChevronRight className="w-3.5 h-3.5 text-wan-teal" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </nav>

        <div className="p-4 border-t border-white/10 bg-wan-inkSoft/50 text-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold text-white truncate">{session.full_name}</div>
              <div className="text-[11px] text-slate-400 font-mono truncate">
                {session.role === "super_admin"
                  ? isAdminPanel
                    ? "Mode: Super Admin"
                    : "Mode: Guru Kelas"
                  : `Guru SD${session.nip ? ` · ${session.nip}` : ""}`}
              </div>
            </div>
            <button
              onClick={onRequestLogout}
              title="Keluar dari akun"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
          {session.role === "super_admin" && onSwitchMode && (
            <button
              type="button"
              onClick={() => onSwitchMode(isAdminPanel ? "teacher" : "admin")}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-wan-teal/40 bg-wan-teal/10 hover:bg-wan-teal/20 text-wan-teal px-2.5 py-1.5 text-[11px] font-semibold transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{isAdminPanel ? "Beralih ke Mode Guru" : "Beralih ke Mode Admin"}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="no-print h-16 bg-white border-b border-wan-line px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-lg text-wan-ink leading-tight truncate">
              {PAGE_TITLES[activePage]}
            </h2>
            <div className="flex items-center gap-2 text-xs text-wan-slate truncate">
              <span className="truncate">{session.school_name}</span>
              <span>•</span>
              <span className="font-semibold text-wan-tealDeep">SD</span>
              {activeClass && !isAdminPanel && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center rounded bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-wan-tealDeep">
                    {activeClass.name} ({activeClass.grade_label} · Fase {activeClass.phase_code})
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isAdminPanel && (
              <select
                value={activeYearId}
                onChange={(e) => onYearChange(e.target.value)}
                aria-label="Pilih Tahun Ajaran"
                className="h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-medium text-wan-ink focus:outline-none focus:border-wan-tealDeep"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.year_label} - Sem {y.semester}
                    {y.is_active ? " (Aktif)" : ""}
                  </option>
                ))}
              </select>
            )}
            <span className="hidden md:inline-flex items-center h-9 rounded-lg bg-wan-mist border border-wan-line px-3 text-xs font-medium text-wan-slate">
              Rapor Akhir Semester
            </span>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-5 lg:p-6">
          <div className="w-full max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
