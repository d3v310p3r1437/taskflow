"use server";

import { requirePermission } from "@/lib/rbac";
import { storage } from "@/lib/storage";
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
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна." };
    if (file.size > MAX_BYTES)    return { ok: false, error: "Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой." };
    if (!ALLOWED_TYPES.includes(file.type)) return { ok: false, error: "PDF, зураг (JPG/PNG/WebP), Word файл зөвшөөрнө." };
    const { url } = await storage.uploadFile(file, "announcements");
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа." };
  }
}

export async function deleteAnnouncementFile(url: string): Promise<ActionResult> {
  try {
    await requirePermission("announcement:manage");
    // Restrict to the announcements subfolder — prevents cross-org deletion
    // of logos, avatars, or HR files even with manage permission.
    const PREFIX = "/uploads/announcements/";
    if (!url.startsWith(PREFIX)) return { ok: false, error: "Файлын URL буруу." };
    await storage.deleteFile(url.slice("/uploads/".length));
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа." };
  }
}
