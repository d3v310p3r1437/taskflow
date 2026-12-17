"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, isNull, ne, sql, count } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  letters,
  letterRecipients,
  letterAttachments,
  letterReplies,
  users,
  userOrgUnits,
  orgUnits,
  positions,
} from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { sendLetterSchema } from "@/lib/validators/letters";
import { dedupeRecipients, normalizeReplyBody, checkRecipientCount } from "@/lib/letters/rules";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";
import type { LetterTargetType } from "@/db/schema/letters";
import { requireModule } from "@/lib/modules/state";

// ── Types ─────────────────────────────────────────────────────

export type LetterListItem = {
  id:                   string;
  subject:              string;
  sentAt:               Date;
  senderName:           string;
  senderAvatar:         string | null;
  senderId:             string;
  recipientCount:       number;
  recipientNames:       string[];      // for sent letters: all recipient names
  recipientFirstAvatar: string | null; // for sent letters: first recipient avatar
  isRead?:              boolean;
  isReplyThread?:       boolean;       // true = reply notification in received tab
};

export type LetterListResult = {
  items:   LetterListItem[];
  hasMore: boolean;
};

export type LetterRecipientRow = {
  userId:     string;
  name:       string;
  readAt:     Date | null;
  targetType: string;
};

export type LetterReplyRow = {
  id:                   string;
  threadRecipientId:    string;
  threadRecipientName:  string;
  senderId:             string;
  senderName:           string;
  body:                 string;
  createdAt:            Date;
};

export type LetterDetail = {
  id:          string;
  subject:     string;
  body:        string;
  sentAt:      Date;
  senderId:    string;
  senderName:  string;
  isSender:    boolean;
  /** LET-003: the viewer is a recipient who has not opened it yet — the page marks it read from the client. */
  viewerUnread: boolean;
  recipients:  LetterRecipientRow[]; // only populated when isSender=true
  attachments: { id: string; fileUrl: string; fileName: string; fileType: string; fileSize: string }[];
  replies:     LetterReplyRow[];
};

export type OrgUserOption  = { id: string; label: string };
export type OrgUnitOption  = { id: string; name: string };
export type PositionOption = { id: string; name: string };

// ── Helpers ───────────────────────────────────────────────────

type ResolvedRecipient = { userId: string; targetType: LetterTargetType };

async function resolveRecipients(
  orgId: string,
  targetType: "users" | "positions" | "units",
  targetIds: string[],
): Promise<ResolvedRecipient[]> {
  if (targetIds.length === 0) return [];

  const idList = sql.join(targetIds.map((id) => sql`${id}::uuid`), sql`, `);

  if (targetType === "users") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          sql`${users.id} = ANY(ARRAY[${idList}])`,
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
        ),
      );
    return rows.map((r) => ({ userId: r.id, targetType: "user" as LetterTargetType }));
  }

  if (targetType === "positions") {
    const rows = await db
      .selectDistinct({ id: userOrgUnits.userId })
      .from(userOrgUnits)
      .innerJoin(users, eq(users.id, userOrgUnits.userId))
      .where(
        and(
          sql`${userOrgUnits.positionId} = ANY(ARRAY[${idList}])`,
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
        ),
      );
    return rows.map((r) => ({ userId: r.id, targetType: "position" as LetterTargetType }));
  }

  // units
  const rows = await db
    .selectDistinct({ id: userOrgUnits.userId })
    .from(userOrgUnits)
    .innerJoin(users, eq(users.id, userOrgUnits.userId))
    .where(
      and(
        sql`${userOrgUnits.orgUnitId} = ANY(ARRAY[${idList}])`,
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
      ),
    );
  return rows.map((r) => ({ userId: r.id, targetType: "unit" as LetterTargetType }));
}

// ── Send Letter ───────────────────────────────────────────────

export async function sendLetter(data: {
  subject:      string;
  body:         string;
  targetType:   string;
  targetIds:    string[];
  // LET-001: клиентийн `attachments`-ийг (URL/мета шалгалтгүй) хүлээн авахаа больсон — UI ашигладаггүй,
  // захидлын хавсралт upload урсгал байхгүй. Хуучин хавсралтыг унших хэсэг хэвээр.
}): Promise<ActionResult<{ id: string }>> {
  try {
    await requireModule("letters");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = sendLetterSchema.safeParse(data);
    if (!parsed.success) {
      return {
        ok:          false,
        error:       parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { subject, body, targetType, targetIds } = parsed.data;

    const recipients = await resolveRecipients(orgId, targetType, targetIds);
    if (recipients.length === 0) {
      return { ok: false, error: "Хүлээн авагч олдсонгүй. Сонгосон хүн/нэгж/албан тушаал идэвхтэй байгаа эсэхийг шалгана уу." };
    }

    const deduped = dedupeRecipients(recipients);
    // LET-002 / Q-29: a unit/position selection can expand to the whole organization
    const countError = checkRecipientCount(deduped.length);
    if (countError) return { ok: false, error: countError };

    const [created] = await withOrg(orgId, async (tx) => {
      const [row] = await tx
        .insert(letters)
        .values({
          organizationId: orgId,
          senderId:       session.user.id,
          subject,
          body,
          status:         "sent",
        })
        .returning({ id: letters.id });

      await tx.insert(letterRecipients).values(
        deduped.map(({ userId, targetType: tt }) => ({
          letterId:       row.id,
          organizationId: orgId,
          userId,
          targetType:     tt,
        })),
      );

      return [row];
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "letter.sent",
      targetType:     "letter",
      targetId:       created.id,
      targetLabel:    subject,
      summary:        `"${subject}" захидал ${deduped.length} хүнд илгээгдлээ`,
      metadata:       { targetType, recipientCount: deduped.length },
    });

    void Promise.all(
      deduped
        .filter(({ userId }) => userId !== session.user.id)
        .map(({ userId }) =>
          notify({
            organizationId: orgId,
            userId,
            actorId:        session.user.id,
            type:           "letter",
            title:          "Шинэ албан захидал",
            body:           (actorLabel) => `${actorLabel}: ${subject}`,
            link:           `/letters/${created.id}`,
          }),
        ),
    );

    revalidatePath("/letters");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    logActionError("letters#sendLetter", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Send Reply ────────────────────────────────────────────────

export async function sendLetterReply(
  letterId: string,
  body: string,
  threadRecipientId?: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireModule("letters");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const replyBody = normalizeReplyBody(body);
    if (!replyBody.ok) {
      return { ok: false, error: replyBody.error };
    }
    const trimmedBody = replyBody.body;

    const [letter] = await withOrg(orgId, (tx) => tx
      .select({ id: letters.id, senderId: letters.senderId, subject: letters.subject })
      .from(letters)
      .where(and(eq(letters.id, letterId), eq(letters.organizationId, orgId)))
      .limit(1));

    if (!letter) return { ok: false, error: "Захидал олдсонгүй." };

    const isSender = letter.senderId === session.user.id;
    let resolvedThreadRecipientId: string;

    if (isSender) {
      if (!threadRecipientId) return { ok: false, error: "Хариулах хүлээн авагчийг заана уу." };
      const [recipRow] = await db
        .select({ id: letterRecipients.id })
        .from(letterRecipients)
        .where(
          and(
            eq(letterRecipients.letterId, letterId),
            eq(letterRecipients.userId, threadRecipientId),
            eq(letterRecipients.organizationId, orgId),
          ),
        )
        .limit(1);
      if (!recipRow) return { ok: false, error: "Тухайн хүлээн авагч энэ захидалд байхгүй." };
      resolvedThreadRecipientId = threadRecipientId;
    } else {
      const [recipRow] = await db
        .select({ id: letterRecipients.id })
        .from(letterRecipients)
        .where(
          and(
            eq(letterRecipients.letterId, letterId),
            eq(letterRecipients.userId, session.user.id),
            eq(letterRecipients.organizationId, orgId),
          ),
        )
        .limit(1);
      if (!recipRow) return { ok: false, error: "Энэ захидалд хариу бичих эрхгүй." };
      resolvedThreadRecipientId = session.user.id;
    }

    const [created] = await db
      .insert(letterReplies)
      .values({
        letterId,
        organizationId:    orgId,
        threadRecipientId: resolvedThreadRecipientId,
        senderId:          session.user.id,
        body:              trimmedBody,
      })
      .returning({ id: letterReplies.id });

    const actorName = session.user.name ?? "Нэргүй";

    if (isSender) {
      // Sender replied → notify the thread recipient
      void notify({
        organizationId: orgId,
        userId:         resolvedThreadRecipientId,
        actorId:        session.user.id,
        type:           "letter",
        title:          "Захидалд хариу ирлээ",
        body:           (_) => `${actorName}: ${letter.subject}`,
        link:           `/letters/${letterId}`,
      });
    } else {
      // Recipient replied → notify original sender
      if (letter.senderId !== session.user.id) {
        void notify({
          organizationId: orgId,
          userId:         letter.senderId,
          actorId:        session.user.id,
          type:           "letter",
          title:          "Захидалд хариу ирлээ",
          body:           (_) => `${actorName}: ${letter.subject}`,
          link:           `/letters/${letterId}`,
        });
      }
    }

    revalidatePath(`/letters/${letterId}`);
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    logActionError("letters#sendLetterReply", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Get Received Letters ───────────────────────────────────────

export async function getReceivedLetters(
  opts?: { offset?: number; limit?: number },
): Promise<LetterListResult> {
  await requireModule("letters");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  const LIMIT   = Math.min(Math.max(Math.trunc(Number(opts?.limit ?? 20)) || 20, 1), 100);
  const OFFSET  = Math.max(Math.trunc(Number(opts?.offset ?? 0)) || 0, 0);

  const senderAlias = alias(users, "sender_u");

  // Letters sent to me
  const regularRows = await withOrg(orgId, (tx) => tx
    .select({
      id:              letters.id,
      subject:         letters.subject,
      sentAt:          letters.sentAt,
      senderId:        letters.senderId,
      senderLastName:  senderAlias.lastName,
      senderFirstName: senderAlias.firstName,
      senderAvatar:    senderAlias.avatarUrl,
      readAt:          letterRecipients.readAt,
    })
    .from(letterRecipients)
    .innerJoin(letters,     eq(letters.id,     letterRecipients.letterId))
    .innerJoin(senderAlias, eq(senderAlias.id, letters.senderId))
    .where(
      and(
        eq(letterRecipients.userId,         session.user.id),
        eq(letterRecipients.organizationId, orgId),
      ),
    )
    .orderBy(desc(letters.sentAt), desc(letters.id))
    .limit(OFFSET + LIMIT + 1)); // LET-004: the merged top-K needs at most each source's top-K

  // Letters I sent that received at least one reply
  const meSenderAlias = alias(users, "me_sender");
  const replyThreadRows = await withOrg(orgId, (tx) => tx
    .selectDistinct({
      id:              letters.id,
      subject:         letters.subject,
      sentAt:          letters.sentAt,
      senderId:        letters.senderId,
      senderLastName:  meSenderAlias.lastName,
      senderFirstName: meSenderAlias.firstName,
      senderAvatar:    meSenderAlias.avatarUrl,
    })
    .from(letters)
    .innerJoin(meSenderAlias, eq(meSenderAlias.id, letters.senderId))
    .innerJoin(
      letterReplies,
      and(eq(letterReplies.letterId, letters.id), eq(letterReplies.organizationId, orgId)),
    )
    .where(and(eq(letters.senderId, session.user.id), eq(letters.organizationId, orgId)))
    .orderBy(desc(letters.sentAt), desc(letters.id))
    .limit(OFFSET + LIMIT + 1));

  // Recipient counts for all collected letter IDs
  const allIds = [...new Set([...regularRows.map((r) => r.id), ...replyThreadRows.map((r) => r.id)])];
  if (allIds.length === 0) return { items: [], hasMore: false };

  const idSql   = sql.join(allIds.map((id) => sql`${id}::uuid`), sql`, `);
  const countRows = await db
    .select({ letterId: letterRecipients.letterId, cnt: count() })
    .from(letterRecipients)
    .where(sql`${letterRecipients.letterId} = ANY(ARRAY[${idSql}])`)
    .groupBy(letterRecipients.letterId);
  const countMap = new Map(countRows.map((r) => [r.letterId, Number(r.cnt)]));

  // Latest non-self replier per reply-thread letter (for avatar display)
  const replierMap = new Map<string, { name: string; avatar: string | null }>();
  if (replyThreadRows.length > 0) {
    const rtIdSql    = sql.join(replyThreadRows.map((r) => sql`${r.id}::uuid`), sql`, `);
    const replierUser = alias(users, "replier_u");
    const replierRows = await db
      .select({
        letterId:  letterReplies.letterId,
        lastName:  replierUser.lastName,
        firstName: replierUser.firstName,
        avatarUrl: replierUser.avatarUrl,
        createdAt: letterReplies.createdAt,
      })
      .from(letterReplies)
      .innerJoin(replierUser, eq(replierUser.id, letterReplies.senderId))
      .where(
        and(
          sql`${letterReplies.letterId} = ANY(ARRAY[${rtIdSql}])`,
          eq(letterReplies.organizationId, orgId),
          ne(letterReplies.senderId, session.user.id),
        ),
      )
      .orderBy(desc(letterReplies.createdAt));

    for (const r of replierRows) {
      if (!replierMap.has(r.letterId)) {
        replierMap.set(r.letterId, {
          name:   `${r.lastName.charAt(0)}.${r.firstName}`,
          avatar: r.avatarUrl ?? null,
        });
      }
    }
  }

  const regularItems: LetterListItem[] = regularRows.map((r) => ({
    id:                   r.id,
    subject:              r.subject,
    sentAt:               r.sentAt,
    senderId:             r.senderId,
    senderName:           `${r.senderLastName.charAt(0)}.${r.senderFirstName}`,
    senderAvatar:         r.senderAvatar ?? null,
    recipientCount:       countMap.get(r.id) ?? 1,
    recipientNames:       [],
    recipientFirstAvatar: null,
    isRead:               r.readAt !== null,
    isReplyThread:        false,
  }));

  const replyItems: LetterListItem[] = replyThreadRows.map((r) => {
    const replier = replierMap.get(r.id);
    return {
      id:                   r.id,
      subject:              r.subject,
      sentAt:               r.sentAt,
      senderId:             r.senderId,
      senderName:           replier?.name ?? `${r.senderLastName.charAt(0)}.${r.senderFirstName}`,
      senderAvatar:         replier?.avatar ?? null,
      recipientCount:       countMap.get(r.id) ?? 0,
      recipientNames:       [],
      recipientFirstAvatar: null,
      isRead:               true,
      isReplyThread:        true,
    };
  });

  // Merge, deduplicate (same letter can't be in both sets), sort by sentAt DESC then id DESC
  const seen   = new Set<string>();
  const merged: LetterListItem[] = [];
  for (const item of [...regularItems, ...replyItems].sort(
    (a, b) => b.sentAt.getTime() - a.sentAt.getTime() || b.id.localeCompare(a.id),
  )) {
    if (!seen.has(item.id)) { seen.add(item.id); merged.push(item); }
  }

  const hasMore = merged.length > OFFSET + LIMIT;
  return { items: merged.slice(OFFSET, OFFSET + LIMIT), hasMore };
}

// ── Get Sent Letters ───────────────────────────────────────────

export async function getSentLetters(
  opts?: { offset?: number; limit?: number },
): Promise<LetterListResult> {
  await requireModule("letters");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  const LIMIT   = Math.min(Math.max(Math.trunc(Number(opts?.limit ?? 20)) || 20, 1), 100);
  const OFFSET  = Math.max(Math.trunc(Number(opts?.offset ?? 0)) || 0, 0);

  const rows = await withOrg(orgId, (tx) => tx
    .select({
      id:              letters.id,
      subject:         letters.subject,
      sentAt:          letters.sentAt,
      senderId:        letters.senderId,
      senderLastName:  users.lastName,
      senderFirstName: users.firstName,
      senderAvatar:    users.avatarUrl,
    })
    .from(letters)
    .innerJoin(users, eq(users.id, letters.senderId))
    .where(and(eq(letters.senderId, session.user.id), eq(letters.organizationId, orgId)))
    .orderBy(desc(letters.sentAt), desc(letters.id))
    .offset(OFFSET)
    .limit(LIMIT + 1)); // LET-004: page in the DB (one extra row tells hasMore)

  const hasMore = rows.length > LIMIT;
  const pageRows = rows.slice(0, LIMIT);
  const ids = pageRows.map((r) => r.id);
  if (ids.length === 0) return { items: [], hasMore: false };

  const idSql = sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

  // Fetch recipients with names + avatars
  const recipientAlias = alias(users, "recip_u");
  const recipientRows  = await db
    .select({
      letterId:  letterRecipients.letterId,
      lastName:  recipientAlias.lastName,
      firstName: recipientAlias.firstName,
      avatarUrl: recipientAlias.avatarUrl,
    })
    .from(letterRecipients)
    .innerJoin(recipientAlias, eq(recipientAlias.id, letterRecipients.userId))
    .where(sql`${letterRecipients.letterId} = ANY(ARRAY[${idSql}])`)
    .orderBy(recipientAlias.lastName, recipientAlias.firstName);

  // Group by letterId
  const recipMap = new Map<string, { names: string[]; firstAvatar: string | null; count: number }>();
  for (const r of recipientRows) {
    if (!recipMap.has(r.letterId)) {
      recipMap.set(r.letterId, { names: [], firstAvatar: null, count: 0 });
    }
    const entry = recipMap.get(r.letterId)!;
    entry.names.push(`${r.lastName.charAt(0)}.${r.firstName}`);
    if (entry.firstAvatar === null) entry.firstAvatar = r.avatarUrl ?? null;
    entry.count++;
  }

  const items: LetterListItem[] = pageRows.map((r) => {
    const recips = recipMap.get(r.id);
    return {
      id:                   r.id,
      subject:              r.subject,
      sentAt:               r.sentAt,
      senderId:             r.senderId,
      senderName:           `${r.senderLastName.charAt(0)}.${r.senderFirstName}`,
      senderAvatar:         r.senderAvatar ?? null,
      recipientCount:       recips?.count ?? 0,
      recipientNames:       recips?.names ?? [],
      recipientFirstAvatar: recips?.firstAvatar ?? null,
      isReplyThread:        false,
    };
  });

  return { items, hasMore };
}

// ── Get Letter By Id ──────────────────────────────────────────

export async function getLetterById(
  letterId: string,
): Promise<ActionResult<LetterDetail>> {
  try {
    await requireModule("letters");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const [row] = await withOrg(orgId, (tx) => tx
      .select({
        id:              letters.id,
        subject:         letters.subject,
        body:            letters.body,
        sentAt:          letters.sentAt,
        senderId:        letters.senderId,
        senderLastName:  users.lastName,
        senderFirstName: users.firstName,
      })
      .from(letters)
      .innerJoin(users, eq(users.id, letters.senderId))
      .where(
        and(
          eq(letters.id,             letterId),
          eq(letters.organizationId, orgId),
        ),
      )
      .limit(1));

    if (!row) return { ok: false, error: "Захидал олдсонгүй." };

    const isSender = row.senderId === session.user.id;
    let viewerUnread = false;

    if (!isSender) {
      const [recipientRow] = await db
        .select({ id: letterRecipients.id, readAt: letterRecipients.readAt })
        .from(letterRecipients)
        .where(
          and(
            eq(letterRecipients.letterId,       letterId),
            eq(letterRecipients.userId,         session.user.id),
            eq(letterRecipients.organizationId, orgId),
          ),
        )
        .limit(1);
      if (!recipientRow) return { ok: false, error: "Энэ захидлыг харах эрхгүй." };
      // LET-003: no write during render (prefetch / bots); markLetterRead runs from the client.
      viewerUnread = recipientRow.readAt === null;
    }

    // Aliases for double join on users in replies
    const threadUser  = alias(users, "thread_user");
    const replyUser   = alias(users, "reply_user");

    const [recipientsRows, attachmentsRows, repliesRows] = await Promise.all([
      isSender
        ? db
            .select({
              userId:     letterRecipients.userId,
              lastName:   users.lastName,
              firstName:  users.firstName,
              readAt:     letterRecipients.readAt,
              targetType: letterRecipients.targetType,
            })
            .from(letterRecipients)
            .innerJoin(users, eq(users.id, letterRecipients.userId))
            .where(and(eq(letterRecipients.letterId, letterId), eq(letterRecipients.organizationId, orgId)))
            .orderBy(users.lastName, users.firstName)
        : Promise.resolve([]),
      db
        .select({
          id:       letterAttachments.id,
          fileUrl:  letterAttachments.fileUrl,
          fileName: letterAttachments.fileName,
          fileType: letterAttachments.fileType,
          fileSize: letterAttachments.fileSize,
        })
        .from(letterAttachments)
        .where(and(eq(letterAttachments.letterId, letterId), eq(letterAttachments.organizationId, orgId))),
      db
        .select({
          id:                        letterReplies.id,
          threadRecipientId:         letterReplies.threadRecipientId,
          senderId:                  letterReplies.senderId,
          body:                      letterReplies.body,
          createdAt:                 letterReplies.createdAt,
          threadRecipientLastName:   threadUser.lastName,
          threadRecipientFirstName:  threadUser.firstName,
          senderLastName:            replyUser.lastName,
          senderFirstName:           replyUser.firstName,
        })
        .from(letterReplies)
        .innerJoin(threadUser, eq(threadUser.id, letterReplies.threadRecipientId))
        .innerJoin(replyUser,  eq(replyUser.id,  letterReplies.senderId))
        .where(
          isSender
            ? and(eq(letterReplies.letterId, letterId), eq(letterReplies.organizationId, orgId))
            : and(
                eq(letterReplies.letterId, letterId),
                eq(letterReplies.organizationId, orgId),
                eq(letterReplies.threadRecipientId, session.user.id),
              ),
        )
        .orderBy(asc(letterReplies.createdAt)),
    ]);

    return {
      ok: true,
      data: {
        id:         row.id,
        subject:    row.subject,
        body:       row.body,
        sentAt:     row.sentAt,
        senderId:   row.senderId,
        senderName: `${row.senderLastName.charAt(0)}.${row.senderFirstName}`,
        isSender,
        viewerUnread,
        recipients: recipientsRows.map((r) => ({
          userId:     r.userId,
          name:       `${r.lastName.charAt(0)}.${r.firstName}`,
          readAt:     r.readAt,
          targetType: r.targetType,
        })),
        attachments: attachmentsRows,
        replies:     repliesRows.map((r) => ({
          id:                  r.id,
          threadRecipientId:   r.threadRecipientId,
          threadRecipientName: `${r.threadRecipientLastName.charAt(0)}.${r.threadRecipientFirstName}`,
          senderId:            r.senderId,
          senderName:          `${r.senderLastName.charAt(0)}.${r.senderFirstName}`,
          body:                r.body,
          createdAt:           r.createdAt,
        })),
      },
    };
  } catch (err: unknown) {
    logActionError("letters#getLetterById", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Mark Read ─────────────────────────────────────────────────
// LET-003: called by the detail page after render; refreshes the list / sidebar unread count.

export async function markLetterRead(letterId: string): Promise<ActionResult> {
  try {
    if (!z.string().uuid().safeParse(letterId).success) return { ok: false, error: "Захидал олдсонгүй." };
    await requireModule("letters");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const marked = await db
      .update(letterRecipients)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(letterRecipients.letterId,       letterId),
          eq(letterRecipients.userId,         session.user.id),
          eq(letterRecipients.organizationId, orgId),
          isNull(letterRecipients.readAt),
        ),
      )
      .returning({ id: letterRecipients.id });
    if (marked.length > 0) revalidatePath("/letters");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("letters#markLetterRead", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Unread Count ──────────────────────────────────────────────

export async function getUnreadLetterCount(): Promise<number> {
  try {
    await requireModule("letters");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const [row] = await db
      .select({ cnt: count() })
      .from(letterRecipients)
      .where(
        and(
          eq(letterRecipients.userId,         session.user.id),
          eq(letterRecipients.organizationId, orgId),
          isNull(letterRecipients.readAt),
        ),
      );
    return Number(row?.cnt ?? 0);
  } catch {
    return 0;
  }
}

// ── Form Data ─────────────────────────────────────────────────

export async function getLetterFormData(): Promise<{
  orgUsers:      OrgUserOption[];
  orgPositions:  PositionOption[];
  orgUnitsData:  OrgUnitOption[];
}> {
  await requireModule("letters");
  const orgId = await getSessionOrgId();
  await requireSession();

  const [usersRows, positionsRows, unitsRows] = await Promise.all([
    db
      .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      .orderBy(users.firstName, users.lastName),
    db
      .select({ id: positions.id, name: positions.name })
      .from(positions)
      .where(eq(positions.organizationId, orgId))
      .orderBy(positions.sortOrder, positions.name),
    db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
      .orderBy(orgUnits.orderIndex, orgUnits.name),
  ]);

  return {
    orgUsers:     usersRows.map((u) => ({ id: u.id, label: `${u.lastName.charAt(0)}.${u.firstName}` })),
    orgPositions: positionsRows,
    orgUnitsData: unitsRows.map((u) => ({ id: u.id, name: u.name })),
  };
}
