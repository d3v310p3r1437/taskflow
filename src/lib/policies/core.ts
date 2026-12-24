/**
 * MP-18 policies — cores shared by the server actions, pages and DB tests. Not "use server".
 * Callers authenticate, check the module and the managing permission.
 */
import { and, desc, eq, inArray, isNull, max, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { auditLogs } from "@/db/schema/audit";
import { policies, policyAcks, policyTargets, policyVersions, type PolicyStatus } from "@/db/schema/policies";
import { uploads } from "@/db/schema/uploads";
import { orgUnits, positions, userOrgUnits, users } from "@/db/schema";
import { usersOnLeave } from "@/lib/leave/on-leave";
import { attachUploads } from "@/lib/storage/registry";
import { parseOwnedUploadUrl, sanitizeDisplayName, UPLOAD_PRESETS } from "@/lib/storage";
import { ubDateOf, ubDateTimeOf, ubToday } from "@/lib/utils/tz";
import type { PolicyInfo, PolicyVersionInput } from "@/lib/validators/policies";
import { ackState, currentVersion, needsAck, upcomingVersion, type AckResult, type AckStatus, type VersionFact } from "./ack-state";
import { appliesSince, type PersonFact, type TargetFact, type UnitParents } from "./audience";
import type { PolicyAccess } from "./scope";

export const POLICY_ERRORS = {
  notFound: "Журам олдсонгүй.",
  archived: "Архивласан журмыг өөрчлөх боломжгүй.",
  duplicateCode: "Ийм кодтой журам бүртгэлтэй байна.",
  badTarget: "Сонгосон нэгж эсвэл албан тушаал олдсонгүй.",
  noTarget: "Хэнд хамаарахыг сонгоно уу.",
  badFile: "Файл буруу байна. Файлаа дахин хуулна уу.",
  noContent: "Журмын бичвэр эсвэл файл оруулна уу.",
  noDraft: "Нийтлэх ноорог хувилбар алга.",
  notActive: "Зөвхөн мөрдөж буй журамд хийх үйлдэл.",
  staleVersion: "Журмын шинэ хувилбар гарсан байна. Хуудсыг дахин ачаална уу.",
} as const;
export const REMIND_COOLDOWN_MIN = 10;
const REMIND_ACTION = "policy.reminded";

type Fail = { ok: false; error: string; field?: string };
type Done = { ok: true };
const fail = (error: string, field?: string): Fail => ({ ok: false, error, field });
const fullName = (u: { lastName: string | null; firstName: string | null }) => [u.lastName, u.firstName].filter(Boolean).join(" ");
const stamp = (d: Date | null) => (d ? ubDateTimeOf(d).slice(0, 16) : null);

// ── writing ───────────────────────────────────────────────────────────

async function lockPolicy(tx: OrgTx, orgId: string, id: string) {
  const [p] = await tx.select().from(policies).where(and(eq(policies.id, id), eq(policies.organizationId, orgId))).for("update").limit(1);
  return p ?? null;
}

/** Replace the audience; a target that stays keeps its created_at (the deadline of its people does not move). */
async function saveTargets(tx: OrgTx, orgId: string, policyId: string, d: PolicyInfo): Promise<Fail | null> {
  const unitIds = d.everyone ? [] : d.unitIds, positionIds = d.everyone ? [] : d.positionIds;
  if (unitIds.length > 0) {
    const ok = await tx.select({ id: orgUnits.id }).from(orgUnits).where(and(eq(orgUnits.organizationId, orgId), inArray(orgUnits.id, unitIds)));
    if (ok.length !== unitIds.length) return fail(POLICY_ERRORS.badTarget, "unitIds");
  }
  if (positionIds.length > 0) {
    const ok = await tx.select({ id: positions.id }).from(positions).where(and(eq(positions.organizationId, orgId), inArray(positions.id, positionIds)));
    if (ok.length !== positionIds.length) return fail(POLICY_ERRORS.badTarget, "positionIds");
  }
  type T = { targetType: string; orgUnitId: string | null; positionId: string | null; includeSubunits: boolean };
  const key = (t: T) => `${t.targetType}:${t.orgUnitId ?? t.positionId ?? ""}:${t.targetType === "unit" && t.includeSubunits}`;
  const want: T[] = d.everyone
    ? [{ targetType: "all", orgUnitId: null, positionId: null, includeSubunits: true }]
    : [
      ...unitIds.map((u) => ({ targetType: "unit", orgUnitId: u, positionId: null, includeSubunits: d.includeSubunits })),
      ...positionIds.map((p) => ({ targetType: "position", orgUnitId: null, positionId: p, includeSubunits: true })),
    ];
  const have = await tx.select().from(policyTargets).where(eq(policyTargets.policyId, policyId));
  const wanted = new Set(want.map(key)), existing = new Set(have.map(key));
  const gone = have.filter((t) => !wanted.has(key(t))).map((t) => t.id);
  const add = want.filter((t) => !existing.has(key(t)));
  if (gone.length > 0) await tx.delete(policyTargets).where(inArray(policyTargets.id, gone));
  if (add.length > 0) await tx.insert(policyTargets).values(add.map((t) => ({ organizationId: orgId, policyId, ...t })));
  return null;
}

const codeTaken = async (tx: OrgTx, orgId: string, code: string | undefined, selfId?: string) =>
  !!code && (await tx.select({ id: policies.id }).from(policies).where(and(eq(policies.organizationId, orgId), eq(policies.code, code))))
    .some((r) => r.id !== selfId);

/** Create or change the one unpublished version. */
async function saveDraft(tx: OrgTx, orgId: string, userId: string, policyId: string, d: PolicyVersionInput): Promise<Fail | null> {
  const [draft] = await tx.select().from(policyVersions).where(and(eq(policyVersions.policyId, policyId), isNull(policyVersions.publishedAt))).limit(1);
  let fileName: string | null = null;
  if (d.fileUrl) {
    const owned = parseOwnedUploadUrl(d.fileUrl, { module: "policies", orgId, allowedTypes: UPLOAD_PRESETS.policy });
    if (!owned) return fail(POLICY_ERRORS.badFile, "fileUrl");
    if (d.fileUrl !== draft?.fileUrl) {
      // Only the editor's own, not yet attached upload
      const [f] = await tx.select({ id: uploads.id }).from(uploads).where(and(
        eq(uploads.organizationId, orgId), eq(uploads.storageKey, owned.key), eq(uploads.uploaderId, userId), sql`${uploads.entityType} is null`));
      if (!f) return fail(POLICY_ERRORS.badFile, "fileUrl");
    }
    fileName = sanitizeDisplayName(d.fileName ?? `журам.${owned.ext}`);
  }
  const values = {
    body: d.body ?? null, fileUrl: d.fileUrl ?? null, fileName, changeNote: d.changeNote ?? null,
    effectiveDate: d.effectiveDate, requiresAck: d.requiresAck, updatedAt: new Date(),
  };
  let id = draft?.id;
  if (id) await tx.update(policyVersions).set(values).where(eq(policyVersions.id, id));
  else {
    const [{ last }] = await tx.select({ last: max(policyVersions.versionNo) }).from(policyVersions).where(eq(policyVersions.policyId, policyId));
    [{ id }] = await tx.insert(policyVersions).values({ organizationId: orgId, policyId, versionNo: (last ?? 0) + 1, ...values }).returning({ id: policyVersions.id });
  }
  if (d.fileUrl) await attachUploads(tx, orgId, { type: "policy_version", id: id! }, { urls: [d.fileUrl] });
  return null;
}

class Refused extends Error { constructor(readonly reason: Fail) { super(reason.error); } }
/** A refusal inside the transaction rolls everything back. */
async function guarded<T extends Done>(orgId: string, run: (tx: OrgTx) => Promise<T>): Promise<T | Fail> {
  try { return await withOrg(orgId, run); } catch (e) { if (e instanceof Refused) return e.reason; throw e; }
}
const orThrow = (f: Fail | null) => { if (f) throw new Refused(f); };

export const createPolicyCore = (i: { orgId: string; userId: string; data: PolicyInfo & PolicyVersionInput }) =>
  guarded(i.orgId, async (tx) => {
    const d = i.data;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"policy-code:" + i.orgId}))`);
    if (await codeTaken(tx, i.orgId, d.code)) throw new Refused(fail(POLICY_ERRORS.duplicateCode, "code"));
    const [p] = await tx.insert(policies).values({
      organizationId: i.orgId, title: d.title, code: d.code ?? null, category: d.category ?? null, ackDays: d.ackDays, createdBy: i.userId,
    }).returning({ id: policies.id });
    orThrow(await saveTargets(tx, i.orgId, p.id, d));
    orThrow(await saveDraft(tx, i.orgId, i.userId, p.id, d));
    return { ok: true as const, id: p.id };
  });

export const updatePolicyInfoCore = (i: { orgId: string; id: string; data: PolicyInfo }) =>
  guarded(i.orgId, async (tx) => {
    const d = i.data;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"policy-code:" + i.orgId}))`);
    const p = await lockPolicy(tx, i.orgId, i.id);
    if (!p) throw new Refused(fail(POLICY_ERRORS.notFound));
    if (p.status === "archived") throw new Refused(fail(POLICY_ERRORS.archived));
    if (p.status === "active" && !d.everyone && d.unitIds.length + d.positionIds.length === 0) throw new Refused(fail(POLICY_ERRORS.noTarget, "unitIds"));
    if (await codeTaken(tx, i.orgId, d.code, i.id)) throw new Refused(fail(POLICY_ERRORS.duplicateCode, "code"));
    await tx.update(policies).set({ title: d.title, code: d.code ?? null, category: d.category ?? null, ackDays: d.ackDays, updatedAt: new Date() }).where(eq(policies.id, i.id));
    orThrow(await saveTargets(tx, i.orgId, i.id, d));
    return { ok: true as const };
  });

export const saveVersionCore = (i: { orgId: string; userId: string; policyId: string; data: PolicyVersionInput }) =>
  guarded(i.orgId, async (tx) => {
    const p = await lockPolicy(tx, i.orgId, i.policyId);
    if (!p) throw new Refused(fail(POLICY_ERRORS.notFound));
    if (p.status === "archived") throw new Refused(fail(POLICY_ERRORS.archived));
    orThrow(await saveDraft(tx, i.orgId, i.userId, i.policyId, i.data));
    return { ok: true as const, title: p.title };
  });

/** Publish the draft version: from here on it never changes. */
export const publishPolicyCore = (i: { orgId: string; userId: string; id: string; now?: Date }) =>
  guarded(i.orgId, async (tx) => {
    const p = await lockPolicy(tx, i.orgId, i.id);
    if (!p) throw new Refused(fail(POLICY_ERRORS.notFound));
    if (p.status === "archived") throw new Refused(fail(POLICY_ERRORS.archived));
    const [draft] = await tx.select().from(policyVersions).where(and(eq(policyVersions.policyId, i.id), isNull(policyVersions.publishedAt))).limit(1);
    if (!draft) throw new Refused(fail(POLICY_ERRORS.noDraft));
    if (!draft.body && !draft.fileUrl) throw new Refused(fail(POLICY_ERRORS.noContent));
    const [target] = await tx.select({ id: policyTargets.id }).from(policyTargets).where(eq(policyTargets.policyId, i.id)).limit(1);
    if (!target) throw new Refused(fail(POLICY_ERRORS.noTarget));
    const now = i.now ?? new Date();
    await tx.update(policyVersions).set({ publishedAt: now, publishedBy: i.userId, updatedAt: now }).where(eq(policyVersions.id, draft.id));
    await tx.update(policies).set({ status: "active", updatedAt: now }).where(eq(policies.id, i.id));
    return { ok: true as const, title: p.title, versionNo: draft.versionNo, effectiveDate: draft.effectiveDate, requiresAck: draft.requiresAck, ackDays: p.ackDays };
  });

export const archivePolicyCore = (i: { orgId: string; id: string }) =>
  guarded(i.orgId, async (tx) => {
    const p = await lockPolicy(tx, i.orgId, i.id);
    if (!p) throw new Refused(fail(POLICY_ERRORS.notFound));
    if (p.status === "archived") throw new Refused(fail(POLICY_ERRORS.archived));
    await tx.update(policies).set({ status: "archived", archivedAt: new Date(), updatedAt: new Date() }).where(eq(policies.id, i.id));
    return { ok: true as const, title: p.title };
  });

// ── reading ───────────────────────────────────────────────────────────

const toFact = (v: typeof policyVersions.$inferSelect): VersionFact => ({
  id: v.id, versionNo: v.versionNo, requiresAck: v.requiresAck, effectiveDate: v.effectiveDate, publishedOn: v.publishedAt ? ubDateOf(v.publishedAt) : null,
});
const versionColumns = {
  id: policyVersions.id, policyId: policyVersions.policyId, versionNo: policyVersions.versionNo, requiresAck: policyVersions.requiresAck,
  effectiveDate: policyVersions.effectiveDate, publishedAt: policyVersions.publishedAt,
};

async function loadTargets(policyIds: readonly string[]): Promise<Map<string, TargetFact[]>> {
  const rows = policyIds.length === 0 ? [] : await db.select().from(policyTargets).where(inArray(policyTargets.policyId, [...policyIds]));
  return Map.groupBy(rows.map((r) => ({ ...r, createdOn: ubDateOf(r.createdAt) })), (r) => r.policyId);
}
async function unitParents(orgId: string): Promise<UnitParents> {
  return new Map((await db.select({ id: orgUnits.id, parentId: orgUnits.parentId }).from(orgUnits).where(eq(orgUnits.organizationId, orgId))).map((u) => [u.id, u.parentId]));
}
type Person = PersonFact & { id: string; name: string; unitName: string | null };
/** Active people of the organization (or only the given ones) with their units and positions. */
async function loadPeople(orgId: string, only?: string[]): Promise<Person[]> {
  const people = await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName, createdAt: users.createdAt }).from(users)
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true), only ? inArray(users.id, only) : undefined))
    .orderBy(users.lastName, users.firstName);
  const rows = await db.select({ userId: userOrgUnits.userId, unitId: userOrgUnits.orgUnitId, positionId: userOrgUnits.positionId, primary: userOrgUnits.isPrimary, createdAt: userOrgUnits.createdAt, unitName: orgUnits.name })
    .from(userOrgUnits).innerJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
    .where(and(eq(orgUnits.organizationId, orgId), only ? inArray(userOrgUnits.userId, only) : undefined));
  const byUser = Map.groupBy(rows, (r) => r.userId);
  return people.map((p) => {
    const mine = byUser.get(p.id) ?? [];
    return {
      id: p.id, name: fullName(p), createdOn: ubDateOf(p.createdAt),
      unitName: (mine.find((r) => r.primary) ?? mine[0])?.unitName ?? null,
      assignments: mine.map((r) => ({ unitId: r.unitId, positionId: r.positionId, since: ubDateOf(r.createdAt) })),
    };
  });
}

export type MyPolicy = AckResult & {
  id: string; title: string; code: string | null; category: string | null; versionNo: number; effectiveDate: string;
};
type Viewer = { orgId: string; userId: string; now?: Date };

/** Active policies that apply to this person, those still to acknowledge first. */
export async function listMyPolicies(v: Viewer): Promise<MyPolicy[]> {
  const today = ubToday(v.now ?? new Date());
  const active = await db.select().from(policies).where(and(eq(policies.organizationId, v.orgId), eq(policies.status, "active"))).orderBy(policies.title);
  if (active.length === 0) return [];
  const ids = active.map((p) => p.id);
  const [[me], parents, targets, versions, acks, leave] = await Promise.all([
    loadPeople(v.orgId, [v.userId]), unitParents(v.orgId), loadTargets(ids),
    db.select(versionColumns).from(policyVersions).where(inArray(policyVersions.policyId, ids)),
    db.select({ versionId: policyAcks.versionId }).from(policyAcks).where(eq(policyAcks.userId, v.userId)),
    usersOnLeave(v.orgId, [v.userId], today, today),
  ]);
  if (!me) return [];
  const byPolicy = Map.groupBy(versions, (x) => x.policyId);
  const ackedVersionIds = new Set(acks.map((a) => a.versionId));
  const out: MyPolicy[] = [];
  for (const p of active) {
    const since = appliesSince(targets.get(p.id) ?? [], me, parents);
    const facts = (byPolicy.get(p.id) ?? []).map((x) => ({ ...x, publishedOn: x.publishedAt ? ubDateOf(x.publishedAt) : null }));
    const shown = currentVersion(facts, today) ?? upcomingVersion(facts, today);
    if (!since || !shown) continue;
    out.push({
      id: p.id, title: p.title, code: p.code, category: p.category, versionNo: shown.versionNo, effectiveDate: shown.effectiveDate,
      ...ackState({ versions: facts, ackedVersionIds, since, ackDays: p.ackDays, onLeave: leave.length > 0, today }),
    });
  }
  return out.sort((a, b) => Number(needsAck(b.status)) - Number(needsAck(a.status)) || (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
}

export const countMyPending = async (v: Viewer) => {
  const open = (await listMyPolicies(v)).filter((p) => needsAck(p.status));
  return { pending: open.length, overdue: open.filter((p) => p.status === "overdue").length };
};

export type ManagedPolicy = {
  id: string; title: string; code: string | null; category: string | null; status: PolicyStatus;
  versionNo: number | null; effectiveDate: string | null; hasDraft: boolean;
  /** People the viewer may see in the report: how many acknowledged out of those who have to. */
  acked: number; required: number;
};
/** Managers get every policy; report readers the published ones that concern at least one of their people. */
export async function listManagedPolicies(v: { orgId: string; access: PolicyAccess; now?: Date }): Promise<ManagedPolicy[]> {
  const { manage, report: scope } = v.access;
  if (!manage && !scope) return [];
  const rows = await db.select().from(policies)
    .where(and(eq(policies.organizationId, v.orgId), manage ? undefined : ne(policies.status, "draft"))).orderBy(desc(policies.updatedAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [allPeople, parents, targets, versions, acks] = await Promise.all([
    loadPeople(v.orgId), unitParents(v.orgId), loadTargets(ids),
    db.select(versionColumns).from(policyVersions).where(inArray(policyVersions.policyId, ids)),
    db.select({ userId: policyAcks.userId, versionId: policyAcks.versionId, policyId: policyVersions.policyId }).from(policyAcks)
      .innerJoin(policyVersions, eq(policyVersions.id, policyAcks.versionId)).where(inArray(policyVersions.policyId, ids)),
  ]);
  const people = scope && scope !== "all" ? allPeople.filter((x) => x.assignments.some((a) => scope.has(a.unitId))) : allPeople;
  const byPolicy = Map.groupBy(versions, (x) => x.policyId);
  const ackedBy = Map.groupBy(acks, (x) => `${x.policyId}:${x.userId}`);
  const today = ubToday(v.now ?? new Date());
  return rows.flatMap((p) => {
    const facts = (byPolicy.get(p.id) ?? []).map((x) => ({ ...x, publishedOn: x.publishedAt ? ubDateOf(x.publishedAt) : null }));
    const shown = currentVersion(facts, today) ?? upcomingVersion(facts, today);
    let concerned = 0, acked = 0, required = 0;
    for (const x of people) {
      const since = appliesSince(targets.get(p.id) ?? [], x, parents);
      if (!since) continue;
      concerned++;
      const ackedVersionIds = new Set((ackedBy.get(`${p.id}:${x.id}`) ?? []).map((r) => r.versionId));
      const { status } = ackState({ versions: facts, ackedVersionIds, since, ackDays: p.ackDays, onLeave: false, today });
      if (status !== "not_required") required++;
      if (status === "acked") acked++;
    }
    if (!manage && concerned === 0) return [];
    return [{
      id: p.id, title: p.title, code: p.code, category: p.category, status: p.status as PolicyStatus,
      versionNo: shown?.versionNo ?? null, effectiveDate: shown?.effectiveDate ?? null, hasDraft: facts.some((f) => f.publishedOn === null), acked, required,
    }];
  });
}

/** The day this active policy started to apply to the person, null when it does not (or is not active). */
async function mySince(v: Viewer, policyId: string): Promise<string | null> {
  const [[me], parents, targets] = await Promise.all([loadPeople(v.orgId, [v.userId]), unitParents(v.orgId), loadTargets([policyId])]);
  return me ? appliesSince(targets.get(policyId) ?? [], me, parents) : null;
}

export type PolicyVersionView = {
  id: string; versionNo: number; body: string | null; fileName: string | null; changeNote: string | null;
  effectiveDate: string; requiresAck: boolean; publishedAt: string | null; publisherName: string | null; ackedAt: string | null;
};
export type PolicyDetail = {
  id: string; title: string; code: string | null; category: string | null; status: PolicyStatus; ackDays: number;
  current: PolicyVersionView | null; upcoming: PolicyVersionView | null;
  /** Every published version, newest first; managers also get the draft. */
  history: PolicyVersionView[]; draft: (PolicyVersionView & { fileUrl: string | null }) | null;
  /** The viewer's own duty; null when the policy does not apply to them. */
  mine: AckResult | null;
  targets: { everyone: boolean; unitIds: string[]; positionIds: string[]; includeSubunits: boolean };
};

/** null = missing, or this viewer may not open it (the same answer on purpose). */
export async function getPolicyCore(v: Viewer & { access: PolicyAccess }, id: string): Promise<PolicyDetail | null> {
  const [p] = await db.select().from(policies).where(and(eq(policies.id, id), eq(policies.organizationId, v.orgId))).limit(1);
  if (!p) return null;
  const since = p.status === "active" ? await mySince(v, id) : null;
  if (!since && !v.access.manage && !(v.access.report === "all" && p.status !== "draft")) return null;
  const today = ubToday(v.now ?? new Date());
  const [rows, acks, targets, leave] = await Promise.all([
    db.select({ v: policyVersions, lastName: users.lastName, firstName: users.firstName }).from(policyVersions)
      .leftJoin(users, eq(users.id, policyVersions.publishedBy)).where(eq(policyVersions.policyId, id)).orderBy(desc(policyVersions.versionNo)),
    db.select({ versionId: policyAcks.versionId, ackedAt: policyAcks.ackedAt }).from(policyAcks)
      .innerJoin(policyVersions, eq(policyVersions.id, policyAcks.versionId)).where(and(eq(policyVersions.policyId, id), eq(policyAcks.userId, v.userId))),
    loadTargets([id]).then((m) => m.get(id) ?? []),
    usersOnLeave(v.orgId, [v.userId], today, today),
  ]);
  const ackAt = new Map(acks.map((a) => [a.versionId, a.ackedAt]));
  const views = new Map(rows.map(({ v: x, ...by }) => [x.id, {
    id: x.id, versionNo: x.versionNo, body: x.body, fileName: x.fileName, changeNote: x.changeNote, effectiveDate: x.effectiveDate, requiresAck: x.requiresAck,
    publishedAt: stamp(x.publishedAt), publisherName: x.publishedBy ? fullName(by) : null, ackedAt: stamp(ackAt.get(x.id) ?? null),
  } satisfies PolicyVersionView]));
  const facts = rows.map((r) => toFact(r.v));
  const pick = (f: VersionFact | null) => (f ? views.get(f.id)! : null);
  const draft = v.access.manage ? rows.find((r) => r.v.publishedAt === null)?.v : undefined;
  return {
    id: p.id, title: p.title, code: p.code, category: p.category, status: p.status as PolicyStatus, ackDays: p.ackDays,
    current: pick(currentVersion(facts, today)), upcoming: pick(upcomingVersion(facts, today)),
    history: rows.filter((r) => r.v.publishedAt !== null).map((r) => views.get(r.v.id)!),
    draft: draft ? { ...views.get(draft.id)!, fileUrl: draft.fileUrl } : null,
    mine: since ? ackState({ versions: facts, ackedVersionIds: new Set(ackAt.keys()), since, ackDays: p.ackDays, onLeave: leave.length > 0, today }) : null,
    targets: {
      everyone: targets.some((t) => t.targetType === "all"),
      unitIds: targets.flatMap((t) => (t.targetType === "unit" ? [t.orgUnitId!] : [])),
      positionIds: targets.flatMap((t) => (t.targetType === "position" ? [t.positionId!] : [])),
      includeSubunits: targets.filter((t) => t.targetType === "unit").every((t) => t.includeSubunits),
    },
  };
}

/** The stored file of a version, when this viewer may open the policy (drafts: managers only). */
export async function getVersionFile(v: Viewer & { access: PolicyAccess }, versionId: string): Promise<{ fileUrl: string; fileName: string } | null> {
  const [x] = await db.select().from(policyVersions).where(and(eq(policyVersions.id, versionId), eq(policyVersions.organizationId, v.orgId))).limit(1);
  if (!x?.fileUrl || (!x.publishedAt && !v.access.manage)) return null;
  const p = await getPolicyCore(v, x.policyId);
  return p ? { fileUrl: x.fileUrl, fileName: x.fileName ?? "журам" } : null;
}

/** «Уншиж, ойлголоо»: only the version in force, only a person it applies to. Repeating it changes nothing. */
export async function ackPolicyCore(i: Viewer & { policyId: string; versionId: string }): Promise<{ ok: true; first: boolean; title: string; versionNo: number } | Fail> {
  if (!(await mySince(i, i.policyId))) return fail(POLICY_ERRORS.notFound);
  return guarded(i.orgId, async (tx) => {
    // Share lock: archiving or publishing cannot slip in between the check and the insert
    const [p] = await tx.select().from(policies).where(and(eq(policies.id, i.policyId), eq(policies.organizationId, i.orgId))).for("share").limit(1);
    if (!p || p.status !== "active") throw new Refused(fail(POLICY_ERRORS.notFound));
    const facts = (await tx.select().from(policyVersions).where(eq(policyVersions.policyId, i.policyId))).map(toFact);
    const now = currentVersion(facts, ubToday(i.now ?? new Date()));
    if (!now || now.id !== i.versionId) throw new Refused(fail(POLICY_ERRORS.staleVersion));
    const added = await tx.insert(policyAcks).values({ organizationId: i.orgId, versionId: now.id, userId: i.userId, ackedAt: i.now ?? new Date() })
      .onConflictDoNothing().returning({ id: policyAcks.id });
    return { ok: true as const, first: added.length > 0, title: p.title, versionNo: now.versionNo };
  });
}

// ── report ────────────────────────────────────────────────────────────

export type ReportRow = AckResult & { userId: string; name: string; unit: string; ackedAt: string | null; ackedVersionNo: number | null };
export type PolicyReport = { id: string; title: string; code: string | null; status: PolicyStatus; versionNo: number | null; rows: ReportRow[]; totals: Record<AckStatus, number> };

/** Who acknowledged. A unit reporter gets only their people, and null when none of them is concerned. */
export async function getPolicyReport(v: { orgId: string; report: PolicyAccess["report"]; now?: Date }, id: string): Promise<PolicyReport | null> {
  if (!v.report) return null;
  const [p] = await db.select().from(policies).where(and(eq(policies.id, id), eq(policies.organizationId, v.orgId))).limit(1);
  if (!p || p.status === "draft") return null;
  const today = ubToday(v.now ?? new Date());
  const [people, parents, targets, versions, acks] = await Promise.all([
    loadPeople(v.orgId), unitParents(v.orgId), loadTargets([id]).then((m) => m.get(id) ?? []),
    db.select(versionColumns).from(policyVersions).where(eq(policyVersions.policyId, id)),
    db.select({ userId: policyAcks.userId, versionId: policyAcks.versionId, ackedAt: policyAcks.ackedAt }).from(policyAcks)
      .innerJoin(policyVersions, eq(policyVersions.id, policyAcks.versionId)).where(eq(policyVersions.policyId, id)),
  ]);
  const scope = v.report;
  const audience = people
    .filter((x) => scope === "all" || x.assignments.some((a) => scope.has(a.unitId)))
    .map((x) => ({ x, since: appliesSince(targets, x, parents) })).filter((r) => r.since !== null);
  if (scope !== "all" && audience.length === 0) return null;
  const facts = versions.map((x) => ({ ...x, publishedOn: x.publishedAt ? ubDateOf(x.publishedAt) : null }));
  const noOf = new Map(facts.map((f) => [f.id, f.versionNo]));
  const byUser = Map.groupBy(acks, (a) => a.userId);
  const away = new Set((await usersOnLeave(v.orgId, audience.map((r) => r.x.id), today, today)).map((r) => r.id));
  const totals: Record<AckStatus, number> = { acked: 0, pending: 0, overdue: 0, on_leave: 0, not_required: 0 };
  const rows = audience.map(({ x, since }): ReportRow => {
    const mine = (byUser.get(x.id) ?? []).sort((a, b) => noOf.get(b.versionId)! - noOf.get(a.versionId)!);
    const s = ackState({ versions: facts, ackedVersionIds: new Set(mine.map((a) => a.versionId)), since: since!, ackDays: p.ackDays, onLeave: away.has(x.id), today });
    totals[s.status]++;
    return { userId: x.id, name: x.name, unit: x.unitName ?? "—", ...s, ackedAt: stamp(mine[0]?.ackedAt ?? null), ackedVersionNo: mine[0] ? noOf.get(mine[0].versionId)! : null };
  });
  const order: AckStatus[] = ["overdue", "pending", "on_leave", "acked", "not_required"];
  rows.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return { id: p.id, title: p.title, code: p.code, status: p.status as PolicyStatus, versionNo: currentVersion(facts, today)?.versionNo ?? null, rows, totals };
}

/** Everyone the policy applies to now (publish notification). */
export async function policyAudience(orgId: string, id: string): Promise<string[]> {
  const [people, parents, targets] = await Promise.all([loadPeople(orgId), unitParents(orgId), loadTargets([id])]);
  return people.filter((x) => appliesSince(targets.get(id) ?? [], x, parents) !== null).map((x) => x.id);
}

/**
 * Whom to remind now: pending and overdue people, at most once per policy in REMIND_COOLDOWN_MIN.
 * The audit row is the marker, written under an advisory lock: two clicks at once remind once.
 */
export async function claimPolicyReminder(i: { orgId: string; userId: string; userName: string | null; id: string }): Promise<{ ok: true; title: string; userIds: string[] } | Fail> {
  const report = await getPolicyReport({ orgId: i.orgId, report: "all" }, i.id);
  if (!report) return fail(POLICY_ERRORS.notFound);
  if (report.status !== "active") return fail(POLICY_ERRORS.notActive);
  const userIds = report.rows.filter((r) => (r.status === "pending" || r.status === "overdue") && r.userId !== i.userId).map((r) => r.userId);
  if (userIds.length === 0) return fail("Сануулах хүн алга.");
  return guarded(i.orgId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"policy-remind:" + i.id}))`);
    const [recent] = await tx.select({ id: auditLogs.id }).from(auditLogs).where(and(
      eq(auditLogs.organizationId, i.orgId), eq(auditLogs.action, REMIND_ACTION), eq(auditLogs.targetId, i.id),
      sql`${auditLogs.createdAt} >= now() - make_interval(mins => ${REMIND_COOLDOWN_MIN})`)).limit(1);
    if (recent) throw new Refused(fail(`Нэг журмаар ${REMIND_COOLDOWN_MIN} минутад нэг удаа сануулна.`));
    await tx.insert(auditLogs).values({
      organizationId: i.orgId, actorUserId: i.userId, actorName: i.userName, action: REMIND_ACTION,
      targetType: "policy", targetId: i.id, targetLabel: report.title,
      summary: `«${report.title}» журамтай танилцаагүй ${userIds.length} хүнд сануулга илгээлээ`, metadata: { userIds }, result: "success", ipAddress: null,
    });
    return { ok: true as const, title: report.title, userIds };
  });
}
