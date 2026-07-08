import { db } from "@/db";
import { auditLogs } from "@/db/schema";

export interface WriteAuditLogParams {
  organizationId: string;
  actorUserId?: string | null;
  actorName?: string | null;
  action: string;
  targetType?: string;
  targetId?: string | null;
  targetLabel?: string | null;
  summary?: string;
  metadata?: Record<string, unknown>;
  result?: "success" | "failure";
}

/** Raw DB insert — all params explicit. Fire-and-forget safe.
 *  Use from auth hooks or any context without Next.js session. */
export async function writeAuditLog(params: WriteAuditLogParams): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      organizationId: params.organizationId,
      actorUserId:    params.actorUserId ?? null,
      actorName:      params.actorName ?? null,
      action:         params.action,
      targetType:     params.targetType ?? null,
      targetId:       params.targetId ?? null,
      targetLabel:    params.targetLabel ?? null,
      summary:        params.summary ?? null,
      metadata:       params.metadata ?? null,
      result:         params.result ?? "success",
      ipAddress:      null,
    });
  } catch {
    // Audit failures must not surface to the user
  }
}
