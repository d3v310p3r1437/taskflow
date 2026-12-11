/** Pure rules of the planning module (RM-01a): periods, fulfilment %, weights, status transitions. */

import type { PlanPeriodType } from "@/db/schema/plans";

export type Check = { ok: true } | { ok: false; error: string };

/** Fulfilment % is capped here (DB CHECK 0–200): an over-achievement is visible but bounded. */
export const MAX_FULFILLMENT_PCT = 200;

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1–12

/** Start / end date ("yyyy-MM-dd") of a plan period. */
export function planPeriodDates(type: PlanPeriodType, year: number, quarter?: number | null, month?: number | null): { start: string; end: string } {
  if (type === "yearly") return { start: `${year}-01-01`, end: `${year}-12-31` };
  if (type === "quarterly") {
    const q = quarter ?? 1;
    const m1 = (q - 1) * 3 + 1;
    const m3 = m1 + 2;
    return { start: `${year}-${pad(m1)}-01`, end: `${year}-${pad(m3)}-${pad(lastDay(year, m3))}` };
  }
  const m = month ?? 1;
  return { start: `${year}-${pad(m)}-01`, end: `${year}-${pad(m)}-${pad(lastDay(year, m))}` };
}

/** Short label: "2026 он", "2026 III улирал", "2026-03 сар". */
export function planPeriodLabel(type: PlanPeriodType, year: number, quarter?: number | null, month?: number | null): string {
  if (type === "yearly") return `${year} он`;
  if (type === "quarterly") return `${year} ${["I", "II", "III", "IV"][(quarter ?? 1) - 1]} улирал`;
  return `${year}-${pad(month ?? 1)} сар`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Fulfilment % of a report. With a numeric target the % is actual ÷ target (auto); without one the
 * reporter enters it. Returns an error when the needed input is missing.
 */
export function fulfillmentPercentage(
  targetValue: number | null,
  actualValue: number | null,
  manualPct: number | null,
): { ok: true; pct: number } | { ok: false; error: string } {
  if (targetValue != null && targetValue > 0) {
    if (actualValue == null) return { ok: false, error: "Бодит утгыг оруулна уу." };
    if (actualValue < 0) return { ok: false, error: "Бодит утга сөрөг байж болохгүй." };
    return { ok: true, pct: Math.min(MAX_FULFILLMENT_PCT, round2((actualValue / targetValue) * 100)) };
  }
  if (manualPct == null) return { ok: false, error: "Биелэлтийн хувийг оруулна уу." };
  if (manualPct < 0 || manualPct > MAX_FULFILLMENT_PCT) return { ok: false, error: `Биелэлтийн хувь 0–${MAX_FULFILLMENT_PCT} байна.` };
  return { ok: true, pct: round2(manualPct) };
}

/**
 * Phase 3B: in a weighted plan every sibling group (items with the same parent) must sum to 100.
 * Returns the groups that do not (parentId null = top level) with their sum.
 */
export function weightProblems(items: { id: string; parentId: string | null; weight: number }[]): { parentId: string | null; sum: number }[] {
  const sums = new Map<string | null, number>();
  for (const i of items) sums.set(i.parentId, round2((sums.get(i.parentId) ?? 0) + i.weight));
  return [...sums].filter(([, sum]) => Math.abs(sum - 100) > 0.001).map(([parentId, sum]) => ({ parentId, sum }));
}

/** draft → active → closed; no way back (no hard delete either). */
export const PLAN_TRANSITIONS: Record<string, readonly string[]> = { draft: ["active"], active: ["closed"], closed: [] };

export function checkPlanTransition(
  from: string,
  to: string,
  ctx: { itemCount: number; usesWeighting: boolean; weightProblemCount: number; unassignedCount: number },
): Check {
  if (!(PLAN_TRANSITIONS[from] ?? []).includes(to)) return { ok: false, error: "Төлөвлөгөөний төлөвийг ингэж өөрчлөх боломжгүй." };
  if (to === "active") {
    if (ctx.itemCount === 0) return { ok: false, error: "Дор хаяж нэг зорилт нэмнэ үү." };
    if (ctx.unassignedCount > 0) return { ok: false, error: `${ctx.unassignedCount} зорилтод хариуцагч оноогоогүй байна.` };
    if (ctx.usesWeighting && ctx.weightProblemCount > 0) return { ok: false, error: "Зорилтуудын жингийн нийлбэр 100 биш байна." };
  }
  return { ok: true };
}

/** Items can be structurally edited (added) until the plan is closed; deleted only while draft. */
export function checkItemEdit(planStatus: string, action: "edit" | "delete"): Check {
  if (planStatus === "closed") return { ok: false, error: "Хаагдсан төлөвлөгөөг засах боломжгүй." };
  if (action === "delete" && planStatus !== "draft") return { ok: false, error: "Идэвхтэй төлөвлөгөөний зорилтыг устгахгүй." };
  return { ok: true };
}

/** A report is written for an active plan only; draft → submitted by the reporter. */
export function checkReport(planStatus: string, openStatus: string | null): Check {
  if (planStatus !== "active") return { ok: false, error: "Зөвхөн идэвхтэй төлөвлөгөөнд биелэлт илгээнэ." };
  if (openStatus === "submitted") return { ok: false, error: "Өмнөх биелэлт хянагдаж байна." };
  return { ok: true };
}

export function checkReview(status: string): Check {
  if (status !== "submitted") return { ok: false, error: "Зөвхөн хянагдаж буй биелэлтийг шийднэ." };
  return { ok: true };
}

/** Item status after a decision: an approved report of ≥100% completes it. */
export function itemStatusAfter(event: "submitted" | "approved", pct: number, current: string): string {
  if (event === "approved" && pct >= 100) return "done";
  return current === "done" && event === "submitted" ? "done" : "in_progress";
}
