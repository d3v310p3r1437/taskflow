"use server";

import { eq, and, or, isNull, isNotNull, gte, lte, inArray, exists, sql } from "drizzle-orm";
import { calcNightHours } from "@/lib/utils/night-hours";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { requirePermission, requireSession, getSessionOrgId } from "@/lib/rbac";
import { type ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import { bulkScheduleEntriesSchema } from "@/lib/validators/monthly-schedule";
import { allInOrg } from "@/server/queries/same-org";
import {
  shiftTypes,
  positionShiftTypes,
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
};

// ── Helpers ───────────────────────────────────────────────────

function zeroPad(n: number): string {
  return String(n).padStart(2, "0");
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${zeroPad(month)}-${zeroPad(day)}`;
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

  // onConflictDoNothing handles the UNIQUE constraint for non-null orgUnitId.
  // For null orgUnitId the PG constraint won't fire (NULL != NULL), so a race
  // could produce two rows — the re-SELECT below returns whichever wins.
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
): Promise<ScheduleEmployee[]> {
  const empShift = alias(shiftTypes, "emp_shift");
  const posShift = alias(shiftTypes, "pos_shift");

  const rows = await db
    .selectDistinct({
      id:           employeeProfiles.id,
      lastName:     users.lastName,
      firstName:    users.firstName,
      positionId:   positions.id,
      positionName: positions.name,
      orgUnitName:  orgUnits.name,
      orgUnitId:    userOrgUnits.orgUnitId,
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
      ),
    )
    .orderBy(users.lastName, users.firstName);

  return rows.map((r) => ({
    id:           r.id,
    lastName:     r.lastName,
    firstName:    r.firstName,
    positionId:   r.positionId ?? null,
    positionName: r.positionName ?? null,
    orgUnitName:  r.orgUnitName ?? null,
  }));
}

// ── Public actions ────────────────────────────────────────────

/** Org units that contain at least one employee with an effective rotating shift. */
export async function getScheduleOrgUnits(): Promise<OrgUnitOption[]> {
  await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();

  const empShift = alias(shiftTypes, "emp_shift");
  const posShift = alias(shiftTypes, "pos_shift");

  const rows = await db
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
      ),
    )
    .orderBy(orgUnits.name);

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
  await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();

  const overrideShift = alias(shiftTypes, "override_shift");

  const rows = await db
    .selectDistinct({ id: positions.id, name: positions.name, sortOrder: positions.sortOrder })
    .from(positions)
    .where(
      and(
        eq(positions.organizationId, orgId),
        or(
          // (a) position-level rotating default
          exists(
            db.select({ _: sql`1` })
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
            db.select({ _: sql`1` })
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
    .orderBy(positions.sortOrder, positions.name);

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
  await requirePermission("schedule:manage");
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  // Always use the org-wide schedule (orgUnitId=null) so entries entered in the
  // "all units" view are visible when filtering by unit.
  // orgUnitId is passed only to fetchRotatingEmployees to filter the employee list.
  const scheduleId = await findOrCreateSchedule(orgId, year, month, session.user.id);

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay    = dateKey(year, month, 1);
  const lastDay     = dateKey(year, month, daysInMonth);

  const employees = await fetchRotatingEmployees(orgId, orgUnitId);
  const employeeIds = employees.map((e) => e.id);

  const [rawEntries, rawHolidays, rawShiftTypes, rawLeaves] = await Promise.all([
    db
      .select({
        id:             scheduleEntries.id,
        employeeId:     scheduleEntries.employeeId,
        workDate:       scheduleEntries.workDate,
        shiftTypeId:    scheduleEntries.shiftTypeId,
        shiftTypeName:  shiftTypes.name,
        shiftTypeColor: shiftTypes.color,
        startTime:      shiftTypes.startTime,
        endTime:        shiftTypes.endTime,
        workHours:      shiftTypes.workHours,
        isDayOff:       scheduleEntries.isDayOff,
        note:           scheduleEntries.note,
      })
      .from(scheduleEntries)
      .leftJoin(shiftTypes, eq(shiftTypes.id, scheduleEntries.shiftTypeId))
      .where(eq(scheduleEntries.scheduleId, scheduleId)),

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
  await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();

  const [sched] = await db
    .select({ id: monthlySchedules.id, year: monthlySchedules.year, month: monthlySchedules.month })
    .from(monthlySchedules)
    .where(and(eq(monthlySchedules.id, scheduleId), eq(monthlySchedules.organizationId, orgId)))
    .limit(1);
  if (!sched) return { ok: false, error: "Хуваарь олдсонгүй." };

  // Validate workDate belongs to the schedule's year/month
  const expectedPrefix = `${sched.year}-${zeroPad(sched.month)}`;
  if (!workDate.startsWith(expectedPrefix) || !/^\d{4}-\d{2}-\d{2}$/.test(workDate))
    return { ok: false, error: "Огноо хуваарийн сарт хамаарахгүй байна." };

  const [emp] = await db
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(eq(employeeProfiles.id, employeeId), eq(employeeProfiles.organizationId, orgId)))
    .limit(1);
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
  return { ok: true, data: undefined };
}

/** Delete a single schedule cell (reset to empty). */
export async function clearScheduleEntry(
  scheduleId: string,
  employeeId: string,
  workDate: string,
): Promise<ActionResult> {
  await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();

  const [sched] = await db
    .select({ id: monthlySchedules.id })
    .from(monthlySchedules)
    .where(and(eq(monthlySchedules.id, scheduleId), eq(monthlySchedules.organizationId, orgId)))
    .limit(1);
  if (!sched) return { ok: false, error: "Хуваарь олдсонгүй." };

  await db
    .delete(scheduleEntries)
    .where(
      and(
        eq(scheduleEntries.scheduleId, scheduleId),
        eq(scheduleEntries.employeeId, employeeId),
        eq(scheduleEntries.workDate, workDate),
      ),
    );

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
  const session = await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();

  const parsedEntries = bulkScheduleEntriesSchema.safeParse(rawEntries);
  if (!parsedEntries.success) {
    return { ok: false, error: parsedEntries.error.issues[0]?.message ?? "Буруу өгөгдөл." };
  }
  const entries = parsedEntries.data;

  const [sched] = await db
    .select({ id: monthlySchedules.id, year: monthlySchedules.year, month: monthlySchedules.month })
    .from(monthlySchedules)
    .where(and(eq(monthlySchedules.id, scheduleId), eq(monthlySchedules.organizationId, orgId)))
    .limit(1);
  if (!sched) return { ok: false, error: "Хуваарь олдсонгүй." };
  if (entries.length === 0) return { ok: true, data: undefined };

  // Validate all workDates belong to the schedule's year/month
  const expectedPrefix = `${sched.year}-${zeroPad(sched.month)}`;
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (entries.some((e) => !e.workDate.startsWith(expectedPrefix) || !dateRegex.test(e.workDate)))
    return { ok: false, error: "Нэг буюу хэд хэдэн огноо хуваарийн сарт хамаарахгүй байна." };

  // Validate all unique employeeIds belong to this org
  const uniqueEmpIds = [...new Set(entries.map((e) => e.employeeId))];
  const validEmps = await db
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .where(and(inArray(employeeProfiles.id, uniqueEmpIds), eq(employeeProfiles.organizationId, orgId)));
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

  await db.transaction(async (tx) => {
    for (const e of entries) {
      await tx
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
        .onConflictDoNothing();
    }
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
  return { ok: true, data: undefined };
}
