"use server";

import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { privateStorage, validateUpload, UPLOAD_PRESETS } from "@/lib/storage";
import type { ActionResult } from "./types";

export async function uploadLetterImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();
    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.image });
    if (!check.ok) return { ok: false, error: check.error };
    const { url } = await privateStorage.uploadFile(file!, `letters/${orgId}`, { ext: check.file.ext });
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
