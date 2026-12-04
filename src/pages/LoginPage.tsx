import { FormEvent, useState } from "react";
import { BookOpenCheck, Lock, Mail, Phone, School, UserCheck, UserPlus } from "lucide-react";
import { api } from "../api/webApi";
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

  // Sign-Up fields (SD-only Individual Teacher)
  const [fullName, setFullName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [gradeNumber, setGradeNumber] = useState<number>(4);
  const [className, setClassName] = useState("4A");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="min-h-screen flex bg-wan-ink">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-5/12 flex-col justify-between p-12 bg-gradient-to-br from-wan-ink via-wan-inkSoft to-[#102A3A] text-white border-r border-slate-800">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-3.5">
            <img
              src="/favicon.png"
              alt="Logo E-RAPORT WanDrone"
              className="w-12 h-12 rounded-xl bg-white/5 p-1.5 border border-wan-teal/40 object-contain shadow-lg"
            />
            <div>
              <h1 className="font-display font-bold text-2xl tracking-wide text-white leading-tight">
                E-RAPORT
              </h1>
              <p className="text-xs font-medium text-wan-teal tracking-widest uppercase">
                By WanDrone APP
              </p>
            </div>
          </div>
          <p className="text-slate-300 text-sm leading-relaxed max-w-md pt-4">
            Aplikasi Rapor Kurikulum Merdeka khusus{" "}
            <strong className="text-white">Guru Kelas Sekolah Dasar (SD)</strong> — dilengkapi
            Database Capaian Pembelajaran (CP) resmi Fase A–C, TP Generator terintegrasi,
            Kokurikuler 8 Dimensi Profil Lulusan, import siswa Excel, dan cetak rapor PDF siap
            tanda tangan.
          </p>
        </div>

        <div className="space-y-3 text-xs text-slate-300 bg-white/5 border border-white/10 rounded-xl p-5 backdrop-blur">
          <div className="font-semibold text-wan-teal flex items-center gap-2">
            <BookOpenCheck className="w-4 h-4" />
            <span>Standar Kurikulum SD Kemendikdasmen</span>
          </div>
          <ul className="space-y-1.5 text-slate-300 list-disc list-inside">
            <li>Otomatis deteksi kelas SD (Kelas 1–6) dan Fase A, B, atau C</li>
            <li>TP Generator &amp; TP Tersimpan terintegrasi per mata pelajaran</li>
            <li>Kokurikuler SD mengacu 8 Dimensi Profil Lulusan terbaru</li>
            <li>Data tiap akun guru terisolasi aman dan siap cetak rapor SAS</li>
          </ul>
        </div>
      </div>

      {/* Right Login / Sign Up Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-wan-mist">
        <div className="w-full max-w-md bg-white rounded-2xl border border-wan-line shadow-xl overflow-hidden">
          <div className="p-7 pb-0 space-y-5">
            <div className="flex items-center gap-3 lg:hidden">
              <img
                src="/favicon.png"
                alt="Logo WanDrone"
                className="w-10 h-10 rounded-xl bg-wan-ink p-1 object-contain"
              />
              <div>
                <h1 className="font-display font-bold text-lg text-wan-ink">E-RAPORT</h1>
                <p className="text-[11px] text-wan-tealDeep font-semibold">
                  By WanDrone APP · SD
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 p-1 rounded-xl bg-wan-mist border border-wan-line">
              <button
                type="button"
                onClick={() => {
                  setMode("LOGIN");
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  mode === "LOGIN"
                    ? "bg-white text-wan-ink shadow-sm"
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
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  mode === "SIGNUP"
                    ? "bg-white text-wan-ink shadow-sm"
                    : "text-wan-slate hover:text-wan-ink"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Daftar Akun Guru</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-7 pt-5 space-y-4">
            {mode === "LOGIN" ? (
              <>
                <div>
                  <h2 className="font-display font-bold text-xl text-wan-ink">
                    Masuk ke Aplikasi
                  </h2>
                  <p className="text-xs text-wan-slate mt-0.5">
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
                    className="w-full h-10 rounded-lg border border-wan-line px-3.5 text-sm focus:border-wan-tealDeep focus:outline-none"
                    required
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <h2 className="font-display font-bold text-xl text-wan-ink">
                    Buat Akun Guru SD
                  </h2>
                  <p className="text-xs text-wan-slate mt-0.5">
                    Pendaftaran gratis untuk mengelola rapor kelas SD Anda secara mandiri.
                  </p>
                </div>

                <div className="rounded-lg bg-teal-50 border border-teal-200 px-3.5 py-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-wan-tealDeep">Jenjang Pendidikan</span>
                  <span className="font-mono font-bold text-wan-ink">SD (Sekolah Dasar)</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-wan-ink mb-1">
                    Nama Lengkap Guru &amp; Gelar
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Ibu Santi Rahayu, S.Pd"
                    className="w-full h-10 rounded-lg border border-wan-line px-3 text-sm focus:border-wan-tealDeep focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-wan-ink mb-1">
                    Nama Sekolah Dasar (SD)
                  </label>
                  <div className="relative">
                    <School className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      placeholder="Contoh: SDN Harapan 01"
                      className="w-full h-10 rounded-lg border border-wan-line pl-9 pr-3 text-sm focus:border-wan-tealDeep focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-wan-ink mb-1">
                      Kelas yang Diampu
                    </label>
                    <select
                      value={gradeNumber}
                      onChange={(e) => {
                        const gn = Number(e.target.value);
                        setGradeNumber(gn);
                        setClassName(`Kelas ${gn}`);
                      }}
                      className="w-full h-10 rounded-lg border border-wan-line px-2.5 text-sm bg-white focus:border-wan-tealDeep focus:outline-none"
                    >
                      {SD_GRADES.map((g) => (
                        <option key={g.grade} value={g.grade}>
                          {g.label} ({g.phase})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-wan-ink mb-1">
                      Label Kelas
                    </label>
                    <input
                      type="text"
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      placeholder="Contoh: 4A"
                      className="w-full h-10 rounded-lg border border-wan-line px-3 text-sm focus:border-wan-tealDeep focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-wan-ink mb-1">
                      Email
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="guru@sdn.id"
                        className="w-full h-10 rounded-lg border border-wan-line pl-8 pr-2.5 text-xs focus:border-wan-tealDeep focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-wan-ink mb-1">
                      No. Telepon
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0812xxxx"
                        className="w-full h-10 rounded-lg border border-wan-line pl-8 pr-2.5 text-xs focus:border-wan-tealDeep focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-wan-slate -mt-2">
                  * Isi minimal Email atau Nomor Telepon untuk login nanti.
                </p>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-wan-ink mb-1">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full h-10 rounded-lg border border-wan-line pl-9 pr-3.5 text-sm focus:border-wan-tealDeep focus:outline-none"
                  required
                  minLength={6}
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-lg bg-wan-teal hover:bg-wan-tealHover text-wan-ink font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {loading
                ? "Memproses..."
                : mode === "LOGIN"
                ? "Masuk Sekarang"
                : "Daftar & Mulai Mengajar"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
