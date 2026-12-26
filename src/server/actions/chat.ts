"use server";

import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  conversations, conversationMembers, chatMessages,
  messageAttachments, messageReactions, users,
} from "@/db/schema";
import { requireSession, getSessionOrgId, getMyPermissions, allowWhileGated } from "@/lib/rbac";
import { allInOrg } from "@/server/queries/same-org";
import { privateStorage, parseOwnedUploadUrl, sanitizeDisplayName, UPLOAD_PRESETS } from "@/lib/storage";

/** CHAT-001: нэг мессежийн хавсралтын дээд тоо */
const MAX_CHAT_ATTACHMENTS = 10;
import { chatEmitter } from "@/lib/chat-emitter";
import { chatPushDue, sendPush } from "@/lib/push/send";
import { resolveFeaturedTiers } from "@/lib/badges/featured";
import { and, desc, eq, inArray, isNull, ne, count, sql, lt, ilike } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { ActionResult } from "./types";
import type { MessageMention } from "@/db/schema/chat";
import { formatShortName } from "@/lib/utils/format-short-name";
import { notify } from "@/lib/notify";
import { requireModule } from "@/lib/modules/state";

const CHAT_MESSAGE_MAX = 5000; // Q-34

// ── Exported types ────────────────────────────────────────────────────

export type AttachmentItem = {
  id: string;
  fileUrl: string;
  fileName: string;
  fileType: string;
  fileSize: number;
};

export type ReactionSummary = {
  emoji: string;
  count: number;
  userIds: string[];
  userNames: string[]; // formatted short names (Д.Ганаа), parallel to userIds
};

export type ReplyPreview = {
  id: string;
  content: string;
  senderFirstName: string;
  senderLastName: string;
};

export type ConversationListItem = {
  id: string;
  type: "direct" | "group";
  name: string | null;
  otherUser: {
    id: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    tierColor: string | null; // featured цолны tier өнгө (аватар хүрээ)
    tierIcon: string | null;
  } | null;
  lastMessage: {
    content: string;
    type: string;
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
  type: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  replyTo: string | null;
  replyToMessage: ReplyPreview | null;
  attachments: AttachmentItem[];
  reactions: ReactionSummary[];
  mentions: MessageMention[];
};

export type OrgUserForChat = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  avatarUrl: string | null;
  tierColor: string | null; // featured цолны tier өнгө (аватар хүрээ)
  tierIcon: string | null;
};

// ── getOrCreateDirectConversation ─────────────────────────────────────

export async function getOrCreateDirectConversation(
  otherUserId: string,
): Promise<ActionResult<{ conversationId: string; isNew: boolean }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    if (userId === otherUserId) {
      return { ok: false, error: "Өөртэйгөө чатлах боломжгүй." };
    }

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

    // Stable key: always sorted so (A,B) and (B,A) produce the same key
    const directKey = [userId, otherUserId].sort().join("_");

    // Fast path: look up by directKey first
    const [byKey] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(
        eq(conversations.directKey, directKey),
        isNull(conversations.deletedAt),
      ))
      .limit(1);

    if (byKey) {
      return { ok: true, data: { conversationId: byKey.id, isNew: false } };
    }

    // Legacy path (pre-directKey rows) + creation — all inside a transaction
    const { convId, isNew } = await withOrg(orgId, async (tx) => {
      // Re-check by key inside transaction to avoid TOCTOU
      const [keyCheck] = await tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(and(eq(conversations.directKey, directKey), isNull(conversations.deletedAt)))
        .limit(1);
      if (keyCheck) return { convId: keyCheck.id, isNew: false };

      // Also check legacy rows without directKey (double-join)
      const a1 = alias(conversationMembers, "cm1");
      const a2 = alias(conversationMembers, "cm2");
      const [legacy] = await tx
        .select({ id: conversations.id })
        .from(conversations)
        .innerJoin(a1, and(eq(a1.conversationId, conversations.id), eq(a1.userId, userId)))
        .innerJoin(a2, and(eq(a2.conversationId, conversations.id), eq(a2.userId, otherUserId)))
        .where(and(
          eq(conversations.organizationId, orgId),
          eq(conversations.type, "direct"),
          isNull(conversations.directKey),
          isNull(conversations.deletedAt),
        ))
        .limit(1);
      if (legacy) return { convId: legacy.id, isNew: false };

      // Insert with onConflictDoNothing guards against any remaining race
      const [newConv] = await tx
        .insert(conversations)
        .values({ organizationId: orgId, type: "direct", createdBy: userId, directKey })
        .onConflictDoNothing()
        .returning({ id: conversations.id });

      if (!newConv) {
        // Conflict from another concurrent insert — find it
        const [conflict] = await tx
          .select({ id: conversations.id })
          .from(conversations)
          .where(and(eq(conversations.directKey, directKey), isNull(conversations.deletedAt)))
          .limit(1);
        return { convId: conflict!.id, isNew: false };
      }

      await tx.insert(conversationMembers).values([
        { conversationId: newConv.id, userId, role: "member" },
        { conversationId: newConv.id, userId: otherUserId, role: "member" },
      ]);

      return { convId: newConv.id, isNew: true };
    });

    return { ok: true, data: { conversationId: convId, isNew } };
  } catch {
    return { ok: false, error: "Чат үүсгэхэд алдаа гарлаа." };
  }
}

// ── getMyConversations ────────────────────────────────────────────────

export async function getMyConversations(): Promise<ActionResult<ConversationListItem[]>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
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
        isNull(conversations.deletedAt),
      ))
      .where(eq(conversationMembers.userId, userId))
      .orderBy(desc(conversations.updatedAt))
      .limit(50);

    if (myConvs.length === 0) return { ok: true, data: [] };

    const convIds = myConvs.map((c) => c.id);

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

    // CHAT-008: only the latest message per conversation (DISTINCT ON), not every message.
    const allMsgs = await withOrg(orgId, (tx) => tx
      .selectDistinctOn([chatMessages.conversationId], {
        conversationId: chatMessages.conversationId,
        content:        chatMessages.content,
        type:           chatMessages.type,
        createdAt:      chatMessages.createdAt,
        senderId:       chatMessages.senderId,
      })
      .from(chatMessages)
      .where(and(
        inArray(chatMessages.conversationId, convIds),
        isNull(chatMessages.deletedAt),
      ))
      .orderBy(chatMessages.conversationId, desc(chatMessages.createdAt)));

    const unreadRows = await withOrg(orgId, (tx) => tx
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
        ne(chatMessages.type, "system"), // system events don't count as unread
        sql`(${conversationMembers.lastReadAt} IS NULL OR ${chatMessages.createdAt} > ${conversationMembers.lastReadAt})`,
      ))
      .groupBy(chatMessages.conversationId));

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

    // Direct чатын нөгөө талын featured tier (batch — жагсаалтад query нэмэхгүй)
    const otherUserIds = myConvs
      .map((conv) => (membersByConv.get(conv.id) ?? []).find((m) => m.userId !== userId)?.userId)
      .filter(Boolean) as string[];
    const featuredMap = await resolveFeaturedTiers(orgId, otherUserIds);

    return {
      ok: true,
      data: myConvs.map((conv) => {
        const members     = membersByConv.get(conv.id) ?? [];
        const otherMember = members.find((m) => m.userId !== userId) ?? null;
        const lastMsg     = lastMsgByConv.get(conv.id) ?? null;
        const otherTier   = otherMember ? featuredMap.get(otherMember.userId) : undefined;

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
                tierColor: otherTier?.color ?? null,
                tierIcon:  otherTier?.icon ?? null,
              }
            : null,
          lastMessage: lastMsg
            ? {
                content:   lastMsg.content,
                type:      lastMsg.type,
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
): Promise<ActionResult<{ messages: MessageItem[]; hasMore: boolean; memberLastReadAt: Record<string, string | null> }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
        isNull(conversations.deletedAt),
      ))
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .limit(1);

    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    const cursorDate = cursor ? new Date(cursor) : null;
    if (cursorDate && isNaN(cursorDate.getTime())) {
      return { ok: false, error: "Буруу cursor утга." };
    }

    const PAGE = 30;

    const replyMsgAlias  = alias(chatMessages, "reply_msg");
    const replyUserAlias = alias(users, "reply_user");

    const rows = await withOrg(orgId, (tx) => tx
      .select({
        id:                chatMessages.id,
        senderId:          chatMessages.senderId,
        firstName:         users.firstName,
        lastName:          users.lastName,
        avatarUrl:         users.avatarUrl,
        content:           chatMessages.content,
        type:              chatMessages.type,
        mentions:          chatMessages.mentions,
        createdAt:         chatMessages.createdAt,
        editedAt:          chatMessages.editedAt,
        deletedAt:         chatMessages.deletedAt,
        replyTo:           chatMessages.replyTo,
        replyToId:         replyMsgAlias.id,
        replyToContent:    replyMsgAlias.content,
        replyToFirstName:  replyUserAlias.firstName,
        replyToLastName:   replyUserAlias.lastName,
        replyToDeletedAt:  replyMsgAlias.deletedAt,
      })
      .from(chatMessages)
      .innerJoin(users, eq(users.id, chatMessages.senderId))
      .leftJoin(replyMsgAlias, and(eq(replyMsgAlias.id, chatMessages.replyTo), eq(replyMsgAlias.conversationId, chatMessages.conversationId))) // CHAT-004
      .leftJoin(replyUserAlias, eq(replyUserAlias.id, replyMsgAlias.senderId))
      .where(and(
        eq(chatMessages.conversationId, conversationId),
        // Include deleted messages — rendered as placeholder in UI
        cursorDate ? lt(chatMessages.createdAt, cursorDate) : undefined,
      ))
      .orderBy(desc(chatMessages.createdAt))
      .limit(PAGE + 1));

    const hasMore = rows.length > PAGE;
    const slice   = hasMore ? rows.slice(0, PAGE) : rows;

    // Fetch other members' lastReadAt for read receipt display
    const memberReads = await db
      .select({
        userId:     conversationMembers.userId,
        lastReadAt: conversationMembers.lastReadAt,
      })
      .from(conversationMembers)
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        ne(conversationMembers.userId, userId),
      ));

    const memberLastReadAt: Record<string, string | null> = {};
    for (const m of memberReads) {
      memberLastReadAt[m.userId] = m.lastReadAt?.toISOString() ?? null;
    }

    if (slice.length === 0) {
      return { ok: true, data: { messages: [], hasMore: false, memberLastReadAt } };
    }

    // Only fetch attachments/reactions for non-deleted messages
    const activeIds = slice.filter((r) => !r.deletedAt).map((r) => r.id);

    const [allAttachments, allReactionRows] = activeIds.length > 0
      ? await Promise.all([
          db.select({
            id:        messageAttachments.id,
            messageId: messageAttachments.messageId,
            fileUrl:   messageAttachments.fileUrl,
            fileName:  messageAttachments.fileName,
            fileType:  messageAttachments.fileType,
            fileSize:  messageAttachments.fileSize,
          })
          .from(messageAttachments)
          .where(inArray(messageAttachments.messageId, activeIds)),

          db.select({
            messageId: messageReactions.messageId,
            emoji:     messageReactions.emoji,
            userId:    messageReactions.userId,
            firstName: users.firstName,
            lastName:  users.lastName,
          })
          .from(messageReactions)
          .innerJoin(users, eq(users.id, messageReactions.userId))
          .where(inArray(messageReactions.messageId, activeIds)),
        ])
      : [[], []] as const;

    const attachmentsByMsg = new Map<string, AttachmentItem[]>();
    for (const a of allAttachments) {
      if (!attachmentsByMsg.has(a.messageId)) attachmentsByMsg.set(a.messageId, []);
      attachmentsByMsg.get(a.messageId)!.push({
        id:       a.id,
        fileUrl:  a.fileUrl,
        fileName: a.fileName,
        fileType: a.fileType,
        fileSize: a.fileSize,
      });
    }

    type ReactionEntry = { userId: string; firstName: string; lastName: string };
    const reactionsByMsg = new Map<string, Map<string, ReactionEntry[]>>();
    for (const r of allReactionRows) {
      if (!reactionsByMsg.has(r.messageId)) reactionsByMsg.set(r.messageId, new Map());
      const em = reactionsByMsg.get(r.messageId)!;
      if (!em.has(r.emoji)) em.set(r.emoji, []);
      em.get(r.emoji)!.push({ userId: r.userId, firstName: r.firstName, lastName: r.lastName });
    }

    function buildReactions(msgId: string): ReactionSummary[] {
      const em = reactionsByMsg.get(msgId);
      if (!em) return [];
      return Array.from(em.entries()).map(([emoji, entries]) => ({
        emoji,
        count:     entries.length,
        userIds:   entries.map((e) => e.userId),
        userNames: entries.map((e) => formatShortName(e.lastName, e.firstName)),
      }));
    }

    return {
      ok: true,
      data: {
        memberLastReadAt,
        messages: slice.reverse().map((r) => {
          const isDeleted      = !!r.deletedAt;
          const replyIsDeleted = !!r.replyToDeletedAt;
          return {
            id:              r.id,
            senderId:        r.senderId,
            senderFirstName: r.firstName,
            senderLastName:  r.lastName,
            senderAvatarUrl: r.avatarUrl,
            content:         isDeleted ? "" : r.content,
            type:            r.type,
            createdAt:       r.createdAt.toISOString(),
            editedAt:        isDeleted ? null : (r.editedAt?.toISOString() ?? null),
            deletedAt:       r.deletedAt?.toISOString() ?? null,
            replyTo:         r.replyTo ?? null,
            replyToMessage:  r.replyToId
              ? {
                  id:              r.replyToId,
                  content:         replyIsDeleted ? "" : (r.replyToContent ?? ""),
                  senderFirstName: r.replyToFirstName ?? "",
                  senderLastName:  r.replyToLastName ?? "",
                }
              : null,
            attachments:     isDeleted ? [] : (attachmentsByMsg.get(r.id) ?? []),
            reactions:       isDeleted ? [] : buildReactions(r.id),
            mentions:        isDeleted ? [] : (r.mentions ?? []),
          };
        }),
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
  attachments?: Array<{ fileUrl: string; fileName: string; fileType: string; fileSize: number }>,
  replyTo?: string,
  mentions?: MessageMention[],
): Promise<ActionResult<MessageItem>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const trimmed   = content.trim();
    const hasAttach = (attachments?.length ?? 0) > 0;
    if (!trimmed && !hasAttach) {
      return { ok: false, error: "Мессеж хоосон байж болохгүй." };
    }
    // CHAT-005 / Q-34: засахтай ижил 5 000 тэмдэгтийн хязгаар
    if (trimmed.length > CHAT_MESSAGE_MAX) return { ok: false, error: "Мессеж хэт урт байна (дээд тал нь 5 000 тэмдэгт)." };

    const [membership] = await db
      .select({ id: conversationMembers.id, convType: conversations.type })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
        isNull(conversations.deletedAt),
      ))
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .limit(1);

    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    // CHAT-001: хавсралтын URL нь энэ байгууллагын `chat/{orgId}/`-д хуулагдсан, оршин буй файл байх;
    // төрөл/хэмжээг серверт файлаас тодорхойлно (клиентийн fileType/fileSize-д итгэхгүй).
    const safeAttachments: { fileUrl: string; fileName: string; fileType: string; fileSize: number }[] = [];
    if (hasAttach) {
      if (attachments!.length > MAX_CHAT_ATTACHMENTS) {
        return { ok: false, error: `Хамгийн ихдээ ${MAX_CHAT_ATTACHMENTS} файл хавсаргана.` };
      }
      const seen = new Set<string>();
      for (const a of attachments!) {
        const owned = parseOwnedUploadUrl(a?.fileUrl, { module: "chat", orgId, allowedTypes: UPLOAD_PRESETS.chat });
        const st = owned ? await privateStorage.stat(owned.key) : null;
        if (!owned || !st || seen.has(a.fileUrl)) return { ok: false, error: "Хавсралт файл буруу байна." };
        seen.add(a.fileUrl);
        safeAttachments.push({
          fileUrl:  a.fileUrl,
          fileName: sanitizeDisplayName(String(a.fileName ?? "")),
          fileType: owned.mime,
          fileSize: st.size,
        });
      }
    }

    // ── Resolve members (used for mention validation + notify + broadcast) ──
    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));
    const memberIds = new Set(members.map((m) => m.userId));

    // ── Validate + normalize mentions (server is the source of truth) ──
    // "everyone" allowed only in groups; user mentions must be conversation members.
    let validMentions: MessageMention[] = [];
    if (mentions && mentions.length > 0) {
      const seen = new Set<string>();
      for (const mm of mentions.slice(0, 50)) {
        const id    = String(mm?.id ?? "");
        const label = String(mm?.label ?? "").slice(0, 100);
        if (!id || !label || seen.has(id)) continue;
        if (id === "everyone") {
          if (membership.convType === "group") { validMentions.push({ id, label }); seen.add(id); }
        } else if (memberIds.has(id)) {
          validMentions.push({ id, label });
          seen.add(id);
        }
      }
    }

    // Validate replyTo — must belong to same conversation
    let replyToMessage: ReplyPreview | null = null;
    if (replyTo) {
      const replyUserAlias = alias(users, "reply_user");
      const [replyRow] = await withOrg(orgId, (tx) => tx
        .select({
          id:        chatMessages.id,
          content:   chatMessages.content,
          firstName: replyUserAlias.firstName,
          lastName:  replyUserAlias.lastName,
        })
        .from(chatMessages)
        .innerJoin(replyUserAlias, eq(replyUserAlias.id, chatMessages.senderId))
        .where(and(
          eq(chatMessages.id, replyTo),
          eq(chatMessages.conversationId, conversationId),
          isNull(chatMessages.deletedAt),
        ))
        .limit(1));
      if (replyRow) {
        replyToMessage = {
          id:              replyRow.id,
          content:         replyRow.content,
          senderFirstName: replyRow.firstName,
          senderLastName:  replyRow.lastName,
        };
      }
    }

    const [sender] = await db
      .select({ firstName: users.firstName, lastName: users.lastName, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const msgType = !hasAttach
      ? "text"
      : safeAttachments[0]!.fileType.startsWith("image/")
        ? "image"
        : "file";

    const now = new Date();
    const [msg, insertedAttachments] = await withOrg(orgId, async (tx) => {
      const [newMsg] = await tx
        .insert(chatMessages)
        .values({
          conversationId,
          organizationId: orgId,
          senderId:       userId,
          content:        trimmed,
          type:           msgType,
          mentions:       validMentions,
          replyTo:        replyToMessage ? replyToMessage.id : null, // CHAT-004: only a reply inside this chat
          createdAt:      now,
        })
        .returning();

      let savedAttachments: AttachmentItem[] = [];
      if (hasAttach) {
        const rows = await tx
          .insert(messageAttachments)
          .values(safeAttachments.map((a) => ({
            messageId:      newMsg.id,
            organizationId: orgId,
            fileUrl:        a.fileUrl,
            fileName:       a.fileName,
            fileType:       a.fileType,
            fileSize:       a.fileSize,
          })))
          .returning();
        savedAttachments = rows.map((r) => ({
          id:       r.id,
          fileUrl:  r.fileUrl,
          fileName: r.fileName,
          fileType: r.fileType,
          fileSize: r.fileSize,
        }));
      }

      await tx
        .update(conversations)
        .set({ updatedAt: now })
        .where(eq(conversations.id, conversationId));

      return [newMsg, savedAttachments] as const;
    });

    const messageItem: MessageItem = {
      id:              msg.id,
      senderId:        userId,
      senderFirstName: sender.firstName,
      senderLastName:  sender.lastName,
      senderAvatarUrl: sender.avatarUrl,
      content:         msg.content,
      type:            msgType,
      createdAt:       msg.createdAt.toISOString(),
      editedAt:        null,
      deletedAt:       null,
      replyTo:         replyToMessage ? replyToMessage.id : null,
      replyToMessage,
      attachments:     insertedAttachments,
      reactions:       [],
      mentions:        validMentions,
    };

    const payload = {
      type:           "new_message" as const,
      conversationId,
      message:        messageItem,
      lastMessage: {
        content:   msg.content,
        type:      msgType,
        createdAt: msg.createdAt.toISOString(),
        senderId:  userId,
      },
    };

    for (const { userId: memberId } of members) {
      chatEmitter.emit(memberId, payload);
    }

    // Phone message for a direct chat; in a group only a mention (below) rings the phone.
    if (membership.convType === "direct") {
      const others = members.map((m) => m.userId).filter((id) => id !== userId && !validMentions.some((v) => v.id === id) && chatPushDue(id, conversationId));
      void sendPush({ organizationId: orgId, userIds: others, type: "chat_message", title: "Танд шинэ зурвас ирлээ", link: `/chat?c=${conversationId}` });
    }

    // CHAT-006 / Q-60: дурдагдсан хүнд мэдэгдэл (@everyone-д үгүй, өөрийгөө хасна). Засахад mention
    // өөрчлөгддөггүй тул зөвхөн илгээх үед.
    const snippet = trimmed.length > 120 ? trimmed.slice(0, 120) + "…" : trimmed;
    for (const mm of validMentions) {
      if (mm.id === "everyone" || mm.id === userId) continue;
      if (!trimmed.includes(`@${mm.label}`)) continue; // текстэд байхгүй mention-ээр мэдэгдэл цацахгүй
      void notify({
        organizationId: orgId,
        userId:         mm.id,
        actorId:        userId,
        type:           "chat_mention",
        title:          "Таныг чатад дурдлаа",
        body:           (actorLabel) => `${actorLabel}: ${snippet}`,
        link:           `/chat?c=${conversationId}`,
      });
    }

    return { ok: true, data: messageItem };
  } catch {
    return { ok: false, error: "Мессеж илгээхэд алдаа гарлаа." };
  }
}

// ── editMessage ───────────────────────────────────────────────────────

export async function editMessage(
  messageId: string,
  content: string,
): Promise<ActionResult<{ conversationId: string; editedAt: string }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const trimmed = content.trim();
    if (!trimmed) return { ok: false, error: "Мессеж хоосон байж болохгүй." };
    if (trimmed.length > CHAT_MESSAGE_MAX) return { ok: false, error: "Мессеж хэт урт байна (дээд тал нь 5 000 тэмдэгт)." };

    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [msg] = await withOrg(orgId, (tx) => tx
      .select({ conversationId: chatMessages.conversationId, senderId: chatMessages.senderId })
      .from(chatMessages)
      .innerJoin(conversations, and(
        eq(conversations.id, chatMessages.conversationId),
        isNull(conversations.deletedAt),
      ))
      .where(and(
        eq(chatMessages.id, messageId),
        eq(chatMessages.organizationId, orgId),
        isNull(chatMessages.deletedAt),
        ne(chatMessages.type, "system"), // system events are immutable
      ))
      .limit(1));

    if (!msg) return { ok: false, error: "Мессеж олдсонгүй." };
    if (msg.senderId !== userId) return { ok: false, error: "Зөвхөн өөрийн мессежийг засах боломжтой." };

    const now = new Date();
    await withOrg(orgId, (tx) => tx
      .update(chatMessages)
      .set({ content: trimmed, editedAt: now })
      .where(eq(chatMessages.id, messageId)));

    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, msg.conversationId));

    for (const { userId: memberId } of members) {
      chatEmitter.emit(memberId, {
        type:           "message_edited",
        conversationId: msg.conversationId,
        messageId,
        content:        trimmed,
        editedAt:       now.toISOString(),
      });
    }

    return { ok: true, data: { conversationId: msg.conversationId, editedAt: now.toISOString() } };
  } catch {
    return { ok: false, error: "Мессеж засахад алдаа гарлаа." };
  }
}

// ── deleteMessage ─────────────────────────────────────────────────────

export async function deleteMessage(
  messageId: string,
): Promise<ActionResult<{ conversationId: string }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [msg] = await withOrg(orgId, (tx) => tx
      .select({ conversationId: chatMessages.conversationId, senderId: chatMessages.senderId })
      .from(chatMessages)
      .innerJoin(conversations, and(
        eq(conversations.id, chatMessages.conversationId),
        isNull(conversations.deletedAt),
      ))
      .where(and(
        eq(chatMessages.id, messageId),
        eq(chatMessages.organizationId, orgId),
        isNull(chatMessages.deletedAt),
        ne(chatMessages.type, "system"), // system events are immutable
      ))
      .limit(1));

    if (!msg) return { ok: false, error: "Мессеж олдсонгүй." };
    if (msg.senderId !== userId) return { ok: false, error: "Зөвхөн өөрийн мессежийг устгах боломжтой." };

    await withOrg(orgId, (tx) => tx
      .update(chatMessages)
      .set({ deletedAt: new Date() })
      .where(eq(chatMessages.id, messageId)));

    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, msg.conversationId));

    for (const { userId: memberId } of members) {
      chatEmitter.emit(memberId, {
        type:           "message_deleted",
        conversationId: msg.conversationId,
        messageId,
      });
    }

    return { ok: true, data: { conversationId: msg.conversationId } };
  } catch {
    return { ok: false, error: "Мессеж устгахад алдаа гарлаа." };
  }
}

// ── sendTyping ────────────────────────────────────────────────────────

export async function sendTyping(conversationId: string): Promise<void> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
        isNull(conversations.deletedAt),
      ))
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .limit(1);

    if (!membership) return;

    const [sender] = await db
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!sender) return;

    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));

    for (const { userId: memberId } of members) {
      if (memberId === userId) continue;
      chatEmitter.emit(memberId, {
        type:           "typing",
        conversationId,
        userId,
        firstName:      sender.firstName,
        lastName:       sender.lastName,
      });
    }
  } catch {
    // best-effort
  }
}

// ── searchMessages ────────────────────────────────────────────────────

export async function searchMessages(
  conversationId: string,
  query: string,
): Promise<ActionResult<MessageItem[]>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      return { ok: false, error: "Хайлтын утга хэт богино байна." };
    }

    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
        isNull(conversations.deletedAt),
      ))
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .limit(1);

    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    const escaped = trimmed.replace(/%/g, "\\%").replace(/_/g, "\\_");

    const rows = await withOrg(orgId, (tx) => tx
      .select({
        id:        chatMessages.id,
        senderId:  chatMessages.senderId,
        firstName: users.firstName,
        lastName:  users.lastName,
        avatarUrl: users.avatarUrl,
        content:   chatMessages.content,
        type:      chatMessages.type,
        createdAt: chatMessages.createdAt,
        editedAt:  chatMessages.editedAt,
        replyTo:   chatMessages.replyTo,
      })
      .from(chatMessages)
      .innerJoin(users, eq(users.id, chatMessages.senderId))
      .where(and(
        eq(chatMessages.conversationId, conversationId),
        isNull(chatMessages.deletedAt),
        ne(chatMessages.type, "system"),
        ilike(chatMessages.content, `%${escaped}%`),
      ))
      .orderBy(desc(chatMessages.createdAt))
      .limit(50));

    return {
      ok: true,
      data: rows.map((r) => ({
        id:              r.id,
        senderId:        r.senderId,
        senderFirstName: r.firstName,
        senderLastName:  r.lastName,
        senderAvatarUrl: r.avatarUrl,
        content:         r.content,
        type:            r.type,
        createdAt:       r.createdAt.toISOString(),
        editedAt:        r.editedAt?.toISOString() ?? null,
        deletedAt:       null,
        replyTo:         r.replyTo ?? null,
        replyToMessage:  null,
        attachments:     [],
        reactions:       [],
        mentions:        [],
      })),
    };
  } catch {
    return { ok: false, error: "Хайхад алдаа гарлаа." };
  }
}

// ── markAsRead ────────────────────────────────────────────────────────

export async function markAsRead(conversationId: string): Promise<void> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();
    const now     = new Date();

    // CHAT-003: only a member of a conversation in the caller's org may emit read receipts
    if (!(await allInOrg(conversations, conversationId, orgId))) return;
    const updated = await db
      .update(conversationMembers)
      .set({ lastReadAt: now })
      .where(and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .returning({ id: conversationMembers.id });
    if (updated.length === 0) return;

    // Notify other members so they can update read-receipt indicators
    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, conversationId));

    for (const { userId: memberId } of members) {
      if (memberId === userId) continue;
      chatEmitter.emit(memberId, {
        type:           "read_receipt",
        conversationId,
        userId,
        lastReadAt:     now.toISOString(),
      });
    }

    // Self-directed: sync unread badge across the reader's own tabs/sessions
    // (mini window ↔ full chat page on other tabs). Idempotent for the acting tab.
    chatEmitter.emit(userId, {
      type:           "conversation_read",
      conversationId,
    });
  } catch {
    // best-effort
  }
}

// ── toggleReaction ────────────────────────────────────────────────────

export async function toggleReaction(
  messageId: string,
  emoji: string,
): Promise<ActionResult<{ reactions: ReactionSummary[]; conversationId: string }>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    if (!emoji || emoji.length > 16) return { ok: false, error: "Буруу emoji." };

    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const [msgRow] = await withOrg(orgId, (tx) => tx
      .select({ conversationId: chatMessages.conversationId, orgId: chatMessages.organizationId })
      .from(chatMessages)
      .where(and(
        eq(chatMessages.id, messageId),
        eq(chatMessages.organizationId, orgId),
        isNull(chatMessages.deletedAt),
        ne(chatMessages.type, "system"), // system events are immutable
      ))
      .limit(1));

    if (!msgRow) return { ok: false, error: "Мессеж олдсонгүй." };

    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .innerJoin(conversations, and(
        eq(conversations.id, conversationMembers.conversationId),
        eq(conversations.organizationId, orgId),
        isNull(conversations.deletedAt),
      ))
      .where(and(
        eq(conversationMembers.conversationId, msgRow.conversationId),
        eq(conversationMembers.userId, userId),
      ))
      .limit(1);

    if (!membership) return { ok: false, error: "Энэ чатад хандах эрхгүй." };

    const deleted = await db
      .delete(messageReactions)
      .where(and(
        eq(messageReactions.messageId, messageId),
        eq(messageReactions.userId, userId),
        eq(messageReactions.emoji, emoji),
      ))
      .returning({ id: messageReactions.id });

    if (deleted.length === 0) {
      await db
        .insert(messageReactions)
        .values({ messageId, organizationId: orgId, userId, emoji })
        .onConflictDoNothing();
    }

    const reactionRows = await db
      .select({
        emoji:     messageReactions.emoji,
        userId:    messageReactions.userId,
        firstName: users.firstName,
        lastName:  users.lastName,
      })
      .from(messageReactions)
      .innerJoin(users, eq(users.id, messageReactions.userId))
      .where(eq(messageReactions.messageId, messageId));

    type ToggleEntry = { userId: string; firstName: string; lastName: string };
    const emojiMap = new Map<string, ToggleEntry[]>();
    for (const r of reactionRows) {
      if (!emojiMap.has(r.emoji)) emojiMap.set(r.emoji, []);
      emojiMap.get(r.emoji)!.push({ userId: r.userId, firstName: r.firstName, lastName: r.lastName });
    }
    const reactions: ReactionSummary[] = Array.from(emojiMap.entries()).map(([em, entries]) => ({
      emoji:     em,
      count:     entries.length,
      userIds:   entries.map((e) => e.userId),
      userNames: entries.map((e) => formatShortName(e.lastName, e.firstName)),
    }));

    const members = await db
      .select({ userId: conversationMembers.userId })
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, msgRow.conversationId));

    for (const { userId: memberId } of members) {
      chatEmitter.emit(memberId, {
        type:           "reaction_update",
        conversationId: msgRow.conversationId,
        messageId,
        reactions,
      });
    }

    return { ok: true, data: { reactions, conversationId: msgRow.conversationId } };
  } catch {
    return { ok: false, error: "Reaction-д алдаа гарлаа." };
  }
}

// ── getOrgUsersForChat ────────────────────────────────────────────────

export async function getOrgUsersForChat(): Promise<ActionResult<OrgUserForChat[]>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    const rows = await db
      .select({
        id:        users.id,
        firstName: users.firstName,
        lastName:  users.lastName,
        phone:     users.phone,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        ne(users.id, userId),
      ))
      .orderBy(users.lastName, users.firstName);

    // featured tier өнгийг BATCH олох (мөр бүрд query гарахгүй)
    const featuredMap = await resolveFeaturedTiers(orgId, rows.map((r) => r.id));

    // CHAT-009: phone numbers are HR data — only sent to callers who may read employee records
    const perms = await getMyPermissions();
    const showPhone = perms.includes("*") || perms.includes("hr:read");

    return {
      ok: true,
      data: rows.map((r) => {
        const tier = featuredMap.get(r.id);
        return {
          ...r,
          phone: showPhone ? r.phone : null,
          tierColor: tier?.color ?? null,
          tierIcon: tier?.icon ?? null,
        };
      }),
    };
  } catch {
    return { ok: false, error: "Хэрэглэгч жагсаалт авахад алдаа гарлаа." };
  }
}
