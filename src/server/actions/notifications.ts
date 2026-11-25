"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc, count } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { notifications } from "@/db/schema";
import { requireSession, getSessionOrgId, allowWhileGated } from "@/lib/rbac";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";

export type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: Date;
};

// ── Read ──────────────────────────────────────────────────────

export async function getMyNotifications(limit = 50, offset = 0): Promise<NotificationRow[]> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  // Client-callable: clamp what reaches the query.
  const take = Math.min(Math.max(Math.trunc(Number(limit)) || 50, 1), 100);
  const skip = Math.max(Math.trunc(Number(offset)) || 0, 0);

  return withOrg(orgId, (tx) => tx
    .select({
      id:        notifications.id,
      type:      notifications.type,
      title:     notifications.title,
      body:      notifications.body,
      link:      notifications.link,
      isRead:    notifications.isRead,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, session.user.id),
        eq(notifications.organizationId, orgId)
      )
    )
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .offset(skip)
    .limit(take));
}

/** Total notifications of the current user (for the /notifications pager). */
export async function getMyNotificationCount(): Promise<number> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, session.user.id), eq(notifications.organizationId, orgId))));
  return row?.n ?? 0;
}

export async function getUnreadCount(): Promise<number> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  // NOTIF-001: COUNT in the DB instead of fetching every unread row (polled every 60 s).
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ n: count() })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, session.user.id),
        eq(notifications.organizationId, orgId),
        eq(notifications.isRead, false)
      )
    ));

  return row?.n ?? 0;
}

// ── Mutations ─────────────────────────────────────────────────

export async function markAsRead(id: string): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    const found = await withOrg(orgId, async (tx) => {
      const [row] = await tx
        .select({ userId: notifications.userId })
        .from(notifications)
        .where(eq(notifications.id, id))
        .limit(1);

      if (!row || row.userId !== session.user.id) return false;

      await tx
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.id, id));
      return true;
    });

    if (!found) {
      return { ok: false, error: "Мэдэгдэл олдсонгүй." };
    }

    revalidatePath("/notifications");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("notifications#markAsRead", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function markAllAsRead(): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    await withOrg(orgId, (tx) => tx
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.userId, session.user.id),
          eq(notifications.organizationId, orgId),
          eq(notifications.isRead, false)
        )
      ));

    revalidatePath("/notifications");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("notifications#markAllAsRead", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
