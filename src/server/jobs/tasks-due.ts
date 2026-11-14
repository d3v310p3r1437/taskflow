// Layout-time background checks. Deliberately NOT a "use server" module (SEC-001):
// callers pass the session user's own id/org from the server layout; clients cannot invoke these.
import { and, eq, gt, inArray, lt, lte } from "drizzle-orm";
import { db } from "@/db";
import { tasks } from "@/db/schema";
import { notify } from "@/lib/notify";
import { formatDueSoonRemaining } from "@/lib/tasks/rules";

/**
 * Creates "due soon" notifications for tasks due within 24h.
 * Called in layout alongside other parallel queries; errors are swallowed.
 */
export async function checkDueSoonNotifications(
  userId: string,
  orgId: string
): Promise<void> {
  try {
    const now  = new Date();
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const dueSoon = await db
      .select({ id: tasks.id, title: tasks.title, assignedBy: tasks.assignedBy, dueDate: tasks.dueDate })
      .from(tasks)
      .where(
        and(
          eq(tasks.assignedTo, userId),
          eq(tasks.organizationId, orgId),
          inArray(tasks.status, ["new", "in_progress", "returned"]),
          eq(tasks.dueWarningSent, false),
          lte(tasks.dueDate, soon),
          gt(tasks.dueDate, now),
        )
      );

    for (const task of dueSoon) {
      const timeStr = formatDueSoonRemaining(task.dueDate!, now);
      // TASK-007: claim the warning first (atomic), so parallel page loads send it once
      const [claimed] = await db
        .update(tasks)
        .set({ dueWarningSent: true })
        .where(and(eq(tasks.id, task.id), eq(tasks.dueWarningSent, false)))
        .returning({ id: tasks.id });
      if (!claimed) continue;
      void notify({
        organizationId: orgId,
        userId,
        actorId: task.assignedBy,
        type:    "task_due_soon",
        title:   "Хугацаа дөхж байна",
        body:    `"${task.title}" — ${timeStr} үлдлээ.`,
        link:    `/tasks/${task.id}`,
      });
    }
  } catch {
    // Never surface to caller
  }
}

export type OverdueTask = { id: string; title: string; dueDate: Date };

/** Returns active tasks that are past their due date. */
export async function getOverdueTasks(
  userId: string,
  orgId: string
): Promise<OverdueTask[]> {
  try {
    const rows = await db
      .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate })
      .from(tasks)
      .where(
        and(
          eq(tasks.assignedTo, userId),
          eq(tasks.organizationId, orgId),
          inArray(tasks.status, ["new", "in_progress", "returned"]),
          lt(tasks.dueDate, new Date()),
        )
      )
      .orderBy(tasks.dueDate);
    return rows.filter((r) => r.dueDate !== null) as OverdueTask[];
  } catch {
    return [];
  }
}
