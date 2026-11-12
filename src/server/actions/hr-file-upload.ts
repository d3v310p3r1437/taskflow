"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employeeProfiles } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin, assertMayManageUser } from "@/lib/rbac";
import { privateStorage } from "@/lib/storage";
import type { ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import { resolveHrStorageFolder } from "@/lib/files/rules";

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

    const orgId = superAdmin ? null : await getSessionOrgId();
    const storageFolder = resolveHrStorageFolder(superAdmin, orgId, folder);
    const { url } = await privateStorage.uploadFile(file, storageFolder);
    if (!superAdmin && orgId) {
      void writeAuditLog({
        organizationId: orgId,
        actorUserId: session.user.id,
        actorName: session.user.name ?? null,
        action: "file.uploaded",
        targetLabel: file.name,
        summary: `Файл хуулагдлаа: ${file.name}`,
        metadata: { fileName: file.name, fileType: file.type, folder },
      });
    }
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
      .select({ organizationId: employeeProfiles.organizationId, userId: employeeProfiles.userId })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.id, profileId))
      .limit(1);

    if (!profile) return { ok: false, error: "Хандах эрхгүй" };
    if (profile.userId) await assertMayManageUser(session.user.id, profile.userId); // SEC-005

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

    const { url } = await privateStorage.uploadFile(file, `${profile.organizationId}/employee-photos`);

    await db
      .update(employeeProfiles)
      .set({ photoUrl: url, updatedAt: new Date() })
      .where(eq(employeeProfiles.id, profileId));

    void writeAuditLog({
      organizationId: profile.organizationId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "file.uploaded",
      targetType: "employee_profile",
      targetId: profileId,
      summary: `Ажилтны зураг шинэчлэгдлээ`,
      metadata: { fileName: file.name },
    });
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

    let auditOrgId: string | null = null;
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      const firstSeg = key.split("/")[0] ?? "";
      if (!UUID_RE.test(firstSeg)) {
        return { ok: false, error: "Хандах эрхгүй" };
      }
      if (firstSeg !== orgId) {
        return { ok: false, error: "Хандах эрхгүй" };
      }
      auditOrgId = orgId;
    }

    await privateStorage.deleteFile(key);
    if (auditOrgId) {
      void writeAuditLog({
        organizationId: auditOrgId,
        actorUserId: session.user.id,
        actorName: session.user.name ?? null,
        action: "file.deleted",
        targetLabel: key,
        summary: `Файл устгагдлаа`,
        metadata: { key },
      });
    }
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Файл устгахад алдаа гарлаа" };
  }
}
