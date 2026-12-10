import { FormEvent, useEffect, useState } from "react";
import { BookOpenCheck, CheckCircle2, Loader2, Lock, Mail, Phone, School, UserCheck, UserPlus } from "lucide-react";
import { isOfflineMode } from "../api/supabaseClient";
import { fetchOfflineStatus, setStoredOfflineAccount, type OfflineAccountEntry } from "../api/offlineSupabaseShim";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ActionLoadingBar } from "../components/LoadingScreen";
import type { UserSession } from "../types";

interface LoginPageProps {
  onSuccess: (session: UserSession) => void;
}

const SD_GRADES = [
  { grade: 1, label: "Kelas 1", phase: "Fase A" },
  { grade: 2, label: "Kelas 2", phase: "Fase A" },
  { grade: 3, label: "Kelas 3", phase: "Fase B" },
  { grade: 4, label: "Kelas 4", phase: "Fase B" },
  { grade: 5, label: "Kelas 5", phase: "Fase C" },
  { grade: 6, label: "Kelas 6", phase: "Fase C" },
];

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<"LOGIN" | "SIGNUP">("LOGIN");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // Sign-Up fields (SD-only Individual Teacher, compact grid)
  const [fullName, setFullName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [gradeNumber, setGradeNumber] = useState<number>(4);
  const [className, setClassName] = useState("4A");
  const [classNameEdited, setClassNameEdited] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offlineAccounts, setOfflineAccounts] = useState<OfflineAccountEntry[]>([]);
  const [offlineFile, setOfflineFile] = useState<string | null>(null);
  const [offlineSearch, setOfflineSearch] = useState("");
  const offline = isOfflineMode();

  useEffect(() => {
    if (!offline) return;
    fetchOfflineStatus(true)
      .then((st) => {
        if (st.available) {
          setOfflineAccounts(st.accounts ?? []);
          setOfflineFile(st.file_name ?? null);
        } else if (st.message) {
          setError(st.message);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [offline]);

  async function handleSelectOfflineAccount(acc: OfflineAccountEntry) {
    setError(null);
    setLoading(true);
    try {
      setStoredOfflineAccount(acc);
      const session = await api.getCurrentSession(true);
      if (!session) throw new Error("Gagal membuka akun dari database backup terakhir.");
      onSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "LOGIN") {
        const session = await api.loginWeb(identifier, password);
        onSuccess(session);
      } else {
        const session = await api.signUpWeb({
          full_name: fullName,
          email: email || undefined,
          phone: phone || undefined,
          password,
          school_name: schoolName,
          education_level_code: "SD",
          grade_number: gradeNumber,
          class_name: className.trim() || `Kelas ${gradeNumber}`,
        });
        onSuccess(session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F3F5F8] p-3 sm:p-5">
      <div className="w-full max-w-4xl bg-white rounded-xl border border-[#D6DCE5] overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-md">
        {/* Left WanDrone Dark Obsidian Info Panel (Desktop) */}
        <div className="hidden lg:flex lg:col-span-5 flex-col justify-between gap-6 p-7 bg-[#0A0E16] text-[#E8EEF4]">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/favicon.png"
                alt="Logo E-RAPORT WanDrone"
                className="w-11 h-11 object-contain shrink-0"
              />
              <div>
                <h1 className="font-display font-bold text-xl tracking-tight text-[#E8EEF4] leading-tight">
                  E-RAPORT
                </h1>
                <p className="text-[11px] font-semibold text-[#2DD4BF] tracking-wide">
                  By WanDrone APP
                </p>
              </div>
            </div>
            <p className="text-[#CBD5E1] text-xs leading-relaxed">
              Aplikasi pengolahan nilai dan rapor Kurikulum Merdeka khusus{" "}
              <strong className="text-white font-semibold">Guru Kelas Sekolah Dasar</strong>. Kelola
              Tujuan Pembelajaran, penilaian harian, hingga ekspor siap unggah ke{" "}
              <strong className="text-[#2DD4BF] font-semibold">E-Raport Dapodik</strong> dalam
              satu alur kerja.
            </p>
          </div>

          <div className="space-y-3 text-xs bg-[#131B29] border border-[#232B38] rounded-lg p-4">
            <div className="font-display font-bold text-sm text-[#2DD4BF] flex items-center gap-2 pb-2.5 border-b border-[#232B38]">
              <BookOpenCheck className="w-4 h-4 shrink-0" />
              <span>Terpadu &amp; Praktis dalam Satu Alur</span>
            </div>
            <ul className="space-y-2.5 text-[11.5px] leading-snug text-[#E8EEF4]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0 mt-0.5" />
                <span>Menyesuaikan Kelas 1–6 dan Fase A–C secara otomatis sesuai rombongan belajar</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0 mt-0.5" />
                <span>Penyusunan Tujuan Pembelajaran dari katalog CP resmi dengan kalimat rapi</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0 mt-0.5" />
                <span>Ekspor Excel &amp; ZIP siap unggah langsung ke E-Raport Dapodik</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0 mt-0.5" />
                <span>Cetak rapor ukuran A4 yang rapi, terstruktur, dan siap ditandatangani</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Right Form Panel (Compact Zero-Scroll) */}
        <div className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-center">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 lg:hidden">
              <img
                src="/favicon.png"
                alt="Logo E-RAPORT"
                className="w-9 h-9 object-contain shrink-0"
              />
              <div>
                <div className="font-display font-bold text-base text-wan-ink leading-tight">
                  E-RAPORT
                </div>
                <div className="text-[10px] font-semibold text-[#0F766E]">
                  By WanDrone APP
                </div>
              </div>
            </div>

            {!offline && (
              <div className="grid grid-cols-2 p-0.5 rounded bg-wan-mist border border-wan-line w-full sm:w-auto sm:min-w-[240px] sm:ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    setMode("LOGIN");
                    setPassword("");
                    setError(null);
                  }}
                  className={`h-8 px-3 rounded text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === "LOGIN"
                      ? "bg-[#0A0E16] text-[#2DD4BF]"
                      : "text-wan-slate hover:text-wan-ink"
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Masuk</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("SIGNUP");
                    setPassword("");
                    setError(null);
                  }}
                  className={`h-8 px-3 rounded text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === "SIGNUP"
                      ? "bg-[#0A0E16] text-[#2DD4BF]"
                      : "text-wan-slate hover:text-wan-ink"
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Daftar Akun</span>
                </button>
              </div>
            )}
          </div>

          {offline ? (
            <div className="space-y-3">
              <div>
                <h2 className="font-display font-bold text-lg text-wan-ink">
                  Pilih Akun E-Raport Offline
                </h2>
                <p className="text-xs text-wan-slate">
                  Sumber database: <span className="font-mono font-semibold text-[#0F766E]">{offlineFile || "Backup terakhir"}</span>
                </p>
              </div>

              <input
                type="text"
                value={offlineSearch}
                onChange={(e) => setOfflineSearch(e.target.value)}
                placeholder="Cari nama sekolah, nama akun, atau username..."
                className="w-full h-9 rounded border border-wan-line px-3 text-xs focus:border-[#0F766E] focus:outline-none"
              />

              <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
                {offlineAccounts
                  .filter((acc) => {
                    const q = offlineSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      acc.school_name.toLowerCase().includes(q) ||
                      acc.full_name.toLowerCase().includes(q) ||
                      (acc.username || "").toLowerCase().includes(q) ||
                      (acc.email || "").toLowerCase().includes(q)
                    );
                  })
                  .map((acc) => (
                    <button
                      key={acc.school_id}
                      type="button"
                      disabled={loading}
                      onClick={() => void handleSelectOfflineAccount(acc)}
                      className="w-full text-left px-3 py-2.5 rounded-lg border border-[#D6DCE5] bg-[#F8FAFC] hover:bg-[#CCFBF1] hover:border-[#0F766E] text-xs flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#0A0E16] truncate">{acc.school_name}</div>
                        <div className="text-[11px] text-wan-slate font-mono truncate">
                          {acc.username ? `@${acc.username}` : acc.email}
                        </div>
                      </div>
                      <span className="text-[#0F766E] font-bold shrink-0">{acc.full_name} →</span>
                    </button>
                  ))}
                {offlineAccounts.length === 0 && !error && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                    Belum ada data sekolah di file backup terakhir.
                  </div>
                )}
              </div>

              {error && (
                <AlertBanner tone="error" message={error} onClose={() => setError(null)} />
              )}

              <ActionLoadingBar active={loading} label="Membuka database offline..." compact />
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "LOGIN" ? (
              <>
                <div className="mb-1">
                  <h2 className="font-display font-bold text-lg text-wan-ink">
                    Masuk ke Aplikasi
                  </h2>
                  <p className="text-xs text-wan-slate">
                    Gunakan Username, Email, atau Nomor Telepon beserta kata sandi Anda.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-wan-ink mb-1">
                    Username / Email / No. HP
                  </label>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="username atau guru@sdn.sch.id"
                    className="w-full h-9 rounded border border-wan-line px-3 text-xs focus:border-teal-600 focus:outline-none"
                    required
                  />
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display font-bold text-base text-wan-ink">
                      Buat Akun Guru SD
                    </h2>
                    <p className="text-[11px] text-wan-slate">
                      Kelola rapor kelas SD Anda secara mandiri.
                    </p>
                  </div>
                  <span className="rounded bg-[#CCFBF1] border border-[#2DD4BF] px-2.5 py-1 text-[11px] font-bold text-[#0F766E]">
                    Jenjang: SD
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-ink mb-1">
                      Nama Guru &amp; Gelar
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Santi Rahayu, S.Pd"
                      className="w-full h-9 rounded border border-wan-line px-2.5 text-xs focus:border-teal-600 focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-ink mb-1">
                      Nama Sekolah (SD)
                    </label>
                    <div className="relative">
                      <School className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder="SDN Harapan 01"
                        className="w-full h-9 rounded border border-wan-line pl-8 pr-2.5 text-xs focus:border-teal-600 focus:outline-none"
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-ink mb-1">
                      Kelas Diampu
                    </label>
                    <select
                      value={gradeNumber}
                      onChange={(e) => {
                        const gn = Number(e.target.value);
                        setGradeNumber(gn);
                        if (!classNameEdited || !className.trim() || /^Kelas\s+[1-6]$/i.test(className.trim())) {
                          setClassName(`${gn}A`);
                        }
                      }}
                      className="w-full h-9 rounded border border-wan-line px-2 text-xs bg-white focus:border-teal-600 focus:outline-none"
                    >
                      {SD_GRADES.map((g) => (
                        <option key={g.grade} value={g.grade}>
                          {g.label} ({g.phase})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-ink mb-1">
                      Label Kelas
                    </label>
                    <input
                      type="text"
                      value={className}
                      onChange={(e) => {
                        setClassName(e.target.value);
                        setClassNameEdited(e.target.value.trim().length > 0);
                      }}
                      placeholder="Misalnya: 4A"
                      className="w-full h-9 rounded border border-wan-line px-2.5 text-xs focus:border-teal-600 focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-ink mb-1">
                      Email (atau isi No. HP)
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="guru@sdn.id"
                        className="w-full h-9 rounded border border-wan-line pl-8 pr-2.5 text-xs focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-wan-ink mb-1">
                      No. Telepon
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0812xxxx"
                        className="w-full h-9 rounded border border-wan-line pl-8 pr-2.5 text-xs focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-wan-ink mb-1">Kata Sandi</label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "SIGNUP" ? "Minimal 6 karakter" : "Masukkan kata sandi"}
                  className="w-full h-9 rounded border border-wan-line pl-8 pr-3 text-xs focus:border-teal-600 focus:outline-none"
                  required
                  minLength={mode === "SIGNUP" ? 6 : undefined}
                />
              </div>
            </div>

            {error && (
              <AlertBanner tone="error" message={error} onClose={() => setError(null)} />
            )}

            <ActionLoadingBar
              active={loading}
              label={mode === "LOGIN" ? "Memverifikasi akun Anda..." : "Mendaftarkan akun & menyiapkan kelas..."}
              compact
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] active:bg-[#1FA896] text-[#0A0E16] font-bold text-xs transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
              <span>
                {loading
                  ? "Memproses..."
                  : mode === "LOGIN"
                  ? "Masuk Sekarang"
                  : "Daftar & Mulai Mengajar"}
              </span>
            </button>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}
