"use server";

import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { privateStorage } from "@/lib/storage";
import type { ActionResult } from "./types";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export async function uploadAnnouncementFile(
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requirePermission("announcement:manage");
    const orgId = await getSessionOrgId();
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна." };
    if (file.size > MAX_BYTES)    return { ok: false, error: "Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой." };
    if (!ALLOWED_TYPES.includes(file.type)) return { ok: false, error: "PDF, зураг (JPG/PNG/WebP), Word файл зөвшөөрнө." };
    const { url } = await privateStorage.uploadFile(file, `announcements/${orgId}`);
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

export async function deleteAnnouncementFile(url: string): Promise<ActionResult> {
  try {
    await requirePermission("announcement:manage");
    const orgId = await getSessionOrgId();

    const PREFIX = "/uploads/announcements/";
    if (!url.startsWith(PREFIX)) return { ok: false, error: "Файлын URL буруу." };
    const key = url.slice("/uploads/".length);

    if (key.includes("..") || key.includes("\0") || key.includes("\\") || key.startsWith("/")) {
      return { ok: false, error: "Файлын URL буруу." };
    }

    // Verify file belongs to the session's org (announcements/{orgId}/...)
    const seg = key.split("/");
    if (seg[0] !== "announcements" || seg[1] !== orgId) {
      return { ok: false, error: "Хандах эрхгүй." };
    }

    await privateStorage.deleteFile(key);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
