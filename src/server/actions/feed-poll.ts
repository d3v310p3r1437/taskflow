"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  feedPosts, feedPolls, feedPollOptions, feedPollVotes, users,
} from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { formatShortName } from "@/lib/utils/format-short-name";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import type { FeedPostRow } from "./feed";
import { requireModule } from "@/lib/modules/state";

// ── createPoll ────────────────────────────────────────────────

const createPollSchema = z.object({
  question:       z.string().min(1, "Асуулт хоосон байж болохгүй.").max(500, "Асуулт хамгийн ихдээ 500 тэмдэгт байна."),
  options:        z
    .array(z.string().min(1, "Сонголт хоосон байж болохгүй.").max(200))
    .min(2, "Хамгийн багадаа 2 сонголт оруулна уу.")
    .max(10, "Хамгийн ихдээ 10 сонголт байна."),
  isAnonymous:    z.boolean(),
  multipleChoice: z.boolean(),
  closesAt:       z.string().datetime().optional().nullable(),
});

export async function createPoll(params: {
  question:       string;
  options:        string[];
  isAnonymous:    boolean;
  multipleChoice: boolean;
  closesAt?:      string | null;
}): Promise<ActionResult<FeedPostRow>> {
  try {
    await requireModule("feed");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = createPollSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const [authorRow] = await db
      .select({ lastName: users.lastName, firstName: users.firstName, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    const closesAt = parsed.data.closesAt ? new Date(parsed.data.closesAt) : null;

    const { post, poll, opts } = await db.transaction(async (tx) => {
      const [p] = await tx
        .insert(feedPosts)
        .values({
          organizationId: orgId,
          authorId:       session.user.id,
          content:        parsed.data.question,
          type:           "poll",
        })
        .returning({ id: feedPosts.id, createdAt: feedPosts.createdAt });

      const [pl] = await tx
        .insert(feedPolls)
        .values({
          postId:         p.id,
          organizationId: orgId,
          question:       parsed.data.question,
          isAnonymous:    parsed.data.isAnonymous,
          multipleChoice: parsed.data.multipleChoice,
          closesAt,
        })
        .returning({ id: feedPolls.id });

      const options = await tx.insert(feedPollOptions).values(
        parsed.data.options.map((text, i) => ({
          pollId:         pl.id,
          organizationId: orgId,
          text,
          sortOrder:      i,
        }))
      ).returning({ id: feedPollOptions.id, text: feedPollOptions.text, sortOrder: feedPollOptions.sortOrder });

      return { post: p, poll: pl, opts: options };
    });

    revalidatePath("/feed");

    const isClosed = closesAt !== null && closesAt <= new Date();

    return {
      ok: true,
      data: {
        id:           post.id,
        content:      parsed.data.question,
        type:         "poll",
        createdAt:    post.createdAt,
        isPinned:     false,
        author: {
          id:          session.user.id,
          displayName: authorRow ? formatShortName(authorRow.lastName, authorRow.firstName) : "?",
          avatarUrl:   authorRow?.avatarUrl ?? null,
          tierColor:   null,
          tierIcon:    null,
        },
        media:        [],
        reactions:    [],
        commentCount: 0,
        canDelete:    true,
        poll: {
          id:              poll.id,
          question:        parsed.data.question,
          isAnonymous:     parsed.data.isAnonymous,
          multipleChoice:  parsed.data.multipleChoice,
          closesAt,
          isClosed,
          options:         opts.map((opt) => ({
            id:        opt.id,
            text:      opt.text,
            sortOrder: opt.sortOrder,
            voteCount: 0,
            voters:    [],
          })),
          myVoteOptionIds: [],
          totalVotes:      0,
        },
      },
    };
  } catch {
    return { ok: false, error: "Санал асуулга үүсгэхэд алдаа гарлаа." };
  }
}

// ── votePoll ──────────────────────────────────────────────────

export async function votePoll(
  pollId:    string,
  optionIds: string[],
): Promise<ActionResult<{ myVoteOptionIds: string[] }>> {
  try {
    await requireModule("feed");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    // Validate poll exists + belongs to org + not closed
    const [poll] = await db
      .select({
        id:             feedPolls.id,
        multipleChoice: feedPolls.multipleChoice,
        closesAt:       feedPolls.closesAt,
        organizationId: feedPolls.organizationId,
      })
      .from(feedPolls)
      .where(eq(feedPolls.id, pollId))
      .limit(1);

    if (!poll || poll.organizationId !== orgId) {
      return { ok: false, error: "Санал асуулга олдсонгүй." };
    }

    const now = new Date();
    if (poll.closesAt && poll.closesAt <= now) {
      return { ok: false, error: "Санал өгөх хугацаа дууссан байна." };
    }

    if (!poll.multipleChoice && optionIds.length > 1) {
      return { ok: false, error: "Зөвхөн нэг сонголт зөвшөөрөгддөг." };
    }

    // Validate optionIds belong to this poll
    if (optionIds.length > 0) {
      const validOptions = await db
        .select({ id: feedPollOptions.id })
        .from(feedPollOptions)
        .where(
          and(
            inArray(feedPollOptions.id, optionIds),
            eq(feedPollOptions.pollId, pollId),
          )
        );

      if (validOptions.length !== optionIds.length) {
        return { ok: false, error: "Буруу сонголт." };
      }
    }

    // Replace existing votes (delete + insert)
    await db.transaction(async (tx) => {
      await tx
        .delete(feedPollVotes)
        .where(
          and(
            eq(feedPollVotes.pollId, pollId),
            eq(feedPollVotes.userId, session.user.id),
          )
        );

      if (optionIds.length > 0) {
        await tx.insert(feedPollVotes).values(
          optionIds.map((optionId) => ({
            pollId,
            optionId,
            organizationId: orgId,
            userId:         session.user.id,
          }))
        ).onConflictDoNothing();
      }
    });

    revalidatePath("/feed");
    return { ok: true, data: { myVoteOptionIds: optionIds } };
  } catch {
    return { ok: false, error: "Санал өгөхөд алдаа гарлаа." };
  }
}
