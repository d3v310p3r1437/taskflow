"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, exists, gt, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  announcements,
  announcementTargets,
  announcementReads,
  users,
  userOrgUnits,
  orgUnits,
} from "@/db/schema";
import {
  requirePermission,
  requireSession,
  getSessionOrgId,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { storage } from "@/lib/storage";
import { announcementSchema } from "@/lib/validators/announcements";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type AnnouncementRow = {
  id:            string;
  title:         string;
  content:       string;
  audienceType:  string;
  priority:      string;
  isPinned:      boolean;
  expiresAt:     Date | null;
  attachmentUrl: string | null;
  createdAt:     Date;
  authorId:      string;
  authorName:    string;
  isRead:        boolean;
};

export type AnnouncementDetail = AnnouncementRow & {
  targetIds: string[];
};

// ── Helpers ───────────────────────────────────────────────────

/**
 * Returns recipient user IDs for a given audience scope.
 * This logic is identical to the view scope in getMyAnnouncements —
 * ensuring notify recipients = people who can see the announcement.
 */
async function resolveRecipientIds(
  orgId: string,
  audienceType: string,
  targetIds: string[],
): Promise<string[]> {
  if (audienceType === "all") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));
    return rows.map((r) => r.id);
  }

  if (audienceType === "units" && targetIds.length > 0) {
    // All users in those units — no is_primary filter (matches view scope)
    const rows = await db
      .selectDistinct({ id: userOrgUnits.userId })
      .from(userOrgUnits)
      .innerJoin(users, eq(users.id, userOrgUnits.userId))
      .where(
        and(
          sql`${userOrgUnits.orgUnitId} = ANY(ARRAY[${sql.join(targetIds.map((id) => sql`${id}::uuid`), sql`, `)}])`,
          eq(users.isActive, true),
          eq(users.organizationId, orgId),
        ),
      );
    return rows.map((r) => r.id);
  }

  if (audienceType === "users" && targetIds.length > 0) {
    // Validate they belong to the org and are active
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          sql`${users.id} = ANY(ARRAY[${sql.join(targetIds.map((id) => sql`${id}::uuid`), sql`, `)}])`,
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
        ),
      );
    return rows.map((r) => r.id);
  }

  return [];
}

// ── Create ────────────────────────────────────────────────────

export async function createAnnouncement(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("announcement:manage");
    const orgId = await getSessionOrgId();

    // Handle optional file upload first (outside transaction)
    let attachmentUrl: string | null = null;
    const file = formData.get("attachmentFile") as File | null;
    if (file && file.size > 0) {
      if (file.size > 10 * 1024 * 1024) {
        return { ok: false, error: "Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой." };
      }
      const { url } = await storage.uploadFile(file, "announcements");
      attachmentUrl = url;
    }

    const raw = {
      title:         formData.get("title") as string,
      content:       formData.get("content") as string,
      audienceType:  formData.get("audienceType") as string,
      targetIds:     JSON.parse((formData.get("targetIds") as string) || "[]") as string[],
      priority:      (formData.get("priority") as string) || "normal",
      isPinned:      formData.get("isPinned") === "true",
      expiresAt:     (formData.get("expiresAt") as string) || null,
      attachmentUrl,
    };

    const parsed = announcementSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { title, content, audienceType, targetIds, priority, isPinned, expiresAt } = parsed.data;

    // Validate targetIds belong to the session org before any writes.
    // This prevents cross-org injection: a malicious client cannot persist
    // another org's unit/user IDs into announcement_targets.
    let validTargetIds: string[] = [];
    if (audienceType === "units" && targetIds.length > 0) {
      const rows = await db
        .select({ id: orgUnits.id })
        .from(orgUnits)
        .where(
          and(
            sql`${orgUnits.id} = ANY(ARRAY[${sql.join(targetIds.map((id) => sql`${id}::uuid`), sql`, `)}])`,
            eq(orgUnits.organizationId, orgId),
          ),
        );
      validTargetIds = rows.map((r) => r.id);
      if (validTargetIds.length === 0) {
        return { ok: false, error: "Хүчинтэй нэгж сонгоогүй байна." };
      }
    } else if (audienceType === "users" && targetIds.length > 0) {
      const rows = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            sql`${users.id} = ANY(ARRAY[${sql.join(targetIds.map((id) => sql`${id}::uuid`), sql`, `)}])`,
            eq(users.organizationId, orgId),
            eq(users.isActive, true),
          ),
        );
      validTargetIds = rows.map((r) => r.id);
      if (validTargetIds.length === 0) {
        return { ok: false, error: "Хүчинтэй ажилтан сонгоогүй байна." };
      }
    }

    const [created] = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(announcements)
        .values({
          organizationId: orgId,
          authorId:       session.user.id,
          title,
          content,
          audienceType,
          priority,
          isPinned,
          expiresAt:     expiresAt ? new Date(expiresAt) : null,
          attachmentUrl: attachmentUrl ?? null,
        })
        .returning({ id: announcements.id });

      // Insert only org-validated target IDs
      if ((audienceType === "units" || audienceType === "users") && validTargetIds.length > 0) {
        await tx.insert(announcementTargets).values(
          validTargetIds.map((id) => ({
            announcementId: row.id,
            orgUnitId:      audienceType === "units" ? id : null,
            userId:         audienceType === "users" ? id : null,
          })),
        );
      }

      return [row];
    });

    // Notify using the same validated IDs — ensures notify scope = view scope exactly
    const recipientIds = await resolveRecipientIds(orgId, audienceType, validTargetIds);
    const notifyLink = `/announcements/${created.id}`;
    void Promise.all(
      recipientIds.map((userId) =>
        notify({
          organizationId: orgId,
          userId,
          actorId:        session.user.id,
          type:           "announcement",
          title:          "Шинэ зарлал",
          body:           (actorLabel) => `${actorLabel}: ${title}`,
          link:           notifyLink,
        }),
      ),
    );

    revalidatePath("/announcements");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Read ──────────────────────────────────────────────────────

/** Returns announcements visible to the current user in their org. */
export async function getMyAnnouncements(): Promise<AnnouncementRow[]> {
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();

  const now = new Date();

  // Subquery: is this announcement read by the current user?
  const readSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementReads)
    .where(
      and(
        eq(announcementReads.announcementId, announcements.id),
        eq(announcementReads.userId, userId),
      ),
    );

  // Subquery: units audience — user is in any of the target units (no is_primary filter)
  const unitsSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .innerJoin(userOrgUnits, eq(userOrgUnits.orgUnitId, announcementTargets.orgUnitId))
    .where(
      and(
        eq(announcementTargets.announcementId, announcements.id),
        eq(userOrgUnits.userId, userId),
      ),
    );

  // Subquery: users audience — user is explicitly targeted
  const usersSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .where(
      and(
        eq(announcementTargets.announcementId, announcements.id),
        eq(announcementTargets.userId, userId),
      ),
    );

  const authorName = sql<string>`${users.lastName} || '.' || ${users.firstName}`;

  const rows = await db
    .select({
      id:            announcements.id,
      title:         announcements.title,
      content:       announcements.content,
      audienceType:  announcements.audienceType,
      priority:      announcements.priority,
      isPinned:      announcements.isPinned,
      expiresAt:     announcements.expiresAt,
      attachmentUrl: announcements.attachmentUrl,
      createdAt:     announcements.createdAt,
      authorId:      announcements.authorId,
      authorName,
      isRead:        sql<boolean>`EXISTS(${readSubquery})`,
    })
    .from(announcements)
    .innerJoin(users, eq(users.id, announcements.authorId))
    .where(
      and(
        eq(announcements.organizationId, orgId),
        or(
          isNull(announcements.expiresAt),
          gt(announcements.expiresAt, now),
        ),
        or(
          eq(announcements.audienceType, "all"),
          and(
            eq(announcements.audienceType, "units"),
            exists(unitsSubquery),
          ),
          and(
            eq(announcements.audienceType, "users"),
            exists(usersSubquery),
          ),
        ),
      ),
    )
    .orderBy(desc(announcements.isPinned), desc(announcements.createdAt));

  return rows as AnnouncementRow[];
}

export async function getAnnouncementById(id: string): Promise<AnnouncementDetail | null> {
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();

  const now = new Date();

  const readSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementReads)
    .where(
      and(
        eq(announcementReads.announcementId, announcements.id),
        eq(announcementReads.userId, userId),
      ),
    );

  const unitsSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .innerJoin(userOrgUnits, eq(userOrgUnits.orgUnitId, announcementTargets.orgUnitId))
    .where(
      and(
        eq(announcementTargets.announcementId, announcements.id),
        eq(userOrgUnits.userId, userId),
      ),
    );

  const usersSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .where(
      and(
        eq(announcementTargets.announcementId, announcements.id),
        eq(announcementTargets.userId, userId),
      ),
    );

  const authorName = sql<string>`${users.lastName} || '.' || ${users.firstName}`;

  const [row] = await db
    .select({
      id:            announcements.id,
      title:         announcements.title,
      content:       announcements.content,
      audienceType:  announcements.audienceType,
      priority:      announcements.priority,
      isPinned:      announcements.isPinned,
      expiresAt:     announcements.expiresAt,
      attachmentUrl: announcements.attachmentUrl,
      createdAt:     announcements.createdAt,
      authorId:      announcements.authorId,
      authorName,
      isRead:        sql<boolean>`EXISTS(${readSubquery})`,
    })
    .from(announcements)
    .innerJoin(users, eq(users.id, announcements.authorId))
    .where(
      and(
        eq(announcements.id, id),
        eq(announcements.organizationId, orgId),
        or(
          isNull(announcements.expiresAt),
          gt(announcements.expiresAt, now),
        ),
        or(
          eq(announcements.audienceType, "all"),
          // Author can always see their own announcement
          eq(announcements.authorId, userId),
          and(
            eq(announcements.audienceType, "units"),
            exists(unitsSubquery),
          ),
          and(
            eq(announcements.audienceType, "users"),
            exists(usersSubquery),
          ),
        ),
      ),
    )
    .limit(1);

  if (!row) return null;

  // Fetch target IDs for display
  const targets = await db
    .select({
      orgUnitId: announcementTargets.orgUnitId,
      userId:    announcementTargets.userId,
    })
    .from(announcementTargets)
    .where(eq(announcementTargets.announcementId, id));

  const targetIds = targets.map((t) => t.orgUnitId ?? t.userId).filter(Boolean) as string[];

  return { ...(row as AnnouncementRow), targetIds };
}

/** Returns count of unread announcements visible to the current user. */
export async function getUnreadAnnouncementCount(): Promise<number> {
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();

  const now = new Date();

  const unitsSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .innerJoin(userOrgUnits, eq(userOrgUnits.orgUnitId, announcementTargets.orgUnitId))
    .where(
      and(
        eq(announcementTargets.announcementId, announcements.id),
        eq(userOrgUnits.userId, userId),
      ),
    );

  const usersSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .where(
      and(
        eq(announcementTargets.announcementId, announcements.id),
        eq(announcementTargets.userId, userId),
      ),
    );

  const readSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementReads)
    .where(
      and(
        eq(announcementReads.announcementId, announcements.id),
        eq(announcementReads.userId, userId),
      ),
    );

  const rows = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(
      and(
        eq(announcements.organizationId, orgId),
        or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now)),
        or(
          eq(announcements.audienceType, "all"),
          and(eq(announcements.audienceType, "units"), exists(unitsSubquery)),
          and(eq(announcements.audienceType, "users"), exists(usersSubquery)),
        ),
        sql`NOT EXISTS(${readSubquery})`,
      ),
    );

  return rows.length;
}

// ── Mark as read ──────────────────────────────────────────────

export async function markAnnouncementRead(id: string): Promise<void> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    // Verify the announcement belongs to the session org before writing.
    // Prevents cross-org ID probing and read-count poisoning.
    const [ann] = await db
      .select({ id: announcements.id })
      .from(announcements)
      .where(and(eq(announcements.id, id), eq(announcements.organizationId, orgId)))
      .limit(1);
    if (!ann) return;

    await db
      .insert(announcementReads)
      .values({ announcementId: id, userId: session.user.id })
      .onConflictDoNothing();
    revalidatePath("/announcements");
    revalidatePath(`/announcements/${id}`);
  } catch {
    // silently ignore — reading should never fail the UX
  }
}

// ── Fetch data for forms ──────────────────────────────────────

export type OrgUnitOption = { id: string; name: string };
export type UserOption    = { id: string; label: string };

export async function getAnnouncementFormData(): Promise<{
  units: OrgUnitOption[];
  users: UserOption[];
}> {
  await requirePermission("announcement:manage");
  const orgId = await getSessionOrgId();

  const [unitRows, userRows] = await Promise.all([
    db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
      .orderBy(orgUnits.name),
    db
      .select({
        id:    users.id,
        label: sql<string>`${users.lastName} || '.' || ${users.firstName}`,
      })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      .orderBy(users.lastName, users.firstName),
  ]);

  return { units: unitRows, users: userRows as UserOption[] };
}
