"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { feedPostMedia } from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import {
  privateStorage, parseOwnedUploadUrl, UPLOAD_PRESETS,
} from "@/lib/storage";
import { mayDeleteUnattached, forgetUpload } from "@/lib/storage/registry";
import type { ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

/**
 * D-18: медиаг `/api/uploads?module=feed` хуулна (видео 50MB, stream).
 *
 * Нийтлэгдээгүй (өнчин) медиаг устгана — пост үүсгэх амжилтгүй болсон үеийн цэвэрлэгээ.
 * FILE-006: пост-д аль хэдийн хавсаргагдсан файлыг устгахгүй.
 */
export async function deleteFeedMedia(url: string): Promise<ActionResult> {
  try {
    await requireModule("feed");
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    const owned = parseOwnedUploadUrl(url, { module: "feed", orgId, allowedTypes: UPLOAD_PRESETS.feed });
    if (!owned) return { ok: false, error: "Хандах эрхгүй." };

    const [used] = await db
      .select({ id: feedPostMedia.id })
      .from(feedPostMedia)
      .where(and(eq(feedPostMedia.organizationId, orgId), eq(feedPostMedia.fileUrl, url)))
      .limit(1);
    if (used) return { ok: false, error: "Нийтлэгдсэн постын файлыг устгах боломжгүй." };
    // D-46: only the uploader may remove a file nobody attached yet (unregistered → no); after the «already sent» check so its message stays
    if (!(await mayDeleteUnattached(orgId, url, session.user.id))) return { ok: false, error: "Хандах эрхгүй." };

    await privateStorage.deleteFile(owned.key);
    await forgetUpload(orgId, url);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
