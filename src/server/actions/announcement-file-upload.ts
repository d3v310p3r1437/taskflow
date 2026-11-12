"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { announcements } from "@/db/schema";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import {
  privateStorage, validateUpload, parseOwnedUploadUrl, UPLOAD_PRESETS,
} from "@/lib/storage";
import type { ActionResult } from "./types";

export async function uploadAnnouncementFile(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requirePermission("announcement:manage");
    const orgId = await getSessionOrgId();
    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.announcement });
    if (!check.ok) return { ok: false, error: check.error };
    const { url } = await privateStorage.uploadFile(file!, `announcements/${orgId}`, { ext: check.file.ext });
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

/**
 * Формоос хавсралтыг хасах.
 * FILE-006: хадгалагдсан зарлалд холбогдсон файлыг энд устгахгүй (форм "Буцах" дарвал үхсэн холбоос
 * үлдэхээс сэргийлнэ) — `updateAnnouncement` хадгалах үед хуучин файлыг устгана.
 * Зөвхөн хаана ч холбогдоогүй (дөнгөж хуулсан) файлыг диснээс устгана.
 */
export async function deleteAnnouncementFile(url: string): Promise<ActionResult> {
  try {
    await requirePermission("announcement:manage");
    const orgId = await getSessionOrgId();

    const owned = parseOwnedUploadUrl(url, {
      module: "announcements", orgId, allowedTypes: UPLOAD_PRESETS.announcement,
    });
    if (!owned) return { ok: false, error: "Хандах эрхгүй." };

    const [used] = await db
      .select({ id: announcements.id })
      .from(announcements)
      .where(and(eq(announcements.organizationId, orgId), eq(announcements.attachmentUrl, url)))
      .limit(1);
    if (!used) await privateStorage.deleteFile(owned.key);

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
