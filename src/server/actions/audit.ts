"use server";

import { desc, and, eq, gte, lte, ilike, or, sql } from "drizzle-orm";
import { withOrgOrSystem } from "@/db/with-org";
import { auditLogs } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";

function parseDay(s: string | undefined, end = false): Date | undefined {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(s + (end ? "T23:59:59.999" : "T00:00:00"));
  return isNaN(d.getTime()) ? undefined : d;
}

export type AuditLogRow = {
  id:          string;
  actorUserId: string | null;
  actorName:   string | null;
  action:      string;
  targetType:  string | null;
  targetId:    string | null;
  targetLabel: string | null;
  summary:     string | null;
  metadata:    Record<string, unknown> | null;
  result:      string;
  ipAddress:   string | null;
  createdAt:   Date;
};

export async function getAuditLogs(params?: {
  action?:     string;
  targetType?: string;
  actorId?:    string;
  result?:     string;
  search?:     string;
  from?:       string;
  to?:         string;
  limit?:      number;
  offset?:     number;
}): Promise<{ rows: AuditLogRow[]; total: number }> {
  const session    = await requirePermission("audit:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const limit  = Math.min(params?.limit  ?? 50, 200);
  const offset = params?.offset ?? 0;

  const conditions = [];
  if (orgId)              conditions.push(eq(auditLogs.organizationId, orgId));
  if (params?.action)     conditions.push(eq(auditLogs.action, params.action));
  if (params?.targetType) conditions.push(eq(auditLogs.targetType, params.targetType));
  if (params?.actorId)    conditions.push(eq(auditLogs.actorUserId, params.actorId));
  if (params?.result)     conditions.push(eq(auditLogs.result, params.result));
  const fromDate = parseDay(params?.from);
  const toDate   = parseDay(params?.to, true);
  if (fromDate) conditions.push(gte(auditLogs.createdAt, fromDate));
  if (toDate)   conditions.push(lte(auditLogs.createdAt, toDate));
  if (params?.search) {
    const pattern = `%${params.search}%`;
    conditions.push(
      or(
        ilike(auditLogs.actorName, pattern),
        ilike(auditLogs.summary, pattern),
      )!
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  // RLS: org context for org users; super-admin (orgId null) reads every org via dbSystem.
  const [rawRows, countResult] = await withOrgOrSystem(orgId, (c) => Promise.all([
    c
      .select({
        id:          auditLogs.id,
        actorUserId: auditLogs.actorUserId,
        actorName:   auditLogs.actorName,
        action:      auditLogs.action,
        targetType:  auditLogs.targetType,
        targetId:    auditLogs.targetId,
        targetLabel: auditLogs.targetLabel,
        summary:     auditLogs.summary,
        metadata:    auditLogs.metadata,
        result:      auditLogs.result,
        ipAddress:   auditLogs.ipAddress,
        createdAt:   auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(where)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
      .offset(offset),

    c
      .select({ count: sql<number>`count(*)::int` })
      .from(auditLogs)
      .where(where),
  ]));

  const rows: AuditLogRow[] = rawRows.map((r) => ({
    ...r,
    metadata: r.metadata as Record<string, unknown> | null,
  }));

  return { rows, total: countResult[0]?.count ?? 0 };
}

export async function getAuditFilterOptions(): Promise<{
  actors:  { id: string; name: string }[];
  actions: string[];
}> {
  const session    = await requirePermission("audit:read");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const orgCondition = orgId ? eq(auditLogs.organizationId, orgId) : undefined;

  // RLS: org context for org users; super-admin (orgId null) reads every org via dbSystem.
  const [actorRows, actionRows] = await withOrgOrSystem(orgId, (c) => Promise.all([
    c
      .selectDistinct({
        id:   auditLogs.actorUserId,
        name: auditLogs.actorName,
      })
      .from(auditLogs)
      .where(
        and(
          orgCondition,
          sql`${auditLogs.actorUserId} is not null`,
          sql`${auditLogs.actorName} is not null`,
        )
      )
      .orderBy(auditLogs.actorName),

    c
      .selectDistinct({ action: auditLogs.action })
      .from(auditLogs)
      .where(orgCondition)
      .orderBy(auditLogs.action),
  ]));

  return {
    actors:  actorRows.filter((r) => r.id && r.name).map((r) => ({ id: r.id!, name: r.name! })),
    actions: actionRows.map((r) => r.action),
  };
}
