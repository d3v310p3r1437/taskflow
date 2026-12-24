/**
 * D-21 / D-46 (8b.4): registry of files stored under `private/uploads`.
 * One row per stored file: who uploaded it, and which record it ended up attached to.
 * - `entity_type`/`entity_id` NULL = not attached yet (upload done, record not saved). Only the
 *   uploader may delete such a file; attached files follow their module's own rules.
 * - `entity_type = 'legacy'` = backfilled file whose record could not be identified (never swept).
 * Public avatars/logos (`public/uploads`) are not tracked.
 */
import { sql } from "drizzle-orm";
import { bigint, index, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";
import { statusCheck } from "./_status-check";

/** First path segment(s) of the storage key → module (`{orgId}/hr-docs/…` → "hr-docs"). */
export const UPLOAD_MODULES = [
  "chat", "letters", "briefings", "announcements", "tasks", "service-requests",
  "feed", "quiz", "repository", "hr-docs", "employee-photos", "trips", "policies", "petitions", "safety",
] as const;
export type UploadModule = (typeof UPLOAD_MODULES)[number];

export const uploads = pgTable("uploads", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  uploaderId:     uuid("uploader_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  module:         varchar("module", { length: 30 }).notNull(),
  /** Path under private/uploads, e.g. "chat/<orgId>/<uuid>.png" (URL = "/uploads/" + key). */
  storageKey:     text("storage_key").notNull().unique(),
  entityType:     varchar("entity_type", { length: 40 }),
  entityId:       uuid("entity_id"),
  fileName:       varchar("file_name", { length: 255 }),
  mimeType:       varchar("mime_type", { length: 100 }).notNull(),
  sizeBytes:      bigint("size_bytes", { mode: "number" }).notNull(),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  attachedAt:     timestamp("attached_at", { withTimezone: true }),
}, (t) => [
  orgIsolation(),
  statusCheck("uploads_module_check", t.module, UPLOAD_MODULES),
  index("uploads_entity_idx").on(t.organizationId, t.entityType, t.entityId),
  index("uploads_unattached_idx").on(t.createdAt).where(sql`${t.entityType} IS NULL`),
]);

export type Upload = typeof uploads.$inferSelect;
