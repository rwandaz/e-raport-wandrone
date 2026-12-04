import type { GeneratedTpItem, GeneratedTpPreview } from "../types";

const KKO_TAXONOMY: [string, string][] = [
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
];

const KKO_MAP = new Map<string, string>(KKO_TAXONOMY);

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
    .replace(/[●•]/g, "; ")
    .replace(/\s+/g, " ")
    .trim();

  const lower = text.toLowerCase();
  const idxDot = lower.indexOf("sebagai berikut.");
  const idxColon = lower.indexOf("sebagai berikut:");
  if (idxDot !== -1) {
    text = text.slice(idxDot + "sebagai berikut.".length).trim();
  } else if (idxColon !== -1) {
    text = text.slice(idxColon + "sebagai berikut:".length).trim();
  }

  const exIdx = text.indexOf("Contoh:");
  if (exIdx > 25) {
    text = text.slice(0, exIdx).trim();
  }
  return text;
}

function stripSubjectPrefix(clause: string): string {
  const prefixes = [
    "peserta didik mampu ",
    "peserta didik dapat ",
    "peserta didik ",
    "murid mampu ",
    "murid dapat ",
    "murid ",
    "siswa mampu ",
    "siswa dapat ",
    "mampu ",
    "dapat ",
  ];
  let current = clause.trim();
  let changed = true;
  while (changed) {
    changed = false;
    const lower = current.toLowerCase();
    for (const p of prefixes) {
      if (lower.startsWith(p)) {
        current = current.slice(p.length).trim();
        changed = true;
        break;
      }
    }
  }
  return current;
}

function splitClausesSmart(text: string): string[] {
  const primary = text
    .split(/[.;]/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 3);

  const result: string[] = [];
  for (const seg of primary) {
    const tokens = seg.split(/\s+/);
    let startIdx = 0;
    for (let i = 0; i < tokens.length; i++) {
      const tokClean = tokens[i].replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "").toLowerCase();
      const prevEndsComma = i > 0 && tokens[i - 1].endsWith(",");
      const isConj = tokClean === "serta" || (tokClean === "dan" && prevEndsComma);

      if (isConj && i - startIdx >= 4 && i + 1 < tokens.length) {
        const nextClean = stripSubjectPrefix(tokens.slice(i + 1).join(" "));
        const nextWords = nextClean.split(/\s+/).filter(Boolean);
        if (nextWords.length >= 3 && lookupKko(nextWords[0])) {
          const left = tokens
            .slice(startIdx, i)
            .join(" ")
            .replace(/,+$/, "")
            .trim();
          if (left.split(/\s+/).filter(Boolean).length >= 3) {
            result.push(left);
            startIdx = i + 1;
          }
        }
      }
    }
    const tail = tokens.slice(startIdx).join(" ").trim();
    if (tail.split(/\s+/).filter(Boolean).length >= 3) {
      result.push(tail);
    }
  }

  if (result.length === 0 && text.trim()) {
    result.push(text.trim());
  }
  return result;
}

function extractCompetencyAndScope(clause: string): {
  competency: string;
  taxonomyLevel: string;
  materialScope: string;
} {
  const clean = stripSubjectPrefix(clause);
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
    const first = words[0].replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "");
    const scope = words.slice(1).join(" ");
    return {
      competency: capitalizeFirst(first),
      taxonomyLevel: "Kompetensi Umum",
      materialScope: scope || clean,
    };
  }

  const scope = words.slice(idx).join(" ").trim();
  return {
    competency: verbs.join(", "),
    taxonomyLevel: taxonomy,
    materialScope: scope || clean,
  };
}

function truncateCleanly(text: string, maxChars: number): string {
  const cleaned = text.trim().replace(/[.;,]+$/, "").trim();
  if (cleaned.length <= maxChars) return cleaned;

  const slice = cleaned.slice(0, maxChars);
  const lastBreak = Math.max(slice.lastIndexOf(" "), slice.lastIndexOf(","));
  let truncated = (lastBreak > 10 ? slice.slice(0, lastBreak) : slice)
    .trim()
    .replace(/[,;]+$/, "")
    .trim();

  const dangling = new Set([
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
  ]);
  while (true) {
    const parts = truncated.split(/\s+/);
    const last = (parts[parts.length - 1] ?? "").toLowerCase();
    if (dangling.has(last) && parts.length > 2) {
      truncated = parts.slice(0, -1).join(" ").replace(/,+$/, "").trim();
      continue;
    }
    break;
  }
  return truncated;
}

function formatTpSentence(clause: string, style: "RAPOR" | "ATP", maxChars: number): string {
  const clean = stripSubjectPrefix(clause);
  if (style === "ATP") {
    const base = `Peserta didik mampu ${lowercaseFirst(clean)}`;
    return `${truncateCleanly(base, Math.max(20, maxChars - 1))}.`;
  }
  return truncateCleanly(capitalizeFirst(clean), maxChars);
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
    const gIdx = Math.min(sortedGrades.length - 1, Math.floor((idx * sortedGrades.length) / clauses.length));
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
