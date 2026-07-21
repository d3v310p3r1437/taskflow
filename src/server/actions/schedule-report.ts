"use server";

import { and, eq, gte, lte, isNull, isNotNull, or, asc } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { requirePermission, requireSession, getSessionOrgId } from "@/lib/rbac";
import { type ActionResult } from "./types";
import {
  scheduleEntries,
  monthlySchedules,
  shiftTypes,
  employeeShiftSettings,
  positionShiftTypes,
} from "@/db/schema";
import { employeeProfiles } from "@/db/schema";
import { users, userOrgUnits } from "@/db/schema";
import { positions, orgUnits } from "@/db/schema";
import { annualLeaveRequests, publicHolidays } from "@/db/schema";
import { calcNightHours } from "@/lib/utils/night-hours";
import { countWorkDays } from "@/lib/utils/leave-entitlement";

// ── Output types ──────────────────────────────────────────────

export type ShiftBreakdownItem = {
  shiftTypeId: string;
  shiftTypeName: string;
  shiftTypeColor: string | null;
  count: number;
  hours: number;
};

export type EmployeeSummaryRow = {
  employeeId: string;
  lastName: string;
  firstName: string;
  positionId: string | null;
  positionName: string | null;
  orgUnitName: string | null;
  totalShifts: number;
  totalHours: number;
  nightHours: number;
  dayOffCount: number;
  shiftBreakdown: ShiftBreakdownItem[];
};

export type ScheduleSummaryData = {
  year: number;
  month: number;
  rows: EmployeeSummaryRow[];
  totalStats: {
    employeeCount: number;
    totalShifts: number;
    totalHours: number;
    nightHours: number;
    dayOffCount: number;
  };
};

export type MyScheduleEntry = {
  workDate: string;           // YYYY-MM-DD
  shiftTypeId: string | null;
  shiftTypeName: string | null;
  shiftTypeColor: string | null;
  startTime: string | null;   // HH:MM
  endTime: string | null;     // HH:MM
  workHours: number | null;
  nightHours: number;
  isRotating: boolean;        // shift (true) vs day-work (false); irrelevant when isDayOff
  isDayOff: boolean;
  note: string | null;
};

export type MyScheduleData = {
  year: number;
  month: number;
  daysInMonth: number;
  noProfile: boolean;
  isRotating: boolean;
  entries: MyScheduleEntry[];
  totalShifts: number;      // rotating shifts only (ээлж)
  dayWorkCount: number;     // non-rotating day-work days (өдрийн ажил)
  totalHours: number;       // all worked hours (ээлж + өдрийн ажил)
  totalNightHours: number;
  dayOffCount: number;      // rest days between shifts (амралт)
  annualLeaveCount: number; // approved annual-leave work days in month (ээлжийн амралт)
};

// ── Helpers ───────────────────────────────────────────────────

function zeroPad(n: number): string {
  return String(n).padStart(2, "0");
}

// ── Public actions ────────────────────────────────────────────

/**
 * Aggregate schedule entries for a month into per-employee summaries.
 * orgUnitId filters by the schedule header's org_unit_id (matches the monthly schedule page).
 * When omitted, entries across ALL schedules for the month are included.
 */
export async function getScheduleSummary(
  year: number,
  month: number,
  orgUnitId?: string | null,
): Promise<ActionResult<ScheduleSummaryData>> {
  await requirePermission("schedule:manage");
  const orgId = await getSessionOrgId();

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay    = `${year}-${zeroPad(month)}-01`;
  const lastDay     = `${year}-${zeroPad(month)}-${zeroPad(daysInMonth)}`;

  // Alias to avoid table name collision (orgUnits used twice via different joins)
  const empOrgUnit = alias(orgUnits, "emp_org_unit");

  const rows = await db
    .select({
      employeeId:     scheduleEntries.employeeId,
      lastName:       users.lastName,
      firstName:      users.firstName,
      positionId:     positions.id,
      positionName:   positions.name,
      orgUnitName:    empOrgUnit.name,
      workDate:       scheduleEntries.workDate,
      shiftTypeId:    scheduleEntries.shiftTypeId,
      shiftTypeName:  shiftTypes.name,
      shiftTypeColor: shiftTypes.color,
      startTime:      shiftTypes.startTime,
      endTime:        shiftTypes.endTime,
      workHours:      shiftTypes.workHours,
      isDayOff:       scheduleEntries.isDayOff,
    })
    .from(scheduleEntries)
    .innerJoin(
      monthlySchedules,
      and(
        eq(monthlySchedules.id, scheduleEntries.scheduleId),
        eq(monthlySchedules.organizationId, orgId),
        eq(monthlySchedules.year, year),
        eq(monthlySchedules.month, month),
        orgUnitId ? eq(monthlySchedules.orgUnitId, orgUnitId) : undefined,
      ),
    )
    .leftJoin(shiftTypes, eq(shiftTypes.id, scheduleEntries.shiftTypeId))
    .innerJoin(employeeProfiles, eq(employeeProfiles.id, scheduleEntries.employeeId))
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)),
    )
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .leftJoin(empOrgUnit, eq(empOrgUnit.id, userOrgUnits.orgUnitId))
    .where(
      and(
        eq(scheduleEntries.organizationId, orgId),
        gte(scheduleEntries.workDate, firstDay),
        lte(scheduleEntries.workDate, lastDay),
      ),
    )
    .orderBy(users.lastName, users.firstName);

  // Group by employee and aggregate.
  // Guard against the same (employeeId, workDate) appearing in both an org-wide
  // and a unit schedule when no orgUnitId filter is applied.
  const empMap  = new Map<string, EmployeeSummaryRow>();
  const seenDay = new Set<string>(); // "employeeId|workDate"

  for (const r of rows) {
    const dayKey = `${r.employeeId}|${r.workDate}`;
    if (seenDay.has(dayKey)) continue;
    seenDay.add(dayKey);

    let emp = empMap.get(r.employeeId);
    if (!emp) {
      emp = {
        employeeId:     r.employeeId,
        lastName:       r.lastName,
        firstName:      r.firstName,
        positionId:     r.positionId ?? null,
        positionName:   r.positionName ?? null,
        orgUnitName:    r.orgUnitName ?? null,
        totalShifts:    0,
        totalHours:     0,
        nightHours:     0,
        dayOffCount:    0,
        shiftBreakdown: [],
      };
      empMap.set(r.employeeId, emp);
    }

    if (r.isDayOff) {
      emp.dayOffCount++;
    } else if (r.shiftTypeId && r.startTime && r.endTime) {
      emp.totalShifts++;
      emp.totalHours += r.workHours ?? 0;
      emp.nightHours += calcNightHours(r.startTime, r.endTime);

      let bd = emp.shiftBreakdown.find((b) => b.shiftTypeId === r.shiftTypeId);
      if (!bd) {
        bd = {
          shiftTypeId:    r.shiftTypeId,
          shiftTypeName:  r.shiftTypeName ?? "",
          shiftTypeColor: r.shiftTypeColor ?? null,
          count:          0,
          hours:          0,
        };
        emp.shiftBreakdown.push(bd);
      }
      bd.count++;
      bd.hours += r.workHours ?? 0;
    }
  }

  const result = Array.from(empMap.values()).map((e) => ({
    ...e,
    totalHours:     Math.round(e.totalHours * 100) / 100,
    nightHours:     Math.round(e.nightHours * 100) / 100,
    shiftBreakdown: e.shiftBreakdown.map((b) => ({
      ...b,
      hours: Math.round(b.hours * 100) / 100,
    })),
  }));

  const totalStats = {
    employeeCount: result.length,
    totalShifts:   result.reduce((a, r) => a + r.totalShifts, 0),
    totalHours:    Math.round(result.reduce((a, r) => a + r.totalHours, 0) * 100) / 100,
    nightHours:    Math.round(result.reduce((a, r) => a + r.nightHours, 0) * 100) / 100,
    dayOffCount:   result.reduce((a, r) => a + r.dayOffCount, 0),
  };

  return { ok: true, data: { year, month, rows: result, totalStats } };
}

/**
 * Returns the current user's schedule entries for a given month.
 * Scoped strictly to the session user's own employee profile + org.
 * Returns noProfile=true if no employee profile exists.
 * Returns isRotating=false if their effective shift type is non-rotating.
 */
export async function getMyMonthlySchedule(
  year: number,
  month: number,
): Promise<ActionResult<MyScheduleData>> {
  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  const userId  = session.user.id;

  const empShift = alias(shiftTypes, "emp_shift");
  const posShift = alias(shiftTypes, "pos_shift");

  // Find the employee's profile + resolve effective shift type's isRotating flag
  const [profileRow] = await db
    .select({
      employeeId:     employeeProfiles.id,
      empShiftTypeId: employeeShiftSettings.shiftTypeId,
      empIsRotating:  empShift.isRotating,
      posShiftTypeId: positionShiftTypes.shiftTypeId,
      posIsRotating:  posShift.isRotating,
    })
    .from(employeeProfiles)
    .leftJoin(employeeShiftSettings, eq(employeeShiftSettings.employeeId, employeeProfiles.id))
    .leftJoin(empShift, eq(empShift.id, employeeShiftSettings.shiftTypeId))
    .leftJoin(
      userOrgUnits,
      and(
        eq(userOrgUnits.userId, employeeProfiles.userId),
        eq(userOrgUnits.isPrimary, true),
      ),
    )
    .leftJoin(positions, eq(positions.id, userOrgUnits.positionId))
    .leftJoin(positionShiftTypes, eq(positionShiftTypes.positionId, positions.id))
    .leftJoin(posShift, eq(posShift.id, positionShiftTypes.shiftTypeId))
    .where(
      and(
        eq(employeeProfiles.userId, userId),
        eq(employeeProfiles.organizationId, orgId),
      ),
    )
    // orderBy stabilises the row when isPrimary=true is not strictly unique
    .orderBy(asc(userOrgUnits.createdAt))
    .limit(1);

  const daysInMonth = new Date(year, month, 0).getDate();

  if (!profileRow) {
    return {
      ok: true,
      data: {
        year, month, daysInMonth,
        noProfile: true, isRotating: false,
        entries: [], totalShifts: 0, dayWorkCount: 0, totalHours: 0, totalNightHours: 0, dayOffCount: 0, annualLeaveCount: 0,
      },
    };
  }

  // Employee override takes priority; fall back to position default
  const isRotating = profileRow.empShiftTypeId
    ? (profileRow.empIsRotating ?? false)
    : (profileRow.posIsRotating ?? false);

  if (!isRotating) {
    return {
      ok: true,
      data: {
        year, month, daysInMonth,
        noProfile: false, isRotating: false,
        entries: [], totalShifts: 0, dayWorkCount: 0, totalHours: 0, totalNightHours: 0, dayOffCount: 0, annualLeaveCount: 0,
      },
    };
  }

  const firstDay = `${year}-${zeroPad(month)}-01`;
  const lastDay  = `${year}-${zeroPad(month)}-${zeroPad(daysInMonth)}`;

  // Query across all schedules for the org (employee can only appear in their org's schedules)
  const rawEntries = await db
    .select({
      workDate:       scheduleEntries.workDate,
      shiftTypeId:    scheduleEntries.shiftTypeId,
      shiftTypeName:  shiftTypes.name,
      shiftTypeColor: shiftTypes.color,
      startTime:      shiftTypes.startTime,
      endTime:        shiftTypes.endTime,
      workHours:      shiftTypes.workHours,
      isRotating:     shiftTypes.isRotating,
      isDayOff:       scheduleEntries.isDayOff,
      note:           scheduleEntries.note,
    })
    .from(scheduleEntries)
    .leftJoin(shiftTypes, eq(shiftTypes.id, scheduleEntries.shiftTypeId))
    .where(
      and(
        // Org isolation + strict userId scope via employeeProfile.id
        eq(scheduleEntries.organizationId, orgId),
        eq(scheduleEntries.employeeId, profileRow.employeeId),
        gte(scheduleEntries.workDate, firstDay),
        lte(scheduleEntries.workDate, lastDay),
      ),
    )
    .orderBy(scheduleEntries.workDate);

  let totalShifts     = 0;   // rotating shifts (ээлж)
  let dayWorkCount    = 0;   // non-rotating day-work (өдрийн ажил)
  let totalHours      = 0;
  let totalNightHours = 0;
  let dayOffCount     = 0;

  const entries: MyScheduleEntry[] = rawEntries.map((e) => {
    let nightHours = 0;
    const rotating = e.isRotating ?? false;
    if (!e.isDayOff && e.startTime && e.endTime) {
      nightHours       = calcNightHours(e.startTime, e.endTime);
      totalHours      += e.workHours ?? 0;
      totalNightHours += nightHours;
      // Rotating shift → ээлж; otherwise regular day-work → өдрийн ажил
      if (rotating) totalShifts++;
      else          dayWorkCount++;
    } else if (e.isDayOff) {
      dayOffCount++;
    }
    return {
      workDate:       e.workDate,
      shiftTypeId:    e.shiftTypeId ?? null,
      shiftTypeName:  e.shiftTypeName ?? null,
      shiftTypeColor: e.shiftTypeColor ?? null,
      startTime:      e.startTime ? e.startTime.slice(0, 5) : null,
      endTime:        e.endTime   ? e.endTime.slice(0, 5)   : null,
      workHours:      e.workHours ?? null,
      nightHours,
      isRotating:     rotating,
      isDayOff:       e.isDayOff,
      note:           e.note ?? null,
    };
  });

  // ── Annual leave (ээлжийн амралт) — separate table, count work days in month ──
  const [leaveRows, holidayRows] = await Promise.all([
    db
      .select({
        startDate: annualLeaveRequests.startDate,
        endDate:   annualLeaveRequests.endDate,
      })
      .from(annualLeaveRequests)
      .where(
        and(
          eq(annualLeaveRequests.organizationId, orgId),
          eq(annualLeaveRequests.employeeId, profileRow.employeeId),
          eq(annualLeaveRequests.status, "approved"),
          lte(annualLeaveRequests.startDate, lastDay),
          gte(annualLeaveRequests.endDate, firstDay),
        ),
      ),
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
  ]);

  const orgHolidays = new Set(holidayRows.map((h) => h.holidayDate));

  const parseDate = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const monthStart = parseDate(firstDay);
  const monthEnd   = parseDate(lastDay);

  let annualLeaveCount = 0;
  for (const lv of leaveRows) {
    // Clamp each leave span to the current month, count work days only
    const s = parseDate(lv.startDate);
    const e = parseDate(lv.endDate);
    const clampStart = s < monthStart ? monthStart : s;
    const clampEnd   = e > monthEnd   ? monthEnd   : e;
    annualLeaveCount += countWorkDays(clampStart, clampEnd, orgHolidays);
  }

  return {
    ok: true,
    data: {
      year, month, daysInMonth,
      noProfile: false, isRotating: true,
      entries,
      totalShifts,
      dayWorkCount,
      totalHours:      Math.round(totalHours * 100) / 100,
      totalNightHours: Math.round(totalNightHours * 100) / 100,
      dayOffCount,
      annualLeaveCount,
    },
  };
}
