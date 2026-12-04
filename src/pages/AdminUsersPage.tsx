import { useEffect, useState } from "react";
import { Info, KeyRound, Power, Search, ShieldCheck, Trash2, Users } from "lucide-react";
import { api } from "../api/webApi";
import { ConfirmDialog } from "../components/ConfirmDialog";
import type { AdminUserRecord } from "../types";

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [resetUser, setResetUser] = useState<AdminUserRecord | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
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

  function askToggleActive(u: AdminUserRecord) {
    const nextActive = !u.is_active;
    setConfirmState({
      open: true,
      title: nextActive ? "Aktifkan Akun Guru" : "Nonaktifkan Akun Guru",
      message: nextActive
        ? `Yakin ingin mengaktifkan kembali akun "${u.full_name}" (${u.username || u.email})?`
        : `Yakin ingin menonaktifkan akun "${u.full_name}" (${u.username || u.email})? Pengguna tidak akan bisa login selama akun dinonaktifkan.`,
      confirmLabel: nextActive ? "Ya, Aktifkan" : "Ya, Nonaktifkan",
      tone: nextActive ? "primary" : "warning",
      onConfirm: async () => {
        await api.adminUpdateUser({ user_id: u.id, is_active: nextActive });
        setMsg(`Status akun ${u.full_name} berhasil diperbarui.`);
        await loadUsers();
      },
    });
  }

  function askResetPassword() {
    if (!resetUser) return;
    if (newPassword.trim().length < 6) {
      setErr("Kata sandi baru minimal 6 karakter.");
      return;
    }
    const target = resetUser;
    const pwd = newPassword.trim();
    setConfirmState({
      open: true,
      title: "Konfirmasi Reset Kata Sandi",
      message: `Atur ulang kata sandi untuk akun "${target.full_name}" (${target.username || target.email})? Pastikan Anda menyampaikan sandi baru kepada pengguna.`,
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
      title: "Hapus Akun Pengguna Secara Permanen",
      message: `Hapus akun "${u.full_name}" (${u.username || u.email}) beserta seluruh data sekolah, siswa, dan rapornya? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: "Ya, Hapus Permanen",
      tone: "danger",
      onConfirm: async () => {
        await api.adminDeleteUser(u.id);
        setMsg(`Akun ${u.full_name} beserta ruang datanya telah dihapus.`);
        await loadUsers();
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

  return (
    <div className="space-y-5 w-full">
      <div className="bg-white rounded-xl border border-wan-line p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base text-wan-ink">
              Manajemen Akun Pengguna E-RAPORT Web
            </h3>
            <p className="text-xs text-wan-slate mt-0.5">
              Pantau, aktifkan/nonaktifkan, reset kata sandi, atau hapus akun guru yang mendaftar.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg bg-wan-mist border border-wan-line px-4 py-2 text-center">
            <div className="text-wan-slate">Total Akun</div>
            <div className="font-display font-bold text-lg text-wan-ink">{users.length}</div>
          </div>
          <div className="rounded-lg bg-teal-50 border border-teal-200 px-4 py-2 text-center">
            <div className="text-wan-tealDeep">Akun Aktif</div>
            <div className="font-display font-bold text-lg text-wan-tealDeep">{activeCount}</div>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 flex items-center gap-3 text-xs text-sky-900">
        <Info className="w-4 h-4 text-sky-700 shrink-0" />
        <span>
          <strong>Pendaftaran Mandiri:</strong> Penambahan akun baru oleh admin dinonaktifkan.
          Setiap guru membuat akunnya sendiri melalui tab <strong>Daftar Akun Guru</strong> pada
          halaman login.
        </span>
      </div>

      {msg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 font-medium">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
          {err}
        </div>
      )}

      {resetUser && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <div className="text-xs text-amber-900 flex-1 min-w-[240px]">
            Reset sandi untuk: <strong>{resetUser.full_name}</strong> (
            {resetUser.username || resetUser.email})
          </div>
          <input
            type="password"
            placeholder="Kata sandi baru (min 6 karakter)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="h-9 rounded-lg border border-amber-300 bg-white px-3 text-xs w-60 focus:outline-none focus:border-amber-500"
          />
          <button
            type="button"
            onClick={askResetPassword}
            className="h-9 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-4 text-xs font-semibold"
          >
            Simpan Sandi Baru
          </button>
          <button
            type="button"
            onClick={() => {
              setResetUser(null);
              setNewPassword("");
            }}
            className="h-9 rounded-lg bg-white border border-amber-200 text-amber-800 px-3 text-xs font-medium"
          >
            Batal
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-wan-line overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-wan-line bg-wan-mist/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-wan-ink">
            <Users className="w-4 h-4 text-wan-tealDeep" />
            <span>Daftar Pengguna Terdaftar ({filtered.length})</span>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, email, atau SD..."
              className="w-full h-9 rounded-lg border border-wan-line bg-white pl-8 pr-3 text-xs focus:border-wan-tealDeep focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-wan-mist/60 text-wan-slate border-b border-wan-line">
              <tr>
                <th className="px-4 py-3 text-left">Pengguna</th>
                <th className="px-4 py-3 text-left">Username / Kontak</th>
                <th className="px-4 py-3 text-left">Satuan Pendidikan</th>
                <th className="px-4 py-3 text-left">Peran</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-wan-line">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Memuat daftar pengguna...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada akun pengguna yang cocok dengan pencarian Anda.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-wan-mist/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-wan-ink">{u.full_name}</div>
                      <div className="text-[11px] text-slate-400">
                        Daftar: {new Date(u.created_at).toLocaleDateString("id-ID")}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {u.username && (
                        <div className="font-mono font-semibold text-wan-tealDeep">
                          @{u.username}
                        </div>
                      )}
                      <div className="text-slate-700">{u.email}</div>
                      {u.phone && <div className="font-mono text-slate-500">{u.phone}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-wan-ink">{u.school_name}</div>
                      <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-700">
                        {u.education_level_code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          u.role === "super_admin"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {u.role === "super_admin" ? "Super Admin" : "Guru"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          u.is_active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {u.is_active ? "Aktif" : "Non-aktif"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setResetUser(u);
                          setNewPassword("");
                          setErr(null);
                        }}
                        title="Reset Kata Sandi"
                        className="inline-flex items-center gap-1 rounded-lg border border-wan-line px-2.5 py-1.5 text-slate-700 hover:bg-wan-mist"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> Reset
                      </button>
                      {u.role !== "super_admin" && (
                        <>
                          <button
                            type="button"
                            onClick={() => askToggleActive(u)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium ${
                              u.is_active
                                ? "bg-amber-50 text-amber-800 hover:bg-amber-100"
                                : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                          <button
                            type="button"
                            onClick={() => askDelete(u)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 px-2.5 py-1.5 font-medium"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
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
