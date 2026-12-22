/** Monthly timesheet loader (MP-01) — scope-filtered. Not "use server". */
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users, userOrgUnits, orgUnits } from "@/db/schema";
import { collectUnitTreeIds } from "@/lib/org-structure/tree";
import { loadAttendance } from "./load";
import { monthRange, addDays } from "./dates";
import { summarizeTimesheet, type TimesheetRow, type TimesheetUser } from "./timesheet";
import type { AttendanceScope } from "./scope";

export type TimesheetUnitOption = { id: string; name: string };

export type Timesheet = {
  month: string;
  dates: string[];
  rows: TimesheetRow[];
  units: TimesheetUnitOption[];
};

export async function getTimesheetCore(input: {
  orgId: string;
  scope: AttendanceScope;
  month: string;
  unitId?: string;
  now?: Date;
}): Promise<Timesheet> {
  const { orgId, scope, month } = input;
  const { from, to } = monthRange(month);
  const dates: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);

  const allUnits = await db.select({ id: orgUnits.id, name: orgUnits.name, parentId: orgUnits.parentId })
    .from(orgUnits).where(eq(orgUnits.organizationId, orgId)).orderBy(asc(orgUnits.name));
  const unitName = new Map(allUnits.map((u) => [u.id, u.name]));
  const units = allUnits.filter((u) => scope.all || scope.unitIds.has(u.id)).map((u) => ({ id: u.id, name: u.name }));

  // Which units' members are listed: the filter's subtree (must be inside the scope) or the whole scope.
  let filter: Set<string> | null = scope.all ? null : new Set(scope.unitIds);
  if (input.unitId) {
    if (!scope.all && !scope.unitIds.has(input.unitId)) return { month, dates, rows: [], units };
    filter = new Set(collectUnitTreeIds(allUnits, [input.unitId]));
  }
  if (filter && filter.size === 0) return { month, dates, rows: [], units };

  const members = await db.select({
    userId: users.id, lastName: users.lastName, firstName: users.firstName,
    unitId: userOrgUnits.orgUnitId, isPrimary: userOrgUnits.isPrimary,
  }).from(users)
    .leftJoin(userOrgUnits, eq(userOrgUnits.userId, users.id))
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
    .orderBy(asc(users.lastName), asc(users.firstName));

  const byUser = new Map<string, { name: string; unitIds: string[]; primary?: string }>();
  for (const r of members) {
    const e = byUser.get(r.userId) ?? { name: [r.lastName, r.firstName].filter(Boolean).join(" "), unitIds: [] };
    if (r.unitId) {
      e.unitIds.push(r.unitId);
      if (r.isPrimary) e.primary = r.unitId;
    }
    byUser.set(r.userId, e);
  }

  const listed: TimesheetUser[] = [];
  for (const [userId, e] of byUser) {
    if (filter && !e.unitIds.some((id) => filter!.has(id))) continue;
    const shown = e.primary ?? e.unitIds.find((id) => !filter || filter.has(id)) ?? e.unitIds[0];
    listed.push({ userId, name: e.name, unit: shown ? unitName.get(shown) ?? "" : "" });
  }

  const results = await loadAttendance(orgId, listed.map((u) => u.userId), from, to, input.now);
  return { month, dates, rows: summarizeTimesheet(results, listed), units };
}
