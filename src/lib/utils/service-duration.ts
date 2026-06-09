/**
 * Ажилласан хугацааны тооцоо.
 * Давхардсан интервалуудыг merge хийж нэг л удаа тоолно.
 */
import { GOVERNMENT_CATEGORIES } from "@/db/schema/employee-employment";

type Interval = { start: Date; end: Date };

/** ISO date string (YYYY-MM-DD) → Date. Invalid/missing → null. */
function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s + "T00:00:00");
  return isNaN(d.getTime()) ? null : d;
}

/** Overlapping интервалуудыг нэгтгэж буцаана. */
function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: Interval[] = [{ start: sorted[0].start, end: sorted[0].end }];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= last.end) {
      if (curr.end > last.end) last.end = curr.end;
    } else {
      merged.push({ start: curr.start, end: curr.end });
    }
  }
  return merged;
}

/**
 * Хоёр огноо хоорондын бүтэн саруудыг тооцно.
 * Жишээ: 2020-01-15 → 2023-04-15 = 39 сар
 */
function monthsBetween(start: Date, end: Date): number {
  let months = (end.getFullYear() - start.getFullYear()) * 12
    + (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) months -= 1;
  return Math.max(0, months);
}

function sumMonths(intervals: Interval[]): number {
  return mergeIntervals(intervals).reduce(
    (sum, iv) => sum + monthsBetween(iv.start, iv.end),
    0,
  );
}

/** Нийт саруудыг "X жил Y сар" хэлбэрт оруулна. */
export function formatMonths(totalMonths: number): string {
  if (totalMonths <= 0) return "—";
  const years  = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years > 0 && months > 0) return `${years} жил ${months} сар`;
  if (years > 0) return `${years} жил`;
  return `${months} сар`;
}

// ─────────────────────────────────────────────────────────────

type HistoryRow = {
  startDate:        string | null;
  endDate:          string | null;
  isCurrent:        boolean;
  isInternal:       boolean;
  positionCategory: string | null;
};

export type ServiceDuration = {
  publicServiceMonths: number;  // Төрийн алба нийт (position_category ≠ null)
  orgServiceMonths:    number;  // Байгуулагад ажилласан (is_internal)
  publicServiceLabel:  string;
  orgServiceLabel:     string;
};

/**
 * employment_history мөрүүдээс хугацааг тооцно.
 * Одоогийн ажил (isCurrent=true, endDate=null) → today хүртэл тооцно.
 */
export function calcServiceDuration(rows: HistoryRow[]): ServiceDuration {
  const today = new Date();

  function toInterval(row: HistoryRow): Interval | null {
    const start = parseDate(row.startDate);
    if (!start) return null;
    const end = row.isCurrent && !row.endDate ? today : parseDate(row.endDate);
    if (!end || end <= start) return null;
    return { start, end };
  }

  const publicIntervals: Interval[] = [];
  const orgIntervals:    Interval[] = [];

  for (const row of rows) {
    const iv = toInterval(row);
    if (!iv) continue;
    if (row.positionCategory && GOVERNMENT_CATEGORIES.has(row.positionCategory)) publicIntervals.push(iv);
    if (row.isInternal)       orgIntervals.push(iv);
  }

  const publicServiceMonths = sumMonths(publicIntervals);
  const orgServiceMonths    = sumMonths(orgIntervals);

  return {
    publicServiceMonths,
    orgServiceMonths,
    publicServiceLabel: formatMonths(publicServiceMonths),
    orgServiceLabel:    formatMonths(orgServiceMonths),
  };
}
