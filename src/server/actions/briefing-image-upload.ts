"use server";

import { requireSession, getMyPermissions, getSessionOrgId } from "@/lib/rbac";
import { privateStorage, validateUpload, UPLOAD_PRESETS } from "@/lib/storage";
import { registerUpload } from "@/lib/storage/registry";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

export async function uploadBriefingImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireModule("briefings");
    const session = await requireSession();
    const perms = await getMyPermissions();
    const allowed =
      perms.includes("*") ||
      perms.includes("vision:manage") ||
      perms.includes("safety:manage");
    if (!allowed) return { ok: false, error: "Зураг хуулах эрх байхгүй." };
    const orgId = await getSessionOrgId();
    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.image });
    if (!check.ok) return { ok: false, error: check.error };
    const { url } = await privateStorage.uploadFile(file!, `briefings/${orgId}`, { ext: check.file.ext });
    await registerUpload({ url, uploaderId: session.user.id, fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size });
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}
