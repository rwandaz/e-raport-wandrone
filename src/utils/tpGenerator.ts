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
  ["merespons", "Keterampilan"],
  ["menjawab", "Keterampilan"],
  ["menanggapi", "Keterampilan"],
  ["menggambar", "Keterampilan"],
  ["memainkan", "Keterampilan"],
  ["menyanyikan", "Keterampilan"],
  ["melafazkan", "Keterampilan"],
];

const KKO_MAP = new Map<string, string>(KKO_TAXONOMY);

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
  "agar",
  "supaya",
  "maupun",
]);

function lookupKko(word: string): [string, string] | null {
  const clean = word.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "").toLowerCase();
  const tax = KKO_MAP.get(clean);
  return tax ? [clean, tax] : null;
}

function capitalizeFirst(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function lowercaseFirst(s: string): string {
  if (!s) return "";
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function stripCpPreamble(raw: string): string {
  let text = raw
    .replace(/[\r\n]+/g, " ")
    .replace(/[●•▪◦]/g, "; ")
    .replace(/\s+/g, " ")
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

  const lower = text.toLowerCase();
  const idxDot = lower.indexOf("sebagai berikut.");
  const idxColon = lower.indexOf("sebagai berikut:");
  if (idxDot !== -1 && idxDot < 160) {
    text = text.slice(idxDot + "sebagai berikut.".length).trim();
  } else if (idxColon !== -1 && idxColon < 160) {
    text = text.slice(idxColon + "sebagai berikut:".length).trim();
  }

  return text;
}

export function cleanClauseLinguistic(clause: string): string {
  let current = clause
    .replace(/\s+/g, " ")
    .replace(/^[,;:\-–—.\s]+|[,;:\-–—\s]+$/g, "")
    .trim();

  let changed = true;
  while (changed) {
    changed = false;
    const lower = current.toLowerCase();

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

  // Bersihkan spasi ganda sebelum tanda baca
  current = current
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/([,;:])([^\s])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

  return current;
}

function splitLongCompoundClause(clause: string): string[] {
  const words = clause.split(/\s+/).filter(Boolean);
  if (words.length < 10) return [clause];

  const out: string[] = [];
  let start = 0;

  for (let i = 3; i < words.length - 3; i++) {
    const rawTok = words[i].toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
    const prevEndsCommaOrSemi =
      words[i - 1].endsWith(",") || words[i - 1].endsWith(";");
    const isBoundaryConj =
      rawTok === "serta" ||
      rawTok === "sehingga" ||
      rawTok === "kemudian" ||
      rawTok === "lalu" ||
      (rawTok === "dan" && prevEndsCommaOrSemi) ||
      (rawTok === "atau" && prevEndsCommaOrSemi);

    if (!isBoundaryConj) continue;

    const restCleaned = cleanClauseLinguistic(words.slice(i + 1).join(" "));
    const restWords = restCleaned.split(/\s+/).filter(Boolean);
    // Hanya pecah jika segmen berikutnya diawali KKO jelas & cukup lengkap (minimal 4 kata)
    if (
      restWords.length >= 4 &&
      lookupKko(restWords[0]) &&
      i - start >= 4
    ) {
      const left = cleanClauseLinguistic(words.slice(start, i).join(" "));
      if (left.split(/\s+/).length >= 4) {
        out.push(left);
        start = i + 1;
      }
    }
  }

  const tail = cleanClauseLinguistic(words.slice(start).join(" "));
  if (tail.split(/\s+/).length >= 3) {
    out.push(tail);
  }
  return out.length > 0 ? out : [clause];
}

function splitClausesSmart(text: string): string[] {
  // Pisah pada titik, titik koma, atau nomor daftar
  const primary = text
    .split(/(?:\.\s+|\;\s*)/)
    .map((s) => cleanClauseLinguistic(s))
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 3);

  const result: string[] = [];
  for (const seg of primary) {
    for (const part of splitLongCompoundClause(seg)) {
      if (part.split(/\s+/).filter(Boolean).length >= 3) {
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
 * Memadatkan kalimat secara gramatikal tanpa memotong kata/klausa di tengah jalan.
 * Menghapus keterangan contoh tambahan terlebih dahulu, bukan memotong objek utama.
 */
export function condenseGrammarSafe(sentence: string, maxChars: number): string {
  let cleaned = sentence.trim().replace(/[.;,]+$/, "").trim();
  if (cleaned.length <= maxChars) return cleaned;

  // 1. Hapus sisipan dalam tanda kurung contoh: "(misalnya ...)" / "(antara lain ...)"
  const withoutParens = cleaned.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  if (withoutParens.length >= 25 && withoutParens.length <= maxChars) {
    return withoutParens;
  }
  if (withoutParens.length < cleaned.length && withoutParens.length >= 25) {
    cleaned = withoutParens;
  }

  // 2. Hapus klausa contoh atau perluasan opsional di ekor jika panjang melebihi batas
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
    if (idx > 32) {
      const candidate = cleaned.slice(0, idx).trim().replace(/[,;]+$/, "").trim();
      if (candidate.length <= maxChars) return candidate;
      cleaned = candidate;
    }
  }

  if (cleaned.length <= maxChars) return cleaned;

  // 3. Jika masih melebihi batas, potong hanya pada batas klausa (koma / kata "dengan"/"melalui"/"dalam")
  // bukan sembarang spasi yang meninggalkan kalimat menggantung
  const boundaryIdx = Math.max(
    cleaned.lastIndexOf(",", maxChars),
    cleaned.lastIndexOf(" melalui ", maxChars),
    cleaned.lastIndexOf(" berdasarkan ", maxChars),
    cleaned.lastIndexOf(" dengan ", maxChars)
  );

  if (boundaryIdx >= Math.max(30, Math.floor(maxChars * 0.6))) {
    let candidate = cleaned.slice(0, boundaryIdx).trim().replace(/[,;]+$/, "").trim();
    const parts = candidate.split(/\s+/);
    while (parts.length > 3 && TRAILING_INCOMPLETE.has(parts[parts.length - 1].toLowerCase())) {
      parts.pop();
    }
    candidate = parts.join(" ").replace(/[,;]+$/, "").trim();
    if (candidate.length >= 25) return candidate;
  }

  // 4. Utamakan keutuhan makna kalimat daripada memotong paksa kata kerja/objek utama
  const slice = cleaned.slice(0, maxChars + 25);
  const spaceBreak = slice.lastIndexOf(" ");
  let trimmed = (spaceBreak > 25 ? slice.slice(0, spaceBreak) : cleaned)
    .replace(/[,;]+$/, "")
    .trim();
  const words = trimmed.split(/\s+/);
  while (words.length > 3 && TRAILING_INCOMPLETE.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }
  return words.join(" ").replace(/[,;]+$/, "").trim();
}

function formatTpSentence(clause: string, style: "RAPOR" | "ATP", maxChars: number): string {
  let core = cleanClauseLinguistic(clause);
  if (!core) return "";

  // Pastikan klausa diawali kata kerja operasional jika ternyata dimulai kata benda
  const firstWord = core.split(/\s+/)[0] ?? "";
  if (!lookupKko(firstWord) && !/^(ber|me)/i.test(firstWord)) {
    core = `memahami ${lowercaseFirst(core)}`;
  }

  if (style === "ATP") {
    const base = `Peserta didik mampu ${lowercaseFirst(core)}`;
    const condensed = condenseGrammarSafe(base, Math.max(60, maxChars - 1));
    return `${condensed}.`;
  }

  return condenseGrammarSafe(capitalizeFirst(core), maxChars);
}

/** Validasi kaidah bahasa untuk CP/TP buatan pengguna di Builder Interaktif */
export function lintIndonesianAcademicText(text: string): string[] {
  const warnings: string[] = [];
  const trimmed = text.trim();
  if (!trimmed) return warnings;

  const first = trimmed.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
  if (LEADING_CONJUNCTIONS.some((c) => c.replace(",", "") === first)) {
    warnings.push(
      `Kalimat sebaiknya tidak dimulai kata hubung ("${first}"). Gunakan subjek "Peserta didik mampu..." atau langsung kata kerja operasional.`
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
  maxChars: number;
  style: "RAPOR" | "ATP";
}): GeneratedTpPreview {
  const normalized = stripCpPreamble(params.cpText);
  const clauses = splitClausesSmart(normalized);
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
      const last = c.split(".").pop() ?? "";
      const parsed = Number.parseInt(last, 10);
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
    const slotIndices = perGradeSlots[gIdx];

    for (let pos = 0; pos < slotIndices.length; pos++) {
      const clause = clauses[slotIndices[pos]];
      const { competency, taxonomyLevel, materialScope } = extractCompetencyAndScope(clause);
      const description = formatTpSentence(clause, params.style, params.maxChars);
      if (!description) continue;

      let targetSemester = 1;
      if (params.semesterMode === "SEMESTER_2") {
        targetSemester = 2;
      } else if (params.semesterMode === "AUTO_SPLIT") {
        if (slotIndices.length <= 1) {
          targetSemester = gIdx % 2 === 0 ? 1 : 2;
        } else {
          targetSemester = pos < Math.ceil(slotIndices.length / 2) ? 1 : 2;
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
