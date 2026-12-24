/** MP-19 deadlines — pure, client-safe. Dates are UB calendar days ("yyyy-MM-dd"). */
import { addDays } from "@/lib/attendance/dates";
import type { PetitionDayMode, PetitionStatus } from "@/db/schema/petitions";

const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** The last day to answer: `days` days after the day of receipt (which itself is not counted). */
export function dueDateOf(receivedAt: string, days: number, mode: PetitionDayMode, holidays: ReadonlySet<string>): string {
  if (mode === "calendar") return addDays(receivedAt, days);
  let day = receivedAt;
  for (let left = days; left > 0;) {
    day = addDays(day, 1);
    if (!isWeekend(day) && !holidays.has(day)) left--;
  }
  return day;
}

/** Still waiting for an answer. */
export const OPEN_STATUSES = ["new", "assigned", "in_progress"] as const satisfies readonly PetitionStatus[];
export const isOpen = (s: PetitionStatus) => (OPEN_STATUSES as readonly string[]).includes(s);

export type DueSignal = "overdue" | "soon" | null;
export function dueSignal(p: { status: PetitionStatus; dueDate: string }, today: string, warnDays: number): DueSignal {
  if (!isOpen(p.status)) return null;
  if (p.dueDate < today) return "overdue";
  return p.dueDate <= addDays(today, warnDays) ? "soon" : null;
}
