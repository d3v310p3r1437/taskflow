"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { reviewCompetencies, reviewCycles } from "@/db/schema/review360";
import { checkCompetencyEditable } from "@/lib/review/gates";
import { getSessionOrgId, requirePermission } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// ── Types ──────────────────────────────────────────────────────

export type ReviewCompetencyItem = {
  id:          string;
  name:        string;
  description: string | null;
  sortOrder:   number;
  isActive:    boolean;
};

// ── Schema ─────────────────────────────────────────────────────

const competencySchema = z.object({
  name:        z.string().min(1, "Нэр оруулна уу.").max(200, "Нэр хамгийн ихдээ 200 тэмдэгт."),
  description: z.string().max(500, "Тайлбар хамгийн ихдээ 500 тэмдэгт.").optional(),
});

// ── Read ───────────────────────────────────────────────────────

export async function getReviewCompetencies(): Promise<ActionResult<ReviewCompetencyItem[]>> {
  try {
    await requirePermission("review:manage");
    const orgId = await getSessionOrgId();
    const rows = await db
      .select({
        id:          reviewCompetencies.id,
        name:        reviewCompetencies.name,
        description: reviewCompetencies.description,
        sortOrder:   reviewCompetencies.sortOrder,
        isActive:    reviewCompetencies.isActive,
      })
      .from(reviewCompetencies)
      .where(eq(reviewCompetencies.organizationId, orgId))
      .orderBy(asc(reviewCompetencies.sortOrder), asc(reviewCompetencies.name));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ур чадвар ачаалахад алдаа гарлаа." };
  }
}

// Идэвхтэй ур чадвар — Үе 2-т санал өгөх дэлгэцэд ашиглана.
export async function getActiveReviewCompetencies(): Promise<ActionResult<ReviewCompetencyItem[]>> {
  try {
    await requireModule("review360");
    const orgId = await getSessionOrgId();
    const rows = await db
      .select({
        id:          reviewCompetencies.id,
        name:        reviewCompetencies.name,
        description: reviewCompetencies.description,
        sortOrder:   reviewCompetencies.sortOrder,
        isActive:    reviewCompetencies.isActive,
      })
      .from(reviewCompetencies)
      .where(and(eq(reviewCompetencies.organizationId, orgId), eq(reviewCompetencies.isActive, true)))
      .orderBy(asc(reviewCompetencies.sortOrder), asc(reviewCompetencies.name));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ур чадвар ачаалахад алдаа гарлаа." };
  }
}

// ── Create ─────────────────────────────────────────────────────

/** R360-006: competencies are frozen while any 360° cycle of the organization is active. */
async function competencyLock(orgId: string): Promise<string | null> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reviewCycles)
    .where(and(eq(reviewCycles.organizationId, orgId), eq(reviewCycles.status, "active")));
  const check = checkCompetencyEditable(r?.n ?? 0);
  return check.ok ? null : check.error;
}

export async function createReviewCompetency(
  data: { name: string; description?: string },
): Promise<ActionResult<ReviewCompetencyItem>> {
  try {
    const session = await requirePermission("review:manage");
    const orgId   = await getSessionOrgId();

    const parsed = competencySchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const locked = await competencyLock(orgId);
    if (locked) return { ok: false, error: locked };

    const existing = await db
      .select({ id: reviewCompetencies.id })
      .from(reviewCompetencies)
      .where(eq(reviewCompetencies.organizationId, orgId));

    const [row] = await db
      .insert(reviewCompetencies)
      .values({
        organizationId: orgId,
        name:           parsed.data.name,
        description:    parsed.data.description ?? null,
        sortOrder:      existing.length,
      })
      .returning();

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_competency.created",
      targetType:     "review_competency",
      targetId:       row.id,
      targetLabel:    row.name,
      summary:        `"${row.name}" ур чадвар нэмэгдлээ.`,
    });

    revalidatePath("/settings/competencies");
    return {
      ok: true,
      data: {
        id:          row.id,
        name:        row.name,
        description: row.description,
        sortOrder:   row.sortOrder,
        isActive:    row.isActive,
      },
    };
  } catch {
    return { ok: false, error: "Ур чадвар нэмэхэд алдаа гарлаа." };
  }
}

// ── Update ─────────────────────────────────────────────────────

export async function updateReviewCompetency(
  id:   string,
  data: { name: string; description?: string },
): Promise<ActionResult<ReviewCompetencyItem>> {
  try {
    const session = await requirePermission("review:manage");
    const orgId   = await getSessionOrgId();

    const parsed = competencySchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const [row] = await db
      .update(reviewCompetencies)
      .set({
        name:        parsed.data.name,
        description: parsed.data.description ?? null,
        updatedAt:   new Date(),
      })
      .where(and(eq(reviewCompetencies.id, id), eq(reviewCompetencies.organizationId, orgId)))
      .returning();

    if (!row) return { ok: false, error: "Ур чадвар олдсонгүй." };

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_competency.updated",
      targetType:     "review_competency",
      targetId:       row.id,
      targetLabel:    row.name,
      summary:        `"${row.name}" ур чадвар засварлагдлаа.`,
    });

    revalidatePath("/settings/competencies");
    return {
      ok: true,
      data: {
        id:          row.id,
        name:        row.name,
        description: row.description,
        sortOrder:   row.sortOrder,
        isActive:    row.isActive,
      },
    };
  } catch {
    return { ok: false, error: "Ур чадвар засахад алдаа гарлаа." };
  }
}

// ── Toggle active ──────────────────────────────────────────────

export async function toggleReviewCompetencyActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("review:manage");
    const orgId   = await getSessionOrgId();

    const [current] = await db
      .select({ isActive: reviewCompetencies.isActive, name: reviewCompetencies.name, organizationId: reviewCompetencies.organizationId })
      .from(reviewCompetencies)
      .where(eq(reviewCompetencies.id, id))
      .limit(1);

    if (!current || current.organizationId !== orgId) {
      return { ok: false, error: "Ур чадвар олдсонгүй." };
    }
    const locked = await competencyLock(orgId);
    if (locked) return { ok: false, error: locked };

    await db
      .update(reviewCompetencies)
      .set({ isActive: !current.isActive, updatedAt: new Date() })
      .where(eq(reviewCompetencies.id, id));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "review_competency.toggled",
      targetType:     "review_competency",
      targetId:       id,
      targetLabel:    current.name,
      summary:        `"${current.name}" ур чадвар ${current.isActive ? "идэвхгүй" : "идэвхтэй"} боллоо.`,
    });

    revalidatePath("/settings/competencies");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Ур чадварын төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

// ── Reorder ────────────────────────────────────────────────────

export async function reorderReviewCompetencies(orderedIds: string[]): Promise<ActionResult> {
  try {
    await requirePermission("review:manage");
    const orgId = await getSessionOrgId();

    await db.transaction(async (tx) => {
      for (let i = 0; i < orderedIds.length; i++) {
        await tx
          .update(reviewCompetencies)
          .set({ sortOrder: i, updatedAt: new Date() })
          .where(and(eq(reviewCompetencies.id, orderedIds[i]), eq(reviewCompetencies.organizationId, orgId)));
      }
    });

    revalidatePath("/settings/competencies");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Эрэмбэ хадгалахад алдаа гарлаа." };
  }
}
