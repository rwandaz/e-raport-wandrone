import { useCallback, useEffect, useState } from "react";
import { GraduationCap, LogOut, ShieldCheck } from "lucide-react";
import { api } from "./api/webApi";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { Layout } from "./components/Layout";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { CpExplorerPage } from "./pages/CpExplorerPage";
import { DashboardPage } from "./pages/DashboardPage";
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
  const [preselectSubCode, setPreselectSubCode] = useState<string | null>(null);
  const [preselectCpId, setPreselectCpId] = useState<string | null>(null);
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
      <div className="min-h-screen flex items-center justify-center bg-wan-ink text-slate-300 text-sm">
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
      <div className="min-h-screen bg-wan-ink flex items-center justify-center p-6">
        <div className="w-full max-w-2xl bg-white rounded border border-wan-line overflow-hidden">
          <div className="bg-slate-900 px-7 py-5 border-b border-white/10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/favicon.png"
                alt="Logo WanDrone"
                className="w-10 h-10 rounded border border-wan-teal/40 object-cover"
              />
              <div>
                <h1 className="font-display font-bold text-lg text-white">
                  Selamat Datang, {session.full_name}
                </h1>
                <p className="text-xs text-wan-teal">
                  Akun Anda terdeteksi sebagai Administrator &amp; Guru. Pilih mode masuk:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:text-white hover:bg-white/10"
            >
              <LogOut className="w-3.5 h-3.5" /> Keluar
            </button>
          </div>

          <div className="p-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => handleSelectAdminMode("teacher")}
              className="group text-left rounded border-2 border-wan-line hover:border-wan-tealDeep bg-white hover:bg-teal-50/40 p-6 transition-colors space-y-3"
            >
              <div className="w-11 h-11 rounded bg-teal-50 border border-teal-200 text-wan-tealDeep flex items-center justify-center group-hover:bg-wan-teal group-hover:text-wan-ink transition-colors">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-wan-ink">
                  Masuk sebagai Guru
                </h2>
                <p className="text-xs text-wan-slate mt-1 leading-relaxed">
                  Kelola kelas SD Anda: daftar siswa, tujuan pembelajaran, nilai intrakurikuler,
                  kokurikuler, dan cetak rapor siswa.
                </p>
              </div>
              <div className="text-xs font-bold text-wan-tealDeep pt-1">
                Buka Workspace Guru →
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectAdminMode("admin")}
              className="group text-left rounded border-2 border-wan-line hover:border-amber-500 bg-white hover:bg-amber-50/40 p-6 transition-colors space-y-3"
            >
              <div className="w-11 h-11 rounded bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center group-hover:bg-amber-500 group-hover:text-white transition-colors">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-wan-ink">
                  Masuk sebagai Admin
                </h2>
                <p className="text-xs text-wan-slate mt-1 leading-relaxed">
                  Kelola akun pengguna web E-RAPORT: pantau pendaftaran mandiri, reset kata sandi,
                  aktifkan/nonaktifkan, atau hapus akun.
                </p>
              </div>
              <div className="text-xs font-bold text-amber-700 pt-1">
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
          setActiveClass(null);
        }}
        activeClass={activeClass}
        onRequestLogout={() => setShowLogoutConfirm(true)}
      >
        {currentMode === "admin" && session.role === "super_admin" ? (
          <AdminUsersPage />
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
            {activePage === "academic_years" && <AcademicYearsPage onRefresh={refresh} />}
            {activePage === "students" && (
              <StudentsPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "subjects" && <SubjectsPage onRefresh={refresh} />}
            {activePage === "cp_explore" && (
              <CpExplorerPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
                onNavigateToTp={(subjectCode, cpId) => {
                  setPreselectSubCode(subjectCode);
                  setPreselectCpId(cpId);
                  setActivePage("cp_tp");
                }}
              />
            )}
            {activePage === "cp_tp" && (
              <CpTpPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                preselectedSubjectCode={preselectSubCode}
                preselectedCpId={preselectCpId}
                onClearPreselect={() => {
                  setPreselectSubCode(null);
                  setPreselectCpId(null);
                }}
                onRefresh={refresh}
                onNavigate={setActivePage}
              />
            )}
            {activePage === "input_nilai" && (
              <InputNilaiPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "kokurikuler" && (
              <KokurikulerPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "ekstrakurikuler" && (
              <EkstrakurikulerPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "kehadiran" && (
              <KehadiranNotesPage
                academicYearId={activeYearId}
                activeClass={activeClass}
                onNavigate={setActivePage}
                onRefresh={refresh}
              />
            )}
            {activePage === "rapor_semester" && (
              <RaporViewPage
                academicYearId={activeYearId}
                activeClass={activeClass}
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
