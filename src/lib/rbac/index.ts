/**
 * Server-side RBAC guards for Server Actions.
 *
 * Usage:
 *   await requirePermission("organizations:update");
 *   const superAdmin = await isSuperAdmin(session.user.id);
 */
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { db } from "@/db";
import { users, userRoles, roles, rolePermissions, permissions, userOrgUnits, orgUnits } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";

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
export const getSessionOrgId = cache(async (): Promise<string> => {
  const session = await requireSession();
  const [row] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  return row.organizationId;
});

/**
 * Returns the current user's effective permission keys.
 * Super-admins get ["*"] (wildcard — matches everything).
 * Unauthenticated users or errors get [] (fail-closed).
 * React-cached — deduplicated across server components within the same request.
 */
export const getMyPermissions = cache(async (): Promise<string[]> => {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return [];

    const userId = session.user.id;
    if (await isSuperAdmin(userId)) return ["*"];

    const userRoleRows = await db
      .select({ roleId: userRoles.roleId })
      .from(userRoles)
      .where(eq(userRoles.userId, userId));

    if (userRoleRows.length === 0) return [];

    const roleIds = userRoleRows.map((r) => r.roleId);
    const granted = await db
      .select({ key: permissions.key })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(inArray(rolePermissions.roleId, roleIds));

    return [...new Set(granted.map((p) => p.key))];
  } catch {
    return [];
  }
});

/**
 * Returns the org_unit_id of the authenticated user's primary assignment, or null.
 * Used to pre-fill org unit selects in create forms.
 */
export async function getSessionPrimaryUnitId(): Promise<string | null> {
  const session = await requireSession();
  const [row] = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, session.user.id), eq(userOrgUnits.isPrimary, true)))
    .limit(1);
  return row?.orgUnitId ?? null;
}

/**
 * Wraps a promise from a server action; redirects to /forbidden on FORBIDDEN.
 * Use in RSC pages only — not inside server action mutations.
 */
export async function guard<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      redirect("/forbidden");
    }
    throw err;
  }
}

/**
 * Asserts the current session has AT LEAST ONE of the given permission keys.
 * Returns the session and the full set of granted keys so the caller can
 * decide which scope applies (broad vs. :unit variant).
 */
export async function requireAnyPermission(permissionKeys: string[]) {
  const session = await requireSession();
  const userId = session.user.id;

  if (await isSuperAdmin(userId)) return { session, grantedKeys: permissionKeys };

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

  const grantedSet = new Set(granted.map((p) => p.key));
  if (!permissionKeys.some((k) => grantedSet.has(k))) {
    throw new AuthError("FORBIDDEN", "Энэ үйлдлийг гүйцэтгэх эрх байхгүй.");
  }

  return { session, grantedKeys: [...grantedSet] };
}

/**
 * Returns all unit IDs the user is scoped to:
 * their own user_org_units entries PLUS all recursive descendants.
 * Uses a visited set to guard against circular hierarchies.
 */
export async function getUnitScopeIds(userId: string, userOrgId: string): Promise<string[]> {
  const assignedRows = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(eq(userOrgUnits.userId, userId));

  if (assignedRows.length === 0) return [];

  const allUnits = await db
    .select({ id: orgUnits.id, parentId: orgUnits.parentId })
    .from(orgUnits)
    .where(eq(orgUnits.organizationId, userOrgId));

  const childMap = new Map<string, string[]>();
  for (const u of allUnits) {
    if (u.parentId) {
      if (!childMap.has(u.parentId)) childMap.set(u.parentId, []);
      childMap.get(u.parentId)!.push(u.id);
    }
  }

  const visited = new Set<string>();
  const queue = assignedRows.map((r) => r.orgUnitId);
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const child of childMap.get(id) ?? []) queue.push(child);
  }
  return [...visited];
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
