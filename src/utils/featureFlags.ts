import type { AccountRole, AdminUserRecord, FeatureKey, UserSession } from "../types";

export function isSuperAdminRole(role?: string | null): boolean {
  return role === "super_admin";
}

export function isAdminPanelRole(role?: string | null): boolean {
  return role === "super_admin" || role === "admin";
}

export function formatRoleLabel(role?: string | null, userFallback = "Guru"): string {
  if (role === "super_admin") return "Super Admin";
  if (role === "admin") return "Admin";
  return userFallback;
}

export function roleBadgeClass(role?: string | null): string {
  if (role === "super_admin") return "bg-[#0A0E16] text-[#2DD4BF] border border-[#0A0E16]";
  if (role === "admin") return "bg-indigo-100 text-indigo-900 border border-indigo-300";
  return "bg-slate-100 text-slate-800 border border-slate-300";
}

export function normalizeAccountRole(role?: string | null): AccountRole {
  if (role === "super_admin") return "super_admin";
  if (role === "admin") return "admin";
  return "user";
}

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
    label: "Sinkronisasi Live E-Raport Dapodik",
    shortLabel: "Live Sync",
    badge: "UJI COBA",
    description:
      "Sinkronisasi langsung 2-tab & Tab Bayangan dengan aplikasi E-Raport Dapodik melalui Ekstensi Chrome Bridge.",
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
