import { FormEvent, useEffect, useRef, useState } from "react";
import { Edit3, KeyRound, Loader2, Power, Search, ShieldCheck, Trash2, Users } from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { ModalDialog } from "../components/ModalDialog";
import { PageHeaderCard } from "../components/PageHeaderCard";
import type { AccountRole, AdminUserRecord, UserSession } from "../types";
import { formatDateId } from "../utils/dateFormat";
import { formatRoleLabel, isSuperAdminRole, roleBadgeClass } from "../utils/featureFlags";

const SYNTHETIC_EMAIL_RE = /@phone\.eraport\.local$/i;

export function AdminUsersPage({
  session,
  onSessionRefresh,
}: {
  session: UserSession;
  onSessionRefresh?: () => Promise<void>;
}) {
  const isSuperAdmin = isSuperAdminRole(session.role);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | AccountRole>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [resetUser, setResetUser] = useState<AdminUserRecord | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const resetPanelRef = useRef<HTMLDivElement | null>(null);

  const [editUser, setEditUser] = useState<AdminUserRecord | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);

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
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function loadUsers() {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const list = await api.adminListUsers();
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setUsers(list);
    } catch (e) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        setLoading(false);
      }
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

  function askChangeRole(u: AdminUserRecord, nextRole: AccountRole) {
    if (nextRole === u.role) return;
    const nextRoleLabel = formatRoleLabel(nextRole, "Guru");
    setConfirmState({
      open: true,
      title: `Ubah Peran ke ${nextRoleLabel}`,
      message: `Ubah peran akun "${u.full_name}" dari ${formatRoleLabel(u.role, "Guru")} menjadi ${nextRoleLabel}?`,
      details:
        nextRole === "super_admin"
          ? [
              "Pengguna mendapat kendali penuh: Manajemen Akun semua peran, Manajemen Rilis Fitur, dan Pemeliharaan sistem.",
              "Akun utama tetap terlindungi di server.",
            ]
          : nextRole === "admin"
          ? [
              "Pengguna mendapat akses Admin Operasional untuk mengelola akun Guru (Pengguna biasa): reset sandi, aktif/nonaktifkan, atau hapus akun Guru.",
              "Admin tidak dapat mengubah akun Admin/Super Admin, tidak dapat mengakses Manajemen Fitur, dan tidak dapat membuka Pemeliharaan.",
            ]
          : [
              "Seluruh akses Admin / Super Admin dicabut; akun hanya dapat mengelola kelas & data sekolahnya sendiri.",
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
    if (newPassword.trim().length < 6) {
      setErr("Kata sandi baru minimal 6 karakter (tidak boleh hanya spasi).");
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

  function openEditModal(u: AdminUserRecord) {
    setEditUser(u);
    setEditFullName(u.full_name);
    setEditUsername(u.username ?? "");
    setEditEmail(SYNTHETIC_EMAIL_RE.test(u.email) ? "" : u.email);
    setEditPhone(u.phone ?? "");
    setEditErr(null);
  }

  async function handleSaveEditUser(e: FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setEditErr(null);

    const trimmedName = editFullName.trim();
    const trimmedEmail = editEmail.trim().toLowerCase();
    const trimmedPhone = editPhone.trim();
    if (!trimmedName) {
      setEditErr("Nama lengkap wajib diisi.");
      return;
    }
    if (!trimmedEmail && !trimmedPhone) {
      setEditErr("Minimal salah satu dari Email atau No. HP wajib diisi.");
      return;
    }

    setEditBusy(true);
    try {
      await api.adminUpdateUser({
        user_id: editUser.id,
        full_name: trimmedName,
        username: editUsername.trim().toLowerCase() || null,
        email: trimmedEmail || null,
        phone: trimmedPhone || null,
      });
      const updatedName = trimmedName;
      const editedSelf = editUser.id === session.user_id;
      setEditUser(null);
      setMsg(`Data akun ${updatedName} berhasil diperbarui.`);
      await loadUsers();
      if (editedSelf && onSessionRefresh) {
        await onSessionRefresh();
      }
    } catch (error) {
      setEditErr(error instanceof Error ? error.message : String(error));
    } finally {
      setEditBusy(false);
    }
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
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const digitsOnly = q.replace(/[^0-9]/g, "");
    const normPhoneQuery =
      digitsOnly.length >= 4
        ? digitsOnly.startsWith("0")
          ? "62" + digitsOnly.slice(1)
          : digitsOnly.startsWith("8")
          ? "62" + digitsOnly
          : digitsOnly
        : "";
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.username ?? "").toLowerCase().includes(q) ||
      (u.phone ?? "").includes(q) ||
      (Boolean(normPhoneQuery) && (u.phone ?? "").includes(normPhoneQuery)) ||
      u.school_name.toLowerCase().includes(q)
    );
  });

  const activeCount = users.filter((u) => u.is_active).length;
  const superAdminCount = users.filter((u) => u.role === "super_admin").length;
  const adminOnlyCount = users.filter((u) => u.role === "admin").length;

  return (
    <div className="space-y-4 w-full">
      <PageHeaderCard
        title={isSuperAdmin ? "Manajemen Akun Pengguna Web (Super Admin)" : "Manajemen Akun Guru (Admin)"}
        subtitle={
          isSuperAdmin
            ? "Kelola akun Guru, Admin, dan Super Admin termasuk peran, sandi, status aktif, dan penghapusan."
            : "Kelola akun Guru: cari akun, reset kata sandi, aktif/nonaktifkan, atau hapus akun Guru."
        }
        icon={<ShieldCheck className="w-5 h-5 text-[#2DD4BF]" />}
        actions={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="h-8 inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-300 px-3 font-semibold text-slate-800">
              {isSuperAdmin ? "Total:" : "Total Guru:"} <strong>{users.length}</strong>
            </span>
            <span className="h-8 inline-flex items-center gap-1 rounded-md bg-emerald-100 border border-emerald-300 px-3 font-semibold text-emerald-900">
              Aktif: <strong>{activeCount}</strong>
            </span>
            {isSuperAdmin && (
              <>
                <span className="h-8 inline-flex items-center gap-1 rounded-md bg-indigo-100 border border-indigo-300 px-3 font-semibold text-indigo-900">
                  Admin: <strong>{adminOnlyCount}</strong>
                </span>
                <span className="h-8 inline-flex items-center gap-1 rounded-md bg-[#0A0E16] border border-[#0A0E16] px-3 font-semibold text-[#2DD4BF]">
                  Super Admin: <strong>{superAdminCount}</strong>
                </span>
              </>
            )}
          </div>
        }
      />

      <ActionLoadingBar
        active={loading || confirmBusy}
        label={confirmBusy ? "Memproses perubahan akun pengguna..." : "Memuat daftar akun pengguna..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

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
            disabled={confirmBusy}
            onClick={askResetPassword}
            className="h-9 inline-flex items-center justify-center gap-1.5 rounded bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-4 text-xs font-semibold"
          >
            {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{confirmBusy ? "Menyimpan..." : "Simpan Sandi"}</span>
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

      <div className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden">
        {/* Filter Bar */}
        <div className="px-3.5 sm:px-4 py-3 border-b border-wan-line bg-wan-mist flex flex-col md:flex-row md:flex-wrap md:items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-wan-ink md:mr-auto">
            <Users className="w-4 h-4 text-[#0F766E]" />
            <span>Menampilkan {filtered.length} Akun</span>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            {isSuperAdmin && (
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as "ALL" | AccountRole)}
                className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium w-full sm:w-auto"
              >
                <option value="ALL">Semua Peran</option>
                <option value="user">Guru</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
              className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium w-full sm:w-auto"
            >
              <option value="ALL">Semua Status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Non-aktif</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              data-allow-empty="true"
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
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Login terakhir: {u.last_login_at ? formatDateId(u.last_login_at) : "-"}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${roleBadgeClass(u.role)}`}
                      >
                        {formatRoleLabel(u.role, "Guru")}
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
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    {(!isSelf || isSuperAdmin) && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] px-2.5 font-semibold text-[#0A0E16]"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#0F766E]" /> Edit Akun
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
                      </>
                    )}
                    {!isSelf && (
                      <>
                        {isSuperAdmin && (
                          <select
                            aria-label={`Ubah peran ${u.full_name}`}
                            value={u.role}
                            onChange={(e) => askChangeRole(u, e.target.value as AccountRole)}
                            className="col-span-2 h-9 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] px-2.5 font-semibold text-[#0A0E16]"
                          >
                            <option value="user">Peran: Guru</option>
                            <option value="admin">Peran: Admin</option>
                            <option value="super_admin">Peran: Super Admin</option>
                          </select>
                        )}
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
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-wan-slate">
                      <Loader2 className="w-4 h-4 text-[#0F766E] animate-spin" />
                      <span>Memuat daftar akun pengguna...</span>
                    </div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada akun yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelf = u.id === session.user_id;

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
                          Daftar: {formatDateId(u.created_at)} · Login: {u.last_login_at ? formatDateId(u.last_login_at) : "-"}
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
                        {isSuperAdmin && !isSelf ? (
                          <select
                            aria-label={`Ubah peran ${u.full_name}`}
                            value={u.role}
                            onChange={(e) => askChangeRole(u, e.target.value as AccountRole)}
                            title="Ubah Peran Guru / Admin / Super Admin"
                            className={`h-7 rounded px-2 text-[11px] font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 ${roleBadgeClass(u.role)}`}
                          >
                            <option value="user" className="bg-white text-slate-900">
                              Guru
                            </option>
                            <option value="admin" className="bg-white text-slate-900">
                              Admin
                            </option>
                            <option value="super_admin" className="bg-white text-slate-900">
                              Super Admin
                            </option>
                          </select>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${roleBadgeClass(u.role)}`}
                          >
                            {formatRoleLabel(u.role, "Guru")}
                          </span>
                        )}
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
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-grid grid-cols-2 gap-1.5 min-w-[186px]">
                          {(!isSelf || isSuperAdmin) && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                title="Edit Data Akun"
                                className="h-7 w-full inline-flex items-center justify-center gap-1 rounded border border-[#0F766E] bg-[#CCFBF1]/60 px-2.5 text-[#0A0E16] hover:bg-[#CCFBF1] font-semibold"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-[#0F766E]" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetUser(u);
                                  setNewPassword("");
                                  setErr(null);
                                }}
                                title="Reset Kata Sandi"
                                className="h-7 w-full inline-flex items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-slate-800 hover:bg-slate-100 font-medium"
                              >
                                <KeyRound className="w-3.5 h-3.5" /> Reset
                              </button>
                            </>
                          )}
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => askToggleActive(u)}
                                className={`h-7 w-full inline-flex items-center justify-center gap-1 rounded border px-2.5 font-semibold ${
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
                                className="h-7 w-full inline-flex items-center justify-center gap-1 rounded border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 px-2.5 font-semibold"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Hapus
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ModalDialog
        open={editUser !== null}
        title="Edit Data Akun Pengguna"
        subtitle={
          editUser
            ? `${editUser.full_name} (${formatRoleLabel(editUser.role, "Guru")})`
            : undefined
        }
        maxWidthClass="max-w-lg"
        busy={editBusy}
        onClose={() => !editBusy && setEditUser(null)}
      >
        <form onSubmit={handleSaveEditUser} className="space-y-3.5">
          {editErr && (
            <AlertBanner tone="error" message={editErr} onClose={() => setEditErr(null)} />
          )}

          <div>
            <label htmlFor="adm-edit-name" className="block text-xs font-semibold text-wan-ink mb-1">
              Nama Lengkap
            </label>
            <input
              id="adm-edit-name"
              type="text"
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              placeholder="Nama lengkap pengguna"
              required
              className="w-full h-10 rounded-lg border border-wan-line bg-white px-3 text-xs focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="adm-edit-username" className="block text-xs font-semibold text-wan-ink mb-1">
              Username (Opsional)
            </label>
            <input
              id="adm-edit-username"
              data-allow-empty="true"
              type="text"
              value={editUsername}
              onChange={(e) => setEditUsername(e.target.value)}
              placeholder="mis. santi.rahayu"
              className="w-full h-10 rounded-lg border border-wan-line bg-white px-3 text-xs font-mono focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="adm-edit-email" className="block text-xs font-semibold text-wan-ink mb-1">
                Email
              </label>
              <input
                id="adm-edit-email"
                data-allow-empty="true"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                placeholder="guru@sdn.sch.id"
                className="w-full h-10 rounded-lg border border-wan-line bg-white px-3 text-xs focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="adm-edit-phone" className="block text-xs font-semibold text-wan-ink mb-1">
                No. HP / WhatsApp
              </label>
              <input
                id="adm-edit-phone"
                data-allow-empty="true"
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full h-10 rounded-lg border border-wan-line bg-white px-3 text-xs font-mono focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>

          <p className="text-[11px] text-wan-slate">
            Minimal salah satu dari Email atau No. HP wajib diisi. Perubahan email langsung aktif tanpa konfirmasi ulang.
          </p>

          <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <ActionButton
              variant="secondary-white"
              disabled={editBusy}
              onClick={() => setEditUser(null)}
            >
              Batal
            </ActionButton>
            <ActionButton
              type="submit"
              variant="primary"
              loading={editBusy}
              loadingText="Menyimpan..."
            >
              Simpan Perubahan Akun
            </ActionButton>
          </div>
        </form>
      </ModalDialog>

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
