import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { GraduationCap, LogOut, ShieldCheck } from "lucide-react";
import { getSupabase, hasSupabaseEnv } from "./api/supabaseClient";
import { api } from "./api/webApi";
import { AlertBanner } from "./components/AlertBanner";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { consumeReturnPageAfterRefresh } from "./utils/eraporExtensionBridge";
import { hasFeatureAccess, isAdminPanelRole, isSuperAdminRole } from "./utils/featureFlags";
import { trackAppVisit } from "./utils/visitorTracker";
import { Layout } from "./components/Layout";
import { LoadingScreen } from "./components/LoadingScreen";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import type { AcademicYear, ClassGroup, PageId, UserSession } from "./types";

const AccountSettingsPage = lazy(() =>
  import("./pages/AccountSettingsPage").then((m) => ({ default: m.AccountSettingsPage }))
);
const AdminFeaturesPage = lazy(() =>
  import("./pages/AdminFeaturesPage").then((m) => ({ default: m.AdminFeaturesPage }))
);
const AdminMaintenancePage = lazy(() =>
  import("./pages/AdminMaintenancePage").then((m) => ({ default: m.AdminMaintenancePage }))
);
const AdminBackupPage = lazy(() =>
  import("./pages/AdminBackupPage").then((m) => ({ default: m.AdminBackupPage }))
);
const AdminUsersPage = lazy(() =>
  import("./pages/AdminUsersPage").then((m) => ({ default: m.AdminUsersPage }))
);
const AdminStatsPage = lazy(() =>
  import("./pages/AdminStatsPage").then((m) => ({ default: m.AdminStatsPage }))
);
const EraporExportPage = lazy(() =>
  import("./pages/EraporExportPage").then((m) => ({ default: m.EraporExportPage }))
);
const EraporLiveSyncPage = lazy(() =>
  import("./pages/EraporLiveSyncPage").then((m) => ({ default: m.EraporLiveSyncPage }))
);
const InputNilaiPage = lazy(() =>
  import("./pages/GradingPages").then((m) => ({ default: m.InputNilaiPage }))
);
const KokurikulerPage = lazy(() =>
  import("./pages/GradingPages").then((m) => ({ default: m.KokurikulerPage }))
);
const EkstrakurikulerPage = lazy(() =>
  import("./pages/GradingPages").then((m) => ({ default: m.EkstrakurikulerPage }))
);
const KehadiranNotesPage = lazy(() =>
  import("./pages/GradingPages").then((m) => ({ default: m.KehadiranNotesPage }))
);
const SchoolAndClassPage = lazy(() =>
  import("./pages/MasterPages").then((m) => ({ default: m.SchoolAndClassPage }))
);
const AcademicYearsPage = lazy(() =>
  import("./pages/MasterPages").then((m) => ({ default: m.AcademicYearsPage }))
);
const StudentsPage = lazy(() =>
  import("./pages/MasterPages").then((m) => ({ default: m.StudentsPage }))
);
const SubjectsPage = lazy(() =>
  import("./pages/MasterPages").then((m) => ({ default: m.SubjectsPage }))
);
const CpTpPage = lazy(() =>
  import("./pages/MasterPages").then((m) => ({ default: m.CpTpPage }))
);
const RaporViewPage = lazy(() =>
  import("./pages/ReportPages").then((m) => ({ default: m.RaporViewPage }))
);
const RekapNilaiPage = lazy(() =>
  import("./pages/ReportPages").then((m) => ({ default: m.RekapNilaiPage }))
);
const BukuIndukPage = lazy(() =>
  import("./pages/ReportPages").then((m) => ({ default: m.BukuIndukPage }))
);
const PusatDownloadPage = lazy(() =>
  import("./pages/PusatDownloadPage").then((m) => ({ default: m.PusatDownloadPage }))
);
const StandalonePreviewPage = lazy(() =>
  import("./pages/StandalonePreviewPage").then((m) => ({ default: m.StandalonePreviewPage }))
);

function RouteSuspenseFallback() {
  return (
    <div className="rounded-xl bg-white border border-wan-line p-8 flex items-center justify-center gap-2.5 text-xs font-semibold text-wan-slate">
      <div className="w-4 h-4 rounded-full border-2 border-[#0F766E] border-t-transparent animate-spin" />
      <span>Memuat halaman...</span>
    </div>
  );
}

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
  const [workspaceErr, setWorkspaceErr] = useState<string | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingNavAction, setPendingNavAction] = useState<
    | { type: "page"; page: PageId }
    | { type: "year"; yearId: string }
    | { type: "mode"; mode: "teacher" | "admin" }
    | null
  >(null);
  const workspaceSeqRef = useRef(0);
  const autoSelectedYearRef = useRef<string | null>(null);
  const sessionUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    sessionUserIdRef.current = session?.user_id ?? null;
  }, [session?.user_id]);

  useEffect(() => {
    if (checkingSession) return;
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("preview_doc")) {
      return;
    }
    const trackedPage = !session
      ? "login"
      : isAdminPanelRole(session.role) && adminMode === null
      ? "admin_mode_select"
      : activePage;
    void trackAppVisit({
      pageId: trackedPage,
      userId: session?.user_id ?? null,
      isPageChange: true,
    });
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void trackAppVisit({
          pageId: trackedPage,
          userId: session?.user_id ?? null,
          isPageChange: false,
          force: true,
        });
      }
    }, 240_000);
    return () => window.clearInterval(timer);
  }, [checkingSession, session?.user_id, session?.role, adminMode, activePage]);

  const clearLocalSessionState = useCallback(() => {
    sessionStorage.removeItem(ADMIN_MODE_STORAGE_KEY);
    setSession(null);
    setAdminMode(null);
    setAcademicYears([]);
    setActiveYearId("");
    setActiveClass(null);
    setWorkspaceErr(null);
    setHasUnsavedChanges(false);
    setPendingNavAction(null);
    setActivePage("dashboard");
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!session || adminMode !== "teacher") return;
    const seq = ++workspaceSeqRef.current;
    setWorkspaceErr(null);
    try {
      const years = await api.listAcademicYears();
      if (seq !== workspaceSeqRef.current) return;
      setAcademicYears(years);
      const chosenYearId =
        activeYearId && years.some((y) => y.id === activeYearId)
          ? activeYearId
          : years.find((y) => y.is_active)?.id ?? years[0]?.id ?? "";
      if (chosenYearId !== activeYearId) {
        autoSelectedYearRef.current = chosenYearId;
        setActiveYearId(chosenYearId);
      }

      const [freshSession, ensuredClass] = await Promise.all([
        api.getCurrentSession(true),
        chosenYearId ? api.ensureActiveClass(chosenYearId) : Promise.resolve(null),
      ]);
      if (seq !== workspaceSeqRef.current) return;
      if (!freshSession) {
        clearLocalSessionState();
        return;
      }
      setSession(freshSession);
      setActiveClass(ensuredClass);
    } catch (e) {
      if (seq !== workspaceSeqRef.current) return;
      setWorkspaceErr(
        e instanceof Error ? e.message : "Gagal memuat data kelas & tahun ajaran aktif."
      );
    }
  }, [session?.user_id, adminMode, activeYearId, clearLocalSessionState]);

  useEffect(() => {
    api
      .getCurrentSession()
      .then((s) => {
        setSession(s);
        const returnPage = consumeReturnPageAfterRefresh();
        if (isAdminPanelRole(s?.role)) {
          const saved = sessionStorage.getItem(ADMIN_MODE_STORAGE_KEY);
          if (saved === "teacher" || saved === "admin") {
            setAdminMode(saved);
            if (
              saved === "teacher" &&
              returnPage === "erapor_live_sync" &&
              hasFeatureAccess(s, "erapor_live_sync")
            ) {
              setActivePage("erapor_live_sync");
            } else if (
              saved === "admin" &&
              returnPage === "admin_maintenance" &&
              isSuperAdminRole(s?.role)
            ) {
              setActivePage("admin_maintenance");
            } else {
              setActivePage(saved === "admin" ? "admin_users" : "dashboard");
            }
          } else {
            setAdminMode(null);
          }
        } else if (s) {
          setAdminMode("teacher");
          if (returnPage === "erapor_live_sync" && hasFeatureAccess(s, "erapor_live_sync")) {
            setActivePage("erapor_live_sync");
          }
        }
      })
      .catch(() => {
        setSession(null);
      })
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    if (!hasSupabaseEnv) return;
    const sb = getSupabase();
    const { data } = sb.auth.onAuthStateChange((event, authSession) => {
      if (event === "SIGNED_OUT" || !authSession?.user) {
        if (sessionUserIdRef.current) {
          clearLocalSessionState();
        }
        return;
      }
      if (
        sessionUserIdRef.current &&
        authSession.user.id !== sessionUserIdRef.current
      ) {
        // Pengguna berganti akun di tab lain
        api
          .getCurrentSession(true)
          .then((latest) => {
            if (!latest) {
              clearLocalSessionState();
              return;
            }
            setSession(latest);
            setAcademicYears([]);
            setActiveYearId("");
            setActiveClass(null);
            setHasUnsavedChanges(false);
            setPendingNavAction(null);
            if (isAdminPanelRole(latest.role)) {
              setAdminMode(null);
            } else {
              setAdminMode("teacher");
              setActivePage("dashboard");
            }
          })
          .catch(() => {
            // Biarkan sesi diverifikasi ulang pada aksi berikutnya
          });
      }
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, [clearLocalSessionState]);

  useEffect(() => {
    if (!session || adminMode !== "teacher") return;
    if (autoSelectedYearRef.current !== null && autoSelectedYearRef.current === activeYearId) {
      autoSelectedYearRef.current = null;
      return;
    }
    loadWorkspaceData();
  }, [session?.user_id, adminMode, activeYearId, refreshTick, loadWorkspaceData]);

  function handleLoginSuccess(loggedInSession: UserSession) {
    setSession(loggedInSession);
    sessionStorage.removeItem(ADMIN_MODE_STORAGE_KEY);
    if (isAdminPanelRole(loggedInSession.role)) {
      setAdminMode(null);
    } else {
      setAdminMode("teacher");
      setActivePage("dashboard");
    }
  }

  const refreshSession = useCallback(async () => {
    try {
      const latest = await api.getCurrentSession(true);
      if (!latest) {
        clearLocalSessionState();
        return;
      }
      setSession(latest);
      if (
        activePage === "erapor_live_sync" &&
        !hasFeatureAccess(latest, "erapor_live_sync")
      ) {
        setActivePage("dashboard");
      }
    } catch {
      // Abaikan jika gagal memuat ulang sementara
    }
  }, [activePage, clearLocalSessionState]);

  function handleSelectAdminMode(mode: "teacher" | "admin") {
    setHasUnsavedChanges(false);
    setAdminMode(mode);
    sessionStorage.setItem(ADMIN_MODE_STORAGE_KEY, mode);
    setActivePage(mode === "admin" ? "admin_users" : "dashboard");
    if (mode === "teacher") {
      void refreshSession();
    }
  }

  function requestNavigate(nextPage: PageId) {
    if (
      nextPage === "erapor_live_sync" &&
      !hasFeatureAccess(session, "erapor_live_sync")
    ) {
      return;
    }
    if ((nextPage === "admin_users" || nextPage === "admin_stats") && !isAdminPanelRole(session?.role)) {
      return;
    }
    if (
      (nextPage === "admin_features" ||
        nextPage === "admin_maintenance" ||
        nextPage === "admin_backup") &&
      !isSuperAdminRole(session?.role)
    ) {
      return;
    }
    if (nextPage === activePage) return;
    if (hasUnsavedChanges) {
      setPendingNavAction({ type: "page", page: nextPage });
      return;
    }
    setActivePage(nextPage);
  }

  function requestYearChange(yearId: string) {
    if (yearId === activeYearId) return;
    if (hasUnsavedChanges) {
      setPendingNavAction({ type: "year", yearId });
      return;
    }
    setActiveClass(null);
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
    } else if (action.type === "year") {
      setActiveClass(null);
      setActiveYearId(action.yearId);
    } else if (action.type === "mode") {
      handleSelectAdminMode(action.mode);
    }
  }

  async function handleConfirmLogout() {
    setShowLogoutConfirm(false);
    setHasUnsavedChanges(false);
    setPendingNavAction(null);
    try {
      await api.logout();
    } catch {
      // Tetap bersihkan sesi lokal walau koneksi terputus
    } finally {
      sessionStorage.removeItem(ADMIN_MODE_STORAGE_KEY);
      setSession(null);
      setAdminMode(null);
      setAcademicYears([]);
      setActiveYearId("");
      setActiveClass(null);
      setWorkspaceErr(null);
      setActivePage("dashboard");
    }
  }

  if (checkingSession) {
    return (
      <LoadingScreen subtitle="Memeriksa sesi akun dan menyiapkan ruang kerja E-Raport WanDrone..." />
    );
  }

  if (!session) {
    return <LoginPage onSuccess={handleLoginSuccess} />;
  }

  const previewSearchParams = new URLSearchParams(window.location.search);
  const previewDocId = previewSearchParams.get("preview_doc");
  if (previewDocId) {
    return (
      <Suspense fallback={<LoadingScreen subtitle="Menyiapkan layar pratinjau dokumen..." />}>
        <StandalonePreviewPage
          session={session}
          initialDocId={previewDocId}
          initialYearId={previewSearchParams.get("yearId") ?? undefined}
          initialClassId={previewSearchParams.get("classId") ?? undefined}
          initialStudentId={previewSearchParams.get("studentId") ?? undefined}
          initialSubjectId={previewSearchParams.get("subjectId") ?? undefined}
          initialPaperSize={previewSearchParams.get("paperSize") === "F4" ? "F4" : "A4"}
        />
      </Suspense>
    );
  }

  // Pilihan Role Login Khusus Super Admin & Admin
  if (isAdminPanelRole(session.role) && adminMode === null) {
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
                  Kelola kelas SD Anda: daftar siswa, CP &amp; TP, nilai, dan integrasi E-Daport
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
                  {isSuperAdminRole(session.role) ? "Masuk sebagai Super Admin" : "Masuk sebagai Admin"}
                </h2>
                <p className="text-xs text-[#3A4657] mt-1 leading-relaxed">
                  {isSuperAdminRole(session.role)
                    ? "Kendali penuh: kelola semua akun & peran, atur rilis fitur, serta Pemeliharaan sistem."
                    : "Kelola akun Guru (Pengguna biasa): cari akun, reset kata sandi, aktif/nonaktifkan, atau hapus."}
                </p>
              </div>
              <div className="text-xs font-bold text-[#0F766E] pt-1">
                {isSuperAdminRole(session.role) ? "Buka Panel Super Admin →" : "Buka Panel Admin →"}
              </div>
            </button>
          </div>
        </div>

        <ConfirmDialog
          open={showLogoutConfirm}
          title="Keluar dari Aplikasi"
          message="Yakin ingin keluar dari akun E-Raport WanDrone Anda?"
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
  const syncedActiveClass =
    activeClass && (!activeYearId || activeClass.academic_year_id === activeYearId)
      ? activeClass
      : null;

  return (
    <>
      <Layout
        session={session}
        adminMode={currentMode}
        onSwitchMode={isAdminPanelRole(session.role) ? requestSwitchMode : undefined}
        activePage={activePage}
        onNavigate={requestNavigate}
        academicYears={academicYears}
        activeYearId={activeYearId}
        onYearChange={requestYearChange}
        activeClass={syncedActiveClass}
        onRequestLogout={() => setShowLogoutConfirm(true)}
      >
        {workspaceErr && (
          <div className="mb-3 no-print">
            <AlertBanner
              tone="error"
              message={workspaceErr}
              onClose={() => setWorkspaceErr(null)}
            />
          </div>
        )}
        <Suspense fallback={<RouteSuspenseFallback />}>
        {activePage === "account_settings" ? (
          <AccountSettingsPage
            session={session}
            onSessionRefresh={refreshSession}
            onAccountClosed={clearLocalSessionState}
            onDirtyChange={setHasUnsavedChanges}
          />
        ) : currentMode === "admin" && isAdminPanelRole(session.role) ? (
          activePage === "admin_stats" ? (
            <AdminStatsPage session={session} />
          ) : activePage === "admin_features" && isSuperAdminRole(session.role) ? (
            <AdminFeaturesPage session={session} onSessionRefresh={refreshSession} />
          ) : activePage === "admin_maintenance" && isSuperAdminRole(session.role) ? (
            <AdminMaintenancePage />
          ) : activePage === "admin_backup" && isSuperAdminRole(session.role) ? (
            <AdminBackupPage />
          ) : (
            <AdminUsersPage session={session} onSessionRefresh={refreshSession} />
          )
        ) : (
          <>
            {activePage === "dashboard" && (
              <DashboardPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "school" && (
              <SchoolAndClassPage
                session={session}
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "academic_years" && (
              <AcademicYearsPage
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
                onActivatedYear={(id) => {
                  setActiveClass(null);
                  if (id === activeYearId) {
                    refresh();
                  } else {
                    setActiveYearId(id);
                  }
                }}
              />
            )}
            {activePage === "students" && (
              <StudentsPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onRefresh={refresh}
              />
            )}
            {activePage === "subjects" && (
              <SubjectsPage
                activeYear={activeAcademicYear}
                onRefresh={refresh}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "cp_tp" && (
              <CpTpPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onRefresh={refresh}
                onNavigate={requestNavigate}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "erapor_live_sync" &&
              hasFeatureAccess(session, "erapor_live_sync") && (
                <EraporLiveSyncPage
                  academicYearId={activeYearId}
                  activeClass={syncedActiveClass}
                  activeYear={activeAcademicYear}
                  teacherFullName={session.full_name}
                  schoolId={session.school_id}
                  userId={session.user_id}
                  onNavigate={requestNavigate}
                  onRefresh={refresh}
                  onDirtyChange={setHasUnsavedChanges}
                />
              )}
            {activePage === "erapor_export" && (
              <EraporExportPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "input_nilai" && (
              <InputNilaiPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "kokurikuler" && (
              <KokurikulerPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "ekstrakurikuler" && (
              <EkstrakurikulerPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "kehadiran" && (
              <KehadiranNotesPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onRefresh={refresh}
                onDirtyChange={setHasUnsavedChanges}
              />
            )}
            {activePage === "rapor_semester" && (
              <RaporViewPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                onNavigate={requestNavigate}
                onRefresh={refresh}
              />
            )}
            {activePage === "rekap_nilai" && (
              <RekapNilaiPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                session={session}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "buku_induk" && (
              <BukuIndukPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                onNavigate={requestNavigate}
              />
            )}
            {activePage === "pusat_download" && (
              <PusatDownloadPage
                academicYearId={activeYearId}
                activeClass={syncedActiveClass}
                activeYear={activeAcademicYear}
                session={session}
                onNavigate={requestNavigate}
              />
            )}
          </>
        )}
        </Suspense>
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
        message="Yakin ingin keluar dari akun E-Raport WanDrone Anda? Pastikan seluruh perubahan yang belum tersimpan telah disimpan."
        confirmLabel="Ya, Keluar"
        tone="warning"
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </>
  );
}
export default App;
