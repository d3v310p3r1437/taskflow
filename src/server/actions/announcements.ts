"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  announcements,
  announcementTargets,
  announcementReads,
  announcementReactions,
  REACTION_TYPES,
  users,
  orgUnits,
} from "@/db/schema";
import type { ReactionType } from "@/db/schema";
import {
  requireSession,
  getSessionOrgId,
  getAuthContext,
  getUnitScopeIds,
  requireAnyPermission,
  AuthError,
} from "@/lib/rbac";
import { usersInUnits } from "@/server/queries/scope";
import {
  announcementVisibleTo,
  audienceWithinScope,
  loadAnnouncementTargets,
  resolveAnnouncementRecipients,
  type AnnouncementTargets,
} from "@/lib/announcements/audience";
import { notify } from "@/lib/notify";
import { privateStorage, parseOwnedUploadUrl, UPLOAD_PRESETS } from "@/lib/storage";
import { forgetUpload } from "@/lib/storage/registry";
import { parseUploadKey } from "@/lib/storage/upload-key";
import { announcementSchema, updateAnnouncementSchema } from "@/lib/validators/announcements";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";
import { writeAuditLog } from "@/lib/audit";
import { ubEndOfDay } from "@/lib/utils/tz";
import { requireModule } from "@/lib/modules/state";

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
  includeSubunits: boolean;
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

type Authority = { org: boolean; unitScope: { unitIds: Set<string>; userIds: Set<string> } | null };

/** D-29: зарлалын эрх — байгууллагын (announcement:manage) эсвэл нэгжийн хүрээ (announcement:manage:unit). */
async function getAnnouncementAuthority(): Promise<Authority> {
  const ctx = await getAuthContext();
  if (ctx.isSuperAdmin || ctx.perms.has("announcement:manage")) return { org: true, unitScope: null };
  if (!ctx.orgId || !ctx.perms.has("announcement:manage:unit")) return { org: false, unitScope: null };
  const unitIds = await getUnitScopeIds(ctx.userId, ctx.orgId);
  const userIds = await usersInUnits(ctx.orgId, unitIds);
  return { org: false, unitScope: { unitIds: new Set(unitIds), userIds: new Set(userIds) } };
}

function canPublishTo(auth: Authority, audienceType: string, t: AnnouncementTargets): boolean {
  if (auth.org) return true;
  return !!auth.unitScope && audienceWithinScope(audienceType, t, auth.unitScope.unitIds, auth.unitScope.userIds);
}

const OUT_OF_SCOPE = "Зөвхөн өөрийн нэгж, доод нэгж рүү чиглэсэн зарлал нийтлэх эрхтэй.";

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
    if (!stillUsed) {
      await privateStorage.deleteFile(key);
      const keyOrg = parseUploadKey(key)?.orgId;
      if (keyOrg) await forgetUpload(keyOrg, url);
    }
  } catch (err) {
    console.error("[announcements] хуучин хавсралт устгахад алдаа:", err);
  }
}

/**
 * Зохиогч, байгууллагын announcement:manage, эсвэл (D-29) тухайн зарлалын аудитори нь өөрийн
 * нэгжийн хүрээнд багтдаг announcement:manage:unit. Эс бол FORBIDDEN.
 */
async function requireAuthorOrManage(ann: { id: string; authorId: string; audienceType: string }, userId: string): Promise<void> {
  if (ann.authorId === userId) return;
  const auth = await getAnnouncementAuthority();
  if (auth.org) return;
  if (auth.unitScope && canPublishTo(auth, ann.audienceType, await loadAnnouncementTargets(ann.id))) return;
  throw new AuthError("FORBIDDEN", "Энэ үйлдлийг гүйцэтгэх эрх байхгүй.");
}
// ── Create ────────────────────────────────────────────────────

export async function createAnnouncement(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { session } = await requireAnyPermission(["announcement:manage", "announcement:manage:unit"]);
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
      includeSubunits: formData.get("includeSubunits") === "true",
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

    const { title, content, audienceType, targetIds, includeSubunits, priority, isPinned, expiresAt } = parsed.data;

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

    const newTargets: AnnouncementTargets = {
      unitIds: audienceType === "units" ? validTargetIds : [],
      userIds: audienceType === "users" ? validTargetIds : [],
      includeSubunits: audienceType === "units" && includeSubunits,
    };
    // D-29: нэгжийн эрхтэй бол аудитори өөрийн хүрээнд байх ёстой
    if (!canPublishTo(await getAnnouncementAuthority(), audienceType, newTargets)) {
      return { ok: false, error: OUT_OF_SCOPE };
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
            includeSubunits: newTargets.includeSubunits,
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
    const recipientIds = await resolveAnnouncementRecipients(orgId, audienceType, newTargets);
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
  await requireModule("announcements");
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

  // ANN-005: нэг эх сурвалж (дэд нэгж, Q-31 бүх томилгоо)
  const visible = await announcementVisibleTo(userId, orgId);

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
        visible,
      ),
    )
    .orderBy(desc(announcements.isPinned), desc(announcements.createdAt));

  return rows as AnnouncementRow[];
}

export async function getAnnouncementById(id: string): Promise<AnnouncementDetail | null> {
  await requireModule("announcements");
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();

  const authority = await getAnnouncementAuthority();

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

  // ANN-005: нэг эх сурвалж (дэд нэгж, Q-31 бүх томилгоо)
  const visible = await announcementVisibleTo(userId, orgId);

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
      isVisible:     sql<boolean>`${visible}`,
    })
    .from(announcements)
    .innerJoin(users, eq(users.id, announcements.authorId))
    .where(
      and(
        eq(announcements.id, id),
        eq(announcements.organizationId, orgId),
        eq(announcements.isArchived, false),
      ),
    )
    .limit(1);

  if (!row) return null;

  const targets = await loadAnnouncementTargets(id);
  // Байгууллагын менежер аудитори/хугацаагүй харна; нэгжийн эрхтэй (D-29) бол хүрээнийх; бусад нь
  // аудиторид багтах + хугацаа дуусаагүй, эсвэл зохиогч.
  const notExpired = !row.expiresAt || row.expiresAt > now;
  const allowed = authority.org
    || row.authorId === userId
    || (row.isVisible && notExpired)
    || (!!authority.unitScope && canPublishTo(authority, row.audienceType, targets));
  if (!allowed) return null;

  const { isVisible: _isVisible, ...rest } = row;
  void _isVisible;
  return {
    ...(rest as AnnouncementRow),
    targetIds: [...targets.unitIds, ...targets.userIds],
    includeSubunits: targets.includeSubunits,
  };
}

/** Returns count of unread visible non-archived announcements for the current user. */
export async function getUnreadAnnouncementCount(): Promise<number> {
  await requireModule("announcements");
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();

  const now = new Date();

  // ANN-005: нэг эх сурвалж (дэд нэгж, Q-31 бүх томилгоо)
  const visible = await announcementVisibleTo(userId, orgId);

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
    .select({ n: sql<number>`count(*)::int` })
    .from(announcements)
    .where(
      and(
        eq(announcements.organizationId, orgId),
        eq(announcements.isArchived, false),
        or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now)),
        visible,
        sql`NOT EXISTS(${readSubquery})`,
      ),
    );

  return rows[0]?.n ?? 0;
}

// ── Mark as read ──────────────────────────────────────────────

export async function markAnnouncementRead(id: string): Promise<void> {
  try {
    await requireModule("announcements");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    // ANN-007: зөвхөн аудиторид багтах хүний уншилтыг бүртгэнэ (менежер/нэгжийн удирдлага аудиторийн
    // гадуур нээвэл «Уншсан» тоо хэтрэхгүй)
    const visible = await announcementVisibleTo(session.user.id, orgId);
    const [ann] = await db
      .select({ id: announcements.id })
      .from(announcements)
      .where(and(eq(announcements.id, id), eq(announcements.organizationId, orgId), visible))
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
    await requireModule("announcements");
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

    await requireAuthorOrManage({ ...ann, id: announcementId }, userId);

    const recipientIds = await resolveAnnouncementRecipients(orgId, ann.audienceType, await loadAnnouncementTargets(announcementId));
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

/**
 * Дэлгэрэнгүй хуудасны удирдах хэсэг (засах/архив, уншсан, reaction-ий дэлгэрэнгүй)-ийг харуулах эсэх —
 * server action-уудын requireAuthorOrManage-тэй яг ижил дүрэм (D-29 хүрээнээс гадуурх зарлал дээр
 * нэгжийн удирдлагад харуулахгүй — эс бол хэсгүүд нь FORBIDDEN шидэж хуудас унана).
 */
export async function canManageAnnouncement(id: string): Promise<boolean> {
  try {
    await requireModule("announcements");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const [ann] = await db
      .select({ id: announcements.id, authorId: announcements.authorId, audienceType: announcements.audienceType })
      .from(announcements)
      .where(and(eq(announcements.id, id), eq(announcements.organizationId, orgId)))
      .limit(1);
    if (!ann) return false;
    await requireAuthorOrManage(ann, session.user.id);
    return true;
  } catch {
    return false;
  }
}

// ── Manage list ───────────────────────────────────────────────

export async function listManagedAnnouncements(): Promise<ManagedAnnouncementRow[]> {
  const { session } = await requireAnyPermission(["announcement:manage", "announcement:manage:unit"]);
  const orgId = await getSessionOrgId();
  const authority = await getAnnouncementAuthority();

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

  // D-29: нэгжийн эрхтэй бол өөрийн зохиосон эсвэл аудитори нь хүрээнд багтах зарлал л
  const withTargets = await Promise.all(rows.map(async (r) => ({ r, t: await loadAnnouncementTargets(r.id) })));
  const visibleRows = authority.org
    ? withTargets
    : withTargets.filter(({ r, t }) => r.authorId === session.user.id || canPublishTo(authority, r.audienceType, t));

  // ANN-007: «Уншсан» = аудиторид багтах хүмүүсийн уншилт (аудиторийн гадуурх менежерийн нээлт тоологдохгүй)
  let allRecipients: Promise<string[]> | null = null; // «Бүх ажилтан» зарлалуудад нэг л удаа
  return Promise.all(visibleRows.map(async ({ r, t }) => {
    const recipients = r.audienceType === "all"
      ? await (allRecipients ??= resolveAnnouncementRecipients(orgId, "all", t))
      : await resolveAnnouncementRecipients(orgId, r.audienceType, t);
    let readCount = 0;
    if (recipients.length > 0) {
      const [c] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(announcementReads)
        .where(and(eq(announcementReads.announcementId, r.id), inArray(announcementReads.userId, recipients)));
      readCount = c?.n ?? 0;
    }
    return { ...r, readCount } as ManagedAnnouncementRow;
  }));
}

// ── Update ────────────────────────────────────────────────────

export async function updateAnnouncement(
  id: string,
  formData: FormData,
): Promise<ActionResult<void>> {
  try {
    await requireModule("announcements");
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

    await requireAuthorOrManage({ ...ann, id: id }, userId);

    const attachment = await resolveAttachmentUrl(formData.get("attachmentUrl"), orgId, ann.attachmentUrl);
    if (!attachment.ok) return { ok: false, error: attachment.error, fieldErrors: { attachmentUrl: attachment.error } };

    const oldTargets = await loadAnnouncementTargets(id);
    const oldRecipientIds = await resolveAnnouncementRecipients(orgId, ann.audienceType, oldTargets);
    const oldRecipientSet = new Set(oldRecipientIds);

    const raw = {
      title:         formData.get("title") as string,
      content:       formData.get("content") as string,
      audienceType:  formData.get("audienceType") as string,
      targetIds:     JSON.parse((formData.get("targetIds") as string) || "[]") as string[],
      includeSubunits: formData.get("includeSubunits") === "true",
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

    const { title, content, audienceType, targetIds, includeSubunits, priority, isPinned, expiresAt, attachmentUrl } =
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

    const newTargets: AnnouncementTargets = {
      unitIds: audienceType === "units" ? validTargetIds : [],
      userIds: audienceType === "users" ? validTargetIds : [],
      includeSubunits: audienceType === "units" && includeSubunits,
    };
    // D-29: байгууллагын эрхгүй бол шинэ аудитори нэгжийн хүрээнд байх ёстой. Эрхээ алдсан зохиогч
    // өөрийн зарлалын агуулгыг засаж болно, гэхдээ аудиторийг өөрчлөхгүй (хэзээ ч «all» болгож тэлэхгүй).
    const authority = await getAnnouncementAuthority();
    const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
    const audienceUnchanged = audienceType === ann.audienceType
      && sameIds(newTargets.unitIds, oldTargets.unitIds)
      && sameIds(newTargets.userIds, oldTargets.userIds)
      && newTargets.includeSubunits === oldTargets.includeSubunits;
    if (!authority.org && !audienceUnchanged && !canPublishTo(authority, audienceType, newTargets)) {
      return { ok: false, error: OUT_OF_SCOPE };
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
            includeSubunits: newTargets.includeSubunits,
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
    revalidatePath("/announcements");

    const newRecipientIds = await resolveAnnouncementRecipients(orgId, audienceType, newTargets);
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
    await requireModule("announcements");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({ authorId: announcements.authorId, audienceType: announcements.audienceType })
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

    await requireAuthorOrManage({ ...ann, id: id }, userId);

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
    revalidatePath("/announcements");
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
    await requireModule("announcements");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({ authorId: announcements.authorId, audienceType: announcements.audienceType, isPinned: announcements.isPinned })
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

    await requireAuthorOrManage({ ...ann, id: id }, userId);

    const newIsPinned = !ann.isPinned;
    await db
      .update(announcements)
      .set({ isPinned: newIsPinned, updatedAt: new Date() })
      .where(eq(announcements.id, id));

    revalidatePath("/announcements");
    revalidatePath(`/announcements/${id}`);
    revalidatePath("/announcements");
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

  // ANN-005: нэг эх сурвалж (дэд нэгж, Q-31 бүх томилгоо)
  const visible = await announcementVisibleTo(userId, orgId);

  const [row] = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(
      and(
        eq(announcements.id, announcementId),
        eq(announcements.organizationId, orgId),
        eq(announcements.isArchived, false),
        or(isNull(announcements.expiresAt), gt(announcements.expiresAt, now)),
        visible,
      ),
    )
    .limit(1);

  return !!row;
}

/** Returns whether the current user can react to this announcement. */
export async function checkCanReact(announcementId: string): Promise<boolean> {
  try {
    await requireModule("announcements");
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
    await requireModule("announcements");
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
    await requireModule("announcements");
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
    await requireModule("announcements");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [ann] = await db
      .select({ authorId: announcements.authorId, audienceType: announcements.audienceType })
      .from(announcements)
      .where(and(eq(announcements.id, announcementId), eq(announcements.organizationId, orgId)))
      .limit(1);
    if (!ann) return null;

    await requireAuthorOrManage({ ...ann, id: announcementId }, userId);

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
  /** D-29: нэгжийн эрхтэй бол «Бүх ажилтан» сонголтгүй, сонголт хүрээнийх л. */
  allowAll: boolean;
}> {
  await requireModule("announcements");
  // Зөвхөн зарлал нийтлэх/засах эрхтэй хүнд (өмнө нь дурын хэрэглэгч бүх ажилтны жагсаалт авч болдог байсан).
  // Эрхээ алдсан зохиогч өөрийн зарлалаа засах үед хоосон жагсаалт (аудитори өөрчлөхгүй).
  const ctx = await getAuthContext();
  const canPublish = ctx.isSuperAdmin || ctx.perms.has("announcement:manage") || ctx.perms.has("announcement:manage:unit");
  if (!canPublish) return { units: [], users: [], allowAll: false };
  const orgId = await getSessionOrgId();
  const authority = await getAnnouncementAuthority();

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

  if (!authority.org && authority.unitScope) {
    const { unitIds, userIds } = authority.unitScope;
    return {
      units: unitRows.filter((u) => unitIds.has(u.id)),
      users: (userRows as UserOption[]).filter((u) => userIds.has(u.id)),
      allowAll: false,
    };
  }
  return { units: unitRows, users: userRows as UserOption[], allowAll: true };
}
