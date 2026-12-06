import { useEffect, useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { PageHeaderCard } from "../components/PageHeaderCard";
import type { AccountRole, AdminUserRecord, FeatureKey, UserSession } from "../types";
import {
  CONTROLLED_FEATURES,
  formatRoleLabel,
  hasFeatureAccess,
  roleBadgeClass,
} from "../utils/featureFlags";

export function AdminFeaturesPage({
  session,
  onSessionRefresh,
}: {
  session: UserSession;
  onSessionRefresh?: () => Promise<void>;
}) {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFeatureKey, setSelectedFeatureKey] = useState<FeatureKey>("erapor_live_sync");
  const [bulkTargetRole, setBulkTargetRole] = useState<AccountRole | "all">("super_admin");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | AccountRole>("ALL");
  const [accessFilter, setAccessFilter] = useState<"ALL" | "ENABLED" | "HIDDEN">("ALL");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    actionKey: string;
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

  const activeFeature =
    CONTROLLED_FEATURES.find((f) => f.key === selectedFeatureKey) ?? CONTROLLED_FEATURES[0];

  const enabledTotal = users.filter((u) => hasFeatureAccess(u, activeFeature.key)).length;
  const superAdminTotal = users.filter((u) => u.role === "super_admin").length;
  const adminTotal = users.filter((u) => u.role === "admin").length;
  const userTotal = users.filter((u) => u.role === "user").length;
  const enabledSuperAdmins = users.filter(
    (u) => u.role === "super_admin" && hasFeatureAccess(u, activeFeature.key)
  ).length;
  const enabledAdmins = users.filter(
    (u) => u.role === "admin" && hasFeatureAccess(u, activeFeature.key)
  ).length;
  const enabledUsers = users.filter(
    (u) => u.role === "user" && hasFeatureAccess(u, activeFeature.key)
  ).length;

  const filtered = users.filter((u) => {
    if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
    const isOn = hasFeatureAccess(u, activeFeature.key);
    if (accessFilter === "ENABLED" && !isOn) return false;
    if (accessFilter === "HIDDEN" && isOn) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.username ?? "").toLowerCase().includes(q) ||
      u.school_name.toLowerCase().includes(q)
    );
  });

  function askToggleUserFeature(u: AdminUserRecord) {
    const currentlyEnabled = hasFeatureAccess(u, activeFeature.key);
    const nextEnabled = !currentlyEnabled;
    setConfirmState({
      open: true,
      actionKey: `user:${u.id}`,
      title: nextEnabled
        ? `Tambahkan Fitur ke ${u.full_name}`
        : `Sembunyikan Fitur dari ${u.full_name}`,
      message: nextEnabled
        ? `Aktifkan fitur "${activeFeature.label}" untuk akun "${u.full_name}" (${u.username || u.email})?`
        : `Sembunyikan fitur "${activeFeature.label}" dari akun "${u.full_name}" (${u.username || u.email})?`,
      details: nextEnabled
        ? [
            `Menu "${activeFeature.label}" akan langsung tersedia di akun ini.`,
            "Anda dapat menyembunyikannya kembali kapan saja dari halaman Manajemen Fitur.",
          ]
        : [
            `Menu "${activeFeature.label}" akan disembunyikan dan dinonaktifkan untuk akun ini.`,
            "Seluruh data rapor dan fitur Ekspor Excel tidak terdampak.",
          ],
      confirmLabel: nextEnabled ? "Ya, Tambahkan Fitur" : "Ya, Sembunyikan",
      tone: nextEnabled ? "primary" : "warning",
      onConfirm: async () => {
        await api.adminUpdateUser({
          user_id: u.id,
          enabled_features: { [activeFeature.key]: nextEnabled },
        });
        setMsg(
          nextEnabled
            ? `Fitur ${activeFeature.label} berhasil ditambahkan untuk ${u.full_name}.`
            : `Fitur ${activeFeature.label} berhasil disembunyikan dari ${u.full_name}.`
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
        : bulkTargetRole === "admin"
        ? "Semua Admin"
        : bulkTargetRole === "user"
        ? "Semua Guru (Pengguna)"
        : "Semua Akun (Super Admin, Admin & Guru)";
    const affectedCount = users.filter(
      (u) => bulkTargetRole === "all" || u.role === bulkTargetRole
    ).length;

    setConfirmState({
      open: true,
      actionKey: nextEnabled ? "bulk:enable" : "bulk:disable",
      title: nextEnabled
        ? `Tambahkan Fitur ke Kelompok`
        : `Sembunyikan Fitur dari Kelompok`,
      message: nextEnabled
        ? `Rilis fitur "${activeFeature.label}" untuk ${groupLabel} (${affectedCount} akun)?`
        : `Sembunyikan fitur "${activeFeature.label}" dari ${groupLabel} (${affectedCount} akun)?`,
      details: nextEnabled
        ? [
            `Seluruh akun pada kelompok "${groupLabel}" akan langsung mendapat akses ke ${activeFeature.label}.`,
            "Pengaturan per individu tetap dapat diubah kapan saja di daftar bawah.",
          ]
        : [
            `Fitur ${activeFeature.label} akan disembunyikan dari seluruh akun pada kelompok "${groupLabel}".`,
            "Data rapor dan fitur Ekspor Excel tetap berjalan normal.",
          ],
      confirmLabel: nextEnabled ? "Ya, Rilis Fitur" : "Ya, Sembunyikan",
      tone: nextEnabled ? "primary" : "warning",
      onConfirm: async () => {
        const res = await api.adminBulkToggleFeature({
          feature_key: activeFeature.key,
          enabled: nextEnabled,
          target_role: bulkTargetRole,
        });
        setMsg(
          nextEnabled
            ? `Fitur ${activeFeature.label} dirilis ke ${res.updated_count} akun (${groupLabel}).`
            : `Fitur ${activeFeature.label} disembunyikan dari ${res.updated_count} akun (${groupLabel}).`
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

  return (
    <div className="space-y-4 w-full">
      <PageHeaderCard
        title="Manajemen Rilis Fitur Aplikasi"
        subtitle="Rilis atau sembunyikan fitur uji coba untuk Super Admin, Admin, maupun Guru (Pengguna). Semua fitur uji coba otomatis disembunyikan hingga Anda tambahkan di sini."
        icon={<SlidersHorizontal className="w-5 h-5 text-[#2DD4BF]" />}
        actions={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="h-8 inline-flex items-center gap-1 rounded-md bg-emerald-100 border border-emerald-300 px-3 font-semibold text-emerald-900">
              Dirilis: <strong>{enabledTotal}</strong> / {users.length}
            </span>
            <span className="h-8 inline-flex items-center gap-1 rounded-md bg-[#0A0E16] border border-[#0A0E16] px-3 font-semibold text-[#2DD4BF]">
              Super Admin: <strong>{enabledSuperAdmins}</strong>/{superAdminTotal}
            </span>
            <span className="h-8 inline-flex items-center gap-1 rounded-md bg-indigo-100 border border-indigo-300 px-3 font-semibold text-indigo-900">
              Admin: <strong>{enabledAdmins}</strong>/{adminTotal}
            </span>
            <span className="h-8 inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-300 px-3 font-semibold text-slate-800">
              Guru: <strong>{enabledUsers}</strong>/{userTotal}
            </span>
          </div>
        }
      />

      <ActionLoadingBar
        active={loading || confirmBusy}
        label={confirmBusy ? "Menyimpan pengaturan akses fitur..." : "Memuat daftar fitur & akun..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {/* Pilih Fitur Terkontrol */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-4 space-y-3">
        <div className="text-xs font-bold text-wan-ink">1. Pilih Fitur yang Dikelola</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {CONTROLLED_FEATURES.map((feat) => {
            const selected = feat.key === activeFeature.key;
            const countOn = users.filter((u) => hasFeatureAccess(u, feat.key)).length;
            return (
              <button
                key={feat.key}
                type="button"
                onClick={() => setSelectedFeatureKey(feat.key)}
                className={`text-left rounded-lg border p-3.5 transition-colors ${
                  selected
                    ? "border-[#0F766E] bg-[#CCFBF1]/40 ring-1 ring-[#0F766E]"
                    : "border-wan-line bg-wan-mist hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display font-bold text-xs sm:text-sm text-wan-ink truncate">
                      {feat.label}
                    </span>
                    <span className="rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 shrink-0">
                      {feat.badge}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#0F766E] shrink-0">
                    {countOn}/{users.length} akun
                  </span>
                </div>
                <p className="text-[11px] text-wan-slate mt-1 leading-relaxed">
                  {feat.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Rilis Massal Berdasarkan Kelompok Peran */}
        <div className="pt-2 border-t border-wan-line space-y-2">
          <div className="text-xs font-bold text-wan-ink">
            2. Tambahkan / Sembunyikan Berdasarkan Kelompok Peran
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end bg-wan-mist border border-wan-line rounded-lg p-3">
            <div className="md:col-span-6 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Pilih Kelompok Sasaran
              </label>
              <select
                value={bulkTargetRole}
                onChange={(e) =>
                  setBulkTargetRole(e.target.value as AccountRole | "all")
                }
                className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-slate-900"
              >
                <option value="super_admin">Super Admin ({superAdminTotal} akun)</option>
                <option value="admin">Admin ({adminTotal} akun)</option>
                <option value="user">Guru (Pengguna) ({userTotal} akun)</option>
                <option value="all">Semua Akun ({users.length} akun)</option>
              </select>
            </div>
            <div className="md:col-span-6 flex items-center gap-2">
              <button
                type="button"
                disabled={loading || confirmBusy || users.length === 0}
                onClick={() => askBulkToggleFeature(true)}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white px-3 text-xs font-semibold"
              >
                {confirmBusy && confirmState?.actionKey === "bulk:enable" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}{" "}
                Tambahkan / Rilis Fitur
              </button>
              <button
                type="button"
                disabled={loading || confirmBusy || users.length === 0}
                onClick={() => askBulkToggleFeature(false)}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-900 px-3 text-xs font-semibold"
              >
                {confirmBusy && confirmState?.actionKey === "bulk:disable" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}{" "}
                Sembunyikan
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Daftar Penerima Per Individu */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden">
        <div className="px-3.5 sm:px-4 py-3 border-b border-wan-line bg-wan-mist flex flex-col md:flex-row md:flex-wrap md:items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-wan-ink md:mr-auto">
            <Users className="w-4 h-4 text-[#0F766E]" />
            <span>
              Daftar Akses Akun untuk {activeFeature.shortLabel} ({filtered.length})
            </span>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as "ALL" | AccountRole)}
              className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium w-full sm:w-auto"
            >
              <option value="ALL">Semua Peran</option>
              <option value="super_admin">Super Admin</option>
              <option value="admin">Admin</option>
              <option value="user">Guru (Pengguna)</option>
            </select>

            <select
              value={accessFilter}
              onChange={(e) => setAccessFilter(e.target.value as "ALL" | "ENABLED" | "HIDDEN")}
              className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-medium w-full sm:w-auto"
            >
              <option value="ALL">Semua Status Akses</option>
              <option value="ENABLED">Sudah Dirilis</option>
              <option value="HIDDEN">Masih Tersembunyi</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              data-allow-empty="true"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, sekolah..."
              className="w-full h-9 rounded-lg border border-wan-line bg-white pl-8 pr-3 text-xs focus:border-[#0F766E] focus:outline-none"
            />
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-200">
          {loading ? (
            <div className="px-4 py-8 text-center">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-wan-slate">
                <Loader2 className="w-4 h-4 text-[#0F766E] animate-spin" />
                <span>Memuat daftar akun...</span>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              Tidak ada akun yang cocok dengan filter saat ini.
            </div>
          ) : (
            filtered.map((u) => {
              const isSelf = u.id === session.user_id;
              const isOn = hasFeatureAccess(u, activeFeature.key);
              return (
                <div key={`mf-${u.id}`} className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span>{u.full_name}</span>
                        {isSelf && (
                          <span className="rounded bg-[#CCFBF1] border border-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-[#0F766E]">
                            Akun Anda
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 break-all">
                        {u.username ? `@${u.username} · ` : ""}
                        {u.school_name}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${roleBadgeClass(
                        u.role
                      )}`}
                    >
                      {formatRoleLabel(u.role, "Guru")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span
                      className={`h-8 inline-flex items-center px-2.5 rounded-lg text-[11px] font-bold border ${
                        isOn
                          ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                          : "bg-slate-100 text-slate-600 border-slate-300"
                      }`}
                    >
                      {isOn ? "Fitur Aktif / Dirilis" : "Disembunyikan"}
                    </span>
                    <button
                      type="button"
                      disabled={confirmBusy}
                      onClick={() => askToggleUserFeature(u)}
                      className={`h-8 inline-flex items-center gap-1 rounded-lg border px-3 text-xs font-semibold disabled:opacity-50 ${
                        isOn
                          ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          : "border-[#0F766E] bg-[#0F766E] text-white hover:bg-[#115E59]"
                      }`}
                    >
                      {confirmBusy && confirmState?.actionKey === `user:${u.id}` ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memproses...
                        </>
                      ) : isOn ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> Sembunyikan
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> Tambahkan Fitur
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-800 border-b-2 border-slate-300">
              <tr>
                <th className="px-3.5 py-2.5 text-left">Guru / Akun</th>
                <th className="px-3.5 py-2.5 text-left">Sekolah</th>
                <th className="px-3.5 py-2.5 text-left">Peran</th>
                <th className="px-3.5 py-2.5 text-left">Status Fitur ({activeFeature.shortLabel})</th>
                <th className="px-3.5 py-2.5 text-right">Kontrol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-wan-slate">
                      <Loader2 className="w-4 h-4 text-[#0F766E] animate-spin" />
                      <span>Memuat daftar akun...</span>
                    </div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada akun yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelf = u.id === session.user_id;
                  const isOn = hasFeatureAccess(u, activeFeature.key);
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
                          {u.username ? `@${u.username} · ` : ""}
                          {u.email}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-900">{u.school_name}</div>
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-[#CCFBF1] border border-[#0F766E] text-[10px] font-mono font-semibold text-[#0A0E16]">
                          {u.education_level_code}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${roleBadgeClass(
                            u.role
                          )}`}
                        >
                          {formatRoleLabel(u.role, "Guru")}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                            isOn
                              ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                              : "bg-slate-100 text-slate-600 border-slate-300"
                          }`}
                        >
                          {isOn ? "Dirilis" : "Disembunyikan"}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={confirmBusy}
                          onClick={() => askToggleUserFeature(u)}
                          className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-semibold border transition-colors disabled:opacity-50 ${
                            isOn
                              ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              : "border-[#0F766E] bg-[#0F766E] text-white hover:bg-[#115E59]"
                          }`}
                        >
                          {confirmBusy && confirmState?.actionKey === `user:${u.id}` ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memproses...
                            </>
                          ) : isOn ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" /> Sembunyikan
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" /> Tambahkan Fitur
                            </>
                          )}
                        </button>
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
