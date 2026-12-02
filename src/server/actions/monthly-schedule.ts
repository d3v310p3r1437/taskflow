"use server";

import { eq, and, or, isNull, isNotNull, gte, lte, inArray, exists, sql } from "drizzle-orm";
import { calcNightHours } from "@/lib/utils/night-hours";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { requirePermission, requireAnyPermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { allowedShiftIds, sortByFirstDay } from "@/lib/work-schedule/shift-options";
import { canEditScheduleCell, changeNeedsNotice, nextScheduleStatus, SCHEDULE_STATUS_LABELS, type ScheduleStatus } from "@/lib/work-schedule/rules";
import { type ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import { bulkScheduleEntriesSchema, yearMonthSchema } from "@/lib/validators/monthly-schedule";
import { allInOrg } from "@/server/queries/same-org";
import {
  shiftTypes,
  positionShiftTypes,
  positionAllowedShiftTypes,
  employeeShiftSettings,
  monthlySchedules,
  scheduleEntries,
} from "@/db/schema";
import { organizations, orgUnits, positions } from "@/db/schema";
import { employeeProfiles } from "@/db/schema";
import { users, userOrgUnits } from "@/db/schema";
import { publicHolidays } from "@/db/schema";
import { annualLeaveRequests } from "@/db/schema";

// ── Output types ──────────────────────────────────────────────

export type ScheduleEmployee = {
  id: string;
  lastName: string;
  firstName: string;
  positionId: string | null;
  positionName: string | null;
  orgUnitName: string | null;
  /** U-18: shift types offered first in the cell (position default ∪ allowed ∪ own override); [] = all */
  allowedShiftTypeIds: string[];
};

export type ScheduleEntryCell = {
  entryId: string;
  shiftTypeId: string | null;
  shiftTypeName: string | null;
  shiftTypeColor: string | null;
  workHours: number | null;
  nightHours: number;
  isDayOff: boolean;
  note: string | null;
};

export type ScheduleShiftType = {
  id: string;
  name: string;
  color: string | null;
  workHours: number;
  isRotating: boolean;
  startTime: string;
  endTime: string;
};

export type OrgUnitOption = {
  id: string;
  name: string;
};

export type PositionOption = {
  id: string;
  name: string;
};

/** One approved leave span for an employee; dates may extend outside the current month. */
export type LeaveSpan = {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  label: string;     // e.g. "Ээлжийн амралт"
};

export type ScheduleMatrixData = {
  scheduleId: string;
  year: number;
  month: number;
  daysInMonth: number;
  employees: ScheduleEmployee[];
  // employeeId → "YYYY-MM-DD" → cell
  entries: Record<string, Record<string, ScheduleEntryCell>>;
  holidays: string[];        // YYYY-MM-DD
  shiftTypes: ScheduleShiftType[];
  leaves: Record<string, LeaveSpan[]>; // employeeId → approved leave spans
  /** Q-53 */
  status: ScheduleStatus;
  /** schedule:manage (organization-wide): may approve/lock and edit a locked month */
  hasOrgScope: boolean;
  /** SCHED-002 / Q-52: employee → last day they belonged here (left / moved); later cells are read-only */
  readOnlyAfter: Record<string, string>;
};

// ── Helpers ───────────────────────────────────────────────────

function zeroPad(n: number): string {
  return String(n).padStart(2, "0");
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${zeroPad(month)}-${zeroPad(day)}`;
}

/**
 * D-29: schedule:manage = the whole organization; schedule:manage:unit = only employees whose
 * primary unit is in the caller's units (+ descendants). A super-admin is organization-wide.
 */
async function scheduleScope() {
  const { session, grantedKeys } = await requireAnyPermission(["schedule:manage", "schedule:manage:unit"]);
  const orgId = await getSessionOrgId();
  const hasOrgScope = (await isSuperAdmin(session.user.id)) || grantedKeys.includes("schedule:manage");
  const scopeUnitIds = hasOrgScope ? null : await getUnitScopeIds(session.user.id, orgId);
  return { session, orgId, hasOrgScope, scopeUnitIds };
}

/** D-29: every employee id must have a primary unit inside the caller's scope (org scope → always). */
async function employeesInScope(orgId: string, employeeIds: string[], scopeUnitIds: string[] | null): Promise<boolean> {
  if (!scopeUnitIds) return true;
  if (scopeUnitIds.length === 0 || employeeIds.length === 0) return employeeIds.length === 0;
  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .innerJoin(userOrgUnits, and(eq(userOrgUnits.userId, employeeProfiles.userId), eq(userOrgUnits.isPrimary, true)))
    .where(and(inArray(employeeProfiles.id, employeeIds), inArray(userOrgUnits.orgUnitId, scopeUnitIds))));
  return rows.length === new Set(employeeIds).size;
}

/**
 * SCHED-002 / Q-52: the last working day of an employee who has left (archived profile or inactive
 * account) — cells after it can't be changed. null = still employed.
 */
async function departedOn(orgId: string, employeeIds: string[]): Promise<Map<string, string>> {
  if (employeeIds.length === 0) return new Map();
  const rows = await withOrg(orgId, (tx) => tx
    .select({
      id: employeeProfiles.id,
      lastDay: sql<string | null>`(
        select max(coalesce(a.end_date, a.appointed_date))::text from employee_appointments a where a.employee_id = ${employeeProfiles.id}
      )`,
    })
    .from(employeeProfiles)
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .where(and(
      inArray(employeeProfiles.id, employeeIds),
      or(eq(employeeProfiles.profileStatus, "archive"), eq(users.isActive, false)),
    )));
  return new Map(rows.filter((r) => r.lastDay).map((r) => [r.id, r.lastDay as string]));
}

type CellChange = { employeeId: string; workDate: string; shiftTypeId: string | null; isDayOff: boolean; cleared?: boolean };

/**
 * Q-53: after approval a cell change is snapshotted (SCHED-008), the employee is told (ХТХ 87.1)
 * and it is audited. Draft months change silently.
 */
async function afterApprovedChange(
  orgId: string, actor: { id: string; name: string | null }, sched: { id: string; year: number; month: number; status: string },
  changes: CellChange[],
) {
  if (!changeNeedsNotice(sched.status) || changes.length === 0) return;
  const setCells = changes.filter((c) => !c.cleared);
  if (setCells.length > 0) await snapshotEntries(sched.id, setCells.map((c) => ({ employeeId: c.employeeId, workDate: c.workDate })));
  const owners = await withOrg(orgId, (tx) => tx
    .select({ id: employeeProfiles.id, userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(inArray(employeeProfiles.id, [...new Set(changes.map((c) => c.employeeId))])));
  for (const o of owners) {
    if (!o.userId) continue;
    const dates = changes.filter((c) => c.employeeId === o.id).map((c) => c.workDate.slice(5)).join(", ");
    void notify({
      organizationId: orgId, userId: o.userId, actorId: actor.id, type: "schedule_changed",
      title: "Таны ажлын хуваарь өөрчлөгдлөө",
      body: (a) => `${a} ${sched.year} оны ${sched.month}-р сарын батлагдсан хуваарийг өөрчиллөө (${dates}).`,
      link: "/my-schedule",
    });
  }
  void writeAuditLog({
    organizationId: orgId, actorUserId: actor.id, actorName: actor.name, action: "schedule.entry_changed",
    targetType: "monthly_schedule", targetId: sched.id,
    summary: `${sched.year} оны ${sched.month}-р сарын ${SCHEDULE_STATUS_LABELS[sched.status as ScheduleStatus] ?? sched.status} хуваарийн ${changes.length} нүд өөрчлөгдлөө`,
    metadata: { changes: changes.slice(0, 50) },
  });
}

/** SCHED-008: copy the shift's times/hours onto the entries (reports read the snapshot first). */
async function snapshotEntries(scheduleId: string, only?: Array<{ employeeId: string; workDate: string }>) {
  const base = sql`
    update schedule_entries se
       set snap_start_time = st.start_time, snap_end_time = st.end_time, snap_work_hours = st.work_hours
      from shift_types st
     where st.id = se.shift_type_id and se.schedule_id = ${scheduleId}`;
  if (!only) {
    await db.execute(base);
    return;
  }
  for (const c of only) {
    await db.execute(sql`${base} and se.employee_id = ${c.employeeId} and se.work_date = ${c.workDate}::date`);
    // N8: a cell changed to a day off / no shift keeps no stale times
    await db.execute(sql`
      update schedule_entries set snap_start_time = null, snap_end_time = null, snap_work_hours = null
       where schedule_id = ${scheduleId} and employee_id = ${c.employeeId} and work_date = ${c.workDate}::date
         and shift_type_id is null`);
  }
}

/** Shared guard for the cell writers: schedule in org, status allows the caller, employees in scope. */
async function loadWritableSchedule(scheduleId: string, employeeIds: string[]) {
  const scope = await scheduleScope();
  const [sched] = await db
    .select({ id: monthlySchedules.id, year: monthlySchedules.year, month: monthlySchedules.month, status: monthlySchedules.status })
    .from(monthlySchedules)
    .where(and(eq(monthlySchedules.id, scheduleId), eq(monthlySchedules.organizationId, scope.orgId)))
    .limit(1);
  if (!sched) return { error: "Хуваарь олдсонгүй." } as const;
  if (!canEditScheduleCell(sched.status, scope.hasOrgScope)) {
    return { error: "Хуваарь түгжигдсэн тул зөвхөн байгууллагын хуваарийн эрхтэй хэрэглэгч засна." } as const;
  }
  if (!(await employeesInScope(scope.orgId, employeeIds, scope.scopeUnitIds))) {
    return { error: "Энэ ажилтны хуваарийг засах эрх байхгүй (өөрийн нэгжийн ажилтан биш)." } as const;
  }
  return { scope, sched } as const;
}

/** SCHED-002: refuse cells after an employee's departure. */
async function departureError(orgId: string, entries: Array<{ employeeId: string; workDate: string }>): Promise<string | null> {
  const gone = await departedOn(orgId, [...new Set(entries.map((e) => e.employeeId))]);
  const bad = entries.find((e) => gone.has(e.employeeId) && e.workDate > gone.get(e.employeeId)!);
  return bad ? `Ажилтан ${gone.get(bad.employeeId)}-нд ажлаас гарсан тул түүнээс хойших хуваарийг засах боломжгүй.` : null;
}

/** SELECT or INSERT monthly_schedules row, return its id. */
async function findOrCreateSchedule(
  orgId: string,
  year: number,
  month: number,
  createdBy: string,
  orgUnitId?: string,
): Promise<string> {
  const baseConditions = [
    eq(monthlySchedules.organizationId, orgId),
    eq(monthlySchedules.year, year),
    eq(monthlySchedules.month, month),
    orgUnitId
      ? eq(monthlySchedules.orgUnitId, orgUnitId)
      : isNull(monthlySchedules.orgUnitId),
  ];

  const [existing] = await db
    .select({ id: monthlySchedules.id })
    .from(monthlySchedules)
    .where(and(...baseConditions))
    .limit(1);

  if (existing) return existing.id;

  // onConflictDoNothing (no target) covers both uq_monthly_schedule (unit schedules) and the
  // partial uq_monthly_schedule_org_wide (NULL unit, SCHED-006): a concurrent first open loses
  // the insert and the re-SELECT below returns the winner's row.
  const [created] = await db
    .insert(monthlySchedules)
    .values({ organizationId: orgId, year, month, orgUnitId: orgUnitId ?? null, createdBy })
    .onConflictDoNothing()
    .returning({ id: monthlySchedules.id });

  if (created) return created.id;

  // Another request beat us — re-fetch the winner.
  const [winner] = await db
    .select({ id: monthlySchedules.id })
    .from(monthlySchedules)
    .where(and(...baseConditions))
    .limit(1);

  return winner.id;
}

/** Employees whose effective shift type has isRotating=true. */
async function fetchRotatingEmployees(
  orgId: string,
  orgUnitId?: string,
  scopeUnitIds: string[] | null = null,
): Promise<ScheduleEmployee[]> {
  if (scopeUnitIds && scopeUnitIds.length === 0) return [];
  const empShift = alias(shiftTypes, "emp_shift");
  const posShift = alias(shiftTypes, "pos_shift");

  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({
      id:           employeeProfiles.id,
      lastName:     users.lastName,
      firstName:    users.firstName,
      positionId:   positions.id,
      positionName: positions.name,
      orgUnitName:  orgUnits.name,
      orgUnitId:    userOrgUnits.orgUnitId,
      posDefaultShiftId:  positionShiftTypes.shiftTypeId,
      empOverrideShiftId: employeeShiftSettings.shiftTypeId,
    })
    .from(employeeProfiles)
    .innerJoin(
      users,
      and(eq(users.id, employeeProfiles.userId), eq(users.isActive, true)),
    )
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)),
    )
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .leftJoin(orgUnits, eq(orgUnits.id, userOrgUnits.orgUnitId))
    .leftJoin(employeeShiftSettings, eq(employeeShiftSettings.employeeId, employeeProfiles.id))
    .leftJoin(empShift, eq(empShift.id, employeeShiftSettings.shiftTypeId))
    .leftJoin(positionShiftTypes, eq(positionShiftTypes.positionId, positions.id))
    .leftJoin(posShift, eq(posShift.id, positionShiftTypes.shiftTypeId))
    .where(
      and(
        eq(employeeProfiles.organizationId, orgId),
        eq(employeeProfiles.profileStatus, "active"),
        or(
          and(isNotNull(employeeShiftSettings.shiftTypeId), eq(empShift.isRotating, true)),
          and(isNull(employeeShiftSettings.shiftTypeId), eq(posShift.isRotating, true)),
        ),
        orgUnitId ? eq(userOrgUnits.orgUnitId, orgUnitId) : undefined,
        scopeUnitIds ? inArray(userOrgUnits.orgUnitId, scopeUnitIds) : undefined,
      ),
    )
    .orderBy(users.lastName, users.firstName));

  // U-18: extra shift types allowed per position
  const positionIds = [...new Set(rows.map((r) => r.positionId).filter((id): id is string => !!id))];
  const allowedRows = positionIds.length
    ? await db
        .select({ positionId: positionAllowedShiftTypes.positionId, shiftTypeId: positionAllowedShiftTypes.shiftTypeId })
        .from(positionAllowedShiftTypes)
        .where(and(
          eq(positionAllowedShiftTypes.organizationId, orgId),
          inArray(positionAllowedShiftTypes.positionId, positionIds),
        ))
    : [];
  const allowedByPosition = new Map<string, string[]>();
  for (const a of allowedRows) allowedByPosition.set(a.positionId, [...(allowedByPosition.get(a.positionId) ?? []), a.shiftTypeId]);

  return rows.map((r) => ({
    id:           r.id,
    lastName:     r.lastName,
    firstName:    r.firstName,
    positionId:   r.positionId ?? null,
    positionName: r.positionName ?? null,
    orgUnitName:  r.orgUnitName ?? null,
    allowedShiftTypeIds: allowedShiftIds({
      positionDefaultId:  r.posDefaultShiftId ?? null,
      positionAllowedIds: r.positionId ? allowedByPosition.get(r.positionId) ?? [] : [],
      employeeOverrideId: r.empOverrideShiftId ?? null,
    }),
  }));
}

// ── Public actions ────────────────────────────────────────────

/** Org units that contain at least one employee with an effective rotating shift. */
export async function getScheduleOrgUnits(): Promise<OrgUnitOption[]> {
  const { orgId, scopeUnitIds } = await scheduleScope();
  if (scopeUnitIds && scopeUnitIds.length === 0) return [];

  const empShift = alias(shiftTypes, "emp_shift");
  const posShift = alias(shiftTypes, "pos_shift");

  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({ id: orgUnits.id, name: orgUnits.name })
    .from(employeeProfiles)
    .innerJoin(users, and(eq(users.id, employeeProfiles.userId), eq(users.isActive, true)))
    .innerJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)),
    )
    .innerJoin(orgUnits, and(
      eq(orgUnits.id, userOrgUnits.orgUnitId),
      eq(orgUnits.isActive, true),
    ))
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .leftJoin(employeeShiftSettings, eq(employeeShiftSettings.employeeId, employeeProfiles.id))
    .leftJoin(empShift, eq(empShift.id, employeeShiftSettings.shiftTypeId))
    .leftJoin(positionShiftTypes, eq(positionShiftTypes.positionId, positions.id))
    .leftJoin(posShift, eq(posShift.id, positionShiftTypes.shiftTypeId))
    .where(
      and(
        eq(employeeProfiles.organizationId, orgId),
        eq(employeeProfiles.profileStatus, "active"),
        or(
          and(isNotNull(employeeShiftSettings.shiftTypeId), eq(empShift.isRotating, true)),
          and(isNull(employeeShiftSettings.shiftTypeId), eq(posShift.isRotating, true)),
        ),
        scopeUnitIds ? inArray(orgUnits.id, scopeUnitIds) : undefined,
      ),
    )
    .orderBy(orgUnits.name));

  return rows;
}

/**
 * Positions that appear in the rotating-employee filter dropdown.
 * Includes positions where EITHER:
 *   (a) the position itself has a rotating default shift (positionShiftTypes), OR
 *   (b) at least one active employee in that position has a rotating override (employeeShiftSettings).
 * Must match fetchRotatingEmployees so the dropdown never hides an employee that is in the matrix.
 */
export async function getRotatingPositions(): Promise<ActionResult<PositionOption[]>> {
  const { orgId } = await scheduleScope();

  const overrideShift = alias(shiftTypes, "override_shift");

  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({ id: positions.id, name: positions.name, sortOrder: positions.sortOrder })
    .from(positions)
    .where(
      and(
        eq(positions.organizationId, orgId),
        or(
          // (a) position-level rotating default
          exists(
            tx.select({ _: sql`1` })
              .from(positionShiftTypes)
              .innerJoin(
                shiftTypes,
                and(
                  eq(shiftTypes.id, positionShiftTypes.shiftTypeId),
                  eq(shiftTypes.isRotating, true),
                  eq(shiftTypes.isActive, true),
                ),
              )
              .where(eq(positionShiftTypes.positionId, positions.id)),
          ),
          // (b) at least one employee in this position has a rotating override
          exists(
            tx.select({ _: sql`1` })
              .from(userOrgUnits)
              .innerJoin(users, and(eq(users.id, userOrgUnits.userId), eq(users.isActive, true)))
              .innerJoin(
                employeeProfiles,
                and(
                  eq(employeeProfiles.userId, users.id),
                  eq(employeeProfiles.organizationId, orgId),
                  eq(employeeProfiles.profileStatus, "active"),
                ),
              )
              .innerJoin(employeeShiftSettings, eq(employeeShiftSettings.employeeId, employeeProfiles.id))
              .innerJoin(
                overrideShift,
                and(
                  eq(overrideShift.id, employeeShiftSettings.shiftTypeId),
                  eq(overrideShift.isRotating, true),
                  eq(overrideShift.isActive, true),
                ),
              )
              .where(eq(userOrgUnits.positionId, positions.id)),
          ),
        ),
      ),
    )
    .orderBy(positions.sortOrder, positions.name));

  return { ok: true, data: rows };
}

/**
 * Main entry point for the monthly schedule page.
 * Creates the schedule header if absent, then returns the full matrix.
 */
export async function getOrCreateScheduleMatrix(
  year: number,
  month: number,
  orgUnitId?: string,
): Promise<ActionResult<ScheduleMatrixData>> {
  // SCHED-006: client-supplied — opening e.g. month=13 / year=99999 used to create a header row.
  const ym = yearMonthSchema.safeParse({ year, month });
  if (!ym.success) return { ok: false, error: "Он, сар буруу байна." };
  ({ year, month } = ym.data);
  const { session, orgId, hasOrgScope, scopeUnitIds } = await scheduleScope();
  if (orgUnitId && scopeUnitIds && !scopeUnitIds.includes(orgUnitId)) {
    return { ok: false, error: "Энэ нэгжийн хуваарьт хандах эрх байхгүй." };
  }

  // Always use the org-wide schedule (orgUnitId=null) so entries entered in the
  // "all units" view are visible when filtering by unit.
  // orgUnitId is passed only to fetchRotatingEmployees to filter the employee list.
  const scheduleId = await findOrCreateSchedule(orgId, year, month, session.user.id);

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay    = dateKey(year, month, 1);
  const lastDay     = dateKey(year, month, daysInMonth);

  const current = await fetchRotatingEmployees(orgId, orgUnitId, scopeUnitIds);

  // SCHED-002 / Q-52: people who worked here this month but have since left / moved / stopped
  // rotating keep their rows (history) — filtered by the unit they belonged to during the month.
  const unitFilter = orgUnitId ? [orgUnitId] : scopeUnitIds;
  const currentIds = new Set(current.map((e) => e.id));
  const historical = await withOrg(orgId, (tx) => tx
    .selectDistinct({
      id: employeeProfiles.id, lastName: users.lastName, firstName: users.firstName,
      lastDay: sql<string | null>`(
        select max(coalesce(a.end_date, ${lastDay}::date))::text from employee_appointments a
        where a.employee_id = ${employeeProfiles.id}
          and a.appointed_date <= ${lastDay}::date and (a.end_date is null or a.end_date >= ${firstDay}::date)
          ${unitFilter ? sql`and a.org_unit_id in (${sql.join(unitFilter.map((u) => sql`${u}::uuid`), sql`, `)})` : sql``}
      )`,
    })
    .from(scheduleEntries)
    .innerJoin(employeeProfiles, eq(employeeProfiles.id, scheduleEntries.employeeId))
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .where(eq(scheduleEntries.scheduleId, scheduleId)));
  const extra = historical
    .filter((h) => !currentIds.has(h.id) && (!unitFilter || h.lastDay))
    .map((h) => ({ id: h.id, lastName: h.lastName, firstName: h.firstName, positionId: null, positionName: null, orgUnitName: null, lastDay: h.lastDay }));
  const gone = await departedOn(orgId, extra.map((e) => e.id));
  const readOnlyAfter: Record<string, string> = {};
  for (const e of extra) {
    const until = gone.get(e.id) ?? (e.lastDay && e.lastDay < lastDay ? e.lastDay : null);
    if (until) readOnlyAfter[e.id] = until;
  }
  const unsorted: ScheduleEmployee[] = [
    ...current,
    ...extra.map((e) => ({ id: e.id, lastName: e.lastName, firstName: e.firstName, positionId: null, positionName: null, orgUnitName: null, allowedShiftTypeIds: [] })),
  ];
  const employeeIds = unsorted.map((e) => e.id);
  const [header] = await db.select({ status: monthlySchedules.status }).from(monthlySchedules)
    .where(eq(monthlySchedules.id, scheduleId)).limit(1);

  const [rawEntries, rawHolidays, rawShiftTypes, rawLeaves] = await Promise.all([
    db
      .select({
        id:             scheduleEntries.id,
        employeeId:     scheduleEntries.employeeId,
        workDate:       scheduleEntries.workDate,
        shiftTypeId:    scheduleEntries.shiftTypeId,
        shiftTypeName:  shiftTypes.name,
        shiftTypeColor: shiftTypes.color,
        startTime:      sql<string | null>`coalesce(${scheduleEntries.snapStartTime}, ${shiftTypes.startTime})`,
        endTime:        sql<string | null>`coalesce(${scheduleEntries.snapEndTime}, ${shiftTypes.endTime})`,
        workHours:      sql<number | null>`coalesce(${scheduleEntries.snapWorkHours}, ${shiftTypes.workHours})`,
        isDayOff:       scheduleEntries.isDayOff,
        note:           scheduleEntries.note,
      })
      .from(scheduleEntries)
      .leftJoin(shiftTypes, eq(shiftTypes.id, scheduleEntries.shiftTypeId))
      .where(and(
        eq(scheduleEntries.scheduleId, scheduleId),
        employeeIds.length > 0 ? inArray(scheduleEntries.employeeId, employeeIds) : sql`false`,
      )),

    db
      .select({ holidayDate: publicHolidays.holidayDate })
      .from(publicHolidays)
      .where(
        and(
          eq(publicHolidays.organizationId, orgId),
          gte(publicHolidays.holidayDate, firstDay),
          lte(publicHolidays.holidayDate, lastDay),
        ),
      ),

    db
      .select({
        id:         shiftTypes.id,
        name:       shiftTypes.name,
        color:      shiftTypes.color,
        workHours:  shiftTypes.workHours,
        isRotating: shiftTypes.isRotating,
        startTime:  shiftTypes.startTime,
        endTime:    shiftTypes.endTime,
      })
      .from(shiftTypes)
      .where(and(eq(shiftTypes.organizationId, orgId), eq(shiftTypes.isActive, true)))
      .orderBy(shiftTypes.name),

    employeeIds.length > 0
      ? withOrg(orgId, (tx) => tx
          .select({
            employeeId: annualLeaveRequests.employeeId,
            startDate:  annualLeaveRequests.startDate,
            endDate:    annualLeaveRequests.endDate,
          })
          .from(annualLeaveRequests)
          .where(
            and(
              eq(annualLeaveRequests.organizationId, orgId),
              eq(annualLeaveRequests.status, "approved"),
              inArray(annualLeaveRequests.employeeId, employeeIds),
              lte(annualLeaveRequests.startDate, lastDay),
              gte(annualLeaveRequests.endDate, firstDay),
            ),
          ))
      : Promise.resolve([]),
  ]);

  // Build leaves map: employeeId → LeaveSpan[] (spans that overlap with this month)
  const leaves: Record<string, LeaveSpan[]> = {};
  for (const leave of rawLeaves) {
    if (!leaves[leave.employeeId]) leaves[leave.employeeId] = [];
    leaves[leave.employeeId].push({
      startDate: leave.startDate,
      endDate:   leave.endDate,
      label:     "Ээлжийн амралт",
    });
  }

  // U-19: the 1st-of-month workers first (by shift start), then the rest — sorted once on load so
  // rows do not jump while cells are being edited.
  const firstDayStart = new Map<string, string>();
  for (const e of rawEntries) {
    if (e.workDate === firstDay && !e.isDayOff && e.shiftTypeId && e.startTime) firstDayStart.set(e.employeeId, e.startTime);
  }
  const employees = sortByFirstDay(unsorted, firstDayStart);

  // Build employeeId → dateStr → cell map
  const entries: Record<string, Record<string, ScheduleEntryCell>> = {};
  for (const e of rawEntries) {
    if (!entries[e.employeeId]) entries[e.employeeId] = {};
    entries[e.employeeId][e.workDate] = {
      entryId:        e.id,
      shiftTypeId:    e.shiftTypeId,
      shiftTypeName:  e.shiftTypeName ?? null,
      shiftTypeColor: e.shiftTypeColor ?? null,
      workHours:      e.workHours ?? null,
      nightHours:     (!e.isDayOff && e.startTime && e.endTime)
        ? calcNightHours(e.startTime, e.endTime)
        : 0,
      isDayOff:       e.isDayOff,
      note:           e.note ?? null,
    };
  }

  return {
    ok: true,
    data: {
      scheduleId,
      year,
      month,
      daysInMonth,
      employees,
      entries,
      holidays: rawHolidays.map((h) => h.holidayDate),
      leaves,
      status: (header?.status ?? "draft") as ScheduleStatus,
      hasOrgScope,
      readOnlyAfter,
      shiftTypes: rawShiftTypes.map((s) => ({
        id:         s.id,
        name:       s.name,
        color:      s.color ?? null,
        workHours:  s.workHours ?? 0,
        isRotating: s.isRotating,
        startTime:  s.startTime,
        endTime:    s.endTime,
      })),
    },
  };
}

/** UPSERT a single schedule cell. */
export async function setScheduleEntry(
  scheduleId: string,
  employeeId: string,
  workDate: string,
  shiftTypeId: string | null,
  isDayOff: boolean,
  note?: string,
): Promise<ActionResult> {
  const loaded = await loadWritableSchedule(scheduleId, [employeeId]);
  if ("error" in loaded) return { ok: false, error: loaded.error as string };
  const { sched, scope } = loaded;
  const orgId = scope.orgId;
  const departed = await departureError(scope.orgId, [{ employeeId, workDate }]);
  if (departed) return { ok: false, error: departed };

  // Validate workDate belongs to the schedule's year/month
  const expectedPrefix = `${sched.year}-${zeroPad(sched.month)}`;
  if (!workDate.startsWith(expectedPrefix) || !/^\d{4}-\d{2}-\d{2}$/.test(workDate))
    return { ok: false, error: "Огноо хуваарийн сарт хамаарахгүй байна." };

  const [emp] = await withOrg(orgId, (tx) => tx
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(eq(employeeProfiles.id, employeeId), eq(employeeProfiles.organizationId, orgId)))
    .limit(1));
  if (!emp) return { ok: false, error: "Ажилтан олдсонгүй." };

  if (shiftTypeId) {
    const [st] = await db
      .select({ id: shiftTypes.id })
      .from(shiftTypes)
      .where(and(eq(shiftTypes.id, shiftTypeId), eq(shiftTypes.organizationId, orgId)))
      .limit(1);
    if (!st) return { ok: false, error: "Цагийн төрөл олдсонгүй." };
  }

  // Guard + INSERT in one transaction to close the TOCTOU window:
  // a concurrent leave approval between check and write cannot sneak through.
  let leaveConflict = false;
  await withOrg(orgId, async (tx) => {
    const [activeLeave] = await tx
      .select({ id: annualLeaveRequests.id })
      .from(annualLeaveRequests)
      .where(
        and(
          eq(annualLeaveRequests.organizationId, orgId),
          eq(annualLeaveRequests.employeeId, employeeId),
          eq(annualLeaveRequests.status, "approved"),
          lte(annualLeaveRequests.startDate, workDate),
          gte(annualLeaveRequests.endDate, workDate),
        ),
      )
      .limit(1);

    if (activeLeave) {
      leaveConflict = true;
      return;
    }

    await tx
      .insert(scheduleEntries)
      .values({
        organizationId: orgId,
        scheduleId,
        employeeId,
        workDate,
        shiftTypeId: shiftTypeId ?? null,
        isDayOff,
        note: note ?? null,
      })
      .onConflictDoUpdate({
        target: [scheduleEntries.scheduleId, scheduleEntries.employeeId, scheduleEntries.workDate],
        set: {
          shiftTypeId: shiftTypeId ?? null,
          isDayOff,
          note: note ?? null,
          updatedAt: new Date(),
        },
      });
  });

  if (leaveConflict) return { ok: false, error: "Тухайн өдөр ажилтан зөвшөөрөгдсөн амралттай байна." };
  await afterApprovedChange(orgId, { id: scope.session.user.id, name: scope.session.user.name ?? null }, sched,
    [{ employeeId, workDate, shiftTypeId: shiftTypeId ?? null, isDayOff }]);
  return { ok: true, data: undefined };
}

/** Delete a single schedule cell (reset to empty). */
export async function clearScheduleEntry(
  scheduleId: string,
  employeeId: string,
  workDate: string,
): Promise<ActionResult> {
  const loaded = await loadWritableSchedule(scheduleId, [employeeId]);
  if ("error" in loaded) return { ok: false, error: loaded.error as string };
  const { sched, scope } = loaded;
  const departed = await departureError(scope.orgId, [{ employeeId, workDate }]);
  if (departed) return { ok: false, error: departed };

  const removed = await db
    .delete(scheduleEntries)
    .where(
      and(
        eq(scheduleEntries.scheduleId, scheduleId),
        eq(scheduleEntries.employeeId, employeeId),
        eq(scheduleEntries.workDate, workDate),
      ),
    )
    .returning({ id: scheduleEntries.id });

  if (removed.length > 0) {
    await afterApprovedChange(scope.orgId, { id: scope.session.user.id, name: scope.session.user.name ?? null }, sched,
      [{ employeeId, workDate, shiftTypeId: null, isDayOff: false, cleared: true }]);
  }
  return { ok: true, data: undefined };
}

/** Upsert multiple cells in one transaction (e.g. fill a week pattern). */
export async function bulkSetEntries(
  scheduleId: string,
  rawEntries: Array<{
    employeeId: string;
    workDate: string;
    shiftTypeId: string | null;
    isDayOff: boolean;
    note?: string;
  }>,
): Promise<ActionResult> {
  const parsedEntries = bulkScheduleEntriesSchema.safeParse(rawEntries);
  if (!parsedEntries.success) {
    return { ok: false, error: parsedEntries.error.issues[0]?.message ?? "Буруу өгөгдөл." };
  }
  const entries = parsedEntries.data;

  const loaded = await loadWritableSchedule(scheduleId, [...new Set(entries.map((e) => e.employeeId))]);
  if ("error" in loaded) return { ok: false, error: loaded.error as string };
  const { sched, scope } = loaded;
  const orgId = scope.orgId;
  const session = scope.session;
  if (entries.length === 0) return { ok: true, data: undefined };
  const departed = await departureError(scope.orgId, entries);
  if (departed) return { ok: false, error: departed };

  // Validate all workDates belong to the schedule's year/month
  const expectedPrefix = `${sched.year}-${zeroPad(sched.month)}`;
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (entries.some((e) => !e.workDate.startsWith(expectedPrefix) || !dateRegex.test(e.workDate)))
    return { ok: false, error: "Нэг буюу хэд хэдэн огноо хуваарийн сарт хамаарахгүй байна." };

  // Validate all unique employeeIds belong to this org
  const uniqueEmpIds = [...new Set(entries.map((e) => e.employeeId))];
  const validEmps = await withOrg(orgId, (tx) => tx
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(inArray(employeeProfiles.id, uniqueEmpIds), eq(employeeProfiles.organizationId, orgId))));
  if (validEmps.length !== uniqueEmpIds.length)
    return { ok: false, error: "Нэг буюу хэд хэдэн ажилтан олдсонгүй." };

  // SCHED-007: shift types must belong to this org (same rule as setScheduleEntry)
  if (!(await allInOrg(shiftTypes, entries.map((e) => e.shiftTypeId), orgId)))
    return { ok: false, error: "Цагийн төрөл олдсонгүй." };

  // Fetch approved leaves for all relevant employees × dates to block in one query
  const firstDay = entries.reduce((a, e) => (e.workDate < a ? e.workDate : a), entries[0].workDate);
  const lastDay  = entries.reduce((a, e) => (e.workDate > a ? e.workDate : a), entries[0].workDate);
  const rawLeaves = await withOrg(orgId, (tx) => tx
    .select({
      employeeId: annualLeaveRequests.employeeId,
      startDate:  annualLeaveRequests.startDate,
      endDate:    annualLeaveRequests.endDate,
    })
    .from(annualLeaveRequests)
    .where(
      and(
        eq(annualLeaveRequests.organizationId, orgId),
        eq(annualLeaveRequests.status, "approved"),
        inArray(annualLeaveRequests.employeeId, uniqueEmpIds),
        lte(annualLeaveRequests.startDate, lastDay),
        gte(annualLeaveRequests.endDate, firstDay),
      ),
    ));

  // Build Set<"employeeId|workDate"> for O(1) lookup
  const leaveBlocked = new Set<string>();
  for (const lv of rawLeaves) {
    for (const e of entries) {
      if (e.employeeId === lv.employeeId && e.workDate >= lv.startDate && e.workDate <= lv.endDate) {
        leaveBlocked.add(`${e.employeeId}|${e.workDate}`);
      }
    }
  }

  const blocked = entries.filter((e) => leaveBlocked.has(`${e.employeeId}|${e.workDate}`));
  if (blocked.length > 0)
    return { ok: false, error: `${blocked.length} өдөр зөвшөөрөгдсөн амралттай давхцаж байна.` };

  // N1: only the cells actually written (existing ones are skipped) drive snapshot / notice / audit
  const written = await db.transaction(async (tx) => {
    const out: typeof entries = [];
    for (const e of entries) {
      const [row] = await tx
        .insert(scheduleEntries)
        .values({
          organizationId: orgId,
          scheduleId,
          employeeId: e.employeeId,
          workDate: e.workDate,
          shiftTypeId: e.shiftTypeId ?? null,
          isDayOff: e.isDayOff,
          note: e.note ?? null,
        })
        .onConflictDoNothing()
        .returning({ id: scheduleEntries.id });
      if (row) out.push(e);
    }
    return out;
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "schedule.bulk_entries_set",
    targetType: "monthly_schedule",
    targetId: scheduleId,
    summary: `${sched.year} оны ${sched.month}-р сарын хуваарийн ${entries.length} бичлэг шинэчлэгдлээ`,
    metadata: { entryCount: entries.length, year: sched.year, month: sched.month, scheduleId },
  });
  await afterApprovedChange(orgId, { id: session.user.id, name: session.user.name ?? null }, sched,
    written.map((e) => ({ employeeId: e.employeeId, workDate: e.workDate, shiftTypeId: e.shiftTypeId ?? null, isDayOff: e.isDayOff })));
  return { ok: true, data: undefined };
}

// ── Q-53: approve / lock a month ──────────────────────────────

async function transitionSchedule(scheduleId: string, action: "approve" | "lock"): Promise<ActionResult> {
  const session = await requirePermission("schedule:manage"); // organization-wide only (not :unit)
  const orgId = await getSessionOrgId();
  const [sched] = await db
    .select({ id: monthlySchedules.id, year: monthlySchedules.year, month: monthlySchedules.month, status: monthlySchedules.status })
    .from(monthlySchedules)
    .where(and(eq(monthlySchedules.id, scheduleId), eq(monthlySchedules.organizationId, orgId)))
    .limit(1);
  if (!sched) return { ok: false, error: "Хуваарь олдсонгүй." };
  const to = nextScheduleStatus(sched.status, action);
  if (!to) {
    return { ok: false, error: action === "approve" ? "Зөвхөн ноорог хуваарийг батална." : "Зөвхөн батлагдсан хуваарийг түгжинэ." };
  }
  const now = new Date();
  const [moved] = await db
    .update(monthlySchedules)
    .set(action === "approve"
      ? { status: to, approvedAt: now, approvedBy: session.user.id, updatedAt: now }
      : { status: to, lockedAt: now, lockedBy: session.user.id, updatedAt: now })
    .where(and(eq(monthlySchedules.id, scheduleId), eq(monthlySchedules.status, sched.status)))
    .returning({ id: monthlySchedules.id });
  if (!moved) return { ok: false, error: "Хуваарийн төлөв өөрчлөгдсөн байна. Хуудсыг шинэчилнэ үү." };

  if (action === "approve") {
    await snapshotEntries(scheduleId); // SCHED-008
    // ХТХ 87.1: everyone with a cell in the month is told
    const people = await withOrg(orgId, (tx) => tx
      .selectDistinct({ userId: employeeProfiles.userId })
      .from(scheduleEntries)
      .innerJoin(employeeProfiles, eq(employeeProfiles.id, scheduleEntries.employeeId))
      .where(eq(scheduleEntries.scheduleId, scheduleId)));
    for (const p of people) {
      if (!p.userId) continue;
      void notify({
        organizationId: orgId, userId: p.userId, actorId: session.user.id, type: "schedule_approved",
        title: `${sched.year} оны ${sched.month}-р сарын ажлын хуваарь батлагдлаа`,
        body: (a) => `${a} ${sched.year} оны ${sched.month}-р сарын ажлын хуваарийг баталлаа. Өөрийн хуваарийг шалгана уу.`,
        link: "/my-schedule",
      });
    }
  }
  void writeAuditLog({
    organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
    action: action === "approve" ? "schedule.approved" : "schedule.locked",
    targetType: "monthly_schedule", targetId: scheduleId,
    summary: `${sched.year} оны ${sched.month}-р сарын хуваарь ${SCHEDULE_STATUS_LABELS[to].toLowerCase()} боллоо`,
  });
  return { ok: true, data: undefined };
}

export async function approveSchedule(scheduleId: string): Promise<ActionResult> {
  return transitionSchedule(scheduleId, "approve");
}

export async function lockSchedule(scheduleId: string): Promise<ActionResult> {
  return transitionSchedule(scheduleId, "lock");
}
