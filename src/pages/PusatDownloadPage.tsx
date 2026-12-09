import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Download,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderDown,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { api, triggerExcelDownload } from "../api/webApi";
import { A4PreviewCanvas } from "../components/A4DocumentShell";
import { AlertBanner } from "../components/AlertBanner";
import {
  DocumentPreviewModal,
  type DocumentPreviewState,
} from "../components/DocumentPreviewModal";
import { GradebookDocumentBody } from "../components/GradebookPrintView";
import { ActionButton } from "../components/LoadingButton";
import { ActionLoadingBar } from "../components/LoadingScreen";
import { PageHeaderCard } from "../components/PageHeaderCard";
import { RaporCoverBiodataPages } from "../components/RaporCoverBiodataPrint";
import {
  BukuIndukDocumentBody,
  LegerDocumentBody,
  ReportCardDocumentBody,
} from "../components/ReportDocumentViews";
import type {
  AcademicYear,
  BukuIndukRecord,
  ClassGroup,
  ClassRecapRow,
  GradeLevel,
  GradebookData,
  PageId,
  School,
  Student,
  StudentReportCard,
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
import { downloadStaticPublicFile, exportA4SheetsToPdf } from "../utils/pdfExport";

type FormatFilter = "ALL" | "PDF" | "XLSX" | "ARCHIVE";

type PdfRenderJob =
  | {
      kind: "rapor_single";
      title: string;
      fileName: string;
      orientation: "portrait";
      card: StudentReportCard;
    }
  | {
      kind: "rapor_batch";
      title: string;
      fileName: string;
      orientation: "portrait";
      cards: StudentReportCard[];
    }
  | {
      kind: "cover_single";
      title: string;
      fileName: string;
      orientation: "portrait";
      school: School;
      student: Student;
      className: string;
      academicYear?: AcademicYear | null;
    }
  | {
      kind: "cover_batch";
      title: string;
      fileName: string;
      orientation: "portrait";
      school: School;
      students: Student[];
      className: string;
      academicYear?: AcademicYear | null;
    }
  | {
      kind: "leger";
      title: string;
      fileName: string;
      orientation: "landscape";
      activeClass: ClassGroup;
      activeYear?: AcademicYear | null;
      school: School | null;
      session: UserSession;
      subjects: Subject[];
      rows: ClassRecapRow[];
    }
  | {
      kind: "buku_induk";
      title: string;
      fileName: string;
      orientation: "portrait";
      record: BukuIndukRecord;
    }
  | {
      kind: "daftar_nilai";
      title: string;
      fileName: string;
      orientation: "landscape";
      school: School | null;
      activeClass: ClassGroup;
      activeYear?: AcademicYear | null;
      subject: Subject | null;
      gradebook: GradebookData;
    };

interface DownloadDocItem {
  id: string;
  group: "rapor" | "kelas" | "mapel" | "pedoman";
  title: string;
  description: string;
  format: "PDF" | "XLSX" | "ZIP";
  fileName: string;
  disabled?: boolean;
  disabledHint?: string;
  onPreview?: () => Promise<void>;
  onDownload: () => Promise<void>;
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
      "Pratinjau dan unduh file PDF rapor, sampul biodata, dan buku induk dengan nama file sesuai siswa & kelas.",
    icon: FileText,
  },
  {
    key: "kelas",
    title: "Rekapitulasi Kelas & Data Administrasi (Excel & PDF)",
    subtitle:
      "Leger nilai, data siswa, template impor, rekap kehadiran, ekstrakurikuler, dan kokurikuler.",
    icon: Users,
  },
  {
    key: "mapel",
    title: "Dokumen Per Mata Pelajaran (Excel & PDF)",
    subtitle:
      "Buku nilai olah sumatif, daftar nilai A4, template input nilai, dan format TP E-Raport Dapodik.",
    icon: BookOpen,
  },
  {
    key: "pedoman",
    title: "Dokumen Pedoman Resmi & Arsip Pendukung",
    subtitle:
      "Regulasi Capaian Pembelajaran resmi Kemendikdasmen serta ekstensi integrasi E-Raport Dapodik.",
    icon: FileArchive,
  },
];

function renderPdfJobCanvas(job: PdfRenderJob, forceScaleOne: boolean): ReactNode {
  switch (job.kind) {
    case "rapor_single":
      return (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="1cm"
          forceScaleOne={forceScaleOne}
          label={`${job.card.student.full_name} · ${job.card.class_name}`}
        >
          <ReportCardDocumentBody card={job.card} />
        </A4PreviewCanvas>
      );
    case "rapor_batch":
      // Setiap siswa dirender dalam A4PreviewCanvas tersendiri agar otomatis terpaginasi rapi jika >1 halaman
      return (
        <div className="space-y-6">
          {job.cards.map((c) => (
            <A4PreviewCanvas
              key={c.student_enrollment_id}
              orientation="portrait"
              portraitMargin="1cm"
              forceScaleOne={forceScaleOne}
              label={`${c.student.full_name} · ${c.class_name}`}
            >
              <ReportCardDocumentBody card={c} />
            </A4PreviewCanvas>
          ))}
        </div>
      );
    case "cover_single":
      return (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="2.5cm"
          multiPage
          forceScaleOne={forceScaleOne}
          label={`Sampul & Biodata · ${job.student.full_name} (Margin 2,5 cm)`}
        >
          <RaporCoverBiodataPages
            school={job.school}
            academicYear={job.academicYear}
            className={job.className}
            student={job.student}
          />
        </A4PreviewCanvas>
      );
    case "cover_batch":
      return (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="2.5cm"
          multiPage
          forceScaleOne={forceScaleOne}
          label={`Sampul & Biodata Massal · ${job.students.length} Siswa`}
        >
          {job.students.map((stu) => (
            <RaporCoverBiodataPages
              key={stu.id}
              school={job.school}
              academicYear={job.academicYear}
              className={job.className}
              student={stu}
            />
          ))}
        </A4PreviewCanvas>
      );
    case "leger":
      return (
        <A4PreviewCanvas
          orientation="landscape"
          forceScaleOne={forceScaleOne}
          label={`${job.activeClass.name} · ${job.subjects.length} Mapel · ${job.rows.length} Siswa`}
        >
          <LegerDocumentBody
            activeClass={job.activeClass}
            activeYear={job.activeYear}
            school={job.school}
            session={job.session}
            subjects={job.subjects}
            rows={job.rows}
          />
        </A4PreviewCanvas>
      );
    case "buku_induk":
      return (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="1.5cm"
          forceScaleOne={forceScaleOne}
          label={`${job.record.student.full_name} · ${job.record.history.length} Semester`}
        >
          <BukuIndukDocumentBody record={job.record} />
        </A4PreviewCanvas>
      );
    case "daftar_nilai":
      return (
        <A4PreviewCanvas
          orientation="landscape"
          forceScaleOne={forceScaleOne}
          label={`${job.subject?.name ?? "Mapel"} · ${job.activeClass.name} · ${job.gradebook.rows.length} Siswa`}
        >
          <GradebookDocumentBody
            school={job.school}
            activeClass={job.activeClass}
            activeYear={job.activeYear}
            subject={job.subject}
            assessments={job.gradebook.assessments}
            rows={job.gradebook.rows}
            tps={job.gradebook.tps}
            allTps={job.gradebook.tps}
            config={job.gradebook.config}
            includeFormatif={true}
          />
        </A4PreviewCanvas>
      );
  }
}

export function PusatDownloadPage({
  academicYearId,
  activeClass,
  activeYear,
  session,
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
  const [gradeLevels, setGradeLevels] = useState<GradeLevel[]>([]);
  const [schoolProfile, setSchoolProfile] = useState<School | null>(null);

  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [search, setSearch] = useState("");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("ALL");

  const [loadingInit, setLoadingInit] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyMode, setBusyMode] = useState<"preview" | "download" | null>(null);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [previewState, setPreviewState] = useState<DocumentPreviewState | null>(null);
  const [pdfJob, setPdfJob] = useState<PdfRenderJob | null>(null);
  const pdfRenderRef = useRef<HTMLDivElement | null>(null);
  const activePdfPromiseRef = useRef<{
    resolve: (fileName: string) => void;
    reject: (err: Error) => void;
  } | null>(null);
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
      api.listGradeLevels(),
      api.getSchoolProfile().catch(() => null),
    ])
      .then(([classStudents, schoolStudents, subs, grades, school]) => {
        if (seq !== loadSeqRef.current) return;
        setStudents(classStudents);
        setAllStudents(schoolStudents);
        setSubjects(subs);
        setGradeLevels(grades);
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

  useEffect(() => {
    if (!pdfJob || !pdfRenderRef.current) return;
    let cancelled = false;
    const container = pdfRenderRef.current;
    const currentJob = pdfJob;

    exportA4SheetsToPdf(container, {
      fileName: currentJob.fileName,
      orientation: currentJob.orientation,
      onProgress: (cur, total) => {
        if (!cancelled) {
          setProgressLabel(`Menyusun PDF "${currentJob.fileName}" (halaman ${cur}/${total})...`);
        }
      },
    })
      .then((downloadedName) => {
        if (!cancelled) {
          activePdfPromiseRef.current?.resolve(downloadedName);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          activePdfPromiseRef.current?.reject(
            e instanceof Error ? e : new Error(String(e))
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          activePdfPromiseRef.current = null;
          setPdfJob(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdfJob]);

  function runPdfJob(job: PdfRenderJob): Promise<string> {
    return new Promise((resolve, reject) => {
      if (activePdfPromiseRef.current) {
        reject(new Error("Proses penyusunan PDF lain masih berjalan. Mohon tunggu sebentar."));
        return;
      }
      activePdfPromiseRef.current = { resolve, reject };
      setPdfJob(job);
    });
  }

  const studentPool = students.length > 0 ? students : allStudents;
  const selectedStudent =
    studentPool.find((s) => s.id === selectedStudentId) ?? studentPool[0] ?? null;
  const selectedSubject =
    subjects.find((s) => s.id === selectedSubjectId) ?? subjects[0] ?? null;

  async function runBusyAction(
    id: string,
    mode: "preview" | "download",
    label: string,
    fn: () => Promise<string | null | void>
  ) {
    setBusyId(id);
    setBusyMode(mode);
    setProgressLabel(label);
    setErr(null);
    if (mode === "download") setMsg(null);
    try {
      const resultName = await fn();
      if (mode === "download" && resultName) {
        setMsg(`Berkas berhasil diunduh: ${resultName}`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
      setBusyMode(null);
      setProgressLabel(null);
    }
  }

  function openA4Preview(id: string, job: PdfRenderJob) {
    setPreviewState({
      kind: "a4",
      title: job.title,
      fileName: job.fileName,
      content: renderPdfJobCanvas(job, false),
      onDownloadPdf: () =>
        runBusyAction(id, "download", `Menyusun PDF "${job.fileName}"...`, () => runPdfJob(job)),
    });
  }

  function openExcelPreview(id: string, title: string, fileName: string, buffer: ArrayBuffer) {
    setPreviewState({
      kind: "excel",
      title,
      fileName,
      buffer,
      onDownloadExcel: () =>
        runBusyAction(id, "download", `Mengunduh "${fileName}"...`, async () => {
          triggerExcelDownload(buffer, fileName);
          return fileName;
        }),
    });
  }

  const documents: DownloadDocItem[] = useMemo(() => {
    const className = activeClass?.name ?? "Kelas";
    const subjectName = selectedSubject?.name ?? "Mapel";
    const hasClass = Boolean(activeClass && academicYearId);
    const enrolledStudents = students.filter((s) => Boolean(s.enrollment_id));

    const buildRaporSingleJob = async (): Promise<PdfRenderJob> => {
      if (!selectedStudent?.enrollment_id) {
        throw new Error("Pilih siswa pada kelas aktif terlebih dahulu.");
      }
      const card = await api.getStudentReportCard(
        selectedStudent.enrollment_id,
        "AKHIR_SEMESTER"
      );
      return {
        kind: "rapor_single",
        title: `Rapor Semester — ${card.student.full_name}`,
        fileName: buildRaporPdfFileName({
          studentName: card.student.full_name,
          className: card.class_name,
          academicYear: card.academic_year,
        }),
        orientation: "portrait",
        card,
      };
    };

    const buildRaporBatchJob = async (): Promise<PdfRenderJob> => {
      const cards: StudentReportCard[] = [];
      for (let i = 0; i < enrolledStudents.length; i++) {
        setProgressLabel(`Memuat data rapor siswa ${i + 1}/${enrolledStudents.length}...`);
        const c = await api.getStudentReportCard(
          enrolledStudents[i].enrollment_id!,
          "AKHIR_SEMESTER"
        );
        cards.push(c);
      }
      return {
        kind: "rapor_batch",
        title: `Rapor Semester Massal (${cards.length} Siswa · ${className})`,
        fileName: buildRaporPdfFileName({
          className,
          academicYear: activeYear ?? cards[0]?.academic_year,
          isBatch: true,
        }),
        orientation: "portrait",
        cards,
      };
    };

    const buildCoverSingleJob = async (): Promise<PdfRenderJob> => {
      if (!selectedStudent || !schoolProfile) {
        throw new Error("Profil sekolah dan siswa diperlukan untuk sampul rapor.");
      }
      return {
        kind: "cover_single",
        title: `Sampul & Biodata — ${selectedStudent.full_name}`,
        fileName: buildSampulBiodataPdfFileName({
          studentName: selectedStudent.full_name,
          className,
        }),
        orientation: "portrait",
        school: schoolProfile,
        student: selectedStudent,
        className,
        academicYear: activeYear,
      };
    };

    const buildCoverBatchJob = async (): Promise<PdfRenderJob> => {
      if (!schoolProfile || students.length === 0) {
        throw new Error("Profil sekolah dan daftar siswa kelas aktif belum tersedia.");
      }
      return {
        kind: "cover_batch",
        title: `Sampul & Biodata Massal (${students.length} Siswa · ${className})`,
        fileName: buildSampulBiodataPdfFileName({
          className,
          isBatch: true,
        }),
        orientation: "portrait",
        school: schoolProfile,
        students,
        className,
        academicYear: activeYear,
      };
    };

    const buildBukuIndukJob = async (): Promise<PdfRenderJob> => {
      if (!selectedStudent) throw new Error("Pilih siswa terlebih dahulu.");
      const record = await api.getBukuInduk(selectedStudent.id);
      return {
        kind: "buku_induk",
        title: `Buku Induk — ${record.student.full_name}`,
        fileName: buildBukuIndukPdfFileName({
          studentName: record.student.full_name,
          nisn: record.student.nisn || record.student.nis,
        }),
        orientation: "portrait",
        record,
      };
    };

    const buildLegerPdfJob = async (): Promise<PdfRenderJob> => {
      if (!activeClass) throw new Error("Kelas aktif belum diatur.");
      const [rows, subs] = await Promise.all([
        api.getClassRecap(academicYearId, activeClass.id, "AKHIR_SEMESTER"),
        subjects.length > 0 ? Promise.resolve(subjects) : api.listSubjects(),
      ]);
      if (rows.length === 0) {
        throw new Error("Belum ada siswa pada kelas ini untuk dibuat leger PDF.");
      }
      return {
        kind: "leger",
        title: `Leger Nilai Kelas ${activeClass.name}`,
        fileName: buildLegerPdfFileName({
          className: activeClass.name,
          academicYear: activeYear,
        }),
        orientation: "landscape",
        activeClass,
        activeYear,
        school: schoolProfile,
        session,
        subjects: subs,
        rows,
      };
    };

    const buildDaftarNilaiJob = async (): Promise<PdfRenderJob> => {
      if (!activeClass || !selectedSubject) {
        throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
      }
      const gradebook = await api.getGradebookData(
        academicYearId,
        activeClass.id,
        selectedSubject.id,
        activeClass.grade_level_id
      );
      if (gradebook.rows.length === 0) {
        throw new Error("Belum ada peserta didik pada kelas ini untuk daftar nilai.");
      }
      return {
        kind: "daftar_nilai",
        title: `Daftar Nilai Sumatif — ${selectedSubject.name}`,
        fileName: buildDaftarNilaiPdfFileName({
          subjectName: selectedSubject.name,
          className: activeClass.name,
          academicYear: activeYear,
        }),
        orientation: "landscape",
        school: schoolProfile,
        activeClass,
        activeYear,
        subject: selectedSubject,
        gradebook,
      };
    };

    return [
      // GRUP 1: RAPOR & KESISWAAN (PDF)
      {
        id: "pdf_rapor_single",
        group: "rapor",
        title: "Rapor Semester (Siswa Terpilih)",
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
        onPreview: () =>
          runBusyAction("pdf_rapor_single", "preview", "Menyiapkan pratinjau rapor...", async () => {
            openA4Preview("pdf_rapor_single", await buildRaporSingleJob());
          }),
        onDownload: () =>
          runBusyAction("pdf_rapor_single", "download", "Memuat data rapor siswa...", async () =>
            runPdfJob(await buildRaporSingleJob())
          ),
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
        onPreview: () =>
          runBusyAction(
            "pdf_rapor_batch",
            "preview",
            `Menyiapkan pratinjau ${enrolledStudents.length} rapor...`,
            async () => {
              openA4Preview("pdf_rapor_batch", await buildRaporBatchJob());
            }
          ),
        onDownload: () =>
          runBusyAction(
            "pdf_rapor_batch",
            "download",
            `Memuat rapor ${enrolledStudents.length} siswa...`,
            async () => runPdfJob(await buildRaporBatchJob())
          ),
      },
      {
        id: "pdf_cover_single",
        group: "rapor",
        title: "Sampul & Biodata Rapor (Siswa Terpilih)",
        description:
          "3 halaman A4 (Sampul Depan, Identitas Sekolah, dan Biodata Peserta Didik) margin 2,5 cm.",
        format: "PDF",
        fileName: buildSampulBiodataPdfFileName({
          studentName: selectedStudent?.full_name ?? "Siswa",
          className,
        }),
        disabled: !hasClass || !selectedStudent || !schoolProfile,
        disabledHint: "Lengkapi profil sekolah dan data siswa terlebih dahulu",
        onPreview: () =>
          runBusyAction(
            "pdf_cover_single",
            "preview",
            "Menyiapkan pratinjau sampul...",
            async () => {
              openA4Preview("pdf_cover_single", await buildCoverSingleJob());
            }
          ),
        onDownload: () =>
          runBusyAction(
            "pdf_cover_single",
            "download",
            "Menyiapkan Sampul & Biodata PDF...",
            async () => runPdfJob(await buildCoverSingleJob())
          ),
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
        onPreview: () =>
          runBusyAction(
            "pdf_cover_batch",
            "preview",
            `Menyiapkan pratinjau sampul ${students.length} siswa...`,
            async () => {
              openA4Preview("pdf_cover_batch", await buildCoverBatchJob());
            }
          ),
        onDownload: () =>
          runBusyAction(
            "pdf_cover_batch",
            "download",
            `Menyiapkan sampul ${students.length} siswa...`,
            async () => runPdfJob(await buildCoverBatchJob())
          ),
      },
      {
        id: "pdf_buku_induk",
        group: "rapor",
        title: "Buku Induk Peserta Didik (Siswa Terpilih)",
        description: "Rekam jejak biodata tetap serta riwayat nilai lintas semester siswa.",
        format: "PDF",
        fileName: buildBukuIndukPdfFileName({
          studentName: selectedStudent?.full_name ?? "Siswa",
          nisn: selectedStudent?.nisn || selectedStudent?.nis,
        }),
        disabled: !selectedStudent,
        disabledHint: "Belum ada siswa terdaftar di sekolah",
        onPreview: () =>
          runBusyAction(
            "pdf_buku_induk",
            "preview",
            "Menyiapkan pratinjau Buku Induk...",
            async () => {
              openA4Preview("pdf_buku_induk", await buildBukuIndukJob());
            }
          ),
        onDownload: () =>
          runBusyAction(
            "pdf_buku_induk",
            "download",
            "Memuat data Buku Induk siswa...",
            async () => runPdfJob(await buildBukuIndukJob())
          ),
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
        onPreview: () =>
          runBusyAction("pdf_leger", "preview", "Menyiapkan pratinjau Leger A4...", async () => {
            openA4Preview("pdf_leger", await buildLegerPdfJob());
          }),
        onDownload: () =>
          runBusyAction("pdf_leger", "download", "Memuat rekap nilai leger kelas...", async () =>
            runPdfJob(await buildLegerPdfJob())
          ),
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
        onPreview: () =>
          runBusyAction("xlsx_leger", "preview", "Menyiapkan pratinjau Excel Leger...", async () => {
            if (!activeClass) throw new Error("Kelas aktif belum diatur.");
            const { fileName, buffer } = await api.buildClassRecapExcelBuffer(
              academicYearId,
              activeClass.id,
              activeClass.name
            );
            openExcelPreview("xlsx_leger", "Leger / Rekap Nilai Kelas", fileName, buffer);
          }),
        onDownload: () =>
          runBusyAction("xlsx_leger", "download", "Menyusun file Excel leger kelas...", async () => {
            if (!activeClass) throw new Error("Kelas aktif belum diatur.");
            return api.exportClassRecapExcel(academicYearId, activeClass.id, activeClass.name);
          }),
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
        onPreview: () =>
          runBusyAction(
            "xlsx_data_siswa",
            "preview",
            "Menyiapkan pratinjau Excel Data Siswa...",
            async () => {
              if (!activeClass) throw new Error("Kelas aktif belum diatur.");
              const { fileName, buffer } = await api.buildStudentsDataExcelBuffer(
                academicYearId,
                activeClass.id,
                activeClass.name
              );
              openExcelPreview("xlsx_data_siswa", "Data Lengkap Peserta Didik", fileName, buffer);
            }
          ),
        onDownload: () =>
          runBusyAction("xlsx_data_siswa", "download", "Menyusun Excel data siswa...", async () => {
            if (!activeClass) throw new Error("Kelas aktif belum diatur.");
            return api.exportStudentsDataExcel(academicYearId, activeClass.id, activeClass.name);
          }),
      },
      {
        id: "xlsx_template_siswa",
        group: "kelas",
        title: "Template Kosong Impor Data Siswa SD",
        description: "Template standar dengan panduan pengisian & format teks NIS/NISN/NIK.",
        format: "XLSX",
        fileName: buildTemplateSiswaExcelFileName(),
        onPreview: () =>
          runBusyAction(
            "xlsx_template_siswa",
            "preview",
            "Menyiapkan pratinjau Template Siswa...",
            async () => {
              const { fileName, buffer } = await api.buildStudentsTemplateExcelBuffer();
              openExcelPreview(
                "xlsx_template_siswa",
                "Template Kosong Impor Data Siswa SD",
                fileName,
                buffer
              );
            }
          ),
        onDownload: () =>
          runBusyAction(
            "xlsx_template_siswa",
            "download",
            "Membuat template Excel siswa...",
            () => api.exportStudentsTemplateExcel()
          ),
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
        onPreview: () =>
          runBusyAction(
            "xlsx_kehadiran",
            "preview",
            "Menyiapkan pratinjau Excel Kehadiran...",
            async () => {
              if (!activeClass) throw new Error("Kelas aktif belum diatur.");
              const { fileName, buffer } = await api.buildAttendanceExcelBuffer(
                academicYearId,
                activeClass.id
              );
              openExcelPreview(
                "xlsx_kehadiran",
                "Rekap Kehadiran & Catatan Wali Kelas",
                fileName,
                buffer
              );
            }
          ),
        onDownload: () =>
          runBusyAction(
            "xlsx_kehadiran",
            "download",
            "Menyusun Excel kehadiran & catatan...",
            () => {
              if (!activeClass) throw new Error("Kelas aktif belum diatur.");
              return api.exportAttendanceExcel(academicYearId, activeClass.id);
            }
          ),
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
        onPreview: () =>
          runBusyAction(
            "xlsx_ekskul",
            "preview",
            "Menyiapkan pratinjau Excel Ekstrakurikuler...",
            async () => {
              if (!activeClass) throw new Error("Kelas aktif belum diatur.");
              const { fileName, buffer } = await api.buildExtracurricularExcelBuffer(
                academicYearId,
                activeClass.id
              );
              openExcelPreview(
                "xlsx_ekskul",
                "Rekap Nilai Ekstrakurikuler Kelas",
                fileName,
                buffer
              );
            }
          ),
        onDownload: () =>
          runBusyAction("xlsx_ekskul", "download", "Menyusun Excel ekstrakurikuler...", () => {
            if (!activeClass) throw new Error("Kelas aktif belum diatur.");
            return api.exportExtracurricularExcel(academicYearId, activeClass.id);
          }),
      },
      {
        id: "xlsx_kokurikuler",
        group: "kelas",
        title: "Rekap Kokurikuler SD (8 Dimensi Profil Lulusan)",
        description:
          "Rekap rubrik MB/SB/BSH/SAB serta catatan perkembangan proyek kokurikuler kelas.",
        format: "XLSX",
        fileName: buildRekapKokurikulerExcelFileName({
          className,
          academicYear: activeYear,
        }),
        disabled: !hasClass || students.length === 0,
        disabledHint: "Memerlukan kelas aktif dan data siswa",
        onPreview: () =>
          runBusyAction(
            "xlsx_kokurikuler",
            "preview",
            "Menyiapkan pratinjau Excel Kokurikuler...",
            async () => {
              if (!activeClass) throw new Error("Kelas aktif belum diatur.");
              const { fileName, buffer } = await api.buildKokurikulerExcelBuffer(
                academicYearId,
                activeClass.id,
                activeClass.grade_level_id
              );
              openExcelPreview(
                "xlsx_kokurikuler",
                "Rekap Kokurikuler SD (8 Dimensi)",
                fileName,
                buffer
              );
            }
          ),
        onDownload: () =>
          runBusyAction("xlsx_kokurikuler", "download", "Menyusun Excel kokurikuler...", () => {
            if (!activeClass) throw new Error("Kelas aktif belum diatur.");
            return api.exportKokurikulerExcel(
              academicYearId,
              activeClass.id,
              activeClass.grade_level_id
            );
          }),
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
        onPreview: () =>
          runBusyAction(
            "pdf_daftar_nilai_mapel",
            "preview",
            `Menyiapkan pratinjau daftar nilai ${subjectName}...`,
            async () => {
              openA4Preview("pdf_daftar_nilai_mapel", await buildDaftarNilaiJob());
            }
          ),
        onDownload: () =>
          runBusyAction(
            "pdf_daftar_nilai_mapel",
            "download",
            `Memuat daftar nilai ${subjectName}...`,
            async () => runPdfJob(await buildDaftarNilaiJob())
          ),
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
        onPreview: () =>
          runBusyAction(
            "xlsx_buku_nilai",
            "preview",
            `Menyiapkan pratinjau Buku Nilai ${subjectName}...`,
            async () => {
              if (!activeClass || !selectedSubject) {
                throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
              }
              const { fileName, buffer } = await api.buildGradebookExcelBuffer(
                academicYearId,
                activeClass.id,
                selectedSubject.id,
                activeClass.grade_level_id,
                true
              );
              openExcelPreview(
                "xlsx_buku_nilai",
                `Buku Nilai Sumatif — ${selectedSubject.name}`,
                fileName,
                buffer
              );
            }
          ),
        onDownload: () =>
          runBusyAction(
            "xlsx_buku_nilai",
            "download",
            `Menyusun Excel Buku Nilai ${subjectName}...`,
            () => {
              if (!activeClass || !selectedSubject) {
                throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
              }
              return api.exportGradebookExcel(
                academicYearId,
                activeClass.id,
                selectedSubject.id,
                activeClass.grade_level_id,
                true
              );
            }
          ),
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
        onPreview: () =>
          runBusyAction(
            "xlsx_template_nilai",
            "preview",
            `Menyiapkan pratinjau Template Nilai ${subjectName}...`,
            async () => {
              if (!activeClass || !selectedSubject) {
                throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
              }
              const { fileName, buffer } = await api.buildGradesExcelBuffer(
                academicYearId,
                activeClass.id,
                selectedSubject.id,
                "AKHIR_SEMESTER"
              );
              openExcelPreview(
                "xlsx_template_nilai",
                `Template Input Nilai — ${selectedSubject.name}`,
                fileName,
                buffer
              );
            }
          ),
        onDownload: () =>
          runBusyAction(
            "xlsx_template_nilai",
            "download",
            `Menyusun Template Nilai ${subjectName}...`,
            () => {
              if (!activeClass || !selectedSubject) {
                throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
              }
              return api.exportGradesExcel(
                academicYearId,
                activeClass.id,
                selectedSubject.id,
                "AKHIR_SEMESTER"
              );
            }
          ),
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
        onPreview: () =>
          runBusyAction(
            "xlsx_tp_dapodik",
            "preview",
            `Menyiapkan pratinjau format TP ${subjectName}...`,
            async () => {
              if (!activeClass || !selectedSubject) {
                throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
              }
              const grade = gradeLevels.find((g) => g.id === activeClass.grade_level_id);
              if (!grade) throw new Error("Tingkat kelas tidak ditemukan.");
              const tps = await api.listTujuanPembelajaran(
                academicYearId,
                selectedSubject.id,
                activeClass.grade_level_id
              );
              if (tps.length === 0) {
                throw new Error(
                  `Belum ada Tujuan Pembelajaran untuk ${selectedSubject.name} kelas ${activeClass.name}.`
                );
              }
              const res = await api.buildEraporTpExcelBuffer({
                subject: selectedSubject,
                tps,
                activeGrade: grade,
                className: activeClass.name,
              });
              openExcelPreview(
                "xlsx_tp_dapodik",
                `Format TP Dapodik — ${selectedSubject.name}`,
                res.fileName,
                res.buffer
              );
            }
          ),
        onDownload: () =>
          runBusyAction(
            "xlsx_tp_dapodik",
            "download",
            `Menyusun format TP Dapodik ${subjectName}...`,
            async () => {
              if (!activeClass || !selectedSubject) {
                throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
              }
              const grade = gradeLevels.find((g) => g.id === activeClass.grade_level_id);
              if (!grade) throw new Error("Tingkat kelas tidak ditemukan.");
              const tps = await api.listTujuanPembelajaran(
                academicYearId,
                selectedSubject.id,
                activeClass.grade_level_id
              );
              if (tps.length === 0) {
                throw new Error(
                  `Belum ada Tujuan Pembelajaran untuk ${selectedSubject.name} kelas ${activeClass.name}.`
                );
              }
              const res = await api.downloadEraporTpExcel({
                subject: selectedSubject,
                tps,
                activeGrade: grade,
                className: activeClass.name,
              });
              return res.fileName;
            }
          ),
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
        onPreview: async () => {
          const url = `${import.meta.env.BASE_URL}dokumen/CP_Nomor_020_Tahun_2026.pdf`;
          setPreviewState({
            kind: "static_pdf",
            title: "Keputusan BSKAP CP Nomor 020 Tahun 2026",
            fileName: "CP_Nomor_020_Tahun_2026.pdf",
            publicUrl: url,
            onDownloadPdf: () =>
              runBusyAction(
                "pedoman_cp_020_2026",
                "download",
                "Mengunduh CP Nomor 020 Tahun 2026 (PDF)...",
                () => downloadStaticPublicFile(url, "CP_Nomor_020_Tahun_2026.pdf")
              ),
          });
        },
        onDownload: () =>
          runBusyAction(
            "pedoman_cp_020_2026",
            "download",
            "Mengunduh CP Nomor 020 Tahun 2026 (PDF)...",
            () =>
              downloadStaticPublicFile(
                `${import.meta.env.BASE_URL}dokumen/CP_Nomor_020_Tahun_2026.pdf`,
                "CP_Nomor_020_Tahun_2026.pdf"
              )
          ),
      },
      {
        id: "pedoman_cp_046_2025",
        group: "pedoman",
        title: "Keputusan BSKAP CP Nomor 046 Tahun 2025",
        description:
          "Dokumen resmi PDF Capaian Pembelajaran PAUD, SD, SMP, SMA pada Kurikulum Merdeka.",
        format: "PDF",
        fileName: "CP_Nomor_046_Tahun_2025.pdf",
        onPreview: async () => {
          const url = `${import.meta.env.BASE_URL}dokumen/CP_Nomor_046_Tahun_2025.pdf`;
          setPreviewState({
            kind: "static_pdf",
            title: "Keputusan BSKAP CP Nomor 046 Tahun 2025",
            fileName: "CP_Nomor_046_Tahun_2025.pdf",
            publicUrl: url,
            onDownloadPdf: () =>
              runBusyAction(
                "pedoman_cp_046_2025",
                "download",
                "Mengunduh CP Nomor 046 Tahun 2025 (PDF)...",
                () => downloadStaticPublicFile(url, "CP_Nomor_046_Tahun_2025.pdf")
              ),
          });
        },
        onDownload: () =>
          runBusyAction(
            "pedoman_cp_046_2025",
            "download",
            "Mengunduh CP Nomor 046 Tahun 2025 (PDF)...",
            () =>
              downloadStaticPublicFile(
                `${import.meta.env.BASE_URL}dokumen/CP_Nomor_046_Tahun_2025.pdf`,
                "CP_Nomor_046_Tahun_2025.pdf"
              )
          ),
      },
      {
        id: "archive_ext_bridge",
        group: "pedoman",
        title: "Ekstensi Chrome Bridge E-Raport Dapodik",
        description:
          "Paket ekstensi ZIP untuk sinkronisasi langsung 2-tab antara aplikasi ini dan E-Raport Dapodik.",
        format: "ZIP",
        fileName: "wandrone-erapor-bridge.zip",
        onDownload: () =>
          runBusyAction(
            "archive_ext_bridge",
            "download",
            "Mengunduh paket ekstensi ZIP...",
            () => downloadStaticPublicFile(EXTENSION_DOWNLOAD_URL, "wandrone-erapor-bridge.zip")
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
    subjects,
    gradeLevels,
    session,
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
      <div className="no-print space-y-4">
        <PageHeaderCard
          title="Pusat Download Dokumen"
          subtitle="Pratinjau dan unduh dokumen penting Excel (.xlsx) serta PDF (.pdf) dalam satu tempat dengan nama file otomatis sesuai dokumen."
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
              Buka Ekspor E-Raport Dapodik
            </ActionButton>
          }
        />

        {!activeClass && !loadingInit && (
          <div className="rounded-lg bg-amber-100 border border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 font-medium">
            <span>
              Kelas aktif belum diatur. Dokumen Pedoman PDF &amp; Template Kosong tetap dapat
              diunduh, sedangkan dokumen nilai/rapor kelas memerlukan Kelas Aktif.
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
          label={
            progressLabel ||
            (loadingInit ? "Menyiapkan daftar dokumen unduhan..." : "Memproses dokumen...")
          }
        />

        {msg && <AlertBanner tone="success" message={msg} onClose={() => setMsg(null)} />}
        {err && <AlertBanner tone="error" message={err} onClose={() => setErr(null)} />}

        {/* Panel Filter & Konteks Dokumen */}
        <div className="bg-white rounded-xl border border-wan-line shadow-sm p-3.5 space-y-3">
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 border-t border-slate-100">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-700">
                Siswa Target (untuk Rapor, Sampul &amp; Buku Induk)
              </span>
              <select
                value={selectedStudent?.id ?? ""}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                disabled={studentPool.length === 0}
                className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink disabled:bg-slate-100"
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

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-700">
                Mata Pelajaran Target (untuk Buku Nilai, Daftar Nilai &amp; TP)
              </span>
              <select
                value={selectedSubject?.id ?? ""}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                disabled={subjects.length === 0}
                className="w-full h-9 rounded-lg border border-wan-line bg-white px-2.5 text-xs font-semibold text-wan-ink disabled:bg-slate-100"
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
                  <div className="px-4 py-3 bg-slate-50 border-b border-wan-line flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#0A0E16] text-[#2DD4BF] flex items-center justify-center shrink-0 mt-0.5">
                      <GrpIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-wan-ink">{grp.title}</h3>
                      <p className="text-[11px] text-wan-slate">{grp.subtitle}</p>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {items.map((doc) => {
                      const isPreviewBusy = busyId === doc.id && busyMode === "preview";
                      const isDownloadBusy = busyId === doc.id && busyMode === "download";
                      const anyBusy = busyId !== null;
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

                          <div className="flex items-center gap-2 shrink-0">
                            {doc.onPreview && (
                              <ActionButton
                                variant="soft"
                                size="sm"
                                loading={isPreviewBusy}
                                loadingText="Memuat..."
                                disabled={doc.disabled || anyBusy}
                                icon={<Eye className="w-3.5 h-3.5 text-[#0F766E]" />}
                                onClick={() => void doc.onPreview?.()}
                                className="flex-1 md:flex-none"
                              >
                                Pratinjau
                              </ActionButton>
                            )}
                            <ActionButton
                              variant={doc.format === "PDF" ? "dark" : "primary"}
                              size="sm"
                              loading={isDownloadBusy}
                              loadingText="Menyiapkan..."
                              disabled={doc.disabled || anyBusy}
                              icon={<Download className="w-3.5 h-3.5" />}
                              onClick={() => void doc.onDownload()}
                              className="flex-1 md:flex-none"
                            >
                              Unduh {doc.format}
                            </ActionButton>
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

      {/* Modal Pratinjau Dokumen (A4 PDF / Static PDF / Excel Table) */}
      <DocumentPreviewModal
        preview={previewState}
        busyDownload={busyMode === "download"}
        onClose={() => setPreviewState(null)}
      />

      {/* Renderer Tersembunyi (Offscreen) untuk Generasi PDF A4 1:1 */}
      {pdfJob && (
        <div
          ref={pdfRenderRef}
          data-pdf-root="true"
          aria-hidden="true"
          className="no-print fixed -left-[16000px] top-0 w-[1300px] pointer-events-none select-none bg-white z-[-1]"
        >
          {renderPdfJobCanvas(pdfJob, true)}
        </div>
      )}
    </div>
  );
}
