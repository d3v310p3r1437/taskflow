import webpush from "web-push";
import { and, count, eq, gt, inArray } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { notifications, pushPreferences, pushSubscriptions, sessions } from "@/db/schema";
import { log } from "@/lib/log";
import { categoryOf, DEFAULT_PUSH_PREFERENCES, isPushEndpoint, isQuiet, type PushCategory } from "./rules";

/** Read at run time (.env.production), not at build time. All three set = the feature is on. */
export function pushConfig() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export interface PushMessage {
  organizationId: string;
  userIds: string[];
  /** The notification type; decides the category a person can switch off. */
  type: string;
  /** The ONLY text that leaves the server: it is readable on a locked screen, so never names, chat text or health data. */
  title: string;
  link?: string | null;
}

type Target = { endpoint: string; keys: { p256dh: string; auth: string } };
type Deliver = (target: Target, payload: string) => Promise<void>;
const deliverWith = (vapidDetails: NonNullable<ReturnType<typeof pushConfig>>): Deliver => async (target, payload) => {
  await webpush.sendNotification(target, payload, { vapidDetails, TTL: 24 * 3600, timeout: 10_000 });
};
const PARALLEL = 10;

/** Sends to every signed-in browser of these people that wants this kind of message. Never throws. */
export async function sendPush(m: PushMessage, opts: { now?: Date; deliver?: Deliver; ignoreQuiet?: boolean } = {}): Promise<number> {
  const config = pushConfig();
  const deliver = opts.deliver ?? (config && deliverWith(config));
  if (!deliver || m.userIds.length === 0) return 0;
  const now = opts.now ?? new Date();
  try {
    const { rows, unread } = await withOrg(m.organizationId, async (tx) => {
      const rows = await tx.select({
        id: pushSubscriptions.id, userId: pushSubscriptions.userId, endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth,
        prefs: { muted: pushPreferences.muted, quietFrom: pushPreferences.quietFrom, quietTo: pushPreferences.quietTo },
      }).from(pushSubscriptions)
        .innerJoin(sessions, and(eq(sessions.id, pushSubscriptions.sessionId), gt(sessions.expiresAt, now)))
        .leftJoin(pushPreferences, eq(pushPreferences.userId, pushSubscriptions.userId))
        .where(inArray(pushSubscriptions.userId, m.userIds));
      if (rows.length === 0) return { rows, unread: new Map<string, number>() };
      const counts = await tx.select({ userId: notifications.userId, n: count() }).from(notifications)
        .where(and(inArray(notifications.userId, [...new Set(rows.map((r) => r.userId))]), eq(notifications.isRead, false))).groupBy(notifications.userId);
      return { rows, unread: new Map(counts.map((c) => [c.userId, c.n])) };
    });

    const category = categoryOf(m.type);
    const wanted = rows.filter(({ prefs, endpoint }) => {
      const p = prefs?.muted ? prefs : DEFAULT_PUSH_PREFERENCES;
      return isPushEndpoint(endpoint) && !(p.muted as string[]).includes(category satisfies PushCategory) && (opts.ignoreQuiet || !isQuiet(p, now));
    });
    const gone: string[] = [];
    let sent = 0;
    for (let i = 0; i < wanted.length; i += PARALLEL) {
      await Promise.all(wanted.slice(i, i + PARALLEL).map(async (r) => {
        const payload = JSON.stringify({ title: m.title, link: m.link ?? "/notifications", unread: unread.get(r.userId) ?? 0 });
        try {
          await deliver({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload);
          sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(r.id); // uninstalled or permission withdrawn
          else log.warn("push_failed", { host: new URL(r.endpoint).hostname, status: status ?? null }); // the endpoint itself is a secret
        }
      }));
    }
    if (gone.length > 0) await withOrg(m.organizationId, (tx) => tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone)));
    return sent;
  } catch (err) {
    log.error("push_failed", { type: m.type, organizationId: m.organizationId }, err);
    return 0;
  }
}

/** Chat: at most one message a minute per person and conversation, so a lively chat does not keep buzzing. */
const CHAT_GAP_MS = 60_000;
const g = globalThis as typeof globalThis & { _chatPush?: Map<string, number> };
const lastChat = (g._chatPush ??= new Map());
export function chatPushDue(userId: string, conversationId: string, now = Date.now()): boolean {
  const key = `${userId}:${conversationId}`;
  if (now - (lastChat.get(key) ?? 0) < CHAT_GAP_MS) return false;
  if (lastChat.size > 5_000) for (const [k, t] of lastChat) if (now - t >= CHAT_GAP_MS) lastChat.delete(k);
  lastChat.set(key, now);
  return true;
}
