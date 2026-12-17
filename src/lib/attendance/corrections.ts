/**
 * Attendance corrections (MP-01 Task 6) — cores shared by the server actions, pages and DB tests.
 * Not "use server".
 *
 * Single source of truth: an approved correction row is read by the loader (load.ts) and overrides
 * the day's first-in / last-out in computeDay. Approval therefore does NOT also insert
 * source='correction' punches: a one-sided correction would otherwise surface as a raw first punch
 * and break the "one side only → incomplete" rule. History lives in this table (status, reviewer,
 * note) and the audit log.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attendanceCorrections } from "@/db/schema/attendance";
import { users, userOrgUnits } from "@/db/schema";
import { ubDateTimeOf, ubToday } from "@/lib/utils/tz";
import { usersWithPermission } from "@/server/queries/permission-holders";
import { getUnitScopeIds } from "@/lib/rbac";
import { addDays } from "./dates";
import type { AttendanceScope } from "./scope";
import type { CorrectionRequestInput } from "@/lib/validators/attendance";

export const CORRECTION_MAX_AGE_DAYS = 30;

export const CORRECTION_ERRORS = {
  futureTime: "Ирээдүйн цаг оруулах боломжгүй.",
  future: "Ирээдүйн өдөрт засварын хүсэлт илгээх боломжгүй.",
  tooOld: `${CORRECTION_MAX_AGE_DAYS} хоногоос хуучин өдөрт засварын хүсэлт илгээх боломжгүй.`,
  inWrongDay: "Ирсэн цаг сонгосон өдөр дотор байх ёстой.",
  outWrongDay: "Явсан цаг сонгосон өдөр эсвэл маргаах өдөр байх ёстой.",
  outBeforeIn: "Явсан цаг ирсэн цагаас хойш байх ёстой.",
  duplicate: "Энэ өдөрт хүлээгдэж буй хүсэлт байна.",
  notFound: "Хүсэлт олдсонгүй.",
  own: "Өөрийн хүсэлтийг өөрөө шийдэх боломжгүй.",
  notPending: "Энэ хүсэлт аль хэдийн шийдвэрлэгдсэн байна.",
  outOfScope: "Энэ ажилтны хүсэлтийг шийдэх эрх байхгүй.",
} as const;

export type CorrectionRow = {
  id: string;
  userId: string;
  userName: string;
  workDate: string;
  requestedIn: string | null; // UB "yyyy-MM-dd HH:mm"
  requestedOut: string | null;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

const ubInstant = (local: string) => new Date(`${local}:00+08:00`);
const fmt = (d: Date | null) => (d ? ubDateTimeOf(d).slice(0, 16) : null);

export type RequestOutcome = { ok: true; id: string } | { ok: false; error: string; field?: string };

export async function requestCorrectionCore(input: {
  orgId: string;
  userId: string;
  data: CorrectionRequestInput;
  now?: Date;
}): Promise<RequestOutcome> {
  const { orgId, userId, data } = input;
  const today = ubToday(input.now ?? new Date());
  if (data.workDate > today) return { ok: false, error: CORRECTION_ERRORS.future, field: "workDate" };
  if (data.workDate < addDays(today, -CORRECTION_MAX_AGE_DAYS)) return { ok: false, error: CORRECTION_ERRORS.tooOld, field: "workDate" };

  const inAt = data.requestedIn ? ubInstant(data.requestedIn) : null;
  const outAt = data.requestedOut ? ubInstant(data.requestedOut) : null;
  if (data.requestedIn && data.requestedIn.slice(0, 10) !== data.workDate) {
    return { ok: false, error: CORRECTION_ERRORS.inWrongDay, field: "requestedIn" };
  }
  if (data.requestedOut) {
    const od = data.requestedOut.slice(0, 10);
    if (od !== data.workDate && od !== addDays(data.workDate, 1)) {
      return { ok: false, error: CORRECTION_ERRORS.outWrongDay, field: "requestedOut" };
    }
  }
  if (inAt && outAt && outAt.getTime() <= inAt.getTime()) {
    return { ok: false, error: CORRECTION_ERRORS.outBeforeIn, field: "requestedOut" };
  }
  if (isNaN((inAt ?? outAt)!.getTime()) || (inAt && outAt && isNaN(outAt.getTime()))) {
    return { ok: false, error: "Цагийн формат буруу байна.", field: "requestedIn" };
  }

  const nowMs = (input.now ?? new Date()).getTime();
  if (inAt && inAt.getTime() > nowMs) return { ok: false, error: CORRECTION_ERRORS.futureTime, field: "requestedIn" };
  if (outAt && outAt.getTime() > nowMs) return { ok: false, error: CORRECTION_ERRORS.futureTime, field: "requestedOut" };

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"attendance-correction:" + userId + ":" + data.workDate}))`);
    const [pending] = await tx.select({ id: attendanceCorrections.id }).from(attendanceCorrections)
      .where(and(
        eq(attendanceCorrections.organizationId, orgId),
        eq(attendanceCorrections.userId, userId),
        eq(attendanceCorrections.workDate, data.workDate),
        eq(attendanceCorrections.status, "pending"),
      )).limit(1);
    if (pending) return { ok: false as const, error: CORRECTION_ERRORS.duplicate, field: "workDate" };
    const [row] = await tx.insert(attendanceCorrections).values({
      organizationId: orgId, userId, workDate: data.workDate,
      requestedIn: inAt, requestedOut: outAt, reason: data.reason, status: "pending",
    }).returning({ id: attendanceCorrections.id });
    return { ok: true as const, id: row.id };
  });
}

export type ReviewOutcome =
  | { ok: true; requesterId: string; workDate: string; decision: "approved" | "rejected" }
  | { ok: false; error: string };

export async function reviewCorrectionCore(input: {
  orgId: string;
  reviewerId: string;
  scope: AttendanceScope;
  id: string;
  decision: "approved" | "rejected";
  note?: string;
  now?: Date;
}): Promise<ReviewOutcome> {
  const { orgId, reviewerId, scope, id, decision } = input;
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(attendanceCorrections)
      .where(and(eq(attendanceCorrections.id, id), eq(attendanceCorrections.organizationId, orgId)))
      .for("update").limit(1);
    if (!row) return { ok: false as const, error: CORRECTION_ERRORS.notFound };
    if (row.userId === reviewerId) return { ok: false as const, error: CORRECTION_ERRORS.own };
    if (!scope.all) {
      const units = await tx.select({ id: userOrgUnits.orgUnitId }).from(userOrgUnits).where(eq(userOrgUnits.userId, row.userId));
      if (!units.some((u) => scope.unitIds.has(u.id))) return { ok: false as const, error: CORRECTION_ERRORS.outOfScope };
    }
    if (row.status !== "pending") return { ok: false as const, error: CORRECTION_ERRORS.notPending };
    await tx.update(attendanceCorrections).set({
      status: decision, reviewedBy: reviewerId, reviewedAt: now, reviewNote: input.note ?? null, updatedAt: now,
    }).where(eq(attendanceCorrections.id, id));
    return { ok: true as const, requesterId: row.userId, workDate: row.workDate, decision };
  });
}

/** Managers who can decide a request of `userId`: attendance:manage holders + unit managers whose scope covers the requester. */
export async function findCorrectionManagers(orgId: string, userId: string): Promise<string[]> {
  const [all, unitManagers, own] = await Promise.all([
    usersWithPermission(orgId, "attendance:manage"),
    usersWithPermission(orgId, "attendance:manage:unit"),
    db.select({ id: userOrgUnits.orgUnitId }).from(userOrgUnits).where(eq(userOrgUnits.userId, userId)),
  ]);
  const ownUnits = new Set(own.map((u) => u.id));
  const out = new Set(all);
  if (ownUnits.size > 0) {
    for (const m of unitManagers) {
      if (out.has(m)) continue;
      const scope = await getUnitScopeIds(m, orgId);
      if (scope.some((id) => ownUnits.has(id))) out.add(m);
    }
  }
  out.delete(userId);
  return [...out];
}

type ListFilter = { orgId: string; status?: "pending" | "approved" | "rejected"; userId?: string; scope?: AttendanceScope; limit?: number };

/** Own requests (`userId`) or the requests inside a manager scope (`scope`). */
export async function listCorrectionsCore(f: ListFilter): Promise<CorrectionRow[]> {
  const conds = [eq(attendanceCorrections.organizationId, f.orgId)];
  if (f.status) conds.push(eq(attendanceCorrections.status, f.status));
  if (f.userId) conds.push(eq(attendanceCorrections.userId, f.userId));
  if (f.scope && !f.scope.all) {
    const ids = [...f.scope.unitIds];
    if (ids.length === 0) return [];
    conds.push(inArray(attendanceCorrections.userId,
      db.selectDistinct({ id: userOrgUnits.userId }).from(userOrgUnits).where(inArray(userOrgUnits.orgUnitId, ids))));
  }
  const rows = await db.select({
    c: attendanceCorrections, lastName: users.lastName, firstName: users.firstName,
  }).from(attendanceCorrections)
    .innerJoin(users, eq(users.id, attendanceCorrections.userId))
    .where(and(...conds))
    .orderBy(desc(attendanceCorrections.createdAt))
    .limit(f.limit ?? 200);
  return rows.map(({ c, lastName, firstName }) => ({
    id: c.id,
    userId: c.userId,
    userName: [lastName, firstName].filter(Boolean).join(" "),
    workDate: c.workDate,
    requestedIn: fmt(c.requestedIn),
    requestedOut: fmt(c.requestedOut),
    reason: c.reason,
    status: c.status as CorrectionRow["status"],
    reviewNote: c.reviewNote,
    reviewedAt: fmt(c.reviewedAt),
    createdAt: ubDateTimeOf(c.createdAt).slice(0, 16),
  }));
}

