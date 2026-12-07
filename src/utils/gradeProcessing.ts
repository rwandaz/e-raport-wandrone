import type {
  AssessmentColumn,
  ComputedGradeSummary,
  GradeRoundingMode,
  GradeWeightConfig,
  GradebookStudentRow,
} from "../types";
import { condenseGrammarSafe } from "./tpGenerator";

const DESC_PROPER_NOUN_STARTS = new Set([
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
  "islam",
  "kristen",
  "katolik",
  "hindu",
  "khonghucu",
]);

export function formatTpForSentence(tpDesc: string | null | undefined): string {
  if (!tpDesc) return "";
  let s = tpDesc.trim().replace(/[.,;:!?]+$/, "").trim();
  const prefixes = [
    "peserta didik diharapkan mampu ",
    "peserta didik diharapkan dapat ",
    "peserta didik mampu ",
    "peserta didik dapat ",
    "peserta didik ",
    "murid mampu ",
    "murid dapat ",
    "murid ",
    "siswa mampu ",
    "siswa dapat ",
    "siswa ",
  ];
  const lower = s.toLowerCase();
  for (const p of prefixes) {
    if (lower.startsWith(p)) {
      s = s.slice(p.length).trim();
      break;
    }
  }
  if (!s) return "";
  const firstTok = (s.split(/\s+/)[0] || "").replace(/^[^a-zA-Z'-]+|[^a-zA-Z'-]+$/g, "");
  const isAcronym =
    firstTok.length >= 2 &&
    firstTok === firstTok.toUpperCase() &&
    /[A-Z]/.test(firstTok);
  if (isAcronym || DESC_PROPER_NOUN_STARTS.has(firstTok.toLowerCase())) {
    return s;
  }
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function buildSplitDescriptions(
  optimalDescs: string[],
  improvementDescs: string[],
  score?: number | null
): { highest: string | null; lowest: string | null } {
  const cleanOpt = Array.from(
    new Set(optimalDescs.map((d) => formatTpForSentence(d)).filter(Boolean))
  );
  const cleanImp = Array.from(
    new Set(
      improvementDescs
        .map((d) => formatTpForSentence(d))
        .filter((d) => Boolean(d) && !cleanOpt.includes(d))
    )
  );

  const isLowScore = score !== null && score !== undefined && score < 70;
  const praisePhrase =
    score === null || score === undefined || score >= 90
      ? "dengan sangat baik"
      : score >= 80
      ? "dengan baik"
      : "dengan cukup baik";

  const cap300 = (raw: string): string => {
    if (raw.length <= 300) return raw;
    const body = condenseGrammarSafe(raw.replace(/\.$/, ""), 299);
    return body ? `${body}.` : raw.slice(0, 300);
  };

  const highest =
    cleanOpt.length > 0
      ? cap300(
          isLowScore
            ? `Menunjukkan penguasaan yang perlu bimbingan dalam hal ${cleanOpt.join("; ")}.`
            : `Mencapai Kompetensi ${praisePhrase} dalam hal ${cleanOpt.join("; ")}.`
        )
      : null;
  const lowest =
    cleanImp.length > 0
      ? cap300(`Perlu peningkatan dalam hal ${cleanImp.join("; ")}.`)
      : null;
  return { highest, lowest };
}

export function createDefaultGradeWeightConfig(
  academicYearId: string,
  classGroupId: string,
  subjectId: string
): GradeWeightConfig {
  return {
    academic_year_id: academicYearId,
    class_group_id: classGroupId,
    subject_id: subjectId,
    calculation_mode: "AVERAGE_SUMATIF",
    weight_slm: 60,
    weight_sts: 20,
    weight_sas: 20,
    kktp_threshold: 75,
    kktp_high_threshold: 85,
    require_min_one_r: true,
    rounding_mode: "ROUND",
  };
}

/**
 * Menghitung batas default TP Optimal (T) dari Acuan KKTP rendah bila belum diatur:
 *  - < kktpThreshold                 => Perlu Peningkatan (R)
 *  - kktpThreshold .. optimalCutoff  => Tuntas cukup / netral (tidak masuk deskripsi)
 *  - >= optimalCutoff                => Tercapai Optimal (T)
 */
export function computeKktpOptimalCutoff(kktpThreshold: number): number {
  const clamped = Math.max(50, Math.min(98, Math.round(kktpThreshold)));
  return Math.min(98, clamped + 10);
}

export function roundGradeScore(value: number, mode: GradeRoundingMode): number {
  const rounded =
    mode === "CEIL"
      ? Math.ceil(value)
      : mode === "FLOOR"
      ? Math.floor(value)
      : Math.round(value);
  return Math.max(0, Math.min(100, rounded));
}

export function computeGradePredicate(score: number | null | undefined): string | null {
  if (score === null || score === undefined || !Number.isFinite(score)) return null;
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  return "D";
}

export function computePredicateDescriptor(score: number | null | undefined): string {
  const pred = computeGradePredicate(score);
  if (!pred) return "-";
  if (pred === "A") return "A (Sangat Baik)";
  if (pred === "B") return "B (Baik)";
  if (pred === "C") return "C (Cukup)";
  return "D (Perlu Bimbingan)";
}

/**
 * Merekomendasikan TP Tercapai Optimal (T), Tuntas Cukup/Netral, dan TP Perlu Peningkatan (R)
 * berdasarkan rata-rata skor Sumatif Lingkup Materi per TP dan interval KKTP.
 * TP pada zona netral tidak masuk ke T/R maupun deskripsi rapor untuk menghemat ruang.
 */
export function recommendTpFlags(
  tpAverages: { tpId: string; avg: number }[],
  finalScore: number | null,
  kktpThreshold: number,
  requireMinOneR = true,
  kktpHighThreshold?: number
): { optimalTpIds: string[]; neutralTpIds: string[]; improvementTpIds: string[] } {
  if (finalScore === null || tpAverages.length === 0) {
    return { optimalTpIds: [], neutralTpIds: [], improvementTpIds: [] };
  }

  if (finalScore === 100) {
    return {
      optimalTpIds: tpAverages.map((item) => item.tpId),
      neutralTpIds: [],
      improvementTpIds: [],
    };
  }

  const sorted = [...tpAverages].sort((a, b) => b.avg - a.avg);
  const low = Math.max(50, Math.min(98, Math.round(kktpThreshold)));
  const high = Math.max(
    low,
    Math.min(98, Math.round(kktpHighThreshold ?? computeKktpOptimalCutoff(low)))
  );

  let optimalTpIds = sorted
    .filter((item) => item.avg >= high)
    .map((item) => item.tpId);
  let improvementTpIds = sorted
    .filter((item) => item.avg < low)
    .map((item) => item.tpId);
  let neutralTpIds = sorted
    .filter((item) => item.avg >= low && item.avg < high)
    .map((item) => item.tpId);

  if (optimalTpIds.length === 0) {
    const bestId = sorted[0].tpId;
    optimalTpIds = [bestId];
    neutralTpIds = neutralTpIds.filter((id) => id !== bestId);
    improvementTpIds = improvementTpIds.filter((id) => id !== bestId);
  }

  // Opsi kompatibilitas E-Raport Dapodik (f_nilai): minimal 1 T dan 1 R apabila nilai < 100 dan ada >= 2 TP
  if (requireMinOneR && improvementTpIds.length === 0 && sorted.length >= 2) {
    const lowestTpId = sorted[sorted.length - 1].tpId;
    improvementTpIds = [lowestTpId];
    optimalTpIds = optimalTpIds.filter((id) => id !== lowestTpId);
    neutralTpIds = neutralTpIds.filter((id) => id !== lowestTpId);
  }

  return { optimalTpIds, neutralTpIds, improvementTpIds };
}

/**
 * Menghitung Nilai Akhir Rapor & rekomendasi T/R siswa dari daftar kolom asesmen.
 * Kolom FORMATIF selalu diabaikan dari perhitungan angka rapor sesuai PPA Kemendikdasmen.
 */
export function computeGradebookRow(
  assessments: AssessmentColumn[],
  scores: Record<string, number | null | undefined>,
  config: GradeWeightConfig,
  validTpIds?: Set<string>
): ComputedGradeSummary {
  const slmCols = assessments.filter((a) => a.category === "SUMATIF_TP");
  const stsCols = assessments.filter((a) => a.category === "STS");
  const sasCols = assessments.filter((a) => a.category === "SAS");

  const tpBuckets = new Map<string, number[]>();
  const unlinkedSlmScores: number[] = [];

  for (const col of slmCols) {
    const raw = scores[col.id];
    if (raw === null || raw === undefined || !Number.isFinite(raw)) continue;
    if (col.tp_id && (!validTpIds || validTpIds.has(col.tp_id))) {
      const bucket = tpBuckets.get(col.tp_id) ?? [];
      bucket.push(raw);
      tpBuckets.set(col.tp_id, bucket);
    } else {
      unlinkedSlmScores.push(raw);
    }
  }

  const tpAverages: { tpId: string; avg: number }[] = [];
  tpBuckets.forEach((vals, tpId) => {
    const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
    tpAverages.push({ tpId, avg });
  });

  const slmPerUnitScores = [...tpAverages.map((t) => t.avg), ...unlinkedSlmScores];
  const slmAverage =
    slmPerUnitScores.length > 0
      ? slmPerUnitScores.reduce((acc, v) => acc + v, 0) / slmPerUnitScores.length
      : null;

  const avgCols = (cols: AssessmentColumn[]): number | null => {
    const vals: number[] = [];
    for (const c of cols) {
      const raw = scores[c.id];
      if (raw !== null && raw !== undefined && Number.isFinite(raw)) {
        vals.push(raw);
      }
    }
    if (vals.length === 0) return null;
    return vals.reduce((acc, v) => acc + v, 0) / vals.length;
  };

  const stsAverage = avgCols(stsCols);
  const sasAverage = avgCols(sasCols);

  let rawFinal: number | null = null;
  if (config.calculation_mode === "AVERAGE_SUMATIF") {
    const allUnits: number[] = [...slmPerUnitScores];
    if (stsAverage !== null) allUnits.push(stsAverage);
    if (sasAverage !== null) allUnits.push(sasAverage);
    if (allUnits.length > 0) {
      rawFinal = allUnits.reduce((acc, v) => acc + v, 0) / allUnits.length;
    }
  } else {
    const parts: { value: number; weight: number }[] = [];
    const wSlm = Math.max(0, Number(config.weight_slm) || 0);
    const wSts = Math.max(0, Number(config.weight_sts) || 0);
    const wSas = Math.max(0, Number(config.weight_sas) || 0);
    if (slmAverage !== null && wSlm > 0) parts.push({ value: slmAverage, weight: wSlm });
    if (stsAverage !== null && wSts > 0) parts.push({ value: stsAverage, weight: wSts });
    if (sasAverage !== null && wSas > 0) parts.push({ value: sasAverage, weight: wSas });
    const totalWeight = parts.reduce((acc, p) => acc + p.weight, 0);
    if (totalWeight > 0) {
      rawFinal =
        parts.reduce((acc, p) => acc + p.value * p.weight, 0) / totalWeight;
    }
  }

  const finalScore =
    rawFinal !== null ? roundGradeScore(rawFinal, config.rounding_mode) : null;
  const predicate = computeGradePredicate(finalScore);
  const { optimalTpIds, neutralTpIds, improvementTpIds } = recommendTpFlags(
    tpAverages,
    finalScore,
    config.kktp_threshold,
    config.require_min_one_r ?? true,
    config.kktp_high_threshold
  );

  const missingSumatifCount = assessments
    .filter((a) => a.category !== "FORMATIF")
    .filter((a) => {
      const v = scores[a.id];
      return v === null || v === undefined || !Number.isFinite(v);
    }).length;

  return {
    finalScore,
    predicate,
    optimalTpIds,
    neutralTpIds,
    improvementTpIds,
    missingSumatifCount,
    slmAverage,
    stsAverage,
    sasAverage,
  };
}

export interface ColumnStatSummary {
  avg: number | null;
  max: number | null;
  min: number | null;
  count: number;
}

export function computeGradebookStats(
  assessments: AssessmentColumn[],
  rows: GradebookStudentRow[],
  config: GradeWeightConfig,
  validTpIds?: Set<string>
): {
  colStats: Record<string, ColumnStatSummary>;
  finalStats: ColumnStatSummary;
} {
  const colStats: Record<string, ColumnStatSummary> = {};
  for (const col of assessments) {
    const vals: number[] = [];
    for (const r of rows) {
      const v = r.scores[col.id];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        vals.push(v);
      }
    }
    colStats[col.id] =
      vals.length > 0
        ? {
            avg: vals.reduce((a, b) => a + b, 0) / vals.length,
            max: Math.max(...vals),
            min: Math.min(...vals),
            count: vals.length,
          }
        : { avg: null, max: null, min: null, count: 0 };
  }

  const finalVals: number[] = [];
  for (const r of rows) {
    const res = computeGradebookRow(assessments, r.scores, config, validTpIds);
    if (res.finalScore !== null) finalVals.push(res.finalScore);
  }
  const finalStats: ColumnStatSummary =
    finalVals.length > 0
      ? {
          avg: finalVals.reduce((a, b) => a + b, 0) / finalVals.length,
          max: Math.max(...finalVals),
          min: Math.min(...finalVals),
          count: finalVals.length,
        }
      : { avg: null, max: null, min: null, count: 0 };

  return { colStats, finalStats };
}
