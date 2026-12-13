import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  DatabaseBackup,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderArchive,
  FolderDown,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  School,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wrench,
  X,
} from "lucide-react";
import type { AcademicYear, ClassGroup, PageId, UserSession } from "../types";
import {
  onExtensionReady,
  pingExtension,
  REQUIRED_EXTENSION_VERSION,
  type ExtensionStatus,
} from "../utils/eraporExtensionBridge";
import { isExtensionVersionMismatch } from "../utils/eraporSyncProtections";
import { hasFeatureAccess, isAdminPanelRole, isSuperAdminRole } from "../utils/featureFlags";
import { isOfflineMode } from "../api/supabaseClient";
import { getOfflineActiveMeta } from "../api/offlineSupabaseShim";
import { APP_VERSION } from "../version";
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
      label: "text-[#9FB0C4]",
      activeBtn: "bg-[#2DD4BF] text-[#0A0E16] font-bold shadow-sm",
      hoverBtn: "font-medium text-[#E8EEF4] hover:bg-[#161F2E] hover:text-[#2DD4BF]",
      iconIdle: "text-[#9FB0C4]",
      badgeIdle: "bg-[#161F2E] text-[#2DD4BF] border border-[#232B38]",
    },
    items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    group: "PROFIL & MASTER",
    tone: {
      label: "text-[#9FB0C4]",
      activeBtn: "bg-[#2DD4BF] text-[#0A0E16] font-bold shadow-sm",
      hoverBtn: "font-medium text-[#E8EEF4] hover:bg-[#161F2E] hover:text-[#2DD4BF]",
      iconIdle: "text-[#9FB0C4]",
      badgeIdle: "bg-[#161F2E] text-[#2DD4BF] border border-[#232B38]",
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
      label: "text-[#9FB0C4]",
      activeBtn: "bg-[#2DD4BF] text-[#0A0E16] font-bold shadow-sm",
      hoverBtn: "font-medium text-[#E8EEF4] hover:bg-[#161F2E] hover:text-[#2DD4BF]",
      iconIdle: "text-[#9FB0C4]",
      badgeIdle: "bg-[#161F2E] text-[#2DD4BF] border border-[#232B38]",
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
      label: "text-[#9FB0C4]",
      activeBtn: "bg-[#2DD4BF] text-[#0A0E16] font-bold shadow-sm",
      hoverBtn: "font-medium text-[#E8EEF4] hover:bg-[#161F2E] hover:text-[#2DD4BF]",
      iconIdle: "text-[#9FB0C4]",
      badgeIdle: "bg-[#161F2E] text-[#2DD4BF] border border-[#232B38]",
    },
    items: [
      { id: "rapor_semester", label: "Rapor Semester", icon: FileText },
      { id: "rekap_nilai", label: "Rekap Nilai Kelas", icon: FileSpreadsheet },
      { id: "buku_induk", label: "Buku Induk", icon: FolderArchive },
      { id: "pusat_download", label: "Pusat Download", icon: FolderDown },
    ],
  },
  {
    group: "INTEGRASI E-RAPORT DAPODIK",
    special: true,
    tone: {
      label: "text-[#2DD4BF]",
      activeBtn: "bg-[#2DD4BF] text-[#0A0E16] font-bold shadow-sm",
      hoverBtn: "bg-[#132229] border border-[#0F766E] text-[#E8EEF4] hover:bg-[#0F766E] hover:text-white font-semibold",
      iconIdle: "text-[#2DD4BF]",
      badgeIdle: "bg-[#0F766E] text-white border border-[#2DD4BF]",
    },
    items: [
      {
        id: "erapor_live_sync",
        label: "Sinkronisasi Live",
        icon: RefreshCw,
        badge: "2-TAB",
      },
      {
        id: "erapor_export",
        label: "Export Manual",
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
  cp_tp: "CP & TP",
  input_nilai: "Input Nilai Intrakurikuler",
  kokurikuler: "Kokurikuler SD (8 Dimensi Profil Lulusan)",
  ekstrakurikuler: "Nilai Ekstrakurikuler",
  kehadiran: "Kehadiran & Catatan Wali Kelas",
  rapor_semester: "Rapor Akhir Semester",
  rekap_nilai: "Rekapitulasi & Peringkat Nilai Kelas",
  buku_induk: "Buku Induk Peserta Didik",
  pusat_download: "Pusat Download Dokumen (Excel & PDF)",
  erapor_live_sync: "Sinkronisasi Live E-Raport Dapodik (2-Tab)",
  erapor_export: "E-Raport Dapodik (Export Manual)",
  account_settings: "Pengaturan Akun",
  admin_stats: "Statistik Pengunjung & Pengguna Aplikasi",
  admin_users: "Manajemen Akun Pengguna Web",
  admin_features: "Manajemen Rilis Fitur Aplikasi",
  admin_maintenance: "Pemeliharaan & Diagnostik Sistem",
  admin_backup: "Backup & Restore Database",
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
  const [extStatus, setExtStatus] = useState<ExtensionStatus>({ installed: false });

  const isSuperAdmin = isSuperAdminRole(session.role);
  const isAdminPanel = isAdminPanelRole(session.role) && adminMode === "admin";
  const levelCode = session.education_level_code || "SD";
  const canUseLiveSync = hasFeatureAccess(session, "erapor_live_sync");

  useEffect(() => {
    if (isAdminPanel || !canUseLiveSync) return;
    let active = true;
    const checkExt = () => {
      pingExtension(900).then((st) => {
        if (active) setExtStatus(st);
      });
    };
    checkExt();
    const unsub = onExtensionReady((st) => {
      if (active) setExtStatus(st);
    });
    window.addEventListener("focus", checkExt);
    return () => {
      active = false;
      unsub();
      window.removeEventListener("focus", checkExt);
    };
  }, [isAdminPanel, canUseLiveSync]);

  function handleSelectPage(page: PageId) {
    onNavigate(page);
    setMobileMenuOpen(false);
  }

  const sidebarContent = (
    <div className="w-60 h-full flex flex-col bg-[#0A0E16] text-[#E8EEF4] border-r border-[#232B38]">
      <div className="px-4 py-3 bg-[#0A0E16] border-b border-[#232B38] flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/favicon.png"
            alt="Logo E-RAPORT"
            className="w-8 h-8 object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="font-display font-bold text-[#E8EEF4] text-sm tracking-tight leading-tight truncate">
                E-RAPORT
              </h1>
              <span className="shrink-0 rounded bg-[#161F2E] border border-[#232B38] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#2DD4BF]">
                v{APP_VERSION}
              </span>
            </div>
            <p className="text-[10px] font-bold text-[#2DD4BF] tracking-wide truncate">
              WanDrone APP
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#161F2E] text-[#E8EEF4] hover:bg-[#232B38] shrink-0"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto sidebar-scroll px-2.5 py-3 space-y-4 bg-[#0A0E16]">
        {isAdminPanel ? (
          <div className="space-y-1">
            <div className="px-2.5 mb-1.5 text-[10px] font-bold tracking-wider text-[#9FB0C4]">
              {isSuperAdmin ? "SUPER ADMINISTRATOR" : "ADMIN OPERASIONAL"}
            </div>
            {(
              [
                { id: "admin_users" as const, label: "Manajemen Akun", icon: ShieldCheck, superOnly: false },
                { id: "admin_stats" as const, label: "Statistik & Pengunjung", icon: BarChart3, superOnly: false },
                { id: "admin_features" as const, label: "Manajemen Fitur", icon: SlidersHorizontal, superOnly: true },
                { id: "admin_maintenance" as const, label: "Pemeliharaan", icon: Wrench, superOnly: true },
                { id: "admin_backup" as const, label: "Backup & Restore", icon: DatabaseBackup, superOnly: true },
              ] as const
            )
              .filter((item) => !item.superOnly || isSuperAdmin)
              .map((item) => {
              const Icon = item.icon;
              const active =
                activePage === item.id ||
                (activePage !== "account_settings" &&
                  activePage !== "admin_stats" &&
                  (!isSuperAdmin ||
                    (activePage !== "admin_features" &&
                      activePage !== "admin_maintenance" &&
                      activePage !== "admin_backup")) &&
                  item.id === "admin_users");
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPage(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors ${
                    active
                      ? "bg-[#2DD4BF] text-[#0A0E16] font-bold shadow-sm"
                      : "text-[#CBD5E1] hover:bg-[#161F2E] hover:text-white font-medium"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#0A0E16]" : "text-[#2DD4BF]"}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {active && <ChevronRight className="w-3.5 h-3.5 text-[#0A0E16] shrink-0" />}
                </button>
              );
            })}
          </div>
        ) : (
          TEACHER_MENU_GROUPS.map((grp) => {
            const visibleItems = grp.items.filter(
              (item) => item.id !== "erapor_live_sync" || canUseLiveSync
            );
            if (visibleItems.length === 0) return null;
            return (
            <div
              key={grp.group}
              className={grp.special ? "pt-3 border-t border-[#232B38]" : undefined}
            >
              <div
                className={`px-2.5 mb-1.5 text-[10px] font-bold tracking-wider ${grp.tone.label}`}
              >
                {grp.group}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  const isLiveSyncItem = item.id === "erapor_live_sync";
                  const liveBadge = isLiveSyncItem
                    ? !extStatus.installed
                      ? "PASANG"
                      : isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION)
                      ? "UPDATE"
                      : "AKTIF"
                    : item.badge;
                  const liveBadgeTone = isLiveSyncItem
                    ? active
                      ? "bg-[#0A0E16] text-[#2DD4BF]"
                      : !extStatus.installed
                      ? "bg-rose-950 text-rose-300 border border-rose-500/40"
                      : isExtensionVersionMismatch(extStatus.version, REQUIRED_EXTENSION_VERSION)
                      ? "bg-amber-950 text-amber-300 border border-amber-500/40"
                      : "bg-emerald-950 text-emerald-300 border border-emerald-500/40"
                    : active
                    ? "bg-[#0A0E16] text-[#2DD4BF]"
                    : grp.tone.badgeIdle;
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
                            active ? "text-[#0A0E16]" : grp.tone.iconIdle
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {liveBadge ? (
                        <span
                          className={`ml-1.5 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${liveBadgeTone}`}
                        >
                          {liveBadge}
                        </span>
                      ) : (
                        active && <ChevronRight className="w-3.5 h-3.5 text-[#0A0E16] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })
        )}
      </nav>

      <div className="p-3 border-t border-[#232B38] bg-[#111827] text-xs space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectPage("account_settings")}
            title="Buka Pengaturan Akun"
            className="min-w-0 flex-1 text-left rounded-md px-1.5 py-1 -mx-1.5 -my-1 hover:bg-[#1E293B]/70 transition-colors"
          >
            <div className="font-semibold text-[#E8EEF4] truncate">{session.full_name}</div>
            <div className="text-[10px] text-[#2DD4BF] font-mono truncate">
              {isAdminPanelRole(session.role)
                ? isAdminPanel
                  ? isSuperAdmin
                    ? "Mode: Super Admin"
                    : "Mode: Admin"
                  : "Mode: Guru Kelas"
                : `Guru SD${session.nip ? ` · ${session.nip}` : ""}`}
            </div>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectPage("account_settings")}
              title="Pengaturan Akun"
              aria-label="Pengaturan Akun"
              className={`p-1.5 rounded border transition-colors ${
                activePage === "account_settings"
                  ? "bg-[#2DD4BF] border-[#2DD4BF] text-[#0A0E16]"
                  : "bg-[#1E293B] border-[#334155] text-[#9FB0C4] hover:bg-[#132229] hover:border-[#0F766E] hover:text-[#2DD4BF]"
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRequestLogout}
              title="Keluar dari akun"
              aria-label="Keluar dari akun"
              className="p-1.5 rounded bg-[#1E293B] border border-[#334155] text-[#9FB0C4] hover:bg-rose-600 hover:border-rose-600 hover:text-white transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        {isAdminPanelRole(session.role) && onSwitchMode && (
          <button
            type="button"
            onClick={() => {
              onSwitchMode(isAdminPanel ? "teacher" : "admin");
              setMobileMenuOpen(false);
            }}
            className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#132229] hover:bg-[#2DD4BF] text-[#E8EEF4] hover:text-[#0A0E16] px-2 text-[11px] font-semibold transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>
              {isAdminPanel
                ? "Beralih ke Mode Guru"
                : isSuperAdmin
                ? "Beralih ke Mode Super Admin"
                : "Beralih ke Mode Admin"}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-screen overflow-hidden flex bg-[#F3F5F8] text-wan-ink print-root-unlock">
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
            className="fixed inset-0 bg-[#0A0E16]/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area (Scroll Independen) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden print-root-unlock">
        {isOfflineMode() && (
          <div className="no-print bg-amber-100 border-b border-amber-300 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 shrink-0">
            <div className="font-bold">
              MODE OFFLINE · Memakai Database Backup Terakhir{" "}
              {getOfflineActiveMeta()?.file_name ? (
                <span className="font-mono">({getOfflineActiveMeta()?.file_name})</span>
              ) : null}
            </div>
            <a
              href="/"
              className="px-2.5 py-0.5 rounded bg-white border border-amber-300 text-xs font-bold text-[#0A0E16] hover:bg-amber-50"
            >
              Buka Backup Server
            </a>
          </div>
        )}
        <div className="no-print h-1 w-full bg-[#2DD4BF] shrink-0" />
        <header className="no-print min-h-[60px] bg-white border-b border-[#D6DCE5] px-3 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            {/* Desktop Toggle */}
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((v) => !v)}
              title={desktopSidebarOpen ? "Sembunyikan panel samping" : "Tampilkan panel samping"}
              className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-wan-line bg-white hover:bg-wan-mist text-slate-600 shrink-0 transition-colors"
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
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 text-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="font-display font-bold text-sm sm:text-base text-wan-ink leading-tight truncate">
                  {PAGE_TITLES[activePage]}
                </h2>
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  title="Petunjuk penggunaan menu ini"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-300 bg-amber-100 hover:bg-amber-200 text-amber-900 shrink-0 shadow-sm"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#3A4657] font-medium mt-0.5">
                <span className="truncate max-w-[180px] sm:max-w-none">{session.school_name}</span>
                <span>•</span>
                <span className="font-bold text-[#0F766E]">{levelCode}</span>
                {activeClass && !isAdminPanel && (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center rounded bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
                      {activeClass.name} · Fase {activeClass.phase_code}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {!isAdminPanel && (
            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto sm:ml-auto">
              <select
                value={activeYearId}
                onChange={(e) => onYearChange(e.target.value)}
                disabled={academicYears.length === 0}
                aria-label="Pilih Tahun Ajaran"
                className="h-9 w-full sm:w-auto rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink focus:outline-none focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-500"
              >
                {academicYears.length === 0 ? (
                  <option value="">-- Belum Ada Tahun Ajaran --</option>
                ) : (
                  academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.year_label} - Semester {y.semester}
                      {y.is_active ? " (Aktif)" : ""}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden main-scroll bg-[#F3F5F8] p-2.5 sm:p-4 print-root-unlock">
          <div className="w-full">{children}</div>
        </main>
      </div>

      <HelpGuideModal open={helpOpen} pageId={activePage} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
