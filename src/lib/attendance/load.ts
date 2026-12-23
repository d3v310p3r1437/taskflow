/**
 * MP-01 monthly loader: reads schedules, holidays, leaves, punches and approved corrections from the
 * DB and runs the pure day-status code (day-status.ts). Not "use server" — never an RPC endpoint.
 * Request-path DB access relies on the routed `db` client (RLS stage 3); outside a request wrap the
 * call in `asOrg(orgId, …)`.
 */
import { randomBytes } from "node:crypto";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { attendanceSettings, attendancePunches, attendanceCorrections, type AttendanceSettingsRow } from "@/db/schema/attendance";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { employeeLeaves } from "@/db/schema/employee-employment";
import { annualLeaveRequests, publicHolidays } from "@/db/schema/annual-leave";
import { monthlySchedules, scheduleEntries, shiftTypes } from "@/db/schema/shift-types";
import { businessTrips, businessTripMembers } from "@/db/schema/trips";
import { ATTENDANCE_STATUSES as TRIP_DAY_STATUSES } from "@/lib/trips/rules";
import { ubEndOfDay, ubStartOfDay } from "@/lib/utils/tz";
import { addDays } from "./dates";
import { assignPunches, buildExpectedDay, computeDay } from "./day-status";
import type { AttendanceSettings, Correction, DayResult, ExpectedDay, Punch, PunchSource } from "./types";

export type AttendanceSettingsWithSecret = AttendanceSettings & { qrSecret: string };

function toSettings(r: AttendanceSettingsRow): AttendanceSettingsWithSecret {
  return {
    defaultStart: r.defaultStart,
    defaultEnd: r.defaultEnd,
    workWeekdays: r.workWeekdays,
    lateGraceMin: r.lateGraceMin,
    earlyGraceMin: r.earlyGraceMin,
    defaultBreakMin: r.defaultBreakMin,
    qrOnly: r.qrOnly,
    methods: { web: r.methodWeb, qr: r.methodQr, import: r.methodImport },
    qrSecret: r.qrSecret,
  };
}

/** The org's settings; a missing row is created with the defaults and a fresh QR secret. */
export async function getAttendanceSettings(orgId: string): Promise<AttendanceSettingsWithSecret> {
  const read = () => db.select().from(attendanceSettings).where(eq(attendanceSettings.organizationId, orgId)).limit(1);
  const [existing] = await read();
  if (existing) return toSettings(existing);
  await db.insert(attendanceSettings)
    .values({ organizationId: orgId, qrSecret: randomBytes(32).toString("hex") })
    .onConflictDoNothing({ target: attendanceSettings.organizationId });
  const [row] = await read();
  if (!row) throw new Error("attendance_settings: row missing after insert");
  return toSettings(row);
}

/** Settings without the secret (safe to hand to clients). */
export function publicSettings(s: AttendanceSettingsWithSecret): AttendanceSettings {
  const { qrSecret: _secret, ...rest } = s;
  void _secret;
  return rest;
}

// employee_profiles / annual_leave_requests / employee_leaves are RLS stage 1/2 tables → read inside withOrg
function readProfiles(orgId: string, userIds: string[]) {
  return withOrg(orgId, (tx) => tx.select({ id: employeeProfiles.id, userId: employeeProfiles.userId }).from(employeeProfiles)
    .where(and(eq(employeeProfiles.organizationId, orgId), inArray(employeeProfiles.userId, userIds))));
}

function readAnnualLeaves(orgId: string, profileIds: string[], extFrom: string, to: string) {
  return withOrg(orgId, (tx) => tx.select({
    employeeId: annualLeaveRequests.employeeId, start: annualLeaveRequests.startDate, end: annualLeaveRequests.endDate,
  }).from(annualLeaveRequests)
    .where(and(
      eq(annualLeaveRequests.organizationId, orgId),
      eq(annualLeaveRequests.status, "approved"),
      inArray(annualLeaveRequests.employeeId, profileIds),
      lte(annualLeaveRequests.startDate, to), gte(annualLeaveRequests.endDate, extFrom),
    )));
}

// employee_leaves.status is 'active' | 'ended' (no cancelled state); an open leave runs to infinity
function readHrLeaves(orgId: string, profileIds: string[], extFrom: string, to: string) {
  return withOrg(orgId, (tx) => tx.select({
    profileId: employeeLeaves.profileId, start: employeeLeaves.startDate,
    end: sql<string>`COALESCE(${employeeLeaves.actualEndDate}, ${employeeLeaves.expectedEndDate}, '9999-12-31'::date)::text`,
  }).from(employeeLeaves)
    .where(and(
      eq(employeeLeaves.organizationId, orgId),
      inArray(employeeLeaves.profileId, profileIds),
      lte(employeeLeaves.startDate, to),
      sql`COALESCE(${employeeLeaves.actualEndDate}, ${employeeLeaves.expectedEndDate}, '9999-12-31'::date) >= ${extFrom}::date`,
    )));
}

type ScheduleCell = { isDayOff: boolean; start?: string; end?: string; breakMin?: number };

const MAX_RANGE_DAYS = 400;

/**
 * Day results of the given users for from..to (inclusive, "yyyy-MM-dd" UB dates). Expected days are
 * built from `from − 1` through `to + 1` (a night shift that started the day before claims its morning
 * punches, and a `to` night shift is not robbed by the next day's shift); punches are read for the same span; only from..to is returned.
 */
export async function loadAttendance(
  orgId: string,
  userIds: string[],
  from: string,
  to: string,
  now: Date = new Date(),
): Promise<Map<string, DayResult[]>> {
  const detailed = await loadAttendanceDetailed(orgId, userIds, from, to, now);
  return new Map([...detailed].map(([uid, rows]) => [uid, rows.map((r) => r.result)]));
}

export type AttendanceDay = { expected: ExpectedDay; result: DayResult };

/** Same as loadAttendance, but each day also carries the ExpectedDay it was computed against. */
export async function loadAttendanceDetailed(
  orgId: string,
  userIds: string[],
  from: string,
  to: string,
  now: Date = new Date(),
): Promise<Map<string, AttendanceDay[]>> {
  const result = new Map<string, AttendanceDay[]>();
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return result;
  if (from > to) throw new RangeError("from must not be after to");
  const extFrom = addDays(from, -1);
  if (addDays(from, MAX_RANGE_DAYS) < to) throw new RangeError("range too long");

  const settings = await getAttendanceSettings(orgId);
  const punchFrom = ubStartOfDay(extFrom);
  const extTo = addDays(to, 1);
  const punchTo = ubEndOfDay(extTo);

  const profiles = await readProfiles(orgId, ids);
  const profileIds = profiles.map((p) => p.id);
  const userOfProfile = new Map(profiles.map((p) => [p.id, p.userId]));

  const noProfiles = profileIds.length === 0;
  const [holidayRows, entryRows, annualRows, hrLeaveRows, punchRows, corrRows, tripRows] = await Promise.all([
    db.select({ d: publicHolidays.holidayDate }).from(publicHolidays)
      .where(and(eq(publicHolidays.organizationId, orgId), gte(publicHolidays.holidayDate, extFrom), lte(publicHolidays.holidayDate, extTo))),
    noProfiles ? Promise.resolve([]) : db.select({
      employeeId: scheduleEntries.employeeId,
      workDate: scheduleEntries.workDate,
      isDayOff: scheduleEntries.isDayOff,
      snapStart: scheduleEntries.snapStartTime,
      snapEnd: scheduleEntries.snapEndTime,
      shiftStart: shiftTypes.startTime,
      shiftEnd: shiftTypes.endTime,
      shiftBreak: shiftTypes.breakMinutes,
    }).from(scheduleEntries)
      .innerJoin(monthlySchedules, eq(monthlySchedules.id, scheduleEntries.scheduleId))
      .leftJoin(shiftTypes, eq(shiftTypes.id, scheduleEntries.shiftTypeId))
      .where(and(
        eq(scheduleEntries.organizationId, orgId),
        eq(monthlySchedules.organizationId, orgId),
        inArray(monthlySchedules.status, ["approved", "locked"]),
        inArray(scheduleEntries.employeeId, profileIds),
        gte(scheduleEntries.workDate, extFrom), lte(scheduleEntries.workDate, extTo),
      ))
      .orderBy(asc(monthlySchedules.year), asc(monthlySchedules.month), asc(scheduleEntries.id)),
    noProfiles ? Promise.resolve([]) : readAnnualLeaves(orgId, profileIds, extFrom, extTo),
    noProfiles ? Promise.resolve([]) : readHrLeaves(orgId, profileIds, extFrom, extTo),
    db.select({ userId: attendancePunches.userId, at: attendancePunches.punchedAt, source: attendancePunches.source })
      .from(attendancePunches)
      .where(and(
        eq(attendancePunches.organizationId, orgId),
        inArray(attendancePunches.userId, ids),
        gte(attendancePunches.punchedAt, punchFrom), lte(attendancePunches.punchedAt, punchTo),
      )),
    db.select({
      userId: attendanceCorrections.userId, date: attendanceCorrections.workDate,
      in: attendanceCorrections.requestedIn, out: attendanceCorrections.requestedOut,
    }).from(attendanceCorrections)
      .where(and(
        eq(attendanceCorrections.organizationId, orgId),
        eq(attendanceCorrections.status, "approved"),
        inArray(attendanceCorrections.userId, ids),
        gte(attendanceCorrections.workDate, from), lte(attendanceCorrections.workDate, to),
      ))
      .orderBy(asc(attendanceCorrections.updatedAt)),
    // MP-17: read even when the `trips` module is off — an approved trip must not turn into an absence
    db.select({ userId: businessTripMembers.userId, start: businessTrips.startDate, end: businessTrips.endDate })
      .from(businessTripMembers)
      .innerJoin(businessTrips, eq(businessTrips.id, businessTripMembers.tripId))
      .where(and(
        eq(businessTrips.organizationId, orgId),
        inArray(businessTrips.status, [...TRIP_DAY_STATUSES]),
        inArray(businessTripMembers.userId, ids),
        lte(businessTrips.startDate, extTo), gte(businessTrips.endDate, extFrom),
      )),
  ]);

  const holidays = new Set(holidayRows.map((h) => h.d));

  // userId → date → schedule cell (first row wins: earliest month/entry)
  const cells = new Map<string, Map<string, ScheduleCell>>();
  for (const e of entryRows) {
    const uid = userOfProfile.get(e.employeeId);
    if (!uid) continue;
    const start = e.snapStart ?? e.shiftStart ?? undefined;
    const end = e.snapEnd ?? e.shiftEnd ?? undefined;
    const byDate = cells.get(uid) ?? new Map<string, ScheduleCell>();
    if (!byDate.has(e.workDate)) {
      byDate.set(e.workDate, { isDayOff: e.isDayOff, start, end, breakMin: e.shiftBreak ?? undefined });
    }
    cells.set(uid, byDate);
  }

  const leaves = new Map<string, { start: string; end: string }[]>();
  const addLeave = (uid: string | undefined, start: string, end: string) => {
    if (!uid) return;
    const list = leaves.get(uid) ?? [];
    list.push({ start, end });
    leaves.set(uid, list);
  };
  for (const l of annualRows) addLeave(userOfProfile.get(l.employeeId), l.start, l.end);
  for (const l of hrLeaveRows) addLeave(userOfProfile.get(l.profileId), l.start, l.end);

  const trips = Map.groupBy(tripRows, (t) => t.userId);

  const punchesBy = new Map<string, Punch[]>();
  for (const p of punchRows) {
    const list = punchesBy.get(p.userId) ?? [];
    list.push({ at: p.at, source: p.source as PunchSource });
    punchesBy.set(p.userId, list);
  }

  const corrBy = new Map<string, Map<string, Correction>>();
  for (const c of corrRows) {
    const byDate = corrBy.get(c.userId) ?? new Map<string, Correction>();
    byDate.set(c.date, { date: c.date, in: c.in ?? undefined, out: c.out ?? undefined });
    corrBy.set(c.userId, byDate);
  }

  const dates: string[] = [];
  for (let d = extFrom; d <= extTo; d = addDays(d, 1)) dates.push(d);

  for (const uid of ids) {
    const userCells = cells.get(uid);
    const userLeaves = leaves.get(uid) ?? [];
    const userTrips = trips.get(uid) ?? [];
    const days: ExpectedDay[] = dates.map((d) =>
      buildExpectedDay(d, {
        schedule: userCells?.get(d) ?? null,
        isHoliday: holidays.has(d),
        onLeave: userLeaves.some((l) => l.start <= d && d <= l.end),
        onTrip: userTrips.some((t) => t.start <= d && d <= t.end),
        settings,
      }),
    );
    const assigned = assignPunches(punchesBy.get(uid) ?? [], days);
    const out: AttendanceDay[] = [];
    for (const day of days) {
      if (day.date < from || day.date > to) continue;
      out.push({ expected: day, result: computeDay(day, assigned.get(day.date) ?? [], corrBy.get(uid)?.get(day.date), settings, now) });
    }
    result.set(uid, out);
  }
  return result;
}
