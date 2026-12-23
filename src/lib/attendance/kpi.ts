import type { DayResult } from "./types";

/** Statuses that count as "attended" for the KPI `attendance` metric: punched in, or on an approved business trip. */
const ATTENDED = new Set<string>(["present", "late", "early_leave", "late_early", "incomplete", "trip"]);

/** Number of work days the person attended (leave, holiday, day off, pending, absent are not counted). */
export function countAttendedDays(days: readonly DayResult[]): number {
  let n = 0;
  for (const d of days) if (ATTENDED.has(d.status)) n++;
  return n;
}
