"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employeeProfiles } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin } from "@/lib/rbac";
import { storage } from "@/lib/storage";
import type { ActionResult } from "./types";

const MAX_BYTES = 5 * 1024 * 1024;
const DOC_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const IMG_TYPES = ["image/jpeg", "image/png", "image/webp"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function uploadHrFile(
  formData: FormData,
  folder: string,
): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requirePermission("hr:write");
    const superAdmin = await isSuperAdmin(session.user.id);

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна" };
    if (file.size > MAX_BYTES) return { ok: false, error: "Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "PDF болон зураг файл (JPG/PNG/WebP) зөвшөөрнө" };

    const storageFolder = superAdmin ? folder : `${await getSessionOrgId()}/${folder}`;
    const { url } = await storage.uploadFile(file, storageFolder);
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
    const session = await requirePermission("hr:write");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [profile] = await db
      .select({ organizationId: employeeProfiles.organizationId })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.id, profileId))
      .limit(1);

    if (!profile) return { ok: false, error: "Хандах эрхгүй" };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (profile.organizationId !== orgId) {
        return { ok: false, error: "Хандах эрхгүй" };
      }
    }

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Зураг сонгоогүй байна" };
    if (file.size > MAX_BYTES) return { ok: false, error: "Зургийн хэмжээ 5MB-аас хэтрэхгүй байх ёстой" };
    if (!IMG_TYPES.includes(file.type)) return { ok: false, error: "Зөвхөн зураг файл (JPG/PNG/WebP) зөвшөөрнө" };

    const { url } = await storage.uploadFile(file, `${profile.organizationId}/employee-photos`);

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
    const session = await requirePermission("hr:write");
    const superAdmin = await isSuperAdmin(session.user.id);

    const PREFIX = "/uploads/";
    if (!url.startsWith(PREFIX)) return { ok: false, error: "Файлын URL буруу" };
    const key = url.slice(PREFIX.length);

    if (key.includes("..") || key.includes("\0") || key.startsWith("/")) {
      return { ok: false, error: "Файлын URL буруу" };
    }

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      const firstSeg = key.split("/")[0] ?? "";
      if (!UUID_RE.test(firstSeg)) {
        return { ok: false, error: "Хандах эрхгүй" };
      }
      if (firstSeg !== orgId) {
        return { ok: false, error: "Хандах эрхгүй" };
      }
    }

    await storage.deleteFile(key);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа" };
  }
}
