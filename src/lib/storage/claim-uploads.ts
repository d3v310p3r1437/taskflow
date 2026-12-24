import { and, eq, inArray, sql } from "drizzle-orm";
import type { OrgTx } from "@/db/with-org";
import { uploads, type UploadModule } from "@/db/schema/uploads";
import { attachUploads, type UploadEntity } from "./registry";
import { parseOwnedUploadUrl, sanitizeDisplayName, UPLOAD_PRESETS } from "./index";

export type ClaimedFile = { fileName: string; fileUrl: string; fileSize: number; mimeType: string; uploadedBy: string };

/**
 * Turn uploads named by the client into attachments of `entity`. Only the caller's own, not yet
 * attached files of this module are accepted; anything else (another person's URL, a duplicate) → null.
 */
export async function claimUploads(tx: OrgTx, i: {
  orgId: string; userId: string; module: UploadModule; entity: UploadEntity; files: readonly { fileUrl: string; fileName: string }[];
  /** Accepted file types; default: documents and photos. */
  types?: readonly string[];
}): Promise<ClaimedFile[] | null> {
  if (i.files.length === 0) return [];
  const names = new Map<string, string>(); // storage key → display name
  for (const f of i.files) {
    const owned = parseOwnedUploadUrl(f.fileUrl, { module: i.module, orgId: i.orgId, allowedTypes: i.types ?? UPLOAD_PRESETS.serviceRequestAttachment });
    if (!owned || names.has(owned.key)) return null;
    names.set(owned.key, sanitizeDisplayName(f.fileName));
  }
  const rows = await tx.select().from(uploads).where(and(
    eq(uploads.organizationId, i.orgId), inArray(uploads.storageKey, [...names.keys()]),
    eq(uploads.uploaderId, i.userId), sql`${uploads.entityType} is null`));
  if (rows.length !== names.size) return null;
  const out = rows.map((r) => ({
    fileName: names.get(r.storageKey)!, fileUrl: `/uploads/${r.storageKey}`, fileSize: r.sizeBytes, mimeType: r.mimeType, uploadedBy: i.userId,
  }));
  await attachUploads(tx, i.orgId, i.entity, { urls: out.map((f) => f.fileUrl) });
  return out;
}
