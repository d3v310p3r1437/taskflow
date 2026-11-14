/**
 * Asia/Ulaanbaatar day boundaries (Q-50/Q-51) — the single source for "today", "date of",
 * and end-of-day deadlines. Independent of the server's TZ env (CI and dev may run in UTC).
 * Mongolia has no DST since 2017, so the offset is a fixed +08:00.
 *
 * The DB connections use the same zone (`src/db/index.ts`), so `CURRENT_DATE`, `ts::date`
 * and `'yyyy-MM-dd'::date` comparisons agree with these helpers.
 */

export const UB_TZ = "Asia/Ulaanbaatar";
export const UB_OFFSET = "+08:00";

const dateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: UB_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dateTimeFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: UB_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** UB calendar date ("yyyy-MM-dd") of an instant. */
export function ubDateOf(value: Date | string | number): string {
  return dateFmt.format(new Date(value));
}

/** Today's UB calendar date ("yyyy-MM-dd"). */
export function ubToday(now: Date = new Date()): string {
  return ubDateOf(now);
}

/** Current UB year. */
export function ubYear(now: Date = new Date()): number {
  return Number(ubToday(now).slice(0, 4));
}

/** UB wall-clock parts of an instant. */
export function ubParts(value: Date | string | number): {
  year: number; month: number; day: number; hour: number; minute: number; second: number;
} {
  const parts = Object.fromEntries(
    dateTimeFmt.formatToParts(new Date(value)).map((p) => [p.type, p.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** "yyyy-MM-dd HH:mm:ss" in UB time. */
export function ubDateTimeOf(value: Date | string | number): string {
  const p = ubParts(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real "yyyy-MM-dd" calendar date (rejects 2026-02-31, which Date would roll over to 03-03). */
export function isValidDateStr(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const d = new Date(`${dateStr}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dateStr;
}

function assertDateStr(dateStr: string): void {
  if (!isValidDateStr(dateStr)) throw new RangeError(`Invalid date: ${dateStr}`);
}

/** Instant of 00:00:00.000 UB on the given calendar date. */
export function ubStartOfDay(dateStr: string): Date {
  assertDateStr(dateStr);
  return new Date(`${dateStr}T00:00:00.000${UB_OFFSET}`);
}

/** Instant of 23:59:59.999 UB on the given calendar date — a "due on this day" deadline (Q-51). */
export function ubEndOfDay(dateStr: string): Date {
  assertDateStr(dateStr);
  return new Date(`${dateStr}T23:59:59.999${UB_OFFSET}`);
}

/**
 * Q-51: a date-only due date is overdue from the next UB day on.
 * `due` may be a "yyyy-MM-dd" string or an instant (its UB date is used).
 */
export function isPastDue(due: string | Date, now: Date = new Date()): boolean {
  const dueDate = typeof due === "string" && DATE_RE.test(due) ? due : ubDateOf(due);
  return ubToday(now) > dueDate;
}

/**
 * Lenient "yyyy-MM-dd" filter parser: UB start (or end) of that day, `undefined` when
 * missing/malformed. For report/list date-range filters.
 */
export function parseUbDay(s: string | undefined | null, end = false): Date | undefined {
  if (!s || !isValidDateStr(s)) return undefined;
  const d = new Date(`${s}T${end ? "23:59:59.999" : "00:00:00.000"}${UB_OFFSET}`);
  return isNaN(d.getTime()) ? undefined : d;
}
