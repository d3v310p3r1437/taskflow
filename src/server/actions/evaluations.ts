"use server";

import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { evaluations, planItems, plans, users } from "@/db/schema";
import {
  requirePermission,
  requireSession,
  isSuperAdmin,
  getSessionOrgId,
} from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { evaluationFormSchema } from "@/lib/validators/evaluations";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type EvaluationTargetType =
  | "plan_item"
  | "fulfillment"
  | "plan"
  | "task"
  | "user";

export type EvaluationRow = {
  id: string;
  organizationId: string;
  targetType: EvaluationTargetType;
  targetId: string;
  evaluatorId: string;
  score: string;
  maxScore: string;
  scorePercentage: string;
  comment: string | null;
  status: "draft" | "final";
  evaluatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
  evaluatorName: string | null;
};

// ── Helpers ───────────────────────────────────────────────────

/** Verify a plan_item target belongs to session user's org. Returns orgId. */
async function getOrgIdForPlanItem(planItemId: string): Promise<string | null> {
  const [row] = await db
    .select({ organizationId: plans.organizationId })
    .from(planItems)
    .innerJoin(plans, eq(planItems.planId, plans.id))
    .where(eq(planItems.id, planItemId))
    .limit(1);
  return row?.organizationId ?? null;
}

function computeScorePercentage(score: number, maxScore: number): string {
  if (maxScore === 0) return "0";
  return String(Math.min(100, Math.round((score / maxScore) * 100 * 100) / 100));
}

// ── Read ──────────────────────────────────────────────────────

/**
 * Get all plan_item evaluations for a plan, keyed by planItemId.
 * Returns only the current user's evaluation per item (one per evaluator per target).
 */
export async function getMyEvaluationsByPlan(
  planId: string
): Promise<Map<string, EvaluationRow>> {
  await requirePermission("evaluations:list");
  const session = await requireSession();

  const rows = await db
    .select({
      id: evaluations.id,
      organizationId: evaluations.organizationId,
      targetType: evaluations.targetType,
      targetId: evaluations.targetId,
      evaluatorId: evaluations.evaluatorId,
      score: evaluations.score,
      maxScore: evaluations.maxScore,
      scorePercentage: evaluations.scorePercentage,
      comment: evaluations.comment,
      status: evaluations.status,
      evaluatedAt: evaluations.evaluatedAt,
      createdAt: evaluations.createdAt,
      updatedAt: evaluations.updatedAt,
    })
    .from(evaluations)
    .innerJoin(planItems, eq(evaluations.targetId, planItems.id))
    .where(
      and(
        eq(planItems.planId, planId),
        eq(evaluations.targetType, "plan_item"),
        eq(evaluations.evaluatorId, session.user.id)
      )
    );

  if (rows.length === 0) return new Map();

  const evaluatorIds = [...new Set(rows.map((r) => r.evaluatorId))];
  const allUsers =
    evaluatorIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(eq(users.id, evaluatorIds[0]))
      : [];
  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u.name]));

  const result = new Map<string, EvaluationRow>();
  for (const row of rows) {
    result.set(row.targetId, {
      ...row,
      targetType: row.targetType as EvaluationTargetType,
      status: row.status as "draft" | "final",
      evaluatorName: userMap[row.evaluatorId] ?? null,
    });
  }
  return result;
}

// ── Upsert (create or update draft) ──────────────────────────

export async function upsertEvaluation(
  targetType: EvaluationTargetType,
  targetId: string,
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("evaluations:create");

    const raw = {
      score: formData.get("score"),
      maxScore: formData.get("maxScore"),
      comment: (formData.get("comment") as string) || "",
    };

    const parsed = evaluationFormSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    const scorePercentage = computeScorePercentage(d.score, d.maxScore);

    // Resolve organizationId from target
    let organizationId: string | null = null;
    if (targetType === "plan_item") {
      organizationId = await getOrgIdForPlanItem(targetId);
    }

    if (!organizationId) {
      const superAdmin = await isSuperAdmin(session.user.id);
      if (!superAdmin) {
        const orgId = await getSessionOrgId();
        organizationId = orgId;
      }
    }

    if (!organizationId) return { ok: false, error: "Байгууллага олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (organizationId !== orgId)
        return { ok: false, error: "Энэ объектыг үнэлэх эрх байхгүй." };
    }

    // Find existing evaluation by this evaluator for this target
    const [existing] = await db
      .select({ id: evaluations.id, status: evaluations.status })
      .from(evaluations)
      .where(
        and(
          eq(evaluations.targetType, targetType),
          eq(evaluations.targetId, targetId),
          eq(evaluations.evaluatorId, session.user.id)
        )
      )
      .limit(1);

    if (existing?.status === "final") {
      return {
        ok: false,
        error: "Дүгнэлт болгосон үнэлгээг засах боломжгүй. Эрхтэй хэрэглэгч дахин нээнэ.",
      };
    }

    const now = new Date();
    let id: string;

    if (existing) {
      await db
        .update(evaluations)
        .set({
          score: String(d.score),
          maxScore: String(d.maxScore),
          scorePercentage,
          comment: d.comment || null,
          evaluatedAt: now,
          updatedAt: now,
        })
        .where(eq(evaluations.id, existing.id));
      id = existing.id;
    } else {
      const [created] = await db
        .insert(evaluations)
        .values({
          organizationId,
          targetType,
          targetId,
          evaluatorId: session.user.id,
          score: String(d.score),
          maxScore: String(d.maxScore),
          scorePercentage,
          comment: d.comment || null,
          status: "draft",
        })
        .returning({ id: evaluations.id });
      id = created.id;
    }

    await logAudit({
      organizationId,
      userId: session.user.id,
      action: existing ? "evaluation.update" : "evaluation.create",
      entityType: "evaluation",
      entityId: id,
      metadata: { targetType, targetId, score: d.score, maxScore: d.maxScore },
    });

    if (targetType === "plan_item") {
      const [planRow] = await db
        .select({ planId: planItems.planId })
        .from(planItems)
        .where(eq(planItems.id, targetId))
        .limit(1);
      if (planRow) revalidatePath(`/plans/${planRow.planId}`);
    }

    return { ok: true, data: { id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Finalize (draft → final) ──────────────────────────────────

export async function finalizeEvaluation(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("evaluations:finalize");

    const [row] = await db
      .select({
        id: evaluations.id,
        organizationId: evaluations.organizationId,
        targetType: evaluations.targetType,
        targetId: evaluations.targetId,
        evaluatorId: evaluations.evaluatorId,
        status: evaluations.status,
      })
      .from(evaluations)
      .where(eq(evaluations.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ үнэлгээг дүгнэлт болгох эрх байхгүй." };
    }

    if (row.status !== "draft") {
      return { ok: false, error: "Зөвхөн ноорог үнэлгээг дүгнэлт болгох боломжтой." };
    }

    await db
      .update(evaluations)
      .set({ status: "final", updatedAt: new Date() })
      .where(eq(evaluations.id, id));

    await logAudit({
      organizationId: row.organizationId,
      userId: session.user.id,
      action: "evaluation.finalize",
      entityType: "evaluation",
      entityId: id,
      metadata: { targetType: row.targetType, targetId: row.targetId },
    });

    if (row.targetType === "plan_item") {
      const [planRow] = await db
        .select({ planId: planItems.planId })
        .from(planItems)
        .where(eq(planItems.id, row.targetId))
        .limit(1);
      if (planRow) revalidatePath(`/plans/${planRow.planId}`);
    }

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Reopen (final → draft) ────────────────────────────────────

export async function reopenEvaluation(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("evaluations:finalize");

    const [row] = await db
      .select({
        id: evaluations.id,
        organizationId: evaluations.organizationId,
        targetType: evaluations.targetType,
        targetId: evaluations.targetId,
        status: evaluations.status,
      })
      .from(evaluations)
      .where(eq(evaluations.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ үнэлгээг дахин нээх эрх байхгүй." };
    }

    if (row.status !== "final") {
      return { ok: false, error: "Зөвхөн дүгнэлт болгосон үнэлгээг дахин нээж болно." };
    }

    await db
      .update(evaluations)
      .set({ status: "draft", updatedAt: new Date() })
      .where(eq(evaluations.id, id));

    await logAudit({
      organizationId: row.organizationId,
      userId: session.user.id,
      action: "evaluation.reopen",
      entityType: "evaluation",
      entityId: id,
      metadata: { targetType: row.targetType, targetId: row.targetId },
    });

    if (row.targetType === "plan_item") {
      const [planRow] = await db
        .select({ planId: planItems.planId })
        .from(planItems)
        .where(eq(planItems.id, row.targetId))
        .limit(1);
      if (planRow) revalidatePath(`/plans/${planRow.planId}`);
    }

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
