"use server";

import { revalidatePath } from "next/cache";
import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { evaluationCriteria, gradeScale } from "@/db/schema";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import {
  criteriaWeightFormSchema,
  gradeScaleFormSchema,
  detectGradeOverlaps,
  detectGradeGaps,
  type GradeEntry,
} from "@/lib/validators/evaluation-config";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

export type CriteriaRow = {
  id: string;
  key: "plan_fulfillment" | "director_tasks";
  label: string;
  weight: string;
  orderIndex: number;
  isActive: boolean;
};

export type GradeScaleRow = {
  id: string;
  grade: "A" | "B" | "C" | "D" | "F";
  minScore: string;
  maxScore: string;
  label: string | null;
  orderIndex: number;
};

// ── Read ──────────────────────────────────────────────────────

export async function getCriteriaWeights(): Promise<CriteriaRow[]> {
  await requirePermission("evaluation-config:read");
  const orgId = await getSessionOrgId();

  const rows = await db
    .select({
      id: evaluationCriteria.id,
      key: evaluationCriteria.key,
      label: evaluationCriteria.label,
      weight: evaluationCriteria.weight,
      orderIndex: evaluationCriteria.orderIndex,
      isActive: evaluationCriteria.isActive,
    })
    .from(evaluationCriteria)
    .where(eq(evaluationCriteria.organizationId, orgId))
    .orderBy(evaluationCriteria.orderIndex);

  return rows as CriteriaRow[];
}

export async function getGradeScale(): Promise<GradeScaleRow[]> {
  await requirePermission("evaluation-config:read");
  const orgId = await getSessionOrgId();

  const rows = await db
    .select({
      id: gradeScale.id,
      grade: gradeScale.grade,
      minScore: gradeScale.minScore,
      maxScore: gradeScale.maxScore,
      label: gradeScale.label,
      orderIndex: gradeScale.orderIndex,
    })
    .from(gradeScale)
    .where(eq(gradeScale.organizationId, orgId))
    .orderBy(gradeScale.orderIndex);

  return rows as GradeScaleRow[];
}

// ── Write ─────────────────────────────────────────────────────

export async function updateCriteriaWeights(
  rawWeights: { key: string; weight: number | string }[]
): Promise<ActionResult> {
  try {
    await requirePermission("evaluation-config:update");
    const orgId = await getSessionOrgId();

    const parsed = criteriaWeightFormSchema.safeParse({ weights: rawWeights });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const total = parsed.data.weights.reduce((s, w) => s + w.weight, 0);
    if (Math.abs(total - 100) > 0.01) {
      return {
        ok: false,
        error: `Жингийн нийлбэр 100% байх ёстой. Одоо: ${total.toFixed(1)}%`,
      };
    }

    const now = new Date();
    for (const item of parsed.data.weights) {
      await db
        .update(evaluationCriteria)
        .set({ weight: String(item.weight), updatedAt: now })
        .where(
          and(
            eq(evaluationCriteria.organizationId, orgId),
            eq(evaluationCriteria.key, item.key)
          )
        );
    }

    revalidatePath("/settings/evaluation");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

export async function updateGradeScale(
  rawGrades: {
    grade: string;
    minScore: number | string;
    maxScore: number | string;
    label?: string;
  }[]
): Promise<ActionResult<{ warnings: string[] }>> {
  try {
    await requirePermission("evaluation-config:update");
    const orgId = await getSessionOrgId();

    const parsed = gradeScaleFormSchema.safeParse({
      grades: rawGrades.map((g) => ({
        grade: g.grade,
        minScore: g.minScore,
        maxScore: g.maxScore,
        label: g.label ?? "",
      })),
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const entries: GradeEntry[] = parsed.data.grades.map((g) => ({
      grade: g.grade,
      minScore: g.minScore,
      maxScore: g.maxScore,
    }));

    const overlapErrors = detectGradeOverlaps(entries);
    if (overlapErrors.length > 0) {
      return { ok: false, error: overlapErrors[0] };
    }

    const warnings = detectGradeGaps(entries);

    const now = new Date();
    for (const item of parsed.data.grades) {
      await db
        .update(gradeScale)
        .set({
          minScore: String(item.minScore),
          maxScore: String(item.maxScore),
          label: item.label || null,
          updatedAt: now,
        })
        .where(
          and(
            eq(gradeScale.organizationId, orgId),
            eq(gradeScale.grade, item.grade)
          )
        );
    }

    revalidatePath("/settings/evaluation");
    return { ok: true, data: { warnings } };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Алдаа гарлаа.",
    };
  }
}
