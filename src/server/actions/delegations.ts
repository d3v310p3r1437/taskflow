"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, gte, isNull, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import { userDelegations } from "@/db/schema/delegations";
import { users } from "@/db/schema/users";
import { requireSession, getSessionOrgId, getMyPermissions, AuthError } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { ubToday } from "@/lib/utils/tz";
import { formatShortName } from "@/lib/utils/format-short-name";
import { insertDelegation } from "@/lib/delegation/insert";
import { createDelegationSchema } from "@/lib/validators/delegations";
import { zodFieldErrors, type ActionResult } from "./types";

/**
 * RM-04 / Q-36: dated substitutes. The employee manages their own; `hr:write` manages anyone's in
 * the organization. Rows are never deleted — revoking sets revoked_at (history stays).
 */

export type DelegationRow = {
  id: string;
  delegatorId: string;
  delegatorName: string;
  delegateId: string;
  delegateName: string;
  startsOn: string;
  endsOn: string;
  source: string;
  note: string | null;
  revokedAt: Date | null;
  /** active today / upcoming / ended / revoked — computed for UB today */
  state: "active" | "upcoming" | "ended" | "revoked";
};

export type DelegationCandidate = { id: string; name: string };

function canManageOthers(perms: string[]): boolean {
  return perms.includes("*") || perms.includes("hr:write");
}

function stateOf(r: { startsOn: string; endsOn: string; revokedAt: Date | null }, today: string): DelegationRow["state"] {
  if (r.revokedAt) return "revoked";
  if (r.endsOn < today) return "ended";
  if (r.startsOn > today) return "upcoming";
  return "active";
}

async function loadRows(orgId: string, where: ReturnType<typeof and>): Promise<DelegationRow[]> {
  const delegator = alias(users, "delegator");
  const delegate = alias(users, "delegate");
  const today = ubToday();
  const rows = await db
    .select({
      id: userDelegations.id,
      delegatorId: userDelegations.delegatorId,
      delegatorLast: delegator.lastName,
      delegatorFirst: delegator.firstName,
      delegateId: userDelegations.delegateId,
      delegateLast: delegate.lastName,
      delegateFirst: delegate.firstName,
      startsOn: userDelegations.startsOn,
      endsOn: userDelegations.endsOn,
      source: userDelegations.source,
      note: userDelegations.note,
      revokedAt: userDelegations.revokedAt,
    })
    .from(userDelegations)
    .innerJoin(delegator, eq(delegator.id, userDelegations.delegatorId))
    .innerJoin(delegate, eq(delegate.id, userDelegations.delegateId))
    .where(and(eq(userDelegations.organizationId, orgId), where))
    .orderBy(desc(userDelegations.startsOn), desc(userDelegations.createdAt))
    .limit(100);
  return rows.map((r) => ({
    id: r.id,
    delegatorId: r.delegatorId,
    delegatorName: formatShortName(r.delegatorLast, r.delegatorFirst),
    delegateId: r.delegateId,
    delegateName: formatShortName(r.delegateLast, r.delegateFirst),
    startsOn: r.startsOn,
    endsOn: r.endsOn,
    source: r.source,
    note: r.note,
    revokedAt: r.revokedAt,
    state: stateOf(r, today),
  }));
}

/** The viewer's own: whom they appointed (as delegator) and whom they substitute (as delegate). */
export async function getMyDelegations(): Promise<{ mine: DelegationRow[]; actingFor: DelegationRow[] }> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  // Recent history only: ended more than 60 days ago drops off the list
  const since = ubToday(new Date(Date.now() - 60 * 86_400_000));
  const [mine, actingFor] = await Promise.all([
    loadRows(orgId, and(eq(userDelegations.delegatorId, session.user.id), gte(userDelegations.endsOn, since))),
    loadRows(orgId, and(
      eq(userDelegations.delegateId, session.user.id),
      isNull(userDelegations.revokedAt),
      gte(userDelegations.endsOn, ubToday()),
    )),
  ]);
  return { mine, actingFor };
}

/** HR view of one employee's substitutes (hr:write). */
export async function getUserDelegations(userId: string): Promise<ActionResult<DelegationRow[]>> {
  if (!z.string().uuid().safeParse(userId).success) return { ok: false, error: "Хэрэглэгч олдсонгүй." };
  await requireSession();
  if (!canManageOthers(await getMyPermissions())) return { ok: false, error: "Хандах эрхгүй." };
  const orgId = await getSessionOrgId();
  return { ok: true, data: await loadRows(orgId, or(eq(userDelegations.delegatorId, userId), eq(userDelegations.delegateId, userId))) };
}

/** Active employees of the org the delegator may pick (not the delegator). */
export async function getDelegationCandidates(delegatorId?: string): Promise<DelegationCandidate[]> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const forId = delegatorId ?? session.user.id;
  if (forId !== session.user.id && !canManageOthers(await getMyPermissions())) return [];
  const rows = await db
    .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
    .from(users)
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true), ne(users.id, forId)))
    .orderBy(asc(users.lastName), asc(users.firstName))
    .limit(1000);
  return rows.map((r) => ({ id: r.id, name: `${r.lastName} ${r.firstName}` }));
}

export async function createDelegation(raw: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = createDelegationSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Мэдээллээ шалгана уу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const delegatorId = parsed.data.delegatorId ?? session.user.id;
    if (delegatorId !== session.user.id && !canManageOthers(await getMyPermissions())) {
      return { ok: false, error: "Хандах эрхгүй." };
    }
    const res = await insertDelegation({ orgId, actorId: session.user.id, ...parsed.data, delegatorId });
    if (!res.ok) return { ok: false, error: res.error, fieldErrors: res.field ? { [res.field]: res.error } : undefined };
    revalidatePath("/my-profile");
    revalidatePath(`/hr/${delegatorId}`);
    return { ok: true, data: { id: res.id } };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message };
    return { ok: false, error: "Орлогч томилоход алдаа гарлаа." };
  }
}

/**
 * Revokes a delegation (delegator or hr:write). Not one that has already ended. Shared with leave
 * reject / cancel via `revokeDelegationsForLeave`.
 */
export async function revokeDelegation(id: string): Promise<ActionResult> {
  try {
    if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Орлогч олдсонгүй." };
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const [row] = await db
      .select({ delegatorId: userDelegations.delegatorId, delegateId: userDelegations.delegateId, endsOn: userDelegations.endsOn, revokedAt: userDelegations.revokedAt })
      .from(userDelegations)
      .where(and(eq(userDelegations.id, id), eq(userDelegations.organizationId, orgId)))
      .limit(1);
    if (!row) return { ok: false, error: "Орлогч олдсонгүй." };
    if (row.delegatorId !== session.user.id && !canManageOthers(await getMyPermissions())) {
      return { ok: false, error: "Хандах эрхгүй." };
    }
    if (row.revokedAt) return { ok: false, error: "Аль хэдийн хүчингүй болсон." };
    if (row.endsOn < ubToday()) return { ok: false, error: "Дууссан орлолтыг хүчингүй болгох шаардлагагүй." };

    const done = await db
      .update(userDelegations)
      .set({ revokedAt: new Date(), revokedBy: session.user.id })
      .where(and(eq(userDelegations.id, id), eq(userDelegations.organizationId, orgId), isNull(userDelegations.revokedAt)))
      .returning({ id: userDelegations.id });
    if (done.length === 0) return { ok: false, error: "Аль хэдийн хүчингүй болсон." };

    void notify({
      organizationId: orgId,
      userId: row.delegateId,
      actorId: session.user.id,
      type: "delegation",
      title: "Орлолт хүчингүй боллоо",
      body: (actor) => `${actor} таны орлогчийн томилгоог хүчингүй болголоо.`,
      link: "/my-profile#delegation",
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "delegation.revoked",
      targetType: "user",
      targetId: row.delegatorId,
      targetLabel: null,
      summary: "Орлогчийн томилгоог хүчингүй болгов",
      metadata: { delegationId: id, delegateId: row.delegateId },
    });
    revalidatePath("/my-profile");
    revalidatePath(`/hr/${row.delegatorId}`);
    return { ok: true, data: undefined };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message };
    return { ok: false, error: "Хүчингүй болгоход алдаа гарлаа." };
  }
}
