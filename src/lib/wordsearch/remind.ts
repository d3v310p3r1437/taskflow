import { and, eq, sql } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { auditLogs } from "@/db/schema/audit";
import { COLLECT_REMIND_COOLDOWN_MIN } from "./collect";

const ACTION = "wordsearch.collect_reminded";

/** When a collect reminder was last sent for this puzzle (its audit row doubles as the cooldown marker). */
export async function lastCollectReminder(orgId: string, puzzleId: string): Promise<Date | null> {
  const [row] = await withOrg(orgId, (tx) => tx.select({ at: sql<Date | null>`max(${auditLogs.createdAt})` }).from(auditLogs)
    .where(and(eq(auditLogs.organizationId, orgId), eq(auditLogs.action, ACTION), eq(auditLogs.targetId, puzzleId))));
  return row?.at ? new Date(row.at) : null;
}

/**
 * Claims the reminder slot: under a per-puzzle advisory lock, checks the cooldown and writes the audit
 * row in the same transaction — two clicks at once cannot both pass, and a failed write throws
 * (so no reminder goes out without its marker).
 */
export async function claimCollectReminder(params: {
  orgId: string; puzzleId: string; actorUserId: string; actorName: string | null; title: string; count: number;
}): Promise<boolean> {
  const { orgId, puzzleId } = params;
  return withOrg(orgId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"ws-remind:" + puzzleId}))`);
    const [row] = await tx.select({ at: sql<Date | null>`max(${auditLogs.createdAt})` }).from(auditLogs)
      .where(and(eq(auditLogs.organizationId, orgId), eq(auditLogs.action, ACTION), eq(auditLogs.targetId, puzzleId)));
    if (row?.at && Date.now() - new Date(row.at).getTime() < COLLECT_REMIND_COOLDOWN_MIN * 60_000) return false;
    await tx.insert(auditLogs).values({
      organizationId: orgId, actorUserId: params.actorUserId, actorName: params.actorName, action: ACTION,
      targetType: "wordsearch", targetId: puzzleId, targetLabel: params.title,
      summary: `"${params.title}" үг олдогт үг илгээгээгүй ${params.count} хүнд сануулга илгээлээ`,
      result: "success", ipAddress: null,
    });
    return true;
  });
}
