import { addWorkDays, countWorkDays, toLocalDateStr } from "@/lib/utils/leave-entitlement";

export type RecalcInput = {
  startDate: string;
  endDate: string;
  workDays: number;
  earlyTerminated: boolean;
};
export type RecalcPatch = { workDays: number } | { endDate: string } | null;

/** Баяр өөрчлөгдсөний дараа хүсэлтэд хийх өөрчлөлт (public-holidays.ts recalcLeaveEndDate-аас). */
export function computeHolidayRecalc(req: RecalcInput, holidays: ReadonlySet<string>): RecalcPatch {
  const startYear = parseInt(req.startDate.slice(0, 4), 10);
  if (req.earlyTerminated) {
    const newWorkDays = countWorkDays(
      new Date(req.startDate + "T00:00:00"),
      new Date(req.endDate + "T00:00:00"),
      holidays,
    );
    return newWorkDays !== req.workDays ? { workDays: newWorkDays } : null;
  }
  const newEndDate = toLocalDateStr(addWorkDays(new Date(req.startDate + "T00:00:00"), req.workDays, holidays));
  if (parseInt(newEndDate.slice(0, 4), 10) !== startYear) return null;
  return newEndDate !== req.endDate ? { endDate: newEndDate } : null;
}
