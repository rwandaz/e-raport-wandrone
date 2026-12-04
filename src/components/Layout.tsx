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
  items: { id: PageId; label: string; icon: typeof LayoutDashboard; badge?: string }[];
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
      { id: "cp_tp", label: "CP & TP", icon: Sparkles },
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
  {
    group: "INTEGRASI DAPODIK",
    special: true,
    items: [
      {
        id: "erapor_export",
        label: "E-Raport SD Dapodik",
        icon: FileUp,
        badge: "RESMI",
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
    <div className="w-60 h-full flex flex-col bg-gradient-to-b from-[#DFF3F0] via-[#E8F6F4] to-[#E4F0FB] text-slate-700 border-r border-teal-200/90">
      <div className="px-4 py-3 bg-white/55 border-b border-teal-200/80 flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/favicon.png"
            alt="Logo E-RAPORT"
            className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-sm"
          />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-slate-900 text-sm tracking-tight leading-tight truncate">
              E-RAPORT
            </h1>
            <p className="text-[10px] font-bold text-teal-700 tracking-wide truncate">
              WanDrone APP · SD
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-white/70"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto sidebar-scroll px-2.5 py-3 space-y-4">
        {isAdminPanel ? (
          <div>
            <div className="px-2.5 mb-1 text-[10px] font-bold tracking-wider text-teal-800/75">
              ADMINISTRATOR WEB
            </div>
            <button
              type="button"
              onClick={() => handleSelectPage("admin_users")}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold bg-teal-600 text-white shadow-sm"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-white" />
                <span>Manajemen Akun</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-teal-100" />
            </button>
          </div>
        ) : (
          TEACHER_MENU_GROUPS.map((grp) => (
            <div
              key={grp.group}
              className={grp.special ? "pt-3 border-t border-teal-300/70" : undefined}
            >
              <div
                className={`px-2.5 mb-1.5 text-[10px] font-bold tracking-wider ${
                  grp.special ? "text-sky-800" : "text-teal-900/60"
                }`}
              >
                {grp.group}
              </div>
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  const isSpecialItem = Boolean(grp.special);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectPage(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-all ${
                        isSpecialItem
                          ? active
                            ? "bg-gradient-to-r from-sky-600 to-blue-600 text-white font-bold shadow-sm"
                            : "bg-white/95 border border-sky-300 text-sky-900 hover:bg-sky-50 font-semibold shadow-sm"
                          : active
                          ? "bg-teal-600 text-white font-semibold shadow-sm"
                          : "font-medium text-slate-700 hover:bg-white/80 hover:text-teal-900"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isSpecialItem
                              ? active
                                ? "text-white"
                                : "text-sky-600"
                              : active
                              ? "text-white"
                              : "text-teal-700/75"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge ? (
                        <span
                          className={`ml-1.5 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
                            active
                              ? "bg-white/20 text-white"
                              : "bg-sky-100 text-sky-700 border border-sky-200"
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : (
                        active && <ChevronRight className="w-3.5 h-3.5 text-teal-100 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      <div className="p-3 border-t border-teal-200/80 bg-white/65 text-xs space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-slate-900 truncate">{session.full_name}</div>
            <div className="text-[10px] text-teal-800/80 font-mono truncate">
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
            className="p-1.5 rounded text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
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
            className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-white hover:bg-teal-50 text-teal-800 px-2 text-[11px] font-semibold transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{isAdminPanel ? "Beralih ke Mode Guru" : "Beralih ke Mode Admin"}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-screen overflow-hidden flex bg-slate-100 text-wan-ink print-root-unlock">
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
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area (Scroll Independen) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="no-print min-h-[56px] bg-white border-b border-wan-line px-3.5 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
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

        <main className="flex-1 overflow-y-auto main-scroll bg-slate-100 p-3 sm:p-4 print-root-unlock">
          <div className="w-full">{children}</div>
        </main>
      </div>

      <HelpGuideModal open={helpOpen} pageId={activePage} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
