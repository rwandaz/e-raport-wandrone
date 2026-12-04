import { useCallback, useEffect, useState } from "react";
import { isTauriRuntime } from "./api/supabaseClient";
import { api } from "./api/tauri";
import { Layout } from "./components/Layout";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { DashboardPage } from "./pages/DashboardPage";
import {
  EkstrakurikulerPage,
  InputNilaiPage,
  KehadiranNotesPage,
  KokurikulerP5Page,
} from "./pages/GradingPages";
import { LoginPage } from "./pages/LoginPage";
import {
  AcademicYearsPage,
  CpTpPage,
  SchoolSettingsPage,
  StudentsAndClassesPage,
  SubjectsPage,
} from "./pages/MasterPages";
import { BukuIndukPage, RaporViewPage, RekapNilaiPage } from "./pages/ReportPages";
import { SyncAndBackupPage } from "./pages/SyncAndBackupPage";
import { TpTersimpanPage } from "./pages/TpTersimpanPage";
import type {
  AcademicYear,
  DashboardStats,
  PageId,
  PeriodType,
  UserSession,
} from "./types";

export function App() {
  const [session, setSession] = useState<UserSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<PageId>("dashboard");
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [activeYearId, setActiveYearId] = useState<string>("");
  const [periodType, setPeriodType] = useState<PeriodType>("AKHIR_SEMESTER");
  const [stats, setStats] = useState<DashboardStats | null>(null);

  useEffect(() => {
    api
      .getCurrentSession()
      .then((s) => {
        if (!s) {
          setInitError("Profil sekolah lokal belum ditemukan di database.");
        }
        setSession(s);
      })
      .catch((err) => setInitError(String(err)))
      .finally(() => setCheckingSession(false));
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!session) return;
    const [freshSession, years] = await Promise.all([
      api.getCurrentSession(),
      api.listAcademicYears(),
    ]);
    if (freshSession) {
      setSession(freshSession);
    }
    setAcademicYears(years);
    const currentYearId =
      activeYearId || years.find((y) => y.is_active)?.id || years[0]?.id || "";
    if (!activeYearId && currentYearId) {
      setActiveYearId(currentYearId);
    }
    if (currentYearId) {
      const dash = await api.getDashboardStats(currentYearId, periodType);
      setStats(dash);
    }
  }, [session?.school_id, activeYearId, periodType]);

  useEffect(() => {
    if (session) {
      loadWorkspaceData();
    }
  }, [session?.school_id, activeYearId, periodType]);

  async function handleLogout() {
    await api.logout();
    setSession(null);
    setStats(null);
    setAcademicYears([]);
    setActiveYearId("");
    setActivePage("dashboard");
  }

  function handleSelectPage(page: PageId) {
    if (page === "rapor_tengah") setPeriodType("TENGAH_SEMESTER");
    if (page === "rapor_semester") setPeriodType("AKHIR_SEMESTER");
    setActivePage(page);
  }

  if (checkingSession) {
    return (
      <div className="wan-boot-splash">
        <div className="wan-boot-logo">ER</div>
        <div className="text-center">
          <div className="wan-boot-title">E-RAPORT By WanDrone APP</div>
          <div className="wan-boot-sub">Menyiapkan ruang kerja...</div>
        </div>
        <div className="wan-boot-bar">
          <div className="wan-boot-bar-fill" />
        </div>
      </div>
    );
  }

  if (!session) {
    if (!isTauriRuntime()) {
      return <LoginPage onLoginSuccess={(s) => setSession(s)} />;
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-wan-ink text-wan-inkDark p-6">
        <div className="max-w-md w-full rounded-lg border border-white/15 bg-white/5 p-6 text-center space-y-2">
          <div className="font-display text-lg font-bold text-wan-teal">
            Gagal Memuat Database Lokal
          </div>
          <p className="text-xs text-wan-mutedDark">{initError || "Terjadi kesalahan inisialisasi."}</p>
        </div>
      </div>
    );
  }

  return (
    <Layout
      session={session}
      activePage={activePage}
      onSelectPage={handleSelectPage}
      academicYears={academicYears}
      activeYearId={activeYearId}
      onChangeYear={(id) => setActiveYearId(id)}
      periodType={periodType}
      onChangePeriod={(p) => setPeriodType(p)}
      onLogout={handleLogout}
    >
      {activePage === "dashboard" && (
        <DashboardPage session={session} stats={stats} onNavigate={handleSelectPage} />
      )}
      {activePage === "school" && (
        <SchoolSettingsPage onRefresh={loadWorkspaceData} />
      )}
      {activePage === "academic_years" && (
        <AcademicYearsPage onRefresh={loadWorkspaceData} />
      )}
      {activePage === "students" && activeYearId && (
        <StudentsAndClassesPage
          academicYearId={activeYearId}
          onRefresh={loadWorkspaceData}
        />
      )}
      {activePage === "subjects" && (
        <SubjectsPage onRefresh={loadWorkspaceData} />
      )}
      {activePage === "cp_tp" && activeYearId && (
        <CpTpPage
          academicYearId={activeYearId}
          onRefresh={loadWorkspaceData}
          onNavigate={handleSelectPage}
        />
      )}
      {activePage === "tp_tersimpan" && activeYearId && (
        <TpTersimpanPage
          academicYearId={activeYearId}
          onRefresh={loadWorkspaceData}
          onNavigate={handleSelectPage}
        />
      )}
      {activePage === "input_nilai" && activeYearId && (
        <InputNilaiPage
          academicYearId={activeYearId}
          periodType={periodType}
          onRefresh={loadWorkspaceData}
        />
      )}
      {activePage === "kokurikuler" && activeYearId && (
        <KokurikulerP5Page
          academicYearId={activeYearId}
          onRefresh={loadWorkspaceData}
        />
      )}
      {activePage === "ekstrakurikuler" && activeYearId && (
        <EkstrakurikulerPage
          academicYearId={activeYearId}
          onRefresh={loadWorkspaceData}
        />
      )}
      {activePage === "kehadiran" && activeYearId && (
        <KehadiranNotesPage
          academicYearId={activeYearId}
          periodType={periodType}
          onRefresh={loadWorkspaceData}
        />
      )}
      {(activePage === "rapor_tengah" || activePage === "rapor_semester") &&
        activeYearId && (
          <RaporViewPage
            academicYearId={activeYearId}
            periodType={
              activePage === "rapor_tengah" ? "TENGAH_SEMESTER" : "AKHIR_SEMESTER"
            }
            onRefresh={loadWorkspaceData}
          />
        )}
      {activePage === "buku_induk" && activeYearId && (
        <BukuIndukPage academicYearId={activeYearId} />
      )}
      {activePage === "rekap_nilai" && activeYearId && (
        <RekapNilaiPage academicYearId={activeYearId} periodType={periodType} />
      )}
      {activePage === "backup_lokal" && (
        <SyncAndBackupPage onRefresh={loadWorkspaceData} />
      )}
      {activePage === "admin_users" && session.role === "super_admin" && (
        <AdminUsersPage />
      )}
    </Layout>
  );
}

export default App;
