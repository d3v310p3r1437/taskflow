import { and, eq, gt, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { userDelegations } from "@/db/schema/delegations";
import { users } from "@/db/schema/users";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { ubToday } from "@/lib/utils/tz";
import { checkDelegationInput, windowsOverlap } from "./rules";

// Not a server action (no "use server" — never import from a client component): callers authorize first — createDelegation
// (self / hr:write) and leave approval.
/**
 * Validates and inserts one delegation (shared with leave approval). Caller has authorized.
 * Returns the new id or a Mongolian error.
 */
export async function insertDelegation(params: {
  orgId: string;
  actorId: string;
  delegatorId: string;
  delegateId: string;
  startsOn: string;
  endsOn: string;
  note?: string | null;
  source?: "manual" | "leave";
  leaveRequestId?: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; error: string; field?: string }> {
  const err = checkDelegationInput(params, ubToday());
  if (err) return { ok: false, error: err };

  const people = await db
    .select({ id: users.id, isActive: users.isActive })
    .from(users)
    .where(and(eq(users.organizationId, params.orgId), inArray(users.id, [params.delegatorId, params.delegateId])));
  const delegate = people.find((p) => p.id === params.delegateId);
  if (!people.some((p) => p.id === params.delegatorId)) return { ok: false, error: "Хэрэглэгч олдсонгүй." };
  if (!delegate || !delegate.isActive) return { ok: false, error: "Орлогч идэвхтэй ажилтан байх ёстой.", field: "delegateId" };

  // One substitute per person per day — check + insert under a per-delegator lock (no concurrent overlap)
  const OVERLAP = "Энэ хугацаанд орлогч аль хэдийн томилогдсон байна. Эхлээд түүнийг хүчингүй болгоно уу.";
  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"delegation:" + params.delegatorId}))`);
    const existing = await tx
      .select({ startsOn: userDelegations.startsOn, endsOn: userDelegations.endsOn })
      .from(userDelegations)
      .where(and(
        eq(userDelegations.organizationId, params.orgId),
        eq(userDelegations.delegatorId, params.delegatorId),
        isNull(userDelegations.revokedAt),
        gte(userDelegations.endsOn, params.startsOn),
      ));
    if (existing.some((e) => windowsOverlap(e, params))) return null;
    const [inserted] = await tx
      .insert(userDelegations)
      .values({
        organizationId: params.orgId,
        delegatorId: params.delegatorId,
        delegateId: params.delegateId,
        startsOn: params.startsOn,
        endsOn: params.endsOn,
        note: params.note ?? null,
        source: params.source ?? "manual",
        leaveRequestId: params.leaveRequestId ?? null,
        createdBy: params.actorId,
      })
      .returning({ id: userDelegations.id });
    return inserted;
  });
  if (!row) return { ok: false, error: OVERLAP, field: "startsOn" };

  void notify({
    organizationId: params.orgId,
    userId: params.delegateId,
    actorId: params.actorId,
    type: "delegation",
    title: "Та орлогчоор томилогдлоо",
    body: (actor) => `${actor} таныг ${params.startsOn} – ${params.endsOn} хугацаанд орлогчоор томиллоо.`,
    link: "/my-profile#delegation",
  });
  if (params.actorId !== params.delegatorId) {
    void notify({
      organizationId: params.orgId,
      userId: params.delegatorId,
      actorId: params.actorId,
      type: "delegation",
      title: "Танд орлогч томилогдлоо",
      body: (actor) => `${actor} танд ${params.startsOn} – ${params.endsOn} хугацаанд орлогч томиллоо.`,
      link: "/my-profile#delegation",
    });
  }
  void writeAuditLog({
    organizationId: params.orgId,
    actorUserId: params.actorId,
    actorName: null,
    action: "delegation.created",
    targetType: "user",
    targetId: params.delegatorId,
    targetLabel: null,
    summary: `Орлогч томилов: ${params.startsOn} – ${params.endsOn}`,
    metadata: { delegateId: params.delegateId, source: params.source ?? "manual", leaveRequestId: params.leaveRequestId ?? null },
  });
  return { ok: true, id: row.id };
}


/**
 * RM-04: a leave was cancelled (newEnd = null) or its last day moved (cut short, holiday recalc —
 * newEnd = the new last day): the delegations created for it follow — revoked, or ending that day.
 */
export async function endDelegationsForLeave(orgId: string, leaveRequestId: string, actorId: string, newEnd: string | null): Promise<void> {
  const base = and(
    eq(userDelegations.organizationId, orgId),
    eq(userDelegations.leaveRequestId, leaveRequestId),
    isNull(userDelegations.revokedAt),
  );
  if (newEnd === null) {
    await db.update(userDelegations).set({ revokedAt: new Date(), revokedBy: actorId }).where(base);
    return;
  }
  // Not started by the new last day → revoked; otherwise its end follows the leave
  await db.update(userDelegations).set({ revokedAt: new Date(), revokedBy: actorId })
    .where(and(base, gt(userDelegations.startsOn, newEnd)));
  await db.update(userDelegations).set({ endsOn: newEnd })
    .where(and(base, lte(userDelegations.startsOn, newEnd), ne(userDelegations.endsOn, newEnd)));
}
