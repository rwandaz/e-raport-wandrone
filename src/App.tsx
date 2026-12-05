import { useCallback, useEffect, useState } from "react";
import { GraduationCap, LogOut, ShieldCheck } from "lucide-react";
import { api } from "./api/webApi";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { consumeReturnPageAfterRefresh } from "./utils/eraporExtensionBridge";
import { Layout } from "./components/Layout";
import { LoadingScreen } from "./components/LoadingScreen";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { EraporExportPage } from "./pages/EraporExportPage";
import { EraporLiveSyncPage } from "./pages/EraporLiveSyncPage";
import {
  EkstrakurikulerPage,
  KehadiranNotesPage,
  KokurikulerPage,
  InputNilaiPage,
} from "./pages/GradingPages";
import { LoginPage } from "./pages/LoginPage";
import {
  AcademicYearsPage,
  CpTpPage,
  SchoolAndClassPage,
  StudentsPage,
  SubjectsPage,
} from "./pages/MasterPages";
import { BukuIndukPage, RaporViewPage, RekapNilaiPage } from "./pages/ReportPages";
import type {
  AcademicYear,
  ClassGroup,
  PageId,
  SidebarSubSelection,
  SidebarWorkspaceSummary,
  UserSession,
} from "./types";

const ADMIN_MODE_STORAGE_KEY = "wandrone_admin_mode";

export function App() {
  const [session, setSession] = useState<UserSession | null>(null);
  const [adminMode, setAdminMode] = useState<"teacher" | "admin" | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [activePage, setActivePage] = useState<PageId>("dashboard");
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [activeYearId, setActiveYearId] = useState<string>("");
  const [activeClass, setActiveClass] = useState<ClassGroup | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openStudentModalSignal, setOpenStudentModalSignal] = useState(0);
  const [sidebarSummary, setSidebarSummary] = useState<SidebarWorkspaceSummary>({
    subjects: [],
    tpCountBySubject: {},
    gradeProgressBySubject: {},
    studentTotal: 0,
    studentIncompleteCount: 0,
    p5Projects: [],
    ekskulCount: 0,
    attendanceFilledCount: 0,
    dashboardStats: null,
  });
  const [subSelection, setSubSelection] = useState<SidebarSubSelection>({
    cpTpSubjectId: "",
    cpTpTab: "LIST",
    inputNilaiSubjectId: "",
    studentsFilter: "ALL",
    kokurikulerProjectId: "",
    kehadiranFilter: "ALL",
    liveSyncMode: "pull",
    exportSection: "tp",
  });
  const [pendingNavAction, setPendingNavAction] = useState<
    | { type: "page"; page: PageId; subPatch?: Partial<SidebarSubSelection>; openStudentModal?: boolean }
    | { type: "year"; yearId: string }
    | { type: "mode"; mode: "teacher" | "admin" }
    | null
  >(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!session) return;
    const years = await api.listAcademicYears();
    setAcademicYears(years);
    const chosenYearId =
      activeYearId && years.some((y) => y.id === activeYearId)
        ? activeYearId
        : years.find((y) => y.is_active)?.id ?? years[0]?.id ?? "";
    setActiveYearId(chosenYearId);

    const [freshSession, ensuredClass] = await Promise.all([
      api.getCurrentSession(),
      chosenYearId ? api.ensureActiveClass(chosenYearId) : Promise.resolve(null),
    ]);
    if (freshSession) setSession(freshSession);
    setActiveClass(ensuredClass);

    if (chosenYearId) {
      try {
        const [subjList, tpList, p5List, dashStats, stuList, progMap, eksList, attList] =
          await Promise.all([
            api.listSubjects(),
            api.listTujuanPembelajaran(chosenYearId, undefined, ensuredClass?.grade_level_id),
            api.listP5Projects(chosenYearId),
            ensuredClass ? api.getDashboardStats(chosenYearId, "AKHIR_SEMESTER") : Promise.resolve(null),
            ensuredClass ? api.listStudents(chosenYearId, ensuredClass.id) : Promise.resolve([]),
            ensuredClass
              ? api.listSubjectGradeProgress(chosenYearId, ensuredClass.id, "AKHIR_SEMESTER")
              : Promise.resolve({} as Record<string, number>),
            ensuredClass ? api.listStudentExtracurriculars(ensuredClass.id) : Promise.resolve([]),
            ensuredClass
              ? api.listAttendanceAndNotes(ensuredClass.id, "AKHIR_SEMESTER")
              : Promise.resolve([]),
          ]);
        const tpCounts: Record<string, number> = {};
        for (const tp of tpList) {
          tpCounts[tp.subject_id] = (tpCounts[tp.subject_id] ?? 0) + 1;
        }
        const incompleteStu = stuList.filter(
          (s) =>
            !(
              s.nis?.trim() &&
              s.nisn?.trim() &&
              s.birth_place?.trim() &&
              s.birth_date?.trim() &&
              s.religion?.trim()
            )
        ).length;
        const attFilled = attList.filter((r) => (r.teacher_note ?? "").trim().length > 0).length;

        setSidebarSummary({
          subjects: subjList,
          tpCountBySubject: tpCounts,
          gradeProgressBySubject: progMap,
          studentTotal: stuList.length,
          studentIncompleteCount: incompleteStu,
          p5Projects: p5List,
          ekskulCount: eksList.length,
          attendanceFilledCount: attFilled,
          dashboardStats: dashStats,
        });
        setSubSelection((prev) => ({
          ...prev,
          cpTpSubjectId:
            prev.cpTpSubjectId && subjList.some((s) => s.id === prev.cpTpSubjectId)
              ? prev.cpTpSubjectId
              : subjList[0]?.id ?? "",
          inputNilaiSubjectId:
            prev.inputNilaiSubjectId && subjList.some((s) => s.id === prev.inputNilaiSubjectId)
              ? prev.inputNilaiSubjectId
              : subjList[0]?.id ?? "",
          kokurikulerProjectId:
            prev.kokurikulerProjectId && p5List.some((p) => p.id === prev.kokurikulerProjectId)
              ? prev.kokurikulerProjectId
              : p5List[0]?.id ?? "",
        }));
      } catch {
        // Biarkan halaman tetap berjalan bila salah satu query ringkasan gagal
      }
    }
  }, [session?.user_id, activeYearId]);

  useEffect(() => {
    api
      .getCurrentSession()
      .then((s) => {
        setSession(s);
        const returnPage = consumeReturnPageAfterRefresh();
        if (s?.role === "super_admin") {
          const saved = sessionStorage.getItem(ADMIN_MODE_STORAGE_KEY);
          if (saved === "teacher" || saved === "admin") {
            setAdminMode(saved);
            if (saved === "teacher" && returnPage === "erapor_live_sync") {
              setActivePage("erapor_live_sync");
            } else {
              setActivePage(saved === "admin" ? "admin_users" : "dashboard");
            }
          } else {
            setAdminMode(null);
          }
        } else if (s) {
          setAdminMode("teacher");
          if (returnPage === "erapor_live_sync") {
            setActivePage("erapor_live_sync");
          }
        }
      })
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    if (!session) return;
    loadWorkspaceData();
  }, [session?.user_id, activeYearId, refreshTick]);

  function handleLoginSuccess(loggedInSession: UserSession) {
    setSession(loggedInSession);
    sessionStorage.removeItem(ADMIN_MODE_STORAGE_KEY);
    if (loggedInSession.role === "super_admin") {
      setAdminMode(null);
    } else {
      setAdminMode("teacher");
      setActivePage("dashboard");
    }
  }

  function handleSelectAdminMode(mode: "teacher" | "admin") {
    setHasUnsavedChanges(false);
    setAdminMode(mode);
    sessionStorage.setItem(ADMIN_MODE_STORAGE_KEY, mode);
    setActivePage(mode === "admin" ? "admin_users" : "dashboard");
  }

  function requestNavigate(nextPage: PageId) {
    if (nextPage === activePage) return;
    if (hasUnsavedChanges) {
      setPendingNavAction({ type: "page", page: nextPage });
      return;
    }
    setActivePage(nextPage);
  }

  function requestNavigateSub(
    nextPage: PageId,
    subPatch: Partial<SidebarSubSelection>,
    openStudentModal = false
  ) {
    if (hasUnsavedChanges) {
      setPendingNavAction({ type: "page", page: nextPage, subPatch, openStudentModal });
      return;
    }
    setActivePage(nextPage);
    setSubSelection((prev) => ({ ...prev, ...subPatch }));
    if (openStudentModal) setOpenStudentModalSignal((x) => x + 1);
  }

  function requestYearChange(yearId: string) {
    if (yearId === activeYearId) return;
    if (hasUnsavedChanges) {
      setPendingNavAction({ type: "year", yearId });
      return;
    }
    setActiveYearId(yearId);
  }

  function requestSwitchMode(mode: "teacher" | "admin") {
    if (mode === adminMode) return;
    if (hasUnsavedChanges) {
      setPendingNavAction({ type: "mode", mode });
      return;
    }
    handleSelectAdminMode(mode);
  }

  function confirmPendingNavAction() {
    if (!pendingNavAction) return;
    const action = pendingNavAction;
    setPendingNavAction(null);
    setHasUnsavedChanges(false);
    if (action.type === "page") {
      setActivePage(action.page);
      if (action.subPatch) {
        setSubSelection((prev) => ({ ...prev, ...action.subPatch }));
      }
      if (action.openStudentModal) {
        setOpenStudentModalSignal((x) => x + 1);
      }
    } else if (action.type === "year") {
      setActiveYearId(action.yearId);
    } else if (action.type === "mode") {
      handleSelectAdminMode(action.mode);
    }
  }

  async function handleConfirmLogout() {
    setShowLogoutConfirm(false);
    await api.logout();
    sessionStorage.removeItem(ADMIN_MODE_STORAGE_KEY);
    setSession(null);
    setAdminMode(null);
    setAcademicYears([]);
    setActiveYearId("");
    setActiveClass(null);
    setActivePage("dashboard");
  }

  if (checkingSession) {
    return (
      <LoadingScreen subtitle="Memeriksa sesi akun dan menyiapkan ruang kerja E-RAPORT..." />
    );
  }

  if (!session) {
    return <LoginPage onSuccess={handleLoginSuccess} />;
  }

  // Pilihan Role Login Khusus Super Admin
  if (session.role === "super_admin" && adminMode === null) {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl bg-white rounded-xl border border-[#D6DCE5] overflow-hidden shadow-md">
          <div className="bg-[#0A0E16] px-6 py-4 border-b border-[#232B38] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/favicon.png"
                alt="Logo E-RAPORT"
                className="w-10 h-10 object-contain shrink-0"
              />
              <div>
                <h1 className="font-display font-bold text-base sm:text-lg text-[#E8EEF4]">
                  Selamat Datang, {session.full_name}
                </h1>
                <p className="text-xs text-[#2DD4BF] font-semibold">
                  Akun Anda terdeteksi sebagai Administrator &amp; Guru. Pilih mode masuk:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded border border-[#334155] bg-[#161F2E] px-3 py-1.5 text-xs font-semibold text-[#E8EEF4] hover:bg-rose-600 hover:border-rose-600 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Keluar
            </button>
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => handleSelectAdminMode("teacher")}
              className="group text-left rounded-lg border border-[#D6DCE5] hover:border-[#0F766E] bg-white hover:bg-[#F3F5F8] p-5 transition-colors space-y-2.5"
            >
              <div className="w-10 h-10 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-sm text-[#0A0E16]">
                  Masuk sebagai Guru
                </h2>
                <p className="text-xs text-[#3A4657] mt-1 leading-relaxed">
                  Kelola kelas SD Anda: daftar siswa, CP &amp; TP, nilai, dan ekspor E-Raport SD
                  Dapodik.
                </p>
              </div>
              <div className="text-xs font-bold text-[#0F766E] pt-1">
                Buka Workspace Guru →
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectAdminMode("admin")}
              className="group text-left rounded-lg border border-[#D6DCE5] hover:border-[#0F766E] bg-white hover:bg-[#F3F5F8] p-5 transition-colors space-y-2.5"
            >
              <div className="w-10 h-10 rounded-lg bg-[#0F766E] text-white flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-sm text-[#0A0E16]">
                  Masuk sebagai Admin
                </h2>
                <p className="text-xs text-[#3A4657] mt-1 leading-relaxed">
                  Kelola akun pengguna web: filter peran/status, reset kata sandi, ubah peran, atau
                  hapus akun.
                </p>
              </div>
              <div className="text-xs font-bold text-[#0F766E] pt-1">
                Buka Panel Admin →
              </div>
            </button>
          </div>
        </div>

        <ConfirmDialog
          open={showLogoutConfirm}
          title="Keluar dari Aplikasi"
          message="Yakin ingin keluar dari akun E-RAPORT Anda?"
          confirmLabel="Ya, Keluar"
          tone="warning"
          onConfirm={handleConfirmLogout}
          onCancel={() => setShowLogoutConfirm(false)}
        />
      </div>
    );
  }

  const refresh = () => setRefreshTick((x) => x + 1);
  const currentMode = adminMode ?? "teacher";
  const activeAcademicYear =
    academicYears.find((y) => y.id === activeYearId) ?? null;

  return (
    <>
      <Layout
        session={session}
        adminMode={currentMode}
        onSwitchMode={session.role === "super_admin" ? requestSwitchMode : undefined}
        activePage={activePage}
        onNavigate={requestNavigate}
        onSubNavigate={requestNavigateSub}
        sidebarSummary={sidebarSummary}
        subSelection={subSelection}
        mobileMenuOpen={mobileMenuOpen}
        onMobileMenuOpenChange={setMobileMenuOpen}
        academicYears={academicYears}
        activeYearId={activeYearId}
        onYearChange={requestYearChange}
        activeClass={activeClass}
        onRequestLogout={() => setShowLogoutConfirm(true)}
      >
        {currentMode === "admin" && session.role === "super_admin" ? (
          <AdminUsersPage session={session} />
        ) : (
          <>
            {activePage === "dashboard" && (
              <DashboardPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "school" && (
              <SchoolAndClassPage
                session={session}
                academicYearId={activeYearId}
                activeClass={activeClass}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "academic_years" && (
              <AcademicYearsPage
                onRefresh={refresh}
                onActivatedYear={(id) => {
                  setActiveYearId(id);
                  refresh();
                }}
              />
            )}
            {activePage === "students" && (
              <StudentsPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                filterMode={subSelection.studentsFilter}
                onFilterModeChange={(studentsFilter) =>
                  setSubSelection((prev) => ({ ...prev, studentsFilter }))
                }
                openModalSignal={openStudentModalSignal}
                onNavigate={requestNavigate}
                onRefresh={refresh}
              />
            )}
            {activePage === "subjects" && <SubjectsPage onRefresh={refresh} />}
            {activePage === "cp_tp" && (
              <CpTpPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                selectedSubjectId={subSelection.cpTpSubjectId}
                onSelectSubjectId={(cpTpSubjectId) =>
                  setSubSelection((prev) => ({ ...prev, cpTpSubjectId }))
                }
                activeTab={subSelection.cpTpTab}
                onSelectTab={(cpTpTab) => setSubSelection((prev) => ({ ...prev, cpTpTab }))}
                onOpenSidebar={() => setMobileMenuOpen(true)}
                onRefresh={refresh}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "erapor_live_sync" && (
              <EraporLiveSyncPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                mode={subSelection.liveSyncMode}
                onModeChange={(liveSyncMode) =>
                  setSubSelection((prev) => ({ ...prev, liveSyncMode }))
                }
                onRefreshParent={refresh}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "erapor_export" && (
              <EraporExportPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                focusSection={subSelection.exportSection}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "input_nilai" && (
              <InputNilaiPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                selectedSubjectId={subSelection.inputNilaiSubjectId}
                onOpenSidebar={() => setMobileMenuOpen(true)}
                onNavigate={requestNavigate}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "kokurikuler" && (
              <KokurikulerPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                selectedProjectId={subSelection.kokurikulerProjectId}
                onOpenSidebar={() => setMobileMenuOpen(true)}
                onNavigate={requestNavigate}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "ekstrakurikuler" && (
              <EkstrakurikulerPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onRefresh={refresh}
              />
            )}
            {activePage === "kehadiran" && (
              <KehadiranNotesPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                filterMode={subSelection.kehadiranFilter}
                onNavigate={requestNavigate}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "rapor_semester" && (
              <RaporViewPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "rekap_nilai" && (
              <RekapNilaiPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "buku_induk" && (
              <BukuIndukPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={requestNavigate}
              />
            )}
          </>
        )}
      </Layout>

      <ConfirmDialog
        open={pendingNavAction !== null}
        title="Perubahan Belum Disimpan"
        message="Anda memiliki perubahan pada halaman ini yang belum disimpan. Jika berpindah sekarang, perubahan yang belum disimpan akan hilang."
        confirmLabel="Buang Perubahan & Pindah"
        cancelLabel="Tetap di Halaman Ini"
        tone="warning"
        onConfirm={confirmPendingNavAction}
        onCancel={() => setPendingNavAction(null)}
      />

      <ConfirmDialog
        open={showLogoutConfirm}
        title="Keluar dari Aplikasi"
        message="Yakin ingin keluar dari akun E-RAPORT Anda? Pastikan seluruh perubahan nilai yang belum tersimpan telah disimpan."
        confirmLabel="Ya, Keluar"
        tone="warning"
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </>
  );
}
export default App;
