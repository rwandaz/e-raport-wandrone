import type { AcademicYear, School, Student } from "../types";
import { formatDateId } from "../utils/dateFormat";
import {
  formatGenderTitleCase,
  resolveSchoolReportPlace,
  toTitleCase,
} from "../utils/textFormat";

interface RaporCoverBiodataProps {
  school: School;
  academicYear?: AcademicYear | null;
  className: string;
  student: Student;
}

function cleanText(val?: string | null): string {
  const s = (val ?? "").trim();
  return s && s !== "-" ? s : "-";
}

function formatSchoolRegion(school: School): string {
  const parts = [school.city, school.province]
    .map((v) => (v ?? "").trim())
    .filter((v) => Boolean(v) && v !== "-");
  return parts.join(", ");
}

function renderDocumentTitleHeader(
  title: string,
  subtitle = "RAPOR PESERTA DIDIK SEKOLAH DASAR ( SD )",
  compactSpacing = false
) {
  return (
    <div
      className={`text-center border-b-2 border-black ${
        compactSpacing ? "pb-2.5 mb-3.5" : "pb-3.5 mb-6"
      }`}
    >
      <div className="text-[15px] font-bold uppercase tracking-wider text-black leading-snug">
        {title}
      </div>
      <div className="text-[13px] font-semibold uppercase tracking-wide text-slate-800 mt-1">
        {subtitle}
      </div>
    </div>
  );
}

/**
 * Merender 3 lembar Portrait A4 / F4 (Sampul Depan, Identitas Satuan Pendidikan,
 * dan Biodata Peserta Didik) dengan margin cetak 2,5 cm sesuai format aplikasi
 * dan item rincian mengikuti format resmi e-Rapor SD.
 */
export function RaporCoverBiodataPages({
  school,
  academicYear,
  className,
  student,
}: RaporCoverBiodataProps) {
  const logoUrl = school.logo_url?.trim() || "";
  const schoolRegion = formatSchoolRegion(school);
  const yearLabel = academicYear?.year_label?.trim() || "";
  const reportDate = formatDateId(academicYear?.final_report_date ?? academicYear?.end_date);

  const nisText = (student.nis ?? "").trim();
  const nisnText = (student.nisn ?? "").trim();
  const nisnNisCover = [nisnText, nisText].filter(Boolean).join(" / ") || "-";
  const nisNisnBiodata = [nisText, nisnText].filter(Boolean).join(" / ") || "-";

  const schoolIdentityRows: [string, string][] = [
    ["Nama Sekolah", cleanText(school.name)],
    ["NPSN", cleanText(school.npsn)],
    ["NIS/NSS/NDS", cleanText(school.nss)],
    ["Alamat Sekolah", cleanText(school.address)],
    ["Kelurahan / Desa", cleanText(school.village)],
    ["Kecamatan", cleanText(school.district)],
    ["Kota/Kabupaten", cleanText(school.city)],
    ["Provinsi", cleanText(school.province)],
    ["Website", cleanText(school.website)],
    ["E-mail", cleanText(school.email)],
  ];

  const birthPlace = (student.birth_place ?? "").trim();
  const birthDate = student.birth_date ? formatDateId(student.birth_date) : "";
  const ttlText =
    [birthPlace ? toTitleCase(birthPlace) : "", birthDate].filter(Boolean).join(", ") || "-";

  const studentBiodataRows: {
    no?: string;
    label: string;
    hasColon: boolean;
    value: string;
    isSub?: boolean;
  }[] = [
    {
      no: "1.",
      label: "Nama Lengkap Peserta Didik",
      hasColon: true,
      value: student.full_name.toUpperCase(),
    },
    { no: "2.", label: "Nomor Induk/NISN", hasColon: true, value: nisNisnBiodata },
    { no: "3.", label: "Tempat, Tanggal Lahir", hasColon: true, value: ttlText },
    {
      no: "4.",
      label: "Jenis Kelamin",
      hasColon: true,
      value: formatGenderTitleCase(student.gender),
    },
    { no: "5.", label: "Agama", hasColon: true, value: cleanText(student.religion) },
    { no: "6.", label: "Status dalam Keluarga", hasColon: true, value: "-" },
    { no: "7.", label: "Anak ke", hasColon: true, value: "-" },
    { no: "8.", label: "Alamat Peserta Didik", hasColon: true, value: cleanText(student.address) },
    { no: "9.", label: "Nomor Telepon Rumah", hasColon: true, value: "-" },
    { no: "10.", label: "Sekolah Asal", hasColon: true, value: "-" },
    { no: "11.", label: "Diterima di sekolah ini", hasColon: false, value: "" },
    { label: "Di kelas", hasColon: true, value: "-", isSub: true },
    { label: "Pada tanggal", hasColon: true, value: "-", isSub: true },
    { no: "12.", label: "Nama Orang Tua", hasColon: false, value: "" },
    {
      label: "a. Ayah",
      hasColon: true,
      value: student.father_name?.trim() ? toTitleCase(student.father_name) : "-",
      isSub: true,
    },
    {
      label: "b. Ibu",
      hasColon: true,
      value: student.mother_name?.trim() ? toTitleCase(student.mother_name) : "-",
      isSub: true,
    },
    { no: "13.", label: "Alamat Orang Tua", hasColon: true, value: cleanText(student.address) },
    {
      label: "Nomor Telepon Rumah",
      hasColon: true,
      value: cleanText(student.guardian_phone),
      isSub: true,
    },
    { no: "14.", label: "Pekerjaan Orang Tua", hasColon: false, value: "" },
    { label: "a. Ayah", hasColon: true, value: "-", isSub: true },
    { label: "b. Ibu", hasColon: true, value: "-", isSub: true },
    { no: "15.", label: "Nama Wali Siswa", hasColon: true, value: "-" },
    { no: "16.", label: "Alamat Wali Peserta Didik", hasColon: true, value: "-" },
    { label: "Nomor Telepon Rumah", hasColon: true, value: "-", isSub: true },
    { no: "17.", label: "Pekerjaan Wali Peserta Didik", hasColon: true, value: "-" },
  ];

  const pageClass =
    "print-container print-a4-paper rapor-doc-font bg-white ring-1 ring-slate-300 shadow-md a4-paper-portrait-25mm print-page-break text-black";

  return (
    <>
      {/* HALAMAN 1: SAMPUL DEPAN RAPOR (A4/F4 Portrait, margin 2.5cm) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div
          className="border-[3px] border-double border-black px-10 py-12 flex flex-col justify-between text-center"
          style={{ minHeight: "var(--paper-printable-h, 240mm)" }}
        >
          <div className="space-y-6 pt-3">
            {logoUrl && (
              <div className="w-28 h-28 mx-auto flex items-center justify-center">
                <img
                  src={logoUrl}
                  alt={`Logo ${school.name}`}
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            )}
            <div className="space-y-2">
              <div className="text-[22px] font-bold uppercase tracking-[0.14em] text-black leading-tight">
                RAPOR PESERTA DIDIK
              </div>
              <div className="text-[15px] font-semibold uppercase tracking-[0.1em] text-slate-800">
                SEKOLAH DASAR ( SD )
              </div>
            </div>
          </div>

          <div className="my-6 space-y-5 max-w-[390px] mx-auto w-full">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-700">
                Nama Peserta Didik
              </div>
              <div className="border-[1.5px] border-black rounded-sm py-3 px-4 text-[15px] font-bold uppercase tracking-wide text-black leading-snug">
                {student.full_name.toUpperCase()}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-700">
                NISN / NIS
              </div>
              <div className="border-[1.5px] border-black rounded-sm py-2.5 px-4 text-[13.5px] font-bold tracking-wider text-black">
                {nisnNisCover}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pb-3">
            <div className="text-[18px] font-bold uppercase tracking-wide text-black leading-snug">
              {school.name}
            </div>
            {schoolRegion && (
              <div className="text-[15px] font-semibold text-slate-800">{schoolRegion}</div>
            )}
            {yearLabel && (
              <div className="text-[14px] font-semibold text-slate-700 pt-0.5">
                Tahun Ajaran {yearLabel}
              </div>
            )}
            <div className="text-[12px] font-bold uppercase tracking-wide text-black pt-3 leading-snug">
              <div>KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH</div>
              <div>REPUBLIK INDONESIA</div>
            </div>
          </div>
        </div>
      </div>

      {/* HALAMAN 2: IDENTITAS SATUAN PENDIDIKAN (Tanpa Logo) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div
          className="flex flex-col justify-between"
          style={{ minHeight: "var(--paper-printable-h, 244mm)" }}
        >
          <div>
            {renderDocumentTitleHeader(
              "IDENTITAS SATUAN PENDIDIKAN",
              "RAPOR PESERTA DIDIK SEKOLAH DASAR ( SD )"
            )}
            <table className="w-full text-[12px] leading-[1.6] border-collapse">
              <tbody>
                {schoolIdentityRows.map(([label, value], idx) => (
                  <tr key={label} className="border-b border-slate-200/80">
                    <td className="py-2.5 pr-2 w-7 text-slate-600 align-top">{idx + 1}.</td>
                    <td className="py-2.5 pr-3 w-44 text-slate-800 align-top">{label}</td>
                    <td className="py-2.5 px-1.5 w-4 text-center align-top">:</td>
                    <td className="py-2.5 font-semibold text-black align-top">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-[10.5px] text-slate-600 pt-4 mt-6 flex justify-between border-t border-slate-300">
            <span>{school.name}</span>
            <span>Identitas Satuan Pendidikan</span>
          </div>
        </div>
      </div>

      {/* HALAMAN 3: IDENTITAS PESERTA DIDIK (Tanpa Logo) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div
          className="flex flex-col justify-between"
          style={{ minHeight: "var(--paper-printable-h, 244mm)" }}
        >
          <div>
            {renderDocumentTitleHeader("IDENTITAS PESERTA DIDIK", cleanText(school.name), true)}
            <table className="w-full text-[10.5px] leading-[1.35] border-collapse">
              <tbody>
                {studentBiodataRows.map((row, idx) => (
                  <tr key={idx} className="border-b border-slate-200/80">
                    <td className="py-[3.5px] pr-2 w-7 text-slate-600 align-top">
                      {row.no ?? ""}
                    </td>
                    <td
                      className={`py-[3.5px] pr-3 w-52 text-slate-800 align-top ${
                        row.isSub ? "pl-3" : ""
                      }`}
                    >
                      {row.label}
                    </td>
                    <td className="py-[3.5px] px-1.5 w-4 text-center align-top">
                      {row.hasColon ? ":" : ""}
                    </td>
                    <td className="py-[3.5px] font-semibold text-black align-top break-words">
                      {row.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-5 flex items-end justify-between gap-6 pt-2 print-avoid-break">
              <div className="ml-4">
                <div className="w-[3cm] h-[4cm] border-[1.5px] border-black flex flex-col items-center justify-center text-[11px] text-slate-700 text-center px-2">
                  <span className="font-semibold">Pas Foto</span>
                  <span>3 × 4 cm</span>
                </div>
              </div>

              <div className="text-[11px] leading-relaxed min-w-[210px] text-black">
                <div>
                  {resolveSchoolReportPlace(school, "") || "...................."},{" "}
                  {reportDate !== "-" ? reportDate : "...................."}
                </div>
                <div>Kepala Sekolah,</div>
                <div className="h-14" />
                <div className="font-bold underline">{cleanText(school.principal_name)}</div>
                <div className="text-[10.5px]">NIP. {cleanText(school.principal_nip)}</div>
              </div>
            </div>
          </div>

          <div className="text-[10.5px] text-slate-600 pt-3 mt-4 flex justify-between border-t border-slate-300">
            <span>
              {toTitleCase(student.full_name)} · {className}
            </span>
            <span>Biodata Peserta Didik</span>
          </div>
        </div>
      </div>
    </>
  );
}
