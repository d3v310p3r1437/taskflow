// Server-only query helpers (NOT a "use server" module).
import { and, eq } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { users, userRoles, rolePermissions, permissions } from "@/db/schema";

/** Active users of the organization holding hr:write (HR notification recipients). */
export async function hrWriteUserIds(orgId: string): Promise<string[]> {
  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .innerJoin(users, eq(userRoles.userId, users.id))
    .where(and(eq(permissions.key, "hr:write"), eq(users.organizationId, orgId), eq(users.isActive, true))));
  return rows.map((r) => r.userId);
}
