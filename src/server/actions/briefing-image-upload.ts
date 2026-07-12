"use server";

import { requireSession, getMyPermissions, getSessionOrgId } from "@/lib/rbac";
import { privateStorage } from "@/lib/storage";
import type { ActionResult } from "./types";

const MAX_BYTES   = 5 * 1024 * 1024; // 5 MB
const ALLOWED     = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export async function uploadBriefingImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireSession();
    const perms = await getMyPermissions();
    const allowed =
      perms.includes("*") ||
      perms.includes("organizations:update") ||
      perms.includes("safety:manage");
    if (!allowed) return { ok: false, error: "Зураг хуулах эрх байхгүй." };
    const orgId = await getSessionOrgId();
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0)       return { ok: false, error: "Зураг сонгоогүй байна." };
    if (file.size > MAX_BYTES)          return { ok: false, error: "Зургийн хэмжээ 5MB-аас хэтрэхгүй байх ёстой." };
    if (!ALLOWED.includes(file.type))   return { ok: false, error: "JPG, PNG, WebP эсвэл GIF зургийн файл зөвшөөрнө." };
    const { url } = await privateStorage.uploadFile(file, `briefings/${orgId}`);
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
