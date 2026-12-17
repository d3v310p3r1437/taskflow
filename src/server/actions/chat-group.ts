"use server";

import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import {
  conversations, conversationMembers, chatMessages, users,
} from "@/db/schema";
import { requireSession, getSessionOrgId, allowWhileGated } from "@/lib/rbac";
import { chatEmitter } from "@/lib/chat-emitter";
import { writeAuditLog } from "@/lib/audit";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

export type GroupMember = {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  role: string;
  joinedAt: string;
};

type DbExecutor = typeof db | OrgTx;

// ── Helper: resolve membership + role ────────────────────────────────

async function getMembership(conversationId: string, userId: string, orgId: string) {
  const [row] = await db
    .select({ memberId: conversationMembers.id, role: conversationMembers.role })
    .from(conversationMembers)
    .innerJoin(conversations, and(
      eq(conversations.id, conversationMembers.conversationId),
      eq(conversations.organizationId, orgId),
      eq(conversations.type, "group"),
      isNull(conversations.deletedAt),
    ))
    .where(and(
      eq(conversationMembers.conversationId, conversationId),
      eq(conversationMembers.userId, userId),
    ))
    .limit(1);
  return row ?? null;
}

async function fetchName(exec: DbExecutor, userId: string): Promise<string> {
  const [u] = await exec
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u ? `${u.lastName} ${u.firstName}`.trim() : "Хэрэглэгч";
}

// ── System message: insert + bump conversation, return the row ────────

async function postSystemMessage(
  exec: OrgTx, // RLS: chat_messages insert needs the withOrg transaction
  conversationId: string,
  orgId: string,
  actorId: string,
  text: string,
) {
  const [msg] = await exec
    .insert(chatMessages)
    .values({ conversationId, organizationId: orgId, senderId: actorId, content: text, type: "system" })
    .returning();
  await exec.update(conversations).set({ updatedAt: msg.createdAt })
    .where(eq(conversations.id, conversationId));
  return msg;
}

// Build the SSE new_message payload for a system message (no avatar/actions client-side).
function systemMessagePayload(
  conversationId: string,
  msg: { id: string; senderId: string; content: string; createdAt: Date },
) {
  const iso = msg.createdAt.toISOString();
  return {
    type:           "new_message" as const,
    conversationId,
    message: {
      id:              msg.id,
      senderId:        msg.senderId,
      senderFirstName: "",
      senderLastName:  "",
      senderAvatarUrl: null,
      content:         msg.content,
      type:            "system",
      createdAt:       iso,
      editedAt:        null,
      deletedAt:       null,
      replyTo:         null,
      replyToMessage:  null,
      attachments:     [],
      reactions:       [],
      mentions:        [],
    },
    lastMessage: { content: msg.content, type: "system", createdAt: iso, senderId: msg.senderId },
  };
}

async function currentMemberIds(conversationId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, conversationId));
  return rows.map((r) => r.userId);
}

async function broadcastToMembers(conversationId: string, payload: object) {
  for (const uid of await currentMemberIds(conversationId)) {
    chatEmitter.emit(uid, payload);
  }
}

// ── createGroupConversation ───────────────────────────────────────────

export async function createGroupConversation(
  name: string,
  memberUserIds: string[],
): Promise<ActionResult<{ conversationId: string }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const trimmedName = name.trim();
    if (!trimmedName)           return { ok: false, error: "Групп нэр хоосон байж болохгүй." };
    if (trimmedName.length > 100) return { ok: false, error: "Групп нэр 100 тэмдэгтээс хэтрэхгүй байх ёстой." };

    const uniqueIds = Array.from(new Set(memberUserIds.filter((id) => id !== userId)));
    if (uniqueIds.length === 0) {
      return { ok: false, error: "Дор хаяж нэг гишүүн нэмнэ үү." };
    }

    // Verify all target users are active and in same org
    const validUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(and(
        inArray(users.id, uniqueIds),
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
      ));

    if (validUsers.length !== uniqueIds.length) {
      return { ok: false, error: "Зарим хэрэглэгч энэ байгууллагад байхгүй эсвэл идэвхгүй байна." };
    }

    const conversationId = await withOrg(orgId, async (tx) => {
      const [conv] = await tx
        .insert(conversations)
        .values({ organizationId: orgId, type: "group", name: trimmedName, createdBy: userId })
        .returning({ id: conversations.id });

      // Creator gets admin role; others get member
      await tx.insert(conversationMembers).values([
        { conversationId: conv.id, userId, role: "admin" },
        ...uniqueIds.map((uid) => ({ conversationId: conv.id, userId: uid, role: "member" })),
      ]);

      const creatorName = await fetchName(tx, userId);
      await postSystemMessage(tx, conv.id, orgId, userId, `${creatorName} группыг үүсгэлээ`);

      return conv.id;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: userId,
      actorName:   session.user.name ?? null,
      action:      "group_conversation.created",
      targetType:  "conversation",
      targetId:    conversationId,
      targetLabel: trimmedName,
      summary:     `Групп чат үүсгэлээ: "${trimmedName}" (${uniqueIds.length + 1} гишүүн)`,
      metadata:    { name: trimmedName, memberCount: uniqueIds.length + 1 },
    });

    // Notify all members (including creator) so their list refreshes
    const allMemberIds = [userId, ...uniqueIds];
    for (const mid of allMemberIds) {
      chatEmitter.emit(mid, { type: "conversation_created", conversationId });
    }

    return { ok: true, data: { conversationId } };
  } catch {
    return { ok: false, error: "Групп үүсгэхэд алдаа гарлаа." };
  }
}

// ── getGroupMembers (any member may view the full list) ───────────────

export async function getGroupMembers(
  conversationId: string,
): Promise<ActionResult<GroupMember[]>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    const rows = await db
      .select({
        id:        conversationMembers.id,
        userId:    conversationMembers.userId,
        role:      conversationMembers.role,
        joinedAt:  conversationMembers.joinedAt,
        firstName: users.firstName,
        lastName:  users.lastName,
        avatarUrl: users.avatarUrl,
      })
      .from(conversationMembers)
      .innerJoin(users, eq(users.id, conversationMembers.userId))
      .where(eq(conversationMembers.conversationId, conversationId))
      .orderBy(users.lastName, users.firstName);

    return {
      ok: true,
      data: rows.map((r) => ({
        id:        r.id,
        userId:    r.userId,
        firstName: r.firstName,
        lastName:  r.lastName,
        avatarUrl: r.avatarUrl,
        role:      r.role,
        joinedAt:  r.joinedAt.toISOString(),
      })),
    };
  } catch {
    return { ok: false, error: "Гишүүдийн жагсаалт авахад алдаа гарлаа." };
  }
}

// ── addGroupMember (any admin) ────────────────────────────────────────

export async function addGroupMember(
  conversationId: string,
  targetUserId: string,
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)                 return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн админ гишүүн нэмж болно." };

    // Validate target user
    const [targetUser] = await db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(and(eq(users.id, targetUserId), eq(users.organizationId, orgId), eq(users.isActive, true)))
      .limit(1);

    if (!targetUser) return { ok: false, error: "Хэрэглэгч олдсонгүй." };

    // Check not already a member
    const [existing] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, targetUserId),
      ))
      .limit(1);

    if (existing) return { ok: false, error: "Хэрэглэгч аль хэдийн гишүүн байна." };

    const targetName = `${targetUser.lastName} ${targetUser.firstName}`.trim();

    const sysMsg = await withOrg(orgId, async (tx) => {
      await tx.insert(conversationMembers).values({
        conversationId, userId: targetUserId, role: "member",
      });
      const actorName = await fetchName(tx, userId);
      return postSystemMessage(tx, conversationId, orgId, userId, `${actorName} ${targetName}-г нэмлээ`);
    });

    await broadcastToMembers(conversationId, {
      type: "member_added",
      conversationId,
      userId:    targetUserId,
      firstName: targetUser.firstName,
      lastName:  targetUser.lastName,
    });
    await broadcastToMembers(conversationId, systemMessagePayload(conversationId, sysMsg));

    // Also notify the new member so their list refreshes
    chatEmitter.emit(targetUserId, { type: "conversation_created", conversationId });

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Гишүүн нэмэхэд алдаа гарлаа." };
  }
}

// ── removeGroupMember (any admin) ─────────────────────────────────────

export async function removeGroupMember(
  conversationId: string,
  targetUserId: string,
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    if (targetUserId === userId) {
      return { ok: false, error: "Өөрийгөө хасахын тулд 'Группаас гарах' ашиглана уу." };
    }

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)                 return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн админ гишүүн хасаж болно." };

    const targetName = await fetchName(db, targetUserId); // rls-ok: reads users only (not under RLS)

    const removed = await withOrg(orgId, async (tx) => {
      const del = await tx
        .delete(conversationMembers)
        .where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, targetUserId),
        ))
        .returning({ id: conversationMembers.id });
      if (del.length === 0) return null;
      const actorName = await fetchName(tx, userId);
      return postSystemMessage(tx, conversationId, orgId, userId, `${actorName} ${targetName}-г хаслаа`);
    });

    if (!removed) return { ok: false, error: "Хэрэглэгч гишүүн биш байна." };

    // Notify remaining members (system message) + all + the removed user (removal event)
    await broadcastToMembers(conversationId, systemMessagePayload(conversationId, removed));

    const payload = { type: "member_removed", conversationId, userId: targetUserId };
    await broadcastToMembers(conversationId, payload);
    chatEmitter.emit(targetUserId, payload);

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Гишүүн хасахад алдаа гарлаа." };
  }
}

// ── setMemberRole (promote / demote, any admin) ───────────────────────

export async function setMemberRole(
  conversationId: string,
  targetUserId: string,
  role: "admin" | "member",
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    if (role !== "admin" && role !== "member") {
      return { ok: false, error: "Буруу эрхийн төрөл." };
    }

    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)                 return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн админ эрх өөрчилж болно." };

    const result = await withOrg(orgId, async (tx) => {
      // Serialize membership/role mutations per conversation so the
      // "at least one admin" invariant cannot be broken by concurrent demotes.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${conversationId}))`);

      const allMembers = await tx
        .select({ userId: conversationMembers.userId, role: conversationMembers.role })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, conversationId));

      const target = allMembers.find((m) => m.userId === targetUserId);
      if (!target) return { error: "Хэрэглэгч гишүүн биш байна." as const };
      if (target.role === role) return { noop: true as const };

      // Prevent demoting the last remaining admin
      if (role === "member" && target.role === "admin") {
        const adminCount = allMembers.filter((m) => m.role === "admin").length;
        if (adminCount <= 1) return { error: "Дор хаяж нэг админ шаардлагатай." as const };
      }

      await tx.update(conversationMembers).set({ role })
        .where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, targetUserId),
        ));

      const actorName  = await fetchName(tx, userId);
      const targetName = await fetchName(tx, targetUserId);
      const text = role === "admin"
        ? `${actorName} ${targetName}-г админ болголоо`
        : `${actorName} ${targetName}-г админаас хаслаа`;
      const sysMsg = await postSystemMessage(tx, conversationId, orgId, userId, text);
      return { sysMsg };
    });

    if ("error" in result) return { ok: false, error: result.error as string };
    if ("noop" in result)  return { ok: true, data: undefined };

    await broadcastToMembers(conversationId, systemMessagePayload(conversationId, result.sysMsg));
    await broadcastToMembers(conversationId, {
      type: "member_role_changed", conversationId, userId: targetUserId, role,
    });

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Эрх өөрчлөхөд алдаа гарлаа." };
  }
}

// ── updateGroupName (any admin) ───────────────────────────────────────

export async function updateGroupName(
  conversationId: string,
  name: string,
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const trimmedName = name.trim();
    if (!trimmedName)            return { ok: false, error: "Групп нэр хоосон байж болохгүй." };
    if (trimmedName.length > 100) return { ok: false, error: "Групп нэр 100 тэмдэгтээс хэтрэхгүй байх ёстой." };

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)                 return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн админ нэр өөрчлөх боломжтой." };

    await db
      .update(conversations)
      .set({ name: trimmedName, updatedAt: new Date() })
      .where(eq(conversations.id, conversationId));

    await broadcastToMembers(conversationId, {
      type: "group_updated", conversationId, name: trimmedName,
    });

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Групп нэр өөрчлөхөд алдаа гарлаа." };
  }
}

// ── leaveGroup ────────────────────────────────────────────────────────
// Any member may leave (with confirmation in UI). Special cases:
//  - last member          → group is soft-deleted
//  - sole admin + others  → rejected; caller must first pick a successor
//    (leaveGroupWithSuccessor)

export async function leaveGroup(
  conversationId: string,
): Promise<ActionResult<{ deleted: boolean }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    const outcome = await withOrg(orgId, async (tx) => {
      // Serialize with other membership/role mutations on this conversation.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${conversationId}))`);

      const allMembers = await tx
        .select({ userId: conversationMembers.userId, role: conversationMembers.role })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, conversationId));

      const others = allMembers.filter((m) => m.userId !== userId);

      if (others.length === 0) {
        // Last member — soft-delete the group
        await tx.delete(conversationMembers).where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ));
        await tx.update(conversations).set({ deletedAt: new Date() })
          .where(eq(conversations.id, conversationId));
        return { kind: "deleted" as const };
      }

      // Sole admin leaving with members still present — must transfer first
      if (membership.role === "admin" && !others.some((m) => m.role === "admin")) {
        return { kind: "needs_successor" as const };
      }

      await tx.delete(conversationMembers).where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ));
      const actorName = await fetchName(tx, userId);
      const sysMsg = await postSystemMessage(tx, conversationId, orgId, userId, `${actorName} чатаас гарлаа`);
      return { kind: "left" as const, sysMsg };
    });

    if (outcome.kind === "needs_successor") {
      return { ok: false, error: "Та цорын ганц админ тул эхлээд өөр гишүүнийг админ болгоно уу." };
    }

    if (outcome.kind === "deleted") {
      chatEmitter.emit(userId, { type: "conversation_deleted", conversationId });
      return { ok: true, data: { deleted: true } };
    }

    // Left — notify remaining members (system message + removal) and self
    await broadcastToMembers(conversationId, systemMessagePayload(conversationId, outcome.sysMsg));
    const payload = { type: "member_removed", conversationId, userId };
    await broadcastToMembers(conversationId, payload);
    chatEmitter.emit(userId, payload);

    return { ok: true, data: { deleted: false } };
  } catch {
    return { ok: false, error: "Группаас гарахад алдаа гарлаа." };
  }
}

// ── leaveGroupWithSuccessor ───────────────────────────────────────────
// Sole admin leaving: promote the chosen member to admin, then leave — atomic.

export async function leaveGroupWithSuccessor(
  conversationId: string,
  newAdminUserId: string,
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    if (newAdminUserId === userId) {
      return { ok: false, error: "Өөрийгөө сонгож болохгүй." };
    }

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)                 return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн админ эрх шилжүүлж болно." };

    const result = await withOrg(orgId, async (tx) => {
      // Serialize with other membership/role mutations on this conversation.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${conversationId}))`);

      const allMembers = await tx
        .select({ userId: conversationMembers.userId, role: conversationMembers.role })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, conversationId));

      const successor = allMembers.find((m) => m.userId === newAdminUserId);
      if (!successor) return { error: "Сонгосон хэрэглэгч гишүүн биш байна." as const };

      const actorName     = await fetchName(tx, userId);
      const successorName = await fetchName(tx, newAdminUserId);
      const sysMsgs = [];

      if (successor.role !== "admin") {
        await tx.update(conversationMembers).set({ role: "admin" })
          .where(and(
            eq(conversationMembers.conversationId, conversationId),
            eq(conversationMembers.userId, newAdminUserId),
          ));
        sysMsgs.push(await postSystemMessage(tx, conversationId, orgId, userId, `${actorName} ${successorName}-г админ болголоо`));
      }

      await tx.delete(conversationMembers).where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ));
      sysMsgs.push(await postSystemMessage(tx, conversationId, orgId, userId, `${actorName} чатаас гарлаа`));

      return { sysMsgs, promoted: successor.role !== "admin" };
    });

    if ("error" in result) return { ok: false, error: result.error as string };

    for (const sm of result.sysMsgs) {
      await broadcastToMembers(conversationId, systemMessagePayload(conversationId, sm));
    }
    if (result.promoted) {
      await broadcastToMembers(conversationId, {
        type: "member_role_changed", conversationId, userId: newAdminUserId, role: "admin",
      });
    }
    const payload = { type: "member_removed", conversationId, userId };
    await broadcastToMembers(conversationId, payload);
    chatEmitter.emit(userId, payload);

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Эрх шилжүүлж гарахад алдаа гарлаа." };
  }
}

// ── deleteGroup (any admin) ───────────────────────────────────────────

export async function deleteGroup(
  conversationId: string,
): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)                 return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн админ групп устгаж болно." };

    const [conv] = await db
      .select({ name: conversations.name })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    // Collect members before soft-delete for broadcasting
    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));

    await db
      .update(conversations)
      .set({ deletedAt: new Date() })
      .where(eq(conversations.id, conversationId));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: userId,
      actorName:   session.user.name ?? null,
      action:      "group_conversation.deleted",
      targetType:  "conversation",
      targetId:    conversationId,
      targetLabel: conv?.name ?? conversationId,
      summary:     `Групп чат устгагдлаа: "${conv?.name ?? conversationId}"`,
      metadata:    { conversationId },
    });

    for (const { userId: mid } of members) {
      chatEmitter.emit(mid, { type: "conversation_deleted", conversationId });
    }

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Групп устгахад алдаа гарлаа." };
  }
}
