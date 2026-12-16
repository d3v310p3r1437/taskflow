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
import { db, dbSystem, setOrgResolver } from "@/db";
import { withOrg } from "@/db/with-org";
import { users, organizations, userRoles, roles, rolePermissions, permissions, userOrgUnits, orgUnits } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { collectUnitTreeIds } from "@/lib/org-structure/tree";
import { hasSuperAdminRole, isPermissionGranted, isAnyPermissionGranted } from "./match";
import { currentActionScopes, isAllowedWhileGated, memoGateKind, GATE_MESSAGES, type GateKind } from "./action-gate";
import { getProfileStatus, isManagementUser } from "@/lib/leave-guard";
import { checkComplianceGate, isComplianceExempt } from "@/lib/compliance-guard";
import { effectivePermissions, isPathEnabled } from "@/lib/modules/registry";
import { getMyModules, getOrgModules } from "@/lib/modules/state";

export { allowWhileGated } from "./action-gate";

export class AuthError extends Error {
  constructor(
    public code: "UNAUTHENTICATED" | "FORBIDDEN",
    message: string
  ) {
    super(message);
    this.name = "AuthError";
  }
}

import { getUserOrgId } from "./user-org";
export { getUserOrgId };

/** Role ids held by a user, read in the user's own org context (RLS on user_roles). */
async function getUserRoleIds(userId: string): Promise<string[]> {
  const orgId = await getUserOrgId(userId);
  if (!orgId) return [];
  const rows = await withOrg(orgId, (tx) =>
    tx.select({ roleId: userRoles.roleId }).from(userRoles).where(eq(userRoles.userId, userId)),
  );
  return rows.map((r) => r.roleId);
}

/**
 * True when the user may use the system right now: the user is active and so is their
 * organization (a super-admin keeps access to an inactive org) — SEC-004 / AUTH-002 / Q-22.
 * Read from the DB on every request, so it also covers sessions served from the cookie cache.
 */
const getAccountState = cache(async (userId: string) => {
  const [row] = await db
    .select({ userActive: users.isActive, orgActive: organizations.isActive, mustChangePassword: users.mustChangePassword })
    .from(users)
    .leftJoin(organizations, eq(users.organizationId, organizations.id))
    .where(eq(users.id, userId))
    .limit(1);
  const active = !!row?.userActive && (row.orgActive !== false || (await isSuperAdmin(userId)));
  return { active, mustChangePassword: !!row?.mustChangePassword };
});

export async function isAccountActive(userId: string): Promise<boolean> {
  return (await getAccountState(userId)).active;
}

/** AUTH-009: refuse everything except the forced change while a temporary password is pending. */
async function assertPasswordSettled(userId: string): Promise<void> {
  if (!(await getAccountState(userId)).mustChangePassword) return;
  // Pages render in parallel with the layout that redirects, so a page reaching this first would
  // otherwise show an error; server-action requests (Next-Action header) get a refusal instead.
  if (!(await headers()).has("next-action")) redirect("/change-password");
  throw new AuthError("FORBIDDEN", "Эхлээд түр нууц үгээ солино уу.");
}

/**
 * The Better-Auth session, or null when signed out or the account is inactive. A user with a
 * pending temporary password also gets null (API routes, downloads, streams: AUTH-009) unless
 * `allowPendingPasswordChange` — layouts/pages that route them to /change-password pass it.
 */
// PLAT-004 (8.2): one Better-Auth session lookup (sessions + users rows) per request instead
// of one per requireSession()/layout call. `headers()` returns the same object for the whole
// request, so React's per-request cache dedupes; route handlers (no React scope) just call through.
const getBetterAuthSession = cache((hdrs: Headers) => auth.api.getSession({ headers: hdrs }));

export async function getActiveSession(hdrs: Headers, opts?: { allowPendingPasswordChange?: boolean }) {
  const session = await getBetterAuthSession(hdrs);
  if (!session?.user) return null;
  const state = await getAccountState(session.user.id);
  if (!state.active) return null;
  if (state.mustChangePassword && !opts?.allowPendingPasswordChange) return null;
  return session;
}

/**
 * Resolves the current session or throws UNAUTHENTICATED (also for inactive accounts).
 * While an admin-issued temporary password is pending only the forced change may run (AUTH-009):
 * pass `allowPendingPasswordChange` from that one action.
 */
export async function requireSession(opts?: { allowPendingPasswordChange?: boolean }) {
  const session = await getActiveSession(await headers(), { allowPendingPasswordChange: true });
  if (!session) {
    throw new AuthError("UNAUTHENTICATED", "Нэвтрэх шаардлагатай.");
  }
  if (!opts?.allowPendingPasswordChange) await assertPasswordSettled(session.user.id);
  await assertActionAllowed(session.user.id);
  return session;
}

/**
 * Which layout gate holds this user right now (same rules as the layouts): on leave without a
 * management permission, or locked by an overdue compliance quiz without an exempt permission.
 * Judges isManagementUser / isComplianceExempt from the RAW (module-unstripped) permission keys on
 * purpose: a management key of a disabled module must not suddenly gate its holder. The "quiz
 * module off" case is handled inside checkComplianceGate (RM-23 single source).
 */
async function gateKindOf(userId: string): Promise<GateKind | null> {
  const orgId = await getUserOrgId(userId);
  const perms = (await isSuperAdmin(userId))
    ? ["*"]
    : orgId
      ? effectivePermissions(await getPermissionKeys(userId), await getOrgModules(orgId))
      : await getPermissionKeys(userId);
  if ((await getProfileStatus(userId)) === "on_leave" && !isManagementUser(perms)) return "leave";
  if (!isComplianceExempt(perms)) {
    if (orgId && (await checkComplianceGate(userId, orgId))) return "compliance";
  }
  return null;
}

/**
 * AUTH-009 (4.2a): a gated user may run only the server actions marked allowWhileGated(...).
 * No-op outside a server action (pages, layouts, the post-action re-render, route handlers).
 */
async function assertActionAllowed(userId: string): Promise<void> {
  const scopes = await currentActionScopes();
  if (!scopes) return;
  const kind = await memoGateKind(() => gateKindOf(userId));
  if (kind && !isAllowedWhileGated(kind, scopes)) {
    throw new AuthError("FORBIDDEN", GATE_MESSAGES[kind]);
  }
}

/**
 * Returns true if the user holds a system role named "super-admin".
 * Super-admins bypass per-org scope restrictions.
 */
export const isSuperAdmin = cache(async (userId: string): Promise<boolean> => {
  const orgId = await getUserOrgId(userId);
  if (!orgId) return false;
  // System roles (organization_id NULL) are readable from any org context.
  const systemRoles = await withOrg(orgId, async (tx) => {
    const rows = await tx
      .select({ id: roles.id })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, userId))
      .limit(20);

    // Fetch role details to check is_system + name
    if (rows.length === 0) return [];
    const roleIds = rows.map((r) => r.id);
    return tx
      .select({ name: roles.name, isSystem: roles.isSystem })
      .from(roles)
      .where(inArray(roles.id, roleIds));
  });

  return hasSuperAdminRole(systemRoles);
});

/** A user's granted permission keys (roles → role_permissions). Request-cached per user. */
const getPermissionKeys = cache(async (userId: string): Promise<string[]> => {
  const roleIds = await getUserRoleIds(userId);
  if (roleIds.length === 0) return [];
  const granted = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(inArray(rolePermissions.roleId, roleIds));
  return [...new Set(granted.map((p) => p.key))];
});

/**
 * RM-23: granted keys minus those of modules switched off for the user's organization, so a
 * disabled module's permissions act as if never granted (UI, requirePermission, layouts).
 * No org = nothing to strip (no module rows). gateKindOf uses the same stripped set (R10).
 */
async function getModulePermissionKeys(userId: string, orgId: string | null): Promise<string[]> {
  const keys = await getPermissionKeys(userId);
  if (!orgId) return keys;
  return effectivePermissions(keys, await getOrgModules(orgId));
}

export type AuthContext = {
  session: Awaited<ReturnType<typeof requireSession>>;
  userId: string;
  orgId: string | null;
  isSuperAdmin: boolean;
  /** Granted keys; a super-admin passes every check regardless of this set. */
  perms: ReadonlySet<string>;
};

/**
 * RBAC_PROPOSAL В: the caller's identity and rights, resolved once per request (React cache).
 * requirePermission / requireAnyPermission read it, so an action that checks several keys costs
 * one lookup. Throws UNAUTHENTICATED like requireSession.
 */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  const session = await requireSession();
  const userId = session.user.id;
  const [superAdmin, orgId] = await Promise.all([isSuperAdmin(userId), getUserOrgId(userId)]);
  const perms = superAdmin ? new Set<string>() : new Set(await getModulePermissionKeys(userId, orgId));
  return { session, userId, orgId, isSuperAdmin: superAdmin, perms };
});

/**
 * Returns the organization_id of the authenticated user.
 * Throws UNAUTHENTICATED if no session.
 */
export const getSessionOrgId = cache(async (): Promise<string> => {
  const session = await requireSession();
  const orgId = await getUserOrgId(session.user.id);
  if (!orgId) throw new AuthError("UNAUTHENTICATED", "Нэвтрэх шаардлагатай.");
  return orgId;
});

// RM-07 / D-52: the routed db client asks the request's session for its organization. It must not
// go through the routed `db` itself (getSessionOrgId → getUserOrgId → db → resolver → the same
// pending cache entry = deadlock), so it reads the Better-Auth session and users via the owner pool.
const resolveRequestOrg = cache(async (): Promise<string | "system" | null> => {
  const session = await getBetterAuthSession(await headers());
  if (!session?.user) return null;
  const userId = session.user.id;
  // dbSystem: resolving the caller's own organization — there is no org context yet by definition.
  const [row] = await dbSystem.select({ org: users.organizationId }).from(users).where(eq(users.id, userId)).limit(1);
  // dbSystem: super-admin check before any org context (user_roles is under RLS).
  const sys = await dbSystem
    .select({ name: roles.name, isSystem: roles.isSystem })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));
  if (hasSuperAdminRole(sys)) return "system";
  return row?.org ?? null;
});
setOrgResolver(resolveRequestOrg);

/**
 * Returns the current user's effective permission keys.
 * Super-admins get ["*"] (wildcard — matches everything).
 * Unauthenticated users or errors get [] (fail-closed).
 * React-cached — deduplicated across server components within the same request.
 */
export const getMyPermissions = cache(async (): Promise<string[]> => {
  try {
    const session = await getActiveSession(await headers());
    if (!session) return [];

    const userId = session.user.id;
    // Super-admin keeps the wildcard; module routes/nav are still checked separately (no bypass).
    if (await isSuperAdmin(userId)) return ["*"];
    return await getModulePermissionKeys(userId, await getUserOrgId(userId));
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
      // RM-23: a soft navigation into a switched-off module skips the (guarded)/layout check, so the
      // page's own data call is what fails here — send it to the module page, not "no permission".
      const pathname = (await headers()).get("x-pathname") ?? "";
      const modules = pathname ? await getMyModules().catch(() => null) : null;
      if (modules && !isPathEnabled(pathname, modules)) redirect("/module-disabled");
      redirect("/forbidden");
    }
    throw err;
  }
}

/**
 * SEC-005 (D-08 а): a super-admin account may only be edited, deactivated, have its password
 * reset or its roles changed by another super-admin.
 */
export async function assertMayManageUser(actorUserId: string, targetUserId: string): Promise<void> {
  if (actorUserId === targetUserId) return;
  if (await isSuperAdmin(actorUserId)) return;
  if (await isSuperAdmin(targetUserId)) {
    throw new AuthError("FORBIDDEN", "Super-admin хэрэглэгчийг зөвхөн super-admin өөрчилнө.");
  }
}

/**
 * Asserts the current session has AT LEAST ONE of the given permission keys.
 * Returns the session and the full set of granted keys so the caller can
 * decide which scope applies (broad vs. :unit variant).
 */
export async function requireAnyPermission(permissionKeys: string[]) {
  const ctx = await getAuthContext();
  if (ctx.isSuperAdmin) return { session: ctx.session, grantedKeys: permissionKeys };

  const grantedKeys = [...ctx.perms];
  if (!isAnyPermissionGranted(grantedKeys, permissionKeys)) {
    throw new AuthError("FORBIDDEN", "Энэ үйлдлийг гүйцэтгэх эрх байхгүй.");
  }

  return { session: ctx.session, grantedKeys };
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

  return collectUnitTreeIds(allUnits, assignedRows.map((r) => r.orgUnitId));
}

/**
 * Asserts the current session has the given permission key.
 * Returns the session so callers don't need a second call.
 */
export async function requirePermission(permissionKey: string) {
  const ctx = await getAuthContext();

  // Super-admins bypass all permission checks
  if (ctx.isSuperAdmin) return ctx.session;

  if (!isPermissionGranted([...ctx.perms], permissionKey)) {
    throw new AuthError(
      "FORBIDDEN",
      `Энэ үйлдлийг гүйцэтгэх эрх байхгүй. (${permissionKey})`
    );
  }

  return ctx.session;
}
