"use server";

import { revalidatePath } from "next/cache";
import { randomInt } from "crypto";
import { eq, and, inArray, sql, ne } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { users, accounts, sessions, userOrgUnits, userRoles, orgUnits, positions, organizations } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin, assertMayManageUser } from "@/lib/rbac";
import { orgPeopleOrderBy } from "@/lib/utils/employee-order";
import { storage, validateUpload, UPLOAD_PRESETS, storageKeyFromUrl } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import { revokeUserSessions } from "@/lib/auth/revoke";
import { userCreateSchema, userUpdateSchema } from "@/lib/validators/users";
import { parseRegisterNo, toDateInputValue } from "@/lib/utils/parse-register";
import { m } from "@/lib/validators/messages";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";

// Админы оруулсан заавал бишь түр нууц үг — хоосон бол сервер үүсгэнэ.
const resetPasswordSchema = z.object({
  customPassword: z
    .string()
    .trim()
    .min(8, m.min(8))
    .optional()
    .or(z.literal("")),
});

// Санамсаргүй түр нууц үг — андуурч уншихад хялбар тэмдэгтүүдийг (0/O/1/l/I) хассан.
// Хамгийн багадаа нэг том/жижиг үсэг + цифр орохыг баталгаажуулна.
function generateTempPassword(length = 12): string {
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = lower + upper + digits;
  const pick = (set: string) => set[randomInt(set.length)];
  const chars = [pick(lower), pick(upper), pick(digits)];
  for (let i = chars.length; i < length; i++) chars.push(pick(all));
  // Fisher–Yates холилт (эхний 3 тэмдэгт байрандаа тогтохгүй)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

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
      isForeign:      users.isForeign,
      foreignDocumentNumber: users.foreignDocumentNumber,
      phone:          users.phone,
      email:          users.email,
      avatarUrl:      users.avatarUrl,
      isActive:       users.isActive,
      lastLoginAt:    users.lastLoginAt,
      createdAt:      users.createdAt,
      orgUnitId:       userOrgUnits.orgUnitId,
      primaryUnitName: orgUnits.name,
    })
    .from(users)
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true))
    )
    .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .where(orgId ? eq(users.organizationId, orgId) : undefined)
    .orderBy(...orgPeopleOrderBy());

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

  // Explicit columns: the row goes to a client form — never ship password_hash (or other
  // credential fields) to the browser (found in 4.2 review).
  const [row] = await db
    .select({
      id:                    users.id,
      organizationId:        users.organizationId,
      lastName:              users.lastName,
      firstName:             users.firstName,
      registerNo:            users.registerNo,
      isForeign:             users.isForeign,
      foreignDocumentNumber: users.foreignDocumentNumber,
      gender:                users.gender,
      birthDate:             users.birthDate,
      phone:                 users.phone,
      email:                 users.email,
      avatarUrl:             users.avatarUrl,
      isActive:              users.isActive,
      lockedUntil:           users.lockedUntil,
    })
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
      isForeign:       formData.get("isForeign") ?? undefined,
      registerNo:      rawRegisterNo,
      foreignDocumentNumber: (formData.get("foreignDocumentNumber") as string) || undefined,
      gender:          (formData.get("gender") as string) || undefined,
      birthDate:       (formData.get("birthDate") as string) || undefined,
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

    // Гадаад иргэн бол register хоосон (null); баримт бичгийн дугаарыг хадгална
    const isForeign = parsed.data.isForeign;
    const foreignDocumentNumber = isForeign ? (parsed.data.foreignDocumentNumber || null) : null;

    // Check email uniqueness globally (Better-Auth requires unique email)
    const [emailExists] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${parsed.data.email}`)
      .limit(1);
    if (emailExists) {
      return {
        ok: false,
        error: m.duplicate("И-мэйл хаяг"),
        fieldErrors: { email: m.duplicate("И-мэйл хаяг") },
      };
    }

    // Register хоосон (гадаад иргэн) бол null; давхардлыг зөвхөн утгатай үед шалгана
    const registerNo = isForeign ? null : (parsed.data.registerNo || null);
    if (registerNo) {
      const [regExists] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.organizationId, orgId),
            eq(users.registerNo, registerNo)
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
    }

    // Төрсөн огноо/хүйс: Монгол → register-ээс, Гадаад → формоос (эцсийн эх сурвалж багана)
    const regParsed = registerNo ? parseRegisterNo(registerNo) : null;
    const birthDate = regParsed ? toDateInputValue(regParsed.birthDate) : (isForeign ? (parsed.data.birthDate || null) : null);
    const gender    = regParsed ? regParsed.gender : (isForeign ? (parsed.data.gender || null) : null);

    // Avatar upload
    let avatarUrl: string | undefined;
    const avatarFile = formData.get("avatar") as File | null;
    if (avatarFile && avatarFile.size > 0) {
      // PLAT-002: төрөл/magic bytes/хэмжээ шалгаж, өргөтгөлийг сервер тодорхойлно
      const check = await validateUpload(avatarFile, { types: UPLOAD_PRESETS.image });
      if (!check.ok) return { ok: false, error: check.error, fieldErrors: { avatar: check.error } };
      const result = await storage.uploadFile(avatarFile, "avatars", { ext: check.file.ext });
      avatarUrl = result.url;
    }

    const displayName = `${parsed.data.lastName} ${parsed.data.firstName}`;

    // ORG-005: user + credential account in one transaction (a failed account insert must not
    // leave a user who cannot sign in and whose e-mail now reads as "taken")
    const passwordHash = await hashPassword(parsed.data.initialPassword);
    const created = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          organizationId: orgId,
          lastName: parsed.data.lastName,
          firstName: parsed.data.firstName,
          registerNo: registerNo,
          isForeign,
          foreignDocumentNumber,
          birthDate,
          gender,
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
      await tx.insert(accounts).values({
        id: crypto.randomUUID(),
        userId: created.id,
        accountId: created.id,
        providerId: "credential",
        password: passwordHash,
      });
      return created;
    }).catch((err) => {
      const key = avatarUrl ? storageKeyFromUrl(avatarUrl) : null;
      if (key) void storage.deleteFile(key);
      throw err;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "user.created",
      targetType:     "user",
      targetId:       created.id,
      targetLabel:    displayName,
      summary:        `Хэрэглэгч ${displayName} үүслээ`,
      metadata:       { isActive: parsed.data.isActive },
    });
    revalidatePath("/users");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    logActionError("users#createUser", err);
    return { ok: false, error: actionErrorMessage(err) };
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
    await assertMayManageUser(session.user.id, id); // SEC-005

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
        // RLS: the user's roles live in their current organization's context.
        const [hasRole] = await withOrg(current.organizationId, (tx) => tx
          .select({ userId: userRoles.userId })
          .from(userRoles)
          .where(eq(userRoles.userId, id))
          .limit(1));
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
      isForeign:  formData.get("isForeign") ?? undefined,
      registerNo: rawRegisterNo,
      foreignDocumentNumber: (formData.get("foreignDocumentNumber") as string) || undefined,
      gender:     (formData.get("gender") as string) || undefined,
      birthDate:  (formData.get("birthDate") as string) || undefined,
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

    // Гадаад иргэн бол register хоосон (null); баримт бичгийн дугаарыг хадгална
    const isForeign = parsed.data.isForeign;
    const foreignDocumentNumber = isForeign ? (parsed.data.foreignDocumentNumber || null) : null;

    // If email changed, check global uniqueness
    if (parsed.data.email !== current.email) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(sql`lower(${users.email}) = ${parsed.data.email}`, ne(users.id, id)))
        .limit(1);
      if (taken) {
        return {
          ok: false,
          error: m.duplicate("И-мэйл хаяг"),
          fieldErrors: { email: m.duplicate("И-мэйл хаяг") },
        };
      }
    }

    // Register хоосон (гадаад иргэн) бол null; давхардлыг зөвхөн утгатай үед шалгана
    const registerNo = isForeign ? null : (parsed.data.registerNo || null);
    if (registerNo && (registerNo !== current.registerNo || targetOrgId !== current.organizationId)) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.organizationId, targetOrgId),
            eq(users.registerNo, registerNo)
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

    // Төрсөн огноо/хүйс: Монгол → register-ээс, Гадаад → формоос
    const regParsed = registerNo ? parseRegisterNo(registerNo) : null;
    const birthDate = regParsed ? toDateInputValue(regParsed.birthDate) : (isForeign ? (parsed.data.birthDate || null) : null);
    const gender    = regParsed ? regParsed.gender : (isForeign ? (parsed.data.gender || null) : null);

    // Avatar upload / removal
    let avatarUrl = current.avatarUrl;
    const avatarFile = formData.get("avatar") as File | null;
    const removeAvatar = formData.get("removeAvatar") === "true";

    // PLAT-002: хуучин файлыг DB шинэчлэгдсэний ДАРАА л устгана (алдаа гарвал хуучин зураг хэвээр)
    let oldAvatarKey: string | null = null;
    let newAvatarKey: string | null = null;
    if (removeAvatar && current.avatarUrl) {
      oldAvatarKey = storageKeyFromUrl(current.avatarUrl);
      avatarUrl = null;
    } else if (avatarFile && avatarFile.size > 0) {
      // PLAT-002: төрөл/magic bytes/хэмжээ шалгаж, өргөтгөлийг сервер тодорхойлно
      const check = await validateUpload(avatarFile, { types: UPLOAD_PRESETS.image });
      if (!check.ok) return { ok: false, error: check.error, fieldErrors: { avatar: check.error } };
      const result = await storage.uploadFile(avatarFile, "avatars", { ext: check.file.ext });
      newAvatarKey = result.key;
      oldAvatarKey = storageKeyFromUrl(current.avatarUrl);
      avatarUrl = result.url;
    }

    const displayName = `${parsed.data.lastName} ${parsed.data.firstName}`;

    try {
      await db
        .update(users)
        .set({
          organizationId: targetOrgId,
          lastName: parsed.data.lastName,
          firstName: parsed.data.firstName,
          registerNo: registerNo,
          isForeign,
          foreignDocumentNumber,
          birthDate,
          gender,
          phone: parsed.data.phone || null,
          email: parsed.data.email,
          isActive: parsed.data.isActive,
          avatarUrl,
          name: displayName,
          image: avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.id, id));
    } catch (err) {
      // DB алдаа → шинээр хуулсан файлыг цэвэрлэж, хуучин зургийг хэвээр үлдээнэ
      if (newAvatarKey) void storage.deleteFile(newAvatarKey);
      throw err;
    }
    if (oldAvatarKey) void storage.deleteFile(oldAvatarKey);
    if (!parsed.data.isActive) await revokeUserSessions([id]); // Q-23

    void writeAuditLog({
      organizationId: targetOrgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "user.updated",
      targetType:     "user",
      targetId:       id,
      targetLabel:    displayName,
      summary:        `Хэрэглэгч ${displayName}-ийн мэдээлэл шинэчлэгдлээ`,
      metadata:       { isActive: parsed.data.isActive, orgChanged: targetOrgId !== current.organizationId },
    });

    revalidatePath("/users");
    revalidatePath(`/users/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("users#updateUser", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Toggle active ────────────────────────────────────────────

export async function toggleUserActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:toggle");
    const superAdmin = await isSuperAdmin(session.user.id);
    await assertMayManageUser(session.user.id, id); // SEC-005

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
    if (current.isActive) await revokeUserSessions([id]); // deactivated → sign out everywhere (Q-23)

    if (current.organizationId) {
      void writeAuditLog({
        organizationId: current.organizationId,
        actorUserId:    session.user.id,
        actorName:      session.user.name ?? null,
        action:         current.isActive ? "user.deactivated" : "user.activated",
        targetType:     "user",
        targetId:       id,
        summary:        current.isActive ? "Хэрэглэгчийг идэвхгүй болголоо" : "Хэрэглэгчийг идэвхжүүллээ",
      });
    }
    revalidatePath("/users");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("users#toggleUserActive", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Reset password (admin) ───────────────────────────────────
// Админ хэрэглэгчийн нууц үгийг шинэчилнэ. customPassword хоосон бол сервер
// санамсаргүй түр нууц үг үүсгэнэ. Дараагийн нэвтрэлтэд ЗААВАЛ солих (mustChangePassword).
// Буцаах утга: tempPassword — админд НЭГ УДАА харуулна (audit-д хадгалахгүй).
// ── Unlock (D-26) ───────────────────────────────────────────

/** Clears a sign-in lockout before it expires. Same authority as a password reset (SEC-005). */
export async function unlockUser(id: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Хэрэглэгч олдсонгүй." };
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);
    await assertMayManageUser(session.user.id, id); // SEC-005

    const [current] = await db
      .select({ organizationId: users.organizationId, lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Хэрэглэгч олдсонгүй." };
    if (!superAdmin && current.organizationId !== (await getSessionOrgId())) {
      return { ok: false, error: "Энэ хэрэглэгчийн түгжээг тайлах эрх байхгүй." };
    }

    await db.update(users).set({ failedLoginCount: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(users.id, id));

    const label = `${current.lastName} ${current.firstName}`.trim();
    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "auth.unlocked",
      targetType:     "user",
      targetId:       id,
      targetLabel:    label,
      summary:        `${label}-ийн нэвтрэлтийн түгжээг тайллаа`,
    });
    revalidatePath(`/users/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("unlockUser", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

export async function resetUserPassword(
  id: string,
  customPassword?: string
): Promise<ActionResult<{ tempPassword: string }>> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);
    await assertMayManageUser(session.user.id, id); // SEC-005

    const [current] = await db
      .select({
        id: users.id,
        organizationId: users.organizationId,
        lastName: users.lastName,
        firstName: users.firstName,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Хэрэглэгч олдсонгүй." };

    // Tenant isolation — RLS дээр нэмэлт хамгаалалт
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ хэрэглэгчийн нууц үгийг шинэчлэх эрх байхгүй." };
      }
    }

    // Түр нууц үг тодорхойлох: админ өөрөө оруулсан бол Zod-оор шалгана, эс бол сервер үүсгэнэ.
    const parsed = resetPasswordSchema.safeParse({ customPassword });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }
    const custom = parsed.data.customPassword?.trim() ?? "";
    const tempPassword = custom || generateTempPassword();

    // Credential account байгаа эсэхийг шалгах (Better-Auth-ийн нэвтрэх бүртгэл)
    const [credential] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, id), eq(accounts.providerId, "credential")))
      .limit(1);
    if (!credential) {
      return { ok: false, error: "Энэ хэрэглэгчид нэвтрэх бүртгэл алга байна." };
    }

    const passwordHash = await hashPassword(tempPassword);

    await db.transaction(async (tx) => {
      await tx
        .update(accounts)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(and(eq(accounts.userId, id), eq(accounts.providerId, "credential")));

      await tx
        .update(users)
        .set({ mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, updatedAt: new Date() }) // a reset also lifts a D-26 lock
        .where(eq(users.id, id));


      // Идэвхтэй бүх session-ыг цуцлах — reset-ийн дараа хуучин session амьд үлдэхгүй
      await tx.delete(sessions).where(eq(sessions.userId, id));
    });

    // Audit — нууц үгийн УТГЫГ хадгалахгүй, зөвхөн үйлдлийн баримт
    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "user.password_reset",
      targetType: "user",
      targetId: id,
      targetLabel: `${current.lastName} ${current.firstName}`,
      summary: `"${current.lastName} ${current.firstName}"-н нууц үгийг шинэчлэв`,
      metadata: { generated: !custom },
    });

    revalidatePath(`/users/${id}/edit`);
    return { ok: true, data: { tempPassword } };
  } catch (err: unknown) {
    logActionError("users#resetUserPassword", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
