import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { permissions, roles, rolePermissions } from "@/db/schema";
import { QUIZ_TAKER_ROLE_NAME } from "@/lib/quiz-taker-guard";
import { DEFAULT_ROLES, HR_ROLE_NAME, ORG_ADMIN_ROLE_NAME, PERMISSIONS } from "@/lib/rbac/catalog";

// Single source: src/lib/rbac/catalog.ts (phase 4.1)
const roleKeys = (name: string): string[] => [...DEFAULT_ROLES.find((r) => r.name === name)!.keys];
const ORG_ADMIN_PERMISSION_KEYS = roleKeys(ORG_ADMIN_ROLE_NAME);
const HR_PERMISSION_KEYS = roleKeys(HR_ROLE_NAME);
const QUIZ_TAKER_PERMISSION_KEYS = roleKeys(QUIZ_TAKER_ROLE_NAME);

async function ensureRoleWithPerms(
  tx: OrgTx,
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
 * Idempotent — safe to call multiple times. Creates the catalog DEFAULT_ROLES (org-admin, HR,
 * Ажилтан, Тест өгөгч) for the org if missing, then ensures their permissions are complete.
 */
export async function createDefaultRolesForOrg(orgId: string): Promise<void> {
  // permissions is a global table (no RLS): make sure every catalog key exists first
  await db
    .insert(permissions)
    .values(PERMISSIONS.map(({ key, description }) => ({ key, description })))
    .onConflictDoNothing();
  const allPerms = await db.select().from(permissions);
  const permMap = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));

  // RLS: roles are written in the new organization's context (sequential — one tx connection).
  await withOrg(orgId, async (tx) => {
    for (const role of DEFAULT_ROLES) {
      await ensureRoleWithPerms(tx, orgId, role.name, role.description, [...role.keys], permMap);
    }
  });
}

export { ORG_ADMIN_PERMISSION_KEYS, HR_PERMISSION_KEYS, QUIZ_TAKER_PERMISSION_KEYS };
