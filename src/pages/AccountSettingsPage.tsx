import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  DatabaseBackup,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  Power,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCog,
} from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar, PageLoadingCard } from "../components/LoadingScreen";
import { ModalDialog } from "../components/ModalDialog";
import { PageHeaderCard } from "../components/PageHeaderCard";
import type { SelfAccountProfile, UserSession } from "../types";
import { formatDateId } from "../utils/dateFormat";
import { formatRoleLabel, roleBadgeClass } from "../utils/featureFlags";

type AccountTab = "identity" | "security" | "status";

interface AccountSettingsPageProps {
  session: UserSession;
  onSessionRefresh: () => Promise<void>;
  onAccountClosed: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  minLength,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  minLength?: number;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-wan-ink mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          data-allow-empty="true"
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          minLength={minLength}
          required={required}
          className="w-full h-10 rounded-lg border border-wan-line bg-white pl-3 pr-10 text-xs focus:border-[#0F766E] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Sembunyikan sandi" : "Tampilkan sandi"}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-wan-ink"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

export function AccountSettingsPage({
  session,
  onSessionRefresh,
  onAccountClosed,
  onDirtyChange,
}: AccountSettingsPageProps) {
  const [activeTab, setActiveTab] = useState<AccountTab>("identity");
  const [profile, setProfile] = useState<SelfAccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Tab 1: Identitas Login & Kontak
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Tab 2: Keamanan & Sesi
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [confirmSignOutOthers, setConfirmSignOutOthers] = useState(false);
  const [signingOutOthers, setSigningOutOthers] = useState(false);

  // Tab 3: Status & Hapus Akun
  const [backingUp, setBackingUp] = useState(false);
  const [dangerModal, setDangerModal] = useState<"deactivate" | "delete" | null>(null);
  const [dangerPassword, setDangerPassword] = useState("");
  const [dangerConfirmText, setDangerConfirmText] = useState("");
  const [dangerBusy, setDangerBusy] = useState(false);
  const [dangerErr, setDangerErr] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const data = await api.getMyAccountProfile();
      setProfile(data);
      const nextUsername = data.username ?? "";
      const nextEmail = data.display_email ?? "";
      const nextPhone = data.phone ?? "";
      setUsername(nextUsername);
      setEmail(nextEmail);
      setPhone(nextPhone);
      setSavedSnapshot(
        JSON.stringify({ username: nextUsername, email: nextEmail, phone: nextPhone })
      );
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "Gagal memuat pengaturan akun.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const currentSnapshot = profile
    ? JSON.stringify({ username, email, phone })
    : "";
  const isDirty = Boolean(savedSnapshot && currentSnapshot && currentSnapshot !== savedSnapshot);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  async function handleSaveIdentity(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();
    if (!trimmedEmail && !trimmedPhone) {
      setErr("Minimal salah satu dari Email atau Nomor HP wajib diisi agar akun tetap bisa login.");
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await api.updateMyAccountProfile({
        username: username.trim().toLowerCase() || null,
        email: trimmedEmail || null,
        phone: trimmedPhone || null,
      });
      setProfile(updated);
      const nextUsername = updated.username ?? "";
      const nextEmail = updated.display_email ?? "";
      const nextPhone = updated.phone ?? "";
      setUsername(nextUsername);
      setEmail(nextEmail);
      setPhone(nextPhone);
      setSavedSnapshot(
        JSON.stringify({ username: nextUsername, email: nextEmail, phone: nextPhone })
      );
      await onSessionRefresh();
      setMsg("Identitas login dan kontak akun berhasil diperbarui dan langsung aktif.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);

    if (!currentPassword) {
      setErr("Masukkan kata sandi saat ini terlebih dahulu.");
      return;
    }
    if (newPassword.trim().length < 6 || newPassword.length > 72) {
      setErr("Kata sandi baru harus 6–72 karakter (tidak boleh hanya spasi).");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErr("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setChangingPassword(true);
    try {
      await api.changeMyPassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMsg("Kata sandi akun Anda berhasil diperbarui.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleConfirmSignOutOthers() {
    setSigningOutOthers(true);
    setErr(null);
    setMsg(null);
    try {
      await api.signOutOtherSessions();
      setConfirmSignOutOthers(false);
      setMsg("Sesi pada seluruh perangkat atau browser lain berhasil dikeluarkan.");
    } catch (error) {
      setConfirmSignOutOthers(false);
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSigningOutOthers(false);
    }
  }

  async function handleBackupBeforeClose() {
    setBackingUp(true);
    setErr(null);
    setMsg(null);
    try {
      const fileName = await api.exportSchoolBackupJson();
      if (fileName) {
        setMsg(`Cadangan data sekolah berhasil diunduh: ${fileName}`);
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setBackingUp(false);
    }
  }

  function openDangerModal(kind: "deactivate" | "delete") {
    setDangerModal(kind);
    setDangerPassword("");
    setDangerConfirmText("");
    setDangerErr(null);
  }

  async function handleDangerSubmit(e: FormEvent) {
    e.preventDefault();
    if (!dangerModal) return;
    setDangerErr(null);

    if (!dangerPassword) {
      setDangerErr("Masukkan kata sandi akun saat ini untuk konfirmasi.");
      return;
    }
    if (dangerModal === "delete" && dangerConfirmText.trim().toUpperCase() !== "HAPUS") {
      setDangerErr('Ketik kata "HAPUS" untuk mengonfirmasi penghapusan akun permanen.');
      return;
    }

    setDangerBusy(true);
    try {
      if (dangerModal === "deactivate") {
        await api.deactivateMyAccount(dangerPassword);
      } else {
        await api.deleteMyAccount(dangerPassword);
      }
      setDangerModal(null);
      onAccountClosed();
    } catch (error) {
      setDangerErr(error instanceof Error ? error.message : String(error));
    } finally {
      setDangerBusy(false);
    }
  }

  if (loading && !profile) {
    return (
      <PageLoadingCard
        title="Memuat Pengaturan Akun"
        subtitle="Mengambil identitas login, kontak, dan status keamanan akun Anda..."
      />
    );
  }

  if (loadErr || !profile) {
    return (
      <div className="space-y-4">
        <AlertBanner
          tone="error"
          message={loadErr ?? "Data akun tidak ditemukan."}
          onClose={() => setLoadErr(null)}
        />
        <ActionButton variant="dark" onClick={() => void loadProfile()}>
          Muat Ulang
        </ActionButton>
      </div>
    );
  }

  const tabs: { id: AccountTab; label: string }[] = [
    { id: "identity", label: "Identitas Login" },
    { id: "security", label: "Keamanan & Sesi" },
    { id: "status", label: "Status & Hapus Akun" },
  ];

  return (
    <div className="w-full space-y-4">
      <PageHeaderCard
        title="Pengaturan Akun"
        subtitle="Kelola identitas login (Username, Email, No. HP), kata sandi, sesi perangkat, dan status akun Anda."
        icon={<UserCog className="w-5 h-5 text-[#2DD4BF]" />}
        badges={
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${roleBadgeClass(profile.role)}`}>
              {formatRoleLabel(profile.role, "Guru")}
            </span>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
              Aktif
            </span>
          </div>
        }
      />

      <ActionLoadingBar
        active={savingProfile || changingPassword || signingOutOthers || backingUp || dangerBusy}
        label="Memproses pembaruan akun Anda..."
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {/* Ringkasan Akun (Read-Only) */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg bg-wan-mist border border-wan-line px-3 py-2.5">
          <div className="text-[11px] text-wan-slate font-medium">Pemilik Akun</div>
          <div className="font-bold text-sm text-wan-ink mt-0.5 truncate">{profile.full_name}</div>
        </div>
        <div className="rounded-lg bg-wan-mist border border-wan-line px-3 py-2.5">
          <div className="text-[11px] text-wan-slate font-medium">Identitas Login Utama</div>
          <div className="font-mono font-semibold text-wan-ink mt-0.5 truncate">
            {profile.username
              ? `@${profile.username}`
              : profile.display_email || profile.phone || "-"}
          </div>
        </div>
        <div className="rounded-lg bg-wan-mist border border-wan-line px-3 py-2.5">
          <div className="text-[11px] text-wan-slate font-medium">Terdaftar Sejak</div>
          <div className="font-semibold text-wan-ink mt-0.5">{formatDateId(profile.created_at)}</div>
        </div>
        <div className="rounded-lg bg-wan-mist border border-wan-line px-3 py-2.5">
          <div className="text-[11px] text-wan-slate font-medium">Login Terakhir</div>
          <div className="font-semibold text-wan-ink mt-0.5">
            {profile.last_login_at ? formatDateId(profile.last_login_at) : "Baru saja"}
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-lg bg-white border border-wan-line shadow-sm">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-3.5 rounded-md text-xs font-bold transition-colors ${
                active
                  ? "bg-[#0A0E16] text-[#2DD4BF]"
                  : "text-wan-slate hover:bg-wan-mist hover:text-wan-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Identitas Login */}
      {activeTab === "identity" && (
        <form onSubmit={handleSaveIdentity} className="space-y-4">
          {isDirty && (
            <div className="sticky top-0 z-20 rounded-lg border-2 border-amber-400 bg-amber-100 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs shadow-sm">
              <span className="font-bold text-amber-950 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                Ada perubahan identitas akun yang belum disimpan.
              </span>
              <ActionButton
                type="submit"
                variant="dark"
                loading={savingProfile}
                loadingText="Menyimpan..."
                icon={<Save className="w-3.5 h-3.5" />}
                className="w-full sm:w-auto"
              >
                Simpan Perubahan
              </ActionButton>
            </div>
          )}

          <div className="bg-white rounded-lg border border-wan-line shadow-sm p-4 space-y-4">
            <div className="pb-2.5 border-b border-wan-line">
              <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink">
                Identitas Login &amp; Kontak Akun
              </h3>
              <p className="text-xs text-wan-slate mt-0.5">
                Anda dapat masuk ke aplikasi menggunakan salah satu dari Username, Email, atau Nomor HP di bawah ini. Perubahan langsung aktif saat disimpan.
              </p>
            </div>

            {profile.is_synthetic_email && !email.trim() && (
              <div className="rounded-lg border border-teal-300 bg-[#CCFBF1]/50 px-3.5 py-2.5 text-xs text-[#0A0E16]">
                Akun ini terdaftar menggunakan <strong>Nomor HP</strong> dan belum menautkan email pribadi. Anda dapat mengisi kolom Email di bawah kapan saja jika ingin bisa masuk dengan email.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="acc-username" className="block text-xs font-semibold text-wan-ink mb-1">
                  Username (Opsional)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400">
                    @
                  </span>
                  <input
                    id="acc-username"
                    data-allow-empty="true"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="mis. santi.rahayu"
                    className="w-full h-10 rounded-lg border border-wan-line bg-white pl-7 pr-3 text-xs font-mono focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  4–32 karakter huruf kecil, angka, titik, `_`, atau `-`.
                </p>
              </div>

              <div>
                <label htmlFor="acc-email" className="block text-xs font-semibold text-wan-ink mb-1">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="acc-email"
                    data-allow-empty="true"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="guru@sdn.sch.id"
                    className="w-full h-10 rounded-lg border border-wan-line bg-white pl-8 pr-3 text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Wajib diisi jika Nomor HP dikosongkan.
                </p>
              </div>

              <div>
                <label htmlFor="acc-phone" className="block text-xs font-semibold text-wan-ink mb-1">
                  No. HP / WhatsApp
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="acc-phone"
                    data-allow-empty="true"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="w-full h-10 rounded-lg border border-wan-line bg-white pl-8 pr-3 text-xs font-mono focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Otomatis dinormalisasi ke format kode negara `62...`.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-wan-line flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-[11px] text-wan-slate">
                Catatan: Data nama wali kelas, NIP, sekolah, dan kelas untuk rapor tetap diatur di menu <strong>Profil Guru &amp; Kelas</strong>.
              </span>
              <ActionButton
                type="submit"
                variant="primary"
                loading={savingProfile}
                disabled={!isDirty}
                loadingText="Menyimpan..."
                icon={<Save className="w-3.5 h-3.5" />}
                className="w-full sm:w-auto"
              >
                Simpan Identitas Akun
              </ActionButton>
            </div>
          </div>
        </form>
      )}

      {/* Tab 2: Keamanan & Sesi */}
      {activeTab === "security" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleChangePassword}
            className="lg:col-span-7 bg-white rounded-lg border border-wan-line shadow-sm p-4 space-y-3.5"
          >
            <div className="pb-2.5 border-b border-wan-line flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0F766E]" />
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink">
                  Ubah Kata Sandi
                </h3>
                <p className="text-xs text-wan-slate">
                  Verifikasi kata sandi saat ini sebelum menetapkan kata sandi baru.
                </p>
              </div>
            </div>

            <PasswordInput
              id="acc-cur-pw"
              label="Kata Sandi Saat Ini"
              value={currentPassword}
              onChange={setCurrentPassword}
              placeholder="Masukkan kata sandi yang sekarang digunakan"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <PasswordInput
                id="acc-new-pw"
                label="Kata Sandi Baru"
                value={newPassword}
                onChange={setNewPassword}
                placeholder="Minimal 6 karakter"
                minLength={6}
                required
              />
              <PasswordInput
                id="acc-conf-pw"
                label="Konfirmasi Kata Sandi Baru"
                value={confirmPassword}
                onChange={setConfirmPassword}
                placeholder="Ulangi kata sandi baru"
                minLength={6}
                required
              />
            </div>

            <div className="pt-1 flex justify-end">
              <ActionButton
                type="submit"
                variant="primary"
                loading={changingPassword}
                loadingText="Memperbarui..."
                icon={<KeyRound className="w-3.5 h-3.5" />}
                className="w-full sm:w-auto"
              >
                Simpan Kata Sandi Baru
              </ActionButton>
            </div>
          </form>

          <div className="lg:col-span-5 bg-white rounded-lg border border-wan-line shadow-sm p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="pb-2.5 border-b border-wan-line flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                <div>
                  <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink">
                    Keamanan Sesi Perangkat
                  </h3>
                  <p className="text-xs text-wan-slate">
                    Putuskan akses pada komputer atau browser lain yang masih login.
                  </p>
                </div>
              </div>
              <p className="text-xs text-wan-slate leading-relaxed">
                Gunakan tindakan ini jika Anda sebelumnya login di komputer sekolah, laptop bersama, atau lupa keluar setelah menggunakan perangkat lain. Sesi Anda di perangkat ini tetap aktif.
              </p>
            </div>

            <ActionButton
              variant="dark"
              loading={signingOutOthers}
              loadingText="Memutuskan sesi..."
              icon={<LogOut className="w-3.5 h-3.5" />}
              onClick={() => setConfirmSignOutOthers(true)}
              className="w-full"
            >
              Keluar dari Semua Perangkat Lain
            </ActionButton>
          </div>
        </div>
      )}

      {/* Tab 3: Status & Hapus Akun */}
      {activeTab === "status" && (
        <div className="space-y-4">
          {session.role === "user" && (
            <div className="bg-white rounded-lg border border-wan-line shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="font-display font-bold text-sm text-wan-ink flex items-center gap-1.5">
                  <DatabaseBackup className="w-4 h-4 text-[#0F766E]" />
                  <span>Cadangkan Data Sebelum Menutup Akun</span>
                </h3>
                <p className="text-xs text-wan-slate">
                  Unduh salinan JSON data sekolah, siswa, mata pelajaran, TP, dan proyek P5 sebagai arsip pribadi Anda.
                </p>
              </div>
              <ActionButton
                variant="soft"
                loading={backingUp}
                loadingText="Mengunduh..."
                icon={<DatabaseBackup className="w-3.5 h-3.5" />}
                onClick={handleBackupBeforeClose}
                className="w-full sm:w-auto shrink-0"
              >
                Unduh Backup (.json)
              </ActionButton>
            </div>
          )}

          {profile.is_protected && (
            <div className="rounded-lg border border-teal-300 bg-[#CCFBF1]/60 p-4 text-xs text-[#0A0E16] flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <div>
                <strong>Akun Utama Dilindungi Sistem:</strong> Akun ini berstatus dilindungi sehingga tidak dapat dinonaktifkan atau dihapus untuk menjaga ketersediaan administrator inti aplikasi.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-lg border border-amber-300 shadow-sm p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <h3 className="font-display font-bold text-sm text-amber-950 flex items-center gap-1.5">
                  <Power className="w-4 h-4 text-amber-600" />
                  <span>Nonaktifkan Akun Sementara</span>
                </h3>
                <p className="text-xs text-wan-slate leading-relaxed">
                  Akun Anda langsung keluar dan tidak dapat digunakan untuk masuk. Seluruh data sekolah, siswa, nilai, dan rapor tetap tersimpan aman dan hanya dapat diaktifkan kembali oleh Admin/Super Admin.
                </p>
              </div>
              <ActionButton
                variant="secondary"
                disabled={profile.is_protected}
                icon={<Power className="w-3.5 h-3.5 text-amber-700" />}
                onClick={() => openDangerModal("deactivate")}
                className="w-full border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950"
              >
                Nonaktifkan Akun Saya
              </ActionButton>
            </div>

            <div className="bg-white rounded-lg border border-rose-300 shadow-sm p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <h3 className="font-display font-bold text-sm text-rose-950 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <span>Hapus Akun Permanen</span>
                </h3>
                <p className="text-xs text-wan-slate leading-relaxed">
                  Menghapus akun login beserta seluruh ruang data sekolah milik akun ini (tahun ajaran, siswa, TP, nilai, dan arsip rapor) secara permanen dan tidak dapat dipulihkan.
                </p>
              </div>
              <ActionButton
                variant="danger"
                disabled={profile.is_protected}
                icon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => openDangerModal("delete")}
                className="w-full"
              >
                Hapus Akun Permanen
              </ActionButton>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSignOutOthers}
        title="Keluar dari Perangkat Lain"
        message="Yakin ingin memutuskan seluruh sesi login akun ini di perangkat atau browser lain?"
        details={[
          "Perangkat lain yang masih terbuka harus masuk ulang dengan kata sandi.",
          "Sesi pada perangkat yang sedang Anda gunakan sekarang tetap aktif.",
        ]}
        confirmLabel="Ya, Keluarkan Sesi Lain"
        tone="warning"
        busy={signingOutOthers}
        onConfirm={handleConfirmSignOutOthers}
        onCancel={() => setConfirmSignOutOthers(false)}
      />

      <ModalDialog
        open={dangerModal !== null}
        title={
          dangerModal === "delete"
            ? "Konfirmasi Hapus Akun Permanen"
            : "Konfirmasi Nonaktifkan Akun"
        }
        subtitle={
          dangerModal === "delete"
            ? "Tindakan ini permanen dan menghapus seluruh data sekolah milik akun Anda."
            : "Akun tidak bisa login sampai diaktifkan kembali oleh Admin."
        }
        maxWidthClass="max-w-md"
        busy={dangerBusy}
        onClose={() => !dangerBusy && setDangerModal(null)}
      >
        <form onSubmit={handleDangerSubmit} className="space-y-3.5">
          {dangerErr && (
            <AlertBanner tone="error" message={dangerErr} onClose={() => setDangerErr(null)} />
          )}

          <div
            className={`rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
              dangerModal === "delete"
                ? "bg-rose-50 border-rose-300 text-rose-950"
                : "bg-amber-50 border-amber-300 text-amber-950"
            }`}
          >
            {dangerModal === "delete" ? (
              <>
                Seluruh data sekolah, daftar siswa, TP, nilai, dan arsip rapor pada akun{" "}
                <strong>{profile.full_name}</strong> akan ikut terhapus permanen.
              </>
            ) : (
              <>
                Anda akan langsung keluar dari aplikasi. Untuk mengaktifkan akun kembali di kemudian hari, hubungi Admin atau Super Admin.
              </>
            )}
          </div>

          <PasswordInput
            id="acc-danger-pw"
            label="Kata Sandi Saat Ini (Wajib)"
            value={dangerPassword}
            onChange={setDangerPassword}
            placeholder="Masukkan kata sandi akun Anda"
            required
          />

          {dangerModal === "delete" && (
            <div>
              <label htmlFor="acc-danger-confirm" className="block text-xs font-semibold text-wan-ink mb-1">
                Ketik <strong>HAPUS</strong> untuk melanjutkan
              </label>
              <input
                id="acc-danger-confirm"
                data-allow-empty="true"
                type="text"
                value={dangerConfirmText}
                onChange={(e) => setDangerConfirmText(e.target.value)}
                placeholder="HAPUS"
                required
                className="w-full h-10 rounded-lg border border-rose-300 bg-white px-3 text-xs font-mono uppercase focus:border-rose-600 focus:outline-none"
              />
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <ActionButton
              variant="secondary-white"
              disabled={dangerBusy}
              onClick={() => setDangerModal(null)}
            >
              Batal
            </ActionButton>
            <ActionButton
              type="submit"
              variant={dangerModal === "delete" ? "danger" : "dark"}
              loading={dangerBusy}
              loadingText="Memproses..."
            >
              {dangerModal === "delete" ? "Hapus Permanen Sekarang" : "Nonaktifkan Sekarang"}
            </ActionButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
