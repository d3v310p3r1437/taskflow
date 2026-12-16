import { and, eq, sql } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { auditLogs } from "@/db/schema/audit";
import { wordsearchPuzzles } from "@/db/schema/wordsearch";
import { COLLECT_REMIND_COOLDOWN_MIN } from "./collect";

const ACTION = "wordsearch.collect_reminded";

type Tx = Parameters<Parameters<typeof withOrg>[1]>[0];

/** Per person: when they were last reminded for this puzzle (rows since `since` — bounded on the
 *  (organization_id, created_at) index). Each reminder's audit row lists its recipients in
 *  metadata.userIds — that row is the cooldown marker. */
async function lastByUser(tx: Tx, orgId: string, puzzleId: string, since: Date | "cooldown"): Promise<Map<string, Date>> {
  const from = since === "cooldown"
    ? sql`now() - make_interval(mins => ${COLLECT_REMIND_COOLDOWN_MIN})`
    : sql`${since.toISOString()}::timestamptz`;
  const rows = (await tx.execute(sql`
    select u.uid as "userId", max(a.created_at) as "at"
    from ${auditLogs} a
    cross join lateral jsonb_array_elements_text(coalesce(a.metadata -> 'userIds', '[]'::jsonb)) as u(uid)
    where a.organization_id = ${orgId} and a.created_at >= ${from}
      and a.action = ${ACTION} and a.target_id = ${puzzleId}
    group by u.uid`)) as unknown as { userId: string; at: string | Date }[];
  return new Map(rows.map((r) => [r.userId, new Date(r.at)]));
}

/** For display: reminders since the puzzle was created. */
export async function collectRemindersByUser(orgId: string, puzzleId: string, since: Date): Promise<Map<string, Date>> {
  return withOrg(orgId, (tx) => lastByUser(tx, orgId, puzzleId, since));
}

/**
 * Claims reminder slots: under a per-puzzle advisory lock, re-checks that the puzzle still collects,
 * drops people reminded within the cooldown (`stillAllowed`) and writes the audit row listing the
 * rest, in one transaction — two clicks at once cannot remind the same person twice, and a failed
 * write throws (no reminder goes out without its marker).
 * Returns who may be notified now, or null when the puzzle is no longer collecting.
 */
export async function claimCollectReminder(params: {
  orgId: string; puzzleId: string; actorUserId: string; actorName: string | null; title: string;
  stillAllowed: (last: Map<string, Date>) => string[];
}): Promise<string[] | null> {
  const { orgId, puzzleId } = params;
  return withOrg(orgId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"ws-remind:" + puzzleId}))`);
    const [puzzle] = await tx.select({ status: wordsearchPuzzles.status }).from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .for("share");
    if (puzzle?.status !== "collecting") return null;
    const allowed = params.stillAllowed(await lastByUser(tx, orgId, puzzleId, "cooldown"));
    if (allowed.length === 0) return [];
    await tx.insert(auditLogs).values({
      organizationId: orgId, actorUserId: params.actorUserId, actorName: params.actorName, action: ACTION,
      targetType: "wordsearch", targetId: puzzleId, targetLabel: params.title,
      summary: `"${params.title}" үг олдогт үгээ илгээгээгүй ${allowed.length} хүнд сануулга илгээлээ`,
      metadata: { userIds: allowed },
      result: "success", ipAddress: null,
    });
    return allowed;
  });
}
