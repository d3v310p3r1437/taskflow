"use server";

import { revalidatePath } from "next/cache";
import { eq, and, gte, lte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, setTxOrg, type OrgTx, withOrgOrSystem } from "@/db/with-org";
import { publicHolidays, annualLeaveRequests, employeeProfiles, users } from "@/db/schema";
import { requirePermission, requireAnyPermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { addPublicHolidaySchema, replacePublicHolidaySchema } from "@/lib/validators/public-holidays";
import { computeHolidayRecalc } from "@/lib/leave/holiday-recalc";
import { z } from "zod";
import { ubToday, ubYear } from "@/lib/utils/tz";
import { notify, notifyMany } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { hrWriteUserIds } from "@/server/queries/hr-recipients";
import { missingLunarHolidays } from "@/lib/mn-holiday-data";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { log } from "@/lib/log";
import { endDelegationsForLeave } from "@/lib/delegation/insert";

// ── Баяр өөрчлөгдөхөд амралтыг дахин тооцоолох (LEAVE-003, Q-57) ──
// work_days ТОГТМОЛ; end_date хойшилно/урагшилна (хэсэгчлэн цуцалсанд work_days).
// - Зөвхөн дуусаагүй (end_date >= өнөөдөр, УБ) амралт; өнгөрсөнд хүрэхгүй.
// - pending → автоматаар шинэчилж ажилтанд мэдэгдэнэ.
// - approved → автоматаар өөрчлөхгүй; ХН жагсаалтаас баталгаажуулна (confirmLeaveRecalc).

type RecalcRow = { id: string; employeeId: string; startDate: string; endDate: string; workDays: number; earlyTerminated: boolean };
type RecalcOutcome = {
  pendingChanged: Array<{ employeeId: string; startDate: string; oldEnd: string; newEnd: string }>;
  approvedToConfirm: number;
};

async function holidaySetsFor(client: OrgTx, orgId: string, years: number[]) {
  const entries = await Promise.all(years.map(async (y) => {
    const rows = await client
      .select({ holidayDate: publicHolidays.holidayDate })
      .from(publicHolidays)
      .where(and(
        eq(publicHolidays.organizationId, orgId),
        gte(publicHolidays.holidayDate, `${y}-01-01`),
        lte(publicHolidays.holidayDate, `${y}-12-31`),
      ));
    return [y, new Set(rows.map((r) => r.holidayDate))] as [number, Set<string>];
  }));
  return new Map(entries);
}

/** Not-yet-finished approved/pending leaves whose dates no longer match the holiday list. */
async function staleLeaves(client: OrgTx, orgId: string, status: "approved" | "pending") {
  const requests: RecalcRow[] = await client
    .select({
      id:              annualLeaveRequests.id,
      employeeId:      annualLeaveRequests.employeeId,
      startDate:       annualLeaveRequests.startDate,
      endDate:         annualLeaveRequests.endDate,
      workDays:        annualLeaveRequests.workDays,
      earlyTerminated: annualLeaveRequests.earlyTerminated,
    })
    .from(annualLeaveRequests)
    .where(and(
      eq(annualLeaveRequests.organizationId, orgId),
      eq(annualLeaveRequests.status, status),
      gte(annualLeaveRequests.endDate, ubToday()),
    ));
  if (requests.length === 0) return [];
  const sets = await holidaySetsFor(client, orgId, [...new Set(requests.map((r) => parseInt(r.startDate.slice(0, 4), 10)))]);
  return requests
    .map((r) => ({ r, patch: computeHolidayRecalc(r, sets.get(parseInt(r.startDate.slice(0, 4), 10)) ?? new Set()) }))
    .filter((x): x is { r: RecalcRow; patch: NonNullable<typeof x.patch> } => x.patch !== null);
}

// RLS: runs inside a transaction and switches it to `orgId` first (annual_leave_requests).
async function recalcLeaveEndDate(orgId: string, client: OrgTx): Promise<RecalcOutcome> {
  await setTxOrg(client, orgId);
  const outcome: RecalcOutcome = { pendingChanged: [], approvedToConfirm: 0 };
  for (const { r, patch } of await staleLeaves(client, orgId, "pending")) {
    await client
      .update(annualLeaveRequests)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(annualLeaveRequests.id, r.id), eq(annualLeaveRequests.status, "pending")));
    outcome.pendingChanged.push({
      employeeId: r.employeeId, startDate: r.startDate, oldEnd: r.endDate,
      newEnd: "endDate" in patch ? patch.endDate : r.endDate,
    });
  }
  outcome.approvedToConfirm = (await staleLeaves(client, orgId, "approved")).length;
  return outcome;
}

/** After the transaction: tell employees whose pending request moved, and HR about approved ones to confirm. */
async function announceRecalc(orgId: string, actorId: string, outcome: RecalcOutcome) {
  if (outcome.pendingChanged.length > 0) {
    const owners = await withOrgOrSystem(orgId, (tx) => tx
      .select({ id: employeeProfiles.id, userId: employeeProfiles.userId })
      .from(employeeProfiles)
      .where(inArray(employeeProfiles.id, [...new Set(outcome.pendingChanged.map((c) => c.employeeId))])));
    const userOf = new Map(owners.map((o) => [o.id, o.userId]));
    for (const c of outcome.pendingChanged) {
      const userId = userOf.get(c.employeeId);
      if (!userId) continue;
      void notify({
        organizationId: orgId, userId, actorId, type: "leave_recalculated",
        title: "Амралтын дуусах огноо өөрчлөгдлөө",
        body: (actor) => `${actor} баярын өдрийг өөрчилснөөр таны ${c.startDate}-нээс эхлэх амралтын хүсэлтийн дуусах огноо ${c.oldEnd} → ${c.newEnd} боллоо.`,
        link: "/leave?tab=my",
      });
    }
  }
  if (outcome.approvedToConfirm > 0) {
    {
      void notifyMany({
        organizationId: orgId, userIds: await hrWriteUserIds(orgId), actorId, type: "leave_recalc_pending",
        title: "Батлагдсан амралтыг дахин тооцох шаардлагатай",
        body: () => `Баярын өдөр өөрчлөгдсөнөөр ${outcome.approvedToConfirm} батлагдсан амралтын огноо зөрж байна. Шалгаад баталгаажуулна уу.`,
        link: "/leave?tab=requests",
      });
    }
  }
  if (outcome.pendingChanged.length > 0 || outcome.approvedToConfirm > 0) {
    void writeAuditLog({
      organizationId: orgId, actorUserId: actorId, action: "leave.holiday_recalc",
      targetType: "organization", targetId: orgId,
      summary: `Баяр өөрчлөгдсөнөөр ${outcome.pendingChanged.length} хүлээгдэж буй хүсэлт дахин тооцогдож, ${outcome.approvedToConfirm} батлагдсан амралт баталгаажуулалт хүлээж байна`,
      metadata: { pendingChanged: outcome.pendingChanged.length, approvedToConfirm: outcome.approvedToConfirm },
    });
  }
}

/** LEAVE-007: holidays belong to an organization — a super-admin works in their own organization. */
async function holidayOrgId(): Promise<string | null> {
  try {
    return await getSessionOrgId();
  } catch {
    return null;
  }
}

function revalidateLeavePages() {
  revalidatePath("/leave", "layout");
}

export type PublicHolidayRow = {
  id:          string;
  holidayDate: string;
  name:        string;
};

export async function getPublicHolidays(year?: number): Promise<PublicHolidayRow[]> {
  // LEAVE-008: the org holiday list (not personal data) is also needed by leave:read:unit readers
  // on the balances page for working-day counts.
  const { session } = await requireAnyPermission(["hr:read", "leave:read", "leave:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const y         = year ?? ubYear();
  const yearStart = `${y}-01-01`;
  const yearEnd   = `${y}-12-31`;

  return db
    .select({ id: publicHolidays.id, holidayDate: publicHolidays.holidayDate, name: publicHolidays.name })
    .from(publicHolidays)
    .where(and(
      orgId ? eq(publicHolidays.organizationId, orgId) : undefined,
      gte(publicHolidays.holidayDate, yearStart),
      lte(publicHolidays.holidayDate, yearEnd),
    ))
    .orderBy(publicHolidays.holidayDate);
}

function dateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const cur = new Date(startDate + "T00:00:00Z");
  const end = new Date(endDate   + "T00:00:00Z");
  while (cur <= end) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export async function addPublicHoliday(
  input: unknown,
): Promise<ActionResult<{ added: number }>> {
  const session    = await requirePermission("hr:write");
  const orgId      = await holidayOrgId();
  if (!orgId) return { ok: false, error: "Баярын өдрийг байгууллагын хүрээнд бүртгэнэ. Байгууллагатай хэрэглэгчээр нэвтэрнэ үү." };

  const parsed = addPublicHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { startDate, endDate, name } = parsed.data;
  const effectiveOrgId = orgId;
  const dates = dateRange(startDate, endDate);

  const rows = dates.map((d) => ({
    organizationId: effectiveOrgId,
    holidayDate:    d,
    name,
    createdBy:      session.user.id,
  }));

  const result = await withOrg(effectiveOrgId, async (tx) => {
    const inserted = await tx
      .insert(publicHolidays)
      .values(rows)
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    const outcome = await recalcLeaveEndDate(effectiveOrgId, tx);
    return { inserted, outcome };
  });
  await announceRecalc(effectiveOrgId, session.user.id, result.outcome);

  revalidateLeavePages();
  return { ok: true, data: { added: result.inserted.length } };
}

export async function replacePublicHoliday(input: unknown): Promise<ActionResult<{ added: number }>> {
  const session    = await requirePermission("hr:write");
  const orgId      = await holidayOrgId();
  if (!orgId) return { ok: false, error: "Баярын өдрийг байгууллагын хүрээнд бүртгэнэ. Байгууллагатай хэрэглэгчээр нэвтэрнэ үү." };

  const parsed = replacePublicHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { ids, startDate, endDate, name } = parsed.data;
  const effectiveOrgId = orgId;
  const newDates = dateRange(startDate, endDate);

  const inserted = await withOrg(effectiveOrgId, async (tx) => {
    await tx
      .delete(publicHolidays)
      .where(
        and(inArray(publicHolidays.id, ids), eq(publicHolidays.organizationId, orgId)),
      );

    const rows = newDates.map((d) => ({
      organizationId: effectiveOrgId,
      holidayDate:    d,
      name,
      createdBy:      session.user.id,
    }));
    const result = await tx
      .insert(publicHolidays)
      .values(rows)
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    const outcome = await recalcLeaveEndDate(effectiveOrgId, tx);
    return { result, outcome };
  });
  await announceRecalc(effectiveOrgId, session.user.id, inserted.outcome);

  revalidateLeavePages();
  return { ok: true, data: { added: inserted.result.length } };
}

export async function deletePublicHoliday(id: string): Promise<ActionResult> {
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  // Устгахаас өмнө org-ийг тодорхойлно (recalc-д хэрэгтэй)
  const [existing] = await db
    .select({ organizationId: publicHolidays.organizationId })
    .from(publicHolidays)
    .where(
      orgId
        ? and(eq(publicHolidays.id, id), eq(publicHolidays.organizationId, orgId))
        : eq(publicHolidays.id, id),
    )
    .limit(1);

  if (!existing) return { ok: false, error: "Баяр олдсонгүй." };

  const outcome = await withOrg(existing.organizationId, async (tx) => {
    await tx.delete(publicHolidays).where(eq(publicHolidays.id, id));
    return recalcLeaveEndDate(existing.organizationId, tx);
  });
  await announceRecalc(existing.organizationId, session.user.id, outcome);

  revalidateLeavePages();
  return { ok: true, data: undefined };
}

export async function deletePublicHolidays(rawIds: string[]): Promise<ActionResult> {
  const idsParsed = z.array(z.string().uuid()).max(500).safeParse(rawIds);
  if (!idsParsed.success) return { ok: false, error: "Оруулсан мэдээлэл буруу байна." };
  const ids = idsParsed.data;
  if (ids.length === 0) return { ok: true, data: undefined };

  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  // Устгахаас өмнө бүх нөлөөлсөн org-ийг тодорхойлно (super-admin олон org-ийн баяр нэгэн зэрэг устгаж болно)
  // N3: only the caller's own organization is touched (no recalc / notices in other tenants)
  const existingOrgs = await db
    .select({ organizationId: publicHolidays.organizationId })
    .from(publicHolidays)
    .where(orgId ? and(inArray(publicHolidays.id, ids), eq(publicHolidays.organizationId, orgId)) : inArray(publicHolidays.id, ids));
  const affectedOrgIds = [...new Set(existingOrgs.map((r) => r.organizationId))];

  const outcomes = await db.transaction(async (tx) => {
    await tx
      .delete(publicHolidays)
      .where(
        orgId
          ? and(inArray(publicHolidays.id, ids), eq(publicHolidays.organizationId, orgId))
          : inArray(publicHolidays.id, ids),
      );
    // Sequential: each recalc switches the transaction's org context (super-admin may span orgs).
    const out: Array<[string, RecalcOutcome]> = [];
    for (const oid of affectedOrgIds) out.push([oid, await recalcLeaveEndDate(oid, tx)]);
    return out;
  });
  for (const [oid, outcome] of outcomes) await announceRecalc(oid, session.user.id, outcome);

  revalidateLeavePages();
  return { ok: true, data: undefined };
}

// ── LEAVE-003 / Q-57: approved leaves whose dates a holiday change moved — HR confirms ──

export type LeaveRecalcRow = {
  id: string; employeeName: string; startDate: string;
  endDate: string; newEndDate: string | null; workDays: number; newWorkDays: number | null;
};

export async function getLeavesNeedingRecalc(): Promise<LeaveRecalcRow[]> {
  await requirePermission("hr:write");
  const orgId = await holidayOrgId();
  if (!orgId) return [];
  const stale = await withOrg(orgId, (tx) => staleLeaves(tx, orgId, "approved"));
  if (stale.length === 0) return [];
  const names = await withOrgOrSystem(orgId, (tx) => tx
    .select({ id: employeeProfiles.id, lastName: users.lastName, firstName: users.firstName })
    .from(employeeProfiles)
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .where(inArray(employeeProfiles.id, [...new Set(stale.map((x) => x.r.employeeId))])));
  const nameOf = new Map(names.map((n) => [n.id, `${n.lastName} ${n.firstName}`]));
  return stale.map(({ r, patch }) => ({
    id: r.id,
    employeeName: nameOf.get(r.employeeId) ?? "—",
    startDate: r.startDate,
    endDate: r.endDate,
    newEndDate: "endDate" in patch ? patch.endDate : null,
    workDays: r.workDays,
    newWorkDays: "workDays" in patch ? patch.workDays : null,
  }));
}

export async function confirmLeaveRecalc(id: string): Promise<ActionResult> {
  const session = await requirePermission("hr:write");
  const orgId = await holidayOrgId();
  if (!orgId) return { ok: false, error: "Байгууллага тодорхойгүй." };

  const applied = await withOrg(orgId, async (tx) => {
    const match = (await staleLeaves(tx, orgId, "approved")).find((x) => x.r.id === id);
    if (!match) return null;
    const [own] = await tx.select({ userId: employeeProfiles.userId }).from(employeeProfiles)
      .where(eq(employeeProfiles.id, match.r.employeeId)).limit(1);
    if (own?.userId === session.user.id) return "own" as const; // nobody decides their own leave
    const [row] = await tx
      .update(annualLeaveRequests)
      .set({ ...match.patch, updatedAt: new Date() })
      .where(and(eq(annualLeaveRequests.id, id), eq(annualLeaveRequests.status, "approved")))
      .returning({ id: annualLeaveRequests.id });
    return row ? match : null;
  });
  if (applied === "own") return { ok: false, error: "Өөрийн амралтыг өөрөө баталгаажуулах боломжгүй. Өөр ХН-ийн ажилтан эсвэл админ баталгаажуулна." };
  if (!applied) return { ok: false, error: "Энэ амралтыг дахин тооцох шаардлагагүй болсон байна." };

  // RM-04: the leave's substitute follows the new last day
  if ("endDate" in applied.patch && applied.patch.endDate) {
    await endDelegationsForLeave(orgId, id, session.user.id, applied.patch.endDate)
      .catch((err) => log.error("delegation_sync_failed", { leaveRequestId: id, organizationId: orgId }, err));
  }

  const [owner] = await withOrgOrSystem(orgId, (tx) => tx.select({ userId: employeeProfiles.userId }).from(employeeProfiles)
    .where(eq(employeeProfiles.id, applied.r.employeeId)).limit(1));
  const change = "endDate" in applied.patch
    ? `дуусах огноо ${applied.r.endDate} → ${applied.patch.endDate}`
    : `ажлын өдөр ${applied.r.workDays} → ${applied.patch.workDays}`;
  if (owner?.userId) {
    void notify({
      organizationId: orgId, userId: owner.userId, actorId: session.user.id, type: "leave_recalculated",
      title: "Амралтын огноо шинэчлэгдлээ",
      body: (actor) => `${actor} баярын өдөр өөрчлөгдсөний дагуу таны ${applied.r.startDate}-нээс эхлэх амралтын ${change} болгож баталгаажууллаа.`,
      link: "/leave?tab=my",
    });
  }
  void writeAuditLog({
    organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
    action: "leave.recalc_confirmed", targetType: "leave_request", targetId: id,
    summary: `Баяр өөрчлөгдсөний дагуу батлагдсан амралтыг дахин тооцлоо (${change})`,
  });
  revalidateLeavePages();
  return { ok: true, data: undefined };
}

/** Q-57: lunar holidays HR has not recorded yet — this year, and from November the next one. */
export async function getMissingLunarHolidays(): Promise<Array<{ year: number; names: string[] }>> {
  await requirePermission("hr:write");
  const orgId = await holidayOrgId();
  if (!orgId) return [];
  const today = ubToday();
  const thisYear = Number(today.slice(0, 4));
  const years = Number(today.slice(5, 7)) >= 11 ? [thisYear, thisYear + 1] : [thisYear];
  const out: Array<{ year: number; names: string[] }> = [];
  for (const y of years) {
    const rows = await db
      .select({ name: publicHolidays.name })
      .from(publicHolidays)
      .where(and(
        eq(publicHolidays.organizationId, orgId),
        gte(publicHolidays.holidayDate, `${y}-01-01`),
        lte(publicHolidays.holidayDate, `${y}-12-31`),
      ));
    const missing = missingLunarHolidays(y, rows.map((r) => r.name));
    if (missing.length > 0) out.push({ year: y, names: missing });
  }
  return out;
}
