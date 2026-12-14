import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, triggerExcelDownload } from "../api/webApi";
import { A4PreviewCanvas } from "../components/A4DocumentShell";
import {
  DocumentPreviewModal,
  type DocumentPreviewState,
} from "../components/DocumentPreviewModal";
import { GradebookDocumentBody } from "../components/GradebookPrintView";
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
  School,
  Student,
  StudentReportCard,
  Subject,
  UserSession,
} from "../types";
import {
  buildBukuIndukPdfFileName,
  buildDaftarNilaiPdfFileName,
  buildLegerPdfFileName,
  buildRaporPdfFileName,
  buildSampulBiodataPdfFileName,
} from "../utils/downloadFilename";
import { triggerBlobDownload } from "../utils/eraporZipExport";
import { downloadStaticPublicFile, generateA4SheetsPdfBlob, type PaperSize } from "../utils/pdfExport";

export type PdfRenderJob =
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

export function renderPdfJobCanvas(
  job: PdfRenderJob,
  forceScaleOne: boolean,
  paperSize: PaperSize = "A4",
  onPaperSizeChange?: (size: PaperSize) => void
): ReactNode {
  switch (job.kind) {
    case "rapor_single":
      return (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="1.5cm"
          multiPage
          forceScaleOne={forceScaleOne}
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
          label={`${job.card.student.full_name} · ${job.card.class_name} (2 Hal. · Margin 1,5 cm)`}
        >
          <ReportCardDocumentBody card={job.card} />
        </A4PreviewCanvas>
      );
    case "rapor_batch":
      return (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="1.5cm"
          multiPage
          forceScaleOne={forceScaleOne}
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
          label={`Cetak Massal ${job.cards.length} Siswa (${job.cards.length * 2} Hal. · Margin 1,5 cm)`}
        >
          {job.cards.map((c) => (
            <ReportCardDocumentBody key={c.student_enrollment_id} card={c} />
          ))}
        </A4PreviewCanvas>
      );
    case "cover_single":
      return (
        <A4PreviewCanvas
          orientation="portrait"
          portraitMargin="2.5cm"
          multiPage
          forceScaleOne={forceScaleOne}
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
          label={`Sampul, Data Sekolah & Biodata · ${job.student.full_name} (5 Hal. · Margin 2,5 cm)`}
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
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
          label={`Sampul, Data Sekolah & Biodata Massal · ${job.students.length} Siswa (${job.students.length * 5} Hal.)`}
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
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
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
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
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
          paperSize={paperSize}
          onPaperSizeChange={onPaperSizeChange}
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

const STUDENT_SCOPED_DOCS = new Set([
  "pdf_rapor_single",
  "pdf_cover_single",
  "pdf_buku_induk",
]);

const SUBJECT_SCOPED_DOCS = new Set([
  "pdf_daftar_nilai_mapel",
  "xlsx_buku_nilai",
  "xlsx_template_nilai",
  "xlsx_tp_dapodik",
]);

const YEAR_SCOPED_DOCS = new Set([
  "pdf_rapor_single",
  "pdf_rapor_batch",
  "pdf_cover_single",
  "pdf_cover_batch",
  "pdf_leger",
  "xlsx_leger",
  "xlsx_data_siswa",
  "xlsx_kehadiran",
  "xlsx_ekskul",
  "xlsx_kokurikuler",
  "pdf_daftar_nilai_mapel",
  "xlsx_buku_nilai",
  "xlsx_template_nilai",
  "xlsx_tp_dapodik",
]);

export function StandalonePreviewPage({
  session,
  initialDocId,
  initialYearId,
  initialClassId,
  initialStudentId,
  initialSubjectId,
  initialPaperSize = "A4",
}: {
  session: UserSession;
  initialDocId: string;
  initialYearId?: string;
  initialClassId?: string;
  initialStudentId?: string;
  initialSubjectId?: string;
  initialPaperSize?: PaperSize;
}) {
  const [docId] = useState(initialDocId);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [yearId, setYearId] = useState(initialYearId || "");
  const [activeClass, setActiveClass] = useState<ClassGroup | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [gradeLevels, setGradeLevels] = useState<GradeLevel[]>([]);
  const [schoolProfile, setSchoolProfile] = useState<School | null>(null);

  const [studentId, setStudentId] = useState(initialStudentId || "");
  const [subjectId, setSubjectId] = useState(initialSubjectId || "");
  const [paperSize, setPaperSize] = useState<PaperSize>(initialPaperSize);

  const [contextReady, setContextReady] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [loadingLabel, setLoadingLabel] = useState("Memuat data dokumen...");
  const [downloading, setDownloading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<DocumentPreviewState | null>(null);

  const [pdfJob, setPdfJob] = useState<PdfRenderJob | null>(null);
  const pdfRenderRef = useRef<HTMLDivElement | null>(null);
  const activePdfPromiseRef = useRef<{
    resolve: (res: { fileName: string; blob: Blob; pageCount: number }) => void;
    reject: (err: Error) => void;
  } | null>(null);
  const ctxSeqRef = useRef(0);
  const buildSeqRef = useRef(0);

  // Muat konteks tahun ajaran, kelas, siswa, mapel, sekolah
  useEffect(() => {
    const seq = ++ctxSeqRef.current;
    setContextReady(false);
    setErr(null);

    api
      .listAcademicYears()
      .then(async (years) => {
        if (seq !== ctxSeqRef.current) return;
        setAcademicYears(years);
        const chosenYearId =
          yearId && years.some((y) => y.id === yearId)
            ? yearId
            : years.find((y) => y.is_active)?.id ?? years[0]?.id ?? "";
        if (chosenYearId !== yearId) {
          setYearId(chosenYearId);
        }

        const [classes, ensuredClass, schoolStudents, subs, grades, school] = await Promise.all([
          chosenYearId ? api.listClassGroups(chosenYearId) : Promise.resolve([]),
          chosenYearId ? api.ensureActiveClass(chosenYearId).catch(() => null) : Promise.resolve(null),
          api.listAllSchoolStudents().catch(() => []),
          api.listSubjects(),
          api.listGradeLevels(),
          api.getSchoolProfile().catch(() => null),
        ]);
        if (seq !== ctxSeqRef.current) return;

        const chosenClass =
          (initialClassId ? classes.find((c) => c.id === initialClassId) : undefined) ??
          ensuredClass ??
          classes[0] ??
          null;

        const classStudents =
          chosenYearId && chosenClass?.id
            ? await api.listStudents(chosenYearId, chosenClass.id)
            : [];
        if (seq !== ctxSeqRef.current) return;

        setActiveClass(chosenClass);
        setStudents(classStudents);
        setAllStudents(schoolStudents);
        setSubjects(subs);
        setGradeLevels(grades);
        setSchoolProfile(school);

        const pool = classStudents.length > 0 ? classStudents : schoolStudents;
        setStudentId((prev) => (pool.some((s) => s.id === prev) ? prev : pool[0]?.id ?? ""));
        setSubjectId((prev) => (subs.some((s) => s.id === prev) ? prev : subs[0]?.id ?? ""));
        setContextReady(true);
      })
      .catch((e) => {
        if (seq === ctxSeqRef.current) {
          setErr(e instanceof Error ? e.message : String(e));
          setLoadingPreview(false);
        }
      });
  }, [yearId]);

  // Sinkronkan URL tab pratinjau agar tetap akurat saat di-refresh
  useEffect(() => {
    if (!contextReady) return;
    const params = new URLSearchParams({
      preview_doc: docId,
      yearId: yearId || "",
      classId: activeClass?.id || "",
      studentId: studentId || "",
      subjectId: subjectId || "",
      paperSize,
    });
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  }, [contextReady, docId, yearId, activeClass?.id, studentId, subjectId, paperSize]);

  useEffect(() => {
    if (!pdfJob || !pdfRenderRef.current) return;
    let cancelled = false;
    const container = pdfRenderRef.current;
    const currentJob = pdfJob;

    generateA4SheetsPdfBlob(container, {
      fileName: currentJob.fileName,
      orientation: currentJob.orientation,
      paperSize,
      onProgress: (cur, total) => {
        if (!cancelled) {
          setLoadingLabel(
            `Menyiapkan pratinjau PDF "${currentJob.fileName}" (halaman ${cur}/${total})...`
          );
        }
      },
    })
      .then((res) => {
        if (!cancelled) activePdfPromiseRef.current?.resolve(res);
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

  function buildPdfBlobForJob(
    job: PdfRenderJob
  ): Promise<{ fileName: string; blob: Blob; pageCount: number }> {
    return new Promise((resolve, reject) => {
      activePdfPromiseRef.current = { resolve, reject };
      setPdfJob(job);
    });
  }

  // Bangun pratinjau setiap kali konteks atau pilihan dropdown berubah
  useEffect(() => {
    if (!contextReady) return;
    const seq = ++buildSeqRef.current;
    const activeYear = academicYears.find((y) => y.id === yearId) ?? null;
    const studentPool = students.length > 0 ? students : allStudents;
    const selectedStudent = studentPool.find((s) => s.id === studentId) ?? studentPool[0] ?? null;
    const selectedSubject = subjects.find((s) => s.id === subjectId) ?? subjects[0] ?? null;

    async function loadDocumentPreview() {
      setLoadingPreview(true);
      setErr(null);
      setLoadingLabel("Menyiapkan pratinjau berkas...");

      const makePdfPreview = async (job: PdfRenderJob): Promise<DocumentPreviewState> => {
        const { fileName, blob, pageCount } = await buildPdfBlobForJob(job);
        return {
          kind: "generated_pdf",
          title: job.title,
          fileName,
          blob,
          pageCount,
          fallbackA4Content: renderPdfJobCanvas(job, false, paperSize, setPaperSize),
          onDownloadPdf: async () => {
            setDownloading(true);
            try {
              triggerBlobDownload(blob, fileName);
            } finally {
              setDownloading(false);
            }
          },
        };
      };

      const makeExcelPreview = (
        title: string,
        fileName: string,
        buffer: ArrayBuffer
      ): DocumentPreviewState => ({
        kind: "excel",
        title,
        fileName,
        buffer,
        onDownloadExcel: async () => {
          setDownloading(true);
          try {
            triggerExcelDownload(buffer, fileName);
          } finally {
            setDownloading(false);
          }
        },
      });

      let nextPreview: DocumentPreviewState;

      switch (docId) {
        case "pdf_rapor_single": {
          if (!selectedStudent?.enrollment_id) {
            throw new Error("Pilih siswa pada kelas aktif terlebih dahulu.");
          }
          const card = await api.getStudentReportCard(
            selectedStudent.enrollment_id,
            "AKHIR_SEMESTER"
          );
          nextPreview = await makePdfPreview({
            kind: "rapor_single",
            title: `Rapor Semester — ${card.student.full_name}`,
            fileName: buildRaporPdfFileName({
              studentName: card.student.full_name,
              className: card.class_name,
              academicYear: card.academic_year,
            }),
            orientation: "portrait",
            card,
          });
          break;
        }
        case "pdf_rapor_batch": {
          const enrolled = students.filter((s) => Boolean(s.enrollment_id));
          if (!activeClass || enrolled.length === 0) {
            throw new Error("Belum ada siswa terdaftar pada kelas aktif.");
          }
          const cards: StudentReportCard[] = [];
          for (let i = 0; i < enrolled.length; i++) {
            if (seq !== buildSeqRef.current) return;
            setLoadingLabel(`Memuat data rapor siswa ${i + 1}/${enrolled.length}...`);
            cards.push(
              await api.getStudentReportCard(enrolled[i].enrollment_id!, "AKHIR_SEMESTER")
            );
          }
          nextPreview = await makePdfPreview({
            kind: "rapor_batch",
            title: `Rapor Semester Massal (${cards.length} Siswa · ${activeClass.name})`,
            fileName: buildRaporPdfFileName({
              className: activeClass.name,
              academicYear: activeYear ?? cards[0]?.academic_year,
              isBatch: true,
            }),
            orientation: "portrait",
            cards,
          });
          break;
        }
        case "pdf_cover_single": {
          if (!activeClass || !selectedStudent || !schoolProfile) {
            throw new Error("Profil sekolah, kelas aktif, dan siswa diperlukan.");
          }
          nextPreview = await makePdfPreview({
            kind: "cover_single",
            title: `Sampul & Biodata — ${selectedStudent.full_name}`,
            fileName: buildSampulBiodataPdfFileName({
              studentName: selectedStudent.full_name,
              className: activeClass.name,
            }),
            orientation: "portrait",
            school: schoolProfile,
            student: selectedStudent,
            className: activeClass.name,
            academicYear: activeYear,
          });
          break;
        }
        case "pdf_cover_batch": {
          if (!activeClass || !schoolProfile || students.length === 0) {
            throw new Error("Profil sekolah dan daftar siswa kelas aktif belum tersedia.");
          }
          nextPreview = await makePdfPreview({
            kind: "cover_batch",
            title: `Sampul & Biodata Massal (${students.length} Siswa · ${activeClass.name})`,
            fileName: buildSampulBiodataPdfFileName({
              className: activeClass.name,
              isBatch: true,
            }),
            orientation: "portrait",
            school: schoolProfile,
            students,
            className: activeClass.name,
            academicYear: activeYear,
          });
          break;
        }
        case "pdf_buku_induk": {
          if (!selectedStudent) throw new Error("Belum ada siswa terdaftar di sekolah.");
          const record = await api.getBukuInduk(selectedStudent.id);
          nextPreview = await makePdfPreview({
            kind: "buku_induk",
            title: `Buku Induk — ${record.student.full_name}`,
            fileName: buildBukuIndukPdfFileName({
              studentName: record.student.full_name,
              nisn: record.student.nisn || record.student.nis,
            }),
            orientation: "portrait",
            record,
          });
          break;
        }
        case "pdf_leger": {
          if (!activeClass || !yearId) throw new Error("Kelas aktif belum diatur.");
          const rows = await api.getClassRecap(yearId, activeClass.id, "AKHIR_SEMESTER");
          if (rows.length === 0) throw new Error("Belum ada siswa pada kelas ini.");
          nextPreview = await makePdfPreview({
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
            subjects,
            rows,
          });
          break;
        }
        case "pdf_daftar_nilai_mapel": {
          if (!activeClass || !yearId || !selectedSubject) {
            throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
          }
          const gradebook = await api.getGradebookData(
            yearId,
            activeClass.id,
            selectedSubject.id,
            activeClass.grade_level_id
          );
          if (gradebook.rows.length === 0) {
            throw new Error("Belum ada peserta didik pada kelas ini untuk daftar nilai.");
          }
          nextPreview = await makePdfPreview({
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
          });
          break;
        }
        case "xlsx_leger": {
          if (!activeClass || !yearId) throw new Error("Kelas aktif belum diatur.");
          const { fileName, buffer } = await api.buildClassRecapExcelBuffer(
            yearId,
            activeClass.id,
            activeClass.name
          );
          nextPreview = makeExcelPreview("Leger / Rekap Nilai Kelas", fileName, buffer);
          break;
        }
        case "xlsx_data_siswa": {
          if (!activeClass || !yearId) throw new Error("Kelas aktif belum diatur.");
          const { fileName, buffer } = await api.buildStudentsDataExcelBuffer(
            yearId,
            activeClass.id,
            activeClass.name
          );
          nextPreview = makeExcelPreview("Data Lengkap Peserta Didik", fileName, buffer);
          break;
        }
        case "xlsx_template_siswa": {
          const { fileName, buffer } = await api.buildStudentsTemplateExcelBuffer();
          nextPreview = makeExcelPreview("Template Kosong Impor Data Siswa SD", fileName, buffer);
          break;
        }
        case "xlsx_kehadiran": {
          if (!activeClass || !yearId) throw new Error("Kelas aktif belum diatur.");
          const { fileName, buffer } = await api.buildAttendanceExcelBuffer(yearId, activeClass.id);
          nextPreview = makeExcelPreview("Rekap Kehadiran & Catatan Wali Kelas", fileName, buffer);
          break;
        }
        case "xlsx_ekskul": {
          if (!activeClass || !yearId) throw new Error("Kelas aktif belum diatur.");
          const { fileName, buffer } = await api.buildExtracurricularExcelBuffer(
            yearId,
            activeClass.id
          );
          nextPreview = makeExcelPreview("Rekap Nilai Ekstrakurikuler Kelas", fileName, buffer);
          break;
        }
        case "xlsx_kokurikuler": {
          if (!activeClass || !yearId) throw new Error("Kelas aktif belum diatur.");
          const { fileName, buffer } = await api.buildKokurikulerExcelBuffer(
            yearId,
            activeClass.id,
            activeClass.grade_level_id
          );
          nextPreview = makeExcelPreview("Rekap Kokurikuler SD (8 Dimensi)", fileName, buffer);
          break;
        }
        case "xlsx_buku_nilai": {
          if (!activeClass || !yearId || !selectedSubject) {
            throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
          }
          const { fileName, buffer } = await api.buildGradebookExcelBuffer(
            yearId,
            activeClass.id,
            selectedSubject.id,
            activeClass.grade_level_id,
            true
          );
          nextPreview = makeExcelPreview(
            `Buku Nilai Sumatif — ${selectedSubject.name}`,
            fileName,
            buffer
          );
          break;
        }
        case "xlsx_template_nilai": {
          if (!activeClass || !yearId || !selectedSubject) {
            throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
          }
          const { fileName, buffer } = await api.buildGradesExcelBuffer(
            yearId,
            activeClass.id,
            selectedSubject.id,
            "AKHIR_SEMESTER"
          );
          nextPreview = makeExcelPreview(
            `Template Input Nilai — ${selectedSubject.name}`,
            fileName,
            buffer
          );
          break;
        }
        case "xlsx_tp_dapodik": {
          if (!activeClass || !yearId || !selectedSubject) {
            throw new Error("Kelas aktif dan mata pelajaran belum dipilih.");
          }
          const grade = gradeLevels.find((g) => g.id === activeClass.grade_level_id);
          if (!grade) throw new Error("Tingkat kelas tidak ditemukan.");
          const tps = await api.listTujuanPembelajaran(
            yearId,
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
          nextPreview = makeExcelPreview(
            `Format TP Dapodik — ${selectedSubject.name}`,
            res.fileName,
            res.buffer
          );
          break;
        }
        case "pedoman_cp_020_2026": {
          const url = `${import.meta.env.BASE_URL}dokumen/CP_Nomor_020_Tahun_2026.pdf`;
          nextPreview = {
            kind: "static_pdf",
            title: "Keputusan BSKAP CP Nomor 020 Tahun 2026",
            fileName: "CP_Nomor_020_Tahun_2026.pdf",
            publicUrl: url,
            onDownloadPdf: async () => {
              setDownloading(true);
              try {
                await downloadStaticPublicFile(url, "CP_Nomor_020_Tahun_2026.pdf");
              } finally {
                setDownloading(false);
              }
            },
          };
          break;
        }
        case "pedoman_cp_046_2025": {
          const url = `${import.meta.env.BASE_URL}dokumen/CP_Nomor_046_Tahun_2025.pdf`;
          nextPreview = {
            kind: "static_pdf",
            title: "Keputusan BSKAP CP Nomor 046 Tahun 2025",
            fileName: "CP_Nomor_046_Tahun_2025.pdf",
            publicUrl: url,
            onDownloadPdf: async () => {
              setDownloading(true);
              try {
                await downloadStaticPublicFile(url, "CP_Nomor_046_Tahun_2025.pdf");
              } finally {
                setDownloading(false);
              }
            },
          };
          break;
        }
        default:
          throw new Error(`Dokumen pratinjau "${docId}" tidak dikenal.`);
      }

      if (seq !== buildSeqRef.current) return;
      setPreviewState(nextPreview);
      document.title = `${nextPreview.fileName} — E-RAPORT`;
    }

    loadDocumentPreview()
      .catch((e) => {
        if (seq === buildSeqRef.current) {
          setErr(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => {
        if (seq === buildSeqRef.current) {
          setLoadingPreview(false);
        }
      });
  }, [
    contextReady,
    docId,
    yearId,
    activeClass,
    studentId,
    subjectId,
    academicYears,
    students,
    allStudents,
    subjects,
    gradeLevels,
    schoolProfile,
    session,
    paperSize,
  ]);

  const studentPool = students.length > 0 ? students : allStudents;
  const showStudentDropdown = STUDENT_SCOPED_DOCS.has(docId) && studentPool.length > 0;
  const showSubjectDropdown = SUBJECT_SCOPED_DOCS.has(docId) && subjects.length > 0;
  const showYearDropdown = YEAR_SCOPED_DOCS.has(docId) && academicYears.length > 1;

  function handleCloseTab() {
    window.close();
    window.setTimeout(() => {
      window.location.href = window.location.pathname;
    }, 150);
  }

  const contextControl =
    showStudentDropdown || showSubjectDropdown || showYearDropdown ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {showStudentDropdown && (
          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            aria-label="Pilih Siswa"
            className="h-8 max-w-[230px] rounded-lg border border-[#334155] bg-[#161F2E] px-2.5 text-xs font-semibold text-[#E8EEF4] focus:outline-none focus:border-[#2DD4BF]"
          >
            {studentPool.map((s) => (
              <option key={s.id} value={s.id}>
                {s.attendance_number ? `${s.attendance_number}. ` : ""}
                {s.full_name} ({s.nisn || s.nis || "Tanpa NIS"})
              </option>
            ))}
          </select>
        )}
        {showSubjectDropdown && (
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            aria-label="Pilih Mata Pelajaran"
            className="h-8 max-w-[220px] rounded-lg border border-[#334155] bg-[#161F2E] px-2.5 text-xs font-semibold text-[#E8EEF4] focus:outline-none focus:border-[#2DD4BF]"
          >
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name} ({sub.code})
              </option>
            ))}
          </select>
        )}
        {showYearDropdown && (
          <select
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
            aria-label="Pilih Tahun Ajaran"
            className="h-8 max-w-[190px] rounded-lg border border-[#334155] bg-[#161F2E] px-2.5 text-xs font-semibold text-[#E8EEF4] focus:outline-none focus:border-[#2DD4BF]"
          >
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.year_label} · Smt {y.semester}
              </option>
            ))}
          </select>
        )}
      </div>
    ) : undefined;

  return (
    <div className="w-screen h-screen bg-slate-100 print-root-unlock print:w-full print:h-auto print:bg-white">
      {err ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-slate-100">
          <div className="max-w-lg w-full rounded-xl bg-white border border-rose-300 shadow-sm p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-rose-900">
              Gagal Memuat Pratinjau Dokumen
            </h2>
            <p className="text-xs text-slate-700 leading-relaxed">{err}</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCloseTab}
                className="h-9 rounded-lg bg-[#0A0E16] text-[#2DD4BF] px-4 text-xs font-bold"
              >
                Tutup Tab
              </button>
            </div>
          </div>
        </div>
      ) : (
        <DocumentPreviewModal
          preview={previewState}
          busyDownload={downloading}
          loadingPreview={loadingPreview}
          loadingLabel={loadingLabel}
          contextControl={contextControl}
          paperSize={paperSize}
          onPaperSizeChange={setPaperSize}
          closeLabel="Tutup"
          onClose={handleCloseTab}
        />
      )}

      {pdfJob && (
        <div
          ref={pdfRenderRef}
          data-pdf-root="true"
          aria-hidden="true"
          className="no-print fixed -left-[16000px] top-0 w-[1350px] pointer-events-none select-none bg-white z-[-1]"
        >
          {renderPdfJobCanvas(pdfJob, true, paperSize)}
        </div>
      )}
    </div>
  );
}
