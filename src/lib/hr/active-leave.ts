/**
 * HR-008 / U-02: an absent employee's current long leave (type + expected end), shown under the
 * position so two people holding the same position (the absent one and the stand-in) are told apart.
 * Client-safe; the query part is in ./active-leave-sql.
 */
import { LEAVE_TYPE_LABELS, type LeaveType } from "@/db/schema/employee-employment";
import { formatDate } from "@/lib/utils/format";

// Compact labels for table cells (the full LEAVE_TYPE_LABELS text goes to the title tooltip).
const SHORT: Record<LeaveType, string> = {
  unpaid_long: "Урт чөлөө",
  maternity:   "Жирэмсний амралт",
  childcare:   "Хүүхэд асрах чөлөө",
  training:    "Сургалтын чөлөө",
  medical:     "Эмчилгээний чөлөө",
};

export interface ActiveLeaveLabel {
  /** "Хүүхэд асрах чөлөө · 2027-05-01 хүртэл" */
  short: string;
  /** full type name (+ end) for the tooltip */
  full: string;
}

export function activeLeaveLabel(type: string | null | undefined, end: string | null | undefined): ActiveLeaveLabel | null {
  if (!type) return null;
  const t = type as LeaveType;
  const until = end ? ` · ${formatDate(end)} хүртэл` : "";
  return { short: (SHORT[t] ?? "Чөлөө") + until, full: (LEAVE_TYPE_LABELS[t] ?? "Чөлөө") + until };
}
