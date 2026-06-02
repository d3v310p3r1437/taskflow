"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db } from "@/db";
import { users, accounts, userOrgUnits, userRoles, orgUnits, organizations } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { storage } from "@/lib/storage";
import { userCreateSchema, userUpdateSchema } from "@/lib/validators/users";
import { m } from "@/lib/validators/messages";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Read ────────────────────────────────────────────────────

export async function getUsers() {
  const session = await requirePermission("users:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const userList = await db
    .select({
      id:             users.id,
      organizationId: users.organizationId,
      lastName:       users.lastName,
      firstName:      users.firstName,
      registerNo:     users.registerNo,
      phone:          users.phone,
      email:          users.email,
      avatarUrl:      users.avatarUrl,
      isActive:       users.isActive,
      lastLoginAt:    users.lastLoginAt,
      createdAt:      users.createdAt,
      primaryUnitName: orgUnits.name,
    })
    .from(users)
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true))
    )
    .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .where(orgId ? eq(users.organizationId, orgId) : undefined)
    .orderBy(users.lastName, users.firstName);

  if (userList.length === 0) return [];

  const userIds = userList.map((u) => u.id);
  const counts = await db
    .select({
      userId:          userOrgUnits.userId,
      assignmentCount: sql<number>`cast(count(*) as integer)`.as("assignment_count"),
    })
    .from(userOrgUnits)
    .where(inArray(userOrgUnits.userId, userIds))
    .groupBy(userOrgUnits.userId);

  const countMap = new Map(counts.map((c) => [c.userId, Number(c.assignmentCount)]));

  return userList.map((u) => ({
    ...u,
    assignmentCount: countMap.get(u.id) ?? 0,
  }));
}

export async function getUserById(id: string) {
  const session = await requirePermission("users:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (!row) return null;
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (row.organizationId !== orgId) return null;
  }
  return row;
}

// ── Create ──────────────────────────────────────────────────

export async function createUser(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("users:create");
    const superAdmin = await isSuperAdmin(session.user.id);

    let orgId: string;
    if (superAdmin) {
      const rawOrgId = ((formData.get("organizationId") as string) ?? "").trim();
      if (!rawOrgId) {
        return { ok: false, error: "Байгууллага сонгоно уу.", fieldErrors: { organizationId: "Байгууллага сонгоно уу." } };
      }
      const [orgExists] = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, rawOrgId))
        .limit(1);
      if (!orgExists) {
        return { ok: false, error: "Байгууллага олдсонгүй.", fieldErrors: { organizationId: "Байгууллага олдсонгүй." } };
      }
      orgId = rawOrgId;
    } else {
      orgId = await getSessionOrgId();
    }

    const rawRegisterNo = (formData.get("registerNo") as string ?? "").toUpperCase();

    const raw = {
      lastName:        formData.get("lastName") as string,
      firstName:       formData.get("firstName") as string,
      registerNo:      rawRegisterNo,
      phone:           (formData.get("phone") as string) || undefined,
      email:           formData.get("email") as string,
      isActive:        formData.get("isActive") === "true",
      initialPassword: formData.get("initialPassword") as string,
    };

    const parsed = userCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    // Check email uniqueness globally (Better-Auth requires unique email)
    const [emailExists] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);
    if (emailExists) {
      return {
        ok: false,
        error: m.duplicate("И-мэйл хаяг"),
        fieldErrors: { email: m.duplicate("И-мэйл хаяг") },
      };
    }

    // Check register_no uniqueness within org
    const [regExists] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.organizationId, orgId),
          eq(users.registerNo, parsed.data.registerNo)
        )
      )
      .limit(1);
    if (regExists) {
      return {
        ok: false,
        error: m.duplicate("Регистрийн дугаар"),
        fieldErrors: { registerNo: m.duplicate("Регистрийн дугаар") },
      };
    }

    // Avatar upload
    let avatarUrl: string | undefined;
    const avatarFile = formData.get("avatar") as File | null;
    if (avatarFile && avatarFile.size > 0) {
      const result = await storage.uploadFile(avatarFile, "avatars");
      avatarUrl = result.url;
    }

    const displayName = `${parsed.data.lastName} ${parsed.data.firstName}`;

    const [created] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        lastName: parsed.data.lastName,
        firstName: parsed.data.firstName,
        registerNo: parsed.data.registerNo,
        phone: parsed.data.phone || null,
        email: parsed.data.email,
        avatarUrl: avatarUrl ?? null,
        isActive: parsed.data.isActive,
        mustChangePassword: true,
        // Better-Auth compat fields
        name: displayName,
        image: avatarUrl ?? null,
        emailVerified: false,
      })
      .returning({ id: users.id });

    // Create credential account so the user can sign in
    const passwordHash = await hashPassword(parsed.data.initialPassword);
    await db.insert(accounts).values({
      id: crypto.randomUUID(),
      userId: created.id,
      accountId: created.id,
      providerId: "credential",
      password: passwordHash,
    });

    revalidatePath("/users");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update ──────────────────────────────────────────────────

export async function updateUser(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [current] = await db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Хэрэглэгч олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ хэрэглэгчийг засах эрх байхгүй." };
      }
    }

    // Super-admin: allow changing organizationId (for fixing orphan users)
    let targetOrgId = current.organizationId;
    if (superAdmin) {
      const rawOrgId = ((formData.get("organizationId") as string) ?? "").trim();
      if (rawOrgId && rawOrgId !== current.organizationId) {
        const [orgExists] = await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.id, rawOrgId))
          .limit(1);
        if (!orgExists) {
          return { ok: false, error: "Байгууллага олдсонгүй.", fieldErrors: { organizationId: "Байгууллага олдсонгүй." } };
        }
        // Block if user has existing assignments or roles (data integrity)
        const [hasAssignment] = await db
          .select({ id: userOrgUnits.id })
          .from(userOrgUnits)
          .where(eq(userOrgUnits.userId, id))
          .limit(1);
        const [hasRole] = await db
          .select({ userId: userRoles.userId })
          .from(userRoles)
          .where(eq(userRoles.userId, id))
          .limit(1);
        if (hasAssignment || hasRole) {
          return {
            ok: false,
            error: "Энэ хэрэглэгч нэгжид томилогдсон эсвэл дүртэй тул байгууллага солих боломжгүй. Эхлээд томилгоо болон дүрийг арилгана уу.",
            fieldErrors: { organizationId: "Томилгоо/дүрийг эхлээд арилгана уу." },
          };
        }
        targetOrgId = rawOrgId;
      }
    }

    const rawRegisterNo = (formData.get("registerNo") as string ?? "").toUpperCase();

    const raw = {
      lastName:   formData.get("lastName") as string,
      firstName:  formData.get("firstName") as string,
      registerNo: rawRegisterNo,
      phone:      (formData.get("phone") as string) || undefined,
      email:      formData.get("email") as string,
      isActive:   formData.get("isActive") === "true",
    };

    const parsed = userUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    // If email changed, check global uniqueness
    if (parsed.data.email !== current.email) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, parsed.data.email))
        .limit(1);
      if (taken) {
        return {
          ok: false,
          error: m.duplicate("И-мэйл хаяг"),
          fieldErrors: { email: m.duplicate("И-мэйл хаяг") },
        };
      }
    }

    // register_no uniqueness within org (exclude self); use targetOrgId in case org is being changed
    if (parsed.data.registerNo !== current.registerNo || targetOrgId !== current.organizationId) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.organizationId, targetOrgId),
            eq(users.registerNo, parsed.data.registerNo)
          )
        )
        .limit(1);
      if (taken) {
        return {
          ok: false,
          error: m.duplicate("Регистрийн дугаар"),
          fieldErrors: { registerNo: m.duplicate("Регистрийн дугаар") },
        };
      }
    }

    // Avatar upload / removal
    let avatarUrl = current.avatarUrl;
    const avatarFile = formData.get("avatar") as File | null;
    const removeAvatar = formData.get("removeAvatar") === "true";

    if (removeAvatar && current.avatarUrl) {
      await storage.deleteFile(current.avatarUrl.replace("/uploads/", ""));
      avatarUrl = null;
    } else if (avatarFile && avatarFile.size > 0) {
      if (current.avatarUrl) {
        await storage.deleteFile(current.avatarUrl.replace("/uploads/", ""));
      }
      const result = await storage.uploadFile(avatarFile, "avatars");
      avatarUrl = result.url;
    }

    const displayName = `${parsed.data.lastName} ${parsed.data.firstName}`;

    await db
      .update(users)
      .set({
        organizationId: targetOrgId,
        lastName: parsed.data.lastName,
        firstName: parsed.data.firstName,
        registerNo: parsed.data.registerNo,
        phone: parsed.data.phone || null,
        email: parsed.data.email,
        isActive: parsed.data.isActive,
        avatarUrl,
        name: displayName,
        image: avatarUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id));

    revalidatePath("/users");
    revalidatePath(`/users/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Toggle active ────────────────────────────────────────────

export async function toggleUserActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:toggle");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [current] = await db
      .select({ isActive: users.isActive, organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Хэрэглэгч олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ хэрэглэгчийн төлөвийг өөрчлөх эрх байхгүй." };
      }
    }

    await db
      .update(users)
      .set({ isActive: !current.isActive, updatedAt: new Date() })
      .where(eq(users.id, id));

    revalidatePath("/users");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
