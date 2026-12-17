"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { orgValues, orgVision, users, employeeProfiles } from "@/db/schema";
import { requireSession, getSessionOrgId, requirePermission, AuthError } from "@/lib/rbac";
import { activeProfileFilter } from "@/lib/leave-guard";
import { formatShortName } from "@/lib/utils/format-short-name";
import { zodFieldErrors } from "./types";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";
import { sanitizeHtml } from "@/lib/sanitize";
import { storeRichTextImage } from "@/lib/rich-text-image";
import { upsertVisionSchema } from "@/lib/validators/briefings";
import type { VisionData } from "./daily-briefing";

// ── Types ──────────────────────────────────────────────────────

export type OrgValueItem = {
  id:          string;
  name:        string;
  description: string | null;
  icon:        string | null;
  color:       string | null;
  sortOrder:   number;
  isActive:    boolean;
};

export type OrgUserOption = {
  id:          string;
  displayName: string;
  avatarUrl:   string | null;
};

// ── Schemas ────────────────────────────────────────────────────

const valueSchema = z.object({
  name:        z.string().min(1, "Нэр оруулна уу.").max(100, "Нэр хамгийн ихдээ 100 тэмдэгт."),
  description: z.string().max(300, "Тайлбар хамгийн ихдээ 300 тэмдэгт.").optional(),
  icon:        z.string().max(50).optional(),
  color:       z.string().max(20).optional(),
});

// ── Read ───────────────────────────────────────────────────────

export async function getOrgValues(): Promise<ActionResult<OrgValueItem[]>> {
  try {
    await requireModule("org-values");
    const orgId = await getSessionOrgId();
    const rows = await db
      .select({
        id:          orgValues.id,
        name:        orgValues.name,
        description: orgValues.description,
        icon:        orgValues.icon,
        color:       orgValues.color,
        sortOrder:   orgValues.sortOrder,
        isActive:    orgValues.isActive,
      })
      .from(orgValues)
      .where(eq(orgValues.organizationId, orgId))
      .orderBy(asc(orgValues.sortOrder), asc(orgValues.name));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Үнэт зүйлс ачаалахад алдаа гарлаа." };
  }
}

export async function getActiveOrgValues(): Promise<ActionResult<OrgValueItem[]>> {
  try {
    await requireModule("org-values");
    const orgId = await getSessionOrgId();
    const rows = await db
      .select({
        id:          orgValues.id,
        name:        orgValues.name,
        description: orgValues.description,
        icon:        orgValues.icon,
        color:       orgValues.color,
        sortOrder:   orgValues.sortOrder,
        isActive:    orgValues.isActive,
      })
      .from(orgValues)
      .where(and(eq(orgValues.organizationId, orgId), eq(orgValues.isActive, true)))
      .orderBy(asc(orgValues.sortOrder), asc(orgValues.name));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Үнэт зүйлс ачаалахад алдаа гарлаа." };
  }
}

export async function getOrgActiveUsersForKudos(): Promise<ActionResult<OrgUserOption[]>> {
  try {
    await requireModule("org-values");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const rows = await withOrg(orgId, (tx) => tx
      .select({
        id:        users.id,
        lastName:  users.lastName,
        firstName: users.firstName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .leftJoin(
        employeeProfiles,
        and(
          eq(employeeProfiles.userId, users.id),
          eq(employeeProfiles.organizationId, users.organizationId),
        ),
      )
      .where(
        and(
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
          ne(users.id, session.user.id),
          activeProfileFilter,
        )
      )
      .orderBy(asc(users.lastName), asc(users.firstName)));

    return {
      ok: true,
      data: rows.map((r) => ({
        id:          r.id,
        displayName: formatShortName(r.lastName, r.firstName),
        avatarUrl:   r.avatarUrl,
      })),
    };
  } catch {
    return { ok: false, error: "Хэрэглэгчдийн жагсаалт ачаалахад алдаа гарлаа." };
  }
}

// ── Create ─────────────────────────────────────────────────────

export async function createOrgValue(
  data: { name: string; description?: string; icon?: string; color?: string }
): Promise<ActionResult<OrgValueItem>> {
  try {
    const session = await requirePermission("values:manage");
    const orgId = await getSessionOrgId();

    const parsed = valueSchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const existingCount = await db
      .select({ id: orgValues.id })
      .from(orgValues)
      .where(eq(orgValues.organizationId, orgId));

    const [row] = await db
      .insert(orgValues)
      .values({
        organizationId: orgId,
        name:           parsed.data.name,
        description:    parsed.data.description ?? null,
        icon:           parsed.data.icon ?? null,
        color:          parsed.data.color ?? null,
        sortOrder:      existingCount.length,
      })
      .returning();

    // VAL-001 (8.7): org values CRUD is audited.
    void writeAuditLog({ organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "org_value.created", targetType: "org_value", targetId: row.id, targetLabel: row.name,
      summary: `"${row.name}" үнэт зүйл нэмэгдлээ` });
    revalidatePath("/settings/values");
    return {
      ok: true,
      data: {
        id:          row.id,
        name:        row.name,
        description: row.description,
        icon:        row.icon,
        color:       row.color,
        sortOrder:   row.sortOrder,
        isActive:    row.isActive,
      },
    };
  } catch {
    return { ok: false, error: "Үнэт зүйл нэмэхэд алдаа гарлаа." };
  }
}

// ── Update ─────────────────────────────────────────────────────

export async function updateOrgValue(
  id:   string,
  data: { name: string; description?: string; icon?: string; color?: string }
): Promise<ActionResult<OrgValueItem>> {
  try {
    const session = await requirePermission("values:manage");
    const orgId = await getSessionOrgId();

    const parsed = valueSchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const [row] = await db
      .update(orgValues)
      .set({
        name:        parsed.data.name,
        description: parsed.data.description ?? null,
        icon:        parsed.data.icon ?? null,
        color:       parsed.data.color ?? null,
        updatedAt:   new Date(),
      })
      .where(and(eq(orgValues.id, id), eq(orgValues.organizationId, orgId)))
      .returning();

    if (!row) return { ok: false, error: "Үнэт зүйл олдсонгүй." };

    // VAL-001 (8.7): org values CRUD is audited.
    void writeAuditLog({ organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "org_value.updated", targetType: "org_value", targetId: row.id, targetLabel: row.name,
      summary: `"${row.name}" үнэт зүйл шинэчлэгдлээ` });
    revalidatePath("/settings/values");
    return {
      ok: true,
      data: {
        id:          row.id,
        name:        row.name,
        description: row.description,
        icon:        row.icon,
        color:       row.color,
        sortOrder:   row.sortOrder,
        isActive:    row.isActive,
      },
    };
  } catch {
    return { ok: false, error: "Үнэт зүйл засахад алдаа гарлаа." };
  }
}

// ── Toggle active ──────────────────────────────────────────────

export async function toggleOrgValueActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("values:manage");
    const orgId = await getSessionOrgId();

    const [current] = await db
      .select({ isActive: orgValues.isActive, organizationId: orgValues.organizationId })
      .from(orgValues)
      .where(eq(orgValues.id, id))
      .limit(1);

    if (!current || current.organizationId !== orgId) {
      return { ok: false, error: "Үнэт зүйл олдсонгүй." };
    }

    await db
      .update(orgValues)
      .set({ isActive: !current.isActive, updatedAt: new Date() })
      .where(eq(orgValues.id, id));

    // VAL-001 (8.7): org values CRUD is audited.
    void writeAuditLog({ organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: current.isActive ? "org_value.deactivated" : "org_value.activated", targetType: "org_value", targetId: id,
      summary: current.isActive ? "Үнэт зүйл идэвхгүй болголоо" : "Үнэт зүйл идэвхжүүллээ" });
    revalidatePath("/settings/values");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Үнэт зүйлийн төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

// ── Reorder ────────────────────────────────────────────────────

export async function reorderOrgValues(orderedIds: string[]): Promise<ActionResult> {
  try {
    const session = await requirePermission("values:manage");
    const orgId = await getSessionOrgId();

    await db.transaction(async (tx) => {
      for (let i = 0; i < orderedIds.length; i++) {
        await tx
          .update(orgValues)
          .set({ sortOrder: i, updatedAt: new Date() })
          .where(and(eq(orgValues.id, orderedIds[i]), eq(orgValues.organizationId, orgId)));
      }
    });

    // VAL-001 (8.7): org values CRUD is audited.
    void writeAuditLog({ organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "org_value.reordered", targetType: "org_value", targetId: orgId,
      summary: "Үнэт зүйлсийн эрэмбэ өөрчлөгдлөө", metadata: { count: orderedIds.length } });
    revalidatePath("/settings/values");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Эрэмбэ хадгалахад алдаа гарлаа." };
  }
}

// RM-23: moved from ./daily-briefing — the vision belongs to the "org-values" module (route
// /settings/vision, permission vision:manage, shown on the core dashboard), not to briefings.

// ── getVision ──────────────────────────────────────────────────

export async function getVision(): Promise<VisionData | null> {
  await requireModule("org-values");
  await requirePermission("vision:manage"); // Q-21
  const orgId = await getSessionOrgId();
  const [row] = await db
    .select()
    .from(orgVision)
    .where(eq(orgVision.organizationId, orgId))
    .limit(1);
  if (!row) return null;
  return { visionContent: row.visionContent, missionContent: row.missionContent, version: row.version };
}

// ── upsertVision ───────────────────────────────────────────────

export async function upsertVision(input: unknown): Promise<ActionResult> {
  try {
    await requireModule("org-values");
    const session = await requirePermission("vision:manage"); // Q-21
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const parsed = upsertVisionSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const visionContent  = sanitizeHtml(parsed.data.visionContent);
    const missionContent = sanitizeHtml(parsed.data.missionContent);

    await db
      .insert(orgVision)
      .values({ organizationId: orgId, visionContent, missionContent, updatedBy: userId })
      .onConflictDoUpdate({
        target: orgVision.organizationId,
        set: {
          visionContent,
          missionContent,
          updatedBy: userId,
          updatedAt: new Date(),
          version:   sql`${orgVision.version} + 1`,
        },
      });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "vision.updated",
      targetType: "org_vision",
      targetId: orgId,
      summary: `Байгууллагын эрхэм зорилго шинэчлэгдлээ`,
    });
    revalidatePath("/settings/vision");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    return { ok: false, error: "Хадгалахад алдаа гарлаа." };
  }
}

// ── uploadVisionImage ──────────────────────────────────────────

/** Image inside the vision / mission editor (RM-23: was uploadBriefingImage, which needs briefings). */
export async function uploadVisionImage(formData: FormData): Promise<ActionResult<{ url: string }>> {
  try {
    await requireModule("org-values");
    const session = await requirePermission("vision:manage");
    const orgId = await getSessionOrgId();
    return await storeRichTextImage(formData, { userId: session.user.id, orgId });
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
