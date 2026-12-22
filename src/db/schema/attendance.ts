import { sql } from "drizzle-orm";
import {
  pgTable, uuid, varchar, text, timestamp, date, integer, boolean, jsonb, index, unique, check, foreignKey,
} from "drizzle-orm/pg-core";
import { statusCheck } from "./_status-check";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

/**
 * MP-01 attendance. Only raw punches are stored; the day status is computed on read
 * (src/lib/attendance/). Users are never hard-deleted (DB-004) — user FKs are RESTRICT/SET NULL.
 */
export const PUNCH_DIRECTIONS = ["in", "out", "auto"] as const;
export type PunchDirection = (typeof PUNCH_DIRECTIONS)[number];

export const PUNCH_SOURCES = ["web", "qr", "import", "correction", "device"] as const;
export type PunchSource = (typeof PUNCH_SOURCES)[number];

export const CORRECTION_STATUSES = ["pending", "approved", "rejected"] as const;
export type CorrectionStatus = (typeof CORRECTION_STATUSES)[number];

/** One row per org. Defaults mirror DEFAULT_ATTENDANCE_SETTINGS; qr_secret is set by app code on creation. */
export const attendanceSettings = pgTable("attendance_settings", {
  id:              uuid("id").primaryKey().defaultRandom(),
  organizationId:  uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  defaultStart:    varchar("default_start", { length: 5 }).notNull().default("09:00"),
  defaultEnd:      varchar("default_end", { length: 5 }).notNull().default("18:00"),
  workWeekdays:    integer("work_weekdays").array().notNull().default([1, 2, 3, 4, 5]),
  lateGraceMin:    integer("late_grace_min").notNull().default(0),
  earlyGraceMin:   integer("early_grace_min").notNull().default(0),
  defaultBreakMin: integer("default_break_min").notNull().default(60),
  qrOnly:          boolean("qr_only").notNull().default(false),
  methodWeb:       boolean("method_web").notNull().default(true),
  methodQr:        boolean("method_qr").notNull().default(true),
  methodImport:    boolean("method_import").notNull().default(true),
  qrSecret:        varchar("qr_secret", { length: 64 }).notNull(),
  createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("attendance_settings_org_unique").on(t.organizationId),
  check("attendance_settings_grace_check", sql`${t.lateGraceMin} >= 0 AND ${t.earlyGraceMin} >= 0 AND ${t.defaultBreakMin} >= 0`),
]).enableRLS();

export const attendanceImportBatches = pgTable("attendance_import_batches", {
  id:            uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  fileName:      varchar("file_name", { length: 255 }).notNull(),
  rowCount:      integer("row_count").notNull().default(0),
  insertedCount: integer("inserted_count").notNull().default(0),
  skippedCount:  integer("skipped_count").notNull().default(0),
  mapping:       jsonb("mapping"),
  uploadedBy:    uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("attendance_import_batches_org_idx").on(t.organizationId, t.createdAt),
]).enableRLS();

export const attendancePunches = pgTable("attendance_punches", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  punchedAt:      timestamp("punched_at", { withTimezone: true }).notNull(),
  direction:      varchar("direction", { length: 10 }).notNull().default("auto"),
  source:         varchar("source", { length: 12 }).notNull(),
  ip:             varchar("ip", { length: 64 }),
  importBatchId:  uuid("import_batch_id"),
  deviceUserId:   varchar("device_user_id", { length: 64 }),
  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("attendance_punches_user_time_source_unique").on(t.userId, t.punchedAt, t.source),
  index("attendance_punches_org_time_idx").on(t.organizationId, t.punchedAt),
  index("attendance_punches_batch_idx").on(t.importBatchId),
  foreignKey({ name: "attendance_punches_import_batch_fk", columns: [t.importBatchId], foreignColumns: [attendanceImportBatches.id] }).onDelete("set null"),
  statusCheck("attendance_punches_direction_check", t.direction, PUNCH_DIRECTIONS),
  statusCheck("attendance_punches_source_check", t.source, PUNCH_SOURCES),
]).enableRLS();

/** Maps a time-clock device's user id to a system user (import). */
export const attendanceDeviceUsers = pgTable("attendance_device_users", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  deviceUserId:   varchar("device_user_id", { length: 64 }).notNull(),
  userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("attendance_device_users_org_device_unique").on(t.organizationId, t.deviceUserId),
  unique("attendance_device_users_org_user_unique").on(t.organizationId, t.userId),
]).enableRLS();

export const attendanceCorrections = pgTable("attendance_corrections", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  workDate:       date("work_date").notNull(),
  requestedIn:    timestamp("requested_in", { withTimezone: true }),
  requestedOut:   timestamp("requested_out", { withTimezone: true }),
  reason:         text("reason").notNull(),
  status:         varchar("status", { length: 10 }).notNull().default("pending"),
  reviewedBy:     uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt:     timestamp("reviewed_at", { withTimezone: true }),
  reviewNote:     text("review_note"),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("attendance_corrections_org_status_idx").on(t.organizationId, t.status, t.workDate),
  index("attendance_corrections_user_date_idx").on(t.userId, t.workDate),
  statusCheck("attendance_corrections_status_check", t.status, CORRECTION_STATUSES),
]).enableRLS();

export type AttendanceSettingsRow = typeof attendanceSettings.$inferSelect;
export type AttendancePunchRow = typeof attendancePunches.$inferSelect;
export type AttendanceCorrectionRow = typeof attendanceCorrections.$inferSelect;
