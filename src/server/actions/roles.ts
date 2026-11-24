"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, withOrgOrSystem } from "@/db/with-org";
import { roles, permissions, rolePermissions, userRoles, users } from "@/db/schema";
import { requirePermission, getSessionOrgId, getUserOrgId, isSuperAdmin, assertMayManageUser, getMyPermissions } from "@/lib/rbac";
import { findUngrantableKeys } from "@/lib/rbac/catalog";
import { roleFormSchema, setPermissionsSchema } from "@/lib/validators/roles";
import { writeAuditLog } from "@/lib/audit";
import { revokeUserSessions } from "@/lib/auth/revoke";
import { checkRoleAssignable } from "@/lib/rbac/assign-role";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";

/**
 * Role by id. RLS: read in the session org's context (own + system roles); a super-admin may act
 * on any organization's role, so the lookup goes through dbSystem for them (withOrgOrSystem).
 */
async function findRoleById(id: string, superAdmin: boolean) {
  const orgId = superAdmin ? null : await getSessionOrgId();
  const [role] = await withOrgOrSystem(orgId, (c) =>
    c.select().from(roles).where(eq(roles.id, id)).limit(1),
  );
  return role;
}

// ── Read ────────────────────────────────────────────────────

export async function getRoles() {
  const session = await requirePermission("roles:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  // RLS: own org's roles; super-admin (orgId null) lists every org's roles via dbSystem.
  const rows = await withOrgOrSystem(orgId, (c) => c
    .select({
      id:             roles.id,
      organizationId: roles.organizationId,
      name:           roles.name,
      description:    roles.description,
      isSystem:       roles.isSystem,
      createdAt:      roles.createdAt,
    })
    .from(roles)
    .orderBy(roles.isSystem, roles.name));

  const filtered = superAdmin
    ? rows
    : rows.filter((r) => !r.isSystem && r.organizationId === orgId);

  if (filtered.length === 0) return [];

  const roleIds = filtered.map((r) => r.id);
  const counts = await db
    .select({
      roleId:          rolePermissions.roleId,
      permissionCount: sql<number>`cast(count(*) as integer)`.as("permission_count"),
    })
    .from(rolePermissions)
    .where(inArray(rolePermissions.roleId, roleIds))
    .groupBy(rolePermissions.roleId);

  const countMap = new Map(counts.map((c) => [c.roleId, Number(c.permissionCount)]));

  return filtered.map((r) => ({
    ...r,
    permissionCount: countMap.get(r.id) ?? 0,
  }));
}

export async function getRoleById(id: string) {
  const session = await requirePermission("roles:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const role = await findRoleById(id, superAdmin);

  if (!role) return null;

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (role.isSystem || role.organizationId !== orgId) return null;
  }

  const perms = await db
    .select({ permissionId: rolePermissions.permissionId })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, id));

  return {
    ...role,
    permissionIds: perms.map((p) => p.permissionId),
  };
}

export async function getAllPermissions() {
  await requirePermission("roles:list");
  return db
    .select({ id: permissions.id, key: permissions.key, description: permissions.description })
    .from(permissions)
    .orderBy(permissions.key);
}

export async function getUserRoles(userId: string) {
  const session = await requirePermission("users:update");
  // AUTH-005: only users of the caller's org (a super-admin may read any).
  if (!(await isSuperAdmin(session.user.id))) {
    const [target] = await db.select({ organizationId: users.organizationId }).from(users).where(eq(users.id, userId)).limit(1);
    if (!target || target.organizationId !== (await getSessionOrgId())) return [];
  }

  // RLS: the target user's roles are read in that user's organization context.
  const targetOrgId = await getUserOrgId(userId);
  if (!targetOrgId) return [];
  const rows = await withOrg(targetOrgId, (tx) => tx
    .select({
      id:     userRoles.id,
      roleId: userRoles.roleId,
      name:   roles.name,
      isSystem: roles.isSystem,
      description: roles.description,
    })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId))
    .orderBy(roles.isSystem, roles.name));

  return rows;
}

// ── Create ──────────────────────────────────────────────────

export async function createRole(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("roles:create");
    const superAdmin = await isSuperAdmin(session.user.id);
    const sessionOrgId = await getSessionOrgId();
    const pickedOrgId = formData.get("organizationId") as string | null;
    const orgId = superAdmin && pickedOrgId ? pickedOrgId : sessionOrgId;

    const parsed = roleFormSchema.safeParse({
      name:        formData.get("name") as string,
      description: (formData.get("description") as string) || "",
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const created = await withOrg(orgId, async (tx) => {
      const [existing] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.organizationId, orgId), eq(roles.name, parsed.data.name)))
        .limit(1);
      if (existing) return null;

      const [row] = await tx
        .insert(roles)
        .values({
          organizationId: orgId,
          name:           parsed.data.name,
          description:    parsed.data.description || null,
          isSystem:       false,
        })
        .returning({ id: roles.id });
      return row;
    });
    if (!created) {
      return {
        ok: false,
        error: "Ийм нэртэй дүр аль хэдийн бүртгэлтэй байна.",
        fieldErrors: { name: "Ийм нэртэй дүр аль хэдийн бүртгэлтэй байна." },
      };
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "role.created",
      targetType:     "role",
      targetId:       created.id,
      targetLabel:    parsed.data.name,
      summary:        `"${parsed.data.name}" дүр үүслээ`,
    });

    revalidatePath("/roles");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    logActionError("roles#createRole", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Update ──────────────────────────────────────────────────

export async function updateRole(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("roles:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const current = await findRoleById(id, superAdmin);
    if (!current) return { ok: false, error: "Дүр олдсонгүй." };
    if (current.isSystem) return { ok: false, error: "Системийн дүрийг засах боломжгүй." };
    const roleOrgId = current.organizationId!;

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ дүрийг засах эрх байхгүй." };
      }
    }

    const parsed = roleFormSchema.safeParse({
      name:        formData.get("name") as string,
      description: (formData.get("description") as string) || "",
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    if (parsed.data.name !== current.name) {
      const [taken] = await withOrg(roleOrgId, (tx) => tx
        .select({ id: roles.id })
        .from(roles)
        .where(
          and(
            eq(roles.organizationId, current.organizationId!),
            eq(roles.name, parsed.data.name)
          )
        )
        .limit(1));
      if (taken) {
        return {
          ok: false,
          error: "Ийм нэртэй дүр аль хэдийн бүртгэлтэй байна.",
          fieldErrors: { name: "Ийм нэртэй дүр аль хэдийн бүртгэлтэй байна." },
        };
      }
    }

    await withOrg(roleOrgId, (tx) => tx
      .update(roles)
      .set({
        name:        parsed.data.name,
        description: parsed.data.description || null,
        updatedAt:   new Date(),
      })
      .where(eq(roles.id, id)));

    void writeAuditLog({
      organizationId: current.organizationId!,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "role.updated",
      targetType:     "role",
      targetId:       id,
      targetLabel:    parsed.data.name,
      summary:        `"${parsed.data.name}" дүр засагдлаа`,
    });

    revalidatePath("/roles");
    revalidatePath(`/roles/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("roles#updateRole", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Delete ──────────────────────────────────────────────────

export async function deleteRole(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("roles:delete");
    const superAdmin = await isSuperAdmin(session.user.id);

    const current = await findRoleById(id, superAdmin);
    if (!current) return { ok: false, error: "Дүр олдсонгүй." };
    if (current.isSystem) return { ok: false, error: "Системийн дүрийг устгах боломжгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ дүрийг устгах эрх байхгүй." };
      }
    }

    const roleName = current.name;
    const roleOrgId = current.organizationId!;
    await withOrg(roleOrgId, (tx) => tx.delete(roles).where(eq(roles.id, id)));

    void writeAuditLog({
      organizationId: roleOrgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "role.deleted",
      targetType:     "role",
      targetId:       id,
      targetLabel:    roleName,
      summary:        `"${roleName}" дүр устгагдлаа`,
    });

    revalidatePath("/roles");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("roles#deleteRole", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Set permissions (atomic) ────────────────────────────────

export async function setRolePermissions(
  roleId: string,
  permissionIds: string[]
): Promise<ActionResult> {
  try {
    const session = await requirePermission("roles:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const parsed = setPermissionsSchema.safeParse({ permissionIds });
    if (!parsed.success) {
      return { ok: false, error: "Буруу өгөгдөл." };
    }

    const role = await findRoleById(roleId, superAdmin);
    if (!role) return { ok: false, error: "Дүр олдсонгүй." };
    if (role.isSystem) return { ok: false, error: "Системийн дүрийн эрхийг өөрчлөх боломжгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (role.organizationId !== orgId) {
        return { ok: false, error: "Энэ дүрийн эрхийг өөрчлөх эрх байхгүй." };
      }
    }

    // Enforce :list dependency: any non-:list permission requires its resource's :list
    const allPerms = await db
      .select({ id: permissions.id, key: permissions.key })
      .from(permissions);
    const idToKey = new Map(allPerms.map((p) => [p.id, p.key]));
    const keyToId = new Map(allPerms.map((p) => [p.key, p.id]));

    const finalIds = new Set(parsed.data.permissionIds);
    for (const pid of parsed.data.permissionIds) {
      const key = idToKey.get(pid);
      if (!key) continue;
      const prefix = key.split(":")[0];
      if (!prefix || key === `${prefix}:list`) continue;
      const listId = keyToId.get(`${prefix}:list`);
      if (listId) finalIds.add(listId);
    }

    const idsToInsert = Array.from(finalIds);

    // AUTH-004 ceiling: a non-super-admin may only ADD keys they hold themselves, never platform keys.
    if (!superAdmin) {
      const current = await db
        .select({ permissionId: rolePermissions.permissionId })
        .from(rolePermissions)
        .where(eq(rolePermissions.roleId, roleId));
      const currentIds = new Set(current.map((r) => r.permissionId));
      const addedKeys = idsToInsert.filter((id) => !currentIds.has(id)).map((id) => idToKey.get(id) ?? id);
      const offending = findUngrantableKeys({ addedKeys, editorKeys: new Set(await getMyPermissions()) });
      if (offending.length > 0) {
        return { ok: false, error: `Өөрт байхгүй эсвэл платформын эрхийг олгох боломжгүй: ${offending.join(", ")}` };
      }
    }

    await db.transaction(async (tx) => {
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
      if (idsToInsert.length > 0) {
        await tx.insert(rolePermissions).values(
          idsToInsert.map((permissionId) => ({ roleId, permissionId }))
        ).onConflictDoNothing();
      }
    });

    void writeAuditLog({
      organizationId: role.organizationId ?? (await getSessionOrgId()),
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "permission.role_updated",
      targetType:     "role",
      targetId:       roleId,
      targetLabel:    role.name,
      summary:        `"${role.name}" дүрийн эрхүүд шинэчлэгдлээ`,
      metadata:       { permissionCount: idsToInsert.length },
    });

    revalidatePath(`/roles/${roleId}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("roles#setRolePermissions", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── User role assignment ────────────────────────────────────

export async function assignRoleToUser(
  userId: string,
  roleId: string
): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);
    await assertMayManageUser(session.user.id, userId); // SEC-005

    const [user] = await db
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) return { ok: false, error: "Хэрэглэгч олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (user.organizationId !== orgId) {
        return { ok: false, error: "Энэ хэрэглэгчийн дүрийг өөрчлөх эрх байхгүй." };
      }
    }

    // RLS: looked up in the target user's org context (its own roles + system roles).
    const [role] = await withOrg(user.organizationId, (tx) => tx
      .select({ organizationId: roles.organizationId, isSystem: roles.isSystem, name: roles.name })
      .from(roles)
      .where(eq(roles.id, roleId))
      .limit(1));
    if (!role) return { ok: false, error: "Дүр олдсонгүй." };

    // Non-super-admin cannot assign system roles
    const assignError = checkRoleAssignable({ superAdmin, role, userOrgId: user.organizationId });
    if (assignError) {
      return { ok: false, error: assignError };
    }

    // AUTH-004 ceiling: a non-super-admin may only hand out a role whose keys they all hold
    // (otherwise users:update alone could grant org-admin — even to oneself).
    if (!superAdmin) {
      const roleKeys = await db
        .select({ key: permissions.key })
        .from(rolePermissions)
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(eq(rolePermissions.roleId, roleId));
      const offending = findUngrantableKeys({
        addedKeys: roleKeys.map((r) => r.key),
        editorKeys: new Set(await getMyPermissions()),
      });
      if (offending.length > 0) {
        return { ok: false, error: `Энэ дүр танд байхгүй эсвэл платформын эрх агуулж байна: ${offending.join(", ")}` };
      }
    }

    const inserted = await withOrg(user.organizationId, async (tx) => {
      const [existing] = await tx
        .select({ id: userRoles.id })
        .from(userRoles)
        .where(and(eq(userRoles.userId, userId), eq(userRoles.roleId, roleId)))
        .limit(1);
      if (existing) return false;
      await tx.insert(userRoles).values({ userId, roleId }).onConflictDoNothing();
      return true;
    });
    if (!inserted) return { ok: false, error: "Энэ дүр аль хэдийн оноогдсон байна." };

    await revokeUserSessions([userId]); // role change → sign out everywhere (Q-23)

    void writeAuditLog({
      organizationId: user.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "permission.granted",
      targetType:     "user",
      targetId:       userId,
      summary:        `Хэрэглэгчид "${role.name}" дүр олгогдлоо`,
      metadata:       { roleId, roleName: role.name },
    });

    revalidatePath(`/users/${userId}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("roles#assignRoleToUser", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function removeRoleFromUser(
  userRoleId: string,
  userId: string
): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    // RLS: session org context; a super-admin may act on any org's user (dbSystem lookup).
    const lookupOrgId = superAdmin ? null : await getSessionOrgId();
    const [row] = await withOrgOrSystem(lookupOrgId, (c) => c
      .select({ userId: userRoles.userId, roleId: userRoles.roleId })
      .from(userRoles)
      .where(eq(userRoles.id, userRoleId))
      .limit(1));
    if (!row) return { ok: false, error: "Дүрийн бүртгэл олдсонгүй." };
    await assertMayManageUser(session.user.id, row.userId); // SEC-005

    // Fetch target user upfront — used for both org auth check and the audit log
    const [targetUser] = await db
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, row.userId))
      .limit(1);

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (!targetUser || targetUser.organizationId !== orgId) {
        return { ok: false, error: "Энэ хэрэглэгчийн дүрийг өөрчлөх эрх байхгүй." };
      }
    }

    if (!targetUser) return { ok: false, error: "Дүрийн бүртгэл олдсонгүй." };

    const roleInfo = await withOrg(targetUser.organizationId, async (tx) => {
      // Fetch role name before deletion for the audit log
      const [info] = await tx
        .select({ name: roles.name, organizationId: roles.organizationId })
        .from(roles)
        .where(eq(roles.id, row.roleId))
        .limit(1);

      await tx.delete(userRoles).where(eq(userRoles.id, userRoleId));
      return info;
    });
    await revokeUserSessions([row.userId]); // role change → sign out everywhere (Q-23)

    // Always audit — even when roleInfo is missing (concurrent delete)
    void writeAuditLog({
      organizationId: targetUser?.organizationId ?? roleInfo?.organizationId ?? (await getSessionOrgId()),
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "permission.revoked",
      targetType:     "user",
      targetId:       row.userId,
      summary:        roleInfo
        ? `Хэрэглэгчийн "${roleInfo.name}" дүр хасагдлаа`
        : `Хэрэглэгчийн дүр хасагдлаа`,
      metadata:       { roleId: row.roleId, roleName: roleInfo?.name ?? null },
    });

    revalidatePath(`/users/${userId}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("roles#removeRoleFromUser", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Role editor helpers (RBAC_PROPOSAL Г, PHASE6 6.4) ─────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLE_NAME_MAX = 100; // roles.name varchar(100)

export type PermissionHolders = { roles: { id: string; name: string }[]; users: { id: string; name: string; viaRoles: string[] }[] };

/**
 * «Энэ эрх хэнд байгаа вэ?» — the organization's roles that grant `key` and the users holding them.
 * The organization comes from the role being edited (same checks as getRoleById), never from the client.
 */
export async function getPermissionHolders(roleId: string, key: string): Promise<ActionResult<PermissionHolders>> {
  try {
    const session = await requirePermission("roles:list");
    const superAdmin = await isSuperAdmin(session.user.id);
    if (typeof key !== "string" || key.length > 100 || !UUID_RE.test(roleId)) return { ok: false, error: "Буруу өгөгдөл." };
    const role = await findRoleById(roleId, superAdmin);
    if (!role) return { ok: false, error: "Дүр олдсонгүй." };
    if (!superAdmin && (role.isSystem || role.organizationId !== (await getSessionOrgId()))) {
      return { ok: false, error: "Дүр олдсонгүй." };
    }
    const orgId = role.organizationId;
    if (!orgId) return { ok: true, data: { roles: [], users: [] } }; // system role: no single organization

    const rows = await withOrg(orgId, (tx) => tx
      .select({ roleId: roles.id, roleName: roles.name, userId: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(roles)
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .leftJoin(userRoles, eq(userRoles.roleId, roles.id))
      .leftJoin(users, and(eq(users.id, userRoles.userId), eq(users.organizationId, orgId)))
      .where(and(eq(roles.organizationId, orgId), eq(permissions.key, key)))
      .orderBy(roles.name, users.lastName));

    const roleMap = new Map<string, string>();
    const userMap = new Map<string, { id: string; name: string; viaRoles: string[] }>();
    for (const r of rows) {
      roleMap.set(r.roleId, r.roleName);
      if (!r.userId) continue;
      const u = userMap.get(r.userId) ?? { id: r.userId, name: `${r.lastName ?? ""} ${r.firstName ?? ""}`.trim(), viaRoles: [] };
      if (!u.viaRoles.includes(r.roleName)) u.viaRoles.push(r.roleName);
      userMap.set(r.userId, u);
    }
    return {
      ok: true,
      data: { roles: [...roleMap].map(([id, name]) => ({ id, name })), users: [...userMap.values()] },
    };
  } catch (err: unknown) {
    logActionError("roles#getPermissionHolders", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

/** A user's effective permissions and the roles each comes from (users/[id]/edit «Нийт эрх»). */
export async function getUserEffectivePermissions(userId: string): Promise<{ key: string; roles: string[] }[]> {
  const session = await requirePermission("users:update");
  // AUTH-005: only users of the caller's org (a super-admin may read any) — same rule as getUserRoles.
  if (!(await isSuperAdmin(session.user.id))) {
    const [target] = await db.select({ organizationId: users.organizationId }).from(users).where(eq(users.id, userId)).limit(1);
    if (!target || target.organizationId !== (await getSessionOrgId())) return [];
  }
  const targetOrgId = await getUserOrgId(userId);
  if (!targetOrgId) return [];
  const rows = await withOrg(targetOrgId, (tx) => tx
    .select({ key: permissions.key, roleName: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(eq(userRoles.userId, userId))
    .orderBy(permissions.key, roles.name));
  const map = new Map<string, string[]>();
  for (const r of rows) {
    const list = map.get(r.key) ?? [];
    if (!list.includes(r.roleName)) list.push(r.roleName);
    map.set(r.key, list);
  }
  return [...map].map(([key, roleNames]) => ({ key, roles: roleNames }));
}

/** «Дүр хуулах» — a new role in the same organization with the same permissions (ceiling enforced). */
export async function duplicateRole(roleId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("roles:create");
    if (!UUID_RE.test(roleId)) return { ok: false, error: "Буруу өгөгдөл." };
    const superAdmin = await isSuperAdmin(session.user.id);
    const role = await findRoleById(roleId, superAdmin);
    if (!role) return { ok: false, error: "Дүр олдсонгүй." };
    if (role.isSystem || !role.organizationId) return { ok: false, error: "Системийн дүрийг хуулах боломжгүй." };
    const orgId = role.organizationId;
    if (!superAdmin && orgId !== (await getSessionOrgId())) return { ok: false, error: "Дүр олдсонгүй." };

    const perms = await db
      .select({ id: permissions.id, key: permissions.key })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(rolePermissions.roleId, roleId));

    // AUTH-004 ceiling: copying grants every key again, so the editor must hold them all.
    if (!superAdmin) {
      const offending = findUngrantableKeys({ addedKeys: perms.map((p) => p.key), editorKeys: new Set(await getMyPermissions()) });
      if (offending.length > 0) {
        return { ok: false, error: `Өөрт байхгүй эрхтэй дүрийг хуулах боломжгүй: ${offending.join(", ")}` };
      }
    }

    const created = await withOrg(orgId, async (tx) => {
      const taken = new Set(
        (await tx.select({ name: roles.name }).from(roles).where(eq(roles.organizationId, orgId))).map((r) => r.name),
      );
      // keep within varchar(100) even for long names and many copies
      const base = role.name.slice(0, ROLE_NAME_MAX - " (хуулбар 999)".length).trimEnd();
      let name = `${base} (хуулбар)`;
      for (let i = 2; taken.has(name); i++) name = `${base} (хуулбар ${i})`;
      const [row] = await tx
        .insert(roles)
        .values({ organizationId: orgId, name, description: role.description, isSystem: false })
        .returning({ id: roles.id, name: roles.name });
      if (perms.length > 0) {
        await tx.insert(rolePermissions).values(perms.map((p) => ({ roleId: row.id, permissionId: p.id }))).onConflictDoNothing();
      }
      return row;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "role.created",
      targetType:     "role",
      targetId:       created.id,
      targetLabel:    created.name,
      summary:        `"${role.name}" дүрээс "${created.name}" хуулбар үүслээ (${perms.length} эрх)`,
    });

    revalidatePath("/roles");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    logActionError("roles#duplicateRole", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
