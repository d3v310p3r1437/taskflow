import { db } from "@/db";
import { eq } from "drizzle-orm";
import { evaluationCriteria, gradeScale, EVAL_CRITERIA_KEYS, GRADE_LETTERS, type EvalCriteriaKey, type GradeLetter } from "@/db/schema/evaluation-config";
import { DEFAULT_GRADES, DEFAULT_WEIGHTS, type CriteriaWeights, type GradeBand } from "./composite";

export type EvalConfig = { weights: CriteriaWeights; grades: GradeBand[]; isDefault: boolean };

/** The org's weights + grade scale; code defaults until the org saves its own (no seed needed). */
export async function getEvalConfig(orgId: string): Promise<EvalConfig> {
  const [crit, grades] = await Promise.all([
    db.select({ key: evaluationCriteria.key, weight: evaluationCriteria.weight }).from(evaluationCriteria).where(eq(evaluationCriteria.organizationId, orgId)),
    db.select({ grade: gradeScale.grade, min: gradeScale.minScore, max: gradeScale.maxScore }).from(gradeScale).where(eq(gradeScale.organizationId, orgId)),
  ]);
  const weights: CriteriaWeights = { ...DEFAULT_WEIGHTS };
  for (const c of crit) if ((EVAL_CRITERIA_KEYS as readonly string[]).includes(c.key)) weights[c.key as EvalCriteriaKey] = Number(c.weight);
  const bands: GradeBand[] = grades.length === 0 ? DEFAULT_GRADES
    : GRADE_LETTERS.map((g) => grades.find((r) => r.grade === g)).filter((r): r is NonNullable<typeof r> => !!r)
        .map((r) => ({ grade: r.grade as GradeLetter, min: r.min, max: r.max }));
  return { weights, grades: bands, isDefault: crit.length === 0 && grades.length === 0 };
}
