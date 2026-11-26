"use server";

import { and, eq, ne } from "drizzle-orm";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { db, dbSystem } from "@/db";
import { users, accounts, sessions } from "@/db/schema";
import { revalidatePath } from "next/cache";
import { requireSession, getSessionOrgId, allowWhileGated } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { m } from "@/lib/validators/messages";
import { z } from "zod";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";

const schema = z
  .object({
    newPassword: z.string().min(8, "Нууц үг дор хаяж 8 тэмдэгт байх ёстой."),
    confirmPassword: z.string().min(1, "Нууц үгийг давтан оруулна уу."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Нууц үг таарахгүй байна.",
    path: ["confirmPassword"],
  });

export async function forceChangePassword(formData: FormData): Promise<ActionResult<void>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const session = await requireSession({ allowPendingPasswordChange: true });

    const parsed = schema.safeParse({
      newPassword: formData.get("newPassword"),
      confirmPassword: formData.get("confirmPassword"),
    });

    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return {
        ok: false,
        error: first?.message ?? "Буруу өгөгдөл.",
        fieldErrors: Object.fromEntries(
          parsed.error.issues.map((i) => [i.path[0], i.message])
        ),
      };
    }

    // AUTH-001: only while an admin-issued temporary password is pending. Otherwise the user must
    // go through changeMyPassword, which verifies the current password (a stolen session can't).
    const [state] = await db
      .select({ mustChangePassword: users.mustChangePassword, organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    if (!state?.mustChangePassword) {
      return { ok: false, error: "Нууц үгээ профайл хуудаснаас одоогийн нууц үгээ оруулж солино уу." };
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);
    const userId = session.user.id;

    await db.transaction(async (tx) => {
      await tx
        .update(accounts)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));

      await tx
        .update(users)
        .set({ mustChangePassword: false, updatedAt: new Date() })
        .where(and(eq(users.id, userId), eq(users.mustChangePassword, true)));

      // Same as changeMyPassword: other sessions are revoked, this one stays.
      await tx
        .delete(sessions)
        .where(and(eq(sessions.userId, userId), ne(sessions.id, session.session.id)));
    });

    // org read above: getSessionOrgId() would refuse here (the pending flag is cached for this request).
    const organizationId = state.organizationId;
    if (organizationId) {
      void writeAuditLog({
        organizationId,
        actorUserId: userId,
        actorName: session.user.name ?? null,
        action: "user.password_changed",
        targetType: "user",
        targetId: userId,
        targetLabel: session.user.name ?? null,
        summary: "Хэрэглэгч түр нууц үгээ сольсон",
      });
    }

    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("change-password#forceChangePassword", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Self-service: хэрэглэгч профайлаасаа нууц үгээ солих ──────────
// forceChangePassword-оос ялгаатай нь ОДООГИЙН нууц үгийг заавал шалгана.
const selfSchema = z
  .object({
    currentPassword: z.string().min(1, "Одоогийн нууц үгээ оруулна уу."),
    newPassword: z.string().min(8, m.min(8)),
    confirmPassword: z.string().min(1, "Нууц үгийг давтан оруулна уу."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Нууц үг таарахгүй байна.",
    path: ["confirmPassword"],
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: "Шинэ нууц үг хуучнаасаа өөр байх ёстой.",
    path: ["newPassword"],
  });

export async function changeMyPassword(formData: FormData): Promise<ActionResult<void>> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    const session = await requireSession();
    const userId = session.user.id;

    const parsed = selfSchema.safeParse({
      currentPassword: formData.get("currentPassword"),
      newPassword: formData.get("newPassword"),
      confirmPassword: formData.get("confirmPassword"),
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    // Credential бүртгэл ба одоогийн хэшийг авах
    // dbSystem: the app role cannot read password hashes (D-45 column grants).
    const [credential] = await dbSystem
      .select({ id: accounts.id, password: accounts.password })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")))
      .limit(1);
    if (!credential?.password) {
      return { ok: false, error: "Нэвтрэх бүртгэл олдсонгүй." };
    }

    // Одоогийн нууц үг зөв эсэхийг шалгах
    const valid = await verifyPassword({
      hash: credential.password,
      password: parsed.data.currentPassword,
    });
    if (!valid) {
      return {
        ok: false,
        error: "Одоогийн нууц үг буруу байна.",
        fieldErrors: { currentPassword: "Одоогийн нууц үг буруу байна." },
      };
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);

    await db.transaction(async (tx) => {
      await tx
        .update(accounts)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));

      await tx
        .update(users)
        .set({ mustChangePassword: false, updatedAt: new Date() })
        .where(eq(users.id, userId));

      // Аюулгүй байдал — энэ session-оос БУСАД идэвхтэй session-уудыг цуцлах
      await tx
        .delete(sessions)
        .where(and(eq(sessions.userId, userId), ne(sessions.id, session.session.id)));
    });

    // Audit — нууц үгийн утга хадгалахгүй
    const organizationId = await getSessionOrgId().catch(() => null);
    if (organizationId) {
      void writeAuditLog({
        organizationId,
        actorUserId: userId,
        actorName: session.user.name ?? null,
        action: "user.password_changed",
        targetType: "user",
        targetId: userId,
        targetLabel: session.user.name ?? null,
        summary: "Хэрэглэгч өөрийн нууц үгээ сольсон",
      });
    }

    revalidatePath("/my-profile");
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("change-password#changeMyPassword", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
