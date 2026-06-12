/**
 * Ажилласан хугацааны тооцоо.
 * Давхардсан интервалуудыг merge хийж нэг л удаа тоолно.
 */
export type RawInterval = { start: Date; end: Date };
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
export function monthsBetween(start: Date, end: Date): number {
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

/** Raw интервалуудыг merge хийж нийт саруудыг буцаана (dashboard bulk тооцоонд). */
export function mergeAndSumMonths(intervals: RawInterval[]): number {
  return sumMonths(intervals);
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

export type AppointmentRow = {
  appointedDate:      string | null;
  endDate:            string | null;
  isCurrent:          boolean;
  appointmentSubtype: string | null;
};

export type ServiceDuration = {
  totalServiceMonths:  number;  // Нийт (history + appointments, merged)
  publicServiceMonths: number;  // Төрийн алба нийт
  orgServiceMonths:    number;  // Байгуулагад (одоогийн үндсэн томилгооноос)
  otherServiceMonths:  number;  // Бусад (govt бус + energy байгуулага бус)
  totalServiceLabel:   string;
  publicServiceLabel:  string;
  orgServiceLabel:     string;
  otherServiceLabel:   string;
};

/**
 * employment_history + appointments-аас хугацааг тооцно.
 *
 * Нийт: history болон appointments-ийн бүх интервал merge хийж тооцно.
 * Төрийн алба: history-ийн government категорийн интервалууд.
 * Байгуулагад: is_current=true томилгооны хамгийн эрт appointedDate-аас өнөөдөр
 *   (appointmentSubtype='undsen' байвал тэргүүлэн ашиглана).
 */
export function calcServiceDuration(
  rows: HistoryRow[],
  appointments: AppointmentRow[] = [],
): ServiceDuration {
  const today = new Date();

  function toInterval(start: string | null, end: string | null, isCurrent: boolean): Interval | null {
    const s = parseDate(start);
    if (!s) return null;
    const e = isCurrent && !end ? today : parseDate(end);
    if (!e || e <= s) return null;
    return { start: s, end: e };
  }

  const allIntervals:    Interval[] = [];
  const publicIntervals: Interval[] = [];
  const otherIntervals:  Interval[] = [];

  for (const row of rows) {
    const iv = toInterval(row.startDate, row.endDate, row.isCurrent);
    if (!iv) continue;
    allIntervals.push(iv);
    const isGovt = row.positionCategory && GOVERNMENT_CATEGORIES.has(row.positionCategory);
    if (isGovt) {
      publicIntervals.push(iv);
    } else {
      otherIntervals.push(iv);
    }
  }

  for (const apt of appointments) {
    const iv = toInterval(apt.appointedDate, apt.endDate, apt.isCurrent);
    if (iv) allIntervals.push(iv);
  }

  // Байгуулагад: одоогийн үндсэн томилгооны appointedDate → өнөөдөр.
  // undsen subtype-ыг тэргүүлж, үгүй бол хамгийн эрт огноотойг ашиглана.
  const currentApts = appointments.filter(a => a.isCurrent);
  currentApts.sort((a, b) => {
    const aUndsen = a.appointmentSubtype === "undsen" ? 0 : 1;
    const bUndsen = b.appointmentSubtype === "undsen" ? 0 : 1;
    if (aUndsen !== bUndsen) return aUndsen - bUndsen;
    return (a.appointedDate ?? "").localeCompare(b.appointedDate ?? "");
  });
  const primaryApt = currentApts[0];

  let orgServiceMonths = 0;
  if (primaryApt?.appointedDate) {
    const start = parseDate(primaryApt.appointedDate);
    if (start) orgServiceMonths = monthsBetween(start, today);
  }

  const totalServiceMonths  = sumMonths(allIntervals);
  const publicServiceMonths = sumMonths(publicIntervals);
  const otherServiceMonths  = sumMonths(otherIntervals);

  return {
    totalServiceMonths,
    publicServiceMonths,
    orgServiceMonths,
    otherServiceMonths,
    totalServiceLabel:  formatMonths(totalServiceMonths),
    publicServiceLabel: formatMonths(publicServiceMonths),
    orgServiceLabel:    formatMonths(orgServiceMonths),
    otherServiceLabel:  formatMonths(otherServiceMonths),
  };
}
