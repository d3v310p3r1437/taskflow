// Server-only query helpers (NOT a "use server" module, SEC-001).
// One unit-scope model for every module (D-28 Б, Q-31):
//  - org  : super-admin or any of the module's org-wide keys;
//  - unit : any of the module's `:unit` keys → the viewer's units (every membership, primary or
//           secondary) plus all descendants;
//  - none : neither.
// People "in" a unit scope are active users with ANY membership in those units (Q-31 — secondary
// assignments count). Calculations that need one home unit (KPI/OKR roll-ups) keep using primary.
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { users, userOrgUnits } from "@/db/schema";
import { getAuthContext, getUnitScopeIds } from "@/lib/rbac";

export type Scope =
  | { kind: "org" }
  | { kind: "unit"; unitIds: string[] }
  | { kind: "none" };

export async function resolveScope(keys: { org: readonly string[]; unit?: readonly string[] }): Promise<Scope> {
  const ctx = await getAuthContext();
  if (ctx.isSuperAdmin || keys.org.some((k) => ctx.perms.has(k))) return { kind: "org" };
  if (ctx.orgId && keys.unit?.some((k) => ctx.perms.has(k))) {
    return { kind: "unit", unitIds: await getUnitScopeIds(ctx.userId, ctx.orgId) };
  }
  return { kind: "none" };
}

/** Active users of the organization with any membership in the given units (deduplicated). */
export async function usersInUnits(orgId: string, unitIds: readonly string[]): Promise<string[]> {
  if (unitIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ userId: userOrgUnits.userId })
    .from(userOrgUnits)
    .innerJoin(users, eq(users.id, userOrgUnits.userId))
    .where(and(
      inArray(userOrgUnits.orgUnitId, [...unitIds]),
      eq(users.organizationId, orgId),
      eq(users.isActive, true),
    ));
  return rows.map((r) => r.userId);
}
