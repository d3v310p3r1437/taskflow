"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { announcements } from "@/db/schema";
import { requireAnyPermission, getSessionOrgId } from "@/lib/rbac";
import {
  privateStorage, parseOwnedUploadUrl, UPLOAD_PRESETS,
} from "@/lib/storage";
import { mayDeleteUnattached, forgetUpload } from "@/lib/storage/registry";
import type { ActionResult } from "./types";

/**
 * Хуулах нь D-18: `/api/uploads?module=announcement`.
 *
 * Формоос хавсралтыг хасах.
 * FILE-006: хадгалагдсан зарлалд холбогдсон файлыг энд устгахгүй (форм "Буцах" дарвал үхсэн холбоос
 * үлдэхээс сэргийлнэ) — `updateAnnouncement` хадгалах үед хуучин файлыг устгана.
 * Зөвхөн хаана ч холбогдоогүй (дөнгөж хуулсан) файлыг диснээс устгана.
 */
export async function deleteAnnouncementFile(url: string): Promise<ActionResult> {
  try {
    const { session } = await requireAnyPermission(["announcement:manage", "announcement:manage:unit"]);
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
    if (!used) {
      // D-46: only the uploader may remove a file nobody attached yet (unregistered → no)
      if (!(await mayDeleteUnattached(orgId, url, session.user.id))) return { ok: false, error: "Хандах эрхгүй." };
      await privateStorage.deleteFile(owned.key);
      await forgetUpload(orgId, url);
    }

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
