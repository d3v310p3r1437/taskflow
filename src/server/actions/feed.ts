"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  feedPosts, feedPostMedia, feedReactions, feedComments,
  users,
} from "@/db/schema";
import {
  requireSession,
  getSessionOrgId,
  getMyPermissions,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { formatShortName } from "@/lib/utils/format-short-name";
import { ALLOWED_EMOJIS } from "@/app/(app)/(guarded)/chat/_components/emoji-categories";
import { z } from "zod";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Constants ──────────────────────────────────────────────────

const FEED_PAGE_SIZE = 10;

// ── Types (exported for client components) ─────────────────────

export type MediaItem = {
  id:        string;
  fileUrl:   string;
  fileType:  string;
  fileName:  string;
  sortOrder: number;
};

export type FeedReactionSummary = {
  emoji:        string;
  count:        number;
  userIds:      string[];   // to check if current user reacted
  reactorNames: string[];   // for tooltip (up to 10 names)
};

export type FeedPostRow = {
  id:           string;
  content:      string;
  type:         string;
  createdAt:    Date;
  author: {
    id:          string;
    displayName: string;
    avatarUrl:   string | null;
  };
  media:        MediaItem[];
  reactions:    FeedReactionSummary[];
  commentCount: number;
  canDelete:    boolean;
};

export type FeedPage = {
  posts:      FeedPostRow[];
  nextCursor: string | null;
};

export type CommentRow = {
  id:        string;
  content:   string;
  createdAt: Date;
  author: {
    id:          string;
    displayName: string;
    avatarUrl:   string | null;
  };
  canDelete: boolean;
};

export type CreatePostMedia = {
  fileUrl:  string;
  fileType: string;
  fileName: string;
  fileSize: number;
};

// ── Helpers ────────────────────────────────────────────────────

async function hasFeedModerate(): Promise<boolean> {
  const perms = await getMyPermissions();
  return perms.includes("*") || perms.includes("feed:moderate");
}

async function assembleReactions(
  postIds: string[],
  orgId:   string,
): Promise<Map<string, FeedReactionSummary[]>> {
  if (postIds.length === 0) return new Map();

  const rows = await db
    .select({
      postId:    feedReactions.postId,
      emoji:     feedReactions.emoji,
      userId:    feedReactions.userId,
      lastName:  users.lastName,
      firstName: users.firstName,
    })
    .from(feedReactions)
    .innerJoin(users, eq(feedReactions.userId, users.id))
    .where(
      and(
        inArray(feedReactions.postId, postIds),
        eq(feedReactions.organizationId, orgId),
      )
    );

  const byPost = new Map<string, Map<string, { userIds: string[]; names: string[] }>>();

  for (const r of rows) {
    if (!byPost.has(r.postId)) byPost.set(r.postId, new Map());
    const emojiMap = byPost.get(r.postId)!;
    if (!emojiMap.has(r.emoji)) emojiMap.set(r.emoji, { userIds: [], names: [] });
    const entry = emojiMap.get(r.emoji)!;
    entry.userIds.push(r.userId);
    if (entry.names.length < 10) {
      entry.names.push(formatShortName(r.lastName, r.firstName));
    }
  }

  const result = new Map<string, FeedReactionSummary[]>();
  for (const [postId, emojiMap] of byPost) {
    const summaries: FeedReactionSummary[] = [];
    for (const [emoji, entry] of emojiMap) {
      summaries.push({
        emoji,
        count:        entry.userIds.length,
        userIds:      entry.userIds,
        reactorNames: entry.names,
      });
    }
    result.set(postId, summaries);
  }
  return result;
}

// ── createPost ────────────────────────────────────────────────

const createPostSchema = z.object({
  content: z
    .string()
    .min(1, "Пост хоосон байж болохгүй.")
    .max(5000, "Пост хамгийн ихдээ 5000 тэмдэгт байна."),
});

export async function createPost(
  content: string,
  media:   CreatePostMedia[],
): Promise<ActionResult<FeedPostRow>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = createPostSchema.safeParse({ content });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    if (media.length > 10) {
      return { ok: false, error: "Хамгийн ихдээ 10 медиа хавсаргах боломжтой." };
    }

    const [authorRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    const post = await db.transaction(async (tx) => {
      const [p] = await tx
        .insert(feedPosts)
        .values({
          organizationId: orgId,
          authorId:       session.user.id,
          content:        parsed.data.content,
          type:           "post",
        })
        .returning({ id: feedPosts.id, createdAt: feedPosts.createdAt });

      if (media.length > 0) {
        await tx.insert(feedPostMedia).values(
          media.map((m, i) => ({
            postId:         p.id,
            organizationId: orgId,
            fileUrl:        m.fileUrl,
            fileType:       m.fileType,
            fileName:       m.fileName,
            fileSize:       m.fileSize,
            sortOrder:      i,
          })),
        );
      }
      return p;
    });

    revalidatePath("/feed");

    const mediaItems: MediaItem[] = media.map((m, i) => ({
      id:        `new-${i}`,
      fileUrl:   m.fileUrl,
      fileType:  m.fileType,
      fileName:  m.fileName,
      sortOrder: i,
    }));

    return {
      ok: true,
      data: {
        id:           post.id,
        content:      parsed.data.content,
        type:         "post",
        createdAt:    post.createdAt,
        author: {
          id:          session.user.id,
          displayName: authorRow ? formatShortName(authorRow.lastName, authorRow.firstName) : "?",
          avatarUrl:   authorRow?.avatarUrl ?? null,
        },
        media:        mediaItems,
        reactions:    [],
        commentCount: 0,
        canDelete:    true,
      },
    };
  } catch {
    return { ok: false, error: "Пост нийтлэхэд алдаа гарлаа." };
  }
}

// ── getFeed ───────────────────────────────────────────────────

export async function getFeed(cursor?: string): Promise<ActionResult<FeedPage>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const moderate = await hasFeedModerate();

    const conditions = [
      eq(feedPosts.organizationId, orgId),
      isNull(feedPosts.deletedAt),
    ];
    if (cursor) {
      const sep = cursor.indexOf("|");
      if (sep > 0) {
        const cursorDate = new Date(cursor.slice(0, sep));
        const cursorId   = cursor.slice(sep + 1);
        conditions.push(
          or(
            lt(feedPosts.createdAt, cursorDate),
            and(eq(feedPosts.createdAt, cursorDate), lt(feedPosts.id, cursorId))!,
          )!,
        );
      }
    }

    const rows = await db
      .select({
        id:              feedPosts.id,
        content:         feedPosts.content,
        type:            feedPosts.type,
        createdAt:       feedPosts.createdAt,
        authorId:        feedPosts.authorId,
        authorLastName:  users.lastName,
        authorFirstName: users.firstName,
        authorAvatarUrl: users.avatarUrl,
      })
      .from(feedPosts)
      .innerJoin(users, eq(feedPosts.authorId, users.id))
      .where(and(...conditions))
      .orderBy(desc(feedPosts.createdAt), desc(feedPosts.id))
      .limit(FEED_PAGE_SIZE + 1);

    const hasMore   = rows.length > FEED_PAGE_SIZE;
    const pagePosts = hasMore ? rows.slice(0, FEED_PAGE_SIZE) : rows;
    const postIds   = pagePosts.map((p) => p.id);

    if (postIds.length === 0) {
      return { ok: true, data: { posts: [], nextCursor: null } };
    }

    const [mediaRows, reactionMap, commentCountRows] = await Promise.all([
      db
        .select({
          id:        feedPostMedia.id,
          postId:    feedPostMedia.postId,
          fileUrl:   feedPostMedia.fileUrl,
          fileType:  feedPostMedia.fileType,
          fileName:  feedPostMedia.fileName,
          sortOrder: feedPostMedia.sortOrder,
        })
        .from(feedPostMedia)
        .where(
          and(
            inArray(feedPostMedia.postId, postIds),
            eq(feedPostMedia.organizationId, orgId),
          )
        )
        .orderBy(feedPostMedia.sortOrder),

      assembleReactions(postIds, orgId),

      db
        .select({
          postId: feedComments.postId,
          cnt:    sql<number>`cast(count(*) as integer)`.as("cnt"),
        })
        .from(feedComments)
        .where(
          and(
            inArray(feedComments.postId, postIds),
            eq(feedComments.organizationId, orgId),
            isNull(feedComments.deletedAt),
          )
        )
        .groupBy(feedComments.postId),
    ]);

    const mediaByPost = new Map<string, MediaItem[]>();
    for (const m of mediaRows) {
      if (!mediaByPost.has(m.postId)) mediaByPost.set(m.postId, []);
      mediaByPost.get(m.postId)!.push({
        id: m.id, fileUrl: m.fileUrl, fileType: m.fileType, fileName: m.fileName, sortOrder: m.sortOrder,
      });
    }

    const commentCountMap = new Map(commentCountRows.map((c) => [c.postId, c.cnt]));

    const posts: FeedPostRow[] = pagePosts.map((p) => ({
      id:           p.id,
      content:      p.content,
      type:         p.type,
      createdAt:    p.createdAt,
      author: {
        id:          p.authorId,
        displayName: formatShortName(p.authorLastName, p.authorFirstName),
        avatarUrl:   p.authorAvatarUrl,
      },
      media:        mediaByPost.get(p.id) ?? [],
      reactions:    reactionMap.get(p.id) ?? [],
      commentCount: commentCountMap.get(p.id) ?? 0,
      canDelete:    p.authorId === session.user.id || moderate,
    }));

    const lastPost   = pagePosts[pagePosts.length - 1];
    const nextCursor = hasMore
      ? `${lastPost.createdAt.toISOString()}|${lastPost.id}`
      : null;

    return { ok: true, data: { posts, nextCursor } };
  } catch {
    return { ok: false, error: "Мэдээллийн урсгал ачаалахад алдаа гарлаа." };
  }
}

// ── deletePost ────────────────────────────────────────────────

export async function deletePost(id: string): Promise<ActionResult> {
  try {
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const moderate = await hasFeedModerate();

    const [post] = await db
      .select({ authorId: feedPosts.authorId, organizationId: feedPosts.organizationId })
      .from(feedPosts)
      .where(and(eq(feedPosts.id, id), isNull(feedPosts.deletedAt)))
      .limit(1);

    if (!post) return { ok: false, error: "Пост олдсонгүй." };
    if (post.organizationId !== orgId) return { ok: false, error: "Хандах эрхгүй." };

    const isAuthor = post.authorId === session.user.id;
    if (!isAuthor && !moderate) return { ok: false, error: "Хандах эрхгүй." };

    await db
      .update(feedPosts)
      .set({ deletedAt: new Date(), deletedBy: session.user.id, updatedAt: new Date() })
      .where(eq(feedPosts.id, id));

    if (!isAuthor && moderate) {
      void writeAuditLog({
        organizationId: orgId,
        actorUserId:    session.user.id,
        action:         "feed_post.deleted_by_moderator",
        targetType:     "feed_post",
        targetId:       id,
        summary:        "Модератор мэдээллийн урсгалаас постыг устгалаа.",
        metadata:       { authorId: post.authorId },
      });
    }

    revalidatePath("/feed");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Пост устгахад алдаа гарлаа." };
  }
}

// ── toggleReaction ────────────────────────────────────────────

export async function toggleReaction(
  postId: string,
  emoji:  string,
): Promise<ActionResult<{ reactions: FeedReactionSummary[] }>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    if (!emoji || !ALLOWED_EMOJIS.has(emoji)) {
      return { ok: false, error: "Буруу emoji." };
    }

    const [post] = await db
      .select({ organizationId: feedPosts.organizationId })
      .from(feedPosts)
      .where(and(eq(feedPosts.id, postId), isNull(feedPosts.deletedAt)))
      .limit(1);

    if (!post || post.organizationId !== orgId) {
      return { ok: false, error: "Пост олдсонгүй." };
    }

    const [existing] = await db
      .select({ id: feedReactions.id })
      .from(feedReactions)
      .where(
        and(
          eq(feedReactions.postId, postId),
          eq(feedReactions.userId, session.user.id),
          eq(feedReactions.emoji, emoji),
        )
      )
      .limit(1);

    if (existing) {
      await db.delete(feedReactions).where(eq(feedReactions.id, existing.id));
    } else {
      await db
        .insert(feedReactions)
        .values({ postId, organizationId: orgId, userId: session.user.id, emoji })
        .onConflictDoNothing();
    }

    const reactionMap = await assembleReactions([postId], orgId);
    return { ok: true, data: { reactions: reactionMap.get(postId) ?? [] } };
  } catch {
    return { ok: false, error: "Reaction-д алдаа гарлаа." };
  }
}

// ── addComment ────────────────────────────────────────────────

const commentSchema = z.object({
  content: z
    .string()
    .min(1, "Сэтгэгдэл хоосон байж болохгүй.")
    .max(1000, "Сэтгэгдэл хамгийн ихдээ 1000 тэмдэгт байна."),
});

export async function addComment(
  postId:  string,
  content: string,
): Promise<ActionResult<CommentRow>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = commentSchema.safeParse({ content });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };
    }

    const [post] = await db
      .select({ organizationId: feedPosts.organizationId, authorId: feedPosts.authorId })
      .from(feedPosts)
      .where(and(eq(feedPosts.id, postId), isNull(feedPosts.deletedAt)))
      .limit(1);

    if (!post || post.organizationId !== orgId) {
      return { ok: false, error: "Пост олдсонгүй." };
    }

    const [actorRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    const [comment] = await db
      .insert(feedComments)
      .values({
        postId,
        organizationId: orgId,
        authorId:       session.user.id,
        content:        parsed.data.content,
      })
      .returning({ id: feedComments.id, createdAt: feedComments.createdAt });

    // Notify post author (self-notify is handled by notify() itself)
    void notify({
      organizationId: orgId,
      userId:         post.authorId,
      actorId:        session.user.id,
      type:           "feed_comment",
      title:          "Таны постонд сэтгэгдэл ирлээ",
      body:           (actorLabel) => `${actorLabel} сэтгэгдэл бичлээ.`,
      link:           "/feed",
    });

    revalidatePath("/feed");

    return {
      ok: true,
      data: {
        id:        comment.id,
        content:   parsed.data.content,
        createdAt: comment.createdAt,
        author: {
          id:          session.user.id,
          displayName: actorRow ? formatShortName(actorRow.lastName, actorRow.firstName) : "?",
          avatarUrl:   actorRow?.avatarUrl ?? null,
        },
        canDelete: true,
      },
    };
  } catch {
    return { ok: false, error: "Сэтгэгдэл нэмэхэд алдаа гарлаа." };
  }
}

// ── getComments ───────────────────────────────────────────────

export async function getComments(postId: string): Promise<ActionResult<CommentRow[]>> {
  try {
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const moderate = await hasFeedModerate();

    const rows = await db
      .select({
        id:              feedComments.id,
        content:         feedComments.content,
        createdAt:       feedComments.createdAt,
        authorId:        feedComments.authorId,
        authorLastName:  users.lastName,
        authorFirstName: users.firstName,
        authorAvatarUrl: users.avatarUrl,
      })
      .from(feedComments)
      .innerJoin(users, eq(feedComments.authorId, users.id))
      .where(
        and(
          eq(feedComments.postId, postId),
          eq(feedComments.organizationId, orgId),
          isNull(feedComments.deletedAt),
        )
      )
      .orderBy(asc(feedComments.createdAt))
      .limit(50);

    return {
      ok: true,
      data: rows.map((c) => ({
        id:        c.id,
        content:   c.content,
        createdAt: c.createdAt,
        author: {
          id:          c.authorId,
          displayName: formatShortName(c.authorLastName, c.authorFirstName),
          avatarUrl:   c.authorAvatarUrl,
        },
        canDelete: c.authorId === session.user.id || moderate,
      })),
    };
  } catch {
    return { ok: false, error: "Сэтгэгдэл ачаалахад алдаа гарлаа." };
  }
}

// ── deleteComment ─────────────────────────────────────────────

export async function deleteComment(id: string): Promise<ActionResult> {
  try {
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const moderate = await hasFeedModerate();

    const [comment] = await db
      .select({ authorId: feedComments.authorId, organizationId: feedComments.organizationId })
      .from(feedComments)
      .where(and(eq(feedComments.id, id), isNull(feedComments.deletedAt)))
      .limit(1);

    if (!comment) return { ok: false, error: "Сэтгэгдэл олдсонгүй." };
    if (comment.organizationId !== orgId) return { ok: false, error: "Хандах эрхгүй." };

    const isAuthor = comment.authorId === session.user.id;
    if (!isAuthor && !moderate) return { ok: false, error: "Хандах эрхгүй." };

    await db
      .update(feedComments)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(feedComments.id, id));

    if (!isAuthor && moderate) {
      void writeAuditLog({
        organizationId: orgId,
        actorUserId:    session.user.id,
        action:         "feed_comment.deleted_by_moderator",
        targetType:     "feed_comment",
        targetId:       id,
        summary:        "Модератор сэтгэгдлийг устгалаа.",
        metadata:       { authorId: comment.authorId },
      });
    }

    revalidatePath("/feed");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Сэтгэгдэл устгахад алдаа гарлаа." };
  }
}
