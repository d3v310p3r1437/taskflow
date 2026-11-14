/**
 * LEAVE-008: which org units the yearly leave stats may count.
 * - `null`  → no filter (whole organization; full hr:read without a unit selection)
 * - a set   → only employees whose primary current unit is in it (empty set → nothing)
 * A unit-scoped reader (`scopeIds` given) never sees outside their scope: a selected unit outside it
 * yields an empty set, no selection yields the whole scope.
 */
export function yearlyStatsUnitFilter(unitId: string | undefined, scopeIds: string[] | null): Set<string> | null {
  if (scopeIds) {
    if (unitId) return new Set(scopeIds.includes(unitId) ? [unitId] : []);
    return new Set(scopeIds);
  }
  return unitId ? new Set([unitId]) : null;
}
