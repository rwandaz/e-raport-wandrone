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
  pkn: "PKN",
  ppkn: "PPKn",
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

function formatSegment(seg: string): string {
  if (!seg) return seg;
  const match = seg.match(/^([^A-Za-z0-9]*)([A-Za-z0-9]+)([^A-Za-z0-9]*)$/);
  if (!match) return seg;
  const [, prefix, core, suffix] = match;
  const lower = core.toLowerCase();

  if (PRESERVED_ACRONYMS[lower]) {
    return `${prefix}${PRESERVED_ACRONYMS[lower]}${suffix}`;
  }
  if (/^\d+[a-zA-Z]+$/.test(core)) {
    return `${prefix}${core.toUpperCase()}${suffix}`;
  }
  return `${prefix}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${suffix}`;
}

/**
 * Mengubah teks menjadi Title Case / Capital Case dengan tetap menjaga akronim pendidikan Indonesia
 * (SD, SDN, IPAS, PJOK, PPKn, dll.) serta kata berhubung tanda hubung seperti "Laki-Laki".
 */
export function toTitleCase(
  input: string | null | undefined,
  fallback = "-"
): string {
  const clean = (input ?? "").trim().replace(/\s+/g, " ");
  if (!clean) return fallback;
  return clean
    .split(" ")
    .map((word) => word.split("-").map(formatSegment).join("-"))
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
