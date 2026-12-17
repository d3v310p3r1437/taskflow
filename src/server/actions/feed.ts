"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  feedPosts, feedPostMedia, feedReactions, feedComments,
  kudosRecipients, orgValues, users,
  feedPolls, feedPollOptions, feedPollVotes,
  badgeDefinitions, badgeTiers,
} from "@/db/schema";
import {
  requireSession,
  getSessionOrgId,
  getMyPermissions,
} from "@/lib/rbac";
import { notify, notifyMany } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { privateStorage, parseOwnedUploadUrl, sanitizeDisplayName, UPLOAD_PRESETS } from "@/lib/storage";
import { resolveFeaturedTiers } from "@/lib/badges/featured";
import { formatShortName } from "@/lib/utils/format-short-name";
import { ALLOWED_EMOJIS } from "@/app/(app)/(guarded)/chat/_components/emoji-categories";
import { z } from "zod";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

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
  userIds:      string[];
  reactorNames: string[];
};

export type KudosRecipient = {
  userId:      string;
  displayName: string;
  avatarUrl:   string | null;
};

export type OrgValueRow = {
  id:    string;
  name:  string;
  icon:  string | null;
  color: string | null;
};

export type AutoPostInfo = {
  autoType:    "birthday" | "anniversary" | "new_employee" | "promotion" | "badge_tier";
  subjectUser: {
    id:          string;
    displayName: string;
    avatarUrl:   string | null;
  };
  // badge_tier постын медаль өгөгдөл (BadgeMedal рендерлэхэд)
  badge?: {
    coreIcon:  string | null;
    tierIcon:  string | null;
    tierName:  string;
    tierColor: string;
    tierLevel: number;
  };
};

export type PollOption = {
  id:        string;
  text:      string;
  sortOrder: number;
  voteCount: number;
  voters:    { userId: string; displayName: string }[];
};

export type PollData = {
  id:             string;
  question:       string;
  isAnonymous:    boolean;
  multipleChoice: boolean;
  closesAt:       Date | null;
  isClosed:       boolean;
  options:        PollOption[];
  myVoteOptionIds: string[];
  totalVotes:     number;
};

export type FeedAuthor = {
  id:          string;
  displayName: string;
  avatarUrl:   string | null;
  tierColor:   string | null; // featured цолны tier өнгө (аватар хүрээ)
  tierIcon:    string | null;
};

export type FeedPostRow = {
  id:           string;
  content:      string;
  type:         string;
  createdAt:    Date;
  isPinned:     boolean;
  author:       FeedAuthor | null; // null for auto posts
  media:        MediaItem[];
  reactions:    FeedReactionSummary[];
  commentCount: number;
  canDelete:    boolean;
  kudos?: {
    recipients: KudosRecipient[];
    value:      OrgValueRow | null;
  };
  auto?: AutoPostInfo;
  poll?: PollData;
};

// Гол багана: пин пост (эхний хуудсанд) + энгийн постын cursor-хуудаслалт
export type MainFeedPage = {
  pinned:     FeedPostRow[];
  posts:      FeedPostRow[];
  nextCursor: string | null;
};

// Хажуу багана: магтаал / автомат / санал (нэг batch-аар угсарна)
export type SidebarFeed = {
  kudos: FeedPostRow[];
  auto:  FeedPostRow[];
  polls: FeedPostRow[];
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

/**
 * FEED-002: клиентээс ирсэн медиа нь энэ байгууллагын `feed/{orgId}/`-д хуулагдсан, оршин буй
 * зураг/видео байх ёстой. Төрөл ("image"|"video") ба хэмжээг серверт файлаас тодорхойлно.
 */
async function resolveFeedMedia(
  media: CreatePostMedia[],
  orgId: string,
): Promise<{ ok: true; media: CreatePostMedia[] } | { ok: false; error: string }> {
  if (!Array.isArray(media)) return { ok: false, error: "Медиа буруу байна." };
  if (media.length > 10) return { ok: false, error: "Хамгийн ихдээ 10 медиа хавсаргах боломжтой." };
  const out: CreatePostMedia[] = [];
  const seen = new Set<string>();
  for (const m of media) {
    const owned = parseOwnedUploadUrl(m?.fileUrl, { module: "feed", orgId, allowedTypes: UPLOAD_PRESETS.feed });
    const st = owned ? await privateStorage.stat(owned.key) : null;
    if (!owned || !st || seen.has(m.fileUrl)) return { ok: false, error: "Медиа файл буруу байна." };
    seen.add(m.fileUrl);
    out.push({
      fileUrl:  m.fileUrl,
      fileType: owned.kind === "video" ? "video" : "image",
      fileName: sanitizeDisplayName(String(m.fileName ?? "")),
      fileSize: st.size,
    });
  }
  return { ok: true, media: out };
}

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
  // FEED-001: зөвхөн зураг/видеотой пост зөвшөөрнө — хоосон эсэхийг медиатай нь хамт доор шалгана
  content: z
    .string()
    .max(5000, "Пост хамгийн ихдээ 5000 тэмдэгт байна."),
});

export async function createPost(
  content:  string,
  rawMedia: CreatePostMedia[],
): Promise<ActionResult<FeedPostRow>> {
  try {
    await requireModule("feed");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = createPostSchema.safeParse({ content });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    if (!parsed.data.content.trim() && (rawMedia?.length ?? 0) === 0) {
      return { ok: false, error: "Пост хоосон байж болохгүй." };
    }
    const resolved = await resolveFeedMedia(rawMedia ?? [], orgId);
    if (!resolved.ok) return { ok: false, error: resolved.error };
    const media = resolved.media;
    if (!parsed.data.content.trim() && media.length === 0) {
      return { ok: false, error: "Пост хоосон байж болохгүй." };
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
        isPinned:     false,
        author: {
          id:          session.user.id,
          displayName: authorRow ? formatShortName(authorRow.lastName, authorRow.firstName) : "?",
          avatarUrl:   authorRow?.avatarUrl ?? null,
          tierColor:   null,
          tierIcon:    null,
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

// ── createKudos ───────────────────────────────────────────────

const createKudosSchema = z.object({
  content:      z.string().max(5000, "Мессеж хамгийн ихдээ 5000 тэмдэгт байна."),
  recipientIds: z
    .array(z.string().uuid())
    .min(1, "Хамгийн багадаа 1 хүн сонгоно уу.")
    .max(20, "Хамгийн ихдээ 20 хүнд магтаал илгээх боломжтой."),
  valueId:      z.string().uuid("Үнэт зүйл сонгоно уу."),
});

export async function createKudos(params: {
  content:      string;
  recipientIds: string[];
  valueId:      string;
  media?:       CreatePostMedia[];
}): Promise<ActionResult<FeedPostRow>> {
  try {
    await requireModule("feed");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const cleanRecipientIds = [...new Set(params.recipientIds.filter((id) => id !== session.user.id))];

    const parsed = createKudosSchema.safeParse({
      content:      params.content,
      recipientIds: cleanRecipientIds,
      valueId:      params.valueId,
    });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const resolved = await resolveFeedMedia(params.media ?? [], orgId);
    if (!resolved.ok) return { ok: false, error: resolved.error };
    const media = resolved.media;

    const [valueRow] = await db
      .select({ id: orgValues.id, name: orgValues.name, icon: orgValues.icon, color: orgValues.color })
      .from(orgValues)
      .where(and(eq(orgValues.id, parsed.data.valueId), eq(orgValues.organizationId, orgId), eq(orgValues.isActive, true)))
      .limit(1);

    if (!valueRow) return { ok: false, error: "Үнэт зүйл олдсонгүй." };

    const validUsers = await db
      .select({ id: users.id, lastName: users.lastName, firstName: users.firstName, avatarUrl: users.avatarUrl })
      .from(users)
      .where(
        and(
          inArray(users.id, parsed.data.recipientIds),
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
          ne(users.id, session.user.id),
        )
      );

    if (validUsers.length === 0) {
      return { ok: false, error: "Хүлээн авагч олдсонгүй." };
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
          type:           "kudos",
          valueId:        valueRow.id,
        })
        .returning({ id: feedPosts.id, createdAt: feedPosts.createdAt });

      await tx.insert(kudosRecipients).values(
        validUsers.map((u) => ({
          postId:         p.id,
          organizationId: orgId,
          userId:         u.id,
        }))
      ).onConflictDoNothing();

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

    {
      void notifyMany({
        organizationId: orgId,
        userIds:        validUsers.map((recipient) => recipient.id),
        actorId:        session.user.id,
        type:           "kudos_received",
        title:          "Та магтаал хүлээн авлаа",
        body:           (actorLabel) => `${actorLabel} таныг магтлаа.`,
        link:           "/feed",
      });
    }

    revalidatePath("/feed");

    const recipients: KudosRecipient[] = validUsers.map((u) => ({
      userId:      u.id,
      displayName: formatShortName(u.lastName, u.firstName),
      avatarUrl:   u.avatarUrl,
    }));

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
        type:         "kudos",
        createdAt:    post.createdAt,
        isPinned:     false,
        author: {
          id:          session.user.id,
          displayName: authorRow ? formatShortName(authorRow.lastName, authorRow.firstName) : "?",
          avatarUrl:   authorRow?.avatarUrl ?? null,
          tierColor:   null,
          tierIcon:    null,
        },
        media:        mediaItems,
        reactions:    [],
        commentCount: 0,
        canDelete:    true,
        kudos: {
          recipients,
          value: { id: valueRow.id, name: valueRow.name, icon: valueRow.icon, color: valueRow.color },
        },
      },
    };
  } catch {
    return { ok: false, error: "Магтаал илгээхэд алдаа гарлаа." };
  }
}

// ── Feed row fetching + hydration ─────────────────────────────

// Alias for subject user (auto posts) — separate from author join
const subjectUsers = alias(users, "subject_users");

type RawFeedRow = {
  id:                string;
  content:           string;
  type:              string;
  valueId:           string | null;
  autoType:          string | null;
  subjectUserId:     string | null;
  badgeDefinitionId: string | null;
  badgeTierLevel:    number | null;
  isPinned:          boolean;
  createdAt:         Date;
  authorId:          string | null;
  authorLastName:    string | null;
  authorFirstName:   string | null;
  authorAvatarUrl:   string | null;
  subjectLastName:   string | null;
  subjectFirstName:  string | null;
  subjectAvatarUrl:  string | null;
};

function fetchFeedRows(where: SQL, orderByCols: SQL[], limit: number): Promise<RawFeedRow[]> {
  return db
    .select({
      id:                feedPosts.id,
      content:           feedPosts.content,
      type:              feedPosts.type,
      valueId:           feedPosts.valueId,
      autoType:          feedPosts.autoType,
      subjectUserId:     feedPosts.subjectUserId,
      badgeDefinitionId: feedPosts.badgeDefinitionId,
      badgeTierLevel:    feedPosts.badgeTierLevel,
      isPinned:          feedPosts.isPinned,
      createdAt:         feedPosts.createdAt,
      authorId:          feedPosts.authorId,
      authorLastName:    users.lastName,
      authorFirstName:   users.firstName,
      authorAvatarUrl:   users.avatarUrl,
      subjectLastName:   subjectUsers.lastName,
      subjectFirstName:  subjectUsers.firstName,
      subjectAvatarUrl:  subjectUsers.avatarUrl,
    })
    .from(feedPosts)
    .leftJoin(users, eq(feedPosts.authorId, users.id))
    .leftJoin(subjectUsers, eq(feedPosts.subjectUserId, subjectUsers.id))
    .where(where)
    .orderBy(...orderByCols)
    .limit(limit);
}

// Raw мөрүүдийг media/reaction/comment/kudos/poll/medal-тай нэг batch-аар угсарна (N+1-гүй)
async function hydratePosts(
  pagePosts: RawFeedRow[],
  orgId:     string,
  userId:    string,
  moderate:  boolean,
): Promise<FeedPostRow[]> {
  const postIds = pagePosts.map((p) => p.id);
  if (postIds.length === 0) return [];

  {
    const kudosPostIds      = pagePosts.filter((p) => p.type === "kudos").map((p) => p.id);
    const pollPostIds       = pagePosts.filter((p) => p.type === "poll").map((p) => p.id);
    const distinctValueIds  = [...new Set(pagePosts.map((p) => p.valueId).filter(Boolean) as string[])];

    const [mediaRows, reactionMap, commentCountRows, kudosRecipientRows, valueRows, pollRows] = await Promise.all([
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

      kudosPostIds.length > 0
        ? db
          .select({
            postId:    kudosRecipients.postId,
            userId:    kudosRecipients.userId,
            lastName:  users.lastName,
            firstName: users.firstName,
            avatarUrl: users.avatarUrl,
          })
          .from(kudosRecipients)
          .innerJoin(users, eq(kudosRecipients.userId, users.id))
          .where(and(inArray(kudosRecipients.postId, kudosPostIds), eq(kudosRecipients.organizationId, orgId)))
          .orderBy(asc(users.lastName), asc(users.firstName))
        : Promise.resolve([]),

      distinctValueIds.length > 0
        ? db
          .select({
            id:    orgValues.id,
            name:  orgValues.name,
            icon:  orgValues.icon,
            color: orgValues.color,
          })
          .from(orgValues)
          .where(and(inArray(orgValues.id, distinctValueIds), eq(orgValues.organizationId, orgId)))
        : Promise.resolve([]),

      // Poll data: options + votes
      pollPostIds.length > 0
        ? assemblePollData(pollPostIds, orgId, userId)
        : Promise.resolve(new Map<string, PollData>()),
    ]);

    // --- assemble maps ---
    const mediaByPost = new Map<string, MediaItem[]>();
    for (const m of mediaRows) {
      if (!mediaByPost.has(m.postId)) mediaByPost.set(m.postId, []);
      mediaByPost.get(m.postId)!.push({
        id: m.id, fileUrl: m.fileUrl, fileType: m.fileType, fileName: m.fileName, sortOrder: m.sortOrder,
      });
    }

    const commentCountMap = new Map(commentCountRows.map((c) => [c.postId, c.cnt]));

    const kudosRecipientsByPost = new Map<string, KudosRecipient[]>();
    for (const r of kudosRecipientRows) {
      if (!kudosRecipientsByPost.has(r.postId)) kudosRecipientsByPost.set(r.postId, []);
      kudosRecipientsByPost.get(r.postId)!.push({
        userId:      r.userId,
        displayName: formatShortName(r.lastName, r.firstName),
        avatarUrl:   r.avatarUrl,
      });
    }

    const valueMap = new Map<string, OrgValueRow>(valueRows.map((v) => [v.id, v]));

    // Author-уудын featured tier (batch — мөр бүрд query биш)
    const authorIds = pagePosts.map((p) => p.authorId).filter(Boolean) as string[];
    const featuredMap = await resolveFeaturedTiers(orgId, authorIds);

    // badge_tier постуудын медаль өгөгдөл (batch)
    const badgeDefIds = [...new Set(
      pagePosts
        .filter((p) => p.autoType === "badge_tier" && p.badgeDefinitionId)
        .map((p) => p.badgeDefinitionId as string),
    )];
    const medalMap = new Map<string, { coreIcon: string | null; tierIcon: string | null; tierName: string; tierColor: string; tierLevel: number }>();
    if (badgeDefIds.length > 0) {
      const medalRows = await db
        .select({
          defId:     badgeDefinitions.id,
          coreIcon:  badgeDefinitions.icon,
          tierLevel: badgeTiers.tierLevel,
          tierName:  badgeTiers.name,
          tierColor: badgeTiers.color,
          tierIcon:  badgeTiers.icon,
        })
        .from(badgeTiers)
        .innerJoin(badgeDefinitions, eq(badgeDefinitions.id, badgeTiers.badgeDefinitionId))
        .where(and(eq(badgeTiers.organizationId, orgId), inArray(badgeTiers.badgeDefinitionId, badgeDefIds)));
      for (const r of medalRows) {
        medalMap.set(`${r.defId}|${r.tierLevel}`, {
          coreIcon: r.coreIcon, tierIcon: r.tierIcon, tierName: r.tierName, tierColor: r.tierColor, tierLevel: r.tierLevel,
        });
      }
    }

    const posts: FeedPostRow[] = pagePosts.map((p) => {
      const isAutoPost = p.type === "auto";

      const authorTier = p.authorId ? featuredMap.get(p.authorId) : undefined;
      const author: FeedAuthor | null = p.authorId && p.authorLastName !== null
        ? {
            id:          p.authorId,
            displayName: formatShortName(p.authorLastName, p.authorFirstName),
            avatarUrl:   p.authorAvatarUrl,
            tierColor:   authorTier?.color ?? null,
            tierIcon:    authorTier?.icon ?? null,
          }
        : null;

      // canDelete: regular author OR moderator; for auto posts (no author) — only moderator
      const isAuthor = author !== null && p.authorId === userId;
      const canDelete = isAuthor || moderate;

      const row: FeedPostRow = {
        id:           p.id,
        content:      p.content,
        type:         p.type,
        createdAt:    p.createdAt,
        isPinned:     p.isPinned,
        author,
        media:        mediaByPost.get(p.id) ?? [],
        reactions:    reactionMap.get(p.id) ?? [],
        commentCount: commentCountMap.get(p.id) ?? 0,
        canDelete,
      };

      if (p.type === "kudos") {
        row.kudos = {
          recipients: kudosRecipientsByPost.get(p.id) ?? [],
          value:      p.valueId ? (valueMap.get(p.valueId) ?? null) : null,
        };
      }

      if (isAutoPost && p.autoType && p.subjectUserId) {
        row.auto = {
          autoType: p.autoType as AutoPostInfo["autoType"],
          subjectUser: {
            id:          p.subjectUserId,
            displayName: p.subjectLastName
              ? formatShortName(p.subjectLastName, p.subjectFirstName)
              : "?",
            avatarUrl:   p.subjectAvatarUrl ?? null,
          },
        };
        if (p.autoType === "badge_tier" && p.badgeDefinitionId && p.badgeTierLevel != null) {
          row.auto.badge = medalMap.get(`${p.badgeDefinitionId}|${p.badgeTierLevel}`);
        }
      }

      if (p.type === "poll") {
        row.poll = pollRows.get(p.id);
      }

      return row;
    });

    return posts;
  }
}

// ── getMainFeed (гол багана: пин + энгийн пост) ───────────────

const AUTO_ERR = "Мэдээллийн урсгал ачаалахад алдаа гарлаа.";

export async function getMainFeed(cursor?: string): Promise<ActionResult<MainFeedPage>> {
  try {
    await requireModule("feed");
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const moderate = await hasFeedModerate();

    const baseConds = [
      eq(feedPosts.organizationId, orgId),
      isNull(feedPosts.deletedAt),
      eq(feedPosts.type, "post"),
    ];

    // Энгийн (пиндээгүй) пост — cursor-хуудаслалт
    const regularConds = [...baseConds, eq(feedPosts.isPinned, false)];
    if (cursor) {
      const sep = cursor.indexOf("|");
      if (sep > 0) {
        const cursorDate = new Date(cursor.slice(0, sep));
        const cursorId   = cursor.slice(sep + 1);
        regularConds.push(
          or(
            lt(feedPosts.createdAt, cursorDate),
            and(eq(feedPosts.createdAt, cursorDate), lt(feedPosts.id, cursorId))!,
          )!,
        );
      }
    }

    const regularRows = await fetchFeedRows(
      and(...regularConds)!,
      [desc(feedPosts.createdAt), desc(feedPosts.id)],
      FEED_PAGE_SIZE + 1,
    );

    const hasMore  = regularRows.length > FEED_PAGE_SIZE;
    const pageRows = hasMore ? regularRows.slice(0, FEED_PAGE_SIZE) : regularRows;

    // Пин пост — зөвхөн эхний хуудсанд (max 3, pinned_at desc)
    const pinnedRows = cursor
      ? []
      : await fetchFeedRows(
          and(...baseConds, eq(feedPosts.isPinned, true))!,
          [desc(feedPosts.pinnedAt), desc(feedPosts.id)],
          3,
        );

    // Нэг batch-аар угсарч, дараа нь эрэмбийг нь сэргээнэ
    const hydrated = await hydratePosts([...pinnedRows, ...pageRows], orgId, session.user.id, moderate);
    const byId = new Map(hydrated.map((p) => [p.id, p]));

    const pinned = pinnedRows.map((r) => byId.get(r.id)).filter(Boolean) as FeedPostRow[];
    const posts  = pageRows.map((r) => byId.get(r.id)).filter(Boolean) as FeedPostRow[];

    const lastRow    = pageRows[pageRows.length - 1];
    const nextCursor = hasMore && lastRow
      ? `${lastRow.createdAt.toISOString()}|${lastRow.id}`
      : null;

    return { ok: true, data: { pinned, posts, nextCursor } };
  } catch {
    return { ok: false, error: AUTO_ERR };
  }
}

// ── getSidebarFeed (хажуу багана: магтаал/автомат/санал) ──────

const SIDEBAR_LIMIT = 10;

export async function getSidebarFeed(): Promise<ActionResult<SidebarFeed>> {
  try {
    await requireModule("feed");
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const moderate = await hasFeedModerate();

    const notDeleted = and(eq(feedPosts.organizationId, orgId), isNull(feedPosts.deletedAt))!;
    const order      = [desc(feedPosts.createdAt), desc(feedPosts.id)];

    // Авто постын хугацааны шүүлт (event_date NULL бол created_at-аар fallback):
    //  birthday/anniversary → зөвхөн тухайн өдөр; бусад → сүүлийн 7 хоног.
    const autoWindow = sql`(
      CASE
        WHEN ${feedPosts.autoType} IN ('birthday','anniversary')
          THEN COALESCE(${feedPosts.eventDate}, ${feedPosts.createdAt}::date) = CURRENT_DATE
        ELSE COALESCE(${feedPosts.eventDate}, ${feedPosts.createdAt}::date) >= CURRENT_DATE - 7
      END
    )`;

    const [kudosRows, autoRows, pollRows] = await Promise.all([
      fetchFeedRows(and(notDeleted, eq(feedPosts.type, "kudos"))!, order, SIDEBAR_LIMIT),
      fetchFeedRows(and(notDeleted, eq(feedPosts.type, "auto"), autoWindow)!, order, SIDEBAR_LIMIT),
      fetchFeedRows(and(notDeleted, eq(feedPosts.type, "poll"))!, order, SIDEBAR_LIMIT),
    ]);

    const hydrated = await hydratePosts(
      [...kudosRows, ...autoRows, ...pollRows],
      orgId,
      session.user.id,
      moderate,
    );
    const byId = new Map(hydrated.map((p) => [p.id, p]));

    return {
      ok: true,
      data: {
        kudos: kudosRows.map((r) => byId.get(r.id)).filter(Boolean) as FeedPostRow[],
        auto:  autoRows.map((r) => byId.get(r.id)).filter(Boolean) as FeedPostRow[],
        polls: pollRows.map((r) => byId.get(r.id)).filter(Boolean) as FeedPostRow[],
      },
    };
  } catch {
    return { ok: false, error: AUTO_ERR };
  }
}

// ── assemblePollData ──────────────────────────────────────────

async function assemblePollData(
  postIds:  string[],
  orgId:    string,
  myUserId: string,
): Promise<Map<string, PollData>> {
  const pollMeta = await db
    .select({
      id:             feedPolls.id,
      postId:         feedPolls.postId,
      question:       feedPolls.question,
      isAnonymous:    feedPolls.isAnonymous,
      multipleChoice: feedPolls.multipleChoice,
      closesAt:       feedPolls.closesAt,
    })
    .from(feedPolls)
    .where(and(inArray(feedPolls.postId, postIds), eq(feedPolls.organizationId, orgId)));

  if (pollMeta.length === 0) return new Map();

  const pollIds = pollMeta.map((p) => p.id);

  const voterNames = alias(users, "voter_names");

  const [optionRows, voteRows] = await Promise.all([
    db
      .select({
        id:        feedPollOptions.id,
        pollId:    feedPollOptions.pollId,
        text:      feedPollOptions.text,
        sortOrder: feedPollOptions.sortOrder,
      })
      .from(feedPollOptions)
      .where(inArray(feedPollOptions.pollId, pollIds))
      .orderBy(feedPollOptions.sortOrder),

    db
      .select({
        pollId:    feedPollVotes.pollId,
        optionId:  feedPollVotes.optionId,
        userId:    feedPollVotes.userId,
        lastName:  voterNames.lastName,
        firstName: voterNames.firstName,
      })
      .from(feedPollVotes)
      .leftJoin(voterNames, eq(feedPollVotes.userId, voterNames.id))
      .where(inArray(feedPollVotes.pollId, pollIds)),
  ]);

  // Build vote maps
  const votesByOption = new Map<string, { userId: string; lastName: string | null; firstName: string | null }[]>();
  for (const v of voteRows) {
    if (!votesByOption.has(v.optionId)) votesByOption.set(v.optionId, []);
    votesByOption.get(v.optionId)!.push({ userId: v.userId, lastName: v.lastName, firstName: v.firstName });
  }

  // My votes: set of optionIds per poll
  const myVotesByPoll = new Map<string, Set<string>>();
  for (const v of voteRows) {
    if (v.userId === myUserId) {
      if (!myVotesByPoll.has(v.pollId)) myVotesByPoll.set(v.pollId, new Set());
      myVotesByPoll.get(v.pollId)!.add(v.optionId);
    }
  }

  // Options by poll
  const optionsByPoll = new Map<string, typeof optionRows>();
  for (const o of optionRows) {
    if (!optionsByPoll.has(o.pollId)) optionsByPoll.set(o.pollId, []);
    optionsByPoll.get(o.pollId)!.push(o);
  }

  const now = new Date();
  const result = new Map<string, PollData>();

  for (const poll of pollMeta) {
    const isClosed = poll.closesAt !== null && poll.closesAt <= now;
    const opts     = optionsByPoll.get(poll.id) ?? [];
    const myVotes  = myVotesByPoll.get(poll.id) ?? new Set<string>();

    let totalVotes = 0;
    const options: PollOption[] = opts.map((o) => {
      const voters = votesByOption.get(o.id) ?? [];
      totalVotes += voters.length;
      return {
        id:        o.id,
        text:      o.text,
        sortOrder: o.sortOrder,
        voteCount: voters.length,
        voters:    poll.isAnonymous
          ? []
          : voters.slice(0, 20).map((v) => ({
              userId:      v.userId,
              displayName: formatShortName(v.lastName, v.firstName),
            })),
      };
    });

    result.set(poll.postId, {
      id:              poll.id,
      question:        poll.question,
      isAnonymous:     poll.isAnonymous,
      multipleChoice:  poll.multipleChoice,
      closesAt:        poll.closesAt,
      isClosed,
      options,
      myVoteOptionIds: [...myVotes],
      totalVotes,
    });
  }

  return result;
}

// ── deletePost ────────────────────────────────────────────────

export async function deletePost(id: string): Promise<ActionResult> {
  try {
    await requireModule("feed");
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

    // Auto posts (authorId=null) — moderator only
    const isAuthor = post.authorId !== null && post.authorId === session.user.id;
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

// ── pinFeedPost / unpinFeedPost (feed:moderate) ───────────────

const MAX_PINNED = 3;

export async function pinFeedPost(id: string): Promise<ActionResult> {
  try {
    await requireModule("feed");
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const moderate = await hasFeedModerate();
    if (!moderate) return { ok: false, error: "Хандах эрхгүй." };

    // Атомик: org-scoped advisory lock-оор пин үйлдлийг цувааруулж, "дээд тал 3"-ын
    // count→update хоорондын race (TOCTOU)-ийг арилгана. READ COMMITTED дор нөхцөлт
    // count дангаараа мөр түгжихгүй тул түгжээ зайлшгүй.
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${orgId}))`);

      const [post] = await tx
        .select({ type: feedPosts.type, isPinned: feedPosts.isPinned, organizationId: feedPosts.organizationId })
        .from(feedPosts)
        .where(and(eq(feedPosts.id, id), isNull(feedPosts.deletedAt)))
        .limit(1);

      if (!post || post.organizationId !== orgId) return { ok: false, error: "Пост олдсонгүй." } as const;
      if (post.type !== "post") return { ok: false, error: "Зөвхөн энгийн пост пиндэх боломжтой." } as const;
      if (post.isPinned) return { ok: true, pinned: false } as const;

      const [{ cnt }] = await tx
        .select({ cnt: sql<number>`cast(count(*) as integer)` })
        .from(feedPosts)
        .where(
          and(
            eq(feedPosts.organizationId, orgId),
            eq(feedPosts.isPinned, true),
            isNull(feedPosts.deletedAt),
          )
        );

      if (cnt >= MAX_PINNED) {
        return { ok: false, error: `Дээд тал ${MAX_PINNED} пин пост барих боломжтой.` } as const;
      }

      await tx
        .update(feedPosts)
        .set({ isPinned: true, pinnedAt: new Date(), updatedAt: new Date() })
        .where(eq(feedPosts.id, id));

      return { ok: true, pinned: true } as const;
    });

    if (!outcome.ok) return { ok: false, error: outcome.error };

    if (outcome.pinned) {
      void writeAuditLog({
        organizationId: orgId,
        actorUserId:    session.user.id,
        action:         "feed_post.pinned",
        targetType:     "feed_post",
        targetId:       id,
        summary:        "Пост мэдээллийн урсгалд бэхлэгдлээ.",
      });
      revalidatePath("/feed");
    }

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Пост бэхлэхэд алдаа гарлаа." };
  }
}

export async function unpinFeedPost(id: string): Promise<ActionResult> {
  try {
    await requireModule("feed");
    const session  = await requireSession();
    const orgId    = await getSessionOrgId();
    const moderate = await hasFeedModerate();
    if (!moderate) return { ok: false, error: "Хандах эрхгүй." };

    const [post] = await db
      .select({ organizationId: feedPosts.organizationId })
      .from(feedPosts)
      .where(and(eq(feedPosts.id, id), isNull(feedPosts.deletedAt)))
      .limit(1);

    if (!post || post.organizationId !== orgId) return { ok: false, error: "Пост олдсонгүй." };

    await db
      .update(feedPosts)
      .set({ isPinned: false, pinnedAt: null, updatedAt: new Date() })
      .where(eq(feedPosts.id, id));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      action:         "feed_post.unpinned",
      targetType:     "feed_post",
      targetId:       id,
      summary:        "Постын бэхэлгээ цуцлагдлаа.",
    });

    revalidatePath("/feed");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Бэхэлгээ цуцлахад алдаа гарлаа." };
  }
}

// ── toggleReaction ────────────────────────────────────────────

export async function toggleReaction(
  postId: string,
  emoji:  string,
): Promise<ActionResult<{ reactions: FeedReactionSummary[] }>> {
  try {
    await requireModule("feed");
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
    await requireModule("feed");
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

    // Notify post author only if there is one (not auto posts)
    if (post.authorId && post.authorId !== session.user.id) {
      void notify({
        organizationId: orgId,
        userId:         post.authorId,
        actorId:        session.user.id,
        type:           "feed_comment",
        title:          "Таны постонд сэтгэгдэл ирлээ",
        body:           (actorLabel) => `${actorLabel} сэтгэгдэл бичлээ.`,
        link:           "/feed",
      });
    }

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

const COMMENTS_PAGE = 50;

/**
 * FEED-003: хамгийн шинэ 50 сэтгэгдэл (хуучнаас шинэ рүү эрэмбэлж буцаана); `before` (ISO) өгвөл
 * түүнээс өмнөх 50. `hasMore` — цааш хуучин сэтгэгдэл байгаа эсэх.
 */
export async function getComments(postId: string, before?: string): Promise<ActionResult<{ comments: CommentRow[]; hasMore: boolean }>> {
  try {
    const beforeDate = before ? new Date(before) : null;
    if (beforeDate && Number.isNaN(beforeDate.getTime())) return { ok: false, error: "Буруу өгөгдөл." };
    await requireModule("feed");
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
          ...(beforeDate ? [lt(feedComments.createdAt, beforeDate)] : []),
        )
      )
      .orderBy(desc(feedComments.createdAt), desc(feedComments.id))
      .limit(COMMENTS_PAGE + 1);

    const hasMore = rows.length > COMMENTS_PAGE;
    const page = rows.slice(0, COMMENTS_PAGE).reverse();
    return {
      ok: true,
      data: { hasMore, comments: page.map((c) => ({
        id:        c.id,
        content:   c.content,
        createdAt: c.createdAt,
        author: {
          id:          c.authorId,
          displayName: formatShortName(c.authorLastName, c.authorFirstName),
          avatarUrl:   c.authorAvatarUrl,
        },
        canDelete: c.authorId === session.user.id || moderate,
      })) },
    };
  } catch {
    return { ok: false, error: "Сэтгэгдэл ачаалахад алдаа гарлаа." };
  }
}

// ── deleteComment ─────────────────────────────────────────────

export async function deleteComment(id: string): Promise<ActionResult> {
  try {
    await requireModule("feed");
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
