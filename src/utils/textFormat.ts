import type { ReportPlaceMode, School } from "../types";

const PRESERVED_ACRONYMS: Record<string, string> = {
  sd: "SD",
  sdn: "SDN",
  sds: "SDS",
  sdit: "SDIT",
  mi: "MI",
  min: "MIN",
  mis: "MIS",
  paud: "PAUD",
  tk: "TK",
  ipa: "IPA",
  ips: "IPS",
  ipas: "IPAS",
  pjok: "PJOK",
  pai: "PAI",
  pak: "PAK",
  pakat: "PAKAT",
  pah: "PAH",
  pab: "PAB",
  pakh: "PAKH",
  pabp: "PABP",
  pkn: "PKN",
  ppkn: "PPKn",
  bind: "BIND",
  bing: "BING",
  mtk: "MTK",
  sbd: "SBD",
  pmr: "PMR",
  uks: "UKS",
  btq: "BTQ",
  p5: "P5",
  ii: "II",
  iii: "III",
  iv: "IV",
  vi: "VI",
  vii: "VII",
  viii: "VIII",
  ix: "IX",
};

const LOWERCASE_PARTICLES = new Set([
  "dan",
  "atau",
  "yang",
  "di",
  "ke",
  "dari",
  "pada",
  "dalam",
  "untuk",
  "dengan",
  "terhadap",
]);

function formatSegment(seg: string, isFirstWord = false): string {
  if (!seg) return seg;
  const match = seg.match(/^([^A-Za-z0-9]*)([A-Za-z0-9]+)([^A-Za-z0-9]*)$/);
  if (!match) return seg;
  const [, prefix, core, suffix] = match;
  const lower = core.toLowerCase();

  if (PRESERVED_ACRONYMS[lower]) {
    return `${prefix}${PRESERVED_ACRONYMS[lower]}${suffix}`;
  }
  if (!isFirstWord && !prefix && LOWERCASE_PARTICLES.has(lower)) {
    return `${lower}${suffix}`;
  }
  if (/^\d+[a-zA-Z]+$/.test(core)) {
    return `${prefix}${core.toUpperCase()}${suffix}`;
  }
  return `${prefix}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${suffix}`;
}

/**
 * Mengubah teks menjadi Title Case / Capital Case dengan tetap menjaga akronim pendidikan Indonesia
 * (SD, SDN, IPAS, PJOK, PPKn, dll.), kata hubung bahasa Indonesia (dan, atau, di, ke, dll.),
 * serta kata berhubung tanda hubung seperti "Laki-Laki".
 */
export function toTitleCase(
  input: string | null | undefined,
  fallback = "-"
): string {
  const clean = (input ?? "").trim().replace(/\s+/g, " ");
  if (!clean) return fallback;
  return clean
    .split(" ")
    .map((word, wordIdx) =>
      word
        .split("-")
        .map((seg, segIdx) => formatSegment(seg, wordIdx === 0 && segIdx === 0))
        .join("-")
    )
    .join(" ");
}

export function formatGenderTitleCase(
  gender: string | null | undefined,
  fallback = "-"
): string {
  if (gender === "L") return "Laki-Laki";
  if (gender === "P") return "Perempuan";
  return fallback;
}

/**
 * Singkatan ringkas nama mata pelajaran untuk header kolom Leger agar muat satu baris tanpa ter-enter.
 */
export function formatSubjectShortLabel(subject: {
  code: string;
  name: string;
  short_name?: string | null;
}): string {
  const code = (subject.code || "").trim().toUpperCase();
  const short = (subject.short_name || "").trim();
  const lowerShort = short.toLowerCase();
  const lowerName = (subject.name || "").trim().toLowerCase();

  if (
    code === "PPKN" ||
    lowerShort === "pancasila" ||
    lowerName === "pendidikan pancasila" ||
    lowerName === "pendidikan pancasila dan kewarganegaraan"
  ) {
    return "PPKn";
  }
  if (code === "BIND" || lowerShort === "b. indo" || lowerShort === "b. indo." || lowerName === "bahasa indonesia") {
    return "B.Ind";
  }
  if (code === "BING" || lowerShort === "b. ing" || lowerName === "bahasa inggris") {
    return "B.Ing";
  }
  if (
    code === "MTK" ||
    lowerShort === "mtk" ||
    lowerName === "matematika" ||
    lowerName === "matematika (umum)"
  ) {
    return "MTK";
  }
  if (code === "IPAS" || lowerShort === "ipas" || lowerName.includes("ilmu pengetahuan alam dan sosial")) {
    return "IPAS";
  }
  if (code === "PJOK" || lowerShort === "pjok") {
    return "PJOK";
  }
  if (
    code === "SBD" ||
    lowerShort === "seni" ||
    lowerName === "seni dan budaya" ||
    lowerName === "seni budaya"
  ) {
    return "Seni";
  }
  if (code === "SBD_RUPA") return "S.Rupa";
  if (code === "SBD_MUSIK") return "S.Msk";
  if (code === "SBD_TARI") return "S.Tari";
  if (code === "SBD_TEATER") return "S.Ttr";
  if (["PAI", "PAK", "PAKAT", "PAH", "PAB", "PAKH", "PABP"].includes(code)) {
    return code;
  }

  if (short && short.length <= 6) return toTitleCase(short);
  if (code && code.length <= 6) return toTitleCase(code);
  return toTitleCase(short || code);
}

/**
 * Menggabungkan nama kelas, tingkat, dan fase tanpa mengulang teks yang sama
 * (mis. "Kelas 5" bukan "Kelas 5 (Kelas 5)").
 */
export function formatClassPhaseLabel(
  className: string | null | undefined,
  gradeLabel: string | null | undefined,
  phaseCode?: string | null | undefined
): string {
  const cls = toTitleCase(className, "");
  const grade = toTitleCase(gradeLabel, "");
  const phase = (phaseCode ?? "").trim().toUpperCase();
  const base =
    !grade || cls.toLowerCase() === grade.toLowerCase()
      ? cls || grade || "-"
      : `${cls} (${grade})`;
  return phase ? `${base} · Fase ${phase}` : base;
}

export function normalizeReportPlaceMode(mode?: string | null): ReportPlaceMode {
  if (mode === "village" || mode === "district" || mode === "city") return mode;
  return "city";
}

/**
 * Mengambil nama tempat untuk penanggalan tanda tangan seluruh dokumen sesuai pengaturan
 * pada Profil Guru & Kelas ('village' = Desa/Kelurahan, 'district' = Kecamatan, 'city' = Kabupaten/Kota),
 * dengan fallback aman jika isian pilihan masih kosong.
 */
export function resolveSchoolReportPlace(
  school?: Pick<
    School,
    "village" | "district" | "city" | "report_place_mode" | "report_place_override"
  > | null,
  fallback = "Kota"
): string {
  const clean = (v?: string | null) => {
    const s = (v ?? "").trim();
    return s && s !== "-" ? s : "";
  };
  const override = clean(school?.report_place_override);
  if (override) return override;

  const mode = normalizeReportPlaceMode(school?.report_place_mode);
  const village = clean(school?.village);
  const district = clean(school?.district);
  const city = clean(school?.city);

  if (mode === "village") return village || district || city || fallback;
  if (mode === "district") return district || city || village || fallback;
  return city || district || village || fallback;
}
