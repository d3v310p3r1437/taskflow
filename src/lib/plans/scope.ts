/**
 * Who manages which plans (RM-01a) — the review / OKR scope pattern. Not "use server": helpers are
 * never RPC endpoints.
 *   plan:manage (or super-admin) → every plan of the org, org-level plans included.
 *   plan:manage:unit             → plans of the user's units and their descendants; fail-closed.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { users, userOrgUnits } from "@/db/schema/users";
import { orgUnits } from "@/db/schema/organizations";
import { collectUnitTreeIds } from "@/lib/org-structure/tree";
import { planItems, planItemCollaborators } from "@/db/schema/plans";
import { userRoles, rolePermissions, permissions } from "@/db/schema/rbac";
import { isSuperAdmin, getMyPermissions, getUnitScopeIds } from "@/lib/rbac";

export type PlanScope = {
  hasManage: boolean;            // org-wide
  unitScope: Set<string> | null; // null = all units
};

export async function resolvePlanScope(userId: string, orgId: string): Promise<PlanScope> {
  if (await isSuperAdmin(userId)) return { hasManage: true, unitScope: null };
  const perms = await getMyPermissions();
  if (perms.includes("*") || perms.includes("plan:manage")) return { hasManage: true, unitScope: null };
  if (perms.includes("plan:manage:unit")) return { hasManage: false, unitScope: new Set(await getUnitScopeIds(userId, orgId)) };
  return { hasManage: false, unitScope: new Set() };
}

export const isPlanManager = (s: PlanScope) => s.hasManage || (s.unitScope?.size ?? 0) > 0;

/** May manage a plan of this unit (null = organization-level plan → org-wide managers only). */
export function canManagePlanUnit(s: PlanScope, orgUnitId: string | null): boolean {
  if (s.hasManage) return true;
  return orgUnitId != null && (s.unitScope?.has(orgUnitId) ?? false);
}

/**
 * Who may own / collaborate on an item of this plan: active users of the org; for a unit plan only
 * members of that unit or its sub-units (Q-31: primary or secondary membership). The manager's own
 * scope over the plan is checked separately (canManagePlanUnit).
 */
export async function filterAssignableUsers(ids: string[], planUnitId: string | null, orgId: string): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const active = await db.select({ id: users.id }).from(users)
    .where(and(inArray(users.id, unique), eq(users.organizationId, orgId), eq(users.isActive, true)));
  const activeIds = active.map((r) => r.id);
  if (planUnitId == null || activeIds.length === 0) return activeIds;
  const units = await planUnitTree(orgId, planUnitId);
  const rows = await db.selectDistinct({ userId: userOrgUnits.userId }).from(userOrgUnits)
    .where(and(inArray(userOrgUnits.userId, activeIds), inArray(userOrgUnits.orgUnitId, units)));
  const ok = new Set(rows.map((r) => r.userId));
  return activeIds.filter((id) => ok.has(id));
}

/** The plan's unit and all its descendants. */
export async function planUnitTree(orgId: string, planUnitId: string): Promise<string[]> {
  const all = await db.select({ id: orgUnits.id, parentId: orgUnits.parentId }).from(orgUnits).where(eq(orgUnits.organizationId, orgId));
  return collectUnitTreeIds(all, [planUnitId]);
}

/**
 * Active users who may review reports of a plan in this unit: holders of plan:manage, plus holders of
 * plan:manage:unit who belong to the unit or one of its ancestors (unit scope covers descendants).
 */
export async function planManagerIds(orgId: string, orgUnitId: string | null): Promise<string[]> {
  // user_roles / role_permissions are RLS stage-1 tables → read inside withOrg.
  const holders = await withOrg(orgId, (tx) => tx
    .selectDistinct({ userId: userRoles.userId, key: permissions.key })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true), inArray(permissions.key, ["plan:manage", "plan:manage:unit"]))));
  const out = new Set(holders.filter((h) => h.key === "plan:manage").map((h) => h.userId));
  const unitHolders = [...new Set(holders.filter((h) => h.key === "plan:manage:unit").map((h) => h.userId))];
  if (orgUnitId && unitHolders.length > 0) {
    const all = await db.select({ id: orgUnits.id, parentId: orgUnits.parentId }).from(orgUnits).where(eq(orgUnits.organizationId, orgId));
    const parentOf = new Map(all.map((u) => [u.id, u.parentId]));
    const chain: string[] = [];
    for (let cur: string | null | undefined = orgUnitId, guard = 0; cur && guard < 100; cur = parentOf.get(cur), guard++) chain.push(cur);
    const members = await db.selectDistinct({ userId: userOrgUnits.userId }).from(userOrgUnits)
      .where(and(inArray(userOrgUnits.userId, unitHolders), inArray(userOrgUnits.orgUnitId, chain)));
    for (const m of members) out.add(m.userId);
  }
  return [...out];
}

/** Everyone who sees this plan: its managers in scope plus every owner / collaborator of its items. */
export async function planAudience(orgId: string, planId: string, orgUnitId: string | null): Promise<string[]> {
  const [managers, owners, collabs] = await Promise.all([
    planManagerIds(orgId, orgUnitId),
    db.select({ id: planItems.ownerId }).from(planItems).where(and(eq(planItems.planId, planId), eq(planItems.organizationId, orgId))),
    db.select({ id: planItemCollaborators.userId }).from(planItemCollaborators)
      .innerJoin(planItems, eq(planItems.id, planItemCollaborators.planItemId))
      .where(and(eq(planItems.planId, planId), eq(planItems.organizationId, orgId))),
  ]);
  return [...new Set([...managers, ...owners.map((o) => o.id), ...collabs.map((c) => c.id)].filter((x): x is string => !!x))];
}
