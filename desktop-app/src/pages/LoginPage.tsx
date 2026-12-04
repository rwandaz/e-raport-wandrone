import { FormEvent, useEffect, useState } from "react";
import { Eye, EyeOff, GraduationCap, UserPlus, LogIn } from "lucide-react";
import { api } from "../api/tauri";
import type { EducationLevel, UserSession } from "../types";

interface LoginPageProps {
  onLoginSuccess: (session: UserSession) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<"LOGIN" | "SIGNUP">("LOGIN");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [fullName, setFullName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [eduCode, setEduCode] = useState("SD");
  const [levels, setLevels] = useState<EducationLevel[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listEducationLevels()
      .then(setLevels)
      .catch(() => {
        setLevels([
          { code: "SD", name: "Sekolah Dasar", min_grade: 1, max_grade: 6, ministry: "KEMENDIKDASMEN" },
          { code: "SMP", name: "Sekolah Menengah Pertama", min_grade: 7, max_grade: 9, ministry: "KEMENDIKDASMEN" },
          { code: "SMA", name: "Sekolah Menengah Atas", min_grade: 10, max_grade: 12, ministry: "KEMENDIKDASMEN" },
          { code: "SMK", name: "Sekolah Menengah Kejuruan", min_grade: 10, max_grade: 12, ministry: "KEMENDIKDASMEN" },
          { code: "MI", name: "Madrasah Ibtidaiyah", min_grade: 1, max_grade: 6, ministry: "KEMENAG" },
          { code: "MTs", name: "Madrasah Tsanawiyah", min_grade: 7, max_grade: 9, ministry: "KEMENAG" },
          { code: "MA", name: "Madrasah Aliyah", min_grade: 10, max_grade: 12, ministry: "KEMENAG" },
        ]);
      });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "LOGIN") {
        const session = await api.loginOffline(identifier, password);
        onLoginSuccess(session);
      } else {
        const session = await api.signUpWeb({
          full_name: fullName,
          email: regEmail || undefined,
          phone: regPhone || undefined,
          password,
          school_name: schoolName || "Satuan Pendidikan",
          education_level_code: eduCode,
        });
        onLoginSuccess(session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-wan-ink p-6">
      <div className="w-full max-w-md bg-white rounded-lg border border-wan-line shadow-2xl overflow-hidden">
        <div className="bg-wan-ink px-7 py-6 border-b border-white/10 text-center">
          <div className="w-12 h-12 rounded-lg bg-wan-teal text-wan-ink flex items-center justify-center mx-auto mb-3 shadow-md">
            <GraduationCap className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-wide text-white">
            E-RAPORT By WanDrone APP
          </h1>
          <p className="text-xs text-wan-mutedDark mt-1">
            Setiap akun memiliki ruang data sekolah masing-masing yang aman &amp; terpisah.
          </p>
        </div>

        <div className="grid grid-cols-2 border-b border-wan-line bg-wan-mist text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("LOGIN");
              setError(null);
            }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              mode === "LOGIN"
                ? "border-wan-tealDeep text-wan-ink bg-white"
                : "border-transparent text-wan-slate hover:text-wan-ink"
            }`}
          >
            <LogIn className="w-3.5 h-3.5" /> Masuk
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("SIGNUP");
              setError(null);
            }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              mode === "SIGNUP"
                ? "border-wan-tealDeep text-wan-ink bg-white"
                : "border-transparent text-wan-slate hover:text-wan-ink"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" /> Daftar Akun Baru
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-7 space-y-4 text-sm">
          {error && (
            <div className="rounded-md bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          {mode === "LOGIN" ? (
            <div>
              <label className="block text-xs font-semibold text-wan-ink mb-1.5">
                Username, Email, atau Nomor Telepon
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="username, email@sekolah.id, atau 08123456789"
                autoFocus
                required
                className="w-full rounded-md border border-wan-line px-3 py-2 text-sm focus:outline-none focus:border-wan-tealDeep"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-wan-ink mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama guru / operator"
                  required
                  className="w-full rounded-md border border-wan-line px-3 py-2 text-sm focus:outline-none focus:border-wan-tealDeep"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-wan-ink mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="email@contoh.id"
                    className="w-full rounded-md border border-wan-line px-3 py-2 text-sm focus:outline-none focus:border-wan-tealDeep"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-wan-ink mb-1">
                    No. Telepon / WA
                  </label>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="08123456789"
                    className="w-full rounded-md border border-wan-line px-3 py-2 text-sm focus:outline-none focus:border-wan-tealDeep"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 -mt-2">
                Isi Email, No. Telepon, atau keduanya. Keduanya bisa dipakai untuk login.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-wan-ink mb-1">
                    Nama Sekolah
                  </label>
                  <input
                    type="text"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="SDN 01 Nusantara"
                    required
                    className="w-full rounded-md border border-wan-line px-3 py-2 text-sm focus:outline-none focus:border-wan-tealDeep"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-wan-ink mb-1">
                    Jenjang
                  </label>
                  <select
                    value={eduCode}
                    onChange={(e) => setEduCode(e.target.value)}
                    className="w-full rounded-md border border-wan-line px-2.5 py-2 text-sm bg-white focus:outline-none focus:border-wan-tealDeep"
                  >
                    {levels.map((lv) => (
                      <option key={lv.code} value={lv.code}>
                        {lv.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1.5">
              Kata Sandi
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "SIGNUP" ? "Minimal 6 karakter" : "Masukkan kata sandi"}
                required
                minLength={mode === "SIGNUP" ? 6 : undefined}
                className="w-full rounded-md border border-wan-line px-3 py-2 pr-10 text-sm focus:outline-none focus:border-wan-tealDeep"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-wan-teal hover:bg-wan-tealHover active:bg-wan-tealDown disabled:opacity-60 text-wan-ink font-bold py-2.5 text-sm transition-colors"
          >
            {loading
              ? "Memproses..."
              : mode === "LOGIN"
              ? "Masuk ke Aplikasi"
              : "Daftar & Langsung Masuk"}
          </button>
        </form>
      </div>
    </div>
  );
}
