import { useEffect, useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Power,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
} from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ActionLoadingBar } from "../components/LoadingScreen";
import type { AdminUserRecord, FeatureKey, UserSession } from "../types";
import { formatDateId } from "../utils/dateFormat";
import { CONTROLLED_FEATURES, hasFeatureAccess } from "../utils/featureFlags";

export function AdminUsersPage({
  session,
  onSessionRefresh,
}: {
  session: UserSession;
  onSessionRefresh?: () => Promise<void>;
}) {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "user" | "super_admin">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [featureFilter, setFeatureFilter] = useState<"ALL" | "ENABLED" | "HIDDEN">("ALL");
  const [selectedFeatureKey, setSelectedFeatureKey] = useState<FeatureKey>("erapor_live_sync");
  const [bulkTargetRole, setBulkTargetRole] = useState<"super_admin" | "user" | "all">("super_admin");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [resetUser, setResetUser] = useState<AdminUserRecord | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const resetPanelRef = useRef<HTMLDivElement | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    details?: string[];
    confirmLabel: string;
    tone: "danger" | "warning" | "primary";
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  async function loadUsers() {
    setLoading(true);
    setErr(null);
    try {
      setUsers(await api.adminListUsers());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    if (resetUser) {
      resetPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [resetUser]);

  function askToggleActive(u: AdminUserRecord) {
    const nextActive = !u.is_active;
    setConfirmState({
      open: true,
      title: nextActive ? "Aktifkan Akun Pengguna" : "Nonaktifkan Akun Pengguna",
      message: nextActive
        ? `Yakin ingin mengaktifkan kembali akun "${u.full_name}" (${u.username || u.email})?`
        : `Yakin ingin menonaktifkan akun "${u.full_name}" (${u.username || u.email})?`,
      details: nextActive
        ? [
            "Pengguna kembali dapat masuk ke aplikasi menggunakan username/email & kata sandinya.",
            "Seluruh data sekolah, siswa, TP, nilai, dan rapor milik pengguna tetap utuh.",
          ]
        : [
            "Pengguna tidak akan bisa masuk atau mengakses datanya selama status Nonaktif.",
            "Seluruh data tersimpan aman dan bisa diaktifkan kembali kapan saja.",
          ],
      confirmLabel: nextActive ? "Ya, Aktifkan" : "Ya, Nonaktifkan",
      tone: nextActive ? "primary" : "warning",
      onConfirm: async () => {
        await api.adminUpdateUser({ user_id: u.id, is_active: nextActive });
        setMsg(`Status akun ${u.full_name} berhasil diperbarui.`);
        await loadUsers();
      },
    });
  }

  function askToggleRole(u: AdminUserRecord) {
    const nextRole = u.role === "super_admin" ? "user" : "super_admin";
    const nextRoleLabel = nextRole === "super_admin" ? "Super Admin" : "Guru";
    setConfirmState({
      open: true,
      title: nextRole === "super_admin" ? "Jadikan Super Admin" : "Turunkan ke Guru Biasa",
      message: `Ubah peran akun "${u.full_name}" menjadi ${nextRoleLabel}?`,
      details:
        nextRole === "super_admin"
          ? [
              "Pengguna ini akan mendapat akses penuh ke menu Panel Super Admin untuk melihat, mereset sandi, menonaktifkan, atau menghapus akun guru lain.",
              "Akun super admin utama tetap terlindungi di server dari penurunan peran atau penghapusan oleh admin lain.",
            ]
          : [
              "Akses ke menu Panel Super Admin dicabut; akun hanya dapat mengelola kelas & data sekolahnya sendiri.",
            ],
      confirmLabel: "Ya, Ubah Peran",
      tone: "warning",
      onConfirm: async () => {
        await api.adminUpdateUser({ user_id: u.id, role: nextRole });
        setMsg(`Peran akun ${u.full_name} diubah menjadi ${nextRoleLabel}.`);
        await loadUsers();
      },
    });
  }

  function askResetPassword() {
    if (!resetUser) return;
    if (newPassword.length < 6) {
      setErr("Kata sandi baru minimal 6 karakter.");
      return;
    }
    const target = resetUser;
    const pwd = newPassword;
    setConfirmState({
      open: true,
      title: "Konfirmasi Reset Kata Sandi",
      message: `Atur ulang kata sandi untuk "${target.full_name}" (${target.username || target.email})?`,
      details: [
        "Kata sandi lama langsung tidak berlaku.",
        "Sampaikan kata sandi baru secara aman kepada pemilik akun agar bisa masuk kembali.",
      ],
      confirmLabel: "Ya, Reset Sandi",
      tone: "warning",
      onConfirm: async () => {
        await api.adminUpdateUser({ user_id: target.id, new_password: pwd });
        setResetUser(null);
        setNewPassword("");
        setMsg(`Kata sandi untuk ${target.full_name} berhasil direset.`);
      },
    });
  }

  function askDelete(u: AdminUserRecord) {
    setConfirmState({
      open: true,
      title: "Hapus Akun Pengguna Permanen",
      message: `Hapus akun "${u.full_name}" (${u.username || u.email}) secara permanen?`,
      details: [
        "Akun login serta seluruh ruang data sekolah milik guru ini (tahun ajaran, siswa, mata pelajaran, TP, nilai sumatif, kokurikuler, ekstrakurikuler, absensi, dan rapor) akan terhapus permanen.",
        "Tindakan ini tidak dapat dipulihkan kembali.",
      ],
      confirmLabel: "Ya, Hapus Permanen",
      tone: "danger",
      onConfirm: async () => {
        await api.adminDeleteUser(u.id);
        setMsg(`Akun ${u.full_name} beserta ruang datanya telah dihapus.`);
        await loadUsers();
      },
    });
  }

  const activeFeatureMeta =
    CONTROLLED_FEATURES.find((f) => f.key === selectedFeatureKey) ?? CONTROLLED_FEATURES[0];

  function askToggleUserFeature(u: AdminUserRecord) {
    const currentlyEnabled = hasFeatureAccess(u, activeFeatureMeta.key);
    const nextEnabled = !currentlyEnabled;
    setConfirmState({
      open: true,
      title: nextEnabled
        ? `Rilis ${activeFeatureMeta.shortLabel} untuk Akun Ini`
        : `Sembunyikan ${activeFeatureMeta.shortLabel} dari Akun Ini`,
      message: nextEnabled
        ? `Aktifkan fitur "${activeFeatureMeta.label}" untuk "${u.full_name}" (${u.username || u.email})?`
        : `Sembunyikan fitur "${activeFeatureMeta.label}" dari "${u.full_name}" (${u.username || u.email})?`,
      details: nextEnabled
        ? [
            `Menu "${activeFeatureMeta.label}" akan langsung muncul di sidebar akun ini.`,
            "Anda dapat menyembunyikannya kembali kapan saja tanpa menghapus data rapor.",
          ]
        : [
            `Menu "${activeFeatureMeta.label}" akan disembunyikan dan diblokir aksesnya untuk akun ini.`,
            "Seluruh data sekolah, siswa, TP, nilai, dan Ekspor Excel tetap berjalan normal.",
          ],
      confirmLabel: nextEnabled ? "Ya, Rilis Fitur" : "Ya, Sembunyikan",
      tone: nextEnabled ? "primary" : "warning",
      onConfirm: async () => {
        await api.adminUpdateUser({
          user_id: u.id,
          enabled_features: { [activeFeatureMeta.key]: nextEnabled },
        });
        setMsg(
          nextEnabled
            ? `Fitur ${activeFeatureMeta.label} berhasil dirilis untuk ${u.full_name}.`
            : `Fitur ${activeFeatureMeta.label} disembunyikan dari ${u.full_name}.`
        );
        await loadUsers();
        if (u.id === session.user_id && onSessionRefresh) {
          await onSessionRefresh();
        }
      },
    });
  }

  function askBulkToggleFeature(nextEnabled: boolean) {
    const groupLabel =
      bulkTargetRole === "super_admin"
        ? "Semua Super Admin"
        : bulkTargetRole === "user"
        ? "Semua Pengguna (Guru)"
        : "Semua Akun (Super Admin & Pengguna)";
    const affectedCount = users.filter(
      (u) => bulkTargetRole === "all" || u.role === bulkTargetRole
    ).length;

    setConfirmState({
      open: true,
      title: nextEnabled
        ? `Rilis Massal: ${activeFeatureMeta.shortLabel}`
        : `Sembunyikan Massal: ${activeFeatureMeta.shortLabel}`,
      message: nextEnabled
        ? `Rilis fitur "${activeFeatureMeta.label}" ke kelompok ${groupLabel} (${affectedCount} akun)?`
        : `Sembunyikan fitur "${activeFeatureMeta.label}" dari kelompok ${groupLabel} (${affectedCount} akun)?`,
      details: nextEnabled
        ? [
            `Seluruh akun pada kelompok "${groupLabel}" akan melihat menu ${activeFeatureMeta.label}.`,
            "Anda tetap bisa menyembunyikan atau merilis ulang secara satuan per akun di tabel bawah.",
          ]
        : [
            `Menu ${activeFeatureMeta.label} akan disembunyikan dari seluruh akun pada kelompok "${groupLabel}".`,
            "Data nilai, siswa, dan fitur Ekspor Excel tidak terdampak.",
          ],
      confirmLabel: nextEnabled ? "Ya, Rilis ke Kelompok" : "Ya, Sembunyikan Kelompok",
      tone: nextEnabled ? "primary" : "warning",
      onConfirm: async () => {
        const res = await api.adminBulkToggleFeature({
          feature_key: activeFeatureMeta.key,
          enabled: nextEnabled,
          target_role: bulkTargetRole,
        });
        setMsg(
          nextEnabled
            ? `Fitur ${activeFeatureMeta.label} dirilis ke ${res.updated_count} akun (${groupLabel}).`
            : `Fitur ${activeFeatureMeta.label} disembunyikan dari ${res.updated_count} akun (${groupLabel}).`
        );
        await loadUsers();
        if (onSessionRefresh) {
          await onSessionRefresh();
        }
      },
    });
  }

  async function runConfirmedAction() {
    if (!confirmState) return;
    setConfirmBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  const filtered = users.filter((u) => {
    if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
    if (statusFilter === "ACTIVE" && !u.is_active) return false;
    if (statusFilter === "INACTIVE" && u.is_active) return false;
    const hasSelectedFeature = hasFeatureAccess(u, activeFeatureMeta.key);
    if (featureFilter === "ENABLED" && !hasSelectedFeature) return false;
    if (featureFilter === "HIDDEN" && hasSelectedFeature) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.username ?? "").toLowerCase().includes(q) ||
      (u.phone ?? "").includes(q) ||
      u.school_name.toLowerCase().includes(q)
    );
  });

  const activeCount = users.filter((u) => u.is_active).length;
  const adminCount = users.filter((u) => u.role === "super_admin").length;
  const featureEnabledCount = users.filter((u) => hasFeatureAccess(u, activeFeatureMeta.key)).length;
  const featureEnabledAdminCount = users.filter(
    (u) => u.role === "super_admin" && hasFeatureAccess(u, activeFeatureMeta.key)
  ).length;
  const featureEnabledUserCount = users.filter(
    (u) => u.role === "user" && hasFeatureAccess(u, activeFeatureMeta.key)
  ).length;

  return (
    <div className="space-y-3 w-full">
      <div className="bg-white rounded border border-wan-line p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-[#0A0E16] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#2DD4BF]" />
          </div>
          <div>
            <h3 className="font-display font-bold text-sm text-wan-ink">
              Manajemen Akun Pengguna Web
            </h3>
            <p className="text-xs text-wan-slate">
              Kelola akses, peran, kata sandi, dan penghapusan akun pengguna.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-md bg-slate-100 border border-slate-300 px-3 py-1.5 font-semibold text-slate-800">
            Total: <strong>{users.length}</strong>
          </span>
          <span className="rounded-md bg-emerald-100 border border-emerald-300 px-3 py-1.5 font-semibold text-emerald-900">
            Aktif: <strong>{activeCount}</strong>
          </span>
          <span className="rounded-md bg-[#0A0E16] border border-[#0A0E16] px-3 py-1.5 font-semibold text-[#2DD4BF]">
            Super Admin: <strong>{adminCount}</strong>
          </span>
        </div>
      </div>

      <ActionLoadingBar
        active={loading || confirmBusy}
        label={confirmBusy ? "Memproses perubahan akun pengguna..." : "Memuat daftar akun pengguna..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {/* Panel Kontrol Rilis Fitur (Uji Coba) */}
      <div className="bg-white rounded border border-wan-line p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded bg-[#CCFBF1] border border-[#0F766E] flex items-center justify-center shrink-0 mt-0.5">
              <SlidersHorizontal className="w-4 h-4 text-[#0F766E]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="font-display font-bold text-xs sm:text-sm text-wan-ink">
                  Kontrol Rilis Fitur (Uji Coba)
                </h4>
                <span className="rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                  {activeFeatureMeta.badge}
                </span>
              </div>
              <p className="text-[11px] text-wan-slate mt-0.5">
                Default semua akun (termasuk Super Admin) <strong>disembunyikan</strong> sampai dirilis di sini atau langsung di baris akun di bawah.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded bg-emerald-50 border border-emerald-300 px-2.5 py-1 font-semibold text-emerald-900">
              Dirilis: <strong>{featureEnabledCount}</strong> / {users.length}
            </span>
            <span className="rounded bg-slate-100 border border-slate-300 px-2 py-1 text-slate-700">
              Super Admin: <strong>{featureEnabledAdminCount}</strong>
            </span>
            <span className="rounded bg-slate-100 border border-slate-300 px-2 py-1 text-slate-700">
              Pengguna: <strong>{featureEnabledUserCount}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end bg-wan-mist border border-wan-line rounded-lg p-3">
          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              Fitur yang Dikontrol
            </label>
            <select
              value={selectedFeatureKey}
              onChange={(e) => setSelectedFeatureKey(e.target.value as FeatureKey)}
              className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-slate-900"
            >
              {CONTROLLED_FEATURES.map((feat) => (
                <option key={feat.key} value={feat.key}>
                  {feat.label} ({feat.badge})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              Target Kelompok Akun
            </label>
            <select
              value={bulkTargetRole}
              onChange={(e) =>
                setBulkTargetRole(e.target.value as "super_admin" | "user" | "all")
              }
              className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium text-slate-900"
            >
              <option value="super_admin">Super Admin saja ({adminCount} akun)</option>
              <option value="user">Pengguna / Guru saja ({users.length - adminCount} akun)</option>
              <option value="all">Semua Akun ({users.length} akun)</option>
            </select>
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <button
              type="button"
              disabled={loading || confirmBusy || users.length === 0}
              onClick={() => askBulkToggleFeature(true)}
              className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white px-3 text-xs font-semibold"
            >
              <Eye className="w-3.5 h-3.5" /> Rilis Fitur
            </button>
            <button
              type="button"
              disabled={loading || confirmBusy || users.length === 0}
              onClick={() => askBulkToggleFeature(false)}
              className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-900 px-3 text-xs font-semibold"
            >
              <EyeOff className="w-3.5 h-3.5" /> Sembunyikan
            </button>
          </div>
        </div>
      </div>

      {resetUser && (
        <div
          ref={resetPanelRef}
          className="bg-amber-50 border border-amber-200 rounded p-3.5 flex flex-wrap items-center gap-2.5"
        >
          <div className="text-xs text-amber-900 flex-1 min-w-[200px]">
            Reset sandi: <strong>{resetUser.full_name}</strong> ({resetUser.username || resetUser.email})
          </div>
          <input
            type="password"
            placeholder="Sandi baru (minimal 6 karakter)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="h-9 rounded border border-amber-300 bg-white px-3 text-xs w-52 focus:outline-none"
          />
          <button
            type="button"
            onClick={askResetPassword}
            className="h-9 rounded bg-amber-600 hover:bg-amber-700 text-white px-4 text-xs font-semibold"
          >
            Simpan Sandi
          </button>
          <button
            type="button"
            onClick={() => {
              setResetUser(null);
              setNewPassword("");
            }}
            className="h-9 rounded bg-white border border-amber-200 text-amber-800 px-3 text-xs font-medium"
          >
            Batal
          </button>
        </div>
      )}

      <div className="bg-white rounded border border-wan-line overflow-hidden">
        {/* Filter Bar */}
        <div className="px-3.5 sm:px-4 py-3 border-b border-wan-line bg-wan-mist flex flex-col md:flex-row md:flex-wrap md:items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-wan-ink md:mr-auto">
            <Users className="w-4 h-4 text-[#0F766E]" />
            <span>Menampilkan {filtered.length} Akun</span>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as "ALL" | "user" | "super_admin")}
              className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium w-full sm:w-auto"
            >
              <option value="ALL">Semua Peran</option>
              <option value="user">Guru Biasa</option>
              <option value="super_admin">Super Admin</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
              className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium w-full sm:w-auto"
            >
              <option value="ALL">Semua Status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Non-aktif</option>
            </select>

            <select
              value={featureFilter}
              onChange={(e) => setFeatureFilter(e.target.value as "ALL" | "ENABLED" | "HIDDEN")}
              className="col-span-2 sm:col-span-1 h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium w-full sm:w-auto"
            >
              <option value="ALL">Semua Akses {activeFeatureMeta.shortLabel}</option>
              <option value="ENABLED">{activeFeatureMeta.shortLabel}: Dirilis</option>
              <option value="HIDDEN">{activeFeatureMeta.shortLabel}: Tersembunyi</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, email, SD..."
              className="w-full h-9 rounded-lg border border-wan-line bg-white pl-8 pr-3 text-xs focus:border-[#0F766E] focus:outline-none"
            />
          </div>
        </div>

        <div className="md:hidden divide-y divide-slate-200">
          {loading ? (
            <div className="px-4 py-8 text-center">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-wan-slate">
                <Loader2 className="w-4 h-4 text-[#0F766E] animate-spin" />
                <span>Memuat daftar akun pengguna...</span>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              Tidak ada akun yang cocok dengan filter saat ini.
            </div>
          ) : (
            filtered.map((u) => {
              const isSelf = u.id === session.user_id;
              const featureOn = hasFeatureAccess(u, activeFeatureMeta.key);

              return (
                <div key={`mu-${u.id}`} className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span>{u.full_name}</span>
                        {isSelf && (
                          <span className="rounded bg-[#CCFBF1] border border-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
                            Akun Anda
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 mt-0.5 break-all">
                        {u.username ? `@${u.username} · ` : ""}
                        {u.email}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {u.school_name} ({u.education_level_code})
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          u.role === "super_admin"
                            ? "bg-[#0A0E16] text-[#2DD4BF]"
                            : "bg-slate-100 text-slate-800 border border-slate-300"
                        }`}
                      >
                        {u.role === "super_admin" ? "Super Admin" : "Guru"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          u.is_active
                            ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                            : "bg-rose-100 text-rose-900 border border-rose-300"
                        }`}
                      >
                        {u.is_active ? "Aktif" : "Non-aktif"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          featureOn
                            ? "bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E]"
                            : "bg-slate-100 text-slate-600 border border-slate-300"
                        }`}
                      >
                        {activeFeatureMeta.shortLabel}: {featureOn ? "Dirilis" : "Tersembunyi"}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => askToggleUserFeature(u)}
                      className={`h-9 inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 font-semibold ${
                        featureOn
                          ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          : "border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16] hover:bg-[#99F6E4]"
                      }`}
                    >
                      {featureOn ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> Sembunyikan
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> Rilis {activeFeatureMeta.shortLabel}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetUser(u);
                        setNewPassword("");
                        setErr(null);
                      }}
                      className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 font-medium text-slate-800"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Reset Sandi
                    </button>
                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          onClick={() => askToggleRole(u)}
                          className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-semibold text-[#0A0E16]"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          {u.role === "super_admin" ? "Jadikan Guru" : "Jadikan Admin"}
                        </button>
                        <button
                          type="button"
                          onClick={() => askToggleActive(u)}
                          className={`h-9 inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 font-semibold ${
                            u.is_active
                              ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          onClick={() => askDelete(u)}
                          className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 px-2.5 font-semibold text-rose-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
              <tr>
                <th className="px-3.5 py-2.5 text-left">Pengguna</th>
                <th className="px-3.5 py-2.5 text-left">Username / Kontak</th>
                <th className="px-3.5 py-2.5 text-left">Sekolah</th>
                <th className="px-3.5 py-2.5 text-left">Peran</th>
                <th className="px-3.5 py-2.5 text-left">Status</th>
                <th className="px-3.5 py-2.5 text-left">Fitur ({activeFeatureMeta.shortLabel})</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-wan-slate">
                      <Loader2 className="w-4 h-4 text-[#0F766E] animate-spin" />
                      <span>Memuat daftar akun pengguna...</span>
                    </div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada akun yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelf = u.id === session.user_id;
                  const featureOn = hasFeatureAccess(u, activeFeatureMeta.key);

                  return (
                    <tr key={u.id} className="even:bg-slate-50 hover:bg-wan-mist">
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <span>{u.full_name}</span>
                          {isSelf && (
                            <span className="rounded bg-[#CCFBF1] border border-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
                              Akun Anda
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Daftar: {formatDateId(u.created_at)}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {u.username && (
                          <div className="font-mono font-bold text-[#0F766E]">
                            @{u.username}
                          </div>
                        )}
                        <div className="text-slate-800">{u.email}</div>
                        {u.phone && <div className="font-mono text-slate-600">{u.phone}</div>}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-900">{u.school_name}</div>
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-[#CCFBF1] border border-[#0F766E] text-[10px] font-mono font-semibold text-[#0A0E16]">
                          {u.education_level_code}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            u.role === "super_admin"
                              ? "bg-[#0A0E16] text-[#2DD4BF] border border-[#0A0E16]"
                              : "bg-slate-100 text-slate-800 border border-slate-300"
                          }`}
                        >
                          {u.role === "super_admin" ? "Super Admin" : "Guru"}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            u.is_active
                              ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                              : "bg-rose-100 text-rose-900 border border-rose-300"
                          }`}
                        >
                          {u.is_active ? "Aktif" : "Non-aktif"}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => askToggleUserFeature(u)}
                          title={
                            featureOn
                              ? `Klik untuk menyembunyikan ${activeFeatureMeta.label}`
                              : `Klik untuk merilis ${activeFeatureMeta.label}`
                          }
                          className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold border transition-colors ${
                            featureOn
                              ? "bg-[#CCFBF1] text-[#0F766E] border-[#0F766E] hover:bg-amber-50 hover:text-amber-900 hover:border-amber-300"
                              : "bg-slate-100 text-slate-600 border-slate-300 hover:bg-[#CCFBF1] hover:text-[#0F766E] hover:border-[#0F766E]"
                          }`}
                        >
                          {featureOn ? (
                            <>
                              <Eye className="w-3 h-3" /> Dirilis
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3" /> Tersembunyi
                            </>
                          )}
                        </button>
                      </td>
                      <td className="px-3.5 py-2.5 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setResetUser(u);
                            setNewPassword("");
                            setErr(null);
                          }}
                          title="Reset Kata Sandi"
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-800 hover:bg-slate-100 font-medium"
                        >
                          <KeyRound className="w-3.5 h-3.5" /> Reset
                        </button>
                        {!isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => askToggleRole(u)}
                              title="Ubah Peran Guru / Super Admin"
                              className="inline-flex items-center gap-1 rounded border border-[#0F766E] bg-[#CCFBF1] text-[#0A0E16] hover:bg-[#99F6E4] px-2.5 py-1 font-semibold"
                            >
                              <Shield className="w-3.5 h-3.5" />
                              {u.role === "super_admin" ? "Jadikan Guru" : "Jadikan Admin"}
                            </button>
                            <button
                              type="button"
                              onClick={() => askToggleActive(u)}
                              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 font-semibold ${
                                u.is_active
                                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                  : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                            </button>
                            <button
                              type="button"
                              onClick={() => askDelete(u)}
                              className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 px-2.5 py-1 font-semibold"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Hapus
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          message={confirmState.message}
          details={confirmState.details}
          confirmLabel={confirmState.confirmLabel}
          tone={confirmState.tone}
          busy={confirmBusy}
          onConfirm={runConfirmedAction}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
