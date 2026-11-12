"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { messageAttachments } from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import {
  privateStorage, validateUpload, parseOwnedUploadUrl, UPLOAD_PRESETS,
} from "@/lib/storage";
import type { ActionResult } from "./types";

/** Чатын хавсралтын allowlist (sendMessage-ийн URL шалгалт ч үүнийг ашиглана). */
const CHAT_TYPES = UPLOAD_PRESETS.chat;

export async function uploadChatFile(
  formData: FormData,
): Promise<ActionResult<{ fileUrl: string; fileName: string; fileType: string; fileSize: number }>> {
  try {
    // Require authenticated session (no specific permission — membership checked in sendMessage)
    await requireSession();
    const orgId = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: CHAT_TYPES });
    if (!check.ok) return { ok: false, error: check.error };

    const { url } = await privateStorage.uploadFile(file!, `chat/${orgId}`, { ext: check.file.ext });

    return {
      ok: true,
      data: { fileUrl: url, fileName: check.file.safeName, fileType: check.file.mime, fileSize: check.file.size },
    };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

/**
 * Илгээгдээгүй (өнчин) хавсралтыг устгана — илгээлт амжилтгүй болсон үеийн цэвэрлэгээ.
 * FILE-006: мессежид аль хэдийн хавсаргагдсан файлыг устгахгүй.
 */
export async function deleteChatFile(url: string): Promise<ActionResult> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();

    const owned = parseOwnedUploadUrl(url, { module: "chat", orgId, allowedTypes: CHAT_TYPES });
    if (!owned) return { ok: false, error: "Хандах эрхгүй." };

    const [used] = await db
      .select({ id: messageAttachments.id })
      .from(messageAttachments)
      .where(and(eq(messageAttachments.organizationId, orgId), eq(messageAttachments.fileUrl, url)))
      .limit(1);
    if (used) return { ok: false, error: "Илгээгдсэн мессежийн файлыг устгах боломжгүй." };

    await privateStorage.deleteFile(owned.key);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
