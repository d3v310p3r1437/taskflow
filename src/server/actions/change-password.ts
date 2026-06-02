"use server";

import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db } from "@/db";
import { users, accounts } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { z } from "zod";
import type { ActionResult } from "./types";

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
  try {
    const session = await requireSession();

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

    const passwordHash = await hashPassword(parsed.data.newPassword);

    await db
      .update(accounts)
      .set({ password: passwordHash })
      .where(eq(accounts.userId, session.user.id));

    await db
      .update(users)
      .set({ mustChangePassword: false, updatedAt: new Date() })
      .where(eq(users.id, session.user.id));

    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
