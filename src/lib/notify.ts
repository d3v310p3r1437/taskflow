import { db } from "@/db";
import { log } from "@/lib/log";
import { withOrg } from "@/db/with-org";
import { notifications, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { formatActorLabel, shouldSkipSelfNotify } from "@/lib/notifications/actor-label";
import { chatEmitter } from "@/lib/chat-emitter";
import { sendPush } from "@/lib/push/send";

/**
 * Live signal after a notification row is written: every open tab of the recipients gets
 * `{ type: "notification", kind }` over the app-wide user stream (/api/chat/stream). It carries no
 * content — clients re-read what they may see (bell count, the /quiz board). In-memory, single
 * instance (same as the chat emitter); a missed signal only delays the update until the next load.
 */
function signalRecipients(userIds: Iterable<string>, kind: string) {
  try { chatEmitter.emitToUsers(userIds, { type: "notification", kind }); } catch { /* best effort */ }
}

export interface NotifyParams {
  organizationId: string;
  userId: string;
  /** The user performing the action — notification is skipped if they equal userId. */
  actorId: string;
  type: string;
  title: string;
  /** Static string (system notifications) or a function receiving the actor's display name. */
  body: string | ((actorLabel: string) => string);
  link?: string;
}

/** Send a notification. Fire-and-forget — failures are swallowed so the parent action is never interrupted. */
export async function notify(params: NotifyParams): Promise<void> {
  if (shouldSkipSelfNotify(params.userId, params.actorId)) return;
  try {
    let bodyText: string;
    if (typeof params.body === "function") {
      const [actor] = await db
        .select({ lastName: users.lastName, firstName: users.firstName })
        .from(users)
        .where(eq(users.id, params.actorId))
        .limit(1);
      const actorLabel = formatActorLabel(actor);
      bodyText = params.body(actorLabel);
    } else {
      bodyText = params.body;
    }

    // RLS: the notification is written in the target organization's context.
    await withOrg(params.organizationId, (tx) =>
      tx.insert(notifications).values({
        organizationId: params.organizationId,
        userId:         params.userId,
        type:           params.type,
        title:          params.title,
        body:           bodyText,
        link:           params.link ?? null,
      }),
    );
    signalRecipients([params.userId], params.type);
    void sendPush({ ...params, userIds: [params.userId] }); // only the title and the link leave the server
  } catch (err) {
    // Notification failures must not surface to the user, but must not vanish either.
    log.error("notify_failed", { type: params.type, organizationId: params.organizationId }, err);
  }
}

export interface NotifyManyParams extends Omit<NotifyParams, "userId"> {
  userIds: Iterable<string>;
}

/**
 * NOTIF-003: the same actor notification to many users — one actor lookup and one insert
 * instead of N of each. Skips the actor and duplicates; same failure policy as `notify`.
 */
export async function notifyMany(params: NotifyManyParams): Promise<void> {
  const userIds = [...new Set(params.userIds)].filter((id) => !shouldSkipSelfNotify(id, params.actorId));
  if (userIds.length === 0) return;
  try {
    let bodyText: string;
    if (typeof params.body === "function") {
      const [actor] = await db
        .select({ lastName: users.lastName, firstName: users.firstName })
        .from(users)
        .where(eq(users.id, params.actorId))
        .limit(1);
      bodyText = params.body(formatActorLabel(actor));
    } else {
      bodyText = params.body;
    }
    await withOrg(params.organizationId, (tx) =>
      tx.insert(notifications).values(userIds.map((userId) => ({
        organizationId: params.organizationId,
        userId,
        type:  params.type,
        title: params.title,
        body:  bodyText,
        link:  params.link ?? null,
      }))),
    );
    signalRecipients(userIds, params.type);
    void sendPush({ ...params, userIds });
  } catch (err) {
    log.error("notify_failed", { type: params.type, organizationId: params.organizationId, recipients: userIds.length }, err);
  }
}

export interface NotifySystemParams {
  organizationId: string;
  userIds: string[];
  type: string;
  title: string;
  body: string;
  link?: string;
}

/**
 * System notification (no actor) to one or more users in a single insert — the Q-60 path for
 * jobs and sweeps. Same failure policy as `notify`: logged, never thrown.
 */
export async function notifySystem(params: NotifySystemParams): Promise<void> {
  const userIds = [...new Set(params.userIds)];
  if (userIds.length === 0) return;
  try {
    await withOrg(params.organizationId, (tx) =>
      tx.insert(notifications).values(userIds.map((userId) => ({
        organizationId: params.organizationId,
        userId,
        type:  params.type,
        title: params.title,
        body:  params.body,
        link:  params.link ?? null,
      }))),
    );
    signalRecipients(userIds, params.type);
    void sendPush({ ...params, userIds });
  } catch (err) {
    console.error("[notify] failed:", err);
  }
}
