import { db } from "@/db";
import { notifications } from "@/db/schema";

export interface NotifyParams {
  organizationId: string;
  userId: string;
  /** The user performing the action — notification is skipped if they equal userId. */
  actorId: string;
  type: "task_assigned" | "task_progress_reported" | "task_status_changed" | "task_awaiting_evaluation" | "fulfillment_submitted" | "fulfillment_approved" | "fulfillment_rejected" | "evaluation_received";
  title: string;
  body: string;
  link?: string;
}

/** Send a notification. Fire-and-forget — failures are swallowed so the parent action is never interrupted. */
export async function notify(params: NotifyParams): Promise<void> {
  if (params.userId === params.actorId) return;
  try {
    await db.insert(notifications).values({
      organizationId: params.organizationId,
      userId:         params.userId,
      type:           params.type,
      title:          params.title,
      body:           params.body,
      link:           params.link ?? null,
    });
  } catch {
    // Notification failures must not surface to the user
  }
}
