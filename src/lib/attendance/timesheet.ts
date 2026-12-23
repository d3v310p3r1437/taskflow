/** Monthly timesheet (табель) — pure summary of DayResult[] per employee. Client-safe, no DB. */
import type { DayResult, DayStatus } from "./types";

export type TimesheetTotals = {
  workDays: number;
  present: number;
  lateCount: number;
  lateMin: number;
  absent: number;
  leave: number;
  trip: number;
  workedHours: number;
  overtimeHours: number;
};

export type TimesheetRow = {
  userId: string;
  name: string;
  unit: string;
  days: DayResult[];
  totals: TimesheetTotals;
};

export type TimesheetUser = { userId: string; name: string; unit: string };

const PRESENT_LIKE: DayStatus[] = ["present", "late", "early_leave", "late_early", "incomplete"];
const WORK_DAY_STATUSES: DayStatus[] = [...PRESENT_LIKE, "absent", "trip"];

const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarizeDays(days: DayResult[]): TimesheetTotals {
  const t: TimesheetTotals = { workDays: 0, present: 0, lateCount: 0, lateMin: 0, absent: 0, leave: 0, trip: 0, workedHours: 0, overtimeHours: 0 };
  let worked = 0;
  let overtime = 0;
  for (const d of days) {
    if (WORK_DAY_STATUSES.includes(d.status)) t.workDays++;
    if (PRESENT_LIKE.includes(d.status)) t.present++;
    if (d.lateMin > 0) { t.lateCount++; t.lateMin += d.lateMin; }
    if (d.status === "absent") t.absent++;
    if (d.status === "leave") t.leave++;
    if (d.status === "trip") t.trip++;
    worked += d.workedMin;
    overtime += d.overtimeMin;
  }
  t.workedHours = round1(worked / 60);
  t.overtimeHours = round1(overtime / 60);
  return t;
}

export function summarizeTimesheet(results: Map<string, DayResult[]>, users: TimesheetUser[]): TimesheetRow[] {
  return users.map((u) => {
    const days = results.get(u.userId) ?? [];
    return { userId: u.userId, name: u.name, unit: u.unit, days, totals: summarizeDays(days) };
  });
}

/** Short cell code (also the Excel cell text) and its legend. */
export const DAY_CODES: Record<DayStatus, string> = {
  present: "И",
  late: "Х",
  early_leave: "Э",
  late_early: "ХЭ",
  absent: "Т",
  incomplete: "Д",
  pending: "",
  day_off: "А",
  holiday: "Б",
  leave: "Ч",
  trip: "ТО",
};

export const TIMESHEET_LEGEND: { code: string; label: string }[] = [
  { code: "И", label: "ирсэн" },
  { code: "Х", label: "хоцорсон" },
  { code: "Э", label: "эрт явсан" },
  { code: "ХЭ", label: "хоцорсон, эрт явсан" },
  { code: "Т", label: "тасалсан" },
  { code: "Д", label: "дутуу (ирсэн/явсан цаг нэг талдаа)" },
  { code: "Ч", label: "чөлөөтэй" },
  { code: "ТО", label: "томилолттой" },
  { code: "Б", label: "баяр" },
  { code: "А", label: "амралт" },
];

/** Theme-token classes per status (success / warning / danger / info / muted). */
export const DAY_CELL_CLASSES: Record<DayStatus, string> = {
  present: "bg-success-subtle text-success-emphasis",
  late: "bg-warning-subtle text-warning-emphasis",
  early_leave: "bg-warning-subtle text-warning-emphasis",
  late_early: "bg-warning-subtle text-warning-emphasis",
  incomplete: "bg-warning-subtle text-warning-emphasis",
  absent: "bg-danger-subtle text-danger-emphasis",
  leave: "bg-info-subtle text-info-emphasis",
  trip: "bg-info-subtle text-info-emphasis",
  holiday: "bg-info-subtle text-info-emphasis",
  day_off: "bg-muted text-muted-foreground",
  pending: "text-muted-foreground",
};
