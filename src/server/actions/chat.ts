"use server";

import { db } from "@/db";
import {
  conversations, conversationMembers, chatMessages, users,
} from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { chatEmitter } from "@/lib/chat-emitter";
import { and, desc, eq, inArray, isNull, ne, count, sql, lt } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { ActionResult } from "./types";

// ── Exported types ────────────────────────────────────────────────────

export type ConversationListItem = {
  id: string;
  type: "direct" | "group";
  name: string | null;
  otherUser: {
    id: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
  } | null;
  lastMessage: {
    content: string;
    createdAt: string;
    senderId: string;
  } | null;
  unreadCount: number;
  updatedAt: string;
};

export type MessageItem = {
  id: string;
  senderId: string;
  senderFirstName: string;
  senderLastName: string;
  senderAvatarUrl: string | null;
  content: string;
  createdAt: string;
};

export type OrgUserForChat = {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
};

// ── getOrCreateDirectConversation ─────────────────────────────────────

export async function getOrCreateDirectConversation(
  otherUserId: string,
): Promise<ActionResult<{ conversationId: string; isNew: boolean }>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    if (userId === otherUserId) {
      return { ok: false, error: "Өөртэйгөө чатлах боломжгүй." };
    }

    // Verify other user is in same org and active
    const [otherUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(
        eq(users.id, otherUserId),
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
      ))
      .limit(1);

    if (!otherUser) return { ok: false, error: "Хэрэглэгч олдсонгүй." };

    // Find or create direct conversation — re-check inside transaction to close race window
    function findDirect(tx: any) {
      const a1 = alias(conversationMembers, "cm1");
      const a2 = alias(conversationMembers, "cm2");
      return tx
        .select({ id: conversations.id })
        .from(conversations)
        .innerJoin(a1, and(eq(a1.conversationId, conversations.id), eq(a1.userId, userId)))
        .innerJoin(a2, and(eq(a2.conversationId, conversations.id), eq(a2.userId, otherUserId)))
        .where(and(eq(conversations.organizationId, orgId), eq(conversations.type, "direct")))
        .limit(1);
    }

    // Fast path outside transaction
    const existing = await findDirect(db);
    if (existing.length > 0) {
      return { ok: true, data: { conversationId: existing[0].id, isNew: false } };
    }

    // Create inside transaction; re-check first to handle concurrent requests
    const { convId, isNew } = await db.transaction(async (tx) => {
      const recheck = await findDirect(tx);
      if (recheck.length > 0) return { convId: recheck[0].id, isNew: false };

      const [conv] = await tx
        .insert(conversations)
        .values({ organizationId: orgId, type: "direct", createdBy: userId })
        .returning({ id: conversations.id });

      await tx.insert(conversationMembers).values([
        { conversationId: conv.id, userId, role: "member" },
        { conversationId: conv.id, userId: otherUserId, role: "member" },
      ]);

      return { convId: conv.id, isNew: true };
    });

    return { ok: true, data: { conversationId: convId, isNew } };
  } catch {
    return { ok: false, error: "Чат үүсгэхэд алдаа гарлаа." };
  }
}

// ── getMyConversations ────────────────────────────────────────────────

export async function getMyConversations(): Promise<ActionResult<ConversationListItem[]>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const myConvs = await db
      .select({
        id:         conversations.id,
        type:       conversations.type,
        name:       conversations.name,
        updatedAt:  conversations.updatedAt,
        lastReadAt: conversationMembers.lastReadAt,
      })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
      ))
      .where(eq(conversationMembers.userId, userId))
      .orderBy(desc(conversations.updatedAt))
      .limit(50);

    if (myConvs.length === 0) return { ok: true, data: [] };

    const convIds = myConvs.map((c) => c.id);

    // Members of those conversations (for "other user" lookup)
    const allMembers = await db
      .select({
        conversationId: conversationMembers.conversationId,
        userId:         conversationMembers.userId,
        firstName:      users.firstName,
        lastName:       users.lastName,
        avatarUrl:      users.avatarUrl,
      })
      .from(conversationMembers)
      .innerJoin(users, eq(users.id, conversationMembers.userId))
      .where(inArray(conversationMembers.conversationId, convIds));

    // Last message per conversation (all messages ordered desc; we take first per conv)
    const allMsgs = await db
      .select({
        conversationId: chatMessages.conversationId,
        content:        chatMessages.content,
        createdAt:      chatMessages.createdAt,
        senderId:       chatMessages.senderId,
      })
      .from(chatMessages)
      .where(and(
        inArray(chatMessages.conversationId, convIds),
        isNull(chatMessages.deletedAt),
      ))
      .orderBy(desc(chatMessages.createdAt));

    // Unread count per conversation
    const unreadRows = await db
      .select({
        conversationId: chatMessages.conversationId,
        cnt:            count(),
      })
      .from(chatMessages)
      .innerJoin(
        conversationMembers,
        and(
          eq(conversationMembers.conversationId, chatMessages.conversationId),
          eq(conversationMembers.userId, userId),
        ),
      )
      .where(and(
        inArray(chatMessages.conversationId, convIds),
        isNull(chatMessages.deletedAt),
        ne(chatMessages.senderId, userId),
        sql`(${conversationMembers.lastReadAt} IS NULL OR ${chatMessages.createdAt} > ${conversationMembers.lastReadAt})`,
      ))
      .groupBy(chatMessages.conversationId);

    // Build lookup maps
    const membersByConv = new Map<string, typeof allMembers>();
    for (const m of allMembers) {
      if (!membersByConv.has(m.conversationId)) membersByConv.set(m.conversationId, []);
      membersByConv.get(m.conversationId)!.push(m);
    }

    const lastMsgByConv = new Map<string, (typeof allMsgs)[0]>();
    for (const m of allMsgs) {
      if (!lastMsgByConv.has(m.conversationId)) lastMsgByConv.set(m.conversationId, m);
    }

    const unreadByConv = new Map(unreadRows.map((r) => [r.conversationId, r.cnt]));

    return {
      ok: true,
      data: myConvs.map((conv) => {
        const members    = membersByConv.get(conv.id) ?? [];
        const otherMember = members.find((m) => m.userId !== userId) ?? null;
        const lastMsg    = lastMsgByConv.get(conv.id) ?? null;

        return {
          id:   conv.id,
          type: conv.type as "direct" | "group",
          name: conv.name ?? null,
          otherUser: otherMember
            ? {
                id:        otherMember.userId,
                firstName: otherMember.firstName,
                lastName:  otherMember.lastName,
                avatarUrl: otherMember.avatarUrl,
              }
            : null,
          lastMessage: lastMsg
            ? {
                content:   lastMsg.content,
                createdAt: lastMsg.createdAt.toISOString(),
                senderId:  lastMsg.senderId,
              }
            : null,
          unreadCount: unreadByConv.get(conv.id) ?? 0,
          updatedAt:   conv.updatedAt.toISOString(),
        };
      }),
    };
  } catch {
    return { ok: false, error: "Чатын жагсаалт авахад алдаа гарлаа." };
  }
}

// ── getMessages ───────────────────────────────────────────────────────

export async function getMessages(
  conversationId: string,
  cursor?: string,
): Promise<ActionResult<{ messages: MessageItem[]; hasMore: boolean }>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    // Must be a member of this conversation
    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
      ))
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .limit(1);

    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    // Validate cursor before using it — new Date("garbage") is NaN
    const cursorDate = cursor ? new Date(cursor) : null;
    if (cursorDate && isNaN(cursorDate.getTime())) {
      return { ok: false, error: "Буруу cursor утга." };
    }

    const PAGE = 30;

    const rows = await db
      .select({
        id:        chatMessages.id,
        senderId:  chatMessages.senderId,
        firstName: users.firstName,
        lastName:  users.lastName,
        avatarUrl: users.avatarUrl,
        content:   chatMessages.content,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .innerJoin(users, eq(users.id, chatMessages.senderId))
      .where(and(
        eq(chatMessages.conversationId, conversationId),
        isNull(chatMessages.deletedAt),
        cursorDate ? lt(chatMessages.createdAt, cursorDate) : undefined,
      ))
      .orderBy(desc(chatMessages.createdAt))
      .limit(PAGE + 1);

    const hasMore = rows.length > PAGE;
    const slice   = hasMore ? rows.slice(0, PAGE) : rows;

    return {
      ok: true,
      data: {
        messages: slice.reverse().map((r) => ({
          id:              r.id,
          senderId:        r.senderId,
          senderFirstName: r.firstName,
          senderLastName:  r.lastName,
          senderAvatarUrl: r.avatarUrl,
          content:         r.content,
          createdAt:       r.createdAt.toISOString(),
        })),
        hasMore,
      },
    };
  } catch {
    return { ok: false, error: "Мессеж ачааллахад алдаа гарлаа." };
  }
}

// ── sendMessage ───────────────────────────────────────────────────────

export async function sendMessage(
  conversationId: string,
  content: string,
): Promise<ActionResult<MessageItem>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const trimmed = content.trim();
    if (!trimmed) return { ok: false, error: "Мессеж хоосон байж болохгүй." };

    // Must be a member
    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
      ))
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .limit(1);

    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    // Sender info
    const [sender] = await db
      .select({ firstName: users.firstName, lastName: users.lastName, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    // Insert message + bump conversation.updated_at atomically
    const now = new Date();
    const [msg] = await db.transaction(async (tx) => {
      const [newMsg] = await tx
        .insert(chatMessages)
        .values({
          conversationId,
          organizationId: orgId,
          senderId:       userId,
          content:        trimmed,
          type:           "text",
          createdAt:      now,
        })
        .returning();

      await tx
        .update(conversations)
        .set({ updatedAt: now })
        .where(eq(conversations.id, conversationId));

      return [newMsg];
    });

    // All members to broadcast
    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));

    const messageItem: MessageItem = {
      id:              msg.id,
      senderId:        userId,
      senderFirstName: sender.firstName,
      senderLastName:  sender.lastName,
      senderAvatarUrl: sender.avatarUrl,
      content:         msg.content,
      createdAt:       msg.createdAt.toISOString(),
    };

    const payload = {
      type:           "new_message" as const,
      conversationId,
      message:        messageItem,
      lastMessage: {
        content:   msg.content,
        createdAt: msg.createdAt.toISOString(),
        senderId:  userId,
      },
    };

    for (const { userId: memberId } of members) {
      chatEmitter.emit(memberId, payload);
    }

    return { ok: true, data: messageItem };
  } catch {
    return { ok: false, error: "Мессеж илгээхэд алдаа гарлаа." };
  }
}

// ── markAsRead ────────────────────────────────────────────────────────

export async function markAsRead(conversationId: string): Promise<void> {
  try {
    const session = await requireSession();
    await db
      .update(conversationMembers)
      .set({ lastReadAt: new Date() })
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, session.user.id),
      ));
  } catch {
    // Best-effort — swallow errors
  }
}

// ── getOrgUsersForChat ────────────────────────────────────────────────

export async function getOrgUsersForChat(): Promise<ActionResult<OrgUserForChat[]>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const rows = await db
      .select({
        id:        users.id,
        firstName: users.firstName,
        lastName:  users.lastName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        ne(users.id, userId),
      ))
      .orderBy(users.lastName, users.firstName);

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Хэрэглэгч жагсаалт авахад алдаа гарлаа." };
  }
}
