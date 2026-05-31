import { db } from "@/db";
import { auditLogs } from "@/db/schema";

interface LogAuditParams {
  organizationId: string | null;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}

/** Write a single audit log row. Fire-and-forget safe — errors are swallowed
 *  so audit failures never break the parent action. */
export async function logAudit(params: LogAuditParams): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      organizationId: params.organizationId ?? null,
      userId:         params.userId,
      action:         params.action,
      entityType:     params.entityType,
      entityId:       params.entityId,
      metadata:       params.metadata ?? null,
      ipAddress:      null, // populated later when IP extraction is wired up
    });
  } catch {
    // Audit failures must not surface to the user
  }
}
