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
 * U-19 (refined after the production smoke 2026-12-02): rows ordered by each person's FIRST working
 * day of the month — the 1st-day workers first, then the 2nd-day ones, … — same day by that shift's
 * start time (morning → evening), then name. People with no shift at all (empty or only days off)
 * go to the bottom, by name. Pure, so the client re-sorts the moment a cell changes.
 */
export function sortByFirstWorkDay<E extends { id: string; lastName: string; firstName: string }>(
  employees: readonly E[],
  entries: Readonly<Record<string, Readonly<Record<string, { shiftTypeId: string | null; isDayOff: boolean }>>>>,
  shiftStart: ReadonlyMap<string, string>, // shiftTypeId → "HH:MM:SS"
): E[] {
  const keyOf = new Map<string, string | null>();
  for (const e of employees) {
    let best: string | null = null;
    for (const [date, cell] of Object.entries(entries[e.id] ?? {})) {
      if (cell.isDayOff || !cell.shiftTypeId) continue;
      const k = `${date} ${shiftStart.get(cell.shiftTypeId) ?? "99:99:99"}`;
      if (best === null || k < best) best = k;
    }
    keyOf.set(e.id, best);
  }
  const byName = (a: E, b: E) =>
    a.lastName.localeCompare(b.lastName, "mn") || a.firstName.localeCompare(b.firstName, "mn");
  return [...employees].sort((a, b) => {
    const ka = keyOf.get(a.id) ?? null;
    const kb = keyOf.get(b.id) ?? null;
    if (ka && kb) return ka.localeCompare(kb) || byName(a, b);
    if (ka) return -1;
    if (kb) return 1;
    return byName(a, b);
  });
}
