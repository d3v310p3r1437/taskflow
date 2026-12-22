"use server";

/**
 * MP-01 attendance — time-clock file import (.csv / .xlsx, ≤ 5 MB): inspect → preview (no writes) → commit.
 * The commit re-reads and re-validates the uploaded file; client-side results are never trusted.
 */

import { revalidatePath } from "next/cache";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { requireModule } from "@/lib/modules/state";
import { writeAuditLog } from "@/lib/audit";
import { importMappingSchema } from "@/lib/validators/attendance";
import { getAttendanceSettings } from "@/lib/attendance/load";
import { IMPORT_MAX_BYTES, type ImportMapping } from "@/lib/attendance/import-parse";
import {
  inspectImportCore, previewImportCore, commitImportCore,
  type InspectResult, type ImportPreview, type CommitResult,
} from "@/lib/attendance/import";
import { actionErrorMessage, logActionError, type ActionResult } from "./types";

type Upload = { buf: Buffer; fileName: string };

async function readUpload(formData: FormData): Promise<{ ok: true; upload: Upload } | { ok: false; error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна." };
  if (file.size > IMPORT_MAX_BYTES) return { ok: false, error: "Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой." };
  return { ok: true, upload: { buf: Buffer.from(await file.arrayBuffer()), fileName: file.name } };
}

function readMapping(formData: FormData): { ok: true; mapping: ImportMapping } | { ok: false; error: string } {
  const raw = formData.get("mapping");
  let json: unknown;
  try { json = typeof raw === "string" ? JSON.parse(raw) : null; } catch { json = null; }
  const parsed = importMappingSchema.safeParse(json);
  if (!parsed.success) return { ok: false, error: "Багана тааруулалт буруу байна." };
  return { ok: true, mapping: parsed.data };
}

/** Step 1: first rows of the file + a suggested mapping (last batch's, else a header guess). */
export async function inspectImport(formData: FormData): Promise<ActionResult<InspectResult>> {
  await requireModule("attendance");
  try {
    await requirePermission("attendance:manage");
    const orgId = await getSessionOrgId();
    const up = await readUpload(formData);
    if (!up.ok) return up;
    const res = await inspectImportCore(orgId, up.upload.buf, up.upload.fileName);
    return res.ok ? { ok: true, data: res.data } : { ok: false, error: res.error };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("inspectImport", err);
    return { ok: false, error: "Файл боловсруулахад алдаа гарлаа." };
  }
}

/** Step 2: what a commit would do. Writes nothing. */
export async function previewImport(formData: FormData): Promise<ActionResult<ImportPreview>> {
  await requireModule("attendance");
  try {
    await requirePermission("attendance:manage");
    const orgId = await getSessionOrgId();
    const up = await readUpload(formData);
    if (!up.ok) return up;
    const map = readMapping(formData);
    if (!map.ok) return map;
    const res = await previewImportCore(orgId, up.upload.buf, up.upload.fileName, map.mapping);
    return res.ok ? { ok: true, data: res.data } : { ok: false, error: res.error };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("previewImport", err);
    return { ok: false, error: "Файл боловсруулахад алдаа гарлаа." };
  }
}

/** Step 3: writes the batch + punches (source `import`); already-imported rows are skipped. */
export async function commitImport(formData: FormData): Promise<ActionResult<CommitResult>> {
  await requireModule("attendance");
  try {
    const session = await requirePermission("attendance:manage");
    const orgId = await getSessionOrgId();
    const settings = await getAttendanceSettings(orgId);
    if (!settings.methods.import) return { ok: false, error: "Файлаар импортлох арга идэвхгүй байна." };
    const up = await readUpload(formData);
    if (!up.ok) return up;
    const map = readMapping(formData);
    if (!map.ok) return map;
    const res = await commitImportCore({
      orgId, userId: session.user.id, buf: up.upload.buf, fileName: up.upload.fileName, mapping: map.mapping,
    });
    if (!res.ok) return { ok: false, error: res.error };
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "attendance.import_committed", targetType: "attendance_import_batch", targetId: res.data.batchId,
      targetLabel: up.upload.fileName,
      summary: `Ирцийн файл импортлов: ${res.data.inserted} нэмэгдсэн, ${res.data.skipped} алгассан`,
      metadata: { rowCount: res.data.rowCount, inserted: res.data.inserted, skipped: res.data.skipped, mapping: map.mapping },
    });
    revalidatePath("/attendance");
    revalidatePath("/attendance/import");
    return { ok: true, data: res.data };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: actionErrorMessage(err) };
    logActionError("commitImport", err);
    return { ok: false, error: "Импортлоход алдаа гарлаа." };
  }
}
