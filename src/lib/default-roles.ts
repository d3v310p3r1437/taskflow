import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { permissions, roles, rolePermissions } from "@/db/schema";
import { QUIZ_TAKER_ROLE_NAME } from "@/lib/quiz-taker-guard";
import { DEFAULT_ROLES, HR_ROLE_NAME, ORG_ADMIN_ROLE_NAME } from "@/lib/rbac/catalog";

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
/**
 * Seeds the default roles. Pass `tx` (already in the org's context, e.g. a `withOrg` transaction)
 * to make it part of a larger atomic flow (ORG-005); otherwise it opens its own.
 */
export async function createDefaultRolesForOrg(orgId: string, tx?: OrgTx): Promise<void> {
  // Keys are created ONLY by the catalog sync (scripts/backfill-permissions.ts), whose one-off
  // transition grants run in the pass that creates a key; keys not yet synced are skipped here.
  const run = async (t: OrgTx) => {
    const allPerms = await t.select().from(permissions);
    const permMap = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));
    for (const role of DEFAULT_ROLES) {
      await ensureRoleWithPerms(t, orgId, role.name, role.description, [...role.keys], permMap);
    }
  };
  // RLS: roles are written in the new organization's context (sequential — one tx connection).
  if (tx) await run(tx);
  else await withOrg(orgId, run);
}

export { ORG_ADMIN_PERMISSION_KEYS, HR_PERMISSION_KEYS, QUIZ_TAKER_PERMISSION_KEYS };
