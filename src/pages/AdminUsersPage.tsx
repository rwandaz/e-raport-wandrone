import { FormEvent, useEffect, useState } from "react";
import { KeyRound, Plus, Search, Shield, Trash2, UserCheck, UserX } from "lucide-react";
import { api } from "../api/webApi";
import type { AdminUserRecord } from "../types";

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [eduCode, setEduCode] = useState("SD");
  const [role, setRole] = useState<"user" | "super_admin">("user");
  const [creating, setCreating] = useState(false);

  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState("");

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

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    setCreating(true);
    try {
      await api.adminCreateUser({
        full_name: fullName,
        email: email || undefined,
        phone: phone || undefined,
        password,
        school_name: schoolName || "Satuan Pendidikan",
        education_level_code: eduCode,
        role,
      });
      setMsg(`Akun untuk ${fullName} berhasil dibuat beserta ruang datanya.`);
      setFullName("");
      setEmail("");
      setPhone("");
      setPassword("");
      setSchoolName("");
      setRole("user");
      await loadUsers();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(u: AdminUserRecord) {
    setErr(null);
    setMsg(null);
    try {
      await api.adminUpdateUser({ user_id: u.id, is_active: !u.is_active });
      setMsg(`Status akun ${u.full_name} diperbarui.`);
      await loadUsers();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleSaveResetPassword(userId: string) {
    if (resetPassword.length < 6) {
      setErr("Sandi baru minimal 6 karakter.");
      return;
    }
    setErr(null);
    setMsg(null);
    try {
      await api.adminUpdateUser({ user_id: userId, new_password: resetPassword });
      setResetId(null);
      setResetPassword("");
      setMsg("Kata sandi pengguna berhasil direset.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleDelete(u: AdminUserRecord) {
    if (!window.confirm(`Hapus akun ${u.full_name} (${u.school_name}) beserta seluruh datanya?`)) {
      return;
    }
    setErr(null);
    setMsg(null);
    try {
      await api.adminDeleteUser(u.id);
      setMsg(`Akun ${u.full_name} berhasil dihapus.`);
      await loadUsers();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  const filtered = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.phone ?? "").toLowerCase().includes(q) ||
      u.school_name.toLowerCase().includes(q)
    );
  });

  const activeCount = users.filter((u) => u.is_active).length;
  const adminCount = users.filter((u) => u.role === "super_admin").length;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="bg-wan-ink text-wan-inkDark rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-wan-teal text-wan-ink flex items-center justify-center">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-lg text-white">
              Panel Admin — Manajemen Akun Pengguna
            </h3>
            <p className="text-xs text-wan-mutedDark">
              Kelola akses pengguna, reset kata sandi, dan status aktif akun.
            </p>
          </div>
        </div>
        <div className="flex gap-2.5 text-xs">
          <div className="rounded-md bg-white/10 border border-white/15 px-3 py-1.5 text-center">
            <div className="font-mono text-base font-bold text-wan-teal">{users.length}</div>
            <div className="text-[11px] text-wan-mutedDark">Total Akun</div>
          </div>
          <div className="rounded-md bg-white/10 border border-white/15 px-3 py-1.5 text-center">
            <div className="font-mono text-base font-bold text-white">{activeCount}</div>
            <div className="text-[11px] text-wan-mutedDark">Aktif</div>
          </div>
          <div className="rounded-md bg-white/10 border border-white/15 px-3 py-1.5 text-center">
            <div className="font-mono text-base font-bold text-white">{adminCount}</div>
            <div className="text-[11px] text-wan-mutedDark">Admin</div>
          </div>
        </div>
      </div>

      {err && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-lg bg-teal-50 border border-teal-200 px-4 py-3 text-xs text-teal-900">
          {msg}
        </div>
      )}

      <form onSubmit={handleCreate} className="bg-white rounded-lg border border-wan-line p-5 space-y-4">
        <h4 className="font-display font-bold text-base text-wan-ink">Tambah Akun Pengguna Baru</h4>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nama Lengkap"
            required
            className="rounded-md border border-wan-line px-3 py-2"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (opsional jika isi HP)"
            className="rounded-md border border-wan-line px-3 py-2"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="No. Telepon (opsional jika isi Email)"
            className="rounded-md border border-wan-line px-3 py-2"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Kata Sandi (min 6 karakter)"
            minLength={6}
            required
            className="rounded-md border border-wan-line px-3 py-2"
          />
          <input
            value={schoolName}
            onChange={(e) => setSchoolName(e.target.value)}
            placeholder="Nama Sekolah"
            required
            className="md:col-span-2 rounded-md border border-wan-line px-3 py-2"
          />
          <select
            value={eduCode}
            onChange={(e) => setEduCode(e.target.value)}
            className="rounded-md border border-wan-line px-3 py-2 bg-white"
          >
            <option value="SD">SD</option>
            <option value="SMP">SMP</option>
            <option value="SMA">SMA</option>
            <option value="SMK">SMK</option>
            <option value="MI">MI</option>
            <option value="MTs">MTs</option>
            <option value="MA">MA</option>
            <option value="PAUD">PAUD</option>
          </select>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as "user" | "super_admin")}
            className="rounded-md border border-wan-line px-3 py-2 bg-white"
          >
            <option value="user">Pengguna Biasa</option>
            <option value="super_admin">Admin</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-1.5 rounded-md bg-wan-teal hover:bg-wan-tealHover text-wan-ink px-4 py-2 text-xs font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? "Membuat Akun..." : "Buat Akun"}</span>
        </button>
      </form>

      <div className="bg-white rounded-lg border border-wan-line overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-wan-line bg-wan-mist flex flex-wrap items-center justify-between gap-3">
          <div className="font-display font-bold text-base text-wan-ink">
            Daftar Akun Terdaftar ({filtered.length})
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, email, no. HP, sekolah..."
              className="rounded-md border border-wan-line bg-white pl-8 pr-3 py-1.5 text-xs w-64"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-wan-mist/50 text-wan-slate border-b border-wan-line">
              <tr>
                <th className="px-4 py-3 text-left">Pengguna</th>
                <th className="px-4 py-3 text-left">Kontak Login</th>
                <th className="px-4 py-3 text-left">Sekolah</th>
                <th className="px-4 py-3 text-left">Role &amp; Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-wan-line">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-wan-slate">
                    Memuat daftar akun...
                  </td>
                </tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-wan-mist/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-wan-ink">{u.full_name}</div>
                      <div className="text-[11px] text-slate-500">
                        Login terakhir: {u.last_login_at ? u.last_login_at.slice(0, 16).replace("T", " ") : "Belum pernah"}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      {u.username && <div className="font-semibold text-wan-ink">@{u.username}</div>}
                      <div>{u.email}</div>
                      {u.phone && <div className="text-wan-tealDeep">{u.phone}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-wan-ink">{u.school_name}</div>
                      <div className="text-[11px] text-slate-500">Jenjang {u.education_level_code}</div>
                    </td>
                    <td className="px-4 py-3 space-x-1.5">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          u.role === "super_admin"
                            ? "bg-wan-ink text-wan-teal"
                            : "bg-wan-mist text-wan-slate border border-wan-line"
                        }`}
                      >
                        {u.role === "super_admin" ? "ADMIN" : "USER"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          u.is_active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {u.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {resetId === u.id ? (
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="password"
                            value={resetPassword}
                            onChange={(e) => setResetPassword(e.target.value)}
                            placeholder="Sandi baru"
                            className="w-28 rounded border border-wan-tealDeep px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveResetPassword(u.id)}
                            className="px-2 py-1 rounded bg-wan-teal text-wan-ink font-semibold"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetId(null);
                              setResetPassword("");
                            }}
                            className="px-2 py-1 text-slate-500"
                          >
                            Batal
                          </button>
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setResetId(u.id)}
                            className="text-wan-tealDeep hover:text-wan-ink"
                            title="Reset Kata Sandi"
                          >
                            <KeyRound className="w-4 h-4 inline" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            className={u.is_active ? "text-amber-600" : "text-emerald-600"}
                            title={u.is_active ? "Nonaktifkan Akun" : "Aktifkan Akun"}
                          >
                            {u.is_active ? (
                              <UserX className="w-4 h-4 inline" />
                            ) : (
                              <UserCheck className="w-4 h-4 inline" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(u)}
                            className="text-rose-500 hover:text-rose-700"
                            title="Hapus Akun"
                          >
                            <Trash2 className="w-4 h-4 inline" />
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
    </div>
  );
}
