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

function cleanBlank(val?: string | null): string {
  const s = (val ?? "").trim();
  return s && s !== "-" ? s : "";
}

function TutWuriHandayaniLogo() {
  return (
    <svg
      viewBox="0 0 200 200"
      className="w-[34mm] h-[34mm] mx-auto block"
      role="img"
      aria-label="Logo Tut Wuri Handayani"
    >
      {/* Segi lima biru resmi Kemendikdasmen */}
      <path
        d="M100 10 L185 68 L153 176 L47 176 L15 68 Z"
        fill="#008FD5"
        stroke="#0A3B5C"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M100 18 L176 70 L147 168 L53 168 L24 70 Z"
        fill="#009EE3"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Pita melengkung bertuliskan TUT WURI HANDAYANI */}
      <defs>
        <path id="tutWuriArc" d="M 38 74 A 66 66 0 0 1 162 74" />
      </defs>
      <text
        fill="#0A2239"
        fontSize="13.2"
        fontWeight="700"
        fontFamily="Arial, Helvetica, sans-serif"
        letterSpacing="0.8"
      >
        <textPath href="#tutWuriArc" startOffset="50%" textAnchor="middle">
          TUT WURI HANDAYANI
        </textPath>
      </text>
      {/* Sayap putih kiri & kanan */}
      <path
        d="M96 144 C76 144 54 137 42 120 C35 110 38 92 49 85 C56 96 63 101 75 103 C63 108 58 115 61 122 C69 116 78 115 88 117 C77 123 73 129 76 134 C83 130 90 131 96 134 Z"
        fill="#FFFFFF"
        stroke="#0A2239"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M104 144 C124 144 146 137 158 120 C165 110 162 92 151 85 C144 96 137 101 125 103 C137 108 142 115 139 122 C131 116 122 115 112 117 C123 123 127 129 124 134 C117 130 110 131 104 134 Z"
        fill="#FFFFFF"
        stroke="#0A2239"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Obor & lidah api di tengah */}
      <path
        d="M92 92 L95 140 L105 140 L108 92 Z"
        fill="#FFFFFF"
        stroke="#0A2239"
        strokeWidth="2"
      />
      <path
        d="M100 50 C108 62 114 74 107 88 C104 92 96 92 93 88 C86 74 92 62 100 50 Z"
        fill="#FFFFFF"
        stroke="#0A2239"
        strokeWidth="2"
      />
      <path
        d="M100 63 C104 71 106 79 102 86 C100 88 100 88 98 86 C94 79 96 71 100 63 Z"
        fill="#FACC15"
      />
      {/* Buku terbuka di bagian bawah */}
      <path
        d="M66 146 Q83 139 100 146 Q117 139 134 146 L130 161 Q115 155 100 161 Q85 155 70 161 Z"
        fill="#FFFFFF"
        stroke="#0A2239"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <line x1="100" y1="146" x2="100" y2="161" stroke="#0A2239" strokeWidth="1.8" />
    </svg>
  );
}

function StudentPhotoSilhouette() {
  return (
    <div
      className="w-[27mm] h-[35mm] bg-[#EAEAEA] flex items-end justify-center overflow-hidden"
      aria-label="Pas Foto 3 × 4 cm"
    >
      <svg viewBox="0 0 100 130" className="w-full h-full">
        <circle cx="50" cy="44" r="21" fill="#A3A3A3" />
        <path
          d="M12 130 C12 94 28 76 50 76 C72 76 88 94 88 130 Z"
          fill="#A3A3A3"
        />
      </svg>
    </div>
  );
}

/**
 * Merender 5 lembar dokumen Pelengkap Rapor (Sampul Depan, Data Sekolah,
 * Identitas Peserta Didik, dan Keterangan Pindah Sekolah Keluar/Masuk)
 * sesuai format cetak resmi e-Rapor SD.
 */
export function RaporCoverBiodataPages({
  school,
  academicYear,
  className: _className,
  student,
}: RaporCoverBiodataProps) {
  void _className;
  const logoUrl = school.logo_url?.trim() || "";
  const reportDate = formatDateId(academicYear?.final_report_date ?? academicYear?.end_date);

  const nisText = (student.nis ?? "").trim();
  const nisnText = (student.nisn ?? "").trim();
  const nisnNisCover = [nisnText, nisText].filter(Boolean).join(" / ") || "-";
  const nisNisnBiodata = [nisText, nisnText].filter(Boolean).join(" / ");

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
  const ttlText = [birthPlace ? toTitleCase(birthPlace) : "", birthDate]
    .filter(Boolean)
    .join(", ");

  const biodataRows: {
    no?: string;
    label: string;
    hasColon: boolean;
    value: string;
    spacerBefore?: boolean;
  }[] = [
    {
      no: "1.",
      label: "Nama Lengkap Peserta Didik",
      hasColon: true,
      value: student.full_name.toUpperCase(),
    },
    { no: "2.", label: "Nomor Induk/NISN", hasColon: true, value: nisNisnBiodata },
    { no: "3.", label: "Tempat ,Tanggal Lahir", hasColon: true, value: ttlText },
    {
      no: "4.",
      label: "Jenis Kelamin",
      hasColon: true,
      value: formatGenderTitleCase(student.gender),
    },
    { no: "5.", label: "Agama", hasColon: true, value: cleanBlank(student.religion) },
    { no: "6.", label: "Status dalam Keluarga", hasColon: true, value: "" },
    { no: "7.", label: "Anak ke", hasColon: true, value: "" },
    { no: "8.", label: "Alamat Peserta Didik", hasColon: true, value: cleanBlank(student.address) },
    { no: "9.", label: "Nomor Telepon Rumah", hasColon: true, value: "" },
    { no: "10.", label: "Sekolah Asal", hasColon: true, value: "" },
    { no: "11.", label: "Diterima di sekolah ini", hasColon: true, value: "" },
    { label: "Di kelas", hasColon: true, value: "" },
    { label: "Pada tanggal", hasColon: true, value: "" },
    { no: "12.", label: "Nama Orang Tua", hasColon: false, value: "" },
    {
      label: "a. Ayah",
      hasColon: true,
      value: student.father_name?.trim() ? toTitleCase(student.father_name) : "",
    },
    {
      label: "b. Ibu",
      hasColon: true,
      value: student.mother_name?.trim() ? toTitleCase(student.mother_name) : "",
    },
    { no: "13.", label: "Alamat Orang Tua", hasColon: true, value: cleanBlank(student.address) },
    { label: "Nomor Telepon Rumah", hasColon: true, value: cleanBlank(student.guardian_phone) },
    { no: "14.", label: "Pekerjaan Orang Tua :", hasColon: false, value: "" },
    { label: "a. Ayah", hasColon: true, value: "" },
    { label: "b. Ibu", hasColon: true, value: "" },
    { no: "15.", label: "Nama Wali Siswa", hasColon: true, value: "" },
    { no: "16.", label: "Alamat Wali Peserta Didik", hasColon: true, value: "" },
    { label: "Nomor Telepon Rumah", hasColon: true, value: "", spacerBefore: true },
    { no: "17.", label: "Pekerjaan Wali Peserta Didik", hasColon: true, value: "" },
  ];

  const pageClass =
    "print-container print-a4-paper rapor-doc-font bg-white ring-1 ring-slate-300 shadow-md a4-paper-portrait-25mm print-page-break text-black";

  return (
    <>
      {/* HALAMAN 1: SAMPUL DEPAN */}
      <div data-a4-sheet="true" className={pageClass}>
        <div
          className="flex flex-col justify-between text-center py-2"
          style={{ minHeight: "var(--paper-printable-h, 244mm)" }}
        >
          <div className="space-y-4">
            {logoUrl && (
              <div className="w-[30mm] h-[30mm] mx-auto flex items-center justify-center">
                <img
                  src={logoUrl}
                  alt={`Logo ${school.name}`}
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            )}
            <div className="text-[18px] font-bold uppercase leading-[1.35] text-black">
              <div>SEKOLAH DASAR</div>
              <div>( SD )</div>
            </div>
          </div>

          <div className="my-2">
            <TutWuriHandayaniLogo />
          </div>

          <div className="space-y-6 max-w-[430px] w-[78%] mx-auto">
            <div className="space-y-1.5">
              <div className="text-[13px] font-bold text-black">Nama Peserta Didik</div>
              <div className="border border-black py-1.5 px-4 text-[13.5px] font-bold uppercase text-black leading-snug">
                {student.full_name.toUpperCase()}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-[13px] font-bold text-black">NISN / NIS</div>
              <div className="border border-black py-1.5 px-4 text-[13.5px] font-bold text-black">
                {nisnNisCover}
              </div>
            </div>
          </div>

          <div className="text-[15.5px] font-bold uppercase leading-[1.5] text-black pb-2">
            <div>KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH</div>
            <div>REPUBLIK INDONESIA</div>
          </div>
        </div>
      </div>

      {/* HALAMAN 2: DATA SEKOLAH */}
      <div data-a4-sheet="true" className={pageClass}>
        <div style={{ minHeight: "var(--paper-printable-h, 244mm)" }}>
          <div className="text-[16px] font-bold uppercase leading-[1.35] text-black text-center mb-8 pt-1">
            <div>SEKOLAH DASAR</div>
            <div>( SD )</div>
          </div>

          <table className="w-full table-fixed border-collapse text-[12px] leading-[1.45] text-black">
            <colgroup>
              <col className="w-[28%]" />
              <col className="w-[3%]" />
              <col className="w-[69%]" />
            </colgroup>
            <tbody>
              {schoolIdentityRows.map(([label, value]) => (
                <tr key={label}>
                  <td className="py-[5.5px] pr-2 align-top">{label}</td>
                  <td className="py-[5.5px] text-center align-top">:</td>
                  <td className="py-[5.5px] pl-1 align-top break-words">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* HALAMAN 3: IDENTITAS PESERTA DIDIK */}
      <div data-a4-sheet="true" className={pageClass}>
        <div style={{ minHeight: "var(--paper-printable-h, 244mm)" }}>
          <div className="text-[14.5px] font-bold uppercase text-black text-center mb-6 pt-1">
            IDENTITAS PESERTA DIDIK
          </div>

          <table className="w-full table-fixed border-collapse text-[11px] leading-[1.4] text-black">
            <colgroup>
              <col className="w-[5%]" />
              <col className="w-[33%]" />
              <col className="w-[3%]" />
              <col className="w-[59%]" />
            </colgroup>
            <tbody>
              {biodataRows.map((row, idx) => (
                <>
                  {row.spacerBefore && (
                    <tr key={`sp-${idx}`}>
                      <td colSpan={4} className="h-3" />
                    </tr>
                  )}
                  <tr key={idx}>
                    <td className="py-[2.2px] align-top">{row.no ?? ""}</td>
                    <td className="py-[2.2px] pr-2 align-top">{row.label}</td>
                    <td className="py-[2.2px] text-center align-top">
                      {row.hasColon ? ":" : ""}
                    </td>
                    <td className="py-[2.2px] pl-1 align-top break-words">{row.value}</td>
                  </tr>
                </>
              ))}
            </tbody>
          </table>

          <div className="mt-7 flex items-end justify-between gap-6 print-avoid-break">
            <div className="ml-[28%]">
              <StudentPhotoSilhouette />
            </div>

            <div className="w-[45%] text-[11px] leading-[1.4] text-black">
              <div>
                {resolveSchoolReportPlace(school, "") || "...................."},{" "}
                {reportDate !== "-" ? reportDate : "...................."}
              </div>
              <div>Kepala Sekolah</div>
              <div className="h-14" />
              <div className="font-bold">{cleanText(school.principal_name)}</div>
              <div className="font-bold">NIP. {cleanText(school.principal_nip)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* HALAMAN 4: KETERANGAN PINDAH SEKOLAH (KELUAR) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div style={{ minHeight: "var(--paper-printable-h, 244mm)" }}>
          <div className="text-[14.5px] font-bold uppercase text-black text-center mb-5 pt-1">
            KETERANGAN PINDAH SEKOLAH
          </div>

          <div className="text-[11px] text-black mb-4">
            <span>Nama Peserta Didik</span>
            <span className="inline-block w-6 text-center">:</span>
            <span>...................................................</span>
          </div>

          <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-[1.35] text-black">
            <colgroup>
              <col className="w-[14%]" />
              <col className="w-[16%]" />
              <col className="w-[31%]" />
              <col className="w-[39%]" />
            </colgroup>
            <thead>
              <tr>
                <th colSpan={4} className="border border-black py-1.5 text-center font-bold bg-white">
                  KELUAR
                </th>
              </tr>
              <tr>
                <th className="border border-black px-1.5 py-1.5 text-center font-bold align-middle">
                  Tanggal
                </th>
                <th className="border border-black px-1.5 py-1.5 text-center font-bold align-middle">
                  Kelas yang ditinggalkan
                </th>
                <th className="border border-black px-2 py-1.5 text-center font-bold align-middle">
                  Sebab-sebab Keluar atau Atas Permintaan (Tertulis)
                </th>
                <th className="border border-black px-2 py-1.5 text-center font-bold align-middle">
                  Tanda Tangan Kepala Sekolah, Stempel Sekolah, dan Tanda Tangan Orang Tua/Wali
                </th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2].map((idx) => (
                <tr key={idx}>
                  <td className="border border-black p-2 align-top" />
                  <td className="border border-black p-2 align-top" />
                  <td className="border border-black p-2 align-top" />
                  <td className="border border-black px-3 py-2.5 align-top text-[10.5px]">
                    <div>.............................,...........</div>
                    <div>Kepala Sekolah,</div>
                    <div className="h-11" />
                    <div>......................................................</div>
                    <div>NIP.</div>
                    <div className="mt-1">Orang Tua/Wali,</div>
                    <div className="h-11" />
                    <div>......................................................</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* HALAMAN 5: KETERANGAN PINDAH SEKOLAH (MASUK) */}
      <div data-a4-sheet="true" className={pageClass}>
        <div style={{ minHeight: "var(--paper-printable-h, 244mm)" }}>
          <div className="text-[14.5px] font-bold uppercase text-black text-center mb-5 pt-1">
            KETERANGAN PINDAH SEKOLAH
          </div>

          <div className="text-[11px] text-black mb-4">
            <span>Nama Peserta Didik</span>
            <span className="inline-block w-6 text-center">:</span>
            <span>...................................................</span>
          </div>

          <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-[1.45] text-black">
            <colgroup>
              <col className="w-[8%]" />
              <col className="w-[26%]" />
              <col className="w-[28%]" />
              <col className="w-[38%]" />
            </colgroup>
            <thead>
              <tr className="bg-[#f2f2f2]">
                <th className="border border-black py-1.5 text-center font-bold">NO</th>
                <th colSpan={3} className="border border-black py-1.5 text-center font-bold">
                  MASUK
                </th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2].map((idx) => (
                <tr key={idx}>
                  <td className="border border-black px-2 py-3 align-top text-center">
                    <div>1.</div>
                    <div>2.</div>
                    <div>3.</div>
                    <div>4.</div>
                    <div>&nbsp;</div>
                    <div>&nbsp;</div>
                    <div>5.</div>
                  </td>
                  <td className="border border-black px-2 py-3 align-top">
                    <div>Nama Siswa</div>
                    <div>Nomor Induk</div>
                    <div>Nama Sekolah</div>
                    <div>Masuk di Sekolah ini:</div>
                    <div className="pl-2">a. Tanggal</div>
                    <div className="pl-2">b. Di Kelas</div>
                    <div>Tahun Pelajaran</div>
                  </td>
                  <td className="border border-black px-3 py-3 align-top">
                    <div>______________________</div>
                    <div>______________________</div>
                    <div>______________________</div>
                    <div>&nbsp;</div>
                    <div>______________________</div>
                    <div>______________________</div>
                    <div>______________________</div>
                  </td>
                  <td className="border border-black px-3 py-3 align-top text-[10.5px]">
                    <div>.............................,...........</div>
                    <div>Kepala Sekolah,</div>
                    <div className="h-16" />
                    <div>......................................................</div>
                    <div>NIP.</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
