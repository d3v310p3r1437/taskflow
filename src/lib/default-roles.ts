import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { permissions, roles, rolePermissions } from "@/db/schema";

const ORG_ADMIN_PERMISSION_KEYS = [
  "organizations:list", "organizations:update",
  "units:list", "units:create", "units:update", "units:toggle",
  "unit-types:list", "unit-types:create", "unit-types:update",
  "users:list", "users:create", "users:update", "users:toggle",
  "positions:list", "positions:create", "positions:update", "positions:delete",
  "roles:list", "roles:create", "roles:update",
  "hr:read", "hr:write", "hr:read-sensitive",
  "meetings:list", "meetings:create", "meetings:update",
  "evaluation-config:read", "evaluation-config:update",
  "announcement:manage",
  "safety:manage",
  "audit:read",
  "feed:moderate",
  "values:manage",
  "quiz:manage",
  "survey:manage",
  "review:manage",
  "kpi:manage",
  "okr:manage",
  "badge:manage",
];

const HR_PERMISSION_KEYS = ["hr:read", "hr:write", "employee:read-own"];

async function ensureRoleWithPerms(
  tx: typeof db,
  orgId: string,
  name: string,
  description: string,
  permKeys: string[],
  permMap: Record<string, string>,
): Promise<string> {
  let [existing] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.organizationId, orgId), eq(roles.name, name)))
    .limit(1);

  if (!existing) {
    [existing] = await tx
      .insert(roles)
      .values({ organizationId: orgId, name, description, isSystem: false })
      .returning({ id: roles.id });
  }

  const roleId = existing.id;

  const existingPerms = await tx
    .select({ permissionId: rolePermissions.permissionId })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, roleId));
  const existingSet = new Set(existingPerms.map((r) => r.permissionId));

  const missing = permKeys
    .map((k) => permMap[k])
    .filter((id): id is string => !!id && !existingSet.has(id));

  if (missing.length > 0) {
    await tx.insert(rolePermissions).values(missing.map((permissionId) => ({ roleId, permissionId })));
  }

  return roleId;
}

/**
 * Idempotent — safe to call multiple times. Creates org-admin and HR roles
 * for the given org if they don't exist, then ensures their permissions are complete.
 */
export async function createDefaultRolesForOrg(orgId: string): Promise<void> {
  const allPerms = await db.select().from(permissions);
  const permMap = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));

  await Promise.all([
    ensureRoleWithPerms(db, orgId, "org-admin", "Байгууллагын администратор", ORG_ADMIN_PERMISSION_KEYS, permMap),
    ensureRoleWithPerms(db, orgId, "Хүний нөөцийн ажилтан", "Хүний нөөцийн модулийн бүрэн эрх", HR_PERMISSION_KEYS, permMap),
  ]);
}

export { ORG_ADMIN_PERMISSION_KEYS, HR_PERMISSION_KEYS };
