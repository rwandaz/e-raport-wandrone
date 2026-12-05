import type { GeneratedTpItem, GeneratedTpPreview } from "../types";

export const KKO_TAXONOMY: [string, string][] = [
  ["mengingat", "C1 Mengingat"],
  ["menyebutkan", "C1 Mengingat"],
  ["mengenal", "C1 Mengingat"],
  ["mengenali", "C1 Mengingat"],
  ["melafalkan", "C1 Mengingat"],
  ["menghafal", "C1 Mengingat"],
  ["membaca", "C2 Memahami"],
  ["memahami", "C2 Memahami"],
  ["memiliki", "C2 Memahami"],
  ["menjelaskan", "C2 Memahami"],
  ["mengidentifikasi", "C2 Memahami"],
  ["mengklasifikasikan", "C2 Memahami"],
  ["mengelompokkan", "C2 Memahami"],
  ["membedakan", "C2 Memahami"],
  ["menceritakan", "C2 Memahami"],
  ["menyimpulkan", "C2 Memahami"],
  ["menafsirkan", "C2 Memahami"],
  ["mendeskripsikan", "C2 Memahami"],
  ["menguraikan", "C2 Memahami"],
  ["menunjukkan", "C2 Memahami"],
  ["menemukan", "C2 Memahami"],
  ["mengamati", "C2 Memahami"],
  ["menyimak", "C2 Memahami"],
  ["memirsa", "C2 Memahami"],
  ["memaknai", "C2 Memahami"],
  ["menerapkan", "C3 Menerapkan"],
  ["mengimplementasikan", "C3 Menerapkan"],
  ["menggunakan", "C3 Menerapkan"],
  ["melakukan", "C3 Menerapkan"],
  ["mempraktikkan", "C3 Menerapkan"],
  ["menghitung", "C3 Menerapkan"],
  ["mengukur", "C3 Menerapkan"],
  ["menentukan", "C3 Menerapkan"],
  ["menyelesaikan", "C3 Menerapkan"],
  ["mengurutkan", "C3 Menerapkan"],
  ["menyortir", "C3 Menerapkan"],
  ["menyajikan", "C3 Menerapkan"],
  ["mendemonstrasikan", "C3 Menerapkan"],
  ["melaksanakan", "C3 Menerapkan"],
  ["membiasakan", "Sikap/Karakter"],
  ["meneladani", "Sikap/Karakter"],
  ["menghargai", "Sikap/Karakter"],
  ["menghormati", "Sikap/Karakter"],
  ["menjaga", "Sikap/Karakter"],
  ["melestarikan", "Sikap/Karakter"],
  ["berpartisipasi", "Sikap/Karakter"],
  ["bersikap", "Sikap/Karakter"],
  ["menyadari", "Sikap/Karakter"],
  ["menganalisis", "C4 Menganalisis"],
  ["menganalisa", "C4 Menganalisis"],
  ["membandingkan", "C4 Menganalisis"],
  ["mengaitkan", "C4 Menganalisis"],
  ["menghubungkan", "C4 Menganalisis"],
  ["menyelidiki", "C4 Menganalisis"],
  ["menguji", "C4 Menganalisis"],
  ["mengolah", "C4 Menganalisis"],
  ["mengeksplorasi", "C4 Menganalisis"],
  ["mengevaluasi", "C5 Mengevaluasi"],
  ["menilai", "C5 Mengevaluasi"],
  ["merefleksikan", "C5 Mengevaluasi"],
  ["mengkritisi", "C5 Mengevaluasi"],
  ["membuktikan", "C5 Mengevaluasi"],
  ["mempertahankan", "C5 Mengevaluasi"],
  ["merumuskan", "C6 Mencipta"],
  ["merancang", "C6 Mencipta"],
  ["menciptakan", "C6 Mencipta"],
  ["membuat", "C6 Mencipta"],
  ["menyusun", "C6 Mencipta"],
  ["mengembangkan", "C6 Mencipta"],
  ["menghasilkan", "C6 Mencipta"],
  ["mengonstruksi", "C6 Mencipta"],
  ["menulis", "Keterampilan"],
  ["berbicara", "Keterampilan"],
  ["menyampaikan", "Keterampilan"],
  ["mempresentasikan", "Keterampilan"],
  ["mengomunikasikan", "Keterampilan"],
  ["mengkomunikasikan", "Keterampilan"],
  ["berkomunikasi", "Keterampilan"],
  ["merespons", "Keterampilan"],
  ["merespon", "Keterampilan"],
  ["menjawab", "Keterampilan"],
  ["menanggapi", "Keterampilan"],
  ["menggambar", "Keterampilan"],
  ["memainkan", "Keterampilan"],
  ["menyanyikan", "Keterampilan"],
  ["melafazkan", "Keterampilan"],
  ["mewujudkan", "Sikap/Karakter"],
  ["mengamalkan", "Sikap/Karakter"],
  ["mematuhi", "Sikap/Karakter"],
  ["berperilaku", "Sikap/Karakter"],
  ["meniru", "C2 Memahami"],
  ["menirukan", "C2 Memahami"],
  ["melanjutkan", "C3 Menerapkan"],
  ["menunjukan", "C2 Memahami"],
  ["mengikuti", "C2 Memahami"],
  ["menampilkan", "Keterampilan"],
  ["memeragakan", "Keterampilan"],
  ["meragakan", "Keterampilan"],
  ["mengaplikasikan", "C3 Menerapkan"],
  ["mengubah", "C3 Menerapkan"],
  ["memecahkan", "C4 Menganalisis"],
  ["meyakini", "Sikap/Karakter"],
  ["mensyukuri", "Sikap/Karakter"],
  ["menghindari", "Sikap/Karakter"],
  ["memilih", "C5 Mengevaluasi"],
  ["mengoperasikan", "C3 Menerapkan"],
  ["menuliskan", "Keterampilan"],
  ["membacakan", "Keterampilan"],
  ["menyayangi", "Sikap/Karakter"],
  ["memelihara", "Sikap/Karakter"],
  ["merawat", "Sikap/Karakter"],
  ["menghafalkan", "C1 Mengingat"],
  ["menyimulasikan", "C3 Menerapkan"],
  ["memproduksi", "C6 Mencipta"],
  ["mendiseminasi", "Keterampilan"],
  ["mengklasifikasi", "C2 Memahami"],
];

const KKO_MAP = new Map<string, string>(KKO_TAXONOMY);

const NON_VERB_ME_BER_WORDS = new Set([
  "media",
  "metode",
  "meter",
  "merah",
  "melodi",
  "mesin",
  "meja",
  "menu",
  "mental",
  "berita",
  "berbagai",
  "beragam",
  "berat",
  "berapa",
  "bersama",
  "berikut",
  "berkat",
  "berkas",
  "berhala",
  "beruang",
  "beras",
]);

function isLikelyOperationalVerb(word: string): boolean {
  const clean = word.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "").toLowerCase();
  if (!clean || clean.length < 4) return false;
  if (KKO_MAP.has(clean)) return true;
  if (NON_VERB_ME_BER_WORDS.has(clean)) return false;
  return /^(mem|men|meng|meny|ber)[a-z]{2,}/i.test(clean);
}

const LEADING_CONJUNCTIONS = [
  "dengan demikian,",
  "dengan demikian",
  "oleh karena itu,",
  "oleh karena itu",
  "selain itu,",
  "selain itu",
  "di samping itu,",
  "di samping itu",
  "selanjutnya,",
  "selanjutnya",
  "kemudian,",
  "kemudian",
  "serta",
  "dan",
  "atau",
  "sehingga",
  "sedangkan",
  "melainkan",
  "lalu",
  "bahkan",
  "yaitu",
  "yakni",
  "agar",
  "supaya",
  "yang",
];

const SUBJECT_PREFIXES = [
  "pada akhir fase a,",
  "pada akhir fase b,",
  "pada akhir fase c,",
  "pada akhir fase d,",
  "pada akhir fase ini,",
  "pada akhir pembelajaran,",
  "di akhir fase a,",
  "di akhir fase b,",
  "di akhir fase c,",
  "di akhir fase ini,",
  "peserta didik diharapkan mampu ",
  "peserta didik diharapkan dapat ",
  "peserta didik mampu untuk ",
  "peserta didik dapat untuk ",
  "peserta didik mampu ",
  "peserta didik dapat ",
  "peserta didik juga mampu ",
  "peserta didik juga dapat ",
  "peserta didik memiliki kemampuan ",
  "peserta didik ",
  "mereka mampu ",
  "mereka dapat ",
  "mereka ",
  "murid mampu ",
  "murid dapat ",
  "murid ",
  "siswa mampu ",
  "siswa dapat ",
  "siswa ",
  "anak mampu ",
  "anak dapat ",
  "mampu untuk ",
  "dapat untuk ",
  "mampu ",
  "dapat ",
];

const TRAILING_INCOMPLETE = new Set([
  "di",
  "ke",
  "dari",
  "yang",
  "dan",
  "serta",
  "atau",
  "maupun",
  "dengan",
  "pada",
  "untuk",
  "dalam",
  "sebagai",
  "tentang",
  "mengenai",
  "terhadap",
  "antara",
  "melalui",
  "berdasarkan",
  "menggunakan",
  "memakai",
  "secara",
  "seperti",
  "meliputi",
  "yaitu",
  "yakni",
  "hingga",
  "sampai",
  "atas",
  "oleh",
  "karena",
  "sebab",
  "agar",
  "supaya",
  "sehingga",
  "sedangkan",
  "melainkan",
  "tetapi",
  "tapi",
  "namun",
  "bahkan",
  "lalu",
  "kemudian",
  "selanjutnya",
  "bahwa",
  "jika",
  "apabila",
  "bila",
  "ketika",
  "saat",
  "sebelum",
  "sesudah",
  "setelah",
  "meskipun",
  "walaupun",
  "sementara",
  "selain",
  "termasuk",
  "berupa",
  "bagaikan",
  "laksana",
  "ibarat",
  "bagi",
  "kepada",
  "tanpa",
  "demi",
  "guna",
  "bersama",
  "kecuali",
  "selama",
  "sepanjang",
  "sejak",
  "menjadi",
  "merupakan",
  "adalah",
  "ialah",
  "dapat",
  "mampu",
  "harus",
  "perlu",
  "akan",
  "telah",
  "sudah",
  "belum",
  "tidak",
  "bukan",
  "berbagai",
  "beberapa",
  "setiap",
  "semua",
  "seluruh",
  "suatu",
  "sebuah",
  "para",
  "dan/atau",
  "atau/dan",
  "dan/serta",
  "serta/atau",
  "di/ke",
  "ke/dari",
  "di/pada",
  "melibatkan",
  "terkait",
  "berkaitan",
  "berhubungan",
  "berbentuk",
  "berisi",
  "memiliki",
  "mencakup",
  "mengandung",
  "memuat",
  "terdiri",
  "mengacu",
  "merujuk",
  "khususnya",
  "terutama",
  "sebagaimana",
  "misalnya",
  "contohnya",
  "or",
  "and",
  "in",
  "of",
  "to",
  "with",
  "from",
  "about",
  "for",
  "by",
  "on",
  "as",
]);

const TRAILING_MULTIWORD_CONNECTORS = [
  /\bantara lain$/i,
  /\bsebagai berikut$/i,
  /\boleh karena itu$/i,
  /\bselain itu$/i,
  /\bdi samping itu$/i,
  /\bdi antara$/i,
  /\bdalam rangka$/i,
  /\bberdasarkan pada$/i,
  /\bsesuai dengan$/i,
  /\bberkaitan dengan$/i,
  /\bberhubungan dengan$/i,
  /\bterdiri atas$/i,
  /\bterdiri dari$/i,
];

function balanceTrailingParentheses(text: string): string {
  let out = text;
  // Jika ada tanda kurung buka "(" yang tidak tertutup di akhir kalimat, buang fragmen terpotongnya
  let openCount = (out.match(/\(/g) ?? []).length;
  let closeCount = (out.match(/\)/g) ?? []).length;
  while (openCount > closeCount) {
    // Temukan "(" terakhir yang belum tertutup
    let depth = 0;
    let unmatchedIdx = -1;
    for (let i = 0; i < out.length; i++) {
      if (out[i] === "(") {
        if (depth === 0) unmatchedIdx = i;
        depth++;
      } else if (out[i] === ")") {
        if (depth > 0) depth--;
      }
    }
    if (unmatchedIdx > 15) {
      out = out.slice(0, unmatchedIdx).trim();
    } else if (unmatchedIdx !== -1) {
      out = (out.slice(0, unmatchedIdx) + " " + out.slice(unmatchedIdx + 1)).replace(/\s+/g, " ").trim();
    } else {
      break;
    }
    openCount = (out.match(/\(/g) ?? []).length;
    closeCount = (out.match(/\)/g) ?? []).length;
  }

  // Jika ada tanda kurung tutup ")" nyasar tanpa pasangan buka "("
  while (closeCount > openCount) {
    const firstClose = out.indexOf(")");
    if (firstClose === -1) break;
    out = (out.slice(0, firstClose) + out.slice(firstClose + 1)).replace(/\s+/g, " ").trim();
    openCount = (out.match(/\(/g) ?? []).length;
    closeCount = (out.match(/\)/g) ?? []).length;
  }

  return out;
}

function isIncompleteTrailingToken(rawLast: string, prevWord?: string): boolean {
  const normalized = rawLast.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "").toLowerCase();
  if (!normalized) return true;
  if (TRAILING_INCOMPLETE.has(normalized)) return true;

  // "sesuai" tanpa "yang" di depannya adalah preposisi menggantung (mis. "verbal sesuai [konteks]")
  if (normalized === "sesuai") {
    const prevNorm = (prevWord ?? "").replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "").toLowerCase();
    if (prevNorm !== "yang") return true;
  }

  if (normalized.includes("/")) {
    const parts = normalized.split("/").filter(Boolean);
    if (parts.length > 0 && parts.every((p) => TRAILING_INCOMPLETE.has(p))) {
      return true;
    }
  }
  return false;
}

/**
 * Menghapus tanda baca gantung, kurung terpotong tanpa pasangan, frasa penghubung majemuk,
 * dan kata hubung/preposisi (termasuk bentuk gabungan seperti "dan/atau") di akhir kalimat.
 */
export function stripTrailingIncompleteWords(text: string): string {
  let current = text.replace(/\s+/g, " ").trim();
  let changed = true;

  while (changed && current) {
    changed = false;

    const balanced = balanceTrailingParentheses(current);
    if (balanced !== current) {
      current = balanced;
      changed = true;
    }

    const strippedPunct = current.replace(/[,;:\-–—.…(\s]+$/g, "").trim();
    if (strippedPunct !== current) {
      current = strippedPunct;
      changed = true;
    }

    for (const pattern of TRAILING_MULTIWORD_CONNECTORS) {
      if (pattern.test(current)) {
        const next = current.replace(pattern, "").replace(/[,;:\-–—\s]+$/g, "").trim();
        if (next.length > 0) {
          current = next;
          changed = true;
          break;
        }
      }
    }
    if (changed) continue;

    const words = current.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      const rawLast = words[words.length - 1];
      const prevWord = words[words.length - 2];
      if (isIncompleteTrailingToken(rawLast, prevWord)) {
        words.pop();
        current = words.join(" ").replace(/[,;:\-–—\s]+$/g, "").trim();
        changed = true;
      }
    }
  }

  return balanceTrailingParentheses(current).replace(/[,;:\-–—\s]+$/g, "").trim();
}

function lookupKko(word: string): [string, string] | null {
  const clean = word.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "").toLowerCase();
  const tax = KKO_MAP.get(clean);
  return tax ? [clean, tax] : null;
}

const PROPER_NOUN_STARTS = new Set([
  "allah",
  "tuhan",
  "buddha",
  "yesus",
  "kristus",
  "nabi",
  "pancasila",
  "indonesia",
  "nkri",
  "uud",
  "bhinneka",
  "al-qur'an",
  "al-quran",
  "alkitab",
  "veda",
  "tripitaka",
  "injil",
  "sìshū",
  "wŭjīng",
  "zhū",
  "kŏngzĭ",
  "mèngzĭ",
  "tiān",
  "hyang",
  "widhi",
  "subha",
  "asubha",
  "tri",
  "catur",
  "dainika",
  "sepuluh",
  "islam",
  "kristen",
  "katolik",
  "hindu",
  "khonghucu",
  "pramuka",
]);

function capitalizeFirst(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function lowercaseFirst(s: string): string {
  if (!s) return "";
  const firstToken = s.split(/\s+/)[0] ?? "";
  const cleanFirst = firstToken.replace(/^[^a-zA-Z\u00C0-\u024F'-]+|[^a-zA-Z\u00C0-\u024F'-]+$/g, "");
  // Jangan turunkan huruf kapital untuk akronim (UUD, NKRI) atau nama diri/istilah suci
  if (
    (cleanFirst.length >= 2 && cleanFirst === cleanFirst.toUpperCase() && /[A-Z]/.test(cleanFirst)) ||
    PROPER_NOUN_STARTS.has(cleanFirst.toLowerCase())
  ) {
    return s;
  }
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function stripAtpPrefix(text: string): string {
  return String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /^(?:peserta\s+didik|murid|siswa)\s+(?:diharapkan\s+)?(?:mampu|dapat)\s+(?:untuk\s+)?/i,
      ""
    )
    .replace(/\.+$/, "")
    .trim();
}

function stripCpPreamble(raw: string): string {
  let text = raw
    .replace(/[\r\n]+/g, " ")
    .replace(/[●•▪◦]/g, "; ")
    .replace(/\s+/g, " ")
    .trim();

  // Hapus label keterampilan dalam kurung di awal CP (mis. "( Listening - Speaking )")
  text = text.replace(/^\(\s*[A-Za-z\s\-–—/]+\)\s*/g, "").trim();

  // Hapus blok terjemahan bahasa Inggris dalam kurung di akhir CP Bahasa Inggris
  text = text
    .replace(
      /\s*\(\s*(?:understand|communicate|respond|identify|use|apply|read|write|listen|speak|students?|learners?)\b[^)]*\)\s*\.?$/i,
      ""
    )
    .trim();

  // Bersihkan kalimat pengantar standar Kurikulum Merdeka di awal CP
  text = text
    .replace(
      /^(pada akhir|di akhir)\s+fase\s+[a-f]\s*,?\s*/i,
      ""
    )
    .replace(
      /^(peserta didik|murid|siswa)\s+(memiliki kemampuan|diharapkan mampu)\s+(untuk\s+)?(berbahasa|berkomunikasi|bernalar|memahami|menguasai).*?(sebagai berikut[.:]?)/i,
      ""
    )
    .trim();

  // Hanya potong "sebagai berikut" jika memang frasa pengantar pembuka (bukan bagian tengah materi)
  const preambleSebagaiBerikut = text.match(
    /^(?:(?:pada|di)\s+akhir\s+fase\s+[a-f][,\s]*)?(?:peserta\s+didik|murid|siswa)\s+(?:memiliki\s+kemampuan|diharapkan\s+(?:mampu|dapat))\s+sebagai\s+berikut[.:]?\s*/i
  );
  if (preambleSebagaiBerikut) {
    text = text.slice(preambleSebagaiBerikut[0].length).trim();
  }

  return text;
}

export function cleanClauseLinguistic(clause: string): string {
  let current = clause
    .replace(/\s+/g, " ")
    .replace(/^\(\s*[A-Za-z\s\-–—/]+\)\s*/g, "")
    .replace(/^(?:contoh|misal|misalnya)\s*:\s*/i, "")
    .replace(/^[,;:\-–—.\s]+|[,;:\-–—\s]+$/g, "")
    .trim();

  let changed = true;
  while (changed) {
    changed = false;
    const lower = current.toLowerCase();

    if (/^(?:contoh|misal|misalnya)\s*:\s*/i.test(current)) {
      current = current.replace(/^(?:contoh|misal|misalnya)\s*:\s*/i, "").trim();
      changed = true;
      continue;
    }

    for (const p of SUBJECT_PREFIXES) {
      if (lower.startsWith(p)) {
        current = current.slice(p.length).replace(/^[,;:\-\s]+/, "").trim();
        changed = true;
        break;
      }
    }
    if (changed) continue;

    for (const conj of LEADING_CONJUNCTIONS) {
      if (lower === conj || lower.startsWith(`${conj} `)) {
        current = current.slice(conj.length).replace(/^[,;:\-\s]+/, "").trim();
        changed = true;
        break;
      }
    }
  }

  // Bersihkan spasi ganda sebelum tanda baca (jaga angka desimal 0,5 / rasio 1:2 / jam 07:30 agar tidak dipisah spasi!)
  current = current
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/([,;:])([^\s0-9])/g, "$1 $2")
    .replace(/(?<!\d)([,;:])(\d)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

  return stripTrailingIncompleteWords(current);
}

function simplifyVerboseIndonesianPhrases(text: string, aggressive: boolean): string {
  let out = text
    .replace(/\bpeserta didik diharapkan (?:mampu|dapat)\b/gi, "peserta didik mampu")
    .replace(/\bpeserta didik memiliki kemampuan (?:untuk )?/gi, "peserta didik mampu ")
    .replace(/\byang (?:terdapat|berada|ada) di dalam\b/gi, "di dalam")
    .replace(/\byang (?:terdapat|berada|ada) di\b/gi, "di")
    .replace(/\byang (?:terdapat|berada|ada) pada\b/gi, "pada")
    .replace(/\bdengan cara menggunakan\b/gi, "menggunakan")
    .replace(/\bdengan menggunakan\b/gi, "menggunakan")
    .replace(/\b(?:secara|dengan) baik dan benar\b/gi, "dengan tepat")
    .replace(/\b(?:secara|dengan) baik dan tepat\b/gi, "dengan tepat")
    .replace(/\bbermacam-macam\b|\bberbagai macam\b|\bberaneka ragam\b/gi, "beragam")
    .replace(/\buntuk dapat\b/gi, "untuk")
    .replace(/\bagar dapat\b/gi, "agar")
    .replace(/\bsupaya dapat\b/gi, "supaya")
    .replace(/\b(?:melakukan|melaksanakan) kegiatan\b/gi, "melakukan")
    .replace(/\btentang berbagai hal (?:mengenai|tentang)\b/gi, "tentang")
    .replace(/\bantara satu dengan yang lain\b|\bsatu sama lain\b/gi, "antarsesama")
    .replace(/\bbaik secara\b/gi, "secara");

  if (aggressive) {
    out = out
      .replace(/\bdalam kehidupan sehari-hari\b/gi, "sehari-hari")
      .replace(/\bdi lingkungan sekitar(?:nya)?\b/gi, "di sekitar")
      .replace(/\bsecara (?:aktif|mandiri|kreatif|langsung|efektif|runtut)\b/gi, "")
      .replace(/\b(?:masing-masing|tersebut|tertentu)\b/gi, "");
  }

  return out
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function estimateFormattedLength(clause: string, style: "RAPOR" | "ATP"): number {
  const core = cleanClauseLinguistic(clause);
  if (!core) return 0;
  return style === "ATP"
    ? `Peserta didik mampu ${lowercaseFirst(core)}.`.length
    : capitalizeFirst(core).length;
}

function splitLongCompoundClause(
  clause: string,
  maxChars = 100,
  style: "RAPOR" | "ATP" = "RAPOR"
): string[] {
  // Jika kalimat majemuk masih muat dalam batas karakter, pertahankan utuh agar kalimat maksimal
  if (estimateFormattedLength(clause, style) <= maxChars) {
    return [clause];
  }

  const words = clause.split(/\s+/).filter(Boolean);
  if (words.length < 7) return [clause];

  const out: string[] = [];
  let start = 0;
  let parenDepth = 0;

  for (let i = 0; i < words.length - 2; i++) {
    const opens = (words[i].match(/\(/g) ?? []).length;
    const closes = (words[i].match(/\)/g) ?? []).length;
    parenDepth = Math.max(0, parenDepth + opens - closes);
    if (i < 2 || parenDepth > 0) continue;

    const rawTok = words[i].toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
    const prevEndsCommaOrSemi =
      words[i - 1].endsWith(",") || words[i - 1].endsWith(";");
    const isBoundaryConj =
      rawTok === "serta" ||
      rawTok === "sehingga" ||
      rawTok === "kemudian" ||
      rawTok === "lalu" ||
      rawTok === "dan" ||
      rawTok === "atau";

    if (!isBoundaryConj) continue;

    const restCleaned = cleanClauseLinguistic(words.slice(i + 1).join(" "));
    const restWords = restCleaned.split(/\s+/).filter(Boolean);
    const leftWordsCount = i - start;
    const startsWithParen = (restWords[0] ?? "").startsWith("(");
    const startsWithKko = Boolean(restWords[0] && lookupKko(restWords[0]));

    // Pecah jika diikuti KKO baru atau tanda baca batas klausa dengan kedua sisi cukup lengkap
    const shouldSplit =
      !startsWithParen &&
      ((startsWithKko && restWords.length >= 3 && leftWordsCount >= 3) ||
        ((prevEndsCommaOrSemi || rawTok === "serta") && restWords.length >= 4 && leftWordsCount >= 4));

    if (shouldSplit) {
      const left = cleanClauseLinguistic(words.slice(start, i).join(" "));
      if (left.split(/\s+/).length >= 3) {
        out.push(left);
        start = i + 1;
      }
    }
  }

  const tail = cleanClauseLinguistic(words.slice(start).join(" "));
  if (tail.split(/\s+/).length >= 2) {
    out.push(tail);
  }
  return out.length > 0 ? out : [clause];
}

function splitClausesSmart(
  text: string,
  maxChars = 100,
  style: "RAPOR" | "ATP" = "RAPOR"
): string[] {
  // Pisah pada titik akhir kalimat (hindari titik singkatan seperti Swt., dkk., S.Pd., QS., HR., Rp.) atau titik koma
  const primary = text
    .split(/(?<!\b(?:Swt|Saw|a\.s|r\.a|d\.k\.k|dkk|dll|dsb|dst|tsb|no|hal|dr|Prof|Hj|H|Rp|QS|HR|S\.Pd|M\.Pd|e\.g|i\.e))\.\s+|\;\s*/i)
    .map((s) => cleanClauseLinguistic(s))
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 2);

  const result: string[] = [];
  for (const seg of primary) {
    for (const part of splitLongCompoundClause(seg, maxChars, style)) {
      if (part.split(/\s+/).filter(Boolean).length >= 2) {
        result.push(part);
      }
    }
  }

  if (result.length === 0) {
    const fallback = cleanClauseLinguistic(text);
    if (fallback) result.push(fallback);
  }
  return result;
}

function extractCompetencyAndScope(clause: string): {
  competency: string;
  taxonomyLevel: string;
  materialScope: string;
} {
  const clean = cleanClauseLinguistic(clause);
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return { competency: "Memahami", taxonomyLevel: "C2 Memahami", materialScope: clean };
  }

  const verbs: string[] = [];
  let taxonomy = "C2 Memahami";
  let idx = 0;

  while (idx < words.length) {
    const w = words[idx];
    const kko = lookupKko(w);
    if (!kko) break;
    if (verbs.length === 0) taxonomy = kko[1];
    verbs.push(capitalizeFirst(kko[0]));
    idx++;

    if (idx < words.length) {
      const nextLower = words[idx].toLowerCase();
      if (
        (nextLower === "dan" || nextLower === "serta" || nextLower === "atau") &&
        idx + 1 < words.length &&
        lookupKko(words[idx + 1])
      ) {
        idx++;
        continue;
      }
      if (w.endsWith(",") && lookupKko(words[idx])) {
        continue;
      }
    }
    break;
  }

  if (verbs.length === 0) {
    return {
      competency: "Memahami",
      taxonomyLevel: "C2 Memahami",
      materialScope: clean,
    };
  }

  const scope = words.slice(idx).join(" ").trim();
  return {
    competency: verbs.join(", "),
    taxonomyLevel: taxonomy,
    materialScope: scope || clean,
  };
}

/**
 * Mengefisienkan kalimat secara tata bahasa saat melebihi batas karakter,
 * memprioritaskan penyederhanaan frasa bertele-tele sebelum meringkas sisipan/contoh,
 * dan memastikan hasil akhir selalu utuh tanpa pernah berakhir kata hubung.
 */
export function condenseGrammarSafe(sentence: string, maxChars: number): string {
  let cleaned = stripTrailingIncompleteWords(sentence);
  if (!cleaned || cleaned.length <= maxChars) return cleaned;

  // 1. Efisienkan frasa bertele-tele tanpa menghilangkan materi inti
  const efficient = stripTrailingIncompleteWords(
    simplifyVerboseIndonesianPhrases(cleaned, false)
  );
  if (efficient.length <= maxChars) return efficient;
  cleaned = efficient;

  // 2. Hapus sisipan dalam tanda kurung contoh: "(misalnya ...)" / "(antara lain ...)"
  const withoutParens = stripTrailingIncompleteWords(
    cleaned.replace(/\s*\([^)]*\)/g, "")
  );
  if (withoutParens.length >= 20 && withoutParens.length <= maxChars) {
    return withoutParens;
  }
  if (withoutParens.length < cleaned.length && withoutParens.length >= 20) {
    cleaned = withoutParens;
  }

  // 3. Efisienkan pengisi keterangan sekunder jika masih melebihi batas
  const aggressive = stripTrailingIncompleteWords(
    simplifyVerboseIndonesianPhrases(cleaned, true)
  );
  if (aggressive.length <= maxChars) return aggressive;
  cleaned = aggressive;

  // 4. Hapus klausa contoh opsional di ekor jika panjang masih melebihi batas
  const tailMarkers = [
    ", misalnya ",
    ", seperti ",
    ", antara lain ",
    ", khususnya ",
    " misalnya ",
    " contohnya ",
  ];
  for (const marker of tailMarkers) {
    const idx = cleaned.toLowerCase().indexOf(marker);
    if (idx > 28) {
      const candidate = stripTrailingIncompleteWords(cleaned.slice(0, idx));
      if (candidate.length <= maxChars) return candidate;
      cleaned = candidate;
    }
  }

  if (cleaned.length <= maxChars) return cleaned;

  // 5. Cari batas klausa utuh terjauh di dalam maxChars (hindari memotong di tengah enumerasi "A, B, dan C objek")
  const clauseBoundaries: number[] = [];
  const addIfSafe = (idx: number, isComma = false) => {
    if (idx < 0) return;
    if (isComma) {
      // Jangan potong pada koma enumerasi jika bagian setelah koma dimulai oleh "dan/serta/atau" atau item tunggal yang berbagi objek di akhir
      const tail = cleaned.slice(idx + 1).trim().toLowerCase();
      if (/^(?:dan|serta|atau)\b/.test(tail)) return;
      if (/\b(?:dan|serta)\b/.test(tail) && !lookupKko(tail.split(/\s+/)[0] || "")) return;
    }
    clauseBoundaries.push(idx);
  };
  addIfSafe(cleaned.lastIndexOf(";", maxChars));
  addIfSafe(cleaned.lastIndexOf(" serta ", maxChars));
  addIfSafe(cleaned.lastIndexOf(" melalui ", maxChars));
  addIfSafe(cleaned.lastIndexOf(" berdasarkan ", maxChars));
  addIfSafe(cleaned.lastIndexOf(" dengan ", maxChars));
  addIfSafe(cleaned.lastIndexOf(",", maxChars), true);

  clauseBoundaries.sort((a, b) => b - a);
  const minAccepted = Math.max(24, Math.floor(maxChars * 0.52));
  for (const boundaryIdx of clauseBoundaries) {
    if (boundaryIdx >= minAccepted) {
      const candidate = stripTrailingIncompleteWords(cleaned.slice(0, boundaryIdx));
      if (candidate.length >= 20 && candidate.length <= maxChars) {
        return candidate;
      }
    }
  }

  // 6. Fallback aman: mundur ke batas spasi <= maxChars (tidak memotong tengah kata)
  const hardSlice = cleaned.slice(0, maxChars + 1);
  const spaceBreak = hardSlice.lastIndexOf(" ");
  const base = spaceBreak > 0 ? hardSlice.slice(0, spaceBreak) : cleaned.slice(0, maxChars);
  return stripTrailingIncompleteWords(base);
}

function splitClauseToFitMaxChars(
  clause: string,
  style: "RAPOR" | "ATP",
  maxChars: number,
  depth = 0
): string[] {
  const formatted = formatTpSentence(clause, style, maxChars);
  if (depth >= 6) {
    return formatted ? [clause] : [];
  }
  const rawEstimate = estimateFormattedLength(clause, style);
  const efficientEstimate = estimateFormattedLength(
    simplifyVerboseIndonesianPhrases(clause, true),
    style
  );

  // Jika setelah diefisienkan masih sangat panjang di atas maxChars, pecah di batas konjungsi menjadi TP terpisah yang utuh
  if (rawEstimate > maxChars + 15 && efficientEstimate > maxChars + 8) {
    const words = cleanClauseLinguistic(clause).split(/\s+/).filter(Boolean);
    const kkoSplitPoints: number[] = [];
    const fallbackSplitPoints: number[] = [];
    let parenDepth = 0;

    for (let i = 0; i < words.length - 3; i++) {
      const opens = (words[i].match(/\(/g) ?? []).length;
      const closes = (words[i].match(/\)/g) ?? []).length;
      parenDepth = Math.max(0, parenDepth + opens - closes);
      if (i < 3 || parenDepth > 0) continue;

      const tok = words[i].toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
      if (tok === "dan" || tok === "serta" || tok === "atau" || words[i - 1].endsWith(",")) {
        const rightWords = words.slice(
          i + (tok === "dan" || tok === "serta" || tok === "atau" ? 1 : 0)
        );
        const firstRight = rightWords[0] ?? "";
        if (firstRight.startsWith("(") || rightWords.length < 3) continue;

        if (lookupKko(firstRight)) {
          kkoSplitPoints.push(i);
        } else if (words[i - 1].endsWith(",") || tok === "serta") {
          fallbackSplitPoints.push(i);
        }
      }
    }

    const chosenPool = kkoSplitPoints.length > 0 ? kkoSplitPoints : fallbackSplitPoints;
    if (chosenPool.length > 0) {
      const mid = chosenPool[Math.floor(chosenPool.length / 2)];
      const tok = words[mid].toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
      const isConj = tok === "dan" || tok === "serta" || tok === "atau";
      const leftClause = cleanClauseLinguistic(words.slice(0, mid).join(" "));
      let rightClause = cleanClauseLinguistic(
        words.slice(isConj ? mid + 1 : mid).join(" ")
      );
      if (leftClause && rightClause) {
        const leftFirst = leftClause.split(/\s+/)[0] ?? "";
        const rightFirst = rightClause.split(/\s+/)[0] ?? "";
        const rightStartsVerb = isLikelyOperationalVerb(rightFirst);
        // Jika bagian kanan bukan kata kerja, warisi KKO (+ frasa induk preposisi seperti "akhlak terhadap") dari kiri
        if (!rightStartsVerb && isLikelyOperationalVerb(leftFirst)) {
          const headPrepMatch = leftClause.match(
            /^([A-Za-z]+\s+(?:[A-Za-z-]+\s+){0,2}(?:terhadap|tentang|mengenai|pada|di|dalam|berkaitan dengan|berhubungan dengan))\b/i
          );
          const inheritedPrefix = headPrepMatch ? headPrepMatch[1] : leftFirst;
          rightClause = `${lowercaseFirst(inheritedPrefix)} ${lowercaseFirst(rightClause)}`;
        }
        // Pastikan panjang benar-benar menyusut agar mustahil terjadi rekursi tak terbatas
        const cleanOriginLen = cleanClauseLinguistic(clause).length;
        if (leftClause.length < cleanOriginLen && rightClause.length < cleanOriginLen) {
          return [
            ...splitClauseToFitMaxChars(leftClause, style, maxChars, depth + 1),
            ...splitClauseToFitMaxChars(rightClause, style, maxChars, depth + 1),
          ];
        }
      }
    }
  }

  return formatted ? [clause] : [];
}

function mergeShortClausesToMaximize(
  clauses: string[],
  style: "RAPOR" | "ATP",
  maxChars: number,
  minOutputCount: number
): string[] {
  if (clauses.length <= 1) return clauses;
  const merged: string[] = [...clauses];
  const targetMinLen = Math.floor(maxChars * 0.65);

  let i = 0;
  while (i < merged.length - 1 && merged.length > minOutputCount) {
    const leftLen = estimateFormattedLength(merged[i], style);
    const rightLen = estimateFormattedLength(merged[i + 1], style);

    if (leftLen < targetMinLen || rightLen < targetMinLen) {
      const candidate = `${stripTrailingIncompleteWords(merged[i])} serta ${lowercaseFirst(
        cleanClauseLinguistic(merged[i + 1])
      )}`;
      if (estimateFormattedLength(candidate, style) <= maxChars) {
        merged.splice(i, 2, candidate);
        continue;
      }
    }
    i++;
  }

  return merged;
}

function maximizeShortSentence(
  core: string,
  style: "RAPOR" | "ATP",
  maxChars: number,
  sourceElement?: string | null
): string {
  const cleanCore = stripTrailingIncompleteWords(core);
  if (!cleanCore) return "";

  const currentLen =
    style === "ATP"
      ? `Peserta didik mampu ${lowercaseFirst(cleanCore)}.`.length
      : capitalizeFirst(cleanCore).length;

  const element = sourceElement
    ?.replace(/\s*\([^)]*\)/g, "")
    .replace(/^(?:subelemen|sub-elemen|elemen)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const ignoredElementNames = new Set(["umum", "mandiri", "cp mandiri", "custom"]);
  if (
    element &&
    element.length >= 3 &&
    element.length <= 32 &&
    !ignoredElementNames.has(element.toLowerCase()) &&
    currentLen < Math.floor(maxChars * 0.62) &&
    !cleanCore.toLowerCase().includes(element.toLowerCase())
  ) {
    const enriched = `${cleanCore} dalam pembelajaran ${element}`;
    const enrichedLen =
      style === "ATP"
        ? `Peserta didik mampu ${lowercaseFirst(enriched)}.`.length
        : capitalizeFirst(enriched).length;
    if (enrichedLen <= maxChars) {
      return enriched;
    }
  }

  return cleanCore;
}

function formatTpSentence(
  clause: string,
  style: "RAPOR" | "ATP",
  maxChars: number,
  sourceElement?: string | null
): string {
  let core = cleanClauseLinguistic(clause);
  if (!core) return "";

  // Pastikan klausa diawali kata kerja operasional jika ternyata dimulai kata benda
  const firstWord = core.split(/\s+/)[0] ?? "";
  if (!isLikelyOperationalVerb(firstWord)) {
    core = `memahami ${lowercaseFirst(core)}`;
  }

  core = maximizeShortSentence(core, style, maxChars, sourceElement);

  if (style === "ATP") {
    const base = `Peserta didik mampu ${lowercaseFirst(core)}`;
    const condensed = stripTrailingIncompleteWords(
      condenseGrammarSafe(base, Math.max(24, maxChars - 1))
    );
    return condensed ? `${condensed}.` : "";
  }

  return stripTrailingIncompleteWords(condenseGrammarSafe(capitalizeFirst(core), maxChars));
}

/** Validasi kaidah bahasa untuk CP/TP buatan pengguna di Builder Interaktif */
export function lintIndonesianAcademicText(text: string): string[] {
  const warnings: string[] = [];
  const trimmed = text.trim();
  if (!trimmed) return warnings;

  const words = trimmed.split(/\s+/).filter(Boolean);
  const first = words[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
  if (LEADING_CONJUNCTIONS.some((c) => c.replace(",", "") === first)) {
    warnings.push(
      `Kalimat sebaiknya tidak dimulai kata hubung ("${first}"). Gunakan subjek "Peserta didik mampu..." atau langsung kata kerja operasional.`
    );
  }
  const lastRaw = words[words.length - 1] ?? "";
  const prevRaw = words.length > 1 ? words[words.length - 2] : undefined;
  if (isIncompleteTrailingToken(lastRaw, prevRaw)) {
    warnings.push(
      `Kalimat tidak boleh berakhir dengan kata hubung, preposisi, atau predikat menggantung ("${lastRaw}"). Lengkapi objek atau akhiri dengan kata utuh.`
    );
  }
  if (trimmed.length < 20) {
    warnings.push("Kalimat terlalu singkat; tambahkan lingkup materi agar tujuan pembelajaran jelas.");
  }
  if (/\s{2,}/.test(trimmed)) {
    warnings.push("Terdapat spasi ganda di dalam kalimat.");
  }
  return warnings;
}

export function generateTpPreviewFromCp(params: {
  cpText: string;
  sourceCpCode?: string | null;
  sourceElement?: string | null;
  subjectCode: string;
  grades: { id: number; grade_number: number; label: string }[];
  existingCodesByGrade: Record<number, string[]>;
  semesterMode: "SEMESTER_1" | "SEMESTER_2" | "AUTO_SPLIT";
  activeSemester?: 1 | 2;
  maxChars: number;
  style: "RAPOR" | "ATP";
}): GeneratedTpPreview {
  const normalized = stripCpPreamble(params.cpText);
  const initialClauses = splitClausesSmart(normalized, params.maxChars, params.style);
  const clauses = initialClauses.flatMap((c) =>
    splitClauseToFitMaxChars(c, params.style, params.maxChars)
  );
  const sortedGrades = [...params.grades].sort((a, b) => a.grade_number - b.grade_number);

  if (sortedGrades.length === 0 || clauses.length === 0) {
    return {
      source_cp_code: params.sourceCpCode ?? null,
      source_element: params.sourceElement ?? null,
      source_text: params.cpText,
      items: [],
    };
  }

  const seqMap = new Map<number, number>();
  for (const g of sortedGrades) {
    let maxN = 0;
    for (const c of params.existingCodesByGrade[g.id] ?? []) {
      const numMatch = c.match(/(\d+)\s*$/);
      const parsed = numMatch ? Number.parseInt(numMatch[1], 10) : NaN;
      if (Number.isFinite(parsed) && parsed > maxN) maxN = parsed;
    }
    seqMap.set(g.id, maxN);
  }

  const perGradeSlots: number[][] = sortedGrades.map(() => []);
  for (let idx = 0; idx < clauses.length; idx++) {
    const gIdx = Math.min(
      sortedGrades.length - 1,
      Math.floor((idx * sortedGrades.length) / clauses.length)
    );
    perGradeSlots[gIdx].push(idx);
  }

  const items: GeneratedTpItem[] = [];
  for (let gIdx = 0; gIdx < perGradeSlots.length; gIdx++) {
    const grade = sortedGrades[gIdx];
    const slotClauses = perGradeSlots[gIdx].map((idx) => clauses[idx]);
    const minCount =
      params.semesterMode === "AUTO_SPLIT" && slotClauses.length >= 2 ? 2 : 1;
    const optimizedClauses = mergeShortClausesToMaximize(
      slotClauses,
      params.style,
      params.maxChars,
      minCount
    );

    for (let pos = 0; pos < optimizedClauses.length; pos++) {
      const clause = optimizedClauses[pos];
      const { competency, taxonomyLevel, materialScope } = extractCompetencyAndScope(clause);
      const description = formatTpSentence(
        clause,
        params.style,
        params.maxChars,
        params.sourceElement
      );
      if (!description) continue;

      let targetSemester = 1;
      if (params.semesterMode === "SEMESTER_2") {
        targetSemester = 2;
      } else if (params.semesterMode === "AUTO_SPLIT") {
        if (optimizedClauses.length <= 1) {
          targetSemester =
            params.activeSemester ?? (gIdx % 2 === 0 ? 1 : 2);
        } else {
          targetSemester = pos < Math.ceil(optimizedClauses.length / 2) ? 1 : 2;
        }
      }

      const nextSeq = (seqMap.get(grade.id) ?? 0) + 1;
      seqMap.set(grade.id, nextSeq);

      items.push({
        tp_code: `TP.${params.subjectCode}.${grade.grade_number}.${nextSeq}`,
        grade_level_id: grade.id,
        grade_label: grade.label,
        target_semester: targetSemester,
        competency,
        taxonomy_level: taxonomyLevel,
        material_scope: materialScope,
        description,
        char_count: description.length,
      });
    }
  }

  return {
    source_cp_code: params.sourceCpCode ?? null,
    source_element: params.sourceElement ?? null,
    source_text: params.cpText,
    items,
  };
}
