/** Serializable table rows for "my attendance" (MP-01). Client-safe: UB wall-clock text only. */
import { ubDateTimeOf } from "@/lib/utils/tz";
import { DAY_STATUS_LABELS } from "./labels";
import type { DayResult, DayStatus } from "./types";

export type AttendanceRow = {
  date: string;
  status: DayStatus;
  statusLabel: string;
  firstIn: string; // "HH:mm" or "—"
  lastOut: string;
  lateMin: number;
  workedMin: number;
};

const hhmm = (d: Date | undefined) => (d ? ubDateTimeOf(d).slice(11, 16) : "—");

export function toAttendanceRow(r: DayResult): AttendanceRow {
  return {
    date: r.date,
    status: r.status,
    statusLabel: DAY_STATUS_LABELS[r.status],
    firstIn: hhmm(r.firstIn),
    lastOut: hhmm(r.lastOut),
    lateMin: r.lateMin,
    workedMin: r.workedMin,
  };
}

export type AttendanceTotals = { workedMin: number; lateMin: number; lateDays: number; absentDays: number; presentDays: number };

export function sumRows(rows: AttendanceRow[]): AttendanceTotals {
  const t: AttendanceTotals = { workedMin: 0, lateMin: 0, lateDays: 0, absentDays: 0, presentDays: 0 };
  for (const r of rows) {
    t.workedMin += r.workedMin;
    t.lateMin += r.lateMin;
    if (r.lateMin > 0) t.lateDays++;
    if (r.status === "absent") t.absentDays++;
    if (["present", "late", "early_leave", "late_early", "incomplete"].includes(r.status)) t.presentDays++;
  }
  return t;
}

export type TodayCardData = {
  kind: "work" | "day_off" | "holiday" | "leave" | "trip";
  planned: string | null; // "09:00–18:00" for work days
  statusLabel: string;
  firstIn: string;
  lastOut: string;
  hasIn: boolean;
  canWeb: boolean;
  canQr: boolean;
  qrOnly: boolean;
};

export function toTodayCard(t: { expected: { kind: TodayCardData["kind"]; start?: Date; end?: Date }; result: DayResult; canWeb: boolean; canQr: boolean; qrOnly: boolean }): TodayCardData {
  const { expected, result } = t;
  return {
    kind: expected.kind,
    planned: expected.kind === "work" && expected.start && expected.end ? `${hhmm(expected.start)}–${hhmm(expected.end)}` : null,
    statusLabel: DAY_STATUS_LABELS[result.status],
    firstIn: hhmm(result.firstIn),
    lastOut: hhmm(result.lastOut),
    hasIn: !!result.firstIn,
    canWeb: t.canWeb,
    canQr: t.canQr,
    qrOnly: t.qrOnly,
  };
}
