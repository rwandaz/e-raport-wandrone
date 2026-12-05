import { useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderArchive,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  School,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { AcademicYear, ClassGroup, PageId, UserSession } from "../types";
import { HelpGuideModal } from "./HelpGuideModal";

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
  special?: boolean;
  tone: {
    label: string;
    activeBtn: string;
    hoverBtn: string;
    iconIdle: string;
    badgeIdle: string;
  };
  items: { id: PageId; label: string; icon: typeof LayoutDashboard; badge?: string }[];
}[] = [
  {
    group: "UTAMA",
    tone: {
      label: "text-sky-700",
      activeBtn: "bg-sky-600 text-white font-semibold shadow-sm",
      hoverBtn: "font-medium text-slate-800 hover:bg-sky-100 hover:text-sky-900",
      iconIdle: "text-sky-600",
      badgeIdle: "bg-sky-100 text-sky-900 border border-sky-300",
    },
    items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    group: "PROFIL & MASTER",
    tone: {
      label: "text-indigo-700",
      activeBtn: "bg-indigo-600 text-white font-semibold shadow-sm",
      hoverBtn: "font-medium text-slate-800 hover:bg-indigo-100 hover:text-indigo-900",
      iconIdle: "text-indigo-600",
      badgeIdle: "bg-indigo-100 text-indigo-900 border border-indigo-300",
    },
    items: [
      { id: "school", label: "Profil Guru & Kelas", icon: School },
      { id: "academic_years", label: "Tahun Ajaran", icon: Calendar },
      { id: "students", label: "Data Siswa", icon: Users },
      { id: "subjects", label: "Mata Pelajaran", icon: BookOpen },
      { id: "cp_tp", label: "CP & TP", icon: Sparkles },
    ],
  },
  {
    group: "PENILAIAN",
    tone: {
      label: "text-emerald-700",
      activeBtn: "bg-emerald-600 text-white font-semibold shadow-sm",
      hoverBtn: "font-medium text-slate-800 hover:bg-emerald-100 hover:text-emerald-900",
      iconIdle: "text-emerald-600",
      badgeIdle: "bg-emerald-100 text-emerald-900 border border-emerald-300",
    },
    items: [
      { id: "input_nilai", label: "Input Nilai", icon: ClipboardCheck },
      { id: "kokurikuler", label: "Kokurikuler SD", icon: Layers },
      { id: "ekstrakurikuler", label: "Ekstrakurikuler", icon: Award },
      { id: "kehadiran", label: "Kehadiran & Catatan", icon: GraduationCap },
    ],
  },
  {
    group: "RAPOR & ARSIP",
    tone: {
      label: "text-violet-700",
      activeBtn: "bg-violet-600 text-white font-semibold shadow-sm",
      hoverBtn: "font-medium text-slate-800 hover:bg-violet-100 hover:text-violet-900",
      iconIdle: "text-violet-600",
      badgeIdle: "bg-violet-100 text-violet-900 border border-violet-300",
    },
    items: [
      { id: "rapor_semester", label: "Rapor Semester", icon: FileText },
      { id: "rekap_nilai", label: "Rekap Nilai Kelas", icon: FileSpreadsheet },
      { id: "buku_induk", label: "Buku Induk", icon: FolderArchive },
    ],
  },
  {
    group: "INTEGRASI DAPODIK",
    special: true,
    tone: {
      label: "text-amber-800",
      activeBtn: "bg-amber-600 text-white font-bold shadow-sm",
      hoverBtn: "bg-amber-100 border-2 border-amber-500 text-amber-950 hover:bg-amber-200 font-semibold",
      iconIdle: "text-amber-700",
      badgeIdle: "bg-amber-200 text-amber-950 border border-amber-400",
    },
    items: [
      {
        id: "erapor_export",
        label: "E-Raport SD Dapodik",
        icon: FileUp,
      },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: "Dashboard Rapor Guru SD",
  school: "Profil Guru, Sekolah & Kelas Aktif",
  academic_years: "Tahun Ajaran & Kunci Rapor",
  students: "Daftar Peserta Didik Kelas",
  subjects: "Mata Pelajaran Kurikulum Merdeka SD",
  cp_tp: "CP & TP (Satu Arah)",
  input_nilai: "Input Nilai Intrakurikuler",
  kokurikuler: "Kokurikuler SD (8 Dimensi Profil Lulusan)",
  ekstrakurikuler: "Nilai Ekstrakurikuler",
  kehadiran: "Kehadiran & Catatan Wali Kelas",
  rapor_semester: "Rapor Akhir Semester (SAS)",
  rekap_nilai: "Rekapitulasi & Peringkat Nilai Kelas",
  buku_induk: "Buku Induk Peserta Didik",
  erapor_export: "E-Raport SD Dapodik (Ekspor Siap Upload)",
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
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const isAdminPanel = session.role === "super_admin" && adminMode === "admin";

  function handleSelectPage(page: PageId) {
    onNavigate(page);
    setMobileMenuOpen(false);
  }

  const sidebarContent = (
    <div className="w-60 h-full flex flex-col bg-[#FFFFFF] text-slate-800 border-r-2 border-sky-200">
      <div className="px-4 py-3 bg-[#0284C7] border-b-2 border-[#0369A1] flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/favicon.png"
            alt="Logo E-RAPORT"
            className="w-8 h-8 rounded-lg object-cover shrink-0 border-2 border-white"
          />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-white text-sm tracking-tight leading-tight truncate">
              E-RAPORT
            </h1>
            <p className="text-[10px] font-bold text-sky-100 tracking-wide truncate">
              WanDrone APP · SD
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 rounded bg-sky-700 text-white hover:bg-sky-800"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto sidebar-scroll px-2.5 py-3 space-y-4 bg-[#F8FAFC]">
        {isAdminPanel ? (
          <div>
            <div className="px-2.5 mb-1 text-[10px] font-bold tracking-wider text-rose-700">
              ADMINISTRATOR WEB
            </div>
            <button
              type="button"
              onClick={() => handleSelectPage("admin_users")}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white shadow-sm"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-white" />
                <span>Manajemen Akun</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-rose-100" />
            </button>
          </div>
        ) : (
          TEACHER_MENU_GROUPS.map((grp) => (
            <div
              key={grp.group}
              className={grp.special ? "pt-3 border-t-2 border-amber-400" : undefined}
            >
              <div
                className={`px-2.5 mb-1.5 text-[10px] font-bold tracking-wider ${grp.tone.label}`}
              >
                {grp.group}
              </div>
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectPage(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors ${
                        active ? grp.tone.activeBtn : grp.tone.hoverBtn
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? "text-white" : grp.tone.iconIdle
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge ? (
                        <span
                          className={`ml-1.5 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
                            active ? "bg-slate-900 text-white" : grp.tone.badgeIdle
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : (
                        active && <ChevronRight className="w-3.5 h-3.5 text-white shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      <div className="p-3 border-t-2 border-indigo-200 bg-indigo-100 text-xs space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-slate-900 truncate">{session.full_name}</div>
            <div className="text-[10px] text-indigo-800 font-mono truncate">
              {session.role === "super_admin"
                ? isAdminPanel
                  ? "Mode: Super Admin"
                  : "Mode: Guru Kelas"
                : `Guru SD${session.nip ? ` · ${session.nip}` : ""}`}
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestLogout}
            title="Keluar dari akun"
            className="p-1.5 rounded bg-white border border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
        {session.role === "super_admin" && onSwitchMode && (
          <button
            type="button"
            onClick={() => {
              onSwitchMode(isAdminPanel ? "teacher" : "admin");
              setMobileMenuOpen(false);
            }}
            className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-400 bg-indigo-600 hover:bg-indigo-700 text-white px-2 text-[11px] font-semibold transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{isAdminPanel ? "Beralih ke Mode Guru" : "Beralih ke Mode Admin"}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-screen overflow-hidden flex bg-[#EEF2FF] text-wan-ink print-root-unlock">
      {/* Desktop Collapsible Sidebar (Scroll Independen) */}
      <aside
        className={`no-print hidden lg:block h-full shrink-0 transition-all duration-200 overflow-hidden ${
          desktopSidebarOpen ? "w-60" : "w-0"
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Overlay Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area (Scroll Independen) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <div className="no-print h-1 w-full grid grid-cols-4 shrink-0">
          <div className="bg-sky-500" />
          <div className="bg-indigo-600" />
          <div className="bg-emerald-500" />
          <div className="bg-amber-500" />
        </div>
        <header className="no-print min-h-[56px] bg-white border-b-2 border-sky-200 px-3.5 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Desktop Toggle */}
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((v) => !v)}
              title={desktopSidebarOpen ? "Sembunyikan panel samping" : "Tampilkan panel samping"}
              className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded border border-wan-line bg-white hover:bg-slate-50 text-slate-600 shrink-0"
            >
              {desktopSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            {/* Mobile Hamburger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              title="Buka menu navigasi"
              className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded border border-wan-line bg-white hover:bg-slate-50 text-slate-700 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display font-bold text-sm sm:text-base text-wan-ink leading-tight truncate">
                  {PAGE_TITLES[activePage]}
                </h2>
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  title="Petunjuk penggunaan menu ini"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-amber-300 bg-amber-100 hover:bg-amber-200 text-amber-900 shrink-0 shadow-xs"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-700 font-medium truncate">
                <span className="truncate max-w-[160px] sm:max-w-none">{session.school_name}</span>
                <span>•</span>
                <span className="font-bold text-indigo-700">SD</span>
                {activeClass && !isAdminPanel && (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center rounded bg-sky-100 border border-sky-300 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                      {activeClass.name} · Fase {activeClass.phase_code}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {!isAdminPanel && (
              <select
                value={activeYearId}
                onChange={(e) => onYearChange(e.target.value)}
                aria-label="Pilih Tahun Ajaran"
                className="h-8 rounded border border-wan-line bg-white px-2.5 text-xs font-medium text-wan-ink focus:outline-none focus:border-teal-600"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.year_label} - Sem {y.semester}
                    {y.is_active ? " (Aktif)" : ""}
                  </option>
                ))}
              </select>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto main-scroll bg-[#EEF2FF] p-3 sm:p-4 print-root-unlock">
          <div className="w-full">{children}</div>
        </main>
      </div>

      <HelpGuideModal open={helpOpen} pageId={activePage} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
