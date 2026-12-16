"use server";

import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { privateStorage, validateUpload, UPLOAD_PRESETS } from "@/lib/storage";
import { registerUpload } from "@/lib/storage/registry";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

export async function uploadLetterImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireModule("letters");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.image });
    if (!check.ok) return { ok: false, error: check.error };
    const { url } = await privateStorage.uploadFile(file!, `letters/${orgId}`, { ext: check.file.ext });
    await registerUpload({ url, uploaderId: session.user.id, fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size });
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
