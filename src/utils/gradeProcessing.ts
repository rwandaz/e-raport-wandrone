import type {
  AssessmentColumn,
  ComputedGradeSummary,
  GradeRoundingMode,
  GradeWeightConfig,
  GradebookStudentRow,
} from "../types";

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
    rounding_mode: "ROUND",
  };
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
 * Merekomendasikan TP Tercapai Optimal (T) dan TP Perlu Peningkatan (R)
 * berdasarkan rata-rata skor Sumatif Lingkup Materi per TP dan interval KKTP.
 */
export function recommendTpFlags(
  tpAverages: { tpId: string; avg: number }[],
  finalScore: number | null,
  kktpThreshold: number
): { optimalTpIds: string[]; improvementTpIds: string[] } {
  if (finalScore === null || tpAverages.length === 0) {
    return { optimalTpIds: [], improvementTpIds: [] };
  }

  if (finalScore === 100) {
    return {
      optimalTpIds: tpAverages.map((item) => item.tpId),
      improvementTpIds: [],
    };
  }

  const sorted = [...tpAverages].sort((a, b) => b.avg - a.avg);
  let optimalTpIds = sorted
    .filter((item) => item.avg >= kktpThreshold)
    .map((item) => item.tpId);
  let improvementTpIds = sorted
    .filter((item) => item.avg < kktpThreshold)
    .map((item) => item.tpId);

  if (optimalTpIds.length === 0) {
    optimalTpIds = [sorted[0].tpId];
    improvementTpIds = sorted.slice(1).map((item) => item.tpId);
  }

  // E-Daport Dapodik mewajibkan >= 1 T dan >= 1 R apabila nilai < 100 dan ada >= 2 TP
  if (improvementTpIds.length === 0 && sorted.length >= 2) {
    const lowestTpId = sorted[sorted.length - 1].tpId;
    improvementTpIds = [lowestTpId];
    optimalTpIds = optimalTpIds.filter((id) => id !== lowestTpId);
  }

  return { optimalTpIds, improvementTpIds };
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
  const { optimalTpIds, improvementTpIds } = recommendTpFlags(
    tpAverages,
    finalScore,
    config.kktp_threshold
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
