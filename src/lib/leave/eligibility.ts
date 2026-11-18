/**
 * Annual-leave eligibility rules (pure, string dates "YYYY-MM-DD", UB calendar).
 * Source: Хөдөлмөрийн тухай хууль (2021 шинэчилсэн найруулга) 99-р зүйл; Q-41.
 */

/** "YYYY-MM-DD" + n months; the day is clamped to the target month's end. */
export function addMonthsStr(date: string, n: number): string {
  const y = parseInt(date.slice(0, 4), 10);
  const m = parseInt(date.slice(5, 7), 10) - 1 + n;
  const d = parseInt(date.slice(8, 10), 10);
  const ty = y + Math.floor(m / 12);
  const tm = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${ty}-${String(tm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** ХТХ 99.2: the right to annual leave arises after six months of work. */
export const TENURE_MONTHS = 6;

/** First day the employee may take annual leave. */
export function tenureEligibleFrom(earliestApt: string): string {
  return addMonthsStr(earliestApt, TENURE_MONTHS);
}

/** True when `onDate` is before the tenure date (no right yet). */
export function violatesTenureRule(earliestApt: string, onDate: string): boolean {
  return tenureEligibleFrom(earliestApt) > onDate;
}

/**
 * Q-41: the gap since the previous leave is an organization setting (months); 0 = off (default).
 * Returns the first allowed start date, or null when the rule is off.
 */
export function gapNextEligible(lastLeaveEnd: string, gapMonths: number): string | null {
  return gapMonths > 0 ? addMonthsStr(lastLeaveEnd, gapMonths) : null;
}

export function violatesGapRule(lastLeaveEnd: string, startDate: string, gapMonths: number): boolean {
  const next = gapNextEligible(lastLeaveEnd, gapMonths);
  return next !== null && next > startDate;
}

/** ХТХ 99.8: when leave is split, one continuous part must be at least 10 working days. */
export const MIN_SPLIT_PART_DAYS = 10;

/**
 * True when this request would make a ≥10-day part impossible for the year: it is shorter than
 * 10 days, no part this year is already ≥10 days, and what remains after it is under 10 days.
 */
export function violatesSplitRule(p: {
  workDays: number;
  entitlement: number;
  usedOrPending: number;      // working days already approved/pending this year (excluding this one)
  hasLongPart: boolean;       // an approved/pending part this year is already ≥10 days
}): boolean {
  if (p.workDays >= MIN_SPLIT_PART_DAYS || p.hasLongPart) return false;
  return p.entitlement - p.usedOrPending - p.workDays < MIN_SPLIT_PART_DAYS;
}

/** ХТХ 99.4: under-18 employees get 20 base days. Age on `onDate` from the birth date. */
export function isMinorOn(birthDate: string | null | undefined, onDate: string): boolean {
  if (!birthDate) return false;
  return addMonthsStr(birthDate, 18 * 12) > onDate;
}

/** approved/pending мөрүүдийн нийлбэр. */
export function sumYearUsage(rows: { status: string; workDays: number }[]) {
  let usedDays = 0;
  let pendingDays = 0;
  for (const r of rows) {
    if (r.status === "approved") usedDays += r.workDays;
    else pendingDays += r.workDays;
  }
  return { usedDays, pendingDays };
}
