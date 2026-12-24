/**
 * MP-17 business trips — cores shared by the server actions, pages and DB tests. Not "use server".
 * Callers authenticate and check the module; every mutation re-checks the rules inside its transaction.
 */
import { and, desc, eq, exists, gte, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { businessTrips, businessTripAttachments, businessTripMembers, type TripStatus, type TripTransport } from "@/db/schema/trips";
import { annualLeaveRequests } from "@/db/schema/annual-leave";
import { employeeLeaves } from "@/db/schema/employee-employment";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { uploads } from "@/db/schema/uploads";
import { userOrgUnits, users } from "@/db/schema";
import { getUnitScopeIds } from "@/lib/rbac";
import { log } from "@/lib/log";
import { attachUploads } from "@/lib/storage/registry";
import { parseOwnedUploadUrl, sanitizeDisplayName, UPLOAD_PRESETS } from "@/lib/storage";
import { ubDateTimeOf, ubToday } from "@/lib/utils/tz";
import { usersWithPermission } from "@/server/queries/permission-holders";
import type { CreateTripInput } from "@/lib/validators/trips";
import {
  dateProblem, isParty, isReportOverdue, tripActions, OCCUPYING_STATUSES, type TripActions, type TripFacts, type TripScope,
} from "./rules";

export const TRIP_ERRORS = {
  notFound: "Томилолт олдсонгүй.",
  badMember: "Сонгосон ажилтан идэвхгүй эсвэл энэ байгууллагад бүртгэлгүй байна.",
  notAllowed: "Энэ үйлдлийг хийх боломжгүй. Томилолтын төлөв өөрчлөгдсөн эсвэл танд эрх байхгүй байна.",
  badFile: "Хавсралт файл буруу байна. Файлаа дахин хуулна уу.",
} as const;

type Fail = { ok: false; error: string; field?: string };
const fullName = (u: { lastName: string | null; firstName: string | null }) => [u.lastName, u.firstName].filter(Boolean).join(" ");
const stamp = (d: Date | null) => (d ? ubDateTimeOf(d).slice(0, 16) : null);

/** Are all of these users inside the scope? */
async function scopeCovers(scope: TripScope, userIds: readonly string[], q: OrgTx | typeof db = db): Promise<boolean> {
  if (scope.all) return true;
  if (scope.unitIds.size === 0 || userIds.length === 0) return false;
  const rows = await q.selectDistinct({ userId: userOrgUnits.userId }).from(userOrgUnits)
    .where(and(inArray(userOrgUnits.userId, [...userIds]), inArray(userOrgUnits.orgUnitId, [...scope.unitIds])));
  return new Set(rows.map((r) => r.userId)).size === new Set(userIds).size;
}

/** Names of the members with an approved leave inside from..to (warning only, never a refusal). */
export async function membersOnLeave(orgId: string, userIds: string[], from: string, to: string): Promise<string[]> {
  return withOrg(orgId, async (tx) => {
    const rows = await tx.select({ lastName: users.lastName, firstName: users.firstName }).from(employeeProfiles)
      .innerJoin(users, eq(users.id, employeeProfiles.userId))
      .where(and(
        eq(employeeProfiles.organizationId, orgId),
        inArray(employeeProfiles.userId, userIds),
        or(
          exists(tx.select({ x: sql`1` }).from(annualLeaveRequests).where(and(
            eq(annualLeaveRequests.employeeId, employeeProfiles.id), eq(annualLeaveRequests.status, "approved"),
            lte(annualLeaveRequests.startDate, to), gte(annualLeaveRequests.endDate, from)))),
          exists(tx.select({ x: sql`1` }).from(employeeLeaves).where(and(
            eq(employeeLeaves.profileId, employeeProfiles.id), lte(employeeLeaves.startDate, to),
            sql`COALESCE(${employeeLeaves.actualEndDate}, ${employeeLeaves.expectedEndDate}, '9999-12-31'::date) >= ${from}::date`))),
        ),
      ));
    return rows.map(fullName);
  });
}

export async function createTripCore(input: {
  orgId: string; userId: string; data: CreateTripInput; now?: Date;
}): Promise<{ ok: true; id: string; onLeave: string[] } | Fail> {
  const { orgId, userId, data } = input;
  const bad = dateProblem(data.startDate, data.endDate, ubToday(input.now ?? new Date()));
  if (bad) return { ok: false, error: bad.error, field: bad.field };
  const members = [...data.memberIds].sort(); // same lock order in every request: no deadlock

  const out = await db.transaction(async (tx): Promise<{ ok: true; id: string } | Fail> => {
    const valid = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true), inArray(users.id, members)));
    if (valid.length !== members.length) return { ok: false, error: TRIP_ERRORS.badMember, field: "memberIds" };

    for (const m of members) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"business-trip:" + m}))`);
    const clash = await tx.selectDistinct({ id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(businessTripMembers)
      .innerJoin(businessTrips, eq(businessTrips.id, businessTripMembers.tripId))
      .innerJoin(users, eq(users.id, businessTripMembers.userId))
      .where(and(
        eq(businessTrips.organizationId, orgId),
        inArray(businessTripMembers.userId, members),
        inArray(businessTrips.status, [...OCCUPYING_STATUSES]),
        lte(businessTrips.startDate, data.endDate), gte(businessTrips.endDate, data.startDate),
      ));
    if (clash.length > 0) {
      return { ok: false, error: `Энэ өдрүүдэд өөр томилолттой байна: ${clash.map(fullName).join(", ")}.`, field: "memberIds" };
    }
    const [row] = await tx.insert(businessTrips).values({
      organizationId: orgId, requestedBy: userId, destination: data.destination, purpose: data.purpose,
      startDate: data.startDate, endDate: data.endDate, transport: data.transport,
      costAmount: data.costAmount === undefined ? null : data.costAmount.toFixed(2), costNote: data.costNote ?? null,
    }).returning({ id: businessTrips.id });
    await tx.insert(businessTripMembers).values(members.map((m) => ({ organizationId: orgId, tripId: row.id, userId: m })));
    return { ok: true, id: row.id };
  });
  if (!out.ok) return out;
  // The trip is saved: a failed warning lookup must not look like a failed request
  const onLeave = await membersOnLeave(orgId, members, data.startDate, data.endDate).catch((err) => {
    log.error("trip_leave_lookup_failed", { tripId: out.id }, err);
    return [];
  });
  return { ...out, onLeave };
}

export type TripChange = { id: string; destination: string; requestedBy: string; memberIds: string[]; startDate: string; endDate: string };

/** Lock the trip, check that `action` is open to this viewer now, then apply `values`. */
async function change(
  input: { orgId: string; userId: string; scope: TripScope; id: string; now?: Date },
  action: keyof TripActions,
  apply: (tx: OrgTx, trip: TripChange, now: Date) => Promise<Fail | null>,
): Promise<{ ok: true; trip: TripChange } | Fail> {
  const now = input.now ?? new Date();
  // withOrg: the report also touches `uploads` (RLS stage 2)
  return withOrg(input.orgId, async (tx): Promise<{ ok: true; trip: TripChange } | Fail> => {
    const [t] = await tx.select().from(businessTrips)
      .where(and(eq(businessTrips.id, input.id), eq(businessTrips.organizationId, input.orgId))).for("update").limit(1);
    if (!t) return { ok: false, error: TRIP_ERRORS.notFound };
    const memberIds = (await tx.select({ id: businessTripMembers.userId }).from(businessTripMembers)
      .where(eq(businessTripMembers.tripId, t.id))).map((m) => m.id);
    const facts: TripFacts = { ...t, status: t.status as TripStatus, memberIds };
    const managesAll = await scopeCovers(input.scope, memberIds, tx);
    // A stranger gets the same answer as for a missing trip
    if (!managesAll && !isParty(facts, input.userId)) return { ok: false, error: TRIP_ERRORS.notFound };
    if (!tripActions(facts, { userId: input.userId, managesAll }, ubToday(now))[action]) return { ok: false, error: TRIP_ERRORS.notAllowed };
    const trip = { id: t.id, destination: t.destination, requestedBy: t.requestedBy, memberIds, startDate: t.startDate, endDate: t.endDate };
    const failed = await apply(tx, trip, now);
    return failed ?? { ok: true, trip };
  });
}

type Actor = { orgId: string; userId: string; scope: TripScope; id: string; now?: Date };

export const reviewTripCore = (i: Actor & { decision: "approved" | "rejected"; note?: string }) =>
  change(i, "review", async (tx, t, now) => {
    await tx.update(businessTrips).set({ status: i.decision, reviewedBy: i.userId, reviewedAt: now, reviewNote: i.note ?? null, updatedAt: now })
      .where(eq(businessTrips.id, t.id));
    return null;
  });

export const cancelTripCore = (i: Actor & { reason: string }) =>
  change(i, "cancel", async (tx, t, now) => {
    await tx.update(businessTrips).set({ status: "cancelled", cancelledBy: i.userId, cancelledAt: now, cancelReason: i.reason, updatedAt: now })
      .where(eq(businessTrips.id, t.id));
    return null;
  });

export const reportTripCore = (i: Actor & { report: string; attachments: { fileUrl: string; fileName: string }[] }) =>
  change(i, "report", async (tx, t, now) => {
    if (i.attachments.length > 0) {
      const keys = new Map<string, string>(); // storage key → display name
      for (const a of i.attachments) {
        const owned = parseOwnedUploadUrl(a.fileUrl, { module: "trips", orgId: i.orgId, allowedTypes: UPLOAD_PRESETS.serviceRequestAttachment });
        if (!owned || keys.has(owned.key)) return { ok: false, error: TRIP_ERRORS.badFile, field: "attachments" };
        keys.set(owned.key, sanitizeDisplayName(a.fileName));
      }
      // Only the reporter's own, not yet attached uploads — another person's file URL is refused
      const files = await tx.select().from(uploads).where(and(
        eq(uploads.organizationId, i.orgId), inArray(uploads.storageKey, [...keys.keys()]),
        eq(uploads.uploaderId, i.userId), sql`${uploads.entityType} is null`));
      if (files.length !== keys.size) return { ok: false, error: TRIP_ERRORS.badFile, field: "attachments" };
      await tx.insert(businessTripAttachments).values(files.map((f) => ({
        organizationId: i.orgId, tripId: t.id, fileName: keys.get(f.storageKey)!, fileUrl: `/uploads/${f.storageKey}`,
        fileSize: f.sizeBytes, mimeType: f.mimeType, uploadedBy: i.userId,
      })));
      await attachUploads(tx, i.orgId, { type: "business_trip", id: t.id }, { urls: files.map((f) => `/uploads/${f.storageKey}`) });
    }
    await tx.update(businessTrips).set({ status: "reported", reportText: i.report, reportedBy: i.userId, reportedAt: now, updatedAt: now })
      .where(eq(businessTrips.id, t.id));
    return null;
  });

/** Who can decide this trip: trip:manage holders + unit managers covering every member (their own trip included). */
export async function findTripReviewers(orgId: string, memberIds: string[]): Promise<string[]> {
  const [all, unit] = await Promise.all([usersWithPermission(orgId, "trip:manage"), usersWithPermission(orgId, "trip:manage:unit")]);
  const out = new Set(all);
  for (const m of unit) {
    if (out.has(m)) continue;
    if (await scopeCovers({ all: false, unitIds: new Set(await getUnitScopeIds(m, orgId)) }, memberIds)) out.add(m);
  }
  return [...out];
}

export type TripRow = {
  id: string; destination: string; startDate: string; endDate: string; transport: TripTransport; status: TripStatus;
  requestedBy: string; requesterName: string; members: { id: string; name: string }[]; reportOverdue: boolean; canReview: boolean;
};

/**
 * `mine` — trips the user requested or goes on. `scope` — trips a manager sees: the whole
 * organization, or those with at least one member in the unit scope (deciding needs all of them).
 */
export async function listTripsCore(f: {
  orgId: string; userId: string; view: "mine" | "scope"; scope: TripScope; status?: TripStatus; now?: Date; limit?: number;
}): Promise<TripRow[]> {
  const today = ubToday(f.now ?? new Date());
  const conds = [eq(businessTrips.organizationId, f.orgId)];
  if (f.status) conds.push(eq(businessTrips.status, f.status));
  const memberOf = db.select({ id: businessTripMembers.tripId }).from(businessTripMembers);
  if (f.view === "mine") {
    conds.push(or(eq(businessTrips.requestedBy, f.userId), inArray(businessTrips.id, memberOf.where(eq(businessTripMembers.userId, f.userId))))!);
  } else if (!f.scope.all) {
    if (f.scope.unitIds.size === 0) return [];
    conds.push(inArray(businessTrips.id, memberOf.where(inArray(businessTripMembers.userId,
      db.select({ id: userOrgUnits.userId }).from(userOrgUnits).where(inArray(userOrgUnits.orgUnitId, [...f.scope.unitIds]))))));
  }
  const rows = await db.select({ t: businessTrips, lastName: users.lastName, firstName: users.firstName }).from(businessTrips)
    .innerJoin(users, eq(users.id, businessTrips.requestedBy))
    .where(and(...conds)).orderBy(desc(businessTrips.startDate), desc(businessTrips.createdAt)).limit(f.limit ?? 300);
  if (rows.length === 0) return [];
  const mem = await db.select({ tripId: businessTripMembers.tripId, id: users.id, lastName: users.lastName, firstName: users.firstName })
    .from(businessTripMembers).innerJoin(users, eq(users.id, businessTripMembers.userId))
    .where(inArray(businessTripMembers.tripId, rows.map((r) => r.t.id))).orderBy(users.lastName, users.firstName);
  const byTrip = Map.groupBy(mem, (m) => m.tripId);
  const inScope = new Set(f.scope.all || f.scope.unitIds.size === 0 ? [] : (await db.selectDistinct({ id: userOrgUnits.userId }).from(userOrgUnits)
    .where(and(inArray(userOrgUnits.userId, mem.map((m) => m.id)), inArray(userOrgUnits.orgUnitId, [...f.scope.unitIds])))).map((r) => r.id));
  return rows.map(({ t, ...req }) => {
    const members = (byTrip.get(t.id) ?? []).map((m) => ({ id: m.id, name: fullName(m) }));
    const facts: TripFacts = { ...t, status: t.status as TripStatus, memberIds: members.map((m) => m.id) };
    const managesAll = f.scope.all || (members.length > 0 && members.every((m) => inScope.has(m.id)));
    return {
      id: t.id, destination: t.destination, startDate: t.startDate, endDate: t.endDate, transport: t.transport as TripTransport,
      status: facts.status, requestedBy: t.requestedBy, requesterName: fullName(req), members,
      reportOverdue: isReportOverdue(facts, today), canReview: tripActions(facts, { userId: f.userId, managesAll }, today).review,
    };
  });
}

export type TripDetail = TripRow & {
  purpose: string; costAmount: string | null; costNote: string | null; createdAt: string;
  reviewerName: string | null; reviewedAt: string | null; reviewNote: string | null;
  cancellerName: string | null; cancelledAt: string | null; cancelReason: string | null;
  reporterName: string | null; reportedAt: string | null; reportText: string | null;
  attachments: { id: string; fileName: string; fileSize: number | null }[];
  actions: TripActions; onLeave: string[];
  /** Pending trip seen by a party without the approving right: who can decide it. null when not relevant. */
  reviewers: string[] | null;
};

/** May this user open the trip? Parties, and managers with at least one member in scope. */
export async function canViewTrip(v: { orgId: string; userId: string; scope: TripScope }, id: string): Promise<boolean> {
  const [t] = await db.select({ by: businessTrips.requestedBy }).from(businessTrips)
    .where(and(eq(businessTrips.id, id), eq(businessTrips.organizationId, v.orgId))).limit(1);
  if (!t) return false;
  if (v.scope.all || t.by === v.userId) return true;
  const mem = (await db.select({ id: businessTripMembers.userId }).from(businessTripMembers).where(eq(businessTripMembers.tripId, id))).map((m) => m.id);
  if (mem.includes(v.userId)) return true;
  if (v.scope.unitIds.size === 0 || mem.length === 0) return false;
  const [hit] = await db.select({ id: userOrgUnits.id }).from(userOrgUnits)
    .where(and(inArray(userOrgUnits.userId, mem), inArray(userOrgUnits.orgUnitId, [...v.scope.unitIds]))).limit(1);
  return !!hit;
}

export async function getTripCore(v: { orgId: string; userId: string; scope: TripScope; now?: Date }, id: string): Promise<TripDetail | null> {
  if (!(await canViewTrip(v, id))) return null;
  const today = ubToday(v.now ?? new Date());
  const [t] = await db.select().from(businessTrips).where(and(eq(businessTrips.id, id), eq(businessTrips.organizationId, v.orgId))).limit(1);
  if (!t) return null;
  const [mem, attachments] = await Promise.all([
    db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(businessTripMembers)
      .innerJoin(users, eq(users.id, businessTripMembers.userId)).where(eq(businessTripMembers.tripId, id)).orderBy(users.lastName, users.firstName),
    db.select({ id: businessTripAttachments.id, fileName: businessTripAttachments.fileName, fileSize: businessTripAttachments.fileSize })
      .from(businessTripAttachments).where(eq(businessTripAttachments.tripId, id)).orderBy(businessTripAttachments.createdAt),
  ]);
  const ids = [t.requestedBy, t.reviewedBy, t.cancelledBy, t.reportedBy].filter((x): x is string => !!x);
  const names = new Map((await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users)
    .where(inArray(users.id, ids))).map((u) => [u.id, fullName(u)]));
  const nameOf = (u: string | null) => (u ? names.get(u) ?? null : null);
  const memberIds = mem.map((m) => m.id);
  const facts: TripFacts = { ...t, status: t.status as TripStatus, memberIds };
  const actions = tripActions(facts, { userId: v.userId, managesAll: await scopeCovers(v.scope, memberIds) }, today);
  const waiting = facts.status === "pending" && !actions.review && isParty(facts, v.userId) ? await findTripReviewers(v.orgId, memberIds) : null;
  const reviewers = waiting && (waiting.length === 0 ? [] : (await db.select({ lastName: users.lastName, firstName: users.firstName }).from(users)
    .where(inArray(users.id, waiting)).orderBy(users.lastName, users.firstName)).map(fullName));
  return {
    id: t.id, destination: t.destination, purpose: t.purpose, startDate: t.startDate, endDate: t.endDate,
    transport: t.transport as TripTransport, status: facts.status, costAmount: t.costAmount, costNote: t.costNote,
    requestedBy: t.requestedBy, requesterName: nameOf(t.requestedBy) ?? "", createdAt: stamp(t.createdAt)!,
    members: mem.map((m) => ({ id: m.id, name: fullName(m) })),
    reviewerName: nameOf(t.reviewedBy), reviewedAt: stamp(t.reviewedAt), reviewNote: t.reviewNote,
    cancellerName: nameOf(t.cancelledBy), cancelledAt: stamp(t.cancelledAt), cancelReason: t.cancelReason,
    reporterName: nameOf(t.reportedBy), reportedAt: stamp(t.reportedAt), reportText: t.reportText,
    attachments, actions, reviewers, canReview: actions.review, reportOverdue: isReportOverdue(facts, today),
    onLeave: actions.review ? await membersOnLeave(v.orgId, memberIds, t.startDate, t.endDate) : [],
  };
}
