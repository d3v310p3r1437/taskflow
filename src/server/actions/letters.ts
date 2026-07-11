"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNull, sql, count } from "drizzle-orm";
import { db } from "@/db";
import {
  letters,
  letterRecipients,
  letterAttachments,
  users,
  userOrgUnits,
  orgUnits,
  positions,
} from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { sendLetterSchema } from "@/lib/validators/letters";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import type { LetterTargetType } from "@/db/schema/letters";

// ── Types ─────────────────────────────────────────────────────

export type LetterListItem = {
  id:           string;
  subject:      string;
  sentAt:       Date;
  senderName:   string;
  senderId:     string;
  recipientCount: number;
  isRead?:      boolean; // only set in received list
};

export type LetterRecipientRow = {
  userId:     string;
  name:       string;
  readAt:     Date | null;
  targetType: string;
};

export type LetterDetail = {
  id:           string;
  subject:      string;
  body:         string;
  sentAt:       Date;
  senderId:     string;
  senderName:   string;
  recipients:   LetterRecipientRow[];
  attachments:  { id: string; fileUrl: string; fileName: string; fileType: string; fileSize: string }[];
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
  subject:     string;
  body:        string;
  targetType:  string;
  targetIds:   string[];
  attachments?: { fileUrl: string; fileName: string; fileType: string; fileSize: string }[];
}): Promise<ActionResult<{ id: string }>> {
  try {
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

    // Deduplicate by userId, first occurrence wins
    const seen  = new Set<string>();
    const deduped = recipients.filter(({ userId }) => {
      if (seen.has(userId)) return false;
      seen.add(userId);
      return true;
    });

    const [created] = await db.transaction(async (tx) => {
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

      const atts = data.attachments ?? [];
      if (atts.length > 0) {
        await tx.insert(letterAttachments).values(
          atts.map((a) => ({
            letterId:       row.id,
            organizationId: orgId,
            fileUrl:        a.fileUrl,
            fileName:       a.fileName,
            fileType:       a.fileType,
            fileSize:       a.fileSize,
          })),
        );
      }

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
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Get Received Letters ───────────────────────────────────────

export async function getReceivedLetters(): Promise<LetterListItem[]> {
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const rows = await db
    .select({
      id:             letters.id,
      subject:        letters.subject,
      sentAt:         letters.sentAt,
      senderId:       letters.senderId,
      senderLastName: users.lastName,
      senderFirstName: users.firstName,
      readAt:         letterRecipients.readAt,
    })
    .from(letterRecipients)
    .innerJoin(letters, eq(letters.id, letterRecipients.letterId))
    .innerJoin(users,   eq(users.id,   letters.senderId))
    .where(
      and(
        eq(letterRecipients.userId,         session.user.id),
        eq(letterRecipients.organizationId, orgId),
      ),
    )
    .orderBy(desc(letters.sentAt));

  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return [];

  const countRows = await db
    .select({ letterId: letterRecipients.letterId, cnt: count() })
    .from(letterRecipients)
    .where(
      sql`${letterRecipients.letterId} = ANY(ARRAY[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}])`,
    )
    .groupBy(letterRecipients.letterId);

  const countMap = new Map(countRows.map((r) => [r.letterId, Number(r.cnt)]));

  return rows.map((r) => ({
    id:             r.id,
    subject:        r.subject,
    sentAt:         r.sentAt,
    senderId:       r.senderId,
    senderName:     `${r.senderLastName.charAt(0)}.${r.senderFirstName}`,
    recipientCount: countMap.get(r.id) ?? 1,
    isRead:         r.readAt !== null,
  }));
}

// ── Get Sent Letters ───────────────────────────────────────────

export async function getSentLetters(): Promise<LetterListItem[]> {
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const rows = await db
    .select({
      id:      letters.id,
      subject: letters.subject,
      sentAt:  letters.sentAt,
      senderId: letters.senderId,
      senderLastName:  users.lastName,
      senderFirstName: users.firstName,
    })
    .from(letters)
    .innerJoin(users, eq(users.id, letters.senderId))
    .where(
      and(
        eq(letters.senderId,       session.user.id),
        eq(letters.organizationId, orgId),
      ),
    )
    .orderBy(desc(letters.sentAt));

  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return [];

  const countRows = await db
    .select({ letterId: letterRecipients.letterId, cnt: count() })
    .from(letterRecipients)
    .where(
      sql`${letterRecipients.letterId} = ANY(ARRAY[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}])`,
    )
    .groupBy(letterRecipients.letterId);

  const countMap = new Map(countRows.map((r) => [r.letterId, Number(r.cnt)]));

  return rows.map((r) => ({
    id:             r.id,
    subject:        r.subject,
    sentAt:         r.sentAt,
    senderId:       r.senderId,
    senderName:     `${r.senderLastName.charAt(0)}.${r.senderFirstName}`,
    recipientCount: countMap.get(r.id) ?? 0,
  }));
}

// ── Get Letter By Id ──────────────────────────────────────────

export async function getLetterById(
  letterId: string,
): Promise<ActionResult<LetterDetail>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const [row] = await db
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
      .limit(1);

    if (!row) return { ok: false, error: "Захидал олдсонгүй." };

    // Check access: must be sender or recipient
    const isSender = row.senderId === session.user.id;
    if (!isSender) {
      const [recipientRow] = await db
        .select({ id: letterRecipients.id })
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

      // Auto mark as read
      await db
        .update(letterRecipients)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(letterRecipients.letterId, letterId),
            eq(letterRecipients.userId,   session.user.id),
            isNull(letterRecipients.readAt),
          ),
        );
    }

    const [recipientsRows, attachmentsRows] = await Promise.all([
      db
        .select({
          userId:     letterRecipients.userId,
          lastName:   users.lastName,
          firstName:  users.firstName,
          readAt:     letterRecipients.readAt,
          targetType: letterRecipients.targetType,
        })
        .from(letterRecipients)
        .innerJoin(users, eq(users.id, letterRecipients.userId))
        .where(eq(letterRecipients.letterId, letterId))
        .orderBy(users.lastName, users.firstName),
      db
        .select({
          id:       letterAttachments.id,
          fileUrl:  letterAttachments.fileUrl,
          fileName: letterAttachments.fileName,
          fileType: letterAttachments.fileType,
          fileSize: letterAttachments.fileSize,
        })
        .from(letterAttachments)
        .where(eq(letterAttachments.letterId, letterId)),
    ]);

    return {
      ok: true,
      data: {
        id:          row.id,
        subject:     row.subject,
        body:        row.body,
        sentAt:      row.sentAt,
        senderId:    row.senderId,
        senderName:  `${row.senderLastName.charAt(0)}.${row.senderFirstName}`,
        recipients:  recipientsRows.map((r) => ({
          userId:     r.userId,
          name:       `${r.lastName.charAt(0)}.${r.firstName}`,
          readAt:     r.readAt,
          targetType: r.targetType,
        })),
        attachments: attachmentsRows,
      },
    };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Unread Count ──────────────────────────────────────────────

export async function getUnreadLetterCount(): Promise<number> {
  try {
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
  const orgId = await getSessionOrgId();
  await requireSession();

  const [usersRows, positionsRows, unitsRows] = await Promise.all([
    db
      .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      .orderBy(users.lastName, users.firstName),
    db
      .select({ id: positions.id, name: positions.name })
      .from(positions)
      .where(eq(positions.organizationId, orgId))
      .orderBy(positions.name),
    db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
      .orderBy(orgUnits.name),
  ]);

  return {
    orgUsers:     usersRows.map((u) => ({ id: u.id, label: `${u.lastName.charAt(0)}.${u.firstName}` })),
    orgPositions: positionsRows,
    orgUnitsData: unitsRows.map((u) => ({ id: u.id, name: u.name })),
  };
}
