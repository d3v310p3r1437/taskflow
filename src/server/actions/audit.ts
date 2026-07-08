"use server";

import { desc, and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";

export type AuditLogRow = {
  id:          string;
  actorUserId: string | null;
  actorName:   string | null;
  action:      string;
  targetType:  string | null;
  targetId:    string | null;
  targetLabel: string | null;
  summary:     string | null;
  result:      string;
  createdAt:   Date;
};

export async function getAuditLogs(params?: {
  action?:     string;
  targetType?: string;
  from?:       string; // ISO date string
  to?:         string;
  limit?:      number;
  offset?:     number;
}): Promise<AuditLogRow[]> {
  const session    = await requirePermission("audit:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const limit  = Math.min(params?.limit  ?? 50, 200);
  const offset = params?.offset ?? 0;

  const conditions = [];
  if (orgId)              conditions.push(eq(auditLogs.organizationId, orgId));
  if (params?.action)     conditions.push(eq(auditLogs.action, params.action));
  if (params?.targetType) conditions.push(eq(auditLogs.targetType, params.targetType));
  if (params?.from)       conditions.push(gte(auditLogs.createdAt, new Date(params.from)));
  if (params?.to)         conditions.push(lte(auditLogs.createdAt, new Date(params.to)));

  const rows = await db
    .select({
      id:          auditLogs.id,
      actorUserId: auditLogs.actorUserId,
      actorName:   auditLogs.actorName,
      action:      auditLogs.action,
      targetType:  auditLogs.targetType,
      targetId:    auditLogs.targetId,
      targetLabel: auditLogs.targetLabel,
      summary:     auditLogs.summary,
      result:      auditLogs.result,
      createdAt:   auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .offset(offset);

  return rows;
}
