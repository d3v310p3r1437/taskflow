"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, desc, asc, gte, lte, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
// RLS: org-scoped queries run in withOrg; withOrgOrSystem → dbSystem only for a super-admin (orgId null) acting across orgs.
import { withOrg, withOrgOrSystem, type OrgTx } from "@/db/with-org";
import {
  annualLeaveRequests,
  employeeProfiles,
  employeeDisabilityRecords,
  employmentHistory,
  employeeAppointments,
  employeeLeaves,
  publicHolidays,
  users,
  orgUnits,
  positions,
  userOrgUnits,
} from "@/db/schema";
import { requireSession, requireAnyPermission, requirePermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds, getUserOrgId } from "@/lib/rbac";
import { yearlyStatsUnitFilter } from "@/lib/leave/unit-filter";
import { collectDescendantUnitIds } from "@/server/queries/org-units";
import { notify, notifyMany } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { orgPeopleOrderBy } from "@/lib/utils/employee-order";
import { calcServiceDuration } from "@/lib/utils/service-duration";
import { calcLeaveEntitlement, countWorkDays, addWorkDays, toLocalDateStr, disabilityOverlapsYear, type WorkCondition } from "@/lib/utils/leave-entitlement";
import { requestLeaveSchema, rejectLeaveSchema, grantLeaveSchema, cancelLeaveByHrSchema } from "@/lib/validators/annual-leave";
import {
  gapNextEligible, sumYearUsage, tenureEligibleFrom, violatesGapRule, violatesTenureRule,
  violatesSplitRule, isMinorOn, MIN_SPLIT_PART_DAYS, TENURE_MONTHS,
} from "@/lib/leave/eligibility";
import { ubToday } from "@/lib/utils/tz";
import { insertDelegation, endDelegationsForLeave } from "@/lib/delegation/insert";
import { log } from "@/lib/log";
import { checkConflictsCore, isBlockingConflict, primaryUnitOf } from "@/server/queries/leave-conflicts";
import { hrWriteUserIds } from "@/server/queries/hr-recipients";
import { computeHolidayRecalc } from "@/lib/leave/holiday-recalc";
import { organizations } from "@/db/schema";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// ── Types ─────────────────────────────────────────────────────────

export type LeaveEntitlementInfo = {
  entitlementDays:   number;
  usedDays:          number;
  pendingDays:       number;
  remainingDays:     number;
  serviceYears:      number;
  workCondition:     string;
  isDisabledOrMinor: boolean;
  leaveExtraDays:    number;
  eligibilityError?: string;
  eligibleFrom?:     string;
  orgHolidays:       string[];
};

export type LeaveRequestRow = {
  id:              string;
  startDate:       string;
  endDate:         string;
  workDays:        number;
  reason:          string | null;
  status:          string;
  reviewNote:      string | null;
  reviewedAt:      Date | null;
  createdAt:       Date;
  earlyTerminated: boolean;
  originalEndDate: string | null;
  employeeLastName?:  string | null;
  employeeFirstName?: string | null;
  employeeId?:        string;
  reviewerLastName?:  string | null;
  reviewerFirstName?: string | null;
};

// ── Internal helpers ──────────────────────────────────────────────

async function resolveMyProfile(userId: string) {
  const orgId = await getUserOrgId(userId);
  if (!orgId) return null;
  const [row] = await withOrg(orgId, (tx) => tx
    .select({
      id:                employeeProfiles.id,
      organizationId:    employeeProfiles.organizationId,
      workCondition:     employeeProfiles.workCondition,
      leaveExtraDays:    employeeProfiles.leaveExtraDays,
      isDisabledOrMinor: employeeProfiles.isDisabledOrMinor,
      profileStatus:     employeeProfiles.profileStatus,
      birthDate:         employeeProfiles.birthDate,
    })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.userId, userId))
    .limit(1));
  return row ?? null;
}

/** `tx`: run inside the caller's org transaction (no extra pooled connections while it holds a lock). */
async function calcServiceYears(profileId: string, orgId: string, tx?: OrgTx): Promise<number> {
  const run = <T,>(fn: (q: OrgTx) => Promise<T>): Promise<T> => (tx ? fn(tx) : withOrg(orgId, fn));
  const historyRows = await run((tx) => tx.select({
      startDate:        employmentHistory.startDate,
      endDate:          employmentHistory.endDate,
      isCurrent:        employmentHistory.isCurrent,
      isInternal:       employmentHistory.isInternal,
      positionCategory: employmentHistory.positionCategory,
    }).from(employmentHistory).where(eq(employmentHistory.employeeId, profileId)));
  const aptRows = await run((tx) => tx.select({
      appointedDate:      employeeAppointments.appointedDate,
      endDate:            employeeAppointments.endDate,
      isCurrent:          employeeAppointments.isCurrent,
      appointmentSubtype: employeeAppointments.appointmentSubtype,
    }).from(employeeAppointments).where(eq(employeeAppointments.employeeId, profileId)));
  const dur = calcServiceDuration(historyRows, aptRows);
  return Math.floor(dur.totalServiceMonths / 12);
}

/** Асиа/Улаанбаатар цагийн бүсээр өнөөдрийн он (серверийн TZ-ээс үл хамааран). */
function currentYearUB(): number {
  return Number(
    ubToday().slice(0, 4),
  );
}

/**
 * Тухайн ажилтан тухайн календарийн жилд идэвхтэй хөдөлмөрийн чадвар алдалтын
 * бичлэгтэй эсэх → байвал суурь амралт 15→20 (calcLeaveEntitlement-ийн 3-р аргумент).
 * Overlap шийдвэрийг pure disabilityOverlapsYear-аар гаргана (нэг эх сурвалж).
 */
async function hasActiveDisabilityInYear(employeeId: string, year: number, orgId: string, tx?: OrgTx): Promise<boolean> {
  const query = (q: OrgTx) => q
    .select({ startDate: employeeDisabilityRecords.startDate, endDate: employeeDisabilityRecords.endDate })
    .from(employeeDisabilityRecords)
    .where(eq(employeeDisabilityRecords.employeeId, employeeId));
  const rows = await (tx ? query(tx) : withOrg(orgId, query));
  return rows.some((r) => disabilityOverlapsYear(r.startDate, r.endDate, year));
}

/** Тухайн жилийн approved + pending хүсэлтийн ажлын өдрийн нийлбэр. */
async function getYearUsage(profileId: string, year: number, orgId: string) {
  const yearStart = `${year}-01-01`;
  const yearEnd   = `${year}-12-31`;

  const rows = await withOrg(orgId, (tx) => tx
    .select({ status: annualLeaveRequests.status, workDays: annualLeaveRequests.workDays })
    .from(annualLeaveRequests)
    .where(and(
      eq(annualLeaveRequests.employeeId, profileId),
      gte(annualLeaveRequests.startDate, yearStart),
      lte(annualLeaveRequests.startDate, yearEnd),
      inArray(annualLeaveRequests.status, ["approved", "pending"]),
    )));

  return sumYearUsage(rows);
}

/** Байгууллагын DB дахь баярын өдрүүдийг YYYY-MM-DD set болгоно. year өгвөл тухайн жилийн мэдээллийг л ачаална. */
async function getOrgHolidaySet(orgId: string, year?: number): Promise<Set<string>> {
  const rows = await db
    .select({ holidayDate: publicHolidays.holidayDate })
    .from(publicHolidays)
    .where(
      year
        ? and(
            eq(publicHolidays.organizationId, orgId),
            gte(publicHolidays.holidayDate, `${year}-01-01`),
            lte(publicHolidays.holidayDate, `${year}-12-31`),
          )
        : eq(publicHolidays.organizationId, orgId),
    );
  return new Set(rows.map((r) => r.holidayDate));
}

/** Тухайн байгууллагад хамгийн эртний томилгооны огноог буцаана. */
async function getEarliestAppointedDate(profileId: string, orgId: string): Promise<string | null> {
  const [row] = await withOrgOrSystem(orgId, (tx) => tx
    .select({ appointedDate: employeeAppointments.appointedDate })
    .from(employeeAppointments)
    .where(and(
      eq(employeeAppointments.employeeId, profileId),
      eq(employeeAppointments.organizationId, orgId),
    ))
    .orderBy(asc(employeeAppointments.appointedDate))
    .limit(1));
  return row?.appointedDate ?? null;
}

/** Сүүлийн approved ээлжийн амралтын end_date буцаана. */
async function getLastApprovedLeaveEnd(profileId: string, orgId: string, beforeDate?: string): Promise<string | null> {
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ endDate: annualLeaveRequests.endDate })
    .from(annualLeaveRequests)
    .where(and(
      eq(annualLeaveRequests.employeeId, profileId),
      eq(annualLeaveRequests.status, "approved"),
      beforeDate ? lte(annualLeaveRequests.endDate, beforeDate) : undefined,
    ))
    .orderBy(desc(annualLeaveRequests.endDate))
    .limit(1));
  return row?.endDate ?? null;
}


/** "2026-07-01" → "2026 оны 7-р сарын 1" */
function formatDateMN(s: string): string {
  return `${s.slice(0, 4)} оны ${Number(s.slice(5, 7))}-р сарын ${Number(s.slice(8, 10))}`;
}

/** Q-41: the organization's minimum gap between two annual leaves (months, 0 = off). */
async function getOrgGapMonths(orgId: string): Promise<number> {
  const [row] = await db
    .select({ m: organizations.leaveMinGapMonths })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  return row?.m ?? 0;
}

/** ХТХ 99.3/99.4: base 20 for disabled (flag or record) or under-18 on `onDate` (from the birth date). */
function baseIsTwenty(p: { isDisabledOrMinor: boolean | null; birthDate?: string | null }, disabledInYear: boolean, onDate: string) {
  return (p.isDisabledOrMinor ?? false) || disabledInYear || isMinorOn(p.birthDate ?? null, onDate);
}

// ── Eligibility (ХТХ 99.2: 6 сар; Q-41: зай — байгууллагын тохиргоо) ─────

type EligibilityResult =
  | { eligible: true }
  | { eligible: false; reason: string; eligibleFrom: string };

async function checkEligibility(profileId: string, orgId: string): Promise<EligibilityResult> {
  const today = ubToday();
  const [earliestApt, lastLeaveEnd, gapMonths] = await Promise.all([
    getEarliestAppointedDate(profileId, orgId),
    getLastApprovedLeaveEnd(profileId, orgId),
    getOrgGapMonths(orgId),
  ]);

  if (earliestApt && violatesTenureRule(earliestApt, today)) {
    return {
      eligible:     false,
      reason:       `Ажилд орсноос хойш ${TENURE_MONTHS} сар болоогүй байна.`,
      eligibleFrom: tenureEligibleFrom(earliestApt),
    };
  }
  if (lastLeaveEnd && violatesGapRule(lastLeaveEnd, today, gapMonths)) {
    return {
      eligible:     false,
      reason:       `Өмнөх амралтаас хойш ${gapMonths} сар өнгөрөөгүй байна.`,
      eligibleFrom: gapNextEligible(lastLeaveEnd, gapMonths)!,
    };
  }
  return { eligible: true };
}

/**
 * ХТХ 99.2 tenure + Q-41 gap for a leave starting on `startDate` (request, approval re-check,
 * HR grant). Mongolian messages; [] = ok. The split rule (99.8) is checked inside the
 * per-employee lock where the year's parts are read.
 */
async function tenureAndGapViolations(profileId: string, orgId: string, startDate: string): Promise<string[]> {
  const [earliestApt, lastLeaveEnd, gapMonths] = await Promise.all([
    getEarliestAppointedDate(profileId, orgId),
    getLastApprovedLeaveEnd(profileId, orgId, startDate),
    getOrgGapMonths(orgId),
  ]);
  const out: string[] = [];
  if (earliestApt && violatesTenureRule(earliestApt, startDate)) {
    out.push(`Ажилд орсноос хойш ${TENURE_MONTHS} сар ажилласны дараа ээлжийн амралтын эрх үүснэ (ХТХ 99.2) — ${formatDateMN(tenureEligibleFrom(earliestApt))}-наас`);
  }
  if (lastLeaveEnd && violatesGapRule(lastLeaveEnd, startDate, gapMonths)) {
    out.push(`Өмнөх ээлжийн амралтаас хойш ${gapMonths} сар өнгөрөөгүй байна — ${formatDateMN(gapNextEligible(lastLeaveEnd, gapMonths)!)}-аас`);
  }
  return out;
}

const SPLIT_MESSAGE = `Ээлжийн амралтыг хэсэгчлэн авахад аль нэг хэсэг нь ажлын ${MIN_SPLIT_PART_DAYS}-аас доошгүй өдөр байна (ХТХ 99.8). Энэ хүсэлтийн дараа ийм хэсэг авах боломжгүй болно.`;

/** Q-41 overlap rules for one leave: blocking result (unit cap / approved conflict pair) or null. */
async function blockingConflicts(orgId: string, profileId: string, startDate: string, endDate: string) {
  const unitId = await primaryUnitOf(profileId, orgId);
  if (!unitId) return null;
  const r = await checkConflictsCore(orgId, unitId, startDate, endDate, profileId);
  return isBlockingConflict(r) ? r : null;
}

function conflictMessage(r: NonNullable<Awaited<ReturnType<typeof blockingConflicts>>>): string {
  const parts: string[] = [];
  if (r.exceedsMax) parts.push(`нэгжид зэрэг амрах дээд тоо (${r.maxConcurrent}) хүрсэн`);
  const pairs = r.conflictPairWarnings.filter((w) => w.status === "approved").map((w) => w.name);
  if (pairs.length) parts.push(`зэрэг амрах боломжгүй хос (${pairs.join(", ")}) амарч байна`);
  return `Давхцлын дүрэм: ${parts.join("; ")}`;
}

/** LEAVE-006: tell HR about a new / withdrawn request (never the requester themself). */
function notifyHr(orgId: string, actorId: string, title: string, body: (actor: string) => string) {
  void hrWriteUserIds(orgId).then((ids) => {
    void notifyMany({ organizationId: orgId, userIds: ids, actorId, type: "leave_request_hr", title, body, link: "/leave?tab=requests" });
  }).catch((e) => console.error("[leave] HR notify failed:", e));
}

/** Q-46 for leave (decision 2026-11-18): nobody decides their own leave — another HR user or an admin does. */
const OWN_LEAVE_MESSAGE = "Өөрийн амралтын хүсэлтийг өөрөө шийдвэрлэх боломжгүй. Өөр ХН-ийн ажилтан эсвэл админ шийдвэрлэнэ.";

async function profileUserId(profileId: string, orgId: string): Promise<string | null> {
  const [row] = await withOrg(orgId, (tx) => tx.select({ userId: employeeProfiles.userId }).from(employeeProfiles)
    .where(eq(employeeProfiles.id, profileId)).limit(1));
  return row?.userId ?? null;
}

// ── Read actions ──────────────────────────────────────────────────

export async function getMyLeaveEntitlement(): Promise<LeaveEntitlementInfo> {
  await requireModule("leave");
  const session = await requireSession();
  const profile = await resolveMyProfile(session.user.id);
  if (!profile) {
    return {
      entitlementDays: 0, usedDays: 0, pendingDays: 0, remainingDays: 0,
      serviceYears: 0, workCondition: "normal", isDisabledOrMinor: false, leaveExtraDays: 0,
      orgHolidays: [],
    };
  }

  const year = currentYearUB();
  const [serviceYears, { usedDays, pendingDays }, eligibility, orgHolidaySet, disabledInYear] = await Promise.all([
    calcServiceYears(profile.id, profile.organizationId),
    getYearUsage(profile.id, year, profile.organizationId),
    checkEligibility(profile.id, profile.organizationId),
    getOrgHolidaySet(profile.organizationId, year),
    hasActiveDisabilityInYear(profile.id, year, profile.organizationId),
  ]);

  const isDisabled = baseIsTwenty(profile, disabledInYear, ubToday());
  const entitlementDays = calcLeaveEntitlement(
    serviceYears,
    (profile.workCondition ?? "normal") as WorkCondition,
    isDisabled,
    profile.leaveExtraDays ?? 0,
  );

  return {
    entitlementDays,
    usedDays,
    pendingDays,
    remainingDays:     Math.max(0, entitlementDays - usedDays - pendingDays),
    serviceYears,
    workCondition:     profile.workCondition ?? "normal",
    isDisabledOrMinor: isDisabled,
    leaveExtraDays:    profile.leaveExtraDays ?? 0,
    eligibilityError:  (eligibility.eligible || usedDays > 0) ? undefined : eligibility.reason,
    eligibleFrom:      (eligibility.eligible || usedDays > 0) ? undefined : eligibility.eligibleFrom,
    orgHolidays:       [...orgHolidaySet],
  };
}

export async function getMyLeaveRequests(): Promise<LeaveRequestRow[]> {
  await requireModule("leave");
  const session = await requireSession();
  const profile = await resolveMyProfile(session.user.id);
  if (!profile) return [];

  return withOrg(profile.organizationId, (tx) => tx
    .select({
      id:              annualLeaveRequests.id,
      startDate:       annualLeaveRequests.startDate,
      endDate:         annualLeaveRequests.endDate,
      workDays:        annualLeaveRequests.workDays,
      reason:          annualLeaveRequests.reason,
      status:          annualLeaveRequests.status,
      reviewNote:      annualLeaveRequests.reviewNote,
      reviewedAt:      annualLeaveRequests.reviewedAt,
      createdAt:       annualLeaveRequests.createdAt,
      earlyTerminated: annualLeaveRequests.earlyTerminated,
      originalEndDate: annualLeaveRequests.originalEndDate,
    })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.employeeId, profile.id))
    .orderBy(desc(annualLeaveRequests.createdAt)));
}

export async function listLeaveRequests(statusFilter?: string): Promise<LeaveRequestRow[]> {
  await requireModule("leave");
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const conditions: SQL[] = [];
  if (orgId) conditions.push(eq(annualLeaveRequests.organizationId, orgId));
  if (statusFilter) conditions.push(eq(annualLeaveRequests.status, statusFilter));

  const requestRows = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id:              annualLeaveRequests.id,
      employeeId:      annualLeaveRequests.employeeId,
      startDate:       annualLeaveRequests.startDate,
      endDate:         annualLeaveRequests.endDate,
      workDays:        annualLeaveRequests.workDays,
      reason:          annualLeaveRequests.reason,
      status:          annualLeaveRequests.status,
      reviewedBy:      annualLeaveRequests.reviewedBy,
      reviewNote:      annualLeaveRequests.reviewNote,
      reviewedAt:      annualLeaveRequests.reviewedAt,
      createdAt:       annualLeaveRequests.createdAt,
      organizationId:  annualLeaveRequests.organizationId,
      requestedBy:     annualLeaveRequests.requestedBy,
      earlyTerminated: annualLeaveRequests.earlyTerminated,
      originalEndDate: annualLeaveRequests.originalEndDate,
    })
    .from(annualLeaveRequests)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(annualLeaveRequests.createdAt)));

  if (requestRows.length === 0) return [];

  // Employee profile → userId mapping-г эхлээд fetch хийж,
  // requestedBy/reviewedBy + employee userId-г нэгтгэн нэг batch-д татна.
  // orgPeopleOrderBy-аар эрэмбэлж, эрэмбийн index-ийг эцсийн жагсаалт sort хийхэд ашиглана.
  const profileIds  = [...new Set(requestRows.map((r) => r.employeeId))];
  const profileRows = await withOrgOrSystem(orgId, (tx) => tx
    .select({ id: employeeProfiles.id, userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .where(inArray(employeeProfiles.id, profileIds))
    .orderBy(...orgPeopleOrderBy()));

  const profileToUser = new Map(profileRows.map((p) => [p.id, p.userId]));
  const employeeRank  = new Map(profileRows.map((p, i) => [p.id, i]));

  const userIds = new Set<string>();
  for (const r of requestRows) {
    userIds.add(r.requestedBy);
    if (r.reviewedBy) userIds.add(r.reviewedBy);
  }
  // Шууд олгосон амралтад requestedBy = admin тул employee userId тусад нь нэмнэ
  for (const p of profileRows) {
    userIds.add(p.userId);
  }

  const userRows = await db
    .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
    .from(users)
    .where(inArray(users.id, [...userIds]));

  const userMap = new Map(userRows.map((u) => [u.id, u]));

  return requestRows
    .map((r) => {
      const empUserId = profileToUser.get(r.employeeId);
      const empUser   = empUserId ? userMap.get(empUserId) : undefined;
      const reviewer  = r.reviewedBy ? userMap.get(r.reviewedBy) : undefined;
      return {
        id:                r.id,
        startDate:         r.startDate,
        endDate:           r.endDate,
        workDays:          r.workDays,
        reason:            r.reason,
        status:            r.status,
        reviewNote:        r.reviewNote,
        reviewedAt:        r.reviewedAt,
        createdAt:         r.createdAt,
        earlyTerminated:   r.earlyTerminated,
        originalEndDate:   r.originalEndDate,
        employeeId:        r.employeeId,
        employeeLastName:  empUser?.lastName ?? null,
        employeeFirstName: empUser?.firstName ?? null,
        reviewerLastName:  reviewer?.lastName ?? null,
        reviewerFirstName: reviewer?.firstName ?? null,
      };
    })
    .sort((a, b) => (employeeRank.get(a.employeeId) ?? Infinity) - (employeeRank.get(b.employeeId) ?? Infinity));
}

// ── Write actions ─────────────────────────────────────────────────

export async function requestLeave(input: unknown): Promise<ActionResult> {
  await requireModule("leave");
  const session = await requireSession();
  const profile = await resolveMyProfile(session.user.id);
  if (!profile) {
    return { ok: false, error: "Ажилтны профайл олдсонгүй. HR-тэй холбогдоно уу." };
  }
  if (profile.profileStatus === "archive") {
    return { ok: false, error: "Архивласан ажилтан амралт хүсэх боломжгүй." };
  }
  if (profile.profileStatus === "on_leave") {
    return { ok: false, error: "Та одоо чөлөөтэй байгаа тул шинэ амралт хүсэх боломжгүй." };
  }

  const parsed = requestLeaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { startDate, workDays, reason, substituteUserId } = parsed.data;
  if (substituteUserId) {
    if (substituteUserId === session.user.id) {
      return { ok: false, error: "Өөрийгөө орлогчоор сонгох боломжгүй.", fieldErrors: { substituteUserId: "Өөрийгөө орлогчоор сонгох боломжгүй." } };
    }
    const [sub] = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.id, substituteUserId), eq(users.organizationId, profile.organizationId), eq(users.isActive, true)))
      .limit(1);
    if (!sub) return { ok: false, error: "Орлогч идэвхтэй ажилтан байх ёстой.", fieldErrors: { substituteUserId: "Орлогч идэвхтэй ажилтан байх ёстой." } };
  }

  // ── 1–2. ХТХ 99.2 эрх (6 сар) + Q-41 зай — эхлэх өдрөөр (ХАТУУ) ───────
  const ruleErrors = await tenureAndGapViolations(profile.id, profile.organizationId, startDate);
  if (ruleErrors.length > 0) return { ok: false, error: ruleErrors.join(". ") + "." };

  // ── 3. Canonical end_date тооцоолох ─────────────────────────
  const leaveYear   = Number(startDate.slice(0, 4));
  const orgHolidays = await getOrgHolidaySet(profile.organizationId, leaveYear);
  const start       = new Date(startDate + "T00:00:00");
  const endDate     = toLocalDateStr(addWorkDays(start, workDays, orgHolidays));

  // Q-41: overlap rules block the employee's own request (HR may still grant / approve over them)
  const conflict = await blockingConflicts(profile.organizationId, profile.id, startDate, endDate);
  if (conflict) return { ok: false, error: `${conflictMessage(conflict)}. ХН-тэй холбогдоно уу.` };

  // Он дамнах хамгаалалт
  if (endDate.slice(0, 4) !== startDate.slice(0, 4)) {
    return { ok: false, error: "Амралт он дамнаж байна. Хоногоо багасгана уу." };
  }

  const year = leaveYear;
  const [serviceYears, disabledInYear] = await Promise.all([
    calcServiceYears(profile.id, profile.organizationId),
    hasActiveDisabilityInYear(profile.id, year, profile.organizationId),
  ]);
  const entitlementDays = calcLeaveEntitlement(
    serviceYears,
    (profile.workCondition ?? "normal") as WorkCondition,
    baseIsTwenty(profile, disabledInYear, startDate),
    profile.leaveExtraDays ?? 0,
  );

  // ── 4. Эрхийн хязгаар + давхцал шалгалт (transaction дотор lock) ─
  let newLeaveId: string | undefined;
  try {
    await withOrg(profile.organizationId, async (tx) => {
      // Нэг ажилтны concurrent хүсэлтийг serialization хийнэ
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${profile.id})::bigint)`);

      const rows = await tx
        .select({ status: annualLeaveRequests.status, workDays: annualLeaveRequests.workDays })
        .from(annualLeaveRequests)
        .where(and(
          eq(annualLeaveRequests.employeeId, profile.id),
          gte(annualLeaveRequests.startDate, `${year}-01-01`),
          lte(annualLeaveRequests.startDate, `${year}-12-31`),
          inArray(annualLeaveRequests.status, ["approved", "pending"]),
        ));

      const { usedDays, pendingDays } = sumYearUsage(rows);

      if (usedDays + pendingDays + workDays > entitlementDays) {
        const available = Math.max(0, entitlementDays - usedDays - pendingDays);
        throw new Error(`OVER_LIMIT:${available}`);
      }
      // ХТХ 99.8: keep a ≥10-day part possible
      if (violatesSplitRule({
        workDays, entitlement: entitlementDays, usedOrPending: usedDays + pendingDays,
        hasLongPart: rows.some((r) => r.workDays >= MIN_SPLIT_PART_DAYS),
      })) throw new Error("SPLIT");

      // Огнооны давхцал шалгалт
      const [overlap] = await tx
        .select({ id: annualLeaveRequests.id })
        .from(annualLeaveRequests)
        .where(and(
          eq(annualLeaveRequests.employeeId, profile.id),
          inArray(annualLeaveRequests.status, ["approved", "pending"]),
          lte(annualLeaveRequests.startDate, endDate),
          gte(annualLeaveRequests.endDate, startDate),
        ))
        .limit(1);
      if (overlap) throw new Error("OVERLAP");

      const [newLeave] = await tx.insert(annualLeaveRequests).values({
        organizationId: profile.organizationId,
        employeeId:     profile.id,
        requestedBy:    session.user.id,
        startDate,
        endDate,
        workDays,
        reason: reason ?? null,
        substituteUserId: substituteUserId ?? null,
        status: "pending",
      }).returning({ id: annualLeaveRequests.id });
      newLeaveId = newLeave.id;
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("OVER_LIMIT:")) {
      const available = msg.split(":")[1];
      return {
        ok: false,
        error: `Үлдэгдэл амралтын эрх хүрэлцэхгүй байна. Боломжтой: ${available} өдөр (pending хүсэлт оролцуулан), хүссэн: ${workDays} өдөр.`,
      };
    }
    if (msg === "OVERLAP") {
      return { ok: false, error: "Сонгосон хугацаанд өөр амралтын хүсэлт байна." };
    }
    if (msg === "SPLIT") return { ok: false, error: SPLIT_MESSAGE };
    throw err;
  }

  notifyHr(profile.organizationId, session.user.id, "Ээлжийн амралтын шинэ хүсэлт",
    (actor) => `${actor} ${startDate}-нээс ${workDays} өдрийн ээлжийн амралт хүслээ.`);

  void writeAuditLog({
    organizationId: profile.organizationId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "leave.requested",
    targetType:     "leave_request",
    targetId:       newLeaveId,
    summary:        `Ээлжийн амралтын хүсэлт гаргагдлаа (${startDate} — ${workDays} өдөр)`,
    metadata:       { startDate, workDays, hasReason: !!reason },
  });

  revalidatePath("/leave", "layout");
  return { ok: true, data: undefined };
}

export async function approveLeaveRequest(
  id: string,
  /** Q-41: HR saw the overlap-rule conflict and approves anyway */
  overrideConflicts = false,
): Promise<ActionResult> {
  await requireModule("leave");
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const [req] = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id:             annualLeaveRequests.id,
      organizationId: annualLeaveRequests.organizationId,
      employeeId:     annualLeaveRequests.employeeId,
      startDate:      annualLeaveRequests.startDate,
      endDate:        annualLeaveRequests.endDate,
      substituteUserId: annualLeaveRequests.substituteUserId,
      workDays:       annualLeaveRequests.workDays,
      status:         annualLeaveRequests.status,
    })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.id, id))
    .limit(1));

  if (!req) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (orgId && req.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (req.status !== "pending") return { ok: false, error: "Зөвхөн хүлээгдэж буй хүсэлтийг батлах боломжтой." };
  if ((await profileUserId(req.employeeId, req.organizationId)) === session.user.id) return { ok: false, error: OWN_LEAVE_MESSAGE };

  // Q-41: rules are re-checked at approval (time passed / settings changed since the request)
  const ruleErrors = await tenureAndGapViolations(req.employeeId, req.organizationId, req.startDate);
  if (ruleErrors.length > 0) return { ok: false, error: ruleErrors.join(". ") + "." };
  if (!overrideConflicts) {
    const conflict = await blockingConflicts(req.organizationId, req.employeeId, req.startDate, req.endDate);
    if (conflict) return { ok: false, error: `${conflictMessage(conflict)}. Үргэлжлүүлэх үү?`, isWarning: true };
  }

  // work_days нь хүсэлт үед тогтоогдсон — дахин тооцоолохгүй (баяр өөрчлөгдсөн бол recalcLeaveEndDate аль хэдийн шинэчилсэн)

  // Balance check + status update — нэг transaction дотор (concurrent approve/grant → overbooking хаана)
  // Entitlement тооцоо advisory lock-ийн дараа (concurrent empProfile өөрчлөлтөд хуучин утга хэрэглэхгүйн тулд)
  const txResult = await withOrg(req.organizationId, async (tx) => {
    // request/approve/grant гурав нэг lock domain дотор serialize болно
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${req.employeeId})::bigint)`);

    // Status дахин шалгах: хоёр зэрэг батлалтын үед нэг нь энд зогсоно
    const [current] = await tx
      .select({ status: annualLeaveRequests.status })
      .from(annualLeaveRequests)
      .where(eq(annualLeaveRequests.id, id))
      .limit(1);

    if (!current || current.status !== "pending") {
      return { ok: false as const, error: "Хүсэлт аль хэдийн шийдэгдсэн байна." };
    }

    // Entitlement тооцоо lock-ийн дараа, tx snapshot дотор
    const empProfileRow = await tx
      .select({
        workCondition:     employeeProfiles.workCondition,
        leaveExtraDays:    employeeProfiles.leaveExtraDays,
        isDisabledOrMinor: employeeProfiles.isDisabledOrMinor,
        birthDate:         employeeProfiles.birthDate,
      })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.id, req.employeeId))
      .limit(1)
      .then((r) => r[0]);

    const leaveYear = Number(req.startDate.slice(0, 4));
    let entitlement: number | null = null;
    if (empProfileRow) {
      // 8b review: same transaction, sequentially — no extra connections while the advisory lock is held
      const serviceYears = await calcServiceYears(req.employeeId, req.organizationId, tx);
      const disabledInYear = await hasActiveDisabilityInYear(req.employeeId, leaveYear, req.organizationId, tx);
      entitlement = calcLeaveEntitlement(
        serviceYears,
        (empProfileRow.workCondition ?? "normal") as WorkCondition,
        baseIsTwenty(empProfileRow, disabledInYear, req.startDate),
        empProfileRow.leaveExtraDays ?? 0,
      );
    }

    if (entitlement !== null) {
      // ХТХ 99.8 re-check against the other approved/pending parts of the year
      const otherParts = await tx
        .select({ workDays: annualLeaveRequests.workDays })
        .from(annualLeaveRequests)
        .where(and(
          eq(annualLeaveRequests.employeeId, req.employeeId),
          inArray(annualLeaveRequests.status, ["approved", "pending"]),
          gte(annualLeaveRequests.startDate, `${leaveYear}-01-01`),
          lte(annualLeaveRequests.startDate, `${leaveYear}-12-31`),
          sql`${annualLeaveRequests.id} <> ${id}`,
        ));
      if (violatesSplitRule({
        workDays: req.workDays, entitlement,
        usedOrPending: otherParts.reduce((s, r) => s + r.workDays, 0),
        hasLongPart: otherParts.some((r) => r.workDays >= MIN_SPLIT_PART_DAYS),
      })) return { ok: false as const, error: SPLIT_MESSAGE };

      const approvedRows = await tx
        .select({ workDays: annualLeaveRequests.workDays })
        .from(annualLeaveRequests)
        .where(and(
          eq(annualLeaveRequests.employeeId, req.employeeId),
          eq(annualLeaveRequests.status, "approved"),
          gte(annualLeaveRequests.startDate, `${leaveYear}-01-01`),
          lte(annualLeaveRequests.startDate, `${leaveYear}-12-31`),
        ));
      const alreadyApproved = approvedRows.reduce((s, r) => s + r.workDays, 0);
      if (alreadyApproved + req.workDays > entitlement) {
        return {
          ok: false as const,
          error: `Ажилтны амралтын эрх хүрэлцэхгүй байна. Батлагдсан: ${alreadyApproved} өдөр, эрх: ${entitlement} өдөр.`,
        };
      }
    }

    // LEAVE-003: a pending request follows the current holiday list — its end date is recomputed now
    const holidayPatch = computeHolidayRecalc(
      { startDate: req.startDate, endDate: req.endDate, workDays: req.workDays, earlyTerminated: false },
      await getOrgHolidaySet(req.organizationId, leaveYear),
    ) ?? {};

    // LEAVE-005: decide only a still-pending request (concurrent approve/reject/cancel)
    const [approved] = await tx
      .update(annualLeaveRequests)
      .set({ status: "approved", ...holidayPatch, reviewedBy: session.user.id, reviewedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(annualLeaveRequests.id, id), eq(annualLeaveRequests.status, "pending")))
      .returning({ id: annualLeaveRequests.id, endDate: annualLeaveRequests.endDate });
    if (!approved) return { ok: false as const, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

    return { ok: true as const, endDate: approved.endDate };
  });

  if (!txResult.ok) return txResult;

  const [profile] = await withOrg(req.organizationId, (tx) => tx
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, req.employeeId))
    .limit(1));

  void writeAuditLog({
    organizationId: req.organizationId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "leave.approved",
    targetType:     "leave_request",
    targetId:       id,
    summary:        `Ээлжийн амралтын хүсэлт зөвшөөрөгдлөө`,
  });

  if (profile?.userId) {
    void notify({
      organizationId: req.organizationId,
      userId:         profile.userId,
      actorId:        session.user.id,
      type:           "leave_approved",
      title:          "Ээлжийн амралт зөвшөөрөгдлөө",
      body:           (actor) => `${actor} таны ээлжийн амралтын хүсэлтийг зөвшөөрлөө.`,
      link:           "/leave?tab=my",
    });
  }

  // RM-04: the substitute chosen with the request covers the leave dates (from today if already begun).
  // A clash with an existing substitute never blocks the approval — the approver is told instead.
  if (req.substituteUserId && profile?.userId) {
    const today = ubToday();
    const res = await insertDelegation({
      orgId: req.organizationId,
      actorId: session.user.id,
      delegatorId: profile.userId,
      delegateId: req.substituteUserId,
      startsOn: req.startDate > today ? req.startDate : today,
      endsOn: txResult.endDate,
      note: "Ээлжийн амралт",
      source: "leave",
      leaveRequestId: id,
    }).catch(() => ({ ok: false as const, error: "Орлогч томилоход алдаа гарлаа." }));
    if (!res.ok) {
      void notify({
        organizationId: req.organizationId,
        userId:         session.user.id,
        actorId:        profile.userId,
        type:           "delegation",
        title:          "Орлогч автоматаар томилогдсонгүй",
        body:           `Амралт батлагдсан ч сонгосон орлогчийг томилж чадсангүй: ${res.error}`,
        link:           `/hr/${profile.userId}`,
      });
    }
  }

  revalidatePath("/leave", "layout");
  return { ok: true, data: undefined };
}

export async function rejectLeaveRequest(input: unknown): Promise<ActionResult> {
  await requireModule("leave");
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const parsed = rejectLeaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { id, reviewNote } = parsed.data;

  const [req] = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id:             annualLeaveRequests.id,
      organizationId: annualLeaveRequests.organizationId,
      employeeId:     annualLeaveRequests.employeeId,
      status:         annualLeaveRequests.status,
    })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.id, id))
    .limit(1));

  if (!req) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (orgId && req.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (req.status !== "pending") return { ok: false, error: "Зөвхөн хүлээгдэж буй хүсэлтийг татгалзах боломжтой." };
  if ((await profileUserId(req.employeeId, req.organizationId)) === session.user.id) return { ok: false, error: OWN_LEAVE_MESSAGE };

  const [rejected] = await withOrg(req.organizationId, (tx) => tx
    .update(annualLeaveRequests)
    .set({ status: "rejected", reviewedBy: session.user.id, reviewedAt: new Date(), reviewNote, updatedAt: new Date() })
    .where(and(eq(annualLeaveRequests.id, id), eq(annualLeaveRequests.status, "pending")))
    .returning({ id: annualLeaveRequests.id }));
  if (!rejected) return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  const [profile] = await withOrg(req.organizationId, (tx) => tx
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, req.employeeId))
    .limit(1));

  void writeAuditLog({
    organizationId: req.organizationId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "leave.rejected",
    targetType:     "leave_request",
    targetId:       id,
    summary:        `Ээлжийн амралтын хүсэлт татгалзагдлаа`,
    metadata:       { hasNote: !!reviewNote },
  });

  if (profile?.userId) {
    void notify({
      organizationId: req.organizationId,
      userId:         profile.userId,
      actorId:        session.user.id,
      type:           "leave_rejected",
      title:          "Ээлжийн амралтын хүсэлт татгалзагдлаа",
      body:           (actor) => `${actor} таны ээлжийн амралтын хүсэлтийг татгалзлаа. Шалтгаан: ${reviewNote}`,
      link:           "/leave?tab=my",
    });
  }

  revalidatePath("/leave", "layout");
  return { ok: true, data: undefined };
}

// ── Calendar ──────────────────────────────────────────────────────

export type LeaveCalendarEntry = {
  id:         string;
  userId:     string;
  profileId:  string;
  lastName:   string;
  firstName:  string;
  unitId:     string | null;
  unitName:   string | null;
  startDate:  string;
  endDate:    string;
  source:     "annual" | "lifecycle";
  leaveType?: string;
  workDays?:  number;
};

export async function getLeaveCalendarData(params: {
  year:    number;
  month:   number;
  unitId?: string;
}): Promise<{ entries: LeaveCalendarEntry[]; orgHolidays: string[] }> {
  const { session, grantedKeys } = await requireAnyPermission(["leave:read", "leave:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();
  const isScoped   = !superAdmin && !grantedKeys.includes("leave:read") && grantedKeys.includes("leave:read:unit");

  let scopeUnitIds: string[] | null = null;
  if (isScoped && orgId) {
    scopeUnitIds = await getUnitScopeIds(session.user.id, orgId);
  }

  const { year, month, unitId } = params;

  // Effective unit set for in-memory filtering (scope + optional client filter, intersected)
  let effectiveUnitSet: Set<string> | null = null;
  if (unitId || scopeUnitIds) {
    let selected: string[] | null = null;
    if (unitId && orgId) {
      selected = await collectDescendantUnitIds(orgId, [unitId]);
    }
    const base = selected ?? scopeUnitIds ?? null;
    if (base && scopeUnitIds) {
      const scopeSet = new Set(scopeUnitIds);
      effectiveUnitSet = new Set((selected ?? base).filter((id) => scopeSet.has(id)));
    } else if (base) {
      effectiveUnitSet = new Set(base);
    }
  }

  const pad        = (n: number) => String(n).padStart(2, "0");
  const monthStart = `${year}-${pad(month)}-01`;
  const lastDay    = new Date(year, month, 0).getDate();
  const monthEnd   = `${year}-${pad(month)}-${pad(lastDay)}`;

  const orgAnnualCond = orgId
    ? and(eq(annualLeaveRequests.organizationId, orgId), eq(annualLeaveRequests.status, "approved"),
        lte(annualLeaveRequests.startDate, monthEnd), gte(annualLeaveRequests.endDate, monthStart))
    : and(eq(annualLeaveRequests.status, "approved"),
        lte(annualLeaveRequests.startDate, monthEnd), gte(annualLeaveRequests.endDate, monthStart));

  const lifecycleEndCond = or(
    isNull(employeeLeaves.actualEndDate),
    gte(employeeLeaves.actualEndDate, monthStart),
  );
  const orgLifecycleCond = orgId
    ? and(eq(employeeLeaves.organizationId, orgId), eq(employeeLeaves.status, "active"),
        lte(employeeLeaves.startDate, monthEnd), lifecycleEndCond)
    : and(eq(employeeLeaves.status, "active"), lte(employeeLeaves.startDate, monthEnd), lifecycleEndCond);

  const [annualRows, lifecycleRows, orgHolidaySet] = await Promise.all([
    withOrgOrSystem(orgId, (tx) => tx.select({
      id: annualLeaveRequests.id, employeeId: annualLeaveRequests.employeeId,
      startDate: annualLeaveRequests.startDate, endDate: annualLeaveRequests.endDate,
      workDays: annualLeaveRequests.workDays,
    }).from(annualLeaveRequests).where(orgAnnualCond)),

    withOrgOrSystem(orgId, (tx) => tx.select({
      id: employeeLeaves.id, profileId: employeeLeaves.profileId,
      startDate: employeeLeaves.startDate, expectedEndDate: employeeLeaves.expectedEndDate,
      actualEndDate: employeeLeaves.actualEndDate, leaveType: employeeLeaves.leaveType,
    }).from(employeeLeaves).where(orgLifecycleCond)),
    orgId ? getOrgHolidaySet(orgId, year) : Promise.resolve(new Set<string>()),
  ]);

  const filteredLifecycle = lifecycleRows.filter((r) => {
    const endDate = r.actualEndDate ?? r.expectedEndDate;
    return !endDate || endDate >= monthStart;
  });

  const profileIds = new Set<string>([
    ...annualRows.map((r) => r.employeeId),
    ...filteredLifecycle.map((r) => r.profileId),
  ]);
  if (profileIds.size === 0) return { entries: [], orgHolidays: [...orgHolidaySet] };
  const profileIdArr = [...profileIds];

  const [profileRows, aptRows] = await Promise.all([
    withOrgOrSystem(orgId, (tx) => tx.select({
      id: employeeProfiles.id, userId: employeeProfiles.userId,
      lastName: users.lastName, firstName: users.firstName,
    })
    .from(employeeProfiles)
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .where(inArray(employeeProfiles.id, profileIdArr))
    .orderBy(...orgPeopleOrderBy())),

    withOrgOrSystem(orgId, (tx) => tx.select({
      employeeId: employeeAppointments.employeeId,
      orgUnitId: employeeAppointments.orgUnitId,
      appointmentSubtype: employeeAppointments.appointmentSubtype,
      unitName: orgUnits.name,
    })
    .from(employeeAppointments)
    .leftJoin(orgUnits, eq(employeeAppointments.orgUnitId, orgUnits.id))
    .where(and(inArray(employeeAppointments.employeeId, profileIdArr), eq(employeeAppointments.isCurrent, true)))),
  ]);

  const profileMap  = new Map(profileRows.map((p) => [p.id, p]));
  const employeeRank = new Map(profileRows.map((p, i) => [p.id, i]));
  const unitMap    = new Map<string, { unitId: string | null; unitName: string | null }>();
  for (const apt of aptRows) {
    const existing = unitMap.get(apt.employeeId);
    if (!existing || apt.appointmentSubtype === "undsen") {
      unitMap.set(apt.employeeId, { unitId: apt.orgUnitId ?? null, unitName: apt.unitName ?? null });
    }
  }

  const result: LeaveCalendarEntry[] = [];
  for (const r of annualRows) {
    const profile = profileMap.get(r.employeeId);
    if (!profile) continue;
    const unit = unitMap.get(r.employeeId) ?? { unitId: null, unitName: null };
    if (effectiveUnitSet && !effectiveUnitSet.has(unit.unitId ?? "")) continue;
    result.push({
      id: r.id, userId: profile.userId, profileId: r.employeeId,
      lastName: profile.lastName ?? "", firstName: profile.firstName ?? "",
      unitId: unit.unitId, unitName: unit.unitName,
      startDate: r.startDate, endDate: r.endDate,
      source: "annual", workDays: r.workDays,
    });
  }
  for (const r of filteredLifecycle) {
    const profile = profileMap.get(r.profileId);
    if (!profile) continue;
    const unit = unitMap.get(r.profileId) ?? { unitId: null, unitName: null };
    if (effectiveUnitSet && !effectiveUnitSet.has(unit.unitId ?? "")) continue;
    result.push({
      id: r.id, userId: profile.userId, profileId: r.profileId,
      lastName: profile.lastName ?? "", firstName: profile.firstName ?? "",
      unitId: unit.unitId, unitName: unit.unitName,
      startDate: r.startDate, endDate: r.actualEndDate ?? r.expectedEndDate ?? "9999-12-31",
      source: "lifecycle", leaveType: r.leaveType ?? undefined,
    });
  }
  result.sort((a, b) => (employeeRank.get(a.profileId) ?? Infinity) - (employeeRank.get(b.profileId) ?? Infinity));
  return { entries: result, orgHolidays: [...orgHolidaySet] };
}

// ── Leave balance table ───────────────────────────────────────────

export type LeaveBalanceRow = {
  profileId:       string;
  userId:          string;
  lastName:        string;
  firstName:       string;
  unitId:          string | null;
  unitName:        string | null;
  positionId:      string | null;
  positionName:    string | null;
  entitlementDays: number;
  usedDays:        number;
  pendingDays:     number;
  remainingDays:   number;
  serviceYears:    number;
};

export async function getAllLeaveBalances(unitId?: string): Promise<LeaveBalanceRow[]> {
  const { session, grantedKeys } = await requireAnyPermission(["leave:read", "leave:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();
  const isScoped   = !superAdmin && !grantedKeys.includes("leave:read") && grantedKeys.includes("leave:read:unit");

  // Compute effective unit filter: intersect client selection with scope
  let effectiveUnitSet: Set<string> | null = null;
  if (isScoped && orgId) {
    const scopeIds = await getUnitScopeIds(session.user.id, orgId);
    if (unitId) {
      const selected = await collectDescendantUnitIds(orgId, [unitId]);
      const scopeSet = new Set(scopeIds);
      effectiveUnitSet = new Set(selected.filter((id) => scopeSet.has(id)));
    } else {
      effectiveUnitSet = new Set(scopeIds);
    }
  } else if (unitId && orgId) {
    effectiveUnitSet = new Set(await collectDescendantUnitIds(orgId, [unitId]));
  }

  // Batch-fetch design: one query per data type then assemble in memory.
  // Safe at current scale (~200 active employees). Add pagination if > 1000.
  const profileRows = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id: employeeProfiles.id, userId: employeeProfiles.userId,
      lastName: users.lastName, firstName: users.firstName,
      workCondition: employeeProfiles.workCondition,
      isDisabledOrMinor: employeeProfiles.isDisabledOrMinor,
      leaveExtraDays: employeeProfiles.leaveExtraDays,
      organizationId: employeeProfiles.organizationId,
    })
    .from(employeeProfiles)
    .innerJoin(users, eq(employeeProfiles.userId, users.id))
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .where(and(
      orgId ? eq(employeeProfiles.organizationId, orgId) : undefined,
      eq(employeeProfiles.profileStatus, "active"),
    ))
    .orderBy(...orgPeopleOrderBy())
    .limit(1000));

  if (profileRows.length === 0) return [];
  const allProfileIds = profileRows.map((p) => p.id);
  const currentYear   = currentYearUB();

  // Unique org IDs to fetch holidays per org
  const uniqueOrgIds = [...new Set(profileRows.map((p) => p.organizationId))];
  const [allHistory, allApts, usageRows, disabilityRows, ...holidaySets] = await Promise.all([
    withOrgOrSystem(orgId, (tx) => tx.select({
      employeeId: employmentHistory.employeeId,
      startDate: employmentHistory.startDate, endDate: employmentHistory.endDate,
      isCurrent: employmentHistory.isCurrent, isInternal: employmentHistory.isInternal,
      positionCategory: employmentHistory.positionCategory,
    }).from(employmentHistory).where(inArray(employmentHistory.employeeId, allProfileIds))),

    withOrgOrSystem(orgId, (tx) => tx.select({
      employeeId: employeeAppointments.employeeId,
      appointedDate: employeeAppointments.appointedDate, endDate: employeeAppointments.endDate,
      isCurrent: employeeAppointments.isCurrent, appointmentSubtype: employeeAppointments.appointmentSubtype,
      orgUnitId: employeeAppointments.orgUnitId, positionId: employeeAppointments.positionId,
    }).from(employeeAppointments).where(inArray(employeeAppointments.employeeId, allProfileIds))),

    withOrgOrSystem(orgId, (tx) => tx.select({
      employeeId: annualLeaveRequests.employeeId,
      status: annualLeaveRequests.status, workDays: annualLeaveRequests.workDays,
    })
    .from(annualLeaveRequests)
    .where(and(
      inArray(annualLeaveRequests.employeeId, allProfileIds),
      inArray(annualLeaveRequests.status, ["approved", "pending"]),
      gte(annualLeaveRequests.startDate, `${currentYear}-01-01`),
      lte(annualLeaveRequests.startDate, `${currentYear}-12-31`),
    ))),

    // Бүх ажилтны хөдөлмөрийн чадвар алдалтын бичлэг — НЭГ query (N+1 биш).
    withOrgOrSystem(orgId, (tx) => tx.select({
      employeeId: employeeDisabilityRecords.employeeId,
      startDate:  employeeDisabilityRecords.startDate,
      endDate:    employeeDisabilityRecords.endDate,
    }).from(employeeDisabilityRecords).where(inArray(employeeDisabilityRecords.employeeId, allProfileIds))),

    ...uniqueOrgIds.map((oid) => getOrgHolidaySet(oid)),
  ]);

  const orgHolidayMap = new Map<string, Set<string>>();
  uniqueOrgIds.forEach((oid, i) => orgHolidayMap.set(oid, holidaySets[i] as Set<string>));

  const unitIdSet = new Set(allApts.map((a) => a.orgUnitId).filter(Boolean) as string[]);
  const posIdSet  = new Set(allApts.map((a) => a.positionId).filter(Boolean) as string[]);
  const [unitRows, posRows] = await Promise.all([
    unitIdSet.size > 0
      ? db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits).where(inArray(orgUnits.id, [...unitIdSet]))
      : Promise.resolve([]),
    posIdSet.size > 0
      ? db.select({ id: positions.id, name: positions.name }).from(positions).where(inArray(positions.id, [...posIdSet]))
      : Promise.resolve([]),
  ]);
  const unitNameMap = new Map(unitRows.map((u) => [u.id, u.name]));
  const posNameMap  = new Map(posRows.map((p) => [p.id, p.name]));

  const historyByProfile = new Map<string, typeof allHistory>();
  for (const h of allHistory) {
    const arr = historyByProfile.get(h.employeeId) ?? [];
    arr.push(h);
    historyByProfile.set(h.employeeId, arr);
  }
  const aptsByProfile = new Map<string, typeof allApts>();
  for (const a of allApts) {
    const arr = aptsByProfile.get(a.employeeId) ?? [];
    arr.push(a);
    aptsByProfile.set(a.employeeId, arr);
  }
  const usageByProfile = new Map<string, { usedDays: number; pendingDays: number }>();
  for (const u of usageRows) {
    const cur = usageByProfile.get(u.employeeId) ?? { usedDays: 0, pendingDays: 0 };
    if (u.status === "approved") cur.usedDays    += u.workDays;
    else                         cur.pendingDays += u.workDays;
    usageByProfile.set(u.employeeId, cur);
  }

  // Тухайн жилд идэвхтэй хөдөлмөрийн чадвар алдалттай ажилтнууд (нэг эх сурвалж: pure overlap).
  const disabledSet = new Set<string>();
  for (const d of disabilityRows) {
    if (disabilityOverlapsYear(d.startDate, d.endDate, currentYear)) disabledSet.add(d.employeeId);
  }

  const result: LeaveBalanceRow[] = [];
  for (const p of profileRows) {
    const apts = aptsByProfile.get(p.id) ?? [];
    const currentApts = apts.filter((a) => a.isCurrent).sort((a, b) =>
      (a.appointmentSubtype === "undsen" ? 0 : 1) - (b.appointmentSubtype === "undsen" ? 0 : 1)
    );
    const primaryApt = currentApts[0] ?? null;
    const empUnitId  = primaryApt?.orgUnitId ?? null;
    const empPosId   = primaryApt?.positionId ?? null;

    if (effectiveUnitSet && !effectiveUnitSet.has(empUnitId ?? "")) continue;

    const history = historyByProfile.get(p.id) ?? [];
    const { totalServiceMonths } = calcServiceDuration(history, apts);
    const serviceYears    = Math.floor(totalServiceMonths / 12);
    const entitlementDays = calcLeaveEntitlement(
      serviceYears, (p.workCondition ?? "normal") as WorkCondition,
      (p.isDisabledOrMinor ?? false) || disabledSet.has(p.id), p.leaveExtraDays ?? 0,
    );
    const usage = usageByProfile.get(p.id) ?? { usedDays: 0, pendingDays: 0 };

    result.push({
      profileId: p.id, userId: p.userId,
      lastName: p.lastName ?? "", firstName: p.firstName ?? "",
      unitId: empUnitId, unitName: empUnitId ? (unitNameMap.get(empUnitId) ?? null) : null,
      positionId: empPosId, positionName: empPosId ? (posNameMap.get(empPosId) ?? null) : null,
      entitlementDays, usedDays: usage.usedDays, pendingDays: usage.pendingDays,
      remainingDays: Math.max(0, entitlementDays - usage.usedDays - usage.pendingDays),
      serviceYears,
    });
  }
  return result;
}

// ── HR direct grant ───────────────────────────────────────────────

export async function grantLeaveDirectly(input: unknown): Promise<ActionResult> {
  await requireModule("leave");
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const parsed = grantLeaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { employeeId, startDate, endDate, reason, forceOverride } = parsed.data;

  const [profile] = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id: employeeProfiles.id, organizationId: employeeProfiles.organizationId,
      userId: employeeProfiles.userId, workCondition: employeeProfiles.workCondition,
      isDisabledOrMinor: employeeProfiles.isDisabledOrMinor, leaveExtraDays: employeeProfiles.leaveExtraDays,
      birthDate: employeeProfiles.birthDate,
    })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, employeeId))
    .limit(1));

  if (!profile) return { ok: false, error: "Ажилтны профайл олдсонгүй." };
  if (orgId && profile.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (profile.userId === session.user.id) return { ok: false, error: OWN_LEAVE_MESSAGE };

  // ── Он дамнахгүй (ХАТУУ — HR ч давж болохгүй) ───────────────
  if (startDate.slice(0, 4) !== endDate.slice(0, 4)) {
    return { ok: false, error: "Ээлжийн амралт нэг календарийн жилд багтах ёстой. Он дамнасан огноо зааж болохгүй." };
  }

  // ── ХТХ 99.2 / Q-41 зай / давхцал — HR-д анхааруулга (forceOverride-оор давна) ──
  if (!forceOverride) {
    const warnings = await tenureAndGapViolations(profile.id, profile.organizationId, startDate);
    const conflict = await blockingConflicts(profile.organizationId, profile.id, startDate, endDate);
    if (conflict) warnings.push(conflictMessage(conflict));
    if (warnings.length > 0) {
      return {
        ok:        false,
        error:     warnings.join(". ") + ". Үргэлжлүүлэх үү?",
        isWarning: true,
      };
    }
  }

  const year            = Number(startDate.slice(0, 4));
  const orgHolidays     = await getOrgHolidaySet(profile.organizationId, year);
  const workDays        = countWorkDays(
    new Date(startDate + "T00:00:00"),
    new Date(endDate   + "T00:00:00"),
    orgHolidays,
  );
  if (workDays <= 0) return { ok: false, error: "Сонгосон хугацаанд ажлын өдөр байхгүй байна." };

  // Canonical end_date: work_days-аар дахин тооцоолж хадгална
  const canonicalEnd = toLocalDateStr(addWorkDays(new Date(startDate + "T00:00:00"), workDays, orgHolidays));
  if (canonicalEnd.slice(0, 4) !== startDate.slice(0, 4)) {
    return { ok: false, error: "Амралт он дамнаж байна. Хоногоо багасгана уу." };
  }

  const [serviceYears, disabledInYear] = await Promise.all([
    calcServiceYears(profile.id, profile.organizationId),
    hasActiveDisabilityInYear(profile.id, year, profile.organizationId),
  ]);
  const entitlementDays = calcLeaveEntitlement(
    serviceYears, (profile.workCondition ?? "normal") as WorkCondition,
    baseIsTwenty(profile, disabledInYear, startDate), profile.leaveExtraDays ?? 0,
  );

  try {
    await withOrg(profile.organizationId, async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${profile.id})::bigint)`);

      const rows = await tx
        .select({ workDays: annualLeaveRequests.workDays })
        .from(annualLeaveRequests)
        .where(and(
          eq(annualLeaveRequests.employeeId, profile.id),
          inArray(annualLeaveRequests.status, ["approved", "pending"]),
          gte(annualLeaveRequests.startDate, `${year}-01-01`),
          lte(annualLeaveRequests.startDate, `${year}-12-31`),
        ));
      const alreadyUsed = rows.reduce((s, r) => s + r.workDays, 0);
      if (alreadyUsed + workDays > entitlementDays) {
        throw new Error(`OVER_LIMIT:${Math.max(0, entitlementDays - alreadyUsed)}`);
      }
      // N5 / ХТХ 99.8: HR is warned too (and may confirm over it)
      if (!forceOverride && violatesSplitRule({
        workDays, entitlement: entitlementDays, usedOrPending: alreadyUsed,
        hasLongPart: rows.some((r) => r.workDays >= MIN_SPLIT_PART_DAYS),
      })) throw new Error("SPLIT");

      const [overlap] = await tx
        .select({ id: annualLeaveRequests.id })
        .from(annualLeaveRequests)
        .where(and(
          eq(annualLeaveRequests.employeeId, profile.id),
          inArray(annualLeaveRequests.status, ["approved", "pending"]),
          lte(annualLeaveRequests.startDate, canonicalEnd),
          gte(annualLeaveRequests.endDate, startDate),
        ))
        .limit(1);
      if (overlap) throw new Error("OVERLAP");

      await tx.insert(annualLeaveRequests).values({
        organizationId: profile.organizationId, employeeId: profile.id,
        requestedBy: session.user.id, startDate, endDate: canonicalEnd, workDays,
        reason: reason ?? null, status: "approved",
        reviewedBy: session.user.id, reviewedAt: new Date(), reviewNote: "HR шууд олгосон",
      });
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("OVER_LIMIT:")) {
      return { ok: false, error: `Ажилтны амралтын эрх хүрэлцэхгүй байна. Боломжтой: ${msg.split(":")[1]} өдөр, хүссэн: ${workDays} өдөр.` };
    }
    if (msg === "OVERLAP") {
      return { ok: false, error: "Сонгосон хугацаанд ажилтны өөр амралт байна." };
    }
    if (msg === "SPLIT") return { ok: false, error: `${SPLIT_MESSAGE} Үргэлжлүүлэх үү?`, isWarning: true };
    throw err;
  }

  void writeAuditLog({
    organizationId: profile.organizationId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "leave.granted",
    targetType:     "leave_request",
    targetId:       profile.id,
    summary:        `HR ажилтанд ${year} оны ${workDays} өдрийн ээлжийн амралт шууд олгов`,
    metadata:       { startDate, endDate: canonicalEnd, workDays, year },
  });

  void notify({
    organizationId: profile.organizationId, userId: profile.userId, actorId: session.user.id,
    type: "leave_approved", title: "Ээлжийн амралт олгогдлоо",
    body: (actor) => `${actor} таны ${year} оны ээлжийн амралтыг шууд бүртгэв.`,
    link: "/leave?tab=my",
  });

  revalidatePath("/leave", "layout");
  return { ok: true, data: undefined };
}

// ── Cancel request (employee) ─────────────────────────────────────

export async function cancelLeaveRequest(id: string): Promise<ActionResult> {
  await requireModule("leave");
  const session = await requireSession();
  const profile = await resolveMyProfile(session.user.id);
  if (!profile) return { ok: false, error: "Ажилтны профайл олдсонгүй." };

  const [req] = await withOrg(profile.organizationId, (tx) => tx
    .select({ id: annualLeaveRequests.id, employeeId: annualLeaveRequests.employeeId, status: annualLeaveRequests.status })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.id, id))
    .limit(1));

  if (!req)                          return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (req.employeeId !== profile.id) return { ok: false, error: "Энэ хүсэлтийг цуцлах эрх байхгүй." };
  if (req.status !== "pending")      return { ok: false, error: "Зөвхөн хүлээгдэж буй хүсэлтийг цуцлах боломжтой." };

  const [cancelled] = await withOrg(profile.organizationId, (tx) => tx
    .update(annualLeaveRequests)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(annualLeaveRequests.id, id), eq(annualLeaveRequests.status, "pending")))
    .returning({ id: annualLeaveRequests.id }));

  if (!cancelled) {
    return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };
  }

  void writeAuditLog({
    organizationId: profile.organizationId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "leave.cancelled",
    targetType:     "leave_request",
    targetId:       id,
    summary:        "Ээлжийн амралтын хүсэлт цуцлагдлаа",
  });
  notifyHr(profile.organizationId, session.user.id, "Ээлжийн амралтын хүсэлт цуцлагдлаа",
    (actor) => `${actor} ээлжийн амралтын хүсэлтээ цуцаллаа.`);

  revalidatePath("/leave", "layout");
  return { ok: true, data: undefined };
}

// ── HR cancel (full or partial) ───────────────────────────────────

export async function cancelLeaveByHr(input: unknown): Promise<ActionResult> {
  await requireModule("leave");
  const session    = await requirePermission("hr:write");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  const parsed = cancelLeaveByHrSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { id, cancelDate } = parsed.data;

  const [req] = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      id:              annualLeaveRequests.id,
      organizationId:  annualLeaveRequests.organizationId,
      employeeId:      annualLeaveRequests.employeeId,
      startDate:       annualLeaveRequests.startDate,
      endDate:         annualLeaveRequests.endDate,
      workDays:        annualLeaveRequests.workDays,
      status:          annualLeaveRequests.status,
      originalEndDate: annualLeaveRequests.originalEndDate,
    })
    .from(annualLeaveRequests)
    .where(eq(annualLeaveRequests.id, id))
    .limit(1));

  if (!req) return { ok: false, error: "Амралтын хүсэлт олдсонгүй." };
  if (orgId && req.organizationId !== orgId) return { ok: false, error: "Эрх байхгүй." };
  if (req.status === "cancelled" || req.status === "rejected") {
    return { ok: false, error: "Амралт аль хэдийн цуцлагдсан эсвэл татгалзагдсан байна." };
  }
  if ((await profileUserId(req.employeeId, req.organizationId)) === session.user.id) return { ok: false, error: OWN_LEAVE_MESSAGE };

  const todayISO  = ubToday();
  // LEAVE-005: a leave already fully taken can't be cancelled (its days would return to the balance)
  if (req.status === "approved" && req.endDate < todayISO) {
    return { ok: false, error: "Бүрэн эдэлсэн амралтыг цуцлах боломжгүй." };
  }
  const startDate = new Date(req.startDate + "T00:00:00");

  // Case 1: pending, or approved and not started yet → full cancel
  // Case 2: approved and started → partial (cut from the cancel date; default today)

  // N2: a leave that has STARTED is never fully cancelled — the days already taken stay used.
  // Without a cancel date it is cut from today; cutting on its first day leaves nothing taken.
  const started = req.status === "approved" && req.startDate <= todayISO;
  const effectiveCancel = started ? (cancelDate ?? todayISO) : cancelDate;
  if (started && effectiveCancel !== undefined && effectiveCancel <= req.startDate && todayISO > req.startDate) {
    return { ok: false, error: "Эхэлсэн амралтыг эхний өдрөөс нь цуцлах боломжгүй — эдэлсэн өдрүүд хадгалагдана. Цуцлах огноог өнөөдөр эсвэл түүнээс өмнөх (эхэлснээс хойших) өдрөөр сонгоно уу." };
  }

  const shouldPartial =
    started &&
    effectiveCancel !== undefined &&
    effectiveCancel > req.startDate; // cancel date after the start → partial

  // isActualPartial: хэсэгчилсэн цуцлалт болсон эсэх (false = бүрэн цуцлалт)
  let isActualPartial = false;
  let newEndForDelegation: string | null = null;

  if (shouldPartial && effectiveCancel) {
    // Server-side: the cancel date can't be in the future (only the part already taken counts)
    if (effectiveCancel > todayISO) {
      return { ok: false, error: "Цуцлах огноо өнөөдрөөс хэтэрч болохгүй." };
    }
    if (effectiveCancel > req.endDate) {
      return { ok: false, error: "Цуцлах огноо амралтын дуусах огнооноос хойш байж болохгүй." };
    }

    // newEndDate = cancel date − 1 calendar day
    const cancelD    = new Date(effectiveCancel + "T00:00:00");
    cancelD.setDate(cancelD.getDate() - 1);
    const newEndDate = toLocalDateStr(cancelD);

    if (newEndDate >= req.startDate) {
      const orgHolidays = await getOrgHolidaySet(req.organizationId, Number(req.startDate.slice(0, 4)));
      const newWorkDays = countWorkDays(startDate, cancelD, orgHolidays);

      if (newWorkDays > 0) {
        // Жинхэнэ хэсэгчилсэн цуцлалт — ажлын өдөр байна
        isActualPartial = true;
        const [updated] = await withOrg(req.organizationId, (tx) => tx
          .update(annualLeaveRequests)
          .set({
            endDate:         newEndDate,
            workDays:        newWorkDays,
            earlyTerminated: true,
            // Анхны дуусах огноог хамгаалж хадгална — давхар цуцлалтад зориулж
            originalEndDate: req.originalEndDate ?? req.endDate,
            updatedAt:       new Date(),
          })
          .where(and(eq(annualLeaveRequests.id, id), eq(annualLeaveRequests.status, "approved")))
          .returning({ id: annualLeaveRequests.id }));
        if (!updated) isActualPartial = false;
        else newEndForDelegation = newEndDate;
      }
      // newWorkDays = 0: no working day was taken (weekend / holiday only) → full cancel is safe
    }
    // newEndDate < req.startDate (cancelDate = startDate ирмэг) → бүрэн цуцлах
  }

  if (!isActualPartial) {
    // Бүрэн цуцлалт: pending, future approved, cancelDate ирмэг, эсвэл range дотор ажлын өдөр 0
    const [cancelled] = await withOrg(req.organizationId, (tx) => tx
      .update(annualLeaveRequests)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(and(
        eq(annualLeaveRequests.id, id),
        inArray(annualLeaveRequests.status, ["pending", "approved"]),
      ))
      .returning({ id: annualLeaveRequests.id }));
    if (!cancelled) return { ok: false, error: "Амралт аль хэдийн өөр төлөвт шилжсэн байна." };
  }

  const [profile] = await withOrg(req.organizationId, (tx) => tx
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.id, req.employeeId))
    .limit(1));

  // RM-04: the leave's substitute follows the leave (revoked, or ended with the shortened leave)
  await endDelegationsForLeave(req.organizationId, id, session.user.id, isActualPartial ? newEndForDelegation : null)
    .catch((err) => log.error("delegation_end_failed", { leaveRequestId: id, organizationId: req.organizationId }, err));

  void writeAuditLog({
    organizationId: req.organizationId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "leave.cancelled_by_hr",
    targetType:     "leave_request",
    targetId:       id,
    summary:        isActualPartial
      ? `HR ажилтны амралтыг ${effectiveCancel}-аас хэсэгчилэн цуцлалаа`
      : "HR ажилтны амралтыг цуцлалаа",
    metadata:       { isPartial: isActualPartial, cancelDate: effectiveCancel ?? null },
  });

  if (profile?.userId) {
    void notify({
      organizationId: req.organizationId,
      userId:         profile.userId,
      actorId:        session.user.id,
      type:           "leave_cancelled",
      title:          isActualPartial ? "Ээлжийн амралт хэсэгчилэн цуцлагдлаа" : "Ээлжийн амралт цуцлагдлаа",
      body:           isActualPartial
        ? (actor) => `${actor} таны ээлжийн амралтыг ${effectiveCancel}-аас цуцлалаа.`
        : (actor) => `${actor} таны ээлжийн амралтын хүсэлтийг цуцлалаа.`,
      link:           "/leave?tab=my",
    });
  }

  revalidatePath("/leave", "layout");
  return { ok: true, data: undefined };
}

// ── Yearly leave stats (monthly unique employee count) ────────────

export type YearlyLeaveMonth = { month: number; count: number; done: number };
export type YearlyLeaveStats = { months: YearlyLeaveMonth[]; uniqueCount: number; totalEmployees: number; todayActiveCount: number };

export async function getYearlyLeaveStats(year: number, unitId?: string): Promise<YearlyLeaveStats> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error("Буруу жил.");
  }
  // LEAVE-008: leave:read:unit readers (the calendar page) get stats for their unit scope only.
  const { session, grantedKeys } = await requireAnyPermission(["leave:read", "leave:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();
  const isScoped   = !superAdmin && !grantedKeys.includes("leave:read") && grantedKeys.includes("leave:read:unit");
  const scopeIds   = isScoped && orgId ? await getUnitScopeIds(session.user.id, orgId) : null;
  const unitSet    = yearlyStatsUnitFilter(unitId, scopeIds);

  const leaves = await withOrgOrSystem(orgId, (tx) => tx
    .select({
      employeeId: annualLeaveRequests.employeeId,
      startDate:  annualLeaveRequests.startDate,
      endDate:    annualLeaveRequests.endDate,
    })
    .from(annualLeaveRequests)
    .where(and(
      orgId ? eq(annualLeaveRequests.organizationId, orgId) : undefined,
      eq(annualLeaveRequests.status, "approved"),
      // Жилтэй давхцах бүх амралт (жилийн зааг давсаныг ч оруулна)
      lte(annualLeaveRequests.startDate, `${year}-12-31`),
      gte(annualLeaveRequests.endDate,   `${year}-01-01`),
    )));

  // unitId шүүлтүүр (scope-той бол scope-ийн нэгжүүд): тухайн нэгжийн ажилтнуудыг л тооцно
  let allowedProfileIds: Set<string> | null = unitSet ? new Set<string>() : null;
  if (unitSet && leaves.length > 0) {
    const profileIds = [...new Set(leaves.map((r) => r.employeeId))];
    const aptRows = await withOrgOrSystem(orgId, (tx) => tx
      .select({
        employeeId:         employeeAppointments.employeeId,
        orgUnitId:          employeeAppointments.orgUnitId,
        appointmentSubtype: employeeAppointments.appointmentSubtype,
      })
      .from(employeeAppointments)
      .where(and(
        inArray(employeeAppointments.employeeId, profileIds),
        eq(employeeAppointments.isCurrent, true),
      )));

    const unitForProfile = new Map<string, string | null>();
    for (const apt of aptRows) {
      const existing = unitForProfile.get(apt.employeeId);
      if (!existing || apt.appointmentSubtype === "undsen") {
        unitForProfile.set(apt.employeeId, apt.orgUnitId ?? null);
      }
    }
    allowedProfileIds = new Set(
      [...unitForProfile.entries()]
        .filter(([, uid]) => uid !== null && unitSet.has(uid))
        .map(([pid]) => pid),
    );
  }

  const filteredLeaves = allowedProfileIds
    ? leaves.filter((r) => allowedProfileIds!.has(r.employeeId))
    : leaves;

  const uniqueCount = new Set(filteredLeaves.map((r) => r.employeeId)).size;

  // Нийт идэвхтэй ажилтны тоо (нэгжийн шүүлтүүртэй)
  let totalEmployees: number;
  if (unitSet && unitSet.size === 0) {
    totalEmployees = 0;
  } else if (unitSet) {
    const rows = await withOrgOrSystem(orgId, (tx) => tx
      .selectDistinct({ id: employeeProfiles.id })
      .from(employeeProfiles)
      .innerJoin(employeeAppointments, eq(employeeAppointments.employeeId, employeeProfiles.id))
      .where(and(
        orgId ? eq(employeeProfiles.organizationId, orgId) : undefined,
        eq(employeeProfiles.profileStatus, "active"),
        inArray(employeeAppointments.orgUnitId, [...unitSet]),
        eq(employeeAppointments.isCurrent, true),
      )));
    totalEmployees = rows.length;
  } else {
    const rows = await withOrgOrSystem(orgId, (tx) => tx
      .select({ id: employeeProfiles.id })
      .from(employeeProfiles)
      .where(and(
        orgId ? eq(employeeProfiles.organizationId, orgId) : undefined,
        eq(employeeProfiles.profileStatus, "active"),
      )));
    totalEmployees = rows.length;
  }

  const pad = (n: number) => String(n).padStart(2, "0");

  // Өнөөдрийн огноо (YYYY-MM-DD) — серверийн TZ-ээс үл хамааран Asia/Ulaanbaatar-аар.
  // Мөр харьцуулалт zero-padded ISO дээр лексикографоор зөв.
  const todayStr = ubToday();

  const months = Array.from({ length: 12 }, (_, i) => {
    const m          = i + 1;
    const monthStart = `${year}-${pad(m)}-01`;
    const lastDay    = new Date(year, m, 0).getDate();
    const monthEnd   = `${year}-${pad(m)}-${pad(lastDay)}`;
    const overlapping = filteredLeaves.filter(
      (r) => r.startDate <= monthEnd && r.endDate >= monthStart,
    );
    const count = new Set(overlapping.map((r) => r.employeeId)).size;
    // Дууссан (амарсан): endDate < өнөөдөр
    const done  = new Set(
      overlapping.filter((r) => r.endDate < todayStr).map((r) => r.employeeId),
    ).size;
    return { month: m, count, done };
  });

  // Өнөөдөр идэвхтэй амарч буй (startDate ≤ өнөөдөр ≤ endDate)
  const todayActiveCount = new Set(
    filteredLeaves
      .filter((r) => r.startDate <= todayStr && r.endDate >= todayStr)
      .map((r) => r.employeeId),
  ).size;

  return { months, uniqueCount, totalEmployees, todayActiveCount };
}

// ── Org units for calendar filter ────────────────────────────────

export type CalendarUnitOption = { id: string; name: string };

export async function getCalendarOrgUnits(): Promise<CalendarUnitOption[]> {
  const { session, grantedKeys } = await requireAnyPermission(["leave:read", "leave:read:unit"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId      = superAdmin ? null : await getSessionOrgId();

  if (!orgId) {
    return db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(eq(orgUnits.isActive, true))
      .orderBy(orgUnits.name);
  }

  const isScoped = !grantedKeys.includes("leave:read") && grantedKeys.includes("leave:read:unit");
  if (isScoped) {
    const scopeIds = await getUnitScopeIds(session.user.id, orgId);
    if (scopeIds.length === 0) return [];
    return db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(and(
        eq(orgUnits.organizationId, orgId),
        eq(orgUnits.isActive, true),
        inArray(orgUnits.id, scopeIds),
      ))
      .orderBy(orgUnits.name);
  }

  return db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits)
    .where(and(
      eq(orgUnits.organizationId, orgId),
      eq(orgUnits.isActive, true),
    ))
    .orderBy(orgUnits.name);
}
