"use server";

import { and, eq, gte, lte, isNull, isNotNull, or, asc, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { requireSession, requireAnyPermission, getSessionOrgId, isSuperAdmin, getUnitScopeIds } from "@/lib/rbac";
import { sql, type SQL } from "drizzle-orm";
import { type ActionResult } from "./types";
import {
  scheduleEntries,
  monthlySchedules,
  shiftTypes,
  employeeShiftSettings,
  positionShiftTypes,
} from "@/db/schema";
import { employeeProfiles, employeeAppointments } from "@/db/schema";
import { users, userOrgUnits } from "@/db/schema";
import { positions, orgUnits } from "@/db/schema";
import { annualLeaveRequests, publicHolidays } from "@/db/schema";
import { calcNightHours } from "@/lib/utils/night-hours";
import { countWorkDays } from "@/lib/utils/leave-entitlement";
import { requireModule } from "@/lib/modules/state";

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

/** D-29: organization-wide or the caller's units (schedule:manage:unit). */
async function reportScope() {
  const { session, grantedKeys } = await requireAnyPermission(["schedule:manage", "schedule:manage:unit"]);
  const orgId = await getSessionOrgId();
  const orgWide = (await isSuperAdmin(session.user.id)) || grantedKeys.includes("schedule:manage");
  return { orgId, scopeUnitIds: orgWide ? null : await getUnitScopeIds(session.user.id, orgId) };
}

/**
 * SCHED-001 / Q-52: an entry belongs to the unit the employee was APPOINTED to on that work date
 * (appointment history); people with no appointments at all fall back to their primary unit.
 * (The old filter compared the schedule header's org_unit_id, which is always NULL → no rows.)
 */
function entryUnitFilter(unitIds: string[]): SQL {
  if (unitIds.length === 0) return sql`false`;
  const list = sql.join(unitIds.map((u) => sql`${u}::uuid`), sql`, `);
  return sql`(
    exists (select 1 from employee_appointments a
             where a.employee_id = ${scheduleEntries.employeeId} and a.org_unit_id in (${list})
               and a.appointed_date <= ${scheduleEntries.workDate}
               and (a.end_date is null or a.end_date >= ${scheduleEntries.workDate}))
    or (not exists (select 1 from employee_appointments a2 where a2.employee_id = ${scheduleEntries.employeeId})
        and exists (select 1 from user_org_units u join employee_profiles ep on ep.user_id = u.user_id
                     where ep.id = ${scheduleEntries.employeeId} and u.is_primary and u.org_unit_id in (${list}))))`;
}

function unitConditions(orgUnitId: string | null | undefined, scopeUnitIds: string[] | null): SQL | undefined {
  const parts: SQL[] = [];
  if (orgUnitId) parts.push(entryUnitFilter([orgUnitId]));
  if (scopeUnitIds) parts.push(entryUnitFilter(scopeUnitIds));
  return parts.length ? and(...parts) : undefined;
}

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
  const { orgId, scopeUnitIds } = await reportScope();
  if (orgUnitId && scopeUnitIds && !scopeUnitIds.includes(orgUnitId)) return { ok: false, error: "Энэ нэгжийн тайланд хандах эрх байхгүй." };

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay    = `${year}-${zeroPad(month)}-01`;
  const lastDay     = `${year}-${zeroPad(month)}-${zeroPad(daysInMonth)}`;

  // Alias to avoid table name collision (orgUnits used twice via different joins)
  const empOrgUnit = alias(orgUnits, "emp_org_unit");

  const rows = await withOrg(orgId, (tx) => tx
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
      // SCHED-008: an approved month's snapshot wins over today's shift-type settings
      startTime:      sql<string | null>`coalesce(${scheduleEntries.snapStartTime}, ${shiftTypes.startTime})`,
      endTime:        sql<string | null>`coalesce(${scheduleEntries.snapEndTime}, ${shiftTypes.endTime})`,
      workHours:      sql<number | null>`coalesce(${scheduleEntries.snapWorkHours}, ${shiftTypes.workHours})`,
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
        unitConditions(orgUnitId, scopeUnitIds),
      ),
    )
    .orderBy(users.lastName, users.firstName));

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

// ── Employee × Month matrix report ────────────────────────────

export type MatrixMonthCell = {
  workedHours:     number;  // ажилласан цаг
  nightHours:      number;  // шөнийн цаг
  shiftCount:      number;  // ээлжийн тоо
  annualLeaveDays: number;  // ээлжийн амралтын тоо (ажлын өдөр)
};

export type MatrixEmployeeRow = {
  employeeId:  string;
  lastName:    string;
  firstName:   string;
  orgUnitName: string | null;
  cells:       Record<string, MatrixMonthCell>; // key = "YYYY-M" (schedule year+month)
  total:       MatrixMonthCell;
};

export type ScheduleMatrixData = {
  months: { year: number; month: number }[];
  rows:   MatrixEmployeeRow[];
};

const MAX_MATRIX_MONTHS = 12;

function emptyCell(): MatrixMonthCell {
  return { workedHours: 0, nightHours: 0, shiftCount: 0, annualLeaveDays: 0 };
}

function monthKey(year: number, month: number): string {
  return `${year}-${month}`;
}

/**
 * Ажилтан × сар матриц: сар бүрээр ажилласан цаг, шөнийн цаг, ээлжийн тоо,
 * ээлжийн амралтын тоо + нийт багана. Хугацааны муж [from..to], дээд тал нь 12 сар.
 * Бүх өгөгдлийг 3 batch query-гээр (ээлж + амралт + баяр) авч JS дээр нэгтгэнэ (N+1-гүй).
 */
export async function getScheduleMatrixReport(
  fromYear: number,
  fromMonth: number,
  toYear: number,
  toMonth: number,
  orgUnitId?: string | null,
): Promise<ActionResult<ScheduleMatrixData>> {
  const { orgId, scopeUnitIds } = await reportScope();
  if (orgUnitId && scopeUnitIds && !scopeUnitIds.includes(orgUnitId)) return { ok: false, error: "Энэ нэгжийн тайланд хандах эрх байхгүй." };

  // ── Build & validate month list (cap at 12) ──
  if (fromYear > toYear || (fromYear === toYear && fromMonth > toMonth)) {
    return { ok: false, error: "Эхлэх сар нь дуусах сараас хойш байж болохгүй." };
  }
  const months: { year: number; month: number }[] = [];
  let y = fromYear, m = fromMonth;
  while (y < toYear || (y === toYear && m <= toMonth)) {
    months.push({ year: y, month: m });
    if (++m > 12) { m = 1; y++; }
    if (months.length >= MAX_MATRIX_MONTHS) break;
  }

  const first    = months[0];
  const last     = months[months.length - 1];
  const firstDay = `${first.year}-${zeroPad(first.month)}-01`;
  const lastDayN = new Date(last.year, last.month, 0).getDate();
  const lastDay  = `${last.year}-${zeroPad(last.month)}-${zeroPad(lastDayN)}`;

  const empOrgUnit = alias(orgUnits, "emp_org_unit");

  // ── Query 1: all schedule entries in range (one query) ──
  const rows = await withOrg(orgId, (tx) => tx
    .select({
      employeeId:  scheduleEntries.employeeId,
      lastName:    users.lastName,
      firstName:   users.firstName,
      orgUnitName: empOrgUnit.name,
      schedYear:   monthlySchedules.year,
      schedMonth:  monthlySchedules.month,
      workDate:    scheduleEntries.workDate,
      shiftTypeId: scheduleEntries.shiftTypeId,
      startTime:   sql<string | null>`coalesce(${scheduleEntries.snapStartTime}, ${shiftTypes.startTime})`,
      endTime:     sql<string | null>`coalesce(${scheduleEntries.snapEndTime}, ${shiftTypes.endTime})`,
      workHours:   sql<number | null>`coalesce(${scheduleEntries.snapWorkHours}, ${shiftTypes.workHours})`,
      isDayOff:    scheduleEntries.isDayOff,
    })
    .from(scheduleEntries)
    .innerJoin(
      monthlySchedules,
      and(
        eq(monthlySchedules.id, scheduleEntries.scheduleId),
        eq(monthlySchedules.organizationId, orgId),
      ),
    )
    .leftJoin(shiftTypes, eq(shiftTypes.id, scheduleEntries.shiftTypeId))
    .innerJoin(employeeProfiles, eq(employeeProfiles.id, scheduleEntries.employeeId))
    .innerJoin(users, eq(users.id, employeeProfiles.userId))
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)),
    )
    .leftJoin(empOrgUnit, eq(empOrgUnit.id, userOrgUnits.orgUnitId))
    .where(
      and(
        eq(scheduleEntries.organizationId, orgId),
        gte(scheduleEntries.workDate, firstDay),
        lte(scheduleEntries.workDate, lastDay),
        unitConditions(orgUnitId, scopeUnitIds),
      ),
    )
    .orderBy(users.lastName, users.firstName));

  const empMap  = new Map<string, MatrixEmployeeRow>();
  const seenDay = new Set<string>(); // "employeeId|workDate" — org-wide + unit давхардал хамгаална

  const ensureEmp = (r: (typeof rows)[number]): MatrixEmployeeRow => {
    let emp = empMap.get(r.employeeId);
    if (!emp) {
      const cells: Record<string, MatrixMonthCell> = {};
      for (const mo of months) cells[monthKey(mo.year, mo.month)] = emptyCell();
      emp = {
        employeeId:  r.employeeId,
        lastName:    r.lastName,
        firstName:   r.firstName,
        orgUnitName: r.orgUnitName ?? null,
        cells,
        total:       emptyCell(),
      };
      empMap.set(r.employeeId, emp);
    }
    return emp;
  };

  for (const r of rows) {
    const emp  = ensureEmp(r);
    const cell = emp.cells[monthKey(r.schedYear, r.schedMonth)];
    if (!cell) continue; // schedule month range-аас гадуур бол алгасна (dayKey зарцуулахгүй)

    // Cell хүчинтэй үед л өдрийг "үзсэн" гэж тэмдэглэнэ — spillover мөр зөв өдрийг идэхээс сэргийлнэ
    const dayKey = `${r.employeeId}|${r.workDate}`;
    if (seenDay.has(dayKey)) continue;
    seenDay.add(dayKey);

    if (!r.isDayOff && r.shiftTypeId && r.startTime && r.endTime) {
      const night = calcNightHours(r.startTime, r.endTime);
      const hours = r.workHours ?? 0;
      cell.shiftCount++;
      cell.workedHours += hours;
      cell.nightHours  += night;
      emp.total.shiftCount++;
      emp.total.workedHours += hours;
      emp.total.nightHours  += night;
    }
  }

  // ── Query 2 + 3: annual leave (org-wide, мужтай давхцах) + holidays (batch) ──
  const [leaveRows, holidayRows] = await Promise.all([
    withOrg(orgId, (tx) => tx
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
          lte(annualLeaveRequests.startDate, lastDay),
          gte(annualLeaveRequests.endDate, firstDay),
        ),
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
  ]);

  // ── Query 4/5: ээлжийн бичилтгүй ч амралттай ажилтныг тайланд оруулна (ХН тайлан бүрэн байх) ──
  const leaveOnlyIds = [
    ...new Set(leaveRows.map((l) => l.employeeId).filter((id) => !empMap.has(id))),
  ];
  if (leaveOnlyIds.length > 0) {
    const [profileRows, aptRows] = await Promise.all([
      withOrg(orgId, (tx) => tx
        .select({
          id:        employeeProfiles.id,
          lastName:  users.lastName,
          firstName: users.firstName,
        })
        .from(employeeProfiles)
        .innerJoin(users, eq(users.id, employeeProfiles.userId))
        .where(
          and(
            eq(employeeProfiles.organizationId, orgId),
            inArray(employeeProfiles.id, leaveOnlyIds),
          ),
        )),
      withOrg(orgId, (tx) => tx
        .select({
          employeeId:         employeeAppointments.employeeId,
          orgUnitId:          employeeAppointments.orgUnitId,
          appointmentSubtype: employeeAppointments.appointmentSubtype,
          unitName:           orgUnits.name,
        })
        .from(employeeAppointments)
        .leftJoin(orgUnits, eq(orgUnits.id, employeeAppointments.orgUnitId))
        .where(
          and(
            inArray(employeeAppointments.employeeId, leaveOnlyIds),
            eq(employeeAppointments.isCurrent, true),
          ),
        )),
    ]);

    // Одоогийн нэгж (undsen томилгоог тэргүүлж)
    const unitOf = new Map<string, { unitId: string | null; unitName: string | null }>();
    for (const apt of aptRows) {
      const ex = unitOf.get(apt.employeeId);
      if (!ex || apt.appointmentSubtype === "undsen") {
        unitOf.set(apt.employeeId, { unitId: apt.orgUnitId ?? null, unitName: apt.unitName ?? null });
      }
    }

    for (const p of profileRows) {
      const unit = unitOf.get(p.id) ?? { unitId: null, unitName: null };
      // Нэгжийн шүүлт: leave-only ажилтныг одоогийн томилгооны нэгжээр шүүнэ
      if (orgUnitId && unit.unitId !== orgUnitId) continue;
      if (scopeUnitIds && !(unit.unitId && scopeUnitIds.includes(unit.unitId))) continue; // D-29
      const cells: Record<string, MatrixMonthCell> = {};
      for (const mo of months) cells[monthKey(mo.year, mo.month)] = emptyCell();
      empMap.set(p.id, {
        employeeId:  p.id,
        lastName:    p.lastName,
        firstName:   p.firstName,
        orgUnitName: unit.unitName,
        cells,
        total:       emptyCell(),
      });
    }
  }

  const orgHolidays = new Set(holidayRows.map((h) => h.holidayDate));
  const parseDate = (s: string) => {
    const [yy, mm, dd] = s.split("-").map(Number);
    return new Date(yy, mm - 1, dd);
  };

  for (const lv of leaveRows) {
    const emp = empMap.get(lv.employeeId);
    if (!emp) continue; // нэгжийн шүүлтээр хасагдсан эсвэл огт бүртгэлгүй
    const ls = parseDate(lv.startDate);
    const le = parseDate(lv.endDate);
    for (const mo of months) {
      const mStart = new Date(mo.year, mo.month - 1, 1);
      const mEnd   = new Date(mo.year, mo.month, 0);
      const cStart = ls < mStart ? mStart : ls;
      const cEnd   = le > mEnd   ? mEnd   : le;
      if (cStart > cEnd) continue;
      const days = countWorkDays(cStart, cEnd, orgHolidays);
      if (days <= 0) continue;
      emp.cells[monthKey(mo.year, mo.month)].annualLeaveDays += days;
      emp.total.annualLeaveDays += days;
    }
  }

  // Round hours; drop all-zero rows (зөвхөн амралтын өдөртэй эсвэл хоосон)
  const round = (n: number) => Math.round(n * 100) / 100;
  const roundCell = (c: MatrixMonthCell): MatrixMonthCell => ({
    workedHours:     round(c.workedHours),
    nightHours:      round(c.nightHours),
    shiftCount:      c.shiftCount,
    annualLeaveDays: c.annualLeaveDays,
  });

  const result: MatrixEmployeeRow[] = [];
  for (const emp of empMap.values()) {
    const t = emp.total;
    if (t.shiftCount === 0 && t.workedHours === 0 && t.annualLeaveDays === 0) continue;
    const cells: Record<string, MatrixMonthCell> = {};
    for (const k of Object.keys(emp.cells)) cells[k] = roundCell(emp.cells[k]);
    result.push({ ...emp, cells, total: roundCell(t) });
  }

  // Ээлжийн + leave-only ажилтныг нэгтгэсэн тул эцэст нь нэрээр эрэмбэлнэ
  result.sort(
    (a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName),
  );

  return { ok: true, data: { months, rows: result } };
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
  await requireModule("work-schedule");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();
  const userId  = session.user.id;

  const empShift = alias(shiftTypes, "emp_shift");
  const posShift = alias(shiftTypes, "pos_shift");

  // Find the employee's profile + resolve effective shift type's isRotating flag
  const [profileRow] = await withOrg(orgId, (tx) => tx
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
    .limit(1));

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
      startTime:      sql<string | null>`coalesce(${scheduleEntries.snapStartTime}, ${shiftTypes.startTime})`,
      endTime:        sql<string | null>`coalesce(${scheduleEntries.snapEndTime}, ${shiftTypes.endTime})`,
      workHours:      sql<number | null>`coalesce(${scheduleEntries.snapWorkHours}, ${shiftTypes.workHours})`,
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
    withOrg(orgId, (tx) => tx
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
