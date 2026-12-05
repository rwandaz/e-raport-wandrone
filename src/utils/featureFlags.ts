import type { AdminUserRecord, FeatureKey, UserSession } from "../types";

export interface ControlledFeatureMeta {
  key: FeatureKey;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
}

export const CONTROLLED_FEATURES: readonly ControlledFeatureMeta[] = [
  {
    key: "erapor_live_sync",
    label: "Sinkronisasi Live e-Rapor SD",
    shortLabel: "Live Sync",
    badge: "UJI COBA",
    description:
      "Sinkronisasi langsung 2-tab & Tab Bayangan dengan aplikasi e-Rapor SD Dapodik melalui Ekstensi Chrome Bridge.",
  },
] as const;

export const CONTROLLED_FEATURE_KEYS: readonly FeatureKey[] = CONTROLLED_FEATURES.map(
  (f) => f.key
);

export function normalizeEnabledFeatures(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "boolean") {
      result[k] = v;
    }
  }
  return result;
}

/**
 * Semua fitur terkontrol default-nya TERSEMBUNYI (false) untuk semua akun,
 * termasuk Super Admin, hingga diaktifkan secara eksplisit di Panel Admin.
 */
export function hasFeatureAccess(
  subject: Pick<UserSession, "enabled_features"> | Pick<AdminUserRecord, "enabled_features"> | null | undefined,
  featureKey: FeatureKey
): boolean {
  if (!subject?.enabled_features) return false;
  return subject.enabled_features[featureKey] === true;
}
