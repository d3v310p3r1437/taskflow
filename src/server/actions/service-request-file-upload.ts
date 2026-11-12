"use server";

import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { privateStorage, validateUpload, UPLOAD_PRESETS } from "@/lib/storage";
import type { ActionResult } from "./types";

export async function uploadServiceRequestImage(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();
    const file  = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.image });
    if (!check.ok) return { ok: false, error: check.error };
    const { url } = await privateStorage.uploadFile(file!, `service-requests/${orgId}/images`, { ext: check.file.ext });
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа." };
  }
}

export async function uploadServiceRequestAttachment(
  formData: FormData,
): Promise<ActionResult<{ url: string; fileName: string; fileType: string; fileSize: string }>> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();
    const file  = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.serviceRequestAttachment });
    if (!check.ok) return { ok: false, error: check.error };
    const { url } = await privateStorage.uploadFile(file!, `service-requests/${orgId}/attachments`, { ext: check.file.ext });
    return {
      ok:   true,
      data: {
        url,
        fileName: check.file.safeName,
        fileType: check.file.mime,
        fileSize: String(check.file.size),
      },
    };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}
