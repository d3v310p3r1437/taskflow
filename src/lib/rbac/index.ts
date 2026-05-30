/**
 * Server-side RBAC guards for Server Actions.
 *
 * Usage:
 *   await requirePermission("organizations:update");
 *   const superAdmin = await isSuperAdmin(session.user.id);
 */
import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { users, userRoles, roles, rolePermissions, permissions } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";

export class AuthError extends Error {
  constructor(
    public code: "UNAUTHENTICATED" | "FORBIDDEN",
    message: string
  ) {
    super(message);
    this.name = "AuthError";
  }
}

/** Resolves the current session or throws UNAUTHENTICATED. */
export async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new AuthError("UNAUTHENTICATED", "Нэвтрэх шаардлагатай.");
  }
  return session;
}

/**
 * Returns true if the user holds a system role named "super-admin".
 * Super-admins bypass per-org scope restrictions.
 */
export async function isSuperAdmin(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: roles.id })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId))
    .limit(20);

  // Fetch role details to check is_system + name
  if (rows.length === 0) return false;
  const roleIds = rows.map((r) => r.id);
  const systemRoles = await db
    .select({ name: roles.name, isSystem: roles.isSystem })
    .from(roles)
    .where(inArray(roles.id, roleIds));

  return systemRoles.some((r) => r.isSystem && r.name === "super-admin");
}

/**
 * Returns the organization_id of the authenticated user.
 * Throws UNAUTHENTICATED if no session.
 */
export async function getSessionOrgId(): Promise<string> {
  const session = await requireSession();
  const [row] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  return row.organizationId;
}

/**
 * Asserts the current session has the given permission key.
 * Returns the session so callers don't need a second call.
 */
export async function requirePermission(permissionKey: string) {
  const session = await requireSession();
  const userId = session.user.id;

  // Super-admins bypass all permission checks
  if (await isSuperAdmin(userId)) return session;

  const userRoleRows = await db
    .select({ roleId: userRoles.roleId })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));

  if (userRoleRows.length === 0) {
    throw new AuthError("FORBIDDEN", "Энэ үйлдлийг гүйцэтгэх эрх байхгүй.");
  }

  const roleIds = userRoleRows.map((r) => r.roleId);
  const granted = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(inArray(rolePermissions.roleId, roleIds));

  if (!granted.some((p) => p.key === permissionKey)) {
    throw new AuthError(
      "FORBIDDEN",
      `Энэ үйлдлийг гүйцэтгэх эрх байхгүй. (${permissionKey})`
    );
  }

  return session;
}
