import { useCallback, useEffect, useState } from "react";
import { GraduationCap, LogOut, ShieldCheck } from "lucide-react";
import { api } from "./api/webApi";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { Layout } from "./components/Layout";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { EraporExportPage } from "./pages/EraporExportPage";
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
import type { AcademicYear, ClassGroup, PageId, UserSession } from "./types";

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
  }, [session?.user_id, activeYearId]);

  useEffect(() => {
    api
      .getCurrentSession()
      .then((s) => {
        setSession(s);
        if (s?.role === "super_admin") {
          const saved = sessionStorage.getItem(ADMIN_MODE_STORAGE_KEY);
          if (saved === "teacher" || saved === "admin") {
            setAdminMode(saved);
            setActivePage(saved === "admin" ? "admin_users" : "dashboard");
          } else {
            setAdminMode(null);
          }
        } else if (s) {
          setAdminMode("teacher");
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
    setAdminMode(mode);
    sessionStorage.setItem(ADMIN_MODE_STORAGE_KEY, mode);
    setActivePage(mode === "admin" ? "admin_users" : "dashboard");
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
      <div className="min-h-screen flex items-center justify-center bg-wan-mist text-wan-slate text-sm">
        Memuat ruang kerja E-RAPORT...
      </div>
    );
  }

  if (!session) {
    return <LoginPage onSuccess={handleLoginSuccess} />;
  }

  // Pilihan Role Login Khusus Super Admin
  if (session.role === "super_admin" && adminMode === null) {
    return (
      <div className="min-h-screen bg-[#DBEAFE] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl bg-white rounded-lg border-2 border-sky-300 overflow-hidden shadow-md">
          <div className="bg-sky-600 px-6 py-4 border-b-2 border-sky-700 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/favicon.png"
                alt="Logo E-RAPORT"
                className="w-10 h-10 rounded-lg object-cover shrink-0 border-2 border-white"
              />
              <div>
                <h1 className="font-display font-bold text-base sm:text-lg text-white">
                  Selamat Datang, {session.full_name}
                </h1>
                <p className="text-xs text-sky-100 font-semibold">
                  Akun Anda terdeteksi sebagai Administrator &amp; Guru. Pilih mode masuk:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-600 hover:text-white transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Keluar
            </button>
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => handleSelectAdminMode("teacher")}
              className="group text-left rounded-lg border-2 border-sky-200 hover:border-sky-600 bg-sky-50 hover:bg-sky-100 p-5 transition-colors space-y-2.5"
            >
              <div className="w-10 h-10 rounded-lg bg-sky-600 text-white flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-sm text-wan-ink">
                  Masuk sebagai Guru
                </h2>
                <p className="text-xs text-wan-slate mt-1 leading-relaxed">
                  Kelola kelas SD Anda: daftar siswa, CP &amp; TP, nilai, dan ekspor E-Raport SD
                  Dapodik.
                </p>
              </div>
              <div className="text-xs font-bold text-sky-700 pt-1">
                Buka Workspace Guru →
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectAdminMode("admin")}
              className="group text-left rounded-lg border-2 border-violet-200 hover:border-violet-600 bg-violet-50 hover:bg-violet-100 p-5 transition-colors space-y-2.5"
            >
              <div className="w-10 h-10 rounded-lg bg-violet-600 text-white flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-sm text-wan-ink">
                  Masuk sebagai Admin
                </h2>
                <p className="text-xs text-wan-slate mt-1 leading-relaxed">
                  Kelola akun pengguna web: filter peran/status, reset kata sandi, ubah peran, atau
                  hapus akun.
                </p>
              </div>
              <div className="text-xs font-bold text-violet-700 pt-1">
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
        onSwitchMode={session.role === "super_admin" ? handleSelectAdminMode : undefined}
        activePage={activePage}
        onNavigate={setActivePage}
        academicYears={academicYears}
        activeYearId={activeYearId}
        onYearChange={(id) => {
          setActiveYearId(id);
        }}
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
                onNavigate={setActivePage}
              />
            )}
            {activePage === "school" && (
              <SchoolAndClassPage
                session={session}
                academicYearId={activeYearId}
                activeClass={activeClass}
                onRefresh={refresh}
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
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "subjects" && <SubjectsPage onRefresh={refresh} />}
            {activePage === "cp_tp" && (
              <CpTpPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onRefresh={refresh}
                onNavigate={setActivePage}
              />
            )}
            {activePage === "erapor_export" && (
              <EraporExportPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={setActivePage}
              />
            )}
            {activePage === "input_nilai" && (
              <InputNilaiPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "kokurikuler" && (
              <KokurikulerPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "ekstrakurikuler" && (
              <EkstrakurikulerPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "kehadiran" && (
              <KehadiranNotesPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "rapor_semester" && (
              <RaporViewPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                activeYear={activeAcademicYear}
                onNavigate={setActivePage}
              />
            )}
            {activePage === "rekap_nilai" && (
              <RekapNilaiPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
              />
            )}
            {activePage === "buku_induk" && (
              <BukuIndukPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
              />
            )}
          </>
        )}
      </Layout>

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
