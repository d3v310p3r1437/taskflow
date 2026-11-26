/**
 * D-21 / D-46 (8b.4): the uploads registry (server only — imports the database).
 *
 * - `registerUpload`  — every store into private/uploads writes a row (uploader, module, org);
 *                       if the row cannot be written the stored file is removed again.
 * - `attachUploads`   — when a record is saved with upload URLs (columns or rich text), its rows get
 *                       entity_type/entity_id. Missing a call is not fatal: the orphan sweep looks the
 *                       URL up in the database before deleting anything (`findUploadReferences`).
 * - `mayDeleteUnattached` — the cleanup actions (delete*File) only delete a file nobody attached yet,
 *                       and only for its uploader.
 * - `forgetUpload`    — drop the row after the file itself was deleted.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { withOrg, type DbClient, type OrgTx } from "@/db/with-org";
import { uploads } from "@/db/schema/uploads";
import { privateStorage } from "./index";
import { parseUploadUrl, uploadUrlsInText } from "./upload-key";

export type { UploadEntity } from "./upload-references";
import type { UploadEntity } from "./upload-references";

/** Record a stored file. On failure the file is deleted and the error re-thrown. */
export async function registerUpload(input: {
  url: string;
  uploaderId: string;
  fileName?: string | null;
  mimeType: string;
  sizeBytes: number;
}): Promise<void> {
  const parsed = parseUploadUrl(input.url);
  if (!parsed) return; // untracked location (public avatars/logos)
  try {
    await withOrg(parsed.orgId, (tx) => tx.insert(uploads).values({
      organizationId: parsed.orgId,
      uploaderId:     input.uploaderId,
      module:         parsed.module,
      storageKey:     parsed.key,
      fileName:       input.fileName ? input.fileName.slice(0, 255) : null,
      mimeType:       input.mimeType.slice(0, 100),
      sizeBytes:      input.sizeBytes,
    }).onConflictDoNothing());
  } catch (err) {
    await privateStorage.deleteFile(parsed.key).catch(() => {});
    throw err;
  }
}

/** Keys of the given URLs / rich texts that belong to `orgId`. */
function keysOf(orgId: string, sources: Array<string | null | undefined>, opts: { text?: boolean } = {}): string[] {
  const out = new Set<string>();
  for (const s of sources) {
    const urls = opts.text ? uploadUrlsInText(s) : s ? [s] : [];
    for (const u of urls) {
      const p = parseUploadUrl(u);
      if (p && p.orgId === orgId.toLowerCase()) out.add(p.key);
    }
  }
  return [...out];
}

/**
 * Mark the uploads referenced by a saved record as attached to it. `urls` are URL columns,
 * `texts` rich-text bodies (their embedded /uploads/ links count too). Already attached rows keep
 * their first entity. Runs in `tx` when given (same transaction as the record), else its own.
 */
export async function attachUploads(
  tx: OrgTx | DbClient | null,
  orgId: string,
  entity: UploadEntity,
  refs: { urls?: Array<string | null | undefined>; texts?: Array<string | null | undefined> },
): Promise<void> {
  const keys = [...new Set([...keysOf(orgId, refs.urls ?? []), ...keysOf(orgId, refs.texts ?? [], { text: true })])];
  if (keys.length === 0) return;
  const run = (q: OrgTx | DbClient) => q.update(uploads)
    .set({ entityType: entity.type, entityId: entity.id, attachedAt: new Date() })
    .where(and(eq(uploads.organizationId, orgId), inArray(uploads.storageKey, keys), isNull(uploads.entityType)));
  if (tx) await run(tx);
  else await withOrg(orgId, run);
}

/** May `userId` delete this not-yet-attached file? Unregistered files: no (FILE-006). */
export async function mayDeleteUnattached(orgId: string, url: string, userId: string): Promise<boolean> {
  const p = parseUploadUrl(url);
  if (!p || p.orgId !== orgId.toLowerCase()) return false;
  const [row] = await withOrg(orgId, (tx) => tx
    .select({ uploaderId: uploads.uploaderId, entityType: uploads.entityType })
    .from(uploads)
    .where(and(eq(uploads.organizationId, orgId), eq(uploads.storageKey, p.key)))
    .limit(1));
  return !!row && row.entityType === null && row.uploaderId === userId;
}

/** Drop the registry row of a deleted file (no-op for untracked URLs). */
export async function forgetUpload(orgId: string, url: string | null | undefined): Promise<void> {
  const p = parseUploadUrl(url);
  if (!p || p.orgId !== orgId.toLowerCase()) return;
  await withOrg(orgId, (tx) => tx.delete(uploads)
    .where(and(eq(uploads.organizationId, orgId), eq(uploads.storageKey, p.key))));
}

export { UPLOAD_REFERENCE_SOURCES, findUploadReferences } from "./upload-references";
