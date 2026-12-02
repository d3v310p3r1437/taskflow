/**
 * U-18 / U-19 — pure helpers for the monthly schedule (no DB, unit-tested).
 */

/**
 * Shift types offered first for one employee: the position's default, the position's extra
 * allowed types and the employee's own override. Empty = nothing configured → offer every type.
 */
export function allowedShiftIds(input: {
  positionDefaultId: string | null;
  positionAllowedIds: readonly string[];
  employeeOverrideId: string | null;
}): string[] {
  const ids = [input.positionDefaultId, ...input.positionAllowedIds, input.employeeOverrideId]
    .filter((id): id is string => !!id);
  return [...new Set(ids)];
}

export type ShiftLike = { id: string; name: string; workHours: number; startTime: string };

export type ShiftGroup<T extends ShiftLike> = { hours: number; label: string; items: T[] };

/** U-18: «8 цаг», «12 цаг», … ascending; inside a group by start time, then name. */
export function groupShiftsByHours<T extends ShiftLike>(shifts: readonly T[]): ShiftGroup<T>[] {
  const map = new Map<number, T[]>();
  for (const s of shifts) {
    const h = Math.round(s.workHours * 10) / 10;
    map.set(h, [...(map.get(h) ?? []), s]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([hours, items]) => ({
      hours,
      label: `${hours} цаг`,
      items: [...items].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.name.localeCompare(b.name, "mn")),
    }));
}

/** Splits all shift types into the employee's own ones (empty allowed list = all) and the rest. */
export function splitShiftOptions<T extends ShiftLike>(
  all: readonly T[],
  allowedIds: readonly string[],
): { primary: T[]; others: T[] } {
  if (allowedIds.length === 0) return { primary: [...all], others: [] };
  const allowed = new Set(allowedIds);
  return { primary: all.filter((s) => allowed.has(s.id)), others: all.filter((s) => !allowed.has(s.id)) };
}

/** "HH:MM:SS" → "HH:MM" */
export const hhmm = (t: string) => t.slice(0, 5);

/**
 * U-19: people working on the 1st of the month first — by that shift's start time (morning →
 * evening), then name; everyone else after them by name. Stable for equal keys.
 */
export function sortByFirstDay<E extends { id: string; lastName: string; firstName: string }>(
  employees: readonly E[],
  firstDayStart: ReadonlyMap<string, string>, // employeeId → start time of the 1st-day shift
): E[] {
  const byName = (a: E, b: E) =>
    a.lastName.localeCompare(b.lastName, "mn") || a.firstName.localeCompare(b.firstName, "mn");
  return [...employees].sort((a, b) => {
    const sa = firstDayStart.get(a.id);
    const sb = firstDayStart.get(b.id);
    if (sa && sb) return sa.localeCompare(sb) || byName(a, b);
    if (sa) return -1;
    if (sb) return 1;
    return byName(a, b);
  });
}
