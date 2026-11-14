/**
 * Q-13 headcount — one definition for every module:
 * - "Нийт" (total)    = users.is_active ∧ profile status ≠ archive (on_leave counts)
 * - "Идэвхтэй" (active) = users.is_active ∧ profile status = active (performance denominators)
 * - users without an employee profile are never counted.
 * SQL counterpart: `headcountWhere()` in `src/server/queries/headcount.ts`.
 */

export const PROFILE_STATUS = {
  active: "active",
  onLeave: "on_leave",
  archive: "archive",
} as const;

export type SnapshotRow = { profileStatus: string; cnt: number; isActive?: boolean };

/** HR dashboard snapshot (rows grouped by profile status and users.is_active). */
export function calcHeadcount(rows: SnapshotRow[]) {
  let total = 0, active = 0, onLeave = 0, archived = 0;
  for (const r of rows) {
    const userActive = r.isActive ?? true;
    if (r.profileStatus === PROFILE_STATUS.archive) {
      archived += r.cnt;
      continue;
    }
    if (!userActive) continue;
    total += r.cnt;
    if (r.profileStatus === PROFILE_STATUS.active) active += r.cnt;
    else if (r.profileStatus === PROFILE_STATUS.onLeave) onLeave += r.cnt;
  }
  return {
    totalEmployees: total,
    activeEmployees: active,
    onLeaveEmployees: onLeave,
    archivedEmployees: archived,
  };
}
