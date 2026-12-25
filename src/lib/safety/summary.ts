import type { HseKind, HseReportStatus, HseSeverity } from "@/db/schema/safety";
import { isAccident, isActive } from "./rules";

export type SafetyTotals = { total: number; active: number; closed: number; rejected: number; accidents: number; serious: number };
/** Rejected (unfounded) reports are left out of every figure but their own. */
export function safetyTotals(rows: readonly { kind: HseKind; severity: HseSeverity; status: HseReportStatus }[]): SafetyTotals {
  const real = rows.filter((r) => r.status !== "rejected");
  return {
    total: real.length,
    active: real.filter((r) => isActive(r.status)).length,
    closed: real.filter((r) => r.status === "closed").length,
    rejected: rows.length - real.length,
    accidents: real.filter((r) => isAccident(r.kind)).length,
    serious: real.filter((r) => r.severity === "high" || r.severity === "critical").length,
  };
}
