/**
 * Server-side RBAC guard for Server Actions.
 *
 * Usage (inside a Server Action):
 *   await requirePermission("organizations:update");
 *
 * Throws a typed AuthError so the calling action can catch it and return
 * a structured error to the client without leaking internals.
 *
 * Permission check path:
 *   session → user_roles (for this user) → role_permissions → permissions.key
 */
import { headers } from "next/headers";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { userRoles, rolePermissions, permissions } from "@/db/schema";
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

/**
 * Asserts the current request has an authenticated session with the given
 * permission key. Throws AuthError otherwise.
 *
 * Call at the top of every Server Action that mutates data.
 */
export async function requirePermission(permissionKey: string): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    throw new AuthError("UNAUTHENTICATED", "Нэвтрэх шаардлагатай.");
  }

  const userId = session.user.id;

  // Fetch all role IDs for this user
  const userRoleRows = await db
    .select({ roleId: userRoles.roleId })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));

  if (userRoleRows.length === 0) {
    throw new AuthError("FORBIDDEN", "Энэ үйлдлийг гүйцэтгэх эрх байхгүй.");
  }

  const roleIds = userRoleRows.map((r) => r.roleId);

  // Fetch all permission keys reachable via those roles
  const granted = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(inArray(rolePermissions.roleId, roleIds));

  const hasPermission = granted.some((p) => p.key === permissionKey);

  if (!hasPermission) {
    throw new AuthError(
      "FORBIDDEN",
      `Энэ үйлдлийг гүйцэтгэх эрх байхгүй. (${permissionKey})`
    );
  }
}

/**
 * Returns the current session user, or throws AuthError if unauthenticated.
 * Use when you only need the session, not a permission check.
 */
export async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new AuthError("UNAUTHENTICATED", "Нэвтрэх шаардлагатай.");
  }
  return session;
}
