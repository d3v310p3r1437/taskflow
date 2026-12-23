import { UB_OFFSET, ubDateOf, ubToday } from "@/lib/utils/tz";
import type {
  AttendanceSettings,
  Correction,
  DayResult,
  DayStatus,
  ExpectedDay,
  Punch,
} from "./types";

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function ubInstant(date: string, hhmm: string): Date {
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(hhmm)) throw new RangeError(`Invalid time: ${hhmm}`);
  const t = new Date(`${date}T${hhmm.slice(0, 5)}:00.000${UB_OFFSET}`);
  if (isNaN(t.getTime())) throw new RangeError(`Invalid date/time: ${date} ${hhmm}`);
  return t;
}

function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

function workDay(date: string, start: string, end: string, breakMin: number, source: ExpectedDay["source"]): ExpectedDay {
  const s = ubInstant(date, start);
  let e = ubInstant(date, end);
  if (e.getTime() <= s.getTime()) e = new Date(e.getTime() + DAY);
  return { date, kind: "work", start: s, end: e, breakMin, source };
}

export function buildExpectedDay(
  date: string,
  input: {
    schedule?: { isDayOff: boolean; start?: string; end?: string; breakMin?: number } | null;
    isHoliday: boolean;
    onLeave: boolean;
    /** Approved business trip (MP-17): replaces a work day only; days off stay days off. */
    onTrip?: boolean;
    settings: AttendanceSettings;
  },
): ExpectedDay {
  const { schedule, isHoliday, onLeave, onTrip, settings } = input;
  const source: ExpectedDay["source"] = schedule ? "schedule" : "default";
  const breakMin = schedule?.breakMin ?? settings.defaultBreakMin;
  if (isHoliday) return { date, kind: "holiday", breakMin, source };
  if (onLeave) return { date, kind: "leave", breakMin, source };
  if (schedule) {
    if (schedule.isDayOff) return { date, kind: "day_off", breakMin, source };
    if (onTrip) return { date, kind: "trip", breakMin, source };
    return workDay(date, schedule.start ?? settings.defaultStart, schedule.end ?? settings.defaultEnd, breakMin, source);
  }
  if (!settings.workWeekdays.includes(isoWeekday(date))) {
    return { date, kind: "day_off", breakMin, source };
  }
  if (onTrip) return { date, kind: "trip", breakMin, source };
  return workDay(date, settings.defaultStart, settings.defaultEnd, breakMin, source);
}

/** Group punches by the expected day they belong to (night shifts included). */
export function assignPunches(punches: Punch[], days: ExpectedDay[]): Map<string, Punch[]> {
  const out = new Map<string, Punch[]>();
  for (const d of days) out.set(d.date, []);
  const workDays = days.filter((d) => d.kind === "work" && d.start && d.end);
  const sorted = [...punches].sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const p of sorted) {
    const t = p.at.getTime();
    let best: ExpectedDay | undefined;
    let bestDist = Infinity;
    for (const d of workDays) {
      const s = d.start!.getTime();
      if (t >= s - 4 * HOUR && t <= d.end!.getTime() + 6 * HOUR) {
        const dist = Math.abs(t - s);
        if (dist < bestDist) {
          best = d;
          bestDist = dist;
        }
      }
    }
    const key = best ? best.date : ubDateOf(p.at);
    const list = out.get(key);
    if (list) list.push(p);
    else out.set(key, [p]);
  }
  return out;
}

const minutesBetween = (a: Date, b: Date) => Math.floor((b.getTime() - a.getTime()) / MIN);

export function computeDay(
  day: ExpectedDay,
  punches: Punch[],
  correction: Correction | undefined,
  settings: AttendanceSettings,
  now: Date,
): DayResult {
  const sorted = [...punches].sort((a, b) => a.at.getTime() - b.at.getTime());
  // A one-sided correction replaces only its side; the other side comes from raw punches on the right
  // side of the corrected time (even a single raw punch), otherwise the day is incomplete.
  const cin = correction?.in;
  const cout = correction?.out;
  const firstIn = cin ?? (cout ? sorted.find((p) => p.at.getTime() < cout.getTime())?.at : sorted[0]?.at);
  const lastOut = cout
    ?? (cin ? [...sorted].reverse().find((p) => p.at.getTime() > cin.getTime())?.at : sorted.length > 1 ? sorted[sorted.length - 1].at : undefined);
  const sources = [...new Set(sorted.map((p) => p.source))];
  if (correction && !sources.includes("correction")) sources.push("correction");

  const base: DayResult = {
    date: day.date,
    status: "absent",
    firstIn,
    lastOut,
    lateMin: 0,
    earlyMin: 0,
    workedMin: 0,
    overtimeMin: 0,
    sources,
  };

  if (day.kind !== "work" || !day.start || !day.end) {
    const gross = firstIn && lastOut ? Math.max(0, minutesBetween(firstIn, lastOut)) : 0;
    // work on a day off is overtime; a trip day is a normal working day away from the office
    return { ...base, status: day.kind as DayStatus, workedMin: gross, overtimeMin: day.kind === "trip" ? 0 : gross };
  }

  if (!firstIn) {
    // An out-only correction without any raw punch leaves a one-sided day: incomplete, never absent.
    if (lastOut) return { ...base, status: "incomplete" };
    return { ...base, status: day.date >= ubToday(now) ? "pending" : "absent", sources: [] };
  }

  const rawLate = Math.max(0, minutesBetween(day.start, firstIn));
  const lateMin = rawLate > settings.lateGraceMin ? rawLate : 0;
  if (!lastOut) {
    return { ...base, status: "incomplete", lateMin };
  }

  const rawEarly = Math.max(0, minutesBetween(lastOut, day.end));
  const earlyMin = rawEarly > settings.earlyGraceMin ? rawEarly : 0;
  const gross = Math.max(0, minutesBetween(firstIn, lastOut));
  const workedMin = gross - (gross > day.breakMin ? day.breakMin : 0);
  const plannedMin = minutesBetween(day.start, day.end) - day.breakMin;
  const overtimeMin = Math.max(0, workedMin - plannedMin);

  const status: DayStatus =
    lateMin > 0 && earlyMin > 0 ? "late_early" : lateMin > 0 ? "late" : earlyMin > 0 ? "early_leave" : "present";
  return { ...base, status, lateMin, earlyMin, workedMin, overtimeMin };
}
