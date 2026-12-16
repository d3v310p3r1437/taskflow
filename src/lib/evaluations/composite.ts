import { EVAL_CRITERIA_KEYS, GRADE_LETTERS, type EvalCriteriaKey, type GradeLetter } from "@/db/schema/evaluation-config";
import type { ModuleKey } from "@/lib/modules/registry";

/** RM-01b: the composite performance score (a suggestion — the manager's final score is official). */

export type CriteriaWeights = Record<EvalCriteriaKey, number>;
export type GradeBand = { grade: GradeLetter; min: number; max: number };

export const DEFAULT_WEIGHTS: CriteriaWeights = { plan_fulfillment: 70, meeting_assignments: 30 };
export const DEFAULT_GRADES: GradeBand[] = [
  { grade: "A", min: 90, max: 100 },
  { grade: "B", min: 80, max: 89 },
  { grade: "C", min: 70, max: 79 },
  { grade: "D", min: 60, max: 69 },
  { grade: "F", min: 0, max: 59 },
];

/** A larger deviation of the final score from the suggestion needs a written reason. */
export const MAX_SILENT_DEVIATION = 10;

/**
 * Per-item fulfilment counts up to 100% — over-delivery on one target does not cover another.
 * Items of a weighted plan carry their tree weight (`weight`); unweighted plans (weight null) count each
 * item equally. Each plan gives one average; plans are averaged with equal weight.
 */
export type PlanItemPct = { planId: string; weight: number | null; pct: number };
export function planFulfillmentPct(items: PlanItemPct[]): number | null {
  if (items.length === 0) return null;
  const byPlan = new Map<string, PlanItemPct[]>();
  for (const it of items) byPlan.set(it.planId, [...(byPlan.get(it.planId) ?? []), it]);
  const planAvgs: number[] = [];
  for (const list of byPlan.values()) {
    const w = (it: PlanItemPct) => (it.weight == null ? 1 : it.weight);
    const total = list.reduce((s, it) => s + w(it), 0);
    const avg = total > 0
      ? list.reduce((s, it) => s + Math.min(100, Math.max(0, it.pct)) * w(it), 0) / total
      : list.reduce((s, it) => s + Math.min(100, Math.max(0, it.pct)), 0) / list.length;
    planAvgs.push(avg);
  }
  return Math.round((planAvgs.reduce((s, v) => s + v, 0) / planAvgs.length) * 10) / 10;
}

export type CompositePart = { key: EvalCriteriaKey; value: number | null; weight: number; effectiveWeight: number };
export type CompositeResult = { score: number | null; grade: GradeLetter | null; parts: CompositePart[]; redistributed: boolean };

/** RM-23: the module each criterion's value comes from. */
export const CRITERIA_SOURCE_MODULE: Record<EvalCriteriaKey, ModuleKey> = {
  plan_fulfillment: "plans",
  meeting_assignments: "meetings",
};

/**
 * RM-23: a criterion whose source module is off for the org counts as "no data" (null), so
 * compositeScore spreads its weight over the remaining criteria.
 */
export function withDisabledCriteria(
  values: Record<EvalCriteriaKey, number | null>,
  enabled: ReadonlySet<ModuleKey>,
): Record<EvalCriteriaKey, number | null> {
  return Object.fromEntries(
    EVAL_CRITERIA_KEYS.map((k) => [k, enabled.has(CRITERIA_SOURCE_MODULE[k]) ? values[k] : null]),
  ) as Record<EvalCriteriaKey, number | null>;
}

/**
 * Weighted sum of the parts that have data; a missing part's weight is spread over the others
 * (user decision). No part with data (or all weights 0) → no suggestion.
 */
export function compositeScore(values: Record<EvalCriteriaKey, number | null>, weights: CriteriaWeights, grades: GradeBand[]): CompositeResult {
  const present = EVAL_CRITERIA_KEYS.filter((k) => values[k] != null && weights[k] > 0);
  const total = present.reduce((s, k) => s + weights[k], 0);
  const parts = EVAL_CRITERIA_KEYS.map((k) => ({
    key: k, value: values[k], weight: weights[k],
    effectiveWeight: total > 0 && present.includes(k) ? Math.round((weights[k] / total) * 1000) / 10 : 0,
  }));
  if (total === 0) return { score: null, grade: null, parts, redistributed: false };
  const raw = present.reduce((s, k) => s + Math.min(100, Math.max(0, values[k]!)) * weights[k], 0) / total;
  const score = Math.round(raw);
  return { score, grade: gradeFor(score, grades), parts, redistributed: present.length < EVAL_CRITERIA_KEYS.filter((k) => weights[k] > 0).length };
}

export function gradeFor(score: number, grades: GradeBand[]): GradeLetter | null {
  const s = Math.round(score);
  return grades.find((g) => s >= g.min && s <= g.max)?.grade ?? null;
}

export function needsDeviationReason(finalScore: number, suggested: number | null): boolean {
  return suggested != null && Math.abs(finalScore - suggested) > MAX_SILENT_DEVIATION;
}

export function weightsProblem(w: CriteriaWeights): string | null {
  const sum = EVAL_CRITERIA_KEYS.reduce((s, k) => s + w[k], 0);
  return Math.abs(sum - 100) > 0.001 ? `Жингийн нийлбэр 100 байх ёстой (одоо ${sum}).` : null;
}

/** Overlaps are errors; gaps (scores that get no grade) are warnings. */
export function gradeScaleProblems(bands: GradeBand[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const b of bands) if (b.min > b.max) errors.push(`${b.grade}: доод оноо дээд онооноос их байна.`);
  const sorted = [...bands].sort((a, b) => a.min - b.min);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1], cur = sorted[i];
    if (cur.min <= prev.max) errors.push(`${prev.grade} ба ${cur.grade} давхцаж байна.`);
    else if (cur.min > prev.max + 1) warnings.push(`${prev.max + 1}–${cur.min - 1} онооноос үнэлгээ гарахгүй.`);
  }
  if (sorted.length && sorted[0].min > 0) warnings.push(`0–${sorted[0].min - 1} онооноос үнэлгээ гарахгүй.`);
  if (sorted.length && sorted[sorted.length - 1].max < 100) warnings.push(`${sorted[sorted.length - 1].max + 1}–100 онооноос үнэлгээ гарахгүй.`);
  return { errors, warnings };
}

export const ALL_GRADES = GRADE_LETTERS;
