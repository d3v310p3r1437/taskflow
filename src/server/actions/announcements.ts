"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, exists, gt, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  announcements,
  announcementTargets,
  announcementReads,
  announcementReactions,
  REACTION_TYPES,
  users,
  userOrgUnits,
  orgUnits,
} from "@/db/schema";
import type { ReactionType } from "@/db/schema";
import {
  requirePermission,
  requireSession,
  getSessionOrgId,
  getMyPermissions,
  AuthError,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { privateStorage, parseOwnedUploadUrl, UPLOAD_PRESETS } from "@/lib/storage";
import { announcementSchema, updateAnnouncementSchema } from "@/lib/validators/announcements";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";
import { writeAuditLog } from "@/lib/audit";
import { ubEndOfDay } from "@/lib/utils/tz";

// ── Types ─────────────────────────────────────────────────────

export type AnnouncementRow = {
  id:            string;
  title:         string;
  content:       string;
  audienceType:  string;
  priority:      string;
  isPinned:      boolean;
  isArchived:    boolean;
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

export type ReadStatusUser = {
  userId: string;
  name:   string;
  readAt?: Date;
};

export type AnnouncementReadStatus = {
  totalRecipients: number;
  readCount:       number;
  readPct:         number;
  readList:        ReadStatusUser[];
  unreadList:      ReadStatusUser[];
};

export type ManagedAnnouncementRow = {
  id:           string;
  title:        string;
  priority:     string;
  isPinned:     boolean;
  audienceType: string;
  createdAt:    Date;
  expiresAt:    Date | null;
  authorId:     string;
  authorName:   string;
  readCount:    number;
};

// ── Helpers ───────────────────────────────────────────────────

/**
 * Returns recipient user IDs for a given audience scope.
 * Used by both createAnnouncement (notify) and getAnnouncementReadStatus (total recipients).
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

/**
 * ANN-002: клиентээс ирсэн хавсралтын URL нь энэ байгууллагын `announcements/{orgId}/`-д
 * хуулагдсан, оршин буй файл байх ёстой (гадаад/өөр модулийн зам хориотой).
 * `current` — засварлах үеийн одоогийн утга (өөрчлөгдөөгүй бол дахин шалгахгүй).
 */
async function resolveAttachmentUrl(
  raw: FormDataEntryValue | null,
  orgId: string,
  current: string | null,
): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const url = typeof raw === "string" && raw.trim() ? raw.trim() : null;
  if (!url || url === current) return { ok: true, url };
  const owned = parseOwnedUploadUrl(url, {
    module: "announcements", orgId, allowedTypes: UPLOAD_PRESETS.announcement,
  });
  if (!owned || !(await privateStorage.stat(owned.key))) {
    return { ok: false, error: "Хавсралт файл буруу байна. Файлаа дахин хуулна уу." };
  }
  return { ok: true, url };
}

/**
 * FILE-006: хавсралтын файлыг зөвхөн ямар ч зарлал (энэ мөрийг хадгалсны дараа) заахгүй болсон үед
 * диснээс устгана. Шалгалт ба устгалыг аль болох ойр хийнэ; үлдэгдэл race: шалгалт ба unlink-ийн
 * хооронд өөр хүсэлт яг энэ URL-ийг шинэ зарлалд хадгалбал тэр холбоос үхэж болно.
 */
async function deleteAnnouncementFileIfUnreferenced(url: string, key: string): Promise<void> {
  try {
    const [stillUsed] = await db
      .select({ id: announcements.id })
      .from(announcements)
      .where(eq(announcements.attachmentUrl, url))
      .limit(1);
    if (!stillUsed) await privateStorage.deleteFile(key);
  } catch (err) {
    console.error("[announcements] хуучин хавсралт устгахад алдаа:", err);
  }
}

/** Checks that session userId is author or has announcement:manage. Throws FORBIDDEN if not. */
async function requireAuthorOrManage(authorId: string, userId: string): Promise<void> {
  if (authorId === userId) return;
  await requirePermission("announcement:manage");
}

// ── Create ────────────────────────────────────────────────────

export async function createAnnouncement(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("announcement:manage");
    const orgId = await getSessionOrgId();

    // ANN-003: шалгалтгүй `attachmentFile` салбарыг хассан — файлыг /api/uploads?module=announcement-аар
    // (validateUpload) хуулж, URL-ийг нь энд шалгана (ANN-002).
    const attachment = await resolveAttachmentUrl(formData.get("attachmentUrl"), orgId, null);
    if (!attachment.ok) return { ok: false, error: attachment.error, fieldErrors: { attachmentUrl: attachment.error } };
    const attachmentUrl = attachment.url;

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
          expiresAt:     expiresAt ? ubEndOfDay(expiresAt) : null,
          attachmentUrl: attachmentUrl ?? null,
        })
        .returning({ id: announcements.id });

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

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "announcement.created",
      targetType: "announcement",
      targetId: created.id,
      targetLabel: title,
      summary: `"${title}" зарлал нийтлэгдлээ`,
      metadata: { audienceType },
    });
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
    logActionError("announcements#createAnnouncement", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Read (user-facing) ────────────────────────────────────────

/** Returns announcements visible to the current user in their org (non-archived). */
export async function getMyAnnouncements(): Promise<AnnouncementRow[]> {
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

  const rows = await db
    .select({
      id:            announcements.id,
      title:         announcements.title,
      content:       announcements.content,
      audienceType:  announcements.audienceType,
      priority:      announcements.priority,
      isPinned:      announcements.isPinned,
      isArchived:    announcements.isArchived,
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
        eq(announcements.isArchived, false),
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

  const perms      = await getMyPermissions();
  const canManage  = perms.includes("*") || perms.includes("announcement:manage");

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
      isArchived:    announcements.isArchived,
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
        eq(announcements.isArchived, false),
        // Managers bypass audience + expiry filters; regular users need both
        ...(canManage ? [] : [
          or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now)),
          or(
            eq(announcements.audienceType, "all"),
            eq(announcements.authorId, userId),
            and(eq(announcements.audienceType, "units"), exists(unitsSubquery)),
            and(eq(announcements.audienceType, "users"), exists(usersSubquery)),
          ),
        ]),
      ),
    )
    .limit(1);

  if (!row) return null;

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

/** Returns count of unread visible non-archived announcements for the current user. */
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
        eq(announcements.isArchived, false),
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

// ── Read status (for author / managers) ───────────────────────

export async function getAnnouncementReadStatus(
  announcementId: string,
): Promise<AnnouncementReadStatus | null> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({
        authorId:     announcements.authorId,
        audienceType: announcements.audienceType,
      })
      .from(announcements)
      .where(
        and(
          eq(announcements.id, announcementId),
          eq(announcements.organizationId, orgId),
          eq(announcements.isArchived, false),
        ),
      )
      .limit(1);
    if (!ann) return null;

    await requireAuthorOrManage(ann.authorId, userId);

    // Resolve current target IDs
    const targetRows = await db
      .select({ orgUnitId: announcementTargets.orgUnitId, targetUserId: announcementTargets.userId })
      .from(announcementTargets)
      .where(eq(announcementTargets.announcementId, announcementId));
    const targetIds = targetRows
      .map((t) => t.orgUnitId ?? t.targetUserId)
      .filter(Boolean) as string[];

    const recipientIds = await resolveRecipientIds(orgId, ann.audienceType, targetIds);
    const totalRecipients = recipientIds.length;

    if (totalRecipients === 0) {
      return { totalRecipients: 0, readCount: 0, readPct: 0, readList: [], unreadList: [] };
    }

    // All reads for this announcement
    const readRows = await db
      .select({ userId: announcementReads.userId, readAt: announcementReads.readAt })
      .from(announcementReads)
      .where(eq(announcementReads.announcementId, announcementId));
    const readMap = new Map(readRows.map((r) => [r.userId, r.readAt]));

    // Names for all recipients
    const recipientUsers = await db
      .select({
        id:   users.id,
        name: sql<string>`${users.lastName} || '.' || ${users.firstName}`,
      })
      .from(users)
      .where(
        and(
          sql`${users.id} = ANY(ARRAY[${sql.join(recipientIds.map((id) => sql`${id}::uuid`), sql`, `)}])`,
          eq(users.organizationId, orgId),
        ),
      );

    const readList: ReadStatusUser[]   = [];
    const unreadList: ReadStatusUser[] = [];

    for (const u of recipientUsers) {
      if (readMap.has(u.id)) {
        readList.push({ userId: u.id, name: u.name, readAt: readMap.get(u.id) });
      } else {
        unreadList.push({ userId: u.id, name: u.name });
      }
    }

    readList.sort((a, b) => (b.readAt?.getTime() ?? 0) - (a.readAt?.getTime() ?? 0));
    unreadList.sort((a, b) => a.name.localeCompare(b.name));

    const readCount = readList.length;
    const readPct   = Math.round((readCount / totalRecipients) * 100);

    return { totalRecipients, readCount, readPct, readList, unreadList };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return null;
  }
}

// ── Manage list ───────────────────────────────────────────────

export async function listManagedAnnouncements(): Promise<ManagedAnnouncementRow[]> {
  await requirePermission("announcement:manage");
  const orgId = await getSessionOrgId();

  const authorName = sql<string>`${users.lastName} || '.' || ${users.firstName}`;

  const rows = await db
    .select({
      id:           announcements.id,
      title:        announcements.title,
      priority:     announcements.priority,
      isPinned:     announcements.isPinned,
      audienceType: announcements.audienceType,
      createdAt:    announcements.createdAt,
      expiresAt:    announcements.expiresAt,
      authorId:     announcements.authorId,
      authorName,
      readCount:    sql<number>`(SELECT COUNT(*)::int FROM announcement_reads ar WHERE ar.announcement_id = ${announcements.id})`,
    })
    .from(announcements)
    .innerJoin(users, eq(users.id, announcements.authorId))
    .where(
      and(
        eq(announcements.organizationId, orgId),
        eq(announcements.isArchived, false),
      ),
    )
    .orderBy(desc(announcements.isPinned), desc(announcements.createdAt));

  return rows as ManagedAnnouncementRow[];
}

// ── Update ────────────────────────────────────────────────────

export async function updateAnnouncement(
  id: string,
  formData: FormData,
): Promise<ActionResult<void>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({
        authorId:      announcements.authorId,
        audienceType:  announcements.audienceType,
        attachmentUrl: announcements.attachmentUrl,
      })
      .from(announcements)
      .where(
        and(
          eq(announcements.id, id),
          eq(announcements.organizationId, orgId),
          eq(announcements.isArchived, false),
        ),
      )
      .limit(1);
    if (!ann) return { ok: false, error: "Зарлал олдсонгүй." };

    await requireAuthorOrManage(ann.authorId, userId);

    const attachment = await resolveAttachmentUrl(formData.get("attachmentUrl"), orgId, ann.attachmentUrl);
    if (!attachment.ok) return { ok: false, error: attachment.error, fieldErrors: { attachmentUrl: attachment.error } };

    const oldTargetRows = await db
      .select({ orgUnitId: announcementTargets.orgUnitId, targetUserId: announcementTargets.userId })
      .from(announcementTargets)
      .where(eq(announcementTargets.announcementId, id));
    const oldTargetIds = oldTargetRows.map((t) => t.orgUnitId ?? t.targetUserId).filter(Boolean) as string[];
    const oldRecipientIds = await resolveRecipientIds(orgId, ann.audienceType, oldTargetIds);
    const oldRecipientSet = new Set(oldRecipientIds);

    const raw = {
      title:         formData.get("title") as string,
      content:       formData.get("content") as string,
      audienceType:  formData.get("audienceType") as string,
      targetIds:     JSON.parse((formData.get("targetIds") as string) || "[]") as string[],
      priority:      (formData.get("priority") as string) || "normal",
      isPinned:      formData.get("isPinned") === "true",
      expiresAt:     (formData.get("expiresAt") as string) || null,
      attachmentUrl: attachment.url,
    };

    const parsed = updateAnnouncementSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { title, content, audienceType, targetIds, priority, isPinned, expiresAt, attachmentUrl } =
      parsed.data;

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

    await db.transaction(async (tx) => {
      await tx
        .update(announcements)
        .set({
          title,
          content,
          audienceType,
          priority,
          isPinned,
          expiresAt:     expiresAt ? ubEndOfDay(expiresAt) : null,
          attachmentUrl: attachmentUrl ?? null,
          updatedAt:     new Date(),
        })
        .where(eq(announcements.id, id));

      await tx
        .delete(announcementTargets)
        .where(eq(announcementTargets.announcementId, id));

      if ((audienceType === "units" || audienceType === "users") && validTargetIds.length > 0) {
        await tx.insert(announcementTargets).values(
          validTargetIds.map((tid) => ({
            announcementId: id,
            orgUnitId:      audienceType === "units" ? tid : null,
            userId:         audienceType === "users" ? tid : null,
          })),
        );
      }
    });

    // FILE-006: формоос хассан/сольсон хуучин хавсралтыг хадгалсны дараа л диснээс устгана
    if (ann.attachmentUrl && ann.attachmentUrl !== (attachmentUrl ?? null)) {
      const old = parseOwnedUploadUrl(ann.attachmentUrl, {
        module: "announcements", orgId, allowedTypes: UPLOAD_PRESETS.announcement,
      });
      // Өөр зарлал ижил URL-ийг (хуучин хавсралтыг дахин ашигласан) заасаар байвал устгахгүй
      if (old) void deleteAnnouncementFileIfUnreferenced(ann.attachmentUrl, old.key);
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "announcement.updated",
      targetType: "announcement",
      targetId: id,
      targetLabel: parsed.data.title,
      summary: `"${parsed.data.title}" зарлал шинэчлэгдлээ`,
    });
    revalidatePath("/announcements");
    revalidatePath(`/announcements/${id}`);
    revalidatePath("/announcements/manage");

    const newRecipientIds = await resolveRecipientIds(orgId, audienceType, validTargetIds);
    void Promise.all(
      newRecipientIds
        .filter((uid) => !oldRecipientSet.has(uid))
        .map((uid) =>
          notify({
            organizationId: orgId,
            userId:         uid,
            actorId:        session.user.id,
            type:           "announcement_updated",
            title:          "Зарлал шинэчлэгдлээ",
            body:           (actorLabel) => `${actorLabel}: ${title}`,
            link:           `/announcements/${id}`,
          }),
        ),
    );

    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    logActionError("announcements#updateAnnouncement", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Archive (soft delete) ─────────────────────────────────────

export async function archiveAnnouncement(id: string): Promise<ActionResult<void>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({ authorId: announcements.authorId })
      .from(announcements)
      .where(
        and(
          eq(announcements.id, id),
          eq(announcements.organizationId, orgId),
          eq(announcements.isArchived, false),
        ),
      )
      .limit(1);
    if (!ann) return { ok: false, error: "Зарлал олдсонгүй." };

    await requireAuthorOrManage(ann.authorId, userId);

    await db
      .update(announcements)
      .set({ isArchived: true, updatedAt: new Date() })
      .where(eq(announcements.id, id));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "announcement.archived",
      targetType: "announcement",
      targetId: id,
      summary: `Зарлал архивлагдлаа`,
    });
    revalidatePath("/announcements");
    revalidatePath(`/announcements/${id}`);
    revalidatePath("/announcements/manage");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    logActionError("announcements#archiveAnnouncement", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Toggle pin ────────────────────────────────────────────────

export async function togglePin(id: string): Promise<ActionResult<{ isPinned: boolean }>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({ authorId: announcements.authorId, isPinned: announcements.isPinned })
      .from(announcements)
      .where(
        and(
          eq(announcements.id, id),
          eq(announcements.organizationId, orgId),
          eq(announcements.isArchived, false),
        ),
      )
      .limit(1);
    if (!ann) return { ok: false, error: "Зарлал олдсонгүй." };

    await requireAuthorOrManage(ann.authorId, userId);

    const newIsPinned = !ann.isPinned;
    await db
      .update(announcements)
      .set({ isPinned: newIsPinned, updatedAt: new Date() })
      .where(eq(announcements.id, id));

    revalidatePath("/announcements");
    revalidatePath(`/announcements/${id}`);
    revalidatePath("/announcements/manage");
    return { ok: true, data: { isPinned: newIsPinned } };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: err.message };
    logActionError("announcements#togglePin", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Reactions ─────────────────────────────────────────────────

export type ReactionSummary = {
  counts:     Record<ReactionType, number>;
  myReaction: ReactionType | null;
  total:      number;
};

export type ReactionDetailUser = {
  userId:       string;
  name:         string;
  reactionType: ReactionType;
};

/** Checks if the current user is a genuine audience member (no manage bypass). */
async function isAudienceMember(
  userId: string,
  orgId:  string,
  announcementId: string,
): Promise<boolean> {
  const now = new Date();

  const unitsSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .innerJoin(userOrgUnits, eq(userOrgUnits.orgUnitId, announcementTargets.orgUnitId))
    .where(
      and(
        eq(announcementTargets.announcementId, announcementId),
        eq(userOrgUnits.userId, userId),
      ),
    );

  const usersSubquery = db
    .select({ one: sql<number>`1` })
    .from(announcementTargets)
    .where(
      and(
        eq(announcementTargets.announcementId, announcementId),
        eq(announcementTargets.userId, userId),
      ),
    );

  const [row] = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(
      and(
        eq(announcements.id, announcementId),
        eq(announcements.organizationId, orgId),
        eq(announcements.isArchived, false),
        or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now)),
        or(
          eq(announcements.audienceType, "all"),
          and(eq(announcements.audienceType, "units"), exists(unitsSubquery)),
          and(eq(announcements.audienceType, "users"), exists(usersSubquery)),
        ),
      ),
    )
    .limit(1);

  return !!row;
}

/** Returns whether the current user can react to this announcement. */
export async function checkCanReact(announcementId: string): Promise<boolean> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    return await isAudienceMember(session.user.id, orgId, announcementId);
  } catch {
    return false;
  }
}

/** Toggle reaction: add / remove (same type) / switch (different type). */
export async function toggleReaction(
  announcementId: string,
  reactionType:   ReactionType,
): Promise<ActionResult<{ myReaction: ReactionType | null }>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    if (!REACTION_TYPES.includes(reactionType)) {
      return { ok: false, error: "Буруу reaction төрөл." };
    }

    const ok = await isAudienceMember(userId, orgId, announcementId);
    if (!ok) return { ok: false, error: "Зарлал олдсонгүй." };

    let newMyReaction: ReactionType | null = null;

    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ reactionType: announcementReactions.reactionType })
        .from(announcementReactions)
        .where(
          and(
            eq(announcementReactions.announcementId, announcementId),
            eq(announcementReactions.userId, userId),
          ),
        )
        .limit(1);

      if (!existing) {
        await tx
          .insert(announcementReactions)
          .values({ announcementId, userId, reactionType })
          .onConflictDoUpdate({
            target: [announcementReactions.announcementId, announcementReactions.userId],
            set:    { reactionType },
          });
        newMyReaction = reactionType;
      } else if (existing.reactionType === reactionType) {
        await tx
          .delete(announcementReactions)
          .where(
            and(
              eq(announcementReactions.announcementId, announcementId),
              eq(announcementReactions.userId, userId),
            ),
          );
        newMyReaction = null;
      } else {
        await tx
          .update(announcementReactions)
          .set({ reactionType })
          .where(
            and(
              eq(announcementReactions.announcementId, announcementId),
              eq(announcementReactions.userId, userId),
            ),
          );
        newMyReaction = reactionType;
      }
    });

    revalidatePath(`/announcements/${announcementId}`);
    return { ok: true, data: { myReaction: newMyReaction } };
  } catch (err) {
    logActionError("announcements#toggleReaction", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

/** Returns reaction counts per type + current user's reaction. Visible to all. */
export async function getReactionSummary(announcementId: string): Promise<ReactionSummary> {
  const empty: ReactionSummary = {
    counts:     { like: 0, dislike: 0, heart: 0, angry: 0, thinking: 0 },
    myReaction: null,
    total:      0,
  };

  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({ id: announcements.id })
      .from(announcements)
      .where(
        and(
          eq(announcements.id, announcementId),
          eq(announcements.organizationId, orgId),
          eq(announcements.isArchived, false),
        ),
      )
      .limit(1);
    if (!ann) return empty;

    const countRows = await db
      .select({
        reactionType: announcementReactions.reactionType,
        count:        sql<number>`COUNT(*)::int`,
      })
      .from(announcementReactions)
      .where(eq(announcementReactions.announcementId, announcementId))
      .groupBy(announcementReactions.reactionType);

    const counts: Record<ReactionType, number> = { like: 0, dislike: 0, heart: 0, angry: 0, thinking: 0 };
    let total = 0;
    for (const r of countRows) {
      if (REACTION_TYPES.includes(r.reactionType as ReactionType)) {
        counts[r.reactionType as ReactionType] = r.count;
        total += r.count;
      }
    }

    const [myRow] = await db
      .select({ reactionType: announcementReactions.reactionType })
      .from(announcementReactions)
      .where(
        and(
          eq(announcementReactions.announcementId, announcementId),
          eq(announcementReactions.userId, userId),
        ),
      )
      .limit(1);

    return { counts, myReaction: (myRow?.reactionType as ReactionType) ?? null, total };
  } catch {
    return empty;
  }
}

/** Returns who reacted how — author or announcement:manage only. */
export async function getReactionDetails(
  announcementId: string,
): Promise<ReactionDetailUser[] | null> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({ authorId: announcements.authorId })
      .from(announcements)
      .where(and(eq(announcements.id, announcementId), eq(announcements.organizationId, orgId)))
      .limit(1);
    if (!ann) return null;

    await requireAuthorOrManage(ann.authorId, userId);

    const rows = await db
      .select({
        userId:       announcementReactions.userId,
        name:         sql<string>`${users.lastName} || '.' || ${users.firstName}`,
        reactionType: announcementReactions.reactionType,
      })
      .from(announcementReactions)
      .innerJoin(users, and(eq(users.id, announcementReactions.userId), eq(users.organizationId, orgId)))
      .where(eq(announcementReactions.announcementId, announcementId))
      .orderBy(announcementReactions.reactionType, users.lastName, users.firstName);

    return rows as ReactionDetailUser[];
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return null;
  }
}

// ── Fetch data for forms ──────────────────────────────────────

export type OrgUnitOption = { id: string; name: string };
export type UserOption    = { id: string; label: string };

export async function getAnnouncementFormData(): Promise<{
  units: OrgUnitOption[];
  users: UserOption[];
}> {
  await requireSession();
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
