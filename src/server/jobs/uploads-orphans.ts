// Server-only job (NOT a "use server" module, SEC-001).
/**
 * D-46 (8b.4): daily lazy sweep of uploads nobody attached (no job queue — same pattern as
 * checkLeaveReturns). A file uploaded more than 7 days ago whose registry row is still unattached is
 * looked up in every column that can hold an upload URL first (`findUploadReferences`): if some record
 * refers to it the row is marked attached (self-healing for saves that do not call attachUploads),
 * otherwise the row and the file are removed. At most BATCH per organization per day.
 */
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { withOrg } from "@/db/with-org";
import { uploads } from "@/db/schema/uploads";
import { privateStorage } from "@/lib/storage";
import { findUploadReferences } from "@/lib/storage/registry";
import { ubToday } from "@/lib/utils/tz";
import { log } from "@/lib/log";

const BATCH = 200;
// 7 days, not 24 h (8b review): a form left open overnight must not lose its uploaded file.
const MIN_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Cache resets on server restart — the sweep is idempotent.
const orgDailyCache = new Map<string, string>(); // orgId → "YYYY-MM-DD"

export type OrphanSweepResult = { attached: number; deleted: number };

/** One pass for one organization (exported for tests / scripts). */
export async function sweepOrphanUploads(orgId: string, now: Date = new Date()): Promise<OrphanSweepResult> {
  const cutoff = new Date(now.getTime() - MIN_AGE_MS);
  const deletedKeys = await withOrg(orgId, async (tx) => {
    const candidates = await tx
      .select({ key: uploads.storageKey })
      .from(uploads)
      .where(and(eq(uploads.organizationId, orgId), isNull(uploads.entityType), lt(uploads.createdAt, cutoff)))
      .orderBy(uploads.createdAt)
      .limit(BATCH);
    if (candidates.length === 0) return { attached: 0, keys: [] as string[] };

    const refs = await findUploadReferences(tx, orgId, candidates.map((c) => c.key));
    for (const [key, entity] of refs) {
      await tx.update(uploads)
        .set({ entityType: entity.type, entityId: entity.id, attachedAt: now })
        .where(and(eq(uploads.organizationId, orgId), eq(uploads.storageKey, key), isNull(uploads.entityType)));
    }
    const orphans = candidates.map((c) => c.key).filter((k) => !refs.has(k));
    if (orphans.length === 0) return { attached: refs.size, keys: [] as string[] };
    // Still unattached at delete time (a save in between keeps its file)
    const removed = await tx.delete(uploads)
      .where(and(eq(uploads.organizationId, orgId), inArray(uploads.storageKey, orphans), isNull(uploads.entityType)))
      .returning({ key: uploads.storageKey });
    return { attached: refs.size, keys: removed.map((r) => r.key) };
  });

  for (const key of deletedKeys.keys) {
    await privateStorage.deleteFile(key).catch((err) => log.warn("uploads.orphan_delete_failed", { key }, err));
  }
  return { attached: deletedKeys.attached, deleted: deletedKeys.keys.length };
}

/** Layout hook (after the response): at most once per organization per UB day. */
export async function checkOrphanUploads(_userId: string, orgId: string): Promise<void> {
  const today = ubToday();
  if (orgDailyCache.get(orgId) === today) return;
  orgDailyCache.set(orgId, today);
  try {
    const r = await sweepOrphanUploads(orgId);
    if (r.attached || r.deleted) log.info("uploads.orphan_sweep", { orgId, ...r });
  } catch (err) {
    log.error("uploads.orphan_sweep_failed", { orgId }, err);
  }
}
