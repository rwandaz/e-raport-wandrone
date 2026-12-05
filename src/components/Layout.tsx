import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Calendar,
  ChevronDown,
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
  RefreshCw,
  School,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type {
  AcademicYear,
  ClassGroup,
  PageId,
  SidebarSubSelection,
  SidebarWorkspaceSummary,
  UserSession,
} from "../types";
import {
  onExtensionReady,
  pingExtension,
  REQUIRED_EXTENSION_VERSION,
  type ExtensionStatus,
} from "../utils/eraporExtensionBridge";
import { isExtensionVersionOlder } from "../utils/eraporSyncProtections";
import { HelpGuideModal } from "./HelpGuideModal";

interface LayoutProps {
  session: UserSession;
  adminMode: "teacher" | "admin";
  onSwitchMode?: (mode: "teacher" | "admin") => void;
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onSubNavigate?: (page: PageId, patch: Partial<SidebarSubSelection>, openStudentModal?: boolean) => void;
  sidebarSummary?: SidebarWorkspaceSummary;
  subSelection?: SidebarSubSelection;
  mobileMenuOpen?: boolean;
  onMobileMenuOpenChange?: (open: boolean) => void;
  academicYears: AcademicYear[];
  activeYearId: string;
  onYearChange: (yearId: string) => void;
  activeClass: ClassGroup | null;
  onRequestLogout: () => void;
  children: ReactNode;
}

interface SidebarSubEntry {
  key: string;
  label: string;
  badge?: string;
  active?: boolean;
  kind?: "section" | "item";
  onClick?: () => void;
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
    ],
  },
  {
    group: "INTEGRASI DAPODIK",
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
        label: "Ekspor Manual Excel",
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
  erapor_live_sync: "Sinkronisasi Live E-Raport SD Dapodik (2-Tab)",
  erapor_export: "E-Raport SD Dapodik (Ekspor Manual Excel)",
  admin_users: "Manajemen Akun Pengguna Web",
};

export function Layout({
  session,
  adminMode,
  onSwitchMode,
  activePage,
  onNavigate,
  onSubNavigate,
  sidebarSummary,
  subSelection,
  mobileMenuOpen: controlledMobileOpen,
  onMobileMenuOpenChange,
  academicYears,
  activeYearId,
  onYearChange,
  activeClass,
  onRequestLogout,
  children,
}: LayoutProps) {
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);
  const mobileMenuOpen = controlledMobileOpen ?? internalMobileOpen;
  const setMobileMenuOpen = (next: boolean) => {
    setInternalMobileOpen(next);
    onMobileMenuOpenChange?.(next);
  };
  const [helpOpen, setHelpOpen] = useState(false);
  const [extStatus, setExtStatus] = useState<ExtensionStatus>({ installed: false });
  const [expandedPages, setExpandedPages] = useState<Record<string, boolean>>({
    [activePage]: true,
  });

  useEffect(() => {
    setExpandedPages((prev) => ({ ...prev, [activePage]: true }));
  }, [activePage]);

  useEffect(() => {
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
  }, []);

  const isAdminPanel = session.role === "super_admin" && adminMode === "admin";

  function handleSelectPage(page: PageId, hasSubItems = false) {
    onNavigate(page);
    if (hasSubItems) {
      setExpandedPages((prev) => ({
        ...prev,
        [page]: activePage === page ? !prev[page] : true,
      }));
    } else {
      setMobileMenuOpen(false);
    }
  }

  function handleSelectSubItem(
    page: PageId,
    patch: Partial<SidebarSubSelection>,
    openStudentModal = false
  ) {
    if (onSubNavigate) {
      onSubNavigate(page, patch, openStudentModal);
    } else {
      onNavigate(page);
    }
    setExpandedPages((prev) => ({ ...prev, [page]: true }));
    setMobileMenuOpen(false);
  }

  function getMenuIndicatorAndSubs(itemId: PageId): {
    summaryBadge?: string;
    summaryTone?: string;
    subItems: SidebarSubEntry[];
  } {
    const sum = sidebarSummary;
    const sel = subSelection;
    if (!sum || !sel) return { subItems: [] };

    const subjList = sum.subjects;
    const stuTotal = sum.studentTotal;

    if (itemId === "students") {
      return {
        summaryBadge: stuTotal > 0 ? `${stuTotal} Siswa` : "Kosong",
        subItems: [
          {
            key: "stu-all",
            label: "Semua Siswa",
            badge: String(stuTotal),
            active: activePage === "students" && sel.studentsFilter === "ALL",
            onClick: () => handleSelectSubItem("students", { studentsFilter: "ALL" }),
          },
          {
            key: "stu-incomplete",
            label: "Biodata Belum Lengkap",
            badge: String(sum.studentIncompleteCount),
            active: activePage === "students" && sel.studentsFilter === "INCOMPLETE",
            onClick: () => handleSelectSubItem("students", { studentsFilter: "INCOMPLETE" }),
          },
          {
            key: "stu-add-full",
            label: "+ Tambah Biodata Lengkap",
            onClick: () => handleSelectSubItem("students", { studentsFilter: "ALL" }, true),
          },
        ],
      };
    }

    if (itemId === "subjects") {
      return {
        summaryBadge: `${subjList.length} Mapel`,
        subItems: [],
      };
    }

    if (itemId === "cp_tp") {
      const readyCount = subjList.filter((s) => (sum.tpCountBySubject[s.id] ?? 0) > 0).length;
      const subItems: SidebarSubEntry[] = [
        { key: "tp-hdr-tab", label: "ALUR KERJA", kind: "section" },
        {
          key: "tp-tab-list",
          label: "Daftar TP Tersimpan",
          active: activePage === "cp_tp" && sel.cpTpTab === "LIST",
          onClick: () => handleSelectSubItem("cp_tp", { cpTpTab: "LIST" }),
        },
        {
          key: "tp-tab-compose",
          label: "Susun TP dari CP",
          active: activePage === "cp_tp" && sel.cpTpTab === "COMPOSE",
          onClick: () => handleSelectSubItem("cp_tp", { cpTpTab: "COMPOSE" }),
        },
        {
          key: "tp-tab-catalog",
          label: "Eksplorasi Katalog CP",
          active: activePage === "cp_tp" && sel.cpTpTab === "CATALOG",
          onClick: () => handleSelectSubItem("cp_tp", { cpTpTab: "CATALOG" }),
        },
      ];
      if (subjList.length > 0) {
        subItems.push({ key: "tp-hdr-subj", label: "MATA PELAJARAN", kind: "section" });
        subjList.forEach((s) => {
          const cnt = sum.tpCountBySubject[s.id] ?? 0;
          subItems.push({
            key: `tp-sub-${s.id}`,
            label: s.short_name || s.name,
            badge: `${cnt} TP`,
            active: activePage === "cp_tp" && sel.cpTpSubjectId === s.id,
            onClick: () => handleSelectSubItem("cp_tp", { cpTpSubjectId: s.id }),
          });
        });
      }
      return {
        summaryBadge: subjList.length > 0 ? `${readyCount}/${subjList.length}` : undefined,
        subItems,
      };
    }

    if (itemId === "input_nilai") {
      const pct = sum.dashboardStats?.intrakurikuler.percent;
      const subItems: SidebarSubEntry[] = [];
      if (subjList.length > 0) {
        subItems.push({ key: "nil-hdr-subj", label: "PILIH MAPEL", kind: "section" });
        subjList.forEach((s) => {
          const filled = sum.gradeProgressBySubject[s.id] ?? 0;
          const badge =
            stuTotal > 0 ? (filled >= stuTotal ? "✓" : `${filled}/${stuTotal}`) : "0";
          subItems.push({
            key: `nil-sub-${s.id}`,
            label: s.short_name || s.name,
            badge,
            active: activePage === "input_nilai" && sel.inputNilaiSubjectId === s.id,
            onClick: () => handleSelectSubItem("input_nilai", { inputNilaiSubjectId: s.id }),
          });
        });
      }
      return {
        summaryBadge: pct !== undefined ? `${pct}%` : undefined,
        subItems,
      };
    }

    if (itemId === "kokurikuler") {
      const pct = sum.dashboardStats?.kokurikuler.percent;
      const subItems: SidebarSubEntry[] = sum.p5Projects.map((p) => ({
        key: `p5-${p.id}`,
        label: p.project_title,
        active: activePage === "kokurikuler" && sel.kokurikulerProjectId === p.id,
        onClick: () => handleSelectSubItem("kokurikuler", { kokurikulerProjectId: p.id }),
      }));
      return {
        summaryBadge: pct !== undefined ? `${pct}%` : `${sum.p5Projects.length}`,
        subItems,
      };
    }

    if (itemId === "ekstrakurikuler") {
      return {
        summaryBadge: `${sum.ekskulCount} Isian`,
        subItems: [],
      };
    }

    if (itemId === "kehadiran") {
      return {
        summaryBadge: stuTotal > 0 ? `${sum.attendanceFilledCount}/${stuTotal}` : undefined,
        subItems: [
          {
            key: "abs-all",
            label: "Semua Siswa",
            badge: String(stuTotal),
            active: activePage === "kehadiran" && sel.kehadiranFilter === "ALL",
            onClick: () => handleSelectSubItem("kehadiran", { kehadiranFilter: "ALL" }),
          },
          {
            key: "abs-empty",
            label: "Catatan Belum Diisi",
            badge: String(Math.max(0, stuTotal - sum.attendanceFilledCount)),
            active: activePage === "kehadiran" && sel.kehadiranFilter === "EMPTY",
            onClick: () => handleSelectSubItem("kehadiran", { kehadiranFilter: "EMPTY" }),
          },
        ],
      };
    }

    if (itemId === "erapor_live_sync") {
      return {
        subItems: [
          {
            key: "live-pull",
            label: "Ambil Data (Tarik)",
            active: activePage === "erapor_live_sync" && sel.liveSyncMode === "pull",
            onClick: () => handleSelectSubItem("erapor_live_sync", { liveSyncMode: "pull" }),
          },
          {
            key: "live-push",
            label: "Kirim Data (Unggah)",
            active: activePage === "erapor_live_sync" && sel.liveSyncMode === "push",
            onClick: () => handleSelectSubItem("erapor_live_sync", { liveSyncMode: "push" }),
          },
          {
            key: "live-audit",
            label: "Cek Kesesuaian Data",
            active: activePage === "erapor_live_sync" && sel.liveSyncMode === "audit",
            onClick: () => handleSelectSubItem("erapor_live_sync", { liveSyncMode: "audit" }),
          },
          {
            key: "live-history",
            label: "Konsol Riwayat",
            active: activePage === "erapor_live_sync" && sel.liveSyncMode === "history",
            onClick: () => handleSelectSubItem("erapor_live_sync", { liveSyncMode: "history" }),
          },
        ],
      };
    }

    if (itemId === "erapor_export") {
      return {
        summaryBadge: "4 Format",
        subItems: [
          {
            key: "exp-tp",
            label: "1. Format TP",
            active: activePage === "erapor_export" && sel.exportSection === "tp",
            onClick: () => handleSelectSubItem("erapor_export", { exportSection: "tp" }),
          },
          {
            key: "exp-nilai",
            label: "2. Nilai & T/R",
            active: activePage === "erapor_export" && sel.exportSection === "nilai",
            onClick: () => handleSelectSubItem("erapor_export", { exportSection: "nilai" }),
          },
          {
            key: "exp-ekskul",
            label: "3. Ekstrakurikuler",
            active: activePage === "erapor_export" && sel.exportSection === "ekskul",
            onClick: () => handleSelectSubItem("erapor_export", { exportSection: "ekskul" }),
          },
          {
            key: "exp-absensi",
            label: "4. Absensi & Catatan",
            active: activePage === "erapor_export" && sel.exportSection === "absensi",
            onClick: () => handleSelectSubItem("erapor_export", { exportSection: "absensi" }),
          },
        ],
      };
    }

    return { subItems: [] };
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
            <h1 className="font-display font-bold text-[#E8EEF4] text-sm tracking-tight leading-tight truncate">
              E-RAPORT
            </h1>
            <p className="text-[10px] font-bold text-[#2DD4BF] tracking-wide truncate">
              WanDrone APP · SD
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
          <div>
            <div className="px-2.5 mb-1 text-[10px] font-bold tracking-wider text-[#9FB0C4]">
              ADMINISTRATOR WEB
            </div>
            <button
              type="button"
              onClick={() => handleSelectPage("admin_users")}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold bg-[#2DD4BF] text-[#0A0E16] shadow-sm"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0A0E16]" />
                <span>Manajemen Akun</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#0A0E16]" />
            </button>
          </div>
        ) : (
          TEACHER_MENU_GROUPS.map((grp) => (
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
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  const isLiveSyncItem = item.id === "erapor_live_sync";
                  const meta = getMenuIndicatorAndSubs(item.id);
                  const hasSubs = meta.subItems.length > 0;
                  const isExpanded = hasSubs && Boolean(expandedPages[item.id]);

                  const liveBadge = isLiveSyncItem
                    ? !extStatus.installed
                      ? "PASANG"
                      : isExtensionVersionOlder(extStatus.version, REQUIRED_EXTENSION_VERSION)
                      ? "UPDATE"
                      : "AKTIF"
                    : meta.summaryBadge ?? item.badge;
                  const liveBadgeTone = isLiveSyncItem
                    ? active
                      ? "bg-[#0A0E16] text-[#2DD4BF]"
                      : !extStatus.installed
                      ? "bg-rose-950 text-rose-300 border border-rose-500/40"
                      : isExtensionVersionOlder(extStatus.version, REQUIRED_EXTENSION_VERSION)
                      ? "bg-amber-950 text-amber-300 border border-amber-500/40"
                      : "bg-emerald-950 text-emerald-300 border border-emerald-500/40"
                    : active
                    ? "bg-[#0A0E16] text-[#2DD4BF]"
                    : grp.tone.badgeIdle;
                  return (
                    <div key={item.id} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => handleSelectPage(item.id, hasSubs)}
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
                        <span className="ml-1.5 flex items-center gap-1 shrink-0">
                          {liveBadge && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${liveBadgeTone}`}
                            >
                              {liveBadge}
                            </span>
                          )}
                          {hasSubs ? (
                            isExpanded ? (
                              <ChevronDown
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  active ? "text-[#0A0E16]" : "text-[#9FB0C4]"
                                }`}
                              />
                            ) : (
                              <ChevronRight
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  active ? "text-[#0A0E16]" : "text-[#9FB0C4]"
                                }`}
                              />
                            )
                          ) : (
                            active && <ChevronRight className="w-3.5 h-3.5 text-[#0A0E16] shrink-0" />
                          )}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="ml-3 pl-2.5 border-l border-[#232B38] space-y-0.5 py-1">
                          {meta.subItems.map((sub) =>
                            sub.kind === "section" ? (
                              <div
                                key={sub.key}
                                className="px-2 pt-1.5 pb-0.5 text-[9px] font-bold tracking-wider text-[#64748B]"
                              >
                                {sub.label}
                              </div>
                            ) : (
                              <button
                                key={sub.key}
                                type="button"
                                onClick={sub.onClick}
                                className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[11px] text-left transition-colors ${
                                  sub.active
                                    ? "bg-[#132229] text-[#2DD4BF] font-bold border border-[#0F766E]/60"
                                    : "text-[#CBD5E1] hover:bg-[#161F2E] hover:text-[#2DD4BF]"
                                }`}
                              >
                                <span className="truncate">{sub.label}</span>
                                {sub.badge && (
                                  <span
                                    className={`ml-1 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-mono font-bold ${
                                      sub.active
                                        ? "bg-[#2DD4BF] text-[#0A0E16]"
                                        : "bg-[#161F2E] text-[#9FB0C4]"
                                    }`}
                                  >
                                    {sub.badge}
                                  </span>
                                )}
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      <div className="p-3 border-t border-[#232B38] bg-[#111827] text-xs space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-[#E8EEF4] truncate">{session.full_name}</div>
            <div className="text-[10px] text-[#2DD4BF] font-mono truncate">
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
            className="p-1.5 rounded bg-[#1E293B] border border-[#334155] text-[#9FB0C4] hover:bg-rose-600 hover:border-rose-600 hover:text-white transition-colors shrink-0"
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
            className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#132229] hover:bg-[#2DD4BF] text-[#E8EEF4] hover:text-[#0A0E16] px-2 text-[11px] font-semibold transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{isAdminPanel ? "Beralih ke Mode Guru" : "Beralih ke Mode Admin"}</span>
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
            className="fixed inset-0 bg-[#0A0E16]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area (Scroll Independen) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <div className="no-print h-1 w-full bg-[#2DD4BF] shrink-0" />
        <header className="no-print min-h-[60px] bg-white border-b border-[#D6DCE5] px-3 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            {/* Desktop Toggle */}
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((v) => !v)}
              title={desktopSidebarOpen ? "Sembunyikan panel samping" : "Tampilkan panel samping"}
              className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded border border-wan-line bg-white hover:bg-slate-50 text-slate-600 shrink-0"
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
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-300 bg-amber-100 hover:bg-amber-200 text-amber-900 shrink-0 shadow-xs"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#3A4657] font-medium mt-0.5">
                <span className="truncate max-w-[180px] sm:max-w-none">{session.school_name}</span>
                <span>•</span>
                <span className="font-bold text-[#0F766E]">SD</span>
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
                aria-label="Pilih Tahun Ajaran"
                className="h-9 w-full sm:w-auto rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink focus:outline-none focus:border-teal-600"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.year_label} - Semester {y.semester}
                    {y.is_active ? " (Aktif)" : ""}
                  </option>
                ))}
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
