"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { eq } from "drizzle-orm";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { evaluationCriteria, gradeScale, EVAL_CRITERIA_KEYS } from "@/db/schema/evaluation-config";
import { evaluationConfigSchema } from "@/lib/validators/evaluation-config";
import { getEvalConfig, type EvalConfig } from "@/lib/evaluations/config";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors, logActionError, actionErrorMessage, type ActionResult } from "./types";

/** RM-01b: the org's composite-score weights and A–F scale (defaults until saved). */
export async function getEvaluationConfig(): Promise<ActionResult<EvalConfig>> {
  try {
    await requirePermission("evaluation-config:read");
    const orgId = await getSessionOrgId();
    return { ok: true, data: await getEvalConfig(orgId) };
  } catch (err) {
    logActionError("getEvaluationConfig", err);
    return { ok: false, error: actionErrorMessage(err, "Тохиргоо ачаалахад алдаа гарлаа.") };
  }
}

/** Replaces the org's weights and grade scale (only future evaluations; completed ones keep their snapshot). */
export async function saveEvaluationConfig(raw: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission("evaluation-config:update");
    const orgId = await getSessionOrgId();
    const parsed = evaluationConfigSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const d = parsed.data;
    const before = await getEvalConfig(orgId);

    await db.transaction(async (tx) => {
      await tx.delete(evaluationCriteria).where(eq(evaluationCriteria.organizationId, orgId));
      await tx.delete(gradeScale).where(eq(gradeScale.organizationId, orgId));
      await tx.insert(evaluationCriteria).values(EVAL_CRITERIA_KEYS.map((k, i) => ({
        organizationId: orgId, key: k, weight: String(d.weights[k]), orderIndex: i,
      })));
      await tx.insert(gradeScale).values(d.grades.map((g) => ({ organizationId: orgId, grade: g.grade, minScore: g.min, maxScore: g.max })));
    });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "evaluation_config.updated", targetType: "organization", targetId: orgId, targetLabel: "Үнэлгээний тохиргоо",
      summary: `Нэгдсэн онооны жин ${EVAL_CRITERIA_KEYS.map((k) => d.weights[k]).join("/")}, A–F босгыг шинэчиллээ`,
      metadata: { before: { weights: before.weights, grades: before.grades }, after: d },
    });
    revalidatePath("/settings/evaluation");
    revalidatePath("/evaluations", "layout");
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("saveEvaluationConfig", err);
    return { ok: false, error: actionErrorMessage(err, "Тохиргоо хадгалахад алдаа гарлаа.") };
  }
}
