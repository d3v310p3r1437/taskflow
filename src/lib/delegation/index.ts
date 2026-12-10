/**
 * RM-04: active substitutes from the DB. Runs on the routed `db` (RLS: the request's org only).
 * `getActingFor` is cached per request — every task/request permission check may call it.
 */
import { cache } from "react";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { userDelegations } from "@/db/schema/delegations";
import { ubToday } from "@/lib/utils/tz";
import { log } from "@/lib/log";
import { notifyMany, type NotifyParams } from "@/lib/notify";

/** Delegator ids the user substitutes for today (UB). */
export const getActingFor = cache(async (userId: string): Promise<string[]> => {
  const today = ubToday();
  const rows = await db
    .selectDistinct({ id: userDelegations.delegatorId })
    .from(userDelegations)
    .where(and(
      eq(userDelegations.delegateId, userId),
      isNull(userDelegations.revokedAt),
      lte(userDelegations.startsOn, today),
      gte(userDelegations.endsOn, today),
    ));
  return rows.map((r) => r.id);
});

/** Active substitutes of the given users today: delegatorId → delegateIds. */
export async function getActiveDelegates(userIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (userIds.length === 0) return out;
  const today = ubToday();
  const rows = await db
    .select({ delegatorId: userDelegations.delegatorId, delegateId: userDelegations.delegateId })
    .from(userDelegations)
    .where(and(
      inArray(userDelegations.delegatorId, [...userIds]),
      isNull(userDelegations.revokedAt),
      lte(userDelegations.startsOn, today),
      gte(userDelegations.endsOn, today),
    ));
  for (const r of rows) out.set(r.delegatorId, [...(out.get(r.delegatorId) ?? []), r.delegateId]);
  return out;
}

/** Recipients + their active substitutes (deduplicated) — RM-04 "both see it" notifications. */
export async function withActiveDelegates(userIds: readonly string[]): Promise<string[]> {
  const map = await getActiveDelegates(userIds);
  return [...new Set([...userIds, ...[...map.values()].flat()])];
}

/**
 * RM-04 «both see it»: notify the owner and their active substitute(s) — fire-and-forget like `notify`
 * (`void notifyWithDelegates(...)`); a delegation lookup failure must not surface either.
 */
export async function notifyWithDelegates(params: NotifyParams): Promise<void> {
  try {
    const userIds = await withActiveDelegates([params.userId]);
    await notifyMany({ ...params, userIds });
  } catch (err) {
    log.error("notify_delegates_failed", { type: params.type, organizationId: params.organizationId }, err);
  }
}
