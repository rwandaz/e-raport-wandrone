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
  subtitle = "RAPOR PESERTA DIDIK SEKOLAH DASAR"
) {
  return (
    <div className="text-center border-b-2 border-slate-900 pb-3.5 mb-6">
      <div className="text-[15px] font-bold uppercase tracking-wider text-slate-950 leading-snug">
        {title}
      </div>
      <div className="text-[13px] font-semibold uppercase tracking-wide text-slate-700 mt-1">
        {subtitle}
      </div>
    </div>
  );
}

/**
 * Merender 3 lembar A4 Portrait (Sampul Depan, Identitas Satuan Pendidikan,
 * dan Biodata Peserta Didik) dengan margin cetak 2,5 cm di seluruh sisi.
 * Logo sekolah hanya ditampilkan pada halaman Sampul Depan.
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
  const nisNisnCover = [nisText, nisnText].filter(Boolean).join(" / ") || "-";

  const schoolIdentityRows: [string, string][] = [
    ["Nama Sekolah", cleanText(school.name)],
    ["NPSN", cleanText(school.npsn)],
    ["NSS / Statistik Sekolah", cleanText(school.nss)],
    ["Alamat Sekolah", cleanText(school.address)],
    ["Kode Pos", cleanText(school.postal_code)],
    ["Kelurahan / Desa", cleanText(school.village)],
    ["Kecamatan", cleanText(school.district)],
    ["Kabupaten / Kota", cleanText(school.city)],
    ["Provinsi", cleanText(school.province)],
    ["Telepon", cleanText(school.phone)],
    ["Website", cleanText(school.website)],
    ["Email", cleanText(school.email)],
    ["Kepala Sekolah", cleanText(school.principal_name)],
    ["NIP Kepala Sekolah", cleanText(school.principal_nip)],
  ];

  const birthPlace = (student.birth_place ?? "").trim();
  const birthDate = student.birth_date ? formatDateId(student.birth_date) : "";
  const ttlText =
    [birthPlace ? toTitleCase(birthPlace) : "", birthDate].filter(Boolean).join(", ") || "-";

  const studentBiodataRows: [string, string][] = [
    ["Nama Lengkap Peserta Didik", toTitleCase(student.full_name)],
    ["NIS / NISN", nisNisnCover],
    ["NIK", cleanText(student.nik)],
    ["Tempat, Tanggal Lahir", ttlText],
    ["Jenis Kelamin", formatGenderTitleCase(student.gender)],
    ["Agama", cleanText(student.religion)],
    ["Alamat Peserta Didik", cleanText(student.address)],
    ["Nama Orang Tua — Ayah", student.father_name?.trim() ? toTitleCase(student.father_name) : "-"],
    ["Nama Orang Tua — Ibu", student.mother_name?.trim() ? toTitleCase(student.mother_name) : "-"],
    ["No. Telepon / HP Orang Tua/Wali", cleanText(student.guardian_phone)],
  ];

  const pageClass =
    "print-container print-a4-paper a4-doc-font bg-white ring-1 ring-slate-300 shadow-md a4-paper-portrait-25mm print-page-break flex flex-col justify-between";

  return (
    <>
      {/* HALAMAN 1: SAMPUL DEPAN RAPOR (210x297mm, margin 2.5cm -> area dalam 160x247mm) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div className="border-[3px] border-double border-slate-900 px-10 py-12 min-h-[240mm] flex flex-col justify-between text-center">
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
              <div className="text-[22px] font-bold uppercase tracking-[0.14em] text-slate-950 leading-tight">
                RAPOR PESERTA DIDIK
              </div>
              <div className="text-[15px] font-semibold uppercase tracking-[0.1em] text-slate-800">
                SEKOLAH DASAR
              </div>
            </div>
          </div>

          <div className="my-6 space-y-5 max-w-[390px] mx-auto w-full">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-600">
                Nama Peserta Didik
              </div>
              <div className="border-[1.5px] border-slate-900 rounded-sm py-3 px-4 text-[15px] font-bold uppercase tracking-wide text-slate-950 leading-snug">
                {toTitleCase(student.full_name)}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-600">
                NIS / NISN
              </div>
              <div className="border-[1.5px] border-slate-900 rounded-sm py-2.5 px-4 text-[13.5px] font-bold tracking-wider text-slate-950">
                {nisNisnCover}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pb-3">
            <div className="text-[18px] font-bold uppercase tracking-wide text-slate-950 leading-snug">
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
          </div>
        </div>
      </div>

      {/* HALAMAN 2: IDENTITAS SATUAN PENDIDIKAN (Tanpa Logo) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div>
          {renderDocumentTitleHeader(
            "IDENTITAS SATUAN PENDIDIKAN",
            "RAPOR PESERTA DIDIK SEKOLAH DASAR"
          )}
          <table className="w-full text-[12px] leading-[1.6] border-collapse">
            <tbody>
              {schoolIdentityRows.map(([label, value], idx) => (
                <tr key={label} className="border-b border-slate-200/80">
                  <td className="py-2 pr-2 w-7 text-slate-500 align-top">{idx + 1}.</td>
                  <td className="py-2 pr-3 w-44 text-slate-700 align-top">{label}</td>
                  <td className="py-2 px-1.5 w-4 text-center align-top">:</td>
                  <td className="py-2 font-semibold text-slate-950 align-top">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="text-[10.5px] text-slate-500 pt-4 mt-6 flex justify-between border-t border-slate-200">
          <span>{school.name}</span>
          <span>Identitas Satuan Pendidikan</span>
        </div>
      </div>

      {/* HALAMAN 3: BIODATA PESERTA DIDIK (Tanpa Logo) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div>
          {renderDocumentTitleHeader("IDENTITAS PESERTA DIDIK", cleanText(school.name))}
          <table className="w-full text-[12px] leading-[1.6] border-collapse">
            <tbody>
              {studentBiodataRows.map(([label, value], idx) => (
                <tr key={label} className="border-b border-slate-200/80">
                  <td className="py-2 pr-2 w-7 text-slate-500 align-top">{idx + 1}.</td>
                  <td className="py-2 pr-3 w-48 text-slate-700 align-top">{label}</td>
                  <td className="py-2 px-1.5 w-4 text-center align-top">:</td>
                  <td className="py-2 font-semibold text-slate-950 align-top">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-12 flex items-end justify-between gap-6 pt-2 print-avoid-break">
            <div className="ml-4">
              <div className="w-[3cm] h-[4cm] border-[1.5px] border-slate-800 flex flex-col items-center justify-center text-[11px] text-slate-600 text-center px-2">
                <span className="font-semibold">Pas Foto</span>
                <span>3 × 4 cm</span>
              </div>
            </div>

            <div className="text-[11.5px] leading-relaxed min-w-[210px] text-slate-900">
              <div>
                {resolveSchoolReportPlace(school, "") || "...................."},{" "}
                {reportDate !== "-" ? reportDate : "...................."}
              </div>
              <div>Kepala Sekolah,</div>
              <div className="h-16" />
              <div className="font-bold underline">{cleanText(school.principal_name)}</div>
              <div className="text-[11px]">NIP. {cleanText(school.principal_nip)}</div>
            </div>
          </div>
        </div>

        <div className="text-[10.5px] text-slate-500 pt-4 mt-6 flex justify-between border-t border-slate-200">
          <span>
            {toTitleCase(student.full_name)} · {className}
          </span>
          <span>Biodata Peserta Didik</span>
        </div>
      </div>
    </>
  );
}
