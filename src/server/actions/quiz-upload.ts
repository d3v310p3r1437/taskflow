"use server";

import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { privateStorage, validateUpload, UPLOAD_PRESETS } from "@/lib/storage";
import type { ActionResult } from "./types";

export async function uploadQuizImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.image });
    if (!check.ok) return { ok: false, error: check.error };

    const { url } = await privateStorage.uploadFile(file!, `quiz/${orgId}`, { ext: check.file.ext });
    return { ok: true, data: { url } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
