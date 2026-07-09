"use server";

import { db } from "@/db";
import {
  conversations, conversationMembers, users,
} from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { chatEmitter } from "@/lib/chat-emitter";
import { writeAuditLog } from "@/lib/audit";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { ActionResult } from "./types";

export type GroupMember = {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  role: string;
  joinedAt: string;
};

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

async function broadcastToMembers(conversationId: string, payload: object) {
  const members = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, conversationId));
  for (const { userId } of members) {
    chatEmitter.emit(userId, payload);
  }
}

// ── createGroupConversation ───────────────────────────────────────────

export async function createGroupConversation(
  name: string,
  memberUserIds: string[],
): Promise<ActionResult<{ conversationId: string }>> {
  try {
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

    const conversationId = await db.transaction(async (tx) => {
      const [conv] = await tx
        .insert(conversations)
        .values({ organizationId: orgId, type: "group", name: trimmedName, createdBy: userId })
        .returning({ id: conversations.id });

      // Creator gets admin role; others get member
      await tx.insert(conversationMembers).values([
        { conversationId: conv.id, userId, role: "admin" },
        ...uniqueIds.map((uid) => ({ conversationId: conv.id, userId: uid, role: "member" })),
      ]);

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

// ── getGroupMembers ───────────────────────────────────────────────────

export async function getGroupMembers(
  conversationId: string,
): Promise<ActionResult<GroupMember[]>> {
  try {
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

// ── addGroupMember ────────────────────────────────────────────────────

export async function addGroupMember(
  conversationId: string,
  targetUserId: string,
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)             return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн admin гишүүн нэмж болно." };

    // Validate target user
    const [targetUser] = await db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, avatarUrl: users.avatarUrl })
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

    await db.transaction(async (tx) => {
      await tx.insert(conversationMembers).values({
        conversationId, userId: targetUserId, role: "member",
      });
      await tx.update(conversations).set({ updatedAt: new Date() })
        .where(eq(conversations.id, conversationId));
    });

    await broadcastToMembers(conversationId, {
      type: "member_added",
      conversationId,
      userId:    targetUserId,
      firstName: targetUser.firstName,
      lastName:  targetUser.lastName,
    });

    // Also notify the new member so their list refreshes
    chatEmitter.emit(targetUserId, { type: "conversation_created", conversationId });

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Гишүүн нэмэхэд алдаа гарлаа." };
  }
}

// ── removeGroupMember ─────────────────────────────────────────────────

export async function removeGroupMember(
  conversationId: string,
  targetUserId: string,
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    if (targetUserId === userId) {
      return { ok: false, error: "Өөрийгөө хасахын тулд 'Группаас гарах' ашиглана уу." };
    }

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)             return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн admin гишүүн хасаж болно." };

    await db
      .delete(conversationMembers)
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, targetUserId),
      ));

    // Notify remaining members + the removed user
    const remaining = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));

    const payload = { type: "member_removed", conversationId, userId: targetUserId };
    for (const { userId: mid } of remaining) {
      chatEmitter.emit(mid, payload);
    }
    chatEmitter.emit(targetUserId, payload);

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Гишүүн хасахад алдаа гарлаа." };
  }
}

// ── updateGroupName ───────────────────────────────────────────────────

export async function updateGroupName(
  conversationId: string,
  name: string,
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const trimmedName = name.trim();
    if (!trimmedName)            return { ok: false, error: "Групп нэр хоосон байж болохгүй." };
    if (trimmedName.length > 100) return { ok: false, error: "Групп нэр 100 тэмдэгтээс хэтрэхгүй байх ёстой." };

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)             return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн admin нэр өөрчлөх боломжтой." };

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

export async function leaveGroup(
  conversationId: string,
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    // All reads + mutations in one transaction to prevent TOCTOU
    await db.transaction(async (tx) => {
      const allMembers = await tx
        .select({ userId: conversationMembers.userId, role: conversationMembers.role })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, conversationId))
        .orderBy(asc(conversationMembers.joinedAt)); // deterministic ordering

      const others = allMembers.filter((m) => m.userId !== userId);

      if (others.length === 0) {
        // Last member — soft-delete the group
        await tx.delete(conversationMembers).where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ));
        await tx.update(conversations).set({ deletedAt: new Date() })
          .where(eq(conversations.id, conversationId));
      } else if (membership.role === "admin" && !allMembers.some((m) => m.userId !== userId && m.role === "admin")) {
        // Admin leaving and no other admin — promote the earliest-joined other member
        await tx.update(conversationMembers).set({ role: "admin" }).where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, others[0].userId),
        ));
        await tx.delete(conversationMembers).where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ));
      } else {
        // Non-admin leaving, or admin leaving when another admin already exists
        await tx.delete(conversationMembers).where(and(
          eq(conversationMembers.conversationId, conversationId),
          eq(conversationMembers.userId, userId),
        ));
      }
    });

    // Notify remaining members
    const remaining = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));

    const payload = { type: "member_removed", conversationId, userId };
    for (const { userId: mid } of remaining) {
      chatEmitter.emit(mid, payload);
    }
    chatEmitter.emit(userId, payload);

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Группаас гарахад алдаа гарлаа." };
  }
}

// ── deleteGroup ───────────────────────────────────────────────────────

export async function deleteGroup(
  conversationId: string,
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const membership = await getMembership(conversationId, userId, orgId);
    if (!membership)             return { ok: false, error: "Энэ чатад хандах эрхгүй." };
    if (membership.role !== "admin") return { ok: false, error: "Зөвхөн admin групп устгаж болно." };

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
