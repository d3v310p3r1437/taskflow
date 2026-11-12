"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { feedPostMedia } from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import {
  privateStorage, validateUpload, parseOwnedUploadUrl, UPLOAD_PRESETS, UPLOAD_LIMITS,
} from "@/lib/storage";
import type { ActionResult } from "./types";

export type FeedMediaUploadData = {
  fileUrl:  string;
  fileName: string;
  fileType: string; // "image" | "video"
  mimeType: string;
  fileSize: number;
};

export async function uploadFeedMedia(
  formData: FormData,
): Promise<ActionResult<FeedMediaUploadData>> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    // Q-33: зураг 5MB; видео — файлын сангийн хязгаар (50MB)
    const check = await validateUpload(file, {
      types: UPLOAD_PRESETS.feed,
      maxBytes: { image: UPLOAD_LIMITS.image, video: UPLOAD_LIMITS.repository },
    });
    if (!check.ok) return { ok: false, error: check.error };

    const { url } = await privateStorage.uploadFile(file!, `feed/${orgId}`, { ext: check.file.ext });

    return {
      ok: true,
      data: {
        fileUrl:  url,
        fileName: check.file.safeName,
        fileType: check.file.kind === "video" ? "video" : "image",
        mimeType: check.file.mime,
        fileSize: check.file.size,
      },
    };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

/**
 * Нийтлэгдээгүй (өнчин) медиаг устгана — пост үүсгэх амжилтгүй болсон үеийн цэвэрлэгээ.
 * FILE-006: пост-д аль хэдийн хавсаргагдсан файлыг устгахгүй.
 */
export async function deleteFeedMedia(url: string): Promise<ActionResult> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();

    const owned = parseOwnedUploadUrl(url, { module: "feed", orgId, allowedTypes: UPLOAD_PRESETS.feed });
    if (!owned) return { ok: false, error: "Хандах эрхгүй." };

    const [used] = await db
      .select({ id: feedPostMedia.id })
      .from(feedPostMedia)
      .where(and(eq(feedPostMedia.organizationId, orgId), eq(feedPostMedia.fileUrl, url)))
      .limit(1);
    if (used) return { ok: false, error: "Нийтлэгдсэн постын файлыг устгах боломжгүй." };

    await privateStorage.deleteFile(owned.key);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
