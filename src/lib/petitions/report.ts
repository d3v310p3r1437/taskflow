/** MP-19 report — pure. Only counts and dates; it never receives citizen data. */
import { ubDateOf } from "@/lib/utils/tz";
import type { PetitionStatus } from "@/db/schema/petitions";
import { isOpen } from "./due-date";

export type ReportFact = { status: PetitionStatus; receivedAt: string; dueDate: string; answeredAt: Date | null };
export type ReportTotals = {
  total: number; open: number; overdue: number; answered: number; rejected: number;
  /** Share of the answered ones answered by the deadline, and mean days from receipt. null: nothing answered. */
  onTimePercent: number | null; averageDays: number | null;
};

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function reportTotals(rows: readonly ReportFact[], today: string): ReportTotals {
  const t = { total: rows.length, open: 0, overdue: 0, answered: 0, rejected: 0 };
  let onTime = 0, days = 0;
  for (const r of rows) {
    if (r.status === "rejected") t.rejected++;
    else if (isOpen(r.status)) { t.open++; if (r.dueDate < today) t.overdue++; }
    else {
      const answeredOn = ubDateOf(r.answeredAt!);
      t.answered++;
      if (answeredOn <= r.dueDate) onTime++;
      days += daysBetween(r.receivedAt, answeredOn);
    }
  }
  return {
    ...t,
    onTimePercent: t.answered ? Math.round((onTime / t.answered) * 100) : null,
    averageDays: t.answered ? Math.round((days / t.answered) * 10) / 10 : null,
  };
}

/** First and last day of a year, or of one of its quarters (1–4). */
export function reportPeriod(year: number, quarter?: number): { from: string; to: string } {
  if (!quarter) return { from: `${year}-01-01`, to: `${year}-12-31` };
  return { from: `${year}-${["01", "04", "07", "10"][quarter - 1]}-01`, to: `${year}-${["03-31", "06-30", "09-30", "12-31"][quarter - 1]}` };
}
