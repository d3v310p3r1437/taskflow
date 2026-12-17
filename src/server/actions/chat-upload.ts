"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { messageAttachments } from "@/db/schema";
import { requireSession, getSessionOrgId, allowWhileGated } from "@/lib/rbac";
import {
  privateStorage, parseOwnedUploadUrl, UPLOAD_PRESETS,
} from "@/lib/storage";
import { mayDeleteUnattached, forgetUpload } from "@/lib/storage/registry";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

/** Чатын хавсралтын allowlist. Хуулах нь D-18: `/api/uploads?module=chat`. */
const CHAT_TYPES = UPLOAD_PRESETS.chat;

/**
 * Илгээгдээгүй (өнчин) хавсралтыг устгана — илгээлт амжилтгүй болсон үеийн цэвэрлэгээ.
 * FILE-006: мессежид аль хэдийн хавсаргагдсан файлыг устгахгүй.
 */
export async function deleteChatFile(url: string): Promise<ActionResult> {
  allowWhileGated("self"); // AUTH-009: usable while gated
  try {
    await requireModule("chat");
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    const owned = parseOwnedUploadUrl(url, { module: "chat", orgId, allowedTypes: CHAT_TYPES });
    if (!owned) return { ok: false, error: "Хандах эрхгүй." };

    const [used] = await db
      .select({ id: messageAttachments.id })
      .from(messageAttachments)
      .where(and(eq(messageAttachments.organizationId, orgId), eq(messageAttachments.fileUrl, url)))
      .limit(1);
    if (used) return { ok: false, error: "Илгээгдсэн мессежийн файлыг устгах боломжгүй." };
    // D-46: only the uploader may remove a file nobody attached yet (unregistered → no); after the «already sent» check so its message stays
    if (!(await mayDeleteUnattached(orgId, url, session.user.id))) return { ok: false, error: "Хандах эрхгүй." };

    await privateStorage.deleteFile(owned.key);
    await forgetUpload(orgId, url);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
