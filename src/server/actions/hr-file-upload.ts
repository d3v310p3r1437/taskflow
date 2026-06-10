"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employeeProfiles } from "@/db/schema";
import { requirePermission } from "@/lib/rbac";
import { storage } from "@/lib/storage";
import type { ActionResult } from "./types";

const MAX_BYTES = 5 * 1024 * 1024;
const DOC_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const IMG_TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function uploadHrFile(
  formData: FormData,
  folder: string,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requirePermission("hr:write");

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна" };
    if (file.size > MAX_BYTES) return { ok: false, error: "Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "PDF болон зураг файл (JPG/PNG/WebP) зөвшөөрнө" };

    const { url } = await storage.uploadFile(file, folder);
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа" };
  }
}

export async function uploadEmployeePhoto(
  profileId: string,
  formData: FormData,
): Promise<ActionResult<{ url: string }>> {
  try {
    await requirePermission("hr:write");

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Зураг сонгоогүй байна" };
    if (file.size > MAX_BYTES) return { ok: false, error: "Зургийн хэмжээ 5MB-аас хэтрэхгүй байх ёстой" };
    if (!IMG_TYPES.includes(file.type)) return { ok: false, error: "Зөвхөн зураг файл (JPG/PNG/WebP) зөвшөөрнө" };

    const { url } = await storage.uploadFile(file, "employee-photos");

    await db
      .update(employeeProfiles)
      .set({ photoUrl: url, updatedAt: new Date() })
      .where(eq(employeeProfiles.id, profileId));

    revalidatePath("/hr");
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Зураг хуулахад алдаа гарлаа" };
  }
}

export async function deleteHrFile(url: string): Promise<ActionResult> {
  try {
    await requirePermission("hr:write");

    const PREFIX = "/uploads/";
    if (!url.startsWith(PREFIX)) return { ok: false, error: "Файлын URL буруу" };
    const key = url.slice(PREFIX.length);
    await storage.deleteFile(key);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа" };
  }
}
