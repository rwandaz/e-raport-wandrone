import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  BookOpenText,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Lock,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import { api } from "../api/webApi";
import { CP_PEDOMAN_SUMMARY, formatCpRegulationLabel } from "../lib/cpPedoman";
import { ActionDropdown } from "../components/ActionDropdown";
import { AlertBanner } from "../components/AlertBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar, PageLoadingCard } from "../components/LoadingScreen";
import { LockBanner } from "../components/LockBanner";
import { ModalDialog } from "../components/ModalDialog";
import { PageHeaderCard } from "../components/PageHeaderCard";
import { StudentImportPreviewModal } from "../components/StudentImportPreviewModal";
import { TpGeneratorPanel } from "../components/TpGeneratorPanel";
import { TpImportPreviewModal } from "../components/TpImportPreviewModal";
import type {
  AcademicYear,
  CapaianPembelajaran,
  ClassGroup,
  ExcelImportResult,
  GradeLevel,
  PageId,
  ReportPlaceMode,
  School,
  Student,
  Subject,
  TpImportPreviewData,
  TpImportPreviewRow,
  TujuanPembelajaran,
  UserSession,
} from "../types";
import { formatDateId, formatDateShortId } from "../utils/dateFormat";
import { normalizeReportPlaceMode, resolveSchoolReportPlace } from "../utils/textFormat";
import type { ParsedStudentsExcelResult } from "../utils/eraporSdBridge";
import type { StudentExcelImportRow } from "../utils/eraporSyncProtections";

export function SchoolAndClassPage({
  session,
  academicYearId,
  activeClass,
  activeYear,
  onRefresh,
  onDirtyChange,
}: {
  session: UserSession;
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const isLocked = Boolean(activeYear?.is_final_locked);
  const [school, setSchool] = useState<School | null>(null);
  const [grades, setGrades] = useState<GradeLevel[]>([]);
  const [teacherName, setTeacherName] = useState(session.full_name);
  const [teacherNip, setTeacherNip] = useState(session.nip ?? "");
  const [gradeId, setGradeId] = useState<number>(activeClass?.grade_level_id ?? 0);
  const [className, setClassName] = useState(activeClass?.name ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmGradeChange, setConfirmGradeChange] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  function handleLogoUpload(file: File) {
    if (!school) return;
    if (!file.type.startsWith("image/")) {
      setErr("File logo harus berupa gambar (PNG, JPG, WebP, atau SVG).");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErr("Ukuran file logo maksimal 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const srcUrl = typeof reader.result === "string" ? reader.result : "";
      if (!srcUrl) {
        setErr("Gagal membaca file logo sekolah.");
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || maxDim) * scale));
        const targetH = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setErr("Browser tidak mendukung pemrosesan gambar logo.");
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL("image/png");
        setSchool((prev) => (prev ? { ...prev, logo_url: dataUrl } : prev));
        setErr(null);
      };
      img.onerror = () => setErr("Gambar logo tidak valid atau rusak.");
      img.src = srcUrl;
    };
    reader.onerror = () => setErr("Gagal membaca file logo sekolah.");
    reader.readAsDataURL(file);
  }

  useEffect(() => {
    let cancelled = false;
    setLoadErr(null);
    Promise.all([api.getSchoolProfile(), api.listGradeLevels()])
      .then(([s, g]) => {
        if (cancelled) return;
        setSchool(s);
        setGrades(g);
        const nextGradeId =
          activeClass?.grade_level_id ||
          g.find((x) => x.grade_number === 4)?.id ||
          g[0]?.id ||
          0;
        const nextClassName = activeClass?.name || "";
        setGradeId(nextGradeId);
        setClassName(nextClassName);
        setTeacherName(session.full_name);
        setTeacherNip(session.nip ?? "");
        setSavedSnapshot(
          JSON.stringify({
            school: s,
            teacherName: session.full_name,
            teacherNip: session.nip ?? "",
            gradeId: nextGradeId,
            className: nextClassName,
          })
        );
      })
      .catch((e) => {
        if (!cancelled) {
          setLoadErr(e instanceof Error ? e.message : "Gagal memuat profil guru & sekolah.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeClass?.id, activeClass?.grade_level_id, activeClass?.name, session.full_name, session.nip]);

  const currentSnapshot = school
    ? JSON.stringify({ school, teacherName, teacherNip, gradeId, className })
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

  const selectedGrade = grades.find((g) => g.id === gradeId);

  async function executeSave() {
    if (!school) return;
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      await api.updateTeacherAccount(teacherName, teacherNip);
      const updated = await api.updateSchoolProfile({ ...school, education_level_code: "SD" });
      setSchool(updated);
      if (!isLocked && academicYearId && gradeId) {
        await api.updateActiveClass({
          id: activeClass?.id,
          academic_year_id: academicYearId,
          grade_level_id: gradeId,
          name: className.trim() || selectedGrade?.label || "Kelas SD",
        });
      }
      setSavedSnapshot(
        JSON.stringify({
          school: updated,
          teacherName,
          teacherNip,
          gradeId,
          className,
        })
      );
      setMsg(
        isLocked
          ? "Profil guru & satuan pendidikan SD berhasil disimpan (kelas aktif tetap terkunci karena semester terkunci)."
          : "Profil guru, satuan pendidikan SD, dan kelas aktif berhasil disimpan."
      );
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
      setConfirmGradeChange(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!school) return;
    if (activeClass && gradeId && gradeId !== activeClass.grade_level_id) {
      setConfirmGradeChange(true);
      return;
    }
    await executeSave();
  }

  if (loadErr) {
    return (
      <div className="space-y-4">
        <AlertBanner tone="error" message={loadErr} onClose={() => setLoadErr(null)} />
        <ActionButton variant="dark" onClick={onRefresh}>
          Muat Ulang
        </ActionButton>
      </div>
    );
  }

  if (!school) {
    return (
      <PageLoadingCard
        title="Memuat Profil Guru & Satuan Pendidikan"
        subtitle="Menyiapkan data sekolah, wali kelas, dan rombongan belajar aktif..."
      />
    );
  }

  return (
    <form onSubmit={handleSave} className="w-full space-y-4">
      <ActionLoadingBar active={saving} label="Menyimpan profil guru, sekolah, dan kelas aktif..." />
      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}
      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Perubahan tingkat/nama kelas aktif"
        />
      )}
      {isDirty && (
        <div className="sticky top-0 z-20 rounded-lg border-2 border-amber-400 bg-amber-100 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs shadow-sm">
          <span className="font-bold text-amber-950 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            Ada perubahan pada profil guru/sekolah yang belum disimpan.
          </span>
          <ActionButton
            type="submit"
            variant="dark"
            loading={saving}
            loadingText="Menyimpan..."
            icon={<Save className="w-3.5 h-3.5" />}
            className="w-full sm:w-auto"
          >
            Simpan Perubahan
          </ActionButton>
        </div>
      )}

      {/* Bagian 1: Identitas Guru & Kelas Aktif */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-wan-line">
          <div>
            <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink">
              Identitas Guru &amp; Kelas yang Diampu (Mode Guru Individu)
            </h3>
            <p className="text-xs text-wan-slate">
              Kelas dan Fase di bawah ini otomatis terdeteksi di seluruh menu CP &amp; TP, Input
              Nilai, Kokurikuler, dan Cetak Rapor.
            </p>
          </div>
          <span className="inline-flex items-center rounded-md bg-[#CCFBF1] border border-[#2DD4BF] px-2.5 py-1 text-xs font-bold text-[#0F766E]">
            Jenjang: SD · {selectedGrade ? `${selectedGrade.label} (Fase ${selectedGrade.phase_code})` : "Memuat..."}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">
              Nama Wali Kelas / Guru
            </label>
            <input
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm focus:border-wan-tealDeep focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">
              NIP Guru (Opsional)
            </label>
            <input
              value={teacherNip}
              onChange={(e) => setTeacherNip(e.target.value)}
              placeholder="NIP 18 digit"
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm focus:border-wan-tealDeep focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">
              Tingkat Kelas SD
            </label>
            <select
              value={gradeId}
              disabled={isLocked}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setGradeId(nextId);
                const found = grades.find((g) => g.id === nextId);
                if (found && (!className || className.startsWith("Kelas "))) {
                  setClassName(found.label);
                }
              }}
              className="w-full h-10 rounded border border-wan-line px-3 text-sm bg-white focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label} (Fase {g.phase_code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">
              Nama Kelas / Rombongan Belajar Anda
            </label>
            <input
              value={className}
              disabled={isLocked}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="Misalnya: 4A atau Kelas 4"
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
              required
            />
          </div>
        </div>
      </div>

      {/* Bagian 2: Identitas Sekolah */}
      <div className="bg-white rounded-lg border border-wan-line p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-wan-line">
          <div>
            <h3 className="font-display font-bold text-sm sm:text-base text-wan-ink">
              Identitas Satuan Pendidikan (Kop Rapor)
            </h3>
            <p className="text-xs text-wan-slate">
              Data Kepala Sekolah, wilayah penanggalan dokumen, dan NIP otomatis mengisi Kop Rapor &amp; blok tanda tangan seluruh dokumen PDF/cetak.
            </p>
          </div>
          <span className="text-xs font-mono text-wan-slate">Jenjang Terdaftar: SD</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-wan-ink mb-1">
              Nama Sekolah Dasar
            </label>
            <input
              value={school.name}
              onChange={(e) => setSchool({ ...school, name: e.target.value })}
              className="w-full h-10 rounded border border-wan-line px-3 text-sm focus:border-wan-tealDeep focus:outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">
              Jenjang Pendidikan
            </label>
            <input
              value="SD - Sekolah Dasar"
              disabled
              className="w-full h-10 rounded border border-wan-line bg-wan-mist px-3 text-sm text-wan-slate font-medium"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">NPSN (Opsional)</label>
            <input
              value={school.npsn ?? ""}
              onChange={(e) => setSchool({ ...school, npsn: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">NSS / Kode Sekolah (Opsional)</label>
            <input
              value={school.nss ?? ""}
              onChange={(e) => setSchool({ ...school, nss: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">Email Sekolah (Opsional)</label>
            <input
              value={school.email ?? ""}
              onChange={(e) => setSchool({ ...school, email: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-wan-ink mb-1">Alamat Sekolah</label>
            <input
              value={school.address}
              onChange={(e) => setSchool({ ...school, address: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">Desa / Kelurahan (Opsional)</label>
            <input
              value={school.village ?? ""}
              onChange={(e) => setSchool({ ...school, village: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">Kecamatan (Opsional)</label>
            <input
              value={school.district ?? ""}
              onChange={(e) => setSchool({ ...school, district: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">Kabupaten / Kota</label>
            <input
              value={school.city}
              onChange={(e) => setSchool({ ...school, city: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">Provinsi</label>
            <input
              value={school.province}
              onChange={(e) => setSchool({ ...school, province: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">Nama Kepala Sekolah</label>
            <input
              value={school.principal_name ?? ""}
              onChange={(e) => setSchool({ ...school, principal_name: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-wan-ink mb-1">NIP Kepala Sekolah (Opsional)</label>
            <input
              value={school.principal_nip ?? ""}
              onChange={(e) => setSchool({ ...school, principal_nip: e.target.value })}
              className="w-full h-10 rounded border border-wan-line bg-white px-3 text-sm"
            />
          </div>
          {(() => {
            const activePlaceMode = normalizeReportPlaceMode(school.report_place_mode);
            const placeOptions: {
              value: ReportPlaceMode;
              label: string;
              rawValue: string;
            }[] = [
              {
                value: "village",
                label: "Desa / Kelurahan",
                rawValue: (school.village ?? "").trim(),
              },
              {
                value: "district",
                label: "Kecamatan",
                rawValue: (school.district ?? "").trim(),
              },
              {
                value: "city",
                label: "Kabupaten / Kota",
                rawValue: (school.city ?? "").trim() === "-" ? "" : (school.city ?? "").trim(),
              },
            ];
            const selectedOpt = placeOptions.find((o) => o.value === activePlaceMode);
            return (
              <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-wan-line bg-wan-mist/60 p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-wan-ink">
                      Tempat Penanggalan di Seluruh Dokumen Cetak
                    </div>
                    <p className="text-[11px] text-wan-slate">
                      Pilih nama tempat sebelum tanggal pada blok tanda tangan Rapor, Biodata/Sampul, Leger, Buku Induk, dan Daftar Nilai.
                    </p>
                  </div>
                  <span className="inline-flex items-center rounded-md border border-[#0F766E]/40 bg-[#CCFBF1] px-2.5 py-1 text-[11px] font-bold text-[#0A0E16] shrink-0">
                    Pratinjau: {resolveSchoolReportPlace(school)},{" "}
                    {formatDateId(activeYear?.final_report_date ?? new Date())}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {placeOptions.map((opt) => {
                    const checked = activePlaceMode === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                          checked
                            ? "border-[#0F766E] bg-white shadow-sm ring-1 ring-[#0F766E]/30"
                            : "border-wan-line bg-white/70 hover:bg-white"
                        }`}
                      >
                        <input
                          type="radio"
                          name="report_place_mode"
                          value={opt.value}
                          checked={checked}
                          onChange={() => setSchool({ ...school, report_place_mode: opt.value })}
                          className="mt-0.5 accent-[#0F766E]"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-wan-ink">{opt.label}</div>
                          <div
                            className={`text-[11px] truncate ${
                              opt.rawValue ? "text-wan-slate" : "text-amber-700 italic"
                            }`}
                            title={opt.rawValue || "Belum diisi"}
                          >
                            {opt.rawValue || "Belum diisi"}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                {selectedOpt && !selectedOpt.rawValue && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                    Kolom <strong>{selectedOpt.label}</strong> masih kosong; dokumen sementara memakai fallback{" "}
                    <strong>{resolveSchoolReportPlace(school)}</strong> hingga kolom tersebut diisi.
                  </p>
                )}
              </div>
            );
          })()}
          <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-dashed border-wan-line bg-wan-mist/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-14 h-14 rounded-lg border border-wan-line bg-white flex items-center justify-center overflow-hidden shrink-0">
                {school.logo_url ? (
                  <img
                    src={school.logo_url}
                    alt="Logo Dokumen Sekolah"
                    className="w-12 h-12 object-contain"
                  />
                ) : (
                  <span className="text-[10px] font-semibold text-slate-400 text-center px-1 leading-tight">
                    Tanpa Logo
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-wan-ink">
                  Logo Sekolah untuk Sampul Rapor (Opsional)
                </div>
                <p className="text-[11px] text-wan-slate leading-snug">
                  Ditampilkan khusus pada halaman Sampul Depan Rapor (A4) di menu Rapor Semester. Format PNG/JPG/WebP otomatis diperkecil agar tajam dan ringan saat cetak PDF.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleLogoUpload(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] text-[#0A0E16] px-3 text-xs font-bold"
              >
                <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                {school.logo_url ? "Ganti Logo" : "Unggah Logo"}
              </button>
              {school.logo_url && (
                <button
                  type="button"
                  onClick={() => setSchool({ ...school, logo_url: null })}
                  className="h-9 inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="pt-1 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-5 text-xs font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? "Menyimpan..." : "Simpan Profil Guru & Sekolah"}</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmGradeChange}
        title="Ubah Tingkat Kelas Aktif"
        message={`Anda mengubah tingkat kelas dari "${activeClass?.grade_label ?? "-"}" (Fase ${activeClass?.phase_code ?? "-"}) menjadi "${selectedGrade?.label ?? "-"}" (Fase ${selectedGrade?.phase_code ?? "-"}).`}
        details={[
          "Katalog CP & penyusunan TP akan mengikuti Fase tingkat kelas baru.",
          "TP dan nilai yang sebelumnya sudah tersimpan pada tingkat kelas lama tetap tersimpan di database, tetapi tidak muncul pada filter tingkat kelas baru.",
          "Lanjutkan hanya jika rombongan belajar ini memang berpindah tingkat atau salah pilih kelas awal.",
        ]}
        confirmLabel="Ya, Ubah Tingkat Kelas"
        tone="warning"
        busy={saving}
        onConfirm={executeSave}
        onCancel={() => setConfirmGradeChange(false)}
      />
    </form>
  );
}

export function AcademicYearsPage({
  onRefresh,
  onActivatedYear,
  onDirtyChange,
}: {
  onRefresh: () => void;
  onActivatedYear?: (id: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const defaultBaseYear = (() => {
    const now = new Date();
    return now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  })();
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [yearLabel, setYearLabel] = useState(`${defaultBaseYear}/${defaultBaseYear + 1}`);
  const [sem1Date, setSem1Date] = useState(`${defaultBaseYear}-12-18`);
  const [sem2Date, setSem2Date] = useState(`${defaultBaseYear + 1}-06-19`);
  const [activeSemester, setActiveSemester] = useState<1 | 2>(1);
  const [creatingPkg, setCreatingPkg] = useState(false);
  const [createPkgOpen, setCreatePkgOpen] = useState(false);
  const [createPkgErr, setCreatePkgErr] = useState<string | null>(null);
  const [addingSemKey, setAddingSemKey] = useState<string | null>(null);

  const [editingDateId, setEditingDateId] = useState<string | null>(null);
  const [editDateVal, setEditDateVal] = useState("");
  const [savingDate, setSavingDate] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    details?: string[];
    confirmLabel: string;
    tone: "danger" | "warning" | "primary";
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  async function load() {
    setYears(await api.listAcademicYears());
  }

  useEffect(() => {
    load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  const isDateDirty = editingDateId !== null;
  useEffect(() => {
    onDirtyChange?.(isDateDirty);
    return () => onDirtyChange?.(false);
  }, [isDateDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDateDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDateDirty]);

  const groupedYears = useMemo(() => {
    const map = new Map<string, AcademicYear[]>();
    for (const y of years) {
      const arr = map.get(y.year_label) ?? [];
      arr.push(y);
      map.set(y.year_label, arr);
    }
    return Array.from(map.entries()).map(([label, items]) => ({
      label,
      items: items.sort((a, b) => a.semester - b.semester),
      hasActive: items.some((i) => i.is_active),
    }));
  }, [years]);

  async function handleAddPackage(e: FormEvent) {
    e.preventDefault();
    setCreatePkgErr(null);
    setMsg(null);
    setErr(null);
    setCreatingPkg(true);
    try {
      const res = await api.createAcademicYearPackage({
        year_label: yearLabel,
        sem1_report_date: sem1Date || undefined,
        sem2_report_date: sem2Date || undefined,
        active_semester: activeSemester,
        set_active: true,
      });
      const chosenId = activeSemester === 1 ? res.sem1.id : res.sem2.id;
      setCreatePkgOpen(false);
      setMsg(
        `Paket Tahun Ajaran ${yearLabel} (Semester 1 & 2 sepaket) berhasil dibuat. Semester ${activeSemester} langsung aktif.`
      );
      await load();
      if (onActivatedYear) {
        onActivatedYear(chosenId);
      } else {
        onRefresh();
      }
    } catch (e) {
      setCreatePkgErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCreatingPkg(false);
    }
  }

  async function handleCompleteMissingSemester(pkgLabel: string, semester: 1 | 2) {
    const key = `${pkgLabel}:${semester}`;
    setAddingSemKey(key);
    setErr(null);
    setMsg(null);
    try {
      const yearNums = pkgLabel.match(/20\d{2}/g);
      const startYr = yearNums?.[0] ? Number(yearNums[0]) : defaultBaseYear;
      const endYr = yearNums?.[1] ? Number(yearNums[1]) : startYr + 1;
      const reportDate = semester === 1 ? `${startYr}-12-18` : `${endYr}-06-19`;
      await api.createAcademicYear({
        year_label: pkgLabel,
        semester,
        final_report_date: reportDate,
        set_active: false,
      });
      setMsg(`Semester ${semester} ditambahkan ke paket ${pkgLabel}.`);
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setAddingSemKey(null);
    }
  }

  async function handleSaveReportDate(y: AcademicYear) {
    setSavingDate(true);
    setErr(null);
    setMsg(null);
    try {
      await api.updateAcademicYear(y.id, {
        year_label: y.year_label,
        semester: y.semester,
        final_report_date: editDateVal.trim() || null,
      });
      setEditingDateId(null);
      setMsg(
        `Tanggal Pembagian Rapor untuk ${y.year_label} Semester ${y.semester} berhasil diperbarui.`
      );
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingDate(false);
    }
  }

  async function runConfirmed() {
    if (!confirmState) return;
    setConfirmBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <div className="space-y-4 w-full">
      {years.length === 0 && (
        <EmptyStateBanner
          title="Belum Ada Tahun Ajaran Terdaftar"
          description="Tambahkan paket Tahun Ajaran (Semester 1 & Semester 2 sepaket) agar dapat mengelola siswa, TP, dan penilaian."
          actionLabel="+ Buat Paket Tahun Ajaran"
          onAction={() => {
            setCreatePkgErr(null);
            setCreatePkgOpen(true);
          }}
        />
      )}

      <ActionLoadingBar
        active={savingDate || confirmBusy}
        label={confirmBusy ? "Memperbarui status tahun ajaran..." : "Menyimpan perubahan tanggal rapor..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      <PageHeaderCard
        title="Paket Tahun Ajaran"
        badges={(() => {
          const active = years.find((y) => y.is_active);
          return active ? (
            <span className="inline-flex items-center rounded-md bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[11px] font-bold text-emerald-950">
              Aktif: {active.year_label} · Sem {active.semester}
            </span>
          ) : undefined;
        })()}
        actions={
          <ActionButton
            variant="primary"
            icon={<Plus className="w-3.5 h-3.5" />}
            onClick={() => {
              setCreatePkgErr(null);
              setCreatePkgOpen(true);
            }}
            className="w-full sm:w-auto"
          >
            Buat Paket
          </ActionButton>
        }
      />

      <div className="space-y-3">
        {groupedYears.map((pkg) => (
          <div key={pkg.label} className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-wan-mist border-b border-wan-line flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0F766E]" />
                <span className="font-display font-bold text-sm text-wan-ink">
                  Tahun Ajaran {pkg.label}
                </span>
                {pkg.hasActive && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                    Sedang Aktif
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!pkg.items.some((i) => i.semester === 1) && (
                  <button
                    type="button"
                    disabled={addingSemKey === `${pkg.label}:1`}
                    onClick={() => handleCompleteMissingSemester(pkg.label, 1)}
                    className="h-7 inline-flex items-center gap-1 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#2DD4BF] text-[#0A0E16] px-2.5 text-[11px] font-semibold disabled:opacity-50"
                  >
                    {addingSemKey === `${pkg.label}:1` && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{addingSemKey === `${pkg.label}:1` ? "Menambahkan..." : "+ Lengkapi Semester 1"}</span>
                  </button>
                )}
                {!pkg.items.some((i) => i.semester === 2) && (
                  <button
                    type="button"
                    disabled={addingSemKey === `${pkg.label}:2`}
                    onClick={() => handleCompleteMissingSemester(pkg.label, 2)}
                    className="h-7 inline-flex items-center gap-1 rounded border border-[#0F766E] bg-[#CCFBF1] hover:bg-[#2DD4BF] text-[#0A0E16] px-2.5 text-[11px] font-semibold disabled:opacity-50"
                  >
                    {addingSemKey === `${pkg.label}:2` && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{addingSemKey === `${pkg.label}:2` ? "Menambahkan..." : "+ Lengkapi Semester 2"}</span>
                  </button>
                )}
                {!pkg.hasActive && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        title: "Hapus Paket Tahun Ajaran",
                        message: `Yakin ingin menghapus seluruh paket Tahun Ajaran ${pkg.label} (${pkg.items.length} semester)?`,
                        details: [
                          "Seluruh kelas, penempatan siswa semester tersebut, Tujuan Pembelajaran, nilai sumatif/SAS, kokurikuler, ekstrakurikuler, absensi, dan arsip rapor PDF dalam tahun ajaran ini akan dihapus permanen.",
                          "Data akun guru & profil sekolah tidak ikut terhapus.",
                        ],
                        confirmLabel: "Ya, Hapus 1 Paket",
                        tone: "danger",
                        onConfirm: async () => {
                          await api.deleteAcademicYearPackage(pkg.label);
                          setMsg(`Paket Tahun Ajaran ${pkg.label} telah dihapus permanen.`);
                        },
                      })
                    }
                    className="h-7 inline-flex items-center gap-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 text-[11px] font-semibold"
                  >
                    <Trash2 className="w-3 h-3" /> Hapus Paket
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm min-w-[680px]">
                <thead className="bg-slate-100 text-wan-slate text-xs border-b border-wan-line">
                  <tr>
                    <th className="text-left px-4 py-2.5 w-44">Semester</th>
                    <th className="text-left px-4 py-2.5">Tanggal Pembagian Rapor</th>
                    <th className="text-left px-4 py-2.5 w-28">Status</th>
                    <th className="text-left px-4 py-2.5 w-48">Kunci Nilai Semester</th>
                    <th className="text-right px-4 py-2.5 w-52">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-wan-line">
                  {pkg.items.map((y) => {
                    const isEditingDate = editingDateId === y.id;
                    return (
                      <tr key={y.id} className="hover:bg-wan-mist">
                        <td className="px-4 py-3 font-semibold text-wan-ink">
                          Semester {y.semester} ({y.semester === 1 ? "Ganjil" : "Genap"})
                        </td>
                        <td className="px-4 py-3 text-xs text-wan-slate">
                          {isEditingDate ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <input
                                  type="date"
                                  value={editDateVal}
                                  onChange={(e) => setEditDateVal(e.target.value)}
                                  className="h-8 rounded border border-[#0F766E] px-2 text-xs font-mono bg-white"
                                />
                                <button
                                  type="button"
                                  disabled={savingDate}
                                  onClick={() => handleSaveReportDate(y)}
                                  className="h-8 rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                                >
                                  {savingDate ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                  <span>{savingDate ? "Menyimpan..." : "Simpan"}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={savingDate}
                                  onClick={() => setEditingDateId(null)}
                                  className="h-8 rounded border border-wan-line bg-white hover:bg-slate-100 text-slate-600 px-2 text-[11px] font-semibold"
                                >
                                  Batal
                                </button>
                              </div>
                              <p className="text-[11px] text-amber-800">
                                Perubahan tanggal otomatis berlaku pada cetakan Rapor PDF &amp; halaman validasi rapor semester ini (kecuali rapor yang sudah difinalisasi arsip).
                              </p>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono">
                                {y.final_report_date ? (
                                  <>
                                    {formatDateId(y.final_report_date)}{" "}
                                    <span className="text-slate-400">
                                      ({formatDateShortId(y.final_report_date)})
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-rose-600 font-semibold">Belum diisi</span>
                                )}
                              </span>
                              <button
                                type="button"
                                disabled={y.is_final_locked}
                                onClick={() => {
                                  setEditingDateId(y.id);
                                  setEditDateVal(y.final_report_date ?? "");
                                }}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-2 py-0.5 text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                                title={
                                  y.is_final_locked
                                    ? "Semester sedang terkunci — buka kunci terlebih dahulu"
                                    : "Ubah tanggal pembagian rapor"
                                }
                              >
                                <Edit3 className="w-3 h-3" /> Edit Tanggal
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {y.is_active ? (
                            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                              Aktif
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Non-aktif</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                title: y.is_final_locked
                                  ? "Buka Kunci Nilai Semester"
                                  : "Kunci Nilai Semester",
                                message: y.is_final_locked
                                  ? `Buka kembali pengeditan data untuk ${y.year_label} Semester ${y.semester}?`
                                  : `Kunci pengeditan data untuk ${y.year_label} Semester ${y.semester} agar aman sebelum rapor dibagikan?`,
                                details: y.is_final_locked
                                  ? [
                                      "Guru kembali bisa menambah/mengubah TP, menginput nilai, mengubah kehadiran, catatan wali kelas, kokurikuler, dan ekstrakurikuler pada semester ini.",
                                      "Rapor siswa yang sudah berstatus Terfinalisasi tetap menampilkan arsip terkunci sampai diperbarui ulang.",
                                    ]
                                  : [
                                      "Seluruh menu Input Nilai, CP & TP, Siswa, Kokurikuler, Ekstrakurikuler, dan Absensi akan terkunci (hanya baca) pada semester ini.",
                                      "Cetak Rapor PDF, Buku Induk, dan Ekspor Excel E-Raport Dapodik tetap bisa digunakan.",
                                    ],
                                confirmLabel: y.is_final_locked ? "Ya, Buka Kunci" : "Ya, Kunci Nilai",
                                tone: "warning",
                                onConfirm: async () => {
                                  await api.toggleAcademicYearLock(y.id, "final", !y.is_final_locked);
                                  setMsg("Status kunci nilai berhasil diperbarui.");
                                },
                              })
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium ${
                              y.is_final_locked
                                ? "bg-rose-50 text-rose-700 hover:bg-rose-100"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {y.is_final_locked ? (
                              <Lock className="w-3.5 h-3.5" />
                            ) : (
                              <Unlock className="w-3.5 h-3.5" />
                            )}
                            {y.is_final_locked ? "Terkunci" : "Terbuka"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!y.is_active && (
                            <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    title: "Aktifkan Semester Tahun Ajaran",
                                    message: `Pindahkan workspace aktif ke ${y.year_label} Semester ${y.semester}?`,
                                    details: [
                                      "Daftar siswa dan kelas rombongan belajar pada paket Tahun Ajaran yang sama akan disinkronkan otomatis.",
                                      "Filter TP pada menu Input Nilai dan Ekspor E-Raport Dapodik otomatis menyesuaikan Semester aktif yang dipilih.",
                                    ],
                                    confirmLabel: "Ya, Aktifkan",
                                    tone: "primary",
                                    onConfirm: async () => {
                                      await api.setActiveAcademicYear(y.id);
                                      onActivatedYear?.(y.id);
                                      setMsg(
                                        `Tahun Ajaran ${y.year_label} Semester ${y.semester} kini aktif.`
                                      );
                                    },
                                  })
                                }
                                className="h-8 inline-flex items-center justify-center rounded bg-[#CCFBF1] hover:bg-[#2DD4BF] text-[#0A0E16] px-3 text-xs font-semibold"
                              >
                                Aktifkan
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    title: "Hapus Semester Tahun Ajaran",
                                    message: `Hapus ${y.year_label} Semester ${y.semester}?`,
                                    details: [
                                      "Seluruh nilai, penempatan siswa, absensi, ekstrakurikuler, TP milik semester ini, dan arsip rapor PDF pada semester ini akan terhapus permanen.",
                                      "Data semester pasangan (misal Semester 1 bila yang dihapus Semester 2) tetap tersimpan.",
                                    ],
                                    confirmLabel: "Ya, Hapus Semester",
                                    tone: "danger",
                                    onConfirm: async () => {
                                      await api.deleteAcademicYear(y.id);
                                      setMsg(`Tahun Ajaran ${y.year_label} Semester ${y.semester} dihapus.`);
                                    },
                                  })
                                }
                                className="h-8 w-8 inline-flex items-center justify-center rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold"
                                title="Hapus semester ini"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      <ModalDialog
        open={createPkgOpen}
        title="Buat Paket Tahun Ajaran"
        subtitle="1 Tahun Ajaran = Semester 1 (Ganjil) & Semester 2 (Genap) sekaligus"
        maxWidthClass="max-w-xl"
        busy={creatingPkg}
        onClose={() => {
          setCreatePkgOpen(false);
          setCreatePkgErr(null);
        }}
      >
        <form onSubmit={handleAddPackage} className="space-y-4 text-xs">
          {createPkgErr && (
            <AlertBanner
              tone="error"
              message={createPkgErr}
              onClose={() => setCreatePkgErr(null)}
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Tahun Ajaran</label>
              <input
                value={yearLabel}
                onChange={(e) => setYearLabel(e.target.value)}
                placeholder="2026/2027"
                disabled={creatingPkg}
                className="w-full h-10 rounded-lg border border-wan-line px-3 text-sm focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100"
                autoFocus
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Langsung Aktifkan</label>
              <select
                value={activeSemester}
                onChange={(e) => setActiveSemester(Number(e.target.value) as 1 | 2)}
                disabled={creatingPkg}
                className="w-full h-10 rounded-lg border border-wan-line px-3 text-sm bg-white focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100"
              >
                <option value={1}>Semester 1 (Ganjil)</option>
                <option value={2}>Semester 2 (Genap)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-wan-ink mb-1">
                Tanggal Rapor Semester 1
              </label>
              <input
                type="date"
                value={sem1Date}
                onChange={(e) => setSem1Date(e.target.value)}
                disabled={creatingPkg}
                className="w-full h-10 rounded-lg border border-wan-line px-3 text-sm focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-wan-ink mb-1">
                Tanggal Rapor Semester 2
              </label>
              <input
                type="date"
                value={sem2Date}
                onChange={(e) => setSem2Date(e.target.value)}
                disabled={creatingPkg}
                className="w-full h-10 rounded-lg border border-wan-line px-3 text-sm focus:border-wan-tealDeep focus:outline-none disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-wan-line">
            <button
              type="button"
              disabled={creatingPkg}
              onClick={() => {
                setCreatePkgOpen(false);
                setCreatePkgErr(null);
              }}
              className="h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 px-4 font-semibold text-wan-ink disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creatingPkg}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {creatingPkg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{creatingPkg ? "Membuat..." : "Buat Paket 1 Tahun"}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {confirmState && (
        <ConfirmDialog
          open={true}
          title={confirmState.title}
          message={confirmState.message}
          details={confirmState.details}
          confirmLabel={confirmState.confirmLabel}
          tone={confirmState.tone}
          busy={confirmBusy}
          onConfirm={runConfirmed}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}

export function StudentsPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
  onRefresh,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onNavigate: (page: PageId) => void;
  onRefresh: () => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");

  // Modal Form Identitas Lengkap sesuai data Peserta Didik e-Rapor Dapodik
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [modalAbsen, setModalAbsen] = useState("");
  const [modalNis, setModalNis] = useState("");
  const [modalNisn, setModalNisn] = useState("");
  const [modalNik, setModalNik] = useState("");
  const [modalName, setModalName] = useState("");
  const [modalGender, setModalGender] = useState<"L" | "P">("L");
  const [modalBirthPlace, setModalBirthPlace] = useState("");
  const [modalBirthDate, setModalBirthDate] = useState("");
  const [modalReligion, setModalReligion] = useState("");
  const [modalAddress, setModalAddress] = useState("");
  const [modalFather, setModalFather] = useState("");
  const [modalMother, setModalMother] = useState("");
  const [modalPhone, setModalPhone] = useState("");
  const [modalStatus, setModalStatus] = useState("AKTIF");
  const [savingModal, setSavingModal] = useState(false);
  const [modalErr, setModalErr] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  const [importSourceBusy, setImportSourceBusy] = useState<"excel" | "erapor" | null>(null);
  const [exportingStudentsBusy, setExportingStudentsBusy] = useState<"data" | "template" | null>(null);
  const [importPreviewState, setImportPreviewState] = useState<{
    fileName: string;
    parsed: ParsedStudentsExcelResult;
    existingStudents: Student[];
  } | null>(null);
  const [importResult, setImportResult] = useState<ExcelImportResult | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  const classGroupId = activeClass?.id ?? "";
  const isLocked = Boolean(activeYear?.is_final_locked);

  async function loadAll() {
    if (!classGroupId) {
      setStudents([]);
      return;
    }
    setStudents(await api.listStudents(academicYearId, classGroupId));
  }

  useEffect(() => {
    setSearch("");
    setImportResult(null);
    setImportPreviewState(null);
    setStudentModalOpen(false);
    loadAll().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [academicYearId, classGroupId]);

  function openStudentDetailModal(s: Student | null) {
    setEditingStudent(s);
    setModalAbsen(s?.attendance_number ? String(s.attendance_number) : "");
    setModalNis(s?.nis ?? "");
    setModalNisn(s?.nisn ?? "");
    setModalNik(s?.nik ?? "");
    setModalName(s?.full_name ?? "");
    setModalGender(s?.gender ?? "L");
    setModalBirthPlace(s?.birth_place ?? "");
    setModalBirthDate(s?.birth_date ? s.birth_date.slice(0, 10) : "");
    setModalReligion(s?.religion ?? "");
    setModalAddress(s?.address ?? "");
    setModalFather(s?.father_name ?? "");
    setModalMother(s?.mother_name ?? "");
    setModalPhone(s?.guardian_phone ?? "");
    setModalStatus(s?.status || "AKTIF");
    setMsg(null);
    setErr(null);
    setModalErr(null);
    setStudentModalOpen(true);
  }

  async function handleSaveStudentModal(e: FormEvent) {
    e.preventDefault();
    if (!modalName.trim() || !classGroupId) return;
    setSavingModal(true);
    setErr(null);
    setModalErr(null);
    setMsg(null);
    try {
      await api.upsertStudent({
        id: editingStudent?.id,
        academic_year_id: academicYearId,
        class_group_id: classGroupId,
        attendance_number: modalAbsen ? Number(modalAbsen) : undefined,
        nis: modalNis || undefined,
        nisn: modalNisn || undefined,
        nik: modalNik || undefined,
        full_name: modalName,
        gender: modalGender,
        birth_place: modalBirthPlace || undefined,
        birth_date: modalBirthDate || undefined,
        religion: modalReligion || undefined,
        address: modalAddress || undefined,
        father_name: modalFather || undefined,
        mother_name: modalMother || undefined,
        guardian_phone: modalPhone || undefined,
        status: modalStatus || "AKTIF",
      });
      setMsg(
        editingStudent
          ? `Data lengkap siswa "${modalName}" berhasil diperbarui.`
          : `Siswa "${modalName}" berhasil ditambahkan lengkap ke ${activeClass?.name ?? "kelas aktif"}.`
      );
      setStudentModalOpen(false);
      setEditingStudent(null);
      await loadAll();
      onRefresh();
    } catch (e) {
      setModalErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingModal(false);
    }
  }

  async function handleDownloadTemplate() {
    setErr(null);
    setExportingStudentsBusy("template");
    try {
      const file = await api.exportStudentsTemplateExcel();
      setMsg(`Template Excel siswa berhasil diunduh (${file}).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setExportingStudentsBusy(null);
    }
  }

  async function handleExportStudentsData() {
    if (!classGroupId || !activeClass) return;
    setErr(null);
    setExportingStudentsBusy("data");
    try {
      const file = await api.exportStudentsDataExcel(
        academicYearId,
        classGroupId,
        activeClass.name
      );
      setMsg(`Data lengkap siswa berhasil diekspor (${file}).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setExportingStudentsBusy(null);
    }
  }

  async function handleOpenImportPreview(mode: "excel" | "erapor") {
    if (!classGroupId) return;
    setImporting(true);
    setImportSourceBusy(mode);
    setErr(null);
    setMsg(null);
    setImportResult(null);
    try {
      const res = await api.pickAndParseStudentsExcel(academicYearId, classGroupId, mode);
      if (res) {
        if (res.parsed.students.length === 0) {
          setErr("Tidak ditemukan data peserta didik di dalam file Excel yang dipilih.");
          return;
        }
        setImportPreviewState(res);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
      setImportSourceBusy(null);
    }
  }

  async function handleApplyImportPreview(params: {
    rows: StudentExcelImportRow[];
    skipAttendanceOverwrite: boolean;
  }) {
    if (!classGroupId || !importPreviewState) return;
    setImporting(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.applyStudentImportPlan({
        academicYearId,
        classGroupId,
        rows: params.rows,
        existingStudents: importPreviewState.existingStudents,
        skipAttendanceOverwrite: params.skipAttendanceOverwrite,
      });
      setImportPreviewState(null);
      setImportResult(res);
      const parts: string[] = [];
      if ((res.added_count ?? 0) > 0) parts.push(`${res.added_count} siswa baru ditambahkan`);
      if ((res.updated_count ?? 0) > 0) parts.push(`${res.updated_count} siswa diperbarui`);
      if ((res.skipped_count ?? 0) > 0) parts.push(`${res.skipped_count} dilewati`);
      setMsg(
        parts.length > 0
          ? `Impor selesai (${parts.join(", ")}).`
          : `Impor selesai: ${res.success_rows} siswa diproses.`
      );
      await loadAll();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  }

  async function confirmRemoveFromClass() {
    if (!confirmDelete?.enrollment_id) {
      await confirmDeleteStudent();
      return;
    }
    setDeleting(true);
    try {
      await api.removeStudentFromClass(confirmDelete.enrollment_id);
      setMsg(
        `Siswa "${confirmDelete.full_name}" dikeluarkan dari kelas semester ini (riwayat Buku Induk semester lain tetap aman).`
      );
      setConfirmDelete(null);
      await loadAll();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  async function confirmDeleteStudent() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await api.deleteStudent(confirmDelete.id);
      setMsg(`Siswa "${confirmDelete.full_name}" telah dihapus permanen beserta seluruh riwayat.`);
      setConfirmDelete(null);
      await loadAll();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.nis ?? "").toLowerCase().includes(q) ||
        (s.nisn ?? "").toLowerCase().includes(q)
    );
  }, [students, search]);

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Ditemukan"
        description="Atur tingkat kelas dan nama kelas Anda terlebih dahulu pada menu Profil Guru & Kelas."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  const missingNisnCount = students.filter((s) => !s.nisn?.trim()).length;
  const missingNisCount = students.filter((s) => !s.nis?.trim()).length;

  return (
    <div className="space-y-3 w-full">
      <div className="bg-white rounded-lg border border-wan-line shadow-sm px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          {students.length > 0 ? (
            <span className="h-9 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-950 bg-emerald-100 border border-emerald-300 px-2.5 rounded-lg shrink-0 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              {students.length} Siswa
            </span>
          ) : (
            <span className="h-9 inline-flex items-center gap-1.5 text-xs font-bold text-amber-950 bg-amber-100 border border-amber-300 px-2.5 rounded-lg shrink-0 whitespace-nowrap">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
              0 Siswa
            </span>
          )}
          {students.length > 0 && (missingNisnCount > 0 || missingNisCount > 0) && (
            <span className="h-9 inline-flex items-center text-[11px] text-amber-950 bg-amber-100 border border-amber-300 px-2.5 rounded-lg font-semibold shrink-0 whitespace-nowrap">
              {missingNisnCount > 0 ? `${missingNisnCount} tanpa NISN` : ""}
              {missingNisnCount > 0 && missingNisCount > 0 ? " · " : ""}
              {missingNisCount > 0 ? `${missingNisCount} tanpa NIS` : ""}
            </span>
          )}
          {students.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                data-allow-empty="true"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, NIS, atau NISN..."
                className="w-full h-9 rounded-lg border border-wan-line bg-white pl-8 pr-3 text-xs focus:border-wan-tealDeep focus:outline-none"
              />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <ActionButton
            variant="primary"
            disabled={isLocked}
            onClick={() => openStudentDetailModal(null)}
            icon={<Plus className="w-3.5 h-3.5" />}
            className="flex-1 sm:flex-none"
          >
            Tambah Siswa
          </ActionButton>
          <ActionDropdown
            label={
              importSourceBusy
                ? "Mengimpor..."
                : exportingStudentsBusy
                ? "Menyiapkan..."
                : "Impor / Ekspor"
            }
            icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />}
            busy={importing || exportingStudentsBusy !== null}
            menuWidthClass="w-72"
            items={[
              { type: "header", label: "Impor Massal" },
              {
                key: "import-erapor",
                label: "Impor dari E-Raport Dapodik (.xlsx)",
                description: "Deteksi rombel & konfirmasi rincian sebelum disimpan (daftar_pd / f_nilai)",
                icon: <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />,
                disabled: isLocked || importing,
                loading: importSourceBusy === "erapor",
                tone: "accent",
                onClick: () => handleOpenImportPreview("erapor"),
              },
              {
                key: "import-excel",
                label: "Impor Excel Template (.xlsx)",
                description: "Pratinjau & konfirmasi sebelum menyimpan data siswa dari Excel",
                icon: <Upload className="w-3.5 h-3.5 text-[#0F766E]" />,
                disabled: isLocked || importing,
                loading: importSourceBusy === "excel",
                onClick: () => handleOpenImportPreview("excel"),
              },
              { type: "divider" },
              { type: "header", label: "Ekspor & Template" },
              {
                key: "export-data",
                label: "Ekspor Data Siswa (.xlsx)",
                icon: <Download className="w-3.5 h-3.5 text-[#0F766E]" />,
                disabled: students.length === 0 || exportingStudentsBusy !== null,
                loading: exportingStudentsBusy === "data",
                onClick: handleExportStudentsData,
              },
              {
                key: "download-template",
                label: "Unduh Template Kosong (.xlsx)",
                icon: <Download className="w-3.5 h-3.5 text-slate-600" />,
                disabled: exportingStudentsBusy !== null,
                loading: exportingStudentsBusy === "template",
                onClick: handleDownloadTemplate,
              },
            ]}
          />
        </div>
      </div>

      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Perubahan data siswa (tambah, ubah, impor, dan hapus)"
        />
      )}

      <ActionLoadingBar
        active={importing || savingModal || deleting}
        label={
          importing
            ? "Mengimpor daftar peserta didik dari Excel..."
            : deleting
            ? "Menghapus data peserta didik..."
            : "Menyimpan biodata peserta didik..."
        }
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {importResult && (importResult.updated_details?.length || 0) > 0 && (
        <div className="rounded-lg bg-teal-50 border border-teal-200 p-4 text-xs text-teal-950 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold">
              Rincian Impor &amp; Update ({importResult.added_count ?? 0} baru ·{" "}
              {importResult.updated_count ?? 0} diperbarui ·{" "}
              {importResult.skipped_count ?? 0} dilewati)
            </div>
            <button
              type="button"
              onClick={() => setImportResult(null)}
              className="text-teal-700 hover:text-teal-950 font-semibold"
            >
              Tutup
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-teal-200/70 bg-white/80 rounded border border-teal-200">
            {importResult.updated_details!.map((item, idx) => (
              <div key={idx} className="px-3 py-1.5 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="font-semibold text-wan-ink">{item.student_name}</span>
                  {item.nisn && (
                    <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                      ({item.nisn})
                    </span>
                  )}
                  <span
                    className={`ml-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      item.action === "added"
                        ? "bg-emerald-100 text-emerald-800"
                        : item.action === "enrolled"
                        ? "bg-slate-100 text-slate-700"
                        : "bg-teal-100 text-teal-900"
                    }`}
                  >
                    {item.action === "added"
                      ? "Baru"
                      : item.action === "enrolled"
                      ? "Didaftarkan"
                      : "Diperbarui"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">{item.changes.join(" · ")}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {importResult && importResult.failed_rows > 0 && (
        <div className="rounded bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-1">
          <div className="font-semibold">
            {importResult.failed_rows} baris gagal diimpor dari Excel:
          </div>
          <ul className="list-disc list-inside space-y-0.5">
            {importResult.errors.slice(0, 8).map((er, i) => (
              <li key={i}>{er}</li>
            ))}
          </ul>
        </div>
      )}

      {students.length === 0 ? (
        <EmptyStateBanner
          tone="info"
          title="Daftar Siswa Masih Kosong"
          description="Klik Tambah Siswa untuk input manual, atau buka menu Impor / Ekspor di kanan atas untuk mengunduh Template Kosong maupun mengimpor langsung dari file E-Raport Dapodik."
        />
      ) : (
        <div className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden">

          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-wan-slate space-y-2">
              <div>
                Tidak ditemukan peserta didik yang cocok dengan kata kunci{" "}
                <strong>"{search}"</strong>.
              </div>
              <button
                type="button"
                onClick={() => setSearch("")}
                className="h-8 rounded-lg border border-wan-line bg-wan-mist hover:bg-slate-200 px-3 font-semibold text-wan-ink"
              >
                Tampilkan Semua ({students.length} Siswa)
              </button>
            </div>
          ) : (
          <>
          <div className="md:hidden divide-y divide-wan-line">
            {filtered.map((s) => (
              <div key={s.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-wan-ink leading-snug">
                      {s.attendance_number ? `${s.attendance_number}. ` : ""}
                      {s.full_name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                      <span className="rounded bg-wan-mist border border-wan-line px-1.5 py-0.5 text-wan-ink">
                        {s.gender === "L" ? "Laki-laki" : "Perempuan"}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 ${
                          !s.nis?.trim()
                            ? "bg-rose-100 border-rose-300 text-rose-800 font-semibold"
                            : "bg-slate-50 border-wan-line text-slate-700"
                        }`}
                      >
                        NIS: {s.nis || "Kosong"}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 ${
                          !s.nisn?.trim()
                            ? "bg-rose-100 border-rose-300 text-rose-800 font-semibold"
                            : "bg-slate-50 border-wan-line text-slate-700"
                        }`}
                      >
                        NISN: {s.nisn || "Kosong"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => openStudentDetailModal(s)}
                    className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-wan-mist text-xs font-semibold text-slate-700 disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit Lengkap
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setConfirmDelete(s)}
                    className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
                <tr>
                  <th className="px-4 py-3 text-left w-14">No</th>
                  <th className="px-4 py-3 text-left w-44">NIS / NISN</th>
                  <th className="px-4 py-3 text-left">Nama Lengkap</th>
                  <th className="px-4 py-3 text-center w-16">L/P</th>
                  <th className="px-4 py-3 text-left">TTL &amp; Agama (Ringkasan)</th>
                  <th className="px-4 py-3 text-right w-28">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-wan-line">
                {filtered.map((s) => {
                  const ttlSummary =
                    s.birth_place || s.birth_date
                      ? `${s.birth_place || "-"}, ${s.birth_date ? formatDateId(s.birth_date) : "-"}`
                      : "TTL belum diisi";
                  const fullProfileComplete = Boolean(
                    s.nis?.trim() &&
                      s.nisn?.trim() &&
                      s.birth_place?.trim() &&
                      s.birth_date?.trim() &&
                      s.religion?.trim()
                  );
                  return (
                    <tr key={s.id} className="even:bg-slate-50 hover:bg-wan-mist">
                      <td className={`px-4 py-2.5 font-mono ${s.attendance_number ? "" : "bg-rose-100 text-rose-700 font-semibold"}`}>
                        {s.attendance_number ?? "Kosong"}
                      </td>
                      <td className={`px-4 py-2.5 font-mono ${!s.nis?.trim() || !s.nisn?.trim() ? "bg-rose-100" : "text-slate-600"}`}>
                        <span className={!s.nis?.trim() ? "text-rose-700 font-semibold" : ""}>
                          {s.nis || "Belum diisi"}
                        </span>
                        {" / "}
                        <span className={!s.nisn?.trim() ? "text-rose-700 font-semibold" : ""}>
                          {s.nisn || "Belum diisi"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-wan-ink">
                        <div>{s.full_name}</div>
                        {fullProfileComplete ? (
                          <span className="inline-block mt-0.5 text-[10px] font-medium text-emerald-700">
                            Profil E-Raport Dapodik lengkap
                          </span>
                        ) : (
                          <span className="inline-block mt-0.5 text-[10px] font-medium text-amber-700">
                            Klik Edit untuk melengkapi biodata E-Raport Dapodik
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">{s.gender}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <div>{ttlSummary}</div>
                        <div className="text-[11px] text-slate-500">{s.religion || "Agama belum diisi"}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => openStudentDetailModal(s)}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-wan-line text-slate-600 hover:bg-wan-mist disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                            title="Edit biodata lengkap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => setConfirmDelete(s)}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                            title="Hapus siswa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
          )}
        </div>
      )}

      <StudentImportPreviewModal
        open={Boolean(importPreviewState)}
        fileName={importPreviewState?.fileName ?? ""}
        parsed={importPreviewState?.parsed ?? null}
        existingStudents={importPreviewState?.existingStudents ?? []}
        activeClass={activeClass}
        gradeNumber={
          activeClass?.grade_label?.match(/\d+/)?.[0]
            ? Number(activeClass.grade_label.match(/\d+/)![0])
            : undefined
        }
        busy={importing}
        onClose={() => {
          if (!importing) setImportPreviewState(null);
        }}
        onConfirmApply={handleApplyImportPreview}
      />

      <ModalDialog
        open={studentModalOpen}
        title={
          editingStudent
            ? `Detail Lengkap Siswa · ${editingStudent.full_name}`
            : `Tambah Peserta Didik Lengkap · ${activeClass?.name ?? ""}`
        }
        subtitle="Lengkapi biodata peserta didik sesuai data E-Raport Dapodik"
        busy={savingModal}
        onClose={() => {
          setStudentModalOpen(false);
          setEditingStudent(null);
          setModalErr(null);
        }}
      >
        <form onSubmit={handleSaveStudentModal} className="space-y-4 text-xs">
              {modalErr && (
                <AlertBanner tone="error" message={modalErr} onClose={() => setModalErr(null)} />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">No Absen / Urut</label>
                  <input
                    type="number"
                    min={1}
                    value={modalAbsen}
                    onChange={(e) => setModalAbsen(e.target.value)}
                    placeholder="Contoh: 1"
                    className="w-full h-9 rounded-lg border border-wan-line px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">NIS</label>
                  <input
                    value={modalNis}
                    onChange={(e) => setModalNis(e.target.value)}
                    placeholder="Nomor Induk Siswa"
                    className="w-full h-9 rounded-lg border border-wan-line px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">NISN</label>
                  <input
                    value={modalNisn}
                    onChange={(e) => setModalNisn(e.target.value)}
                    placeholder="10 digit NISN"
                    className="w-full h-9 rounded-lg border border-wan-line px-3 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label className="block font-semibold text-wan-slate mb-1">Nama Lengkap Siswa *</label>
                  <input
                    required
                    value={modalName}
                    onChange={(e) => setModalName(e.target.value)}
                    placeholder="Sesuai Dapodik / Akta Lahir"
                    className="w-full h-9 rounded-lg border border-wan-line px-3 font-semibold"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-semibold text-wan-slate mb-1">Jenis Kelamin</label>
                  <select
                    value={modalGender}
                    onChange={(e) => setModalGender(e.target.value as "L" | "P")}
                    className="w-full h-9 rounded-lg border border-wan-line px-3 bg-white"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-semibold text-wan-slate mb-1">Status Siswa</label>
                  <select
                    value={modalStatus}
                    onChange={(e) => setModalStatus(e.target.value)}
                    className="w-full h-9 rounded-lg border border-wan-line px-3 bg-white"
                  >
                    <option value="AKTIF">AKTIF</option>
                    <option value="PINDAH">PINDAH</option>
                    <option value="KELUAR">KELUAR</option>
                    <option value="LULUS">LULUS</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">NIK</label>
                  <input
                    value={modalNik}
                    onChange={(e) => setModalNik(e.target.value)}
                    placeholder="16 digit NIK"
                    className="w-full h-9 rounded-lg border border-wan-line px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">Tempat Lahir</label>
                  <input
                    value={modalBirthPlace}
                    onChange={(e) => setModalBirthPlace(e.target.value)}
                    placeholder="Kota/Kabupaten lahir"
                    className="w-full h-9 rounded-lg border border-wan-line px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">Tanggal Lahir</label>
                  <input
                    type="date"
                    value={modalBirthDate}
                    onChange={(e) => setModalBirthDate(e.target.value)}
                    className="w-full h-9 rounded-lg border border-wan-line px-3"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">Agama</label>
                  <select
                    value={modalReligion}
                    onChange={(e) => setModalReligion(e.target.value)}
                    className="w-full h-9 rounded-lg border border-wan-line px-3 bg-white"
                  >
                    <option value="">-- Pilih Agama --</option>
                    <option value="Islam">Islam</option>
                    <option value="Kristen">Kristen</option>
                    <option value="Katolik">Katolik</option>
                    <option value="Hindu">Hindu</option>
                    <option value="Buddha">Buddha</option>
                    <option value="Khonghucu">Khonghucu</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-wan-slate mb-1">Alamat Peserta Didik</label>
                  <input
                    value={modalAddress}
                    onChange={(e) => setModalAddress(e.target.value)}
                    placeholder="Jalan / Dusun / RT-RW / Desa / Kecamatan"
                    className="w-full h-9 rounded-lg border border-wan-line px-3"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-wan-line pt-3">
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">Nama Ayah</label>
                  <input
                    value={modalFather}
                    onChange={(e) => setModalFather(e.target.value)}
                    placeholder="Nama lengkap ayah"
                    className="w-full h-9 rounded-lg border border-wan-line px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">Nama Ibu</label>
                  <input
                    value={modalMother}
                    onChange={(e) => setModalMother(e.target.value)}
                    placeholder="Nama lengkap ibu"
                    className="w-full h-9 rounded-lg border border-wan-line px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-wan-slate mb-1">No. HP Orang Tua / Wali</label>
                  <input
                    value={modalPhone}
                    onChange={(e) => setModalPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full h-9 rounded-lg border border-wan-line px-3 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-wan-line pt-3">
                <ActionButton
                  variant="secondary-white"
                  disabled={savingModal}
                  onClick={() => {
                    setStudentModalOpen(false);
                    setEditingStudent(null);
                    setModalErr(null);
                  }}
                >
                  Batal
                </ActionButton>
                <ActionButton
                  type="submit"
                  variant="dark"
                  loading={savingModal}
                  loadingText="Menyimpan..."
                  disabled={isLocked}
                >
                  Simpan Data Lengkap
                </ActionButton>
              </div>
            </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Hapus atau Keluarkan Peserta Didik"
        message={`Pilih tindakan untuk siswa "${confirmDelete?.full_name ?? ""}":`}
        details={[
          "Keluarkan dari Kelas Ini (Aman): Menghapus penempatan siswa & nilai di semester ini saja, riwayat siswa di Buku Induk semester lain tetap terjaga.",
          "Hapus Permanen: Menghapus master data siswa beserta seluruh riwayat kelas, nilai, kokurikuler, ekstrakurikuler, absensi, dan Buku Induk secara permanen.",
        ]}
        altLabel={confirmDelete?.enrollment_id ? "Keluarkan dari Kelas Ini (Aman)" : undefined}
        altTone="warning"
        onAlt={confirmDelete?.enrollment_id ? confirmRemoveFromClass : undefined}
        confirmLabel="Hapus Permanen"
        tone="danger"
        busy={deleting}
        onConfirm={confirmDeleteStudent}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

const SD_SUBJECT_TEMPLATES: Array<{
  code: string;
  dapodik_code: string;
  name: string;
  short_name: string;
  subject_group: string;
  keywords: string[];
}> = [
  {
    code: "PAI",
    dapodik_code: "100011070",
    name: "Pendidikan Agama Islam dan Budi Pekerti",
    short_name: "PAI",
    subject_group: "AGAMA",
    keywords: ["agama islam", "pai", "pabp"],
  },
  {
    code: "PAK",
    dapodik_code: "100021070",
    name: "Pendidikan Agama Kristen dan Budi Pekerti",
    short_name: "Agama Kristen",
    subject_group: "AGAMA",
    keywords: ["agama kristen", "pak"],
  },
  {
    code: "PAKAT",
    dapodik_code: "100031070",
    name: "Pendidikan Agama Katolik dan Budi Pekerti",
    short_name: "Agama Katolik",
    subject_group: "AGAMA",
    keywords: ["agama katolik", "pakat"],
  },
  {
    code: "PAH",
    dapodik_code: "100041070",
    name: "Pendidikan Agama Hindu dan Budi Pekerti",
    short_name: "Agama Hindu",
    subject_group: "AGAMA",
    keywords: ["agama hindu", "pah"],
  },
  {
    code: "PAB",
    dapodik_code: "100051070",
    name: "Pendidikan Agama Buddha dan Budi Pekerti",
    short_name: "Agama Buddha",
    subject_group: "AGAMA",
    keywords: ["agama buddha", "pab"],
  },
  {
    code: "PAKH",
    dapodik_code: "100061070",
    name: "Pendidikan Agama Khonghucu dan Budi Pekerti",
    short_name: "Agama Khonghucu",
    subject_group: "AGAMA",
    keywords: ["agama khonghucu", "agama konghucu", "pakh"],
  },
  {
    code: "PPKN",
    dapodik_code: "200010000",
    name: "Pendidikan Pancasila dan Kewarganegaraan",
    short_name: "Pancasila",
    subject_group: "UMUM",
    keywords: ["pancasila", "ppkn", "pkn"],
  },
  {
    code: "BIND",
    dapodik_code: "300110000",
    name: "Bahasa Indonesia",
    short_name: "B. Indo",
    subject_group: "UMUM",
    keywords: ["bahasa indonesia", "bind"],
  },
  {
    code: "MTK",
    dapodik_code: "401000000",
    name: "Matematika (Umum)",
    short_name: "MTK",
    subject_group: "UMUM",
    keywords: ["matematika", "mtk"],
  },
  {
    code: "IPAS",
    dapodik_code: "401900000",
    name: "Ilmu Pengetahuan Alam dan Sosial (IPAS)",
    short_name: "IPAS",
    subject_group: "UMUM",
    keywords: ["ipas", "pengetahuan alam dan sosial"],
  },
  {
    code: "PJOK",
    dapodik_code: "500010000",
    name: "Pendidikan Jasmani, Olahraga, dan Kesehatan",
    short_name: "PJOK",
    subject_group: "UMUM",
    keywords: ["jasmani", "pjok", "penjas"],
  },
  {
    code: "SBD_RUPA",
    dapodik_code: "843020100",
    name: "Seni Rupa",
    short_name: "Seni Rupa",
    subject_group: "UMUM",
    keywords: ["seni rupa", "sbd_rupa"],
  },
  {
    code: "SBD_MUSIK",
    dapodik_code: "843020200",
    name: "Seni Musik",
    short_name: "Seni Musik",
    subject_group: "UMUM",
    keywords: ["seni musik", "sbd_musik"],
  },
  {
    code: "SBD_TARI",
    dapodik_code: "843020300",
    name: "Seni Tari",
    short_name: "Seni Tari",
    subject_group: "UMUM",
    keywords: ["seni tari", "sbd_tari"],
  },
  {
    code: "SBD_TEATER",
    dapodik_code: "843020400",
    name: "Seni Teater",
    short_name: "Seni Teater",
    subject_group: "UMUM",
    keywords: ["seni teater", "sbd_teater"],
  },
  {
    code: "SBD",
    dapodik_code: "843020100",
    name: "Seni Budaya",
    short_name: "Seni",
    subject_group: "UMUM",
    keywords: ["seni dan budaya", "seni budaya", "sbd", "sbdp"],
  },
  {
    code: "BING",
    dapodik_code: "300210000",
    name: "Bahasa Inggris",
    short_name: "B. Ing",
    subject_group: "UMUM",
    keywords: ["bahasa inggris", "bing"],
  },
  {
    code: "KKA",
    dapodik_code: "",
    name: "Koding dan Kecerdasan Artifisial",
    short_name: "KKA",
    subject_group: "PILIHAN",
    keywords: ["koding", "kecerdasan artifisial", "kka"],
  },
  {
    code: "MULOK",
    dapodik_code: "",
    name: "Muatan Lokal",
    short_name: "Mulok",
    subject_group: "MUATAN_LOKAL",
    keywords: ["muatan lokal", "mulok", "bahasa daerah"],
  },
  {
    code: "PBP",
    dapodik_code: "200040000",
    name: "Pembelajaran Berbasis Projek",
    short_name: "Projek",
    subject_group: "PILIHAN",
    keywords: ["berbasis projek", "pbp"],
  },
];

export function SubjectsPage({
  activeYear,
  onRefresh,
  onNavigate,
}: {
  activeYear?: AcademicYear | null;
  onRefresh: () => void;
  onNavigate?: (page: PageId) => void;
}) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [subjectModalErr, setSubjectModalErr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [dapodikCode, setDapodikCode] = useState("");
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [group, setGroup] = useState("UMUM");
  const [isActiveField, setIsActiveField] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Subject | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savingSubject, setSavingSubject] = useState(false);
  const [togglingSubjectId, setTogglingSubjectId] = useState<string | null>(null);
  const [addingTplCode, setAddingTplCode] = useState<string | null>(null);
  const isLocked = Boolean(activeYear?.is_final_locked);

  async function load() {
    setSubjects(await api.listSubjects(true));
  }

  useEffect(() => {
    load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  function openCreateSubjectModal() {
    setEditingSubject(null);
    setCode("");
    setDapodikCode("");
    setName("");
    setShortName("");
    setGroup("UMUM");
    setIsActiveField(true);
    setSubjectModalErr(null);
    setSubjectModalOpen(true);
  }

  function startEditSubject(s: Subject) {
    setEditingSubject(s);
    setCode(s.code);
    setDapodikCode(s.dapodik_code ?? "");
    setName(s.name);
    setShortName(s.short_name ?? "");
    setGroup(s.subject_group || "UMUM");
    setIsActiveField(s.is_active);
    setSubjectModalErr(null);
    setMsg(null);
    setErr(null);
    setSubjectModalOpen(true);
  }

  function cancelEditSubject() {
    setSubjectModalOpen(false);
    setSubjectModalErr(null);
    setEditingSubject(null);
    setCode("");
    setDapodikCode("");
    setName("");
    setShortName("");
    setGroup("UMUM");
    setIsActiveField(true);
  }

  async function handleSaveSubject(e: FormEvent) {
    e.preventDefault();
    setSubjectModalErr(null);
    setMsg(null);
    setErr(null);
    setSavingSubject(true);
    try {
      await api.upsertSubject({
        id: editingSubject?.id,
        code,
        dapodik_code: dapodikCode.trim() || (editingSubject ? null : undefined),
        name,
        short_name: shortName.trim() || code.toUpperCase(),
        subject_group: group,
        sort_order: editingSubject?.sort_order ?? subjects.length + 1,
        is_active: isActiveField,
      });
      setMsg(
        editingSubject
          ? `Mata pelajaran "${name}" (${code.toUpperCase()}) berhasil diperbarui.`
          : `Mata pelajaran "${name}" (${code.toUpperCase()}) berhasil disimpan.`
      );
      cancelEditSubject();
      await load();
      onRefresh();
    } catch (e) {
      setSubjectModalErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingSubject(false);
    }
  }

  async function handleToggleActive(s: Subject) {
    setMsg(null);
    setErr(null);
    setSavingSubject(true);
    setTogglingSubjectId(s.id);
    try {
      await api.upsertSubject({
        id: s.id,
        code: s.code,
        dapodik_code: s.dapodik_code ?? null,
        name: s.name,
        short_name: s.short_name ?? s.code,
        subject_group: s.subject_group,
        sort_order: s.sort_order,
        is_active: !s.is_active,
      });
      setMsg(
        `Mata pelajaran "${s.name}" kini ${!s.is_active ? "diaktifkan kembali" : "dinonaktifkan (disembunyikan dari input nilai & rapor)"}.`
      );
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingSubject(false);
      setTogglingSubjectId(null);
    }
  }

  async function handleAddTemplate(tpl: (typeof SD_SUBJECT_TEMPLATES)[number]) {
    setMsg(null);
    setErr(null);
    setAddingTplCode(tpl.code);
    try {
      await api.upsertSubject({
        code: tpl.code,
        dapodik_code: tpl.dapodik_code || undefined,
        name: tpl.name.replace(/\s*\(Opsional \/ Legacy\)$/i, "").replace(/\s*\(Umum\)$/i, ""),
        short_name: tpl.short_name,
        subject_group: tpl.subject_group,
        sort_order: subjects.length + 1,
        is_active: true,
      });
      setMsg(`Template "${tpl.name}" berhasil ditambahkan ke daftar mata pelajaran.`);
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setAddingTplCode(null);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setErr(null);
    try {
      await api.deleteSubject(confirmDelete.id);
      setMsg(`Mata pelajaran "${confirmDelete.name}" berhasil dihapus.`);
      setConfirmDelete(null);
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  // Otomatis sembunyikan template yang sudah ada di daftar mapel (gunakan word boundary untuk kata pendek)
  const availableTemplates = useMemo(() => {
    const matchesKw = (text: string, kw: string) => {
      if (kw.includes(" ") || kw.length >= 6) return text.includes(kw);
      const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      return re.test(text);
    };
    return SD_SUBJECT_TEMPLATES.filter((tpl) => {
      const exists = subjects.some((s) => {
        const sCode = s.code.trim().toUpperCase();
        const sName = s.name.trim().toLowerCase();
        if (sCode === tpl.code) return true;
        // SBD generik berbagi dapodik_code dengan SBD_MUSIK, jadi cocokan kode dapodik hanya untuk mapel non-SBD atau exact code
        if (
          tpl.dapodik_code &&
          tpl.code !== "SBD" &&
          tpl.code !== "SBD_MUSIK" &&
          s.dapodik_code === tpl.dapodik_code
        ) {
          return true;
        }
        if (sName === tpl.name.trim().toLowerCase()) return true;
        return tpl.keywords.some((kw) => matchesKw(sName, kw));
      });
      return !exists;
    });
  }, [subjects]);

  const activeSubjectCount = subjects.filter((s) => s.is_active).length;

  return (
    <div className="space-y-4 w-full">
      <ActionLoadingBar
        active={savingSubject || Boolean(addingTplCode) || deleting}
        label={
          deleting
            ? "Menghapus mata pelajaran..."
            : addingTplCode
            ? "Menambahkan mata pelajaran dari templat..."
            : "Menyimpan data mata pelajaran..."
        }
      />
      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}
      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Penambahan, pengubahan, dan penghapusan mata pelajaran"
        />
      )}

      <PageHeaderCard
        title="Mata Pelajaran"
        badges={
          <>
            <span className="h-6 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-950 bg-emerald-100 border border-emerald-300 px-2 rounded-md">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              {activeSubjectCount} Aktif
            </span>
            {availableTemplates.length > 0 ? (
              <span className="h-6 inline-flex items-center text-[11px] text-amber-950 bg-amber-100 border border-amber-300 px-2 rounded-md font-semibold">
                {availableTemplates.length} Template SD
              </span>
            ) : (
              <span className="h-6 inline-flex items-center text-[11px] text-[#0F766E] bg-[#CCFBF1] border border-[#2DD4BF] px-2 rounded-md font-semibold">
                Template Lengkap ✓
              </span>
            )}
          </>
        }
        actions={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {availableTemplates.length > 0 && (
              <ActionButton
                variant="soft"
                disabled={isLocked}
                icon={<Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />}
                onClick={() => setTemplateModalOpen(true)}
                className="flex-1 sm:flex-none"
              >
                Template ({availableTemplates.length})
              </ActionButton>
            )}
            <ActionButton
              variant="primary"
              disabled={isLocked}
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={openCreateSubjectModal}
              className="flex-1 sm:flex-none"
            >
              Tambah Mapel
            </ActionButton>
            {onNavigate && subjects.length > 0 && (
              <ActionButton
                variant="dark"
                onClick={() => onNavigate("cp_tp")}
                className="flex-1 sm:flex-none"
              >
                Susun CP &amp; TP →
              </ActionButton>
            )}
          </div>
        }
      />

      {subjects.length === 0 ? (
        <EmptyStateBanner
          title="Belum Ada Mata Pelajaran"
          description="Pilih salah satu Template Cepat Mata Pelajaran SD atau tambahkan mata pelajaran sendiri sebelum menyusun CP & TP dan menginput nilai."
          actionLabel="+ Tambah Mata Pelajaran"
          actionDisabled={isLocked}
          onAction={openCreateSubjectModal}
        />
      ) : (
        <div className="bg-white rounded-lg border border-wan-line shadow-sm overflow-hidden">
          <div className="md:hidden divide-y divide-wan-line">
            {subjects.map((s, idx) => (
              <div
                key={s.id}
                className={`p-3.5 space-y-2 ${
                  editingSubject?.id === s.id
                    ? "bg-[#CCFBF1]"
                    : !s.is_active
                    ? "bg-slate-50 opacity-75"
                    : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-wan-ink">
                      {idx + 1}. {s.name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-mono font-bold text-[#0F766E] bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 rounded">
                        {s.code}
                      </span>
                      <span className="font-mono px-2 py-0.5 rounded border bg-wan-mist border-wan-line text-slate-700">
                        Dapodik: {s.dapodik_code || "-"}
                      </span>
                      <span className="rounded bg-slate-100 border border-wan-line px-2 py-0.5 text-wan-slate font-medium">
                        {s.subject_group}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          s.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {s.is_active ? "Aktif" : "Non-aktif"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={savingSubject || isLocked}
                    onClick={() => handleToggleActive(s)}
                    className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold disabled:opacity-50"
                  >
                    {togglingSubjectId === s.id && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{togglingSubjectId === s.id ? "Memproses..." : s.is_active ? "Nonaktifkan" : "Aktifkan"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => startEditSubject(s)}
                    className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold disabled:opacity-50"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setConfirmDelete(s)}
                    className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs min-w-[640px]">
            <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
              <tr>
                <th className="px-4 py-3 text-left w-12">No</th>
                <th className="px-4 py-3 text-left w-24">Kode</th>
                <th className="px-4 py-3 text-left w-28">Kode Dapodik</th>
                <th className="px-4 py-3 text-left">Nama Mata Pelajaran</th>
                <th className="px-4 py-3 text-left w-28">Kelompok</th>
                <th className="px-4 py-3 text-center w-24">Status</th>
                <th className="px-4 py-3 text-right w-48">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-wan-line">
              {subjects.map((s, idx) => (
                <tr
                  key={s.id}
                  className={`${
                    editingSubject?.id === s.id
                      ? "bg-[#CCFBF1]"
                      : !s.is_active
                      ? "bg-slate-50/70 text-slate-500"
                      : "even:bg-slate-50 hover:bg-wan-mist"
                  }`}
                >
                  <td className="px-4 py-3 font-mono font-semibold text-slate-700">{idx + 1}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-wan-tealDeep">{s.code}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">
                    {s.dapodik_code || <span className="text-slate-400">-</span>}
                  </td>
                  <td className="px-4 py-3 font-semibold text-wan-ink">
                    {s.name}
                    {s.short_name && s.short_name !== s.code && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                        ({s.short_name})
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-wan-slate">{s.subject_group}</td>
                  <td className="px-4 py-3 text-center">
                    <button
                      type="button"
                      disabled={savingSubject || isLocked}
                      onClick={() => handleToggleActive(s)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold transition-colors disabled:opacity-50 ${
                        s.is_active
                          ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                          : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                      }`}
                      title={
                        isLocked
                          ? "Semester aktif sedang terkunci"
                          : "Klik untuk mengubah status aktif mata pelajaran"
                      }
                    >
                      {togglingSubjectId === s.id && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>{s.is_active ? "Aktif" : "Non-aktif"}</span>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => startEditSubject(s)}
                        className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-2.5 font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                        title={isLocked ? "Semester aktif sedang terkunci" : "Edit mata pelajaran"}
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => setConfirmDelete(s)}
                        className="h-7 inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                        title={isLocked ? "Semester aktif sedang terkunci" : "Hapus mata pelajaran"}
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <ModalDialog
        open={subjectModalOpen}
        title={
          editingSubject
            ? `Ubah Mata Pelajaran · ${editingSubject.name}`
            : "Tambah Mata Pelajaran"
        }
        subtitle={
          editingSubject
            ? "Perubahan akan memperbarui tampilan di seluruh menu tanpa menghapus nilai"
            : "Tambahkan mata pelajaran baru secara manual (Custom / Muatan Lokal)"
        }
        maxWidthClass="max-w-xl"
        busy={savingSubject}
        onClose={cancelEditSubject}
      >
        <form onSubmit={handleSaveSubject} className="space-y-3.5 text-xs">
          {subjectModalErr && (
            <AlertBanner
              tone="error"
              message={subjectModalErr}
              onClose={() => setSubjectModalErr(null)}
            />
          )}
          {editingSubject && (
            <div className="rounded-lg border border-[#0F766E] bg-[#CCFBF1] px-3 py-2 text-[11px] text-[#0A0E16] leading-relaxed">
              Mengubah Nama, Kode Singkat, atau Kode Dapodik akan memperbarui tampilan di seluruh menu (CP &amp; TP, Input Nilai, Rapor PDF, dan Ekspor E-Raport Dapodik) tanpa menghapus nilai yang sudah tersimpan.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Kode Unik *</label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={savingSubject}
                placeholder="Misalnya: B.SUNDA / MULOK"
                className={`w-full h-9 rounded-lg border px-3 font-mono text-xs uppercase focus:border-wan-tealDeep focus:outline-none ${!code.trim() ? "border-rose-300 bg-rose-50" : "border-wan-line bg-white"}`}
                autoFocus
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Nama Singkat (Leger)</label>
              <input
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                disabled={savingSubject}
                placeholder="Misalnya: B. Sunda"
                className="w-full h-9 rounded-lg border border-wan-line bg-white px-3 text-xs focus:border-wan-tealDeep focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-wan-ink mb-1">
                Nama Mata Pelajaran *
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={savingSubject}
                placeholder="Contoh: Bahasa Sunda / Muatan Lokal"
                className={`w-full h-9 rounded-lg border px-3 text-xs focus:border-wan-tealDeep focus:outline-none ${!name.trim() ? "border-rose-300 bg-rose-50" : "border-wan-line bg-white"}`}
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Kode Dapodik (Opsional)</label>
              <input
                value={dapodikCode}
                onChange={(e) => setDapodikCode(e.target.value)}
                disabled={savingSubject}
                placeholder="Misalnya: 300210000"
                className="w-full h-9 rounded-lg border border-wan-line bg-white px-3 font-mono text-xs focus:border-wan-tealDeep focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Kelompok</label>
              <select
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                disabled={savingSubject}
                className="w-full h-9 rounded-lg border border-wan-line px-2.5 text-xs bg-white focus:border-wan-tealDeep focus:outline-none"
              >
                <option value="UMUM">UMUM</option>
                <option value="AGAMA">AGAMA</option>
                <option value="MUATAN_LOKAL">MUATAN LOKAL</option>
                <option value="PILIHAN">PILIHAN</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 font-semibold text-wan-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActiveField}
                  disabled={savingSubject}
                  onChange={(e) => setIsActiveField(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Aktif diajarkan di kelas ini</span>
              </label>
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-wan-line">
            <button
              type="button"
              disabled={savingSubject}
              onClick={cancelEditSubject}
              className="h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 px-4 font-semibold text-wan-ink disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingSubject}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {editingSubject ? (
                <>
                  {savingSubject && !togglingSubjectId ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{savingSubject && !togglingSubjectId ? "Menyimpan..." : "Simpan Perubahan"}</span>
                </>
              ) : (
                <>
                  {savingSubject && !togglingSubjectId ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>{savingSubject && !togglingSubjectId ? "Menyimpan..." : "Tambah Mata Pelajaran"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={templateModalOpen}
        title="Template Cepat Mata Pelajaran SD"
        subtitle="Klik tanda + untuk menambahkan mata pelajaran sesuai kode Dapodik"
        maxWidthClass="max-w-2xl"
        busy={Boolean(addingTplCode)}
        onClose={() => setTemplateModalOpen(false)}
      >
        <div className="space-y-3 text-xs">
          {availableTemplates.length === 0 ? (
            <div className="rounded-lg border border-[#0F766E] bg-[#CCFBF1] px-4 py-3 text-[#0A0E16] font-semibold">
              Semua template mata pelajaran SD standar sudah terdaftar di daftar mata pelajaran Anda.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {availableTemplates.map((tpl) => (
                <button
                  key={tpl.code}
                  type="button"
                  disabled={addingTplCode === tpl.code}
                  onClick={() => handleAddTemplate(tpl)}
                  className="text-left rounded-lg border border-wan-line bg-white hover:bg-[#CCFBF1] hover:border-[#0F766E] px-3 py-2.5 transition-colors flex items-center justify-between gap-2 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed shadow-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold bg-slate-100 border border-slate-300 px-1.5 py-0.5 rounded text-slate-900">
                        {tpl.code}
                      </span>
                      {tpl.dapodik_code && (
                        <span className="font-mono text-[10px] font-semibold text-[#0F766E]">
                          {tpl.dapodik_code}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                      {tpl.name}
                    </div>
                  </div>
                  <span className="shrink-0 w-7 h-7 rounded-md bg-[#0A0E16] text-[#2DD4BF] inline-flex items-center justify-center">
                    {addingTplCode === tpl.code ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end pt-3 border-t border-wan-line">
            <button
              type="button"
              disabled={Boolean(addingTplCode)}
              onClick={() => setTemplateModalOpen(false)}
              className="h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 px-4 font-semibold text-wan-ink disabled:opacity-50"
            >
              Selesai
            </button>
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Hapus Mata Pelajaran"
        message={`Yakin ingin menghapus mata pelajaran "${confirmDelete?.name ?? ""}" (${confirmDelete?.code ?? ""})?`}
        details={[
          "Seluruh Tujuan Pembelajaran (TP), nilai formatif/ketercapaian TP, nilai SAS, dan deskripsi rapor untuk mata pelajaran ini di semua tahun ajaran akan ikut terhapus permanen.",
          "Tindakan ini tidak dapat dibatalkan.",
        ]}
        confirmLabel="Ya, Hapus Mata Pelajaran"
        tone="danger"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

export function CpTpPage({
  academicYearId,
  activeClass,
  activeYear,
  onRefresh,
  onNavigate,
  onDirtyChange,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  onRefresh: () => void;
  onNavigate: (page: PageId) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [cps, setCps] = useState<CapaianPembelajaran[]>([]);
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeLevel[]>([]);

  const [activeSubjectId, setActiveSubjectId] = useState<string>("");
  const [semFilter, setSemFilter] = useState<"ALL" | 1 | 2>("ALL");
  const [activeTab, setActiveTab] = useState<"LIST" | "COMPOSE" | "CATALOG">("LIST");
  const [preselectedCpId, setPreselectedCpId] = useState<string | null>(null);
  const [selectedTp, setSelectedTp] = useState<TujuanPembelajaran | null>(null);
  const [showManualForm, setShowManualForm] = useState(false);

  const isLocked = Boolean(activeYear?.is_final_locked);

  // Katalog CP filter (Tab 3)
  const [catPhaseFilter, setCatPhaseFilter] = useState<string>("ALL");
  const [catSearch, setCatSearch] = useState("");
  const [selectedCatCp, setSelectedCatCp] = useState<CapaianPembelajaran | null>(null);

  // Manual 1 TP form
  const [cpId, setCpId] = useState("");
  const [tpCode, setTpCode] = useState("");
  const [desc, setDesc] = useState("");
  const [targetSemester, setTargetSemester] = useState<number>(1);

  // Inline edit saved TP
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editSemester, setEditSemester] = useState<number>(1);
  const [editDesc, setEditDesc] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDeleteTp, setConfirmDeleteTp] = useState<TujuanPembelajaran | null>(null);
  const [confirmDeleteCp, setConfirmDeleteCp] = useState<CapaianPembelajaran | null>(null);
  const [confirmPhaseMismatchCp, setConfirmPhaseMismatchCp] = useState<CapaianPembelajaran | null>(null);
  const [deletingTp, setDeletingTp] = useState(false);
  const [deletingCp, setDeletingCp] = useState(false);
  const [busyTpAction, setBusyTpAction] = useState(false);
  const [tpImportPreview, setTpImportPreview] = useState<TpImportPreviewData | null>(null);
  const [tpImportSaving, setTpImportSaving] = useState(false);
  const [manualModalErr, setManualModalErr] = useState<string | null>(null);
  const [composeDirty, setComposeDirty] = useState(false);

  const isDirty = editingId !== null || showManualForm || composeDirty;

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

  async function load() {
    if (!academicYearId) return;
    const [cList, tList, sList, gList] = await Promise.all([
      api.listCapaianPembelajaran(),
      api.listTujuanPembelajaran(academicYearId),
      api.listSubjects(),
      api.listGradeLevels(),
    ]);
    setCps(cList);
    setTps(tList);
    setSubjects(sList);
    setGrades(gList);
    if (!activeSubjectId && sList[0]) {
      setActiveSubjectId(sList[0].id);
    }
    if (cList[0] && !selectedCatCp) {
      setSelectedCatCp(cList[0]);
    }
  }

  useEffect(() => {
    load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [academicYearId, activeClass?.id]);

  const activeGrade = useMemo(() => {
    if (!grades.length) return null;
    if (activeClass) {
      const found = grades.find((g) => g.id === activeClass.grade_level_id);
      if (found) return found;
    }
    return grades.find((g) => g.grade_number === 4) ?? grades[0];
  }, [grades, activeClass]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === activeSubjectId) ?? subjects[0] ?? null,
    [subjects, activeSubjectId]
  );

  const tpCountBySubject = useMemo(() => {
    const map = new Map<string, number>();
    for (const tp of tps) {
      if (activeGrade && tp.grade_level_id !== activeGrade.id) continue;
      map.set(tp.subject_id, (map.get(tp.subject_id) ?? 0) + 1);
    }
    return map;
  }, [tps, activeGrade]);

  const currentSubjectTps = useMemo(() => {
    if (!activeSubject) return [];
    return tps.filter(
      (tp) =>
        tp.subject_id === activeSubject.id &&
        (!activeGrade || tp.grade_level_id === activeGrade.id) &&
        (semFilter === "ALL" || tp.target_semester === semFilter)
    );
  }, [tps, activeSubject, activeGrade, semFilter]);

  useEffect(() => {
    if (currentSubjectTps.length > 0) {
      const matched = selectedTp
        ? currentSubjectTps.find((t) => t.id === selectedTp.id) ?? null
        : null;
      setSelectedTp(matched ?? currentSubjectTps[0]);
    } else {
      setSelectedTp(null);
    }
  }, [currentSubjectTps]);

  const subjectCpsForManual = useMemo(() => {
    if (!activeSubject || !activeGrade) return [];
    const sc = activeSubject.code.toUpperCase();
    return cps.filter(
      (c) =>
        c.phase_code === activeGrade.phase_code &&
        (c.subject_code.toUpperCase() === sc ||
          (sc === "SBD" && c.subject_code.toUpperCase().startsWith("SBD")))
    );
  }, [cps, activeSubject, activeGrade]);

  const filteredCatalogCps = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return cps.filter((c) => {
      if (catPhaseFilter !== "ALL" && c.phase_code !== catPhaseFilter) return false;
      if (q) {
        const hay = `${c.cp_code} ${c.subject_name} ${c.element_name} ${c.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cps, catPhaseFilter, catSearch]);

  useEffect(() => {
    if (filteredCatalogCps.length === 0) {
      setSelectedCatCp(null);
    } else if (!selectedCatCp || !filteredCatalogCps.some((c) => c.id === selectedCatCp.id)) {
      setSelectedCatCp(filteredCatalogCps[0]);
    }
  }, [filteredCatalogCps]);

  async function handleDownloadEraporTp() {
    if (!activeSubject || !activeGrade) return;
    setErr(null);
    setBusyTpAction(true);
    try {
      const res = await api.downloadEraporTpExcel({
        subject: activeSubject,
        tps: currentSubjectTps,
        activeGrade,
      });
      setMsg(
        `Format TP E-Raport Dapodik diunduh: ${res.fileName} (${res.exportedCount} TP${
          res.truncatedCount > 0 ? `, ${res.truncatedCount} dipadatkan ≤100 karakter` : ""
        }).`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyTpAction(false);
    }
  }

  async function handleImportEraporTp() {
    if (!activeSubject || !activeGrade) return;
    setErr(null);
    setMsg(null);
    setBusyTpAction(true);
    try {
      const preview = await api.pickAndParseEraporTpExcel(
        academicYearId,
        activeSubject.id,
        activeGrade
      );
      if (preview) {
        if (preview.rows.length === 0) {
          setErr(`File "${preview.fileName}" tidak memuat baris Tujuan Pembelajaran yang valid.`);
        } else {
          setTpImportPreview(preview);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyTpAction(false);
    }
  }

  async function handleConfirmTpImport(selectedRows: TpImportPreviewRow[]) {
    if (!activeSubject || !activeGrade) return;
    setErr(null);
    setMsg(null);
    setTpImportSaving(true);
    try {
      const res = await api.applyEraporTpImportPlan({
        academicYearId,
        subjectId: activeSubject.id,
        gradeLevelId: activeGrade.id,
        rows: selectedRows,
      });
      setTpImportPreview(null);
      setMsg(
        `Impor TP dari Excel selesai: ${res.importedCount} TP baru ditambahkan${
          res.skippedDuplicates > 0 ? `, ${res.skippedDuplicates} duplikat dilewati` : ""
        }.`
      );
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setTpImportSaving(false);
    }
  }

  function applyCatalogCp(cp: CapaianPembelajaran) {
    const codeUpper = cp.subject_code.toUpperCase();
    const religionCodes = new Set(["PAI", "PAK", "PAKAT", "PAH", "PAB", "PAKH"]);
    const matchedSub = subjects.find((s) => {
      const sCode = s.code.toUpperCase();
      if (sCode === codeUpper) return true;
      if ((sCode === "SBD" || sCode === "SBDP") && codeUpper.startsWith("SBD")) return true;
      if (religionCodes.has(sCode) && religionCodes.has(codeUpper)) return sCode === codeUpper;
      return (
        s.name.toLowerCase().includes(cp.subject_name.toLowerCase()) ||
        cp.subject_name.toLowerCase().includes(s.name.toLowerCase())
      );
    });
    if (!matchedSub) {
      setErr(
        `Mata pelajaran "${cp.subject_name}" (${cp.subject_code}) belum ada di daftar Mata Pelajaran kelas Anda. Tambahkan dulu di menu Mata Pelajaran agar TP tersimpan pada mapel yang benar.`
      );
      return;
    }
    setErr(null);
    setActiveSubjectId(matchedSub.id);
    setPreselectedCpId(cp.id);
    setActiveTab("COMPOSE");
  }

  function handleUseCatalogCp(cp: CapaianPembelajaran) {
    if (activeGrade && cp.phase_code !== activeGrade.phase_code) {
      setConfirmPhaseMismatchCp(cp);
      return;
    }
    applyCatalogCp(cp);
  }

  async function handleAddManualTp(e: FormEvent) {
    e.preventDefault();
    if (!activeSubject || !activeGrade) return;
    setManualModalErr(null);
    setErr(null);
    setMsg(null);
    setBusyTpAction(true);
    try {
      await api.upsertTujuanPembelajaran({
        academic_year_id: academicYearId,
        subject_id: activeSubject.id,
        grade_level_id: activeGrade.id,
        cp_id: cpId || undefined,
        tp_code: tpCode,
        description: desc,
        target_semester: targetSemester,
      });
      setTpCode("");
      setDesc("");
      setShowManualForm(false);
      setMsg(`TP manual berhasil ditambahkan ke ${activeSubject.name}.`);
      await load();
      onRefresh();
    } catch (e) {
      setManualModalErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyTpAction(false);
    }
  }

  function startEditTp(tp: TujuanPembelajaran) {
    setEditingId(tp.id);
    setEditCode(tp.tp_code);
    setEditSemester(tp.target_semester);
    setEditDesc(tp.description);
  }

  async function saveEditTp(tp: TujuanPembelajaran) {
    if (!editCode.trim() || !editDesc.trim()) {
      setErr("Kode TP dan Rumusan TP tidak boleh kosong.");
      return;
    }
    setSavingEdit(true);
    setErr(null);
    try {
      await api.upsertTujuanPembelajaran({
        id: tp.id,
        academic_year_id: academicYearId,
        subject_id: tp.subject_id,
        grade_level_id: tp.grade_level_id,
        cp_id: tp.cp_id ?? undefined,
        tp_code: editCode.trim(),
        description: editDesc.trim(),
        target_semester: editSemester,
      });
      setEditingId(null);
      setMsg(`TP ${editCode.trim()} berhasil diperbarui.`);
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteTp() {
    if (!confirmDeleteTp) return;
    setDeletingTp(true);
    try {
      await api.deleteTujuanPembelajaran(confirmDeleteTp.id);
      setMsg(`TP "${confirmDeleteTp.tp_code}" berhasil dihapus.`);
      setConfirmDeleteTp(null);
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDeleteTp(null);
    } finally {
      setDeletingTp(false);
    }
  }

  async function handleDeleteCustomCp() {
    if (!confirmDeleteCp) return;
    setDeletingCp(true);
    setErr(null);
    try {
      await api.deleteCustomCapaianPembelajaran(confirmDeleteCp.id);
      if (selectedCatCp?.id === confirmDeleteCp.id) setSelectedCatCp(null);
      setMsg(`CP Mandiri "${confirmDeleteCp.cp_code}" berhasil dihapus.`);
      setConfirmDeleteCp(null);
      await load();
      onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setConfirmDeleteCp(null);
    } finally {
      setDeletingCp(false);
    }
  }

  if (!activeClass) {
    return (
      <EmptyStateBanner
        title="Kelas Aktif Belum Diatur"
        description="Atur tingkat kelas dan nama kelas Anda terlebih dahulu pada menu Profil Guru & Kelas sebelum menyusun Tujuan Pembelajaran."
        actionLabel="Buka Profil Guru & Kelas"
        targetPage="school"
        onNavigate={onNavigate}
      />
    );
  }

  if (subjects.length === 0) {
    return (
      <EmptyStateBanner
        title="Belum Ada Mata Pelajaran Aktif"
        description="Tambahkan mata pelajaran terlebih dahulu agar Anda dapat menyusun Tujuan Pembelajaran."
        actionLabel="Atur Mata Pelajaran"
        targetPage="subjects"
        onNavigate={onNavigate}
      />
    );
  }

  if (!activeGrade || !activeSubject) {
    return (
      <PageLoadingCard
        title="Memuat Katalog Capaian Pembelajaran"
        subtitle="Menyesuaikan kelas aktif, fase, dan daftar mata pelajaran Anda..."
      />
    );
  }

  const inspectedSourceCp =
    selectedTp?.cp_id ? cps.find((c) => c.id === selectedTp.cp_id) ?? null : null;

  const subjectsWithTp = subjects.filter((s) => (tpCountBySubject.get(s.id) ?? 0) > 0);
  const subjectsMissingTp = subjects.filter((s) => (tpCountBySubject.get(s.id) ?? 0) === 0);

  return (
    <div className="space-y-3 w-full">
      {/* Bar Kontrol Tunggal: Dropdown Mapel + Pill Progres + 3 Tab */}
      <div className="bg-white rounded-lg border border-wan-line shadow-sm px-3.5 py-2.5 space-y-2">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-wan-tealDeep shrink-0 hidden sm:block" />
            <select
              value={activeSubject.id}
              onChange={(e) => {
                setActiveSubjectId(e.target.value);
                setPreselectedCpId(null);
                setEditingId(null);
                setCpId("");
              }}
              className="h-9 rounded-lg border border-wan-line bg-white px-3 text-xs font-semibold text-wan-ink w-full sm:w-auto sm:min-w-[220px]"
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name} ({tpCountBySubject.get(sub.id) ?? 0} TP)
                </option>
              ))}
            </select>
            <span
              className={`h-9 inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 rounded-lg border shrink-0 whitespace-nowrap ${
                subjectsMissingTp.length === 0
                  ? "text-emerald-950 bg-emerald-100 border-emerald-300"
                  : "text-amber-950 bg-amber-100 border-amber-300"
              }`}
            >
              {subjectsMissingTp.length === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
              )}
              {subjectsWithTp.length}/{subjects.length} Mapel {subjectsMissingTp.length === 0 ? "✓" : ""}
            </span>
          </div>

          <div className="min-h-9 sm:h-9 inline-flex flex-wrap items-center gap-0.5 rounded-lg bg-wan-mist border border-wan-line p-0.5 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("LIST")}
              className={`h-8 sm:h-full inline-flex items-center gap-1.5 px-3 rounded-md font-bold transition-colors ${
                activeTab === "LIST"
                  ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
                  : "text-wan-slate hover:text-wan-ink"
              }`}
            >
              <span>Daftar TP</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono leading-none ${
                  activeTab === "LIST"
                    ? "bg-[#2DD4BF] text-[#0A0E16] font-bold"
                    : "bg-white text-wan-ink border border-wan-line"
                }`}
              >
                {currentSubjectTps.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("COMPOSE")}
              className={`h-8 sm:h-full inline-flex items-center gap-1.5 px-3 rounded-md font-bold transition-colors ${
                activeTab === "COMPOSE"
                  ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
                  : "text-wan-slate hover:text-wan-ink"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Susun TP</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("CATALOG")}
              className={`h-8 sm:h-full inline-flex items-center gap-1.5 px-3 rounded-md font-bold transition-colors ${
                activeTab === "CATALOG"
                  ? "bg-[#0A0E16] text-[#2DD4BF] shadow-sm"
                  : "text-wan-slate hover:text-wan-ink"
              }`}
            >
              <BookOpenText className="w-3.5 h-3.5" />
              <span>Katalog CP ({cps.length})</span>
            </button>
          </div>
        </div>

        {subjectsMissingTp.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-wan-line text-[11px]">
            <span className="font-semibold text-amber-900">Belum ada TP:</span>
            {subjectsMissingTp.slice(0, 6).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  setActiveSubjectId(sub.id);
                  setActiveTab("COMPOSE");
                }}
                title={`Susun TP untuk ${sub.name}`}
                className="rounded-md border border-amber-400 bg-amber-50 hover:bg-amber-200 text-amber-950 px-2 py-0.5 font-bold"
              >
                {sub.name} +
              </button>
            ))}
            {subjectsMissingTp.length > 6 && (
              <span className="text-amber-900 font-semibold">+{subjectsMissingTp.length - 6} lainnya</span>
            )}
          </div>
        )}
      </div>

      {isLocked && (
        <LockBanner
          activeYear={activeYear}
          subjectLabel="Penambahan, penyuntingan, dan penghapusan TP"
        />
      )}

      <ActionLoadingBar
        active={savingEdit || deletingTp || deletingCp || busyTpAction}
        label={
          busyTpAction
            ? "Memproses file / penyimpanan Tujuan Pembelajaran..."
            : deletingTp || deletingCp
            ? "Menghapus data TP / CP..."
            : "Menyimpan perubahan Tujuan Pembelajaran..."
        }
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {/* TAB 1: DAFTAR TP TERSIMPAN */}
      {activeTab === "LIST" && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg border border-wan-line shadow-sm">
            <div className="px-4 py-3 border-b border-wan-line bg-wan-mist rounded-t-lg flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-xs font-bold text-wan-ink">
                  TP Aktif · {activeSubject.name} ({currentSubjectTps.length} TP)
                </div>
                <div className="h-8 inline-flex items-center gap-0.5 rounded-lg border border-wan-line bg-white p-0.5 text-[11px]">
                  {(
                    [
                      { val: "ALL", label: "Semester 1 & 2" },
                      { val: 1, label: "Semester 1" },
                      { val: 2, label: "Semester 2" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={String(opt.val)}
                      type="button"
                      onClick={() => setSemFilter(opt.val)}
                      className={`h-full inline-flex items-center px-2.5 rounded-md font-semibold transition-colors ${
                        semFilter === opt.val
                          ? "bg-[#0A0E16] text-[#2DD4BF]"
                          : "text-wan-slate hover:text-wan-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <ActionButton
                  variant="primary"
                  size="sm"
                  disabled={isLocked}
                  icon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setManualModalErr(null);
                    setShowManualForm(true);
                  }}
                  className="flex-1 sm:flex-none"
                >
                  Tambah TP
                </ActionButton>
                <ActionDropdown
                  label={busyTpAction ? "Memproses..." : "Excel TP"}
                  size="sm"
                  variant="secondary-white"
                  icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" />}
                  busy={busyTpAction}
                  menuWidthClass="w-64"
                  items={[
                    {
                      key: "import-tp",
                      label: "Impor TP E-Raport Dapodik (.xlsx)",
                      icon: <Upload className="w-3.5 h-3.5 text-[#0F766E]" />,
                      disabled: isLocked || busyTpAction,
                      tone: "accent",
                      onClick: handleImportEraporTp,
                    },
                    {
                      key: "download-tp",
                      label: "Unduh Format TP E-Raport Dapodik (.xlsx)",
                      icon: <Download className="w-3.5 h-3.5 text-[#0F766E]" />,
                      disabled: currentSubjectTps.length === 0 || busyTpAction,
                      onClick: handleDownloadEraporTp,
                    },
                  ]}
                />
              </div>
            </div>

            {currentSubjectTps.length === 0 ? (
              <div className="p-5">
                <EmptyStateBanner
                  tone="info"
                  title={`Belum Ada TP untuk ${activeSubject.name}`}
                  description={`Klik tab "Susun TP" untuk membuat Tujuan Pembelajaran otomatis (≤ 100 karakter) dari Capaian Pembelajaran Fase ${activeGrade.phase_code}.`}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-wan-line">
                <div className="lg:col-span-7">
                  {/* Tampilan Kartu Mobile (HP) */}
                  <div className="md:hidden divide-y divide-wan-line">
                    {currentSubjectTps.map((tp) => {
                      const isSelected = selectedTp?.id === tp.id;
                      const isEditing = editingId === tp.id;
                      const len = isEditing ? editDesc.length : tp.description.length;
                      return (
                        <div
                          key={tp.id}
                          onClick={() => {
                            if (!isEditing) setSelectedTp(tp);
                          }}
                          className={`p-3.5 space-y-2.5 text-xs ${
                            isSelected ? "bg-[#CCFBF1]" : "bg-white"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-wan-ink bg-white border border-wan-line px-2 py-0.5 rounded">
                                {tp.tp_code}
                              </span>
                              <span className="rounded bg-wan-mist border border-wan-line px-2 py-0.5 text-[10px] font-mono">
                                Semester {tp.target_semester}
                              </span>
                            </div>
                            {tp.cp_code ? (
                              <span className="font-mono text-[10px] font-semibold text-[#0F766E] bg-white border border-[#2DD4BF] px-2 py-0.5 rounded">
                                {tp.cp_code}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-500">Mandiri</span>
                            )}
                          </div>

                          {isEditing ? (
                            <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  value={editCode}
                                  onChange={(e) => setEditCode(e.target.value)}
                                  className="h-9 rounded border border-wan-tealDeep px-2.5 font-mono text-xs bg-white"
                                />
                                <select
                                  value={editSemester}
                                  onChange={(e) => setEditSemester(Number(e.target.value))}
                                  className="h-9 rounded border border-wan-tealDeep px-2 text-xs bg-white"
                                >
                                  <option value={1}>Semester 1</option>
                                  <option value={2}>Semester 2</option>
                                </select>
                              </div>
                              <textarea
                                value={editDesc}
                                onChange={(e) => setEditDesc(e.target.value)}
                                rows={3}
                                className="w-full rounded border border-wan-tealDeep px-2.5 py-2 text-xs bg-white"
                              />
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={savingEdit}
                                  onClick={() => saveEditTp(tp)}
                                  className="h-9 inline-flex items-center justify-center gap-1 rounded-lg bg-[#0A0E16] text-[#2DD4BF] font-bold disabled:opacity-50"
                                >
                                  {savingEdit ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}{" "}
                                  {savingEdit ? "Menyimpan..." : "Simpan"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="h-9 inline-flex items-center justify-center gap-1 rounded-lg border border-wan-line bg-white text-slate-700 font-semibold"
                                >
                                  <X className="w-3.5 h-3.5" /> Batal
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="text-wan-ink leading-relaxed">{tp.description}</p>
                              <div
                                className={`text-[10px] font-mono ${
                                  len <= 100 ? "text-emerald-700" : "text-amber-700"
                                }`}
                              >
                                {len}/100 karakter {len <= 100 ? "· Siap E-Raport Dapodik" : "· >100 karakter"}
                              </div>
                              <div
                                className="grid grid-cols-2 gap-2 pt-0.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => startEditTp(tp)}
                                  className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-wan-line bg-white hover:bg-wan-mist text-slate-700 font-semibold disabled:bg-slate-200 disabled:text-slate-500"
                                >
                                  <Edit3 className="w-3.5 h-3.5" /> Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => setConfirmDeleteTp(tp)}
                                  className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold disabled:bg-slate-200 disabled:text-slate-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Tampilan Tabel Desktop */}
                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-wan-mist text-wan-slate border-b border-wan-line">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left w-32">Kode &amp; Semester</th>
                        <th className="px-3 py-2.5 text-left">Rumusan TP</th>
                        <th className="px-3 py-2.5 text-left w-28">Dasar CP</th>
                        <th className="px-3 py-2.5 text-right w-20">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-wan-line">
                      {currentSubjectTps.map((tp) => {
                        const isSelected = selectedTp?.id === tp.id;
                        const isEditing = editingId === tp.id;
                        const len = isEditing ? editDesc.length : tp.description.length;
                        return (
                          <tr
                            key={tp.id}
                            onClick={() => {
                              if (!isEditing) setSelectedTp(tp);
                            }}
                            className={`cursor-pointer transition-colors align-top ${
                              isSelected ? "bg-[#CCFBF1]" : "hover:bg-wan-mist"
                            }`}
                          >
                            <td className="px-3.5 py-3 space-y-1">
                              {isEditing ? (
                                <>
                                  <input
                                    value={editCode}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => setEditCode(e.target.value)}
                                    className="w-28 h-7 rounded border border-wan-tealDeep px-2 font-mono text-[11px]"
                                  />
                                  <select
                                    value={editSemester}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => setEditSemester(Number(e.target.value))}
                                    className="w-28 h-7 rounded border border-wan-tealDeep px-1.5 text-[11px] bg-white"
                                  >
                                    <option value={1}>Semester 1</option>
                                    <option value={2}>Semester 2</option>
                                  </select>
                                </>
                              ) : (
                                <>
                                  <div className="font-mono font-bold text-wan-ink">
                                    {tp.tp_code}
                                  </div>
                                  <span className="inline-block rounded bg-wan-mist border border-wan-line px-1.5 py-0.5 text-[10px] font-mono">
                                    Semester {tp.target_semester}
                                  </span>
                                </>
                              )}
                            </td>
                            <td className="px-3 py-3 text-wan-ink leading-relaxed">
                              {isEditing ? (
                                <textarea
                                  value={editDesc}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => setEditDesc(e.target.value)}
                                  rows={3}
                                  className="w-full rounded border border-wan-tealDeep px-2.5 py-1.5 text-xs"
                                />
                              ) : (
                                <>
                                  <div className="line-clamp-2">{tp.description}</div>
                                  <div
                                    className={`text-[10px] font-mono mt-1 ${
                                      len <= 100 ? "text-emerald-700" : "text-amber-700"
                                    }`}
                                  >
                                    {len}/100 karakter {len <= 100 ? "· Siap E-Raport Dapodik" : "· >100 karakter"}
                                  </div>
                                </>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              {tp.cp_code ? (
                                <span className="inline-block font-mono text-[10px] font-semibold text-[#0F766E] bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 rounded">
                                  {tp.cp_code}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">Mandiri</span>
                              )}
                            </td>
                            <td
                              className="px-3 py-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isEditing ? (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    disabled={savingEdit || isLocked}
                                    onClick={() => saveEditTp(tp)}
                                    className="h-7 w-7 inline-flex items-center justify-center rounded bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] disabled:opacity-50"
                                    title="Simpan"
                                  >
                                    {savingEdit ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingId(null)}
                                    className="h-7 w-7 inline-flex items-center justify-center rounded border border-wan-line text-slate-600"
                                    title="Batal"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => startEditTp(tp)}
                                    className="h-7 w-7 inline-flex items-center justify-center rounded border border-wan-line bg-white hover:bg-wan-mist text-slate-600 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                                    title="Edit kalimat TP"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => setConfirmDeleteTp(tp)}
                                    className="h-7 w-7 inline-flex items-center justify-center rounded border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 disabled:cursor-not-allowed"
                                    title="Hapus TP"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                </div>

                {/* Panel Kanan Detail Klik: TP Lengkap + CP Asal */}
                <div className="lg:col-span-5 bg-wan-mist p-5 space-y-4">
                  {selectedTp ? (
                    <>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E] px-2.5 py-1 rounded">
                            {selectedTp.tp_code}
                          </span>
                          <span className="text-[11px] font-semibold text-wan-slate">
                            Semester {selectedTp.target_semester} · {selectedTp.description.length} karakter
                          </span>
                        </div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-wan-slate pt-1">
                          Rumusan Tujuan Pembelajaran Lengkap:
                        </div>
                        <div className="rounded border border-wan-line bg-white p-3.5 text-xs text-wan-ink leading-relaxed font-medium">
                          {selectedTp.description}
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-wan-line">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-wan-tealDeep">
                          Dasar Capaian Pembelajaran (CP Asal):
                        </div>
                        {selectedTp.cp_code || inspectedSourceCp ? (
                          <div className="rounded border border-wan-line bg-white p-3.5 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-wan-ink">
                                {selectedTp.cp_code || inspectedSourceCp?.cp_code}
                              </span>
                              <span className="text-[11px] font-semibold text-wan-tealDeep">
                                Elemen: {selectedTp.cp_element || inspectedSourceCp?.element_name}
                              </span>
                            </div>
                            <p className="text-wan-ink leading-relaxed">
                              {selectedTp.cp_description || inspectedSourceCp?.description}
                            </p>
                          </div>
                        ) : (
                          <div className="rounded border border-wan-line bg-white p-3.5 text-xs text-wan-slate">
                            TP ini dibuat dari <strong>CP Mandiri / Input Cepat</strong>.
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-wan-slate text-center py-8">
                      Klik baris TP di sebelah kiri untuk menampilkan detail beserta CP asalnya.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SUSUN TP DARI CP (SATU ARAH KE TAB 1) */}
      {activeTab === "COMPOSE" && (
        <TpGeneratorPanel
          academicYearId={academicYearId}
          subject={activeSubject}
          activeGrade={activeGrade}
          cps={cps}
          existingTps={tps}
          preselectedCpId={preselectedCpId}
          activeSemester={activeYear?.semester}
          locked={isLocked}
          onDirtyChange={setComposeDirty}
          onCpsChanged={async () => {
            await load();
          }}
          onSaved={async (summary) => {
            await load();
            onRefresh();
            setPreselectedCpId(null);
            setActiveTab("LIST");
            if (summary) {
              setMsg(
                `${summary.total} Tujuan Pembelajaran untuk ${activeSubject.name} berhasil disimpan (${summary.sem1} Semester 1, ${summary.sem2} Semester 2).`
              );
            } else {
              setMsg(`Tujuan Pembelajaran untuk ${activeSubject.name} berhasil disimpan.`);
            }
          }}
        />
      )}

      {/* TAB 3: EKSPLORASI KATALOG CP (SATU ARAH KE TAB 2) */}
      {activeTab === "CATALOG" && (
        <div className="space-y-3">
          <div className="bg-white rounded-lg border border-wan-line p-3 flex flex-wrap items-center gap-2.5 text-xs">
            <div className="min-h-9 sm:h-9 inline-flex flex-wrap items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-wan-line">
              {[
                { val: "ALL", label: "Semua Fase" },
                { val: "A", label: "Fase A (1–2)" },
                { val: "B", label: "Fase B (3–4)" },
                { val: "C", label: "Fase C (5–6)" },
              ].map((ph) => (
                <button
                  key={ph.val}
                  type="button"
                  onClick={() => setCatPhaseFilter(ph.val)}
                  className={`h-8 sm:h-full inline-flex items-center px-2.5 rounded-md font-semibold transition-colors ${
                    catPhaseFilter === ph.val
                      ? "bg-[#0A0E16] text-[#2DD4BF]"
                      : "text-wan-slate hover:text-wan-ink"
                  }`}
                >
                  {ph.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                data-allow-empty="true"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder="Cari kode CP, mata pelajaran, elemen, atau topik..."
                className="w-full h-9 rounded-lg border border-wan-line bg-white pl-8 pr-3 focus:border-wan-tealDeep focus:outline-none"
              />
            </div>
            <span className="h-9 inline-flex items-center rounded-lg border border-wan-line bg-wan-mist px-2.5 font-mono font-semibold text-wan-slate whitespace-nowrap">
              {filteredCatalogCps.length} CP
            </span>
          </div>

          <p className="text-[11px] text-wan-slate px-1">
            {CP_PEDOMAN_SUMMARY}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7 bg-white rounded-lg border border-wan-line overflow-hidden">
              <div className="max-h-[480px] overflow-y-auto main-scroll divide-y divide-wan-line">
                {filteredCatalogCps.length === 0 ? (
                  <div className="p-6 text-center space-y-1.5">
                    <div className="text-xs font-bold text-wan-ink">
                      Tidak Ada Data CP di Database
                    </div>
                    <p className="text-xs text-wan-slate">
                      Tidak ditemukan Capaian Pembelajaran yang cocok dengan filter atau kata kunci pencarian Anda.
                    </p>
                  </div>
                ) : (
                  filteredCatalogCps.map((cp) => {
                  const active = selectedCatCp?.id === cp.id;
                  const phaseMismatch = cp.phase_code !== activeGrade.phase_code;
                  return (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => setSelectedCatCp(cp)}
                      className={`w-full text-left p-3.5 transition-colors block ${
                        active
                          ? "bg-[#CCFBF1] border-l-4 border-l-[#0F766E]"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="font-mono text-[11px] font-bold bg-slate-100 border border-wan-line px-2 py-0.5 rounded">
                          {cp.cp_code}
                        </span>
                        {cp.is_custom && (
                          <span className="rounded bg-[#0A0E16] text-[#2DD4BF] px-1.5 py-0.5 text-[10px] font-bold">
                            CP Mandiri
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-wan-tealDeep">
                          Fase {cp.phase_code} · {cp.subject_name}
                        </span>
                        {phaseMismatch && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 text-amber-800 px-1.5 py-0.5 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            Beda Fase (Kelas Anda Fase {activeGrade.phase_code})
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-wan-ink">
                        Elemen: {cp.element_name}
                      </div>
                      <p className="text-xs text-wan-slate line-clamp-2 mt-0.5">
                        {cp.description}
                      </p>
                    </button>
                  );
                })
                )}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-lg border border-wan-line p-4 space-y-3">
              {selectedCatCp ? (
                <>
                  <div className="border-b border-wan-line pb-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E] px-2.5 py-1 rounded">
                        {selectedCatCp.cp_code}
                      </span>
                      <span className="text-[11px] font-medium text-wan-slate text-right">
                        {formatCpRegulationLabel(selectedCatCp)}
                      </span>
                    </div>
                    <h4 className="font-display font-bold text-sm sm:text-base text-wan-ink">
                      {selectedCatCp.subject_name} · Fase {selectedCatCp.phase_code}
                    </h4>
                    <div className="text-xs font-semibold text-wan-tealDeep">
                      Elemen: {selectedCatCp.element_name}
                    </div>
                  </div>
                  {selectedCatCp.phase_code !== activeGrade.phase_code && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">Peringatan Ketidaksesuaian Kelas / Fase</div>
                        <div>
                          CP ini diperuntukkan bagi <strong>Fase {selectedCatCp.phase_code}</strong>,
                          sedangkan kelas aktif Anda ({activeClass?.name ?? activeGrade.label}) adalah{" "}
                          <strong>{activeGrade.label} (Fase {activeGrade.phase_code})</strong>.
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="rounded-lg border border-wan-line bg-slate-100 p-3 text-xs text-wan-ink leading-relaxed">
                    {selectedCatCp.description}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUseCatalogCp(selectedCatCp)}
                      className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] text-xs font-bold transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Gunakan CP Ini ke Susun TP →</span>
                    </button>
                    {selectedCatCp.is_custom && (
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => setConfirmDeleteCp(selectedCatCp)}
                        className="h-10 inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-100 hover:bg-rose-200 text-rose-800 px-3 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        title={isLocked ? "Semester terkunci" : "Hapus CP Mandiri ini"}
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-xs text-wan-slate text-center py-8">
                  Klik salah satu CP untuk membaca naskah lengkapnya.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ModalDialog
        open={showManualForm}
        title="Tambah Tujuan Pembelajaran (TP) Cepat"
        subtitle={`${activeSubject.name} · ${activeGrade.label} (Fase ${activeGrade.phase_code})`}
        maxWidthClass="max-w-xl"
        busy={busyTpAction}
        onClose={() => {
          setShowManualForm(false);
          setManualModalErr(null);
        }}
      >
        <form onSubmit={handleAddManualTp} className="space-y-3.5 text-xs">
          {manualModalErr && (
            <AlertBanner
              tone="error"
              message={manualModalErr}
              onClose={() => setManualModalErr(null)}
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Semester Target</label>
              <select
                value={targetSemester}
                disabled={busyTpAction}
                onChange={(e) => setTargetSemester(Number(e.target.value))}
                className="w-full h-9 rounded-lg border border-wan-line px-3 bg-white"
              >
                <option value={1}>Semester 1</option>
                <option value={2}>Semester 2</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-wan-ink mb-1">Kode TP *</label>
              <input
                value={tpCode}
                disabled={busyTpAction}
                onChange={(e) => setTpCode(e.target.value)}
                placeholder={`TP.${activeSubject.code}.${activeGrade.grade_number}.1`}
                className="w-full h-9 rounded-lg border border-wan-line px-3 font-mono bg-white"
                autoFocus
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-wan-ink mb-1">Kaitkan CP Asal (Opsional)</label>
              <select
                value={cpId}
                disabled={busyTpAction}
                onChange={(e) => setCpId(e.target.value)}
                className="w-full h-9 rounded-lg border border-wan-line px-3 bg-white"
              >
                <option value="">(Opsional) Kaitkan CP Asal</option>
                {subjectCpsForManual.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cp_code} - {c.element_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-wan-ink">Deskripsi TP *</label>
                <span className="font-mono text-[11px] text-wan-slate">
                  {desc.length}/100 karakter
                </span>
              </div>
              <textarea
                rows={3}
                value={desc}
                disabled={busyTpAction}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Deskripsi TP (disarankan ≤ 100 karakter agar siap E-Raport Dapodik)..."
                className="w-full rounded-lg border border-wan-line p-2.5 bg-white"
                required
              />
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-wan-line">
            <button
              type="button"
              disabled={busyTpAction}
              onClick={() => {
                setShowManualForm(false);
                setManualModalErr(null);
              }}
              className="h-9 rounded-lg border border-wan-line bg-white hover:bg-slate-100 px-4 font-semibold text-wan-ink disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busyTpAction || isLocked}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] hover:bg-[#22B8A6] text-[#0A0E16] px-4 font-bold disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              {busyTpAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{busyTpAction ? "Menyimpan..." : "Simpan TP"}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(confirmPhaseMismatchCp)}
        title="Peringatan Ketidaksesuaian Fase CP"
        message={`CP "${confirmPhaseMismatchCp?.cp_code ?? ""}" (${confirmPhaseMismatchCp?.subject_name ?? ""}) berada pada Fase ${confirmPhaseMismatchCp?.phase_code ?? ""}, sedangkan kelas aktif Anda (${activeClass?.name ?? activeGrade.label}) menggunakan Fase ${activeGrade.phase_code}. Tetap gunakan CP ini untuk menyusun TP?`}
        details={[
          "Gunakan hanya bila Anda memang menyesuaikan pembelajaran lintas fase (program inklusi/pengayaan/remedial khusus).",
          "Di Kurikulum Merdeka SD: Fase A = Kelas 1–2, Fase B = Kelas 3–4, Fase C = Kelas 5–6.",
        ]}
        confirmLabel="Ya, Tetap Gunakan"
        tone="warning"
        onConfirm={() => {
          if (confirmPhaseMismatchCp) {
            applyCatalogCp(confirmPhaseMismatchCp);
          }
          setConfirmPhaseMismatchCp(null);
        }}
        onCancel={() => setConfirmPhaseMismatchCp(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteCp)}
        title="Hapus CP Mandiri"
        message={`Yakin ingin menghapus CP Mandiri "${confirmDeleteCp?.cp_code ?? ""}" (${confirmDeleteCp?.element_name ?? ""})?`}
        details={[
          "CP Mandiri ini akan dihapus dari daftar CP Anda.",
          "Tujuan Pembelajaran (TP) yang sudah tersimpan sebelumnya tidak akan ikut terhapus.",
        ]}
        confirmLabel="Ya, Hapus CP Mandiri"
        tone="danger"
        busy={deletingCp}
        onConfirm={handleDeleteCustomCp}
        onCancel={() => setConfirmDeleteCp(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteTp)}
        title="Hapus Tujuan Pembelajaran & Kolom Nilai Terkait?"
        message={`Yakin ingin menghapus TP "${confirmDeleteTp?.tp_code ?? ""}" (Semester ${confirmDeleteTp?.target_semester ?? "-"})?`}
        details={[
          "PERINGATAN: Kolom Sumatif Lingkup Materi (SLM) yang terhubung dengan TP ini di menu Olah Nilai Sumatif beserta seluruh skor siswa pada kolom tersebut akan ikut terhapus permanen.",
          "Nilai ketercapaian TP (T/R) milik siswa yang terhubung dengan TP ini akan terputus/terhapus.",
          "Jika nilai sudah pernah diterapkan ke Nilai Akhir Rapor, buka kembali menu Olah Nilai Sumatif / Input Nilai dan terapkan ulang agar tetap sinkron.",
        ]}
        confirmLabel="Ya, Hapus TP & Nilai Terkait"
        tone="danger"
        busy={deletingTp}
        onConfirm={handleDeleteTp}
        onCancel={() => setConfirmDeleteTp(null)}
      />

      <TpImportPreviewModal
        open={Boolean(tpImportPreview)}
        preview={tpImportPreview}
        subjectName={activeSubject?.name ?? "Mata Pelajaran"}
        gradeLabel={activeClass?.name ?? activeGrade.label}
        targetGradeNumber={activeGrade.grade_number}
        activeSemester={activeYear?.semester ?? 1}
        busy={tpImportSaving}
        onClose={() => {
          if (!tpImportSaving) setTpImportPreview(null);
        }}
        onConfirm={handleConfirmTpImport}
      />
    </div>
  );
}
