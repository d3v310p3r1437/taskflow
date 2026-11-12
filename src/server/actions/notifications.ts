"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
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

export async function getMyNotifications(limit = 50): Promise<NotificationRow[]> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  return db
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
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function getUnreadCount(): Promise<number> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, session.user.id),
        eq(notifications.organizationId, orgId),
        eq(notifications.isRead, false)
      )
    );

  return rows.length;
}

// ── Mutations ─────────────────────────────────────────────────

export async function markAsRead(id: string): Promise<ActionResult> {
  try {
    const session = await requireSession();

    const [row] = await db
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(eq(notifications.id, id))
      .limit(1);

    if (!row || row.userId !== session.user.id) {
      return { ok: false, error: "Мэдэгдэл олдсонгүй." };
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id));

    revalidatePath("/notifications");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("notifications#markAsRead", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function markAllAsRead(): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.userId, session.user.id),
          eq(notifications.organizationId, orgId),
          eq(notifications.isRead, false)
        )
      );

    revalidatePath("/notifications");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("notifications#markAllAsRead", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
