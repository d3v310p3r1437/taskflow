"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { withOrg, withOrgOrSystem } from "@/db/with-org";
import { employeeProfiles } from "@/db/schema";
import { requirePermission, getSessionOrgId, isSuperAdmin, assertMayManageUser } from "@/lib/rbac";
import { privateStorage, validateUpload, storageKeyFromUrl, UPLOAD_PRESETS, UUID_RE } from "@/lib/storage";
import { registerUpload, attachUploads, forgetUpload } from "@/lib/storage/registry";
import { parseUploadKey } from "@/lib/storage/upload-key";
import type { ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import { resolveHrStorageFolder } from "@/lib/files/rules";

export async function uploadHrFile(
  formData: FormData,
  folder: string,
): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requirePermission("hr:write");
    const superAdmin = await isSuperAdmin(session.user.id);

    const orgId = superAdmin ? null : await getSessionOrgId();
    // HR-001/PLAT-001: folder нь зөвхөн allowlist-ээс (traversal хориотой)
    const storageFolder = resolveHrStorageFolder(superAdmin, orgId, folder);
    if (!storageFolder) return { ok: false, error: "Хавтас буруу байна" };

    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.hrDocument });
    if (!check.ok) return { ok: false, error: check.error };

    const { url } = await privateStorage.uploadFile(file!, storageFolder, { ext: check.file.ext });
    await registerUpload({ url, uploaderId: session.user.id, fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size });
    if (!superAdmin && orgId) {
      void writeAuditLog({
        organizationId: orgId,
        actorUserId: session.user.id,
        actorName: session.user.name ?? null,
        action: "file.uploaded",
        targetLabel: check.file.safeName,
        summary: `Файл хуулагдлаа: ${check.file.safeName}`,
        metadata: { fileName: check.file.safeName, fileType: check.file.mime, folder },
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
    const orgId = superAdmin ? null : await getSessionOrgId();

    const [profile] = await withOrgOrSystem(orgId, (tx) => tx
      .select({ organizationId: employeeProfiles.organizationId, userId: employeeProfiles.userId })
      .from(employeeProfiles)
      .where(eq(employeeProfiles.id, profileId))
      .limit(1));

    if (!profile) return { ok: false, error: "Хандах эрхгүй" };
    if (profile.userId) await assertMayManageUser(session.user.id, profile.userId); // SEC-005

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (profile.organizationId !== orgId) {
        return { ok: false, error: "Хандах эрхгүй" };
      }
    }

    const file = formData.get("file") as File | null;
    const check = await validateUpload(file, { types: UPLOAD_PRESETS.photo });
    if (!check.ok) return { ok: false, error: check.error };

    const { url } = await privateStorage.uploadFile(
      file!, `${profile.organizationId}/employee-photos`, { ext: check.file.ext },
    );
    await registerUpload({ url, uploaderId: session.user.id, fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size });

    await withOrg(profile.organizationId, (tx) => tx
      .update(employeeProfiles)
      .set({ photoUrl: url, updatedAt: new Date() })
      .where(eq(employeeProfiles.id, profileId)));
    await attachUploads(null, profile.organizationId, { type: "employee_profile", id: profileId }, { urls: [url] });

    void writeAuditLog({
      organizationId: profile.organizationId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "file.uploaded",
      targetType: "employee_profile",
      targetId: profileId,
      summary: `Ажилтны зураг шинэчлэгдлээ`,
      metadata: { fileName: check.file.safeName },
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

    const key = storageKeyFromUrl(url);
    if (!key) return { ok: false, error: "Файлын URL буруу" };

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
    const keyOrg = parseUploadKey(key)?.orgId;
    if (keyOrg) await forgetUpload(keyOrg, url);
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
