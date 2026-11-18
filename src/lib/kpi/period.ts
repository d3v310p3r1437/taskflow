import { isConsistentPeriod } from "@/lib/utils/period";

/** Q-10 / KPI-002: manual KPI values use fixed cycles only — a calendar month, quarter or year. */
export const KPI_MANUAL_PERIOD_TYPES = ["month", "quarter", "year"] as const;

export function isStandardKpiPeriod(periodStart: string, periodEnd: string): boolean {
  return KPI_MANUAL_PERIOD_TYPES.some((t) => isConsistentPeriod(t, periodStart, periodEnd));
}
