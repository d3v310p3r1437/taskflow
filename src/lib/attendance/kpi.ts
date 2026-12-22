import type { DayResult } from "./types";

/** Statuses that count as "attended" for the KPI `attendance` metric (the user showed up and punched). */
const ATTENDED = new Set<string>(["present", "late", "early_leave", "late_early", "incomplete"]);

/** Number of work days the person attended (leave, holiday, day off, pending, absent are not counted). */
export function countAttendedDays(days: readonly DayResult[]): number {
  let n = 0;
  for (const d of days) if (ATTENDED.has(d.status)) n++;
  return n;
}
