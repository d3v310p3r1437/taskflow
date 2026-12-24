/** MP-17 business trip rules — pure, client-safe. Dates are UB calendar days ("yyyy-MM-dd"). */
import { addDays } from "@/lib/attendance/dates";
import type { TripStatus } from "@/db/schema/trips";

export const MAX_TRIP_DAYS = 90;
export const MAX_BACKDATE_DAYS = 30;
export const REPORT_DUE_DAYS = 3;

/** Statuses that occupy the member's calendar (no second trip on the same days). */
export const OCCUPYING_STATUSES = ["pending", "approved", "reported"] as const satisfies readonly TripStatus[];
/** Statuses that make a day a trip day in attendance. */
export const ATTENDANCE_STATUSES = ["approved", "reported"] as const satisfies readonly TripStatus[];

export type TripScope = { all: boolean; unitIds: ReadonlySet<string> };
export type TripFacts = { status: TripStatus; requestedBy: string; startDate: string; endDate: string; memberIds: readonly string[] };
export type TripViewer = {
  userId: string;
  /** Every member is inside the viewer's management scope. */
  managesAll: boolean;
};

export const isParty = (t: TripFacts, userId: string) => t.requestedBy === userId || t.memberIds.includes(userId);

export function dateProblem(startDate: string, endDate: string, today: string): { field: "startDate" | "endDate"; error: string } | null {
  if (startDate < addDays(today, -MAX_BACKDATE_DAYS)) {
    return { field: "startDate", error: `${MAX_BACKDATE_DAYS} хоногоос өмнө эхэлсэн томилолт бүртгэх боломжгүй.` };
  }
  if (endDate < startDate) return { field: "endDate", error: "Дуусах өдөр эхлэх өдрөөс хойш байх ёстой." };
  if (endDate > addDays(startDate, MAX_TRIP_DAYS - 1)) return { field: "endDate", error: `Томилолт ${MAX_TRIP_DAYS} хоногоос урт байж болохгүй.` };
  return null;
}

export type TripActions = { review: boolean; cancel: boolean; report: boolean };

/**
 * What this viewer may do now. Whoever holds the approving right over every member decides, also on
 * their own trip (user decision 2026-12-24; the audit log marks it). The server re-checks the same function inside the transaction.
 */
export function tripActions(t: TripFacts, v: TripViewer, today: string): TripActions {
  const party = isParty(t, v.userId);
  return {
    review: t.status === "pending" && v.managesAll,
    cancel:
      (t.status === "pending" && t.requestedBy === v.userId) ||
      (t.status === "approved" && (v.managesAll || (t.requestedBy === v.userId && t.startDate > today))),
    report: t.status === "approved" && party && t.endDate <= today,
  };
}

export function isReportOverdue(t: Pick<TripFacts, "status" | "endDate">, today: string): boolean {
  return t.status === "approved" && addDays(t.endDate, REPORT_DUE_DAYS) < today;
}
