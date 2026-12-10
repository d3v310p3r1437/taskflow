import { z } from "zod";
import { m } from "@/lib/validators/messages";

/** Self-service password change (profile): the current password is required (RM-18 — shared with the client form). */
export const selfPasswordSchema = z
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
