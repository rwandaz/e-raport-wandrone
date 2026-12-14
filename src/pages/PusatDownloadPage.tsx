import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderDown,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { api } from "../api/webApi";
import { AlertBanner } from "../components/AlertBanner";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { PageHeaderCard } from "../components/PageHeaderCard";
import type {
  AcademicYear,
  ClassGroup,
  PageId,
  School,
  Student,
  Subject,
  UserSession,
} from "../types";
import {
  buildBukuIndukPdfFileName,
  buildBukuNilaiExcelFileName,
  buildDaftarNilaiPdfFileName,
  buildDataSiswaExcelFileName,
  buildEraporTpExcelFileName,
  buildLegerExcelFileName,
  buildLegerPdfFileName,
  buildRaporPdfFileName,
  buildRekapEkskulExcelFileName,
  buildRekapKehadiranExcelFileName,
  buildRekapKokurikulerExcelFileName,
  buildSampulBiodataPdfFileName,
  buildTemplateNilaiExcelFileName,
  buildTemplateSiswaExcelFileName,
} from "../utils/downloadFilename";
import { EXTENSION_DOWNLOAD_URL } from "../utils/eraporExtensionBridge";
import { downloadStaticPublicFile, type PaperSize } from "../utils/pdfExport";

type FormatFilter = "ALL" | "PDF" | "XLSX" | "ARCHIVE";

interface DownloadDocItem {
  id: string;
  group: "rapor" | "kelas" | "mapel" | "pedoman";
  title: string;
  description: string;
  format: "PDF" | "XLSX" | "ZIP";
  fileName: string;
  disabled?: boolean;
  disabledHint?: string;
  previewInNewTab?: boolean;
  onDirectDownload?: () => Promise<void>;
}

const FORMAT_BADGE_CLASS: Record<"PDF" | "XLSX" | "ZIP", string> = {
  PDF: "bg-rose-100 text-rose-900 border-rose-300",
  XLSX: "bg-emerald-100 text-emerald-900 border-emerald-300",
  ZIP: "bg-slate-200 text-slate-900 border-slate-300",
};

const GROUP_META: {
  key: DownloadDocItem["group"];
  title: string;
  subtitle: string;
  icon: typeof FileText;
}[] = [
  {
    key: "rapor",
    title: "Dokumen Rapor & Kesiswaan (PDF)",
    subtitle:
      "Buka pratinjau layar penuh di tab baru terlebih dahulu sebelum mengunduh rapor, sampul biodata, dan buku induk.",
    icon: FileText,
  },
  {
    key: "kelas",
    title: "Rekapitulasi Kelas & Data Administrasi (Excel & PDF)",
    subtitle:
      "Pratinjau tabel Excel maupun PDF leger, data siswa, template impor, kehadiran, ekstrakurikuler, dan kokurikuler di tab baru.",
    icon: Users,
  },
  {
    key: "mapel",
    title: "Dokumen Per Mata Pelajaran (Excel & PDF)",
    subtitle:
      "Pratinjau buku nilai sumatif, daftar nilai A4, template input nilai, dan format TP E-Raport Dapodik di tab baru.",
    icon: BookOpen,
  },
  {
    key: "pedoman",
    title: "Dokumen Pedoman Resmi & Arsip Pendukung",
    subtitle:
      "Pratinjau regulasi Capaian Pembelajaran resmi Kemendikdasmen serta ekstensi integrasi E-Raport Dapodik.",
    icon: FileArchive,
  },
];

export function PusatDownloadPage({
  academicYearId,
  activeClass,
  activeYear,
  onNavigate,
}: {
  academicYearId: string;
  activeClass: ClassGroup | null;
  activeYear?: AcademicYear | null;
  session: UserSession;
  onNavigate: (page: PageId) => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [schoolProfile, setSchoolProfile] = useState<School | null>(null);

  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [search, setSearch] = useState("");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("ALL");
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");

  const [loadingInit, setLoadingInit] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++loadSeqRef.current;
    setLoadingInit(true);
    setErr(null);

    Promise.all([
      activeClass?.id && academicYearId
        ? api.listStudents(academicYearId, activeClass.id)
        : Promise.resolve([]),
      api.listAllSchoolStudents().catch(() => []),
      api.listSubjects(),
      api.getSchoolProfile().catch(() => null),
    ])
      .then(([classStudents, schoolStudents, subs, school]) => {
        if (seq !== loadSeqRef.current) return;
        setStudents(classStudents);
        setAllStudents(schoolStudents);
        setSubjects(subs);
        setSchoolProfile(school);

        const defaultStudentPool = classStudents.length > 0 ? classStudents : schoolStudents;
        setSelectedStudentId((prev) =>
          defaultStudentPool.some((s) => s.id === prev) ? prev : defaultStudentPool[0]?.id ?? ""
        );
        setSelectedSubjectId((prev) =>
          subs.some((s) => s.id === prev) ? prev : subs[0]?.id ?? ""
        );
      })
      .catch((e) => {
        if (seq === loadSeqRef.current) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => {
        if (seq === loadSeqRef.current) {
          setLoadingInit(false);
        }
      });
  }, [academicYearId, activeClass?.id]);

  const studentPool = students.length > 0 ? students : allStudents;
  const selectedStudent =
    studentPool.find((s) => s.id === selectedStudentId) ?? studentPool[0] ?? null;
  const selectedSubject =
    subjects.find((s) => s.id === selectedSubjectId) ?? subjects[0] ?? null;

  function openPreviewInNewTab(docId: string) {
    const params = new URLSearchParams({
      preview_doc: docId,
      yearId: academicYearId || "",
      classId: activeClass?.id || "",
      studentId: selectedStudent?.id || "",
      subjectId: selectedSubject?.id || "",
      paperSize,
    });
    const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    const win = window.open(url, "_blank");
    if (!win) {
      window.location.href = url;
    }
  }

  async function runDirectZipDownload(id: string, fn: () => Promise<string>) {
    setBusyId(id);
    setErr(null);
    setMsg(null);
    try {
      const name = await fn();
      setMsg(`Berkas berhasil diunduh: ${name}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  const documents: DownloadDocItem[] = useMemo(() => {
    const className = activeClass?.name ?? "Kelas";
    const subjectName = selectedSubject?.name ?? "Mapel";
    const hasClass = Boolean(activeClass && academicYearId);
    const enrolledStudents = students.filter((s) => Boolean(s.enrollment_id));

    return [
      // GRUP 1: RAPOR & KESISWAAN (PDF)
      {
        id: "pdf_rapor_single",
        group: "rapor",
        title: selectedStudent
          ? `Rapor Semester — ${selectedStudent.full_name}`
          : "Rapor Semester (Per Siswa)",
        description:
          "Laporan Hasil Belajar A4 lengkap (Intrakurikuler, Kokurikuler, Ekskul, Absensi, Catatan).",
        format: "PDF",
        fileName: buildRaporPdfFileName({
          studentName: selectedStudent?.full_name ?? "Siswa",
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || !selectedStudent?.enrollment_id,
        disabledHint: !hasClass
          ? "Atur kelas aktif terlebih dahulu"
          : "Belum ada siswa terdaftar di kelas ini",
        previewInNewTab: true,
      },
      {
        id: "pdf_rapor_batch",
        group: "rapor",
        title: `Rapor Semester Massal (${enrolledStudents.length} Siswa)`,
        description:
          "Gabungan rapor seluruh siswa pada kelas aktif dengan paginasi otomatis per halaman A4.",
        format: "PDF",
        fileName: buildRaporPdfFileName({
          className,
          academicYear: activeYear,
          isBatch: true,
        }),
        disabled: !hasClass || enrolledStudents.length === 0,
        disabledHint: "Belum ada siswa terdaftar di kelas aktif",
        previewInNewTab: true,
      },
      {
        id: "pdf_cover_single",
        group: "rapor",
        title: selectedStudent
          ? `Sampul & Biodata Rapor — ${selectedStudent.full_name}`
          : "Sampul & Biodata Rapor (Per Siswa)",
        description:
          "5 halaman (Sampul Depan, Data Sekolah, Identitas Peserta Didik, Keterangan Pindah Keluar & Masuk) margin 2,5 cm.",
        format: "PDF",
        fileName: buildSampulBiodataPdfFileName({
          studentName: selectedStudent?.full_name ?? "Siswa",
          className,
        }),
        disabled: !hasClass || !selectedStudent || !schoolProfile,
        disabledHint: "Lengkapi profil sekolah dan data siswa terlebih dahulu",
        previewInNewTab: true,
      },
      {
        id: "pdf_cover_batch",
        group: "rapor",
        title: `Sampul & Biodata Massal (${students.length} Siswa)`,
        description:
          "Seluruh sampul depan, identitas sekolah, dan biodata siswa 1 kelas dalam satu file PDF.",
        format: "PDF",
        fileName: buildSampulBiodataPdfFileName({
          className,
          isBatch: true,
        }),
        disabled: !hasClass || students.length === 0 || !schoolProfile,
        disabledHint: "Lengkapi profil sekolah dan daftar siswa kelas aktif",
        previewInNewTab: true,
      },
      {
        id: "pdf_buku_induk",
        group: "rapor",
        title: selectedStudent
          ? `Buku Induk Peserta Didik — ${selectedStudent.full_name}`
          : "Buku Induk Peserta Didik (Per Siswa)",
        description: "Rekam jejak biodata tetap serta riwayat nilai lintas semester siswa.",
        format: "PDF",
        fileName: buildBukuIndukPdfFileName({
          studentName: selectedStudent?.full_name ?? "Siswa",
          nisn: selectedStudent?.nisn || selectedStudent?.nis,
        }),
        disabled: !selectedStudent,
        disabledHint: "Belum ada siswa terdaftar di sekolah",
        previewInNewTab: true,
      },

      // GRUP 2: REKAPITULASI KELAS & ADMINISTRASI (EXCEL & PDF)
      {
        id: "pdf_leger",
        group: "kelas",
        title: "Leger / Rekap Nilai Kelas (A4 Landscape)",
        description:
          "Tabel lengkap seluruh nilai mata pelajaran, rata-rata, dan peringkat kelas siap cetak.",
        format: "PDF",
        fileName: buildLegerPdfFileName({
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || students.length === 0,
        disabledHint: "Memerlukan kelas aktif dan minimal 1 peserta didik",
        previewInNewTab: true,
      },
      {
        id: "xlsx_leger",
        group: "kelas",
        title: "Leger / Rekap Nilai Kelas",
        description:
          "Workbook Excel berisi daftar siswa, nilai tiap mata pelajaran, rata-rata, dan peringkat.",
        format: "XLSX",
        fileName: buildLegerExcelFileName({
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || students.length === 0,
        disabledHint: "Memerlukan kelas aktif dan minimal 1 peserta didik",
        previewInNewTab: true,
      },
      {
        id: "xlsx_data_siswa",
        group: "kelas",
        title: "Data Lengkap Peserta Didik Kelas",
        description:
          "Biodata siswa kelas aktif (NIS, NISN, NIK, TTL, Orang Tua, Alamat) format Excel.",
        format: "XLSX",
        fileName: buildDataSiswaExcelFileName({
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || students.length === 0,
        disabledHint: "Belum ada data siswa di kelas aktif",
        previewInNewTab: true,
      },
      {
        id: "xlsx_template_siswa",
        group: "kelas",
        title: "Template Kosong Impor Data Siswa SD",
        description: "Template standar dengan panduan pengisian & format teks NIS/NISN/NIK.",
        format: "XLSX",
        fileName: buildTemplateSiswaExcelFileName(),
        previewInNewTab: true,
      },
      {
        id: "xlsx_kehadiran",
        group: "kelas",
        title: "Rekap Kehadiran & Catatan Wali Kelas",
        description:
          "Daftar Sakit, Izin, Tanpa Keterangan, status kenaikan kelas, dan catatan wali kelas.",
        format: "XLSX",
        fileName: buildRekapKehadiranExcelFileName({
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || students.length === 0,
        disabledHint: "Memerlukan kelas aktif dan data siswa",
        previewInNewTab: true,
      },
      {
        id: "xlsx_ekskul",
        group: "kelas",
        title: "Rekap Nilai Ekstrakurikuler Kelas",
        description: "Daftar keaktifan, predikat, dan deskripsi ekstrakurikuler peserta didik.",
        format: "XLSX",
        fileName: buildRekapEkskulExcelFileName({
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || students.length === 0,
        disabledHint: "Memerlukan kelas aktif dan data siswa",
        previewInNewTab: true,
      },
      {
        id: "xlsx_kokurikuler",
        group: "kelas",
        title: "Rekap Kokurikuler SD (8 Dimensi Profil Lulusan)",
        description:
          "Rekap rubrik kokurikuler sesuai skala e-Rapor SD Dapodik (MB/SB = 1 Berkembang, BSH = 2 Cakap, SAB = 3 Mahir) serta catatan perkembangan kelas.",
        format: "XLSX",
        fileName: buildRekapKokurikulerExcelFileName({
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || students.length === 0,
        disabledHint: "Memerlukan kelas aktif dan data siswa",
        previewInNewTab: true,
      },

      // GRUP 3: PER MATA PELAJARAN (EXCEL & PDF)
      {
        id: "pdf_daftar_nilai_mapel",
        group: "mapel",
        title: `Daftar Nilai & Olah Sumatif — ${subjectName}`,
        description:
          "Dokumen A4 Landscape berisi skor SLM/STS/SAS, Nilai Akhir, Predikat, serta uraian TP.",
        format: "PDF",
        fileName: buildDaftarNilaiPdfFileName({
          subjectName,
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || !selectedSubject || students.length === 0,
        disabledHint: "Pilih mata pelajaran dan pastikan kelas memiliki siswa",
        previewInNewTab: true,
      },
      {
        id: "xlsx_buku_nilai",
        group: "mapel",
        title: `Buku Nilai Sumatif — ${subjectName}`,
        description:
          "Excel lengkap nilai SLM, STS, SAS, Formatif, Nilai Akhir, serta deskripsi capaian TP (T/R).",
        format: "XLSX",
        fileName: buildBukuNilaiExcelFileName({
          subjectName,
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || !selectedSubject || students.length === 0,
        disabledHint: "Pilih mata pelajaran dan pastikan kelas memiliki siswa",
        previewInNewTab: true,
      },
      {
        id: "xlsx_template_nilai",
        group: "mapel",
        title: `Template Input Nilai Akhir — ${subjectName}`,
        description:
          "Template Excel siap isi (berisi Enrollment ID & NISN) untuk impor cepat nilai rapor.",
        format: "XLSX",
        fileName: buildTemplateNilaiExcelFileName({
          subjectName,
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || !selectedSubject || students.length === 0,
        disabledHint: "Pilih mata pelajaran dan pastikan kelas memiliki siswa",
        previewInNewTab: true,
      },
      {
        id: "xlsx_tp_dapodik",
        group: "mapel",
        title: `Format Impor TP E-Raport Dapodik — ${subjectName}`,
        description:
          "File f_tp Excel berisi Tujuan Pembelajaran (≤ 100 karakter) siap unggah ke E-Raport Dapodik.",
        format: "XLSX",
        fileName: buildEraporTpExcelFileName({
          subjectName,
          className,
        }),
        disabled: !hasClass || !selectedSubject,
        disabledHint: "Atur kelas aktif dan pilih mata pelajaran",
        previewInNewTab: true,
      },

      // GRUP 4: PEDOMAN RESMI & ARSIP PENDUKUNG
      {
        id: "pedoman_cp_020_2026",
        group: "pedoman",
        title: "Keputusan BSKAP CP Nomor 020 Tahun 2026",
        description:
          "Dokumen resmi PDF perubahan Capaian Pembelajaran Pendidikan Agama pada Kurikulum Merdeka.",
        format: "PDF",
        fileName: "CP_Nomor_020_Tahun_2026.pdf",
        previewInNewTab: true,
      },
      {
        id: "pedoman_cp_046_2025",
        group: "pedoman",
        title: "Keputusan BSKAP CP Nomor 046 Tahun 2025",
        description:
          "Dokumen resmi PDF Capaian Pembelajaran PAUD, SD, SMP, SMA pada Kurikulum Merdeka.",
        format: "PDF",
        fileName: "CP_Nomor_046_Tahun_2025.pdf",
        previewInNewTab: true,
      },
      {
        id: "archive_ext_bridge",
        group: "pedoman",
        title: "Ekstensi Chrome Bridge E-Raport Dapodik",
        description:
          "Paket ekstensi ZIP untuk sinkronisasi langsung 2-tab antara aplikasi ini dan E-Raport Dapodik.",
        format: "ZIP",
        fileName: "wandrone-erapor-bridge.zip",
        onDirectDownload: () =>
          runDirectZipDownload("archive_ext_bridge", () =>
            downloadStaticPublicFile(EXTENSION_DOWNLOAD_URL, "wandrone-erapor-bridge.zip")
          ),
      },
    ];
  }, [
    activeClass,
    activeYear,
    academicYearId,
    students,
    selectedStudent,
    selectedSubject,
    schoolProfile,
  ]);

  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      if (formatFilter === "PDF" && doc.format !== "PDF") return false;
      if (formatFilter === "XLSX" && doc.format !== "XLSX") return false;
      if (formatFilter === "ARCHIVE" && doc.group !== "pedoman") return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.description.toLowerCase().includes(q) ||
        doc.fileName.toLowerCase().includes(q) ||
        doc.format.toLowerCase().includes(q)
      );
    });
  }, [documents, formatFilter, search]);

  return (
    <div className="space-y-4">
      <PageHeaderCard
        title="Pusat Download Dokumen"
        subtitle="Klik Pratinjau untuk membuka file Excel (.xlsx) atau PDF (.pdf) dalam tab baru layar penuh beserta opsi unduh langsung."
        icon={<FolderDown className="w-4 h-4" />}
        badges={
          <>
            {activeClass && (
              <span className="rounded-md bg-[#CCFBF1] border border-[#2DD4BF] px-2 py-0.5 text-[11px] font-bold text-[#0F766E]">
                {activeClass.name}
              </span>
            )}
            {activeYear && (
              <span className="rounded-md bg-slate-100 border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                {activeYear.year_label} · Smt {activeYear.semester}
              </span>
            )}
          </>
        }
        actions={
          <ActionButton
            variant="soft"
            size="sm"
            icon={<Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />}
            onClick={() => onNavigate("erapor_export")}
          >
            Export Manual E-Raport Dapodik
          </ActionButton>
        }
      />

      {!activeClass && !loadingInit && (
        <div className="rounded-lg bg-amber-100 border border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 font-medium">
          <span>
            Kelas aktif belum diatur. Dokumen Pedoman PDF &amp; Template Kosong tetap dapat
            dipratinjau dan diunduh, sedangkan dokumen nilai/rapor kelas memerlukan Kelas Aktif.
          </span>
          <button
            type="button"
            onClick={() => onNavigate("school")}
            className="h-7 rounded-md bg-amber-900 hover:bg-amber-950 text-white px-2.5 text-[11px] font-bold shrink-0"
          >
            Buka Profil Guru &amp; Kelas
          </button>
        </div>
      )}

      <ActionLoadingBar
        active={loadingInit || busyId !== null}
        label={loadingInit ? "Menyiapkan daftar dokumen unduhan..." : "Mengunduh berkas..."}
      />

      {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
      {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

      {/* Panel Filter Pencarian & Format */}
      <div className="bg-white rounded-xl border border-wan-line shadow-sm p-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama dokumen, format (.xlsx / .pdf), atau nama file..."
              className="w-full h-9 rounded-lg border border-wan-line bg-white pl-9 pr-3 text-xs focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-wan-mist p-1 border border-wan-line shrink-0">
            <span className="px-2 text-[11px] font-semibold text-wan-slate">Kertas PDF:</span>
            {(["A4", "F4"] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                title={sz === "F4" ? "Ukuran F4 / Folio (215 × 330 mm)" : "Ukuran A4 (210 × 297 mm)"}
                className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors ${
                  paperSize === sz
                    ? "bg-[#0A0E16] text-[#2DD4BF]"
                    : "text-wan-slate hover:text-wan-ink"
                }`}
              >
                {sz}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-wan-mist p-1 border border-wan-line shrink-0 flex-wrap">
            {(
              [
                { key: "ALL", label: "Semua" },
                { key: "PDF", label: "PDF (.pdf)" },
                { key: "XLSX", label: "Excel (.xlsx)" },
                { key: "ARCHIVE", label: "Pedoman & Arsip" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFormatFilter(tab.key)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors ${
                  formatFilter === tab.key
                    ? "bg-[#0A0E16] text-[#2DD4BF]"
                    : "text-wan-slate hover:text-wan-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Daftar Kelompok Dokumen */}
      {filteredDocuments.length === 0 ? (
        <div className="bg-white rounded-xl border border-wan-line p-8 text-center space-y-2">
          <FolderDown className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-wan-ink">
            Tidak ada dokumen yang cocok dengan pencarian Anda
          </div>
          <p className="text-xs text-wan-slate">
            Ubah kata kunci pencarian atau pilih filter format "Semua".
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {GROUP_META.map((grp) => {
            const items = filteredDocuments.filter((d) => d.group === grp.key);
            if (items.length === 0) return null;
            const GrpIcon = grp.icon;
            return (
              <section
                key={grp.key}
                className="bg-white rounded-xl border border-wan-line shadow-sm overflow-hidden"
              >
                <div className="px-4 py-3 bg-slate-50 border-b border-wan-line flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0 mt-0.5">
                      <GrpIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-wan-ink">{grp.title}</h3>
                      <p className="text-[11px] text-wan-slate">{grp.subtitle}</p>
                    </div>
                  </div>

                  {grp.key === "rapor" && (
                    <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-bold text-slate-700 whitespace-nowrap">
                        Pilih Siswa (Individu):
                      </span>
                      <select
                        value={selectedStudent?.id ?? ""}
                        onChange={(e) => setSelectedStudentId(e.target.value)}
                        disabled={studentPool.length === 0}
                        className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink min-w-[230px] max-w-full disabled:bg-slate-100"
                      >
                        {studentPool.length === 0 ? (
                          <option value="">-- Belum Ada Peserta Didik --</option>
                        ) : (
                          studentPool.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.attendance_number ? `${s.attendance_number}. ` : ""}
                              {s.full_name} ({s.nisn || s.nis || "Tanpa NIS"})
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                  )}

                  {grp.key === "mapel" && (
                    <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-bold text-slate-700 whitespace-nowrap">
                        Pilih Mata Pelajaran:
                      </span>
                      <select
                        value={selectedSubject?.id ?? ""}
                        onChange={(e) => setSelectedSubjectId(e.target.value)}
                        disabled={subjects.length === 0}
                        className="h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink min-w-[230px] max-w-full disabled:bg-slate-100"
                      >
                        {subjects.length === 0 ? (
                          <option value="">-- Belum Ada Mata Pelajaran --</option>
                        ) : (
                          subjects.map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.name} ({sub.code})
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                  )}
                </div>

                <div className="divide-y divide-slate-100">
                  {items.map((doc) => {
                    const isBusy = busyId === doc.id;
                    const FormatIcon =
                      doc.format === "XLSX"
                        ? FileSpreadsheet
                        : doc.format === "ZIP"
                        ? FileArchive
                        : FileText;
                    return (
                      <div
                        key={doc.id}
                        className="px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <FormatIcon
                              className={`w-4 h-4 shrink-0 ${
                                doc.format === "XLSX"
                                  ? "text-emerald-700"
                                  : doc.format === "ZIP"
                                  ? "text-slate-700"
                                  : "text-rose-700"
                              }`}
                            />
                            <span className="text-xs sm:text-[13px] font-bold text-wan-ink">
                              {doc.title}
                            </span>
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                                FORMAT_BADGE_CLASS[doc.format]
                              }`}
                            >
                              {doc.format}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-wan-slate leading-snug">
                            {doc.description}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-slate-500 font-medium">Nama file unduhan:</span>
                            <code className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 font-mono text-[10.5px] text-[#0F766E] break-all">
                              {doc.fileName}
                            </code>
                          </div>
                          {doc.disabled && doc.disabledHint && (
                            <div className="text-[10.5px] font-medium text-amber-800">
                              {doc.disabledHint}
                            </div>
                          )}
                        </div>

                        <div className="shrink-0">
                          {doc.previewInNewTab ? (
                            <ActionButton
                              variant={doc.format === "PDF" ? "dark" : "primary"}
                              size="sm"
                              disabled={doc.disabled}
                              icon={<ExternalLink className="w-3.5 h-3.5" />}
                              onClick={() => openPreviewInNewTab(doc.id)}
                              className="w-full md:w-auto"
                            >
                              Buka Pratinjau
                            </ActionButton>
                          ) : (
                            <ActionButton
                              variant="soft"
                              size="sm"
                              loading={isBusy}
                              loadingText="Mengunduh..."
                              disabled={doc.disabled || busyId !== null}
                              icon={<Download className="w-3.5 h-3.5" />}
                              onClick={() => void doc.onDirectDownload?.()}
                              className="w-full md:w-auto"
                            >
                              Unduh {doc.format}
                            </ActionButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
