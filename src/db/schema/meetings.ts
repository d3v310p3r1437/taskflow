import { statusCheck } from "./_status-check";
import { orgIsolation } from "./rls";
import {
  pgTable, uuid, varchar, text, date, timestamp, integer, uniqueIndex, boolean, foreignKey,
} from "drizzle-orm/pg-core";
import { organizations, positions } from "./organizations";
import { users } from "./users";

// ── Status / source constants ──────────────────────────────────

// Q-45: "approved" төлөв хасагдсан (хэзээ ч ашиглагдаагүй). approved_at багана 8-р үе шатанд устгагдана.
export const MEETING_ASSIGNMENT_TARGET_STATUS = [
  "assigned", "submitted", "evaluated",
] as const;
export type MeetingAssignmentTargetStatus =
  (typeof MEETING_ASSIGNMENT_TARGET_STATUS)[number];
export const MEETING_ASSIGNMENT_TARGET_STATUS_LABELS: Record<
  MeetingAssignmentTargetStatus,
  string
> = {
  assigned:  "Хуваарилагдсан",
  submitted: "Илгээсэн",
  evaluated: "Үнэлэгдсэн",
};

export const MEETING_ASSIGNMENT_SOURCE_TYPE = ["position", "user"] as const;
export type MeetingAssignmentSourceType =
  (typeof MEETING_ASSIGNMENT_SOURCE_TYPE)[number];

// ── meetings ───────────────────────────────────────────────────
// Mirrors migration 0012 — no structural changes, db:push-safe.
export const meetings = pgTable("meetings", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  title:          varchar("title", { length: 255 }).notNull(),
  meetingDate:    date("meeting_date").notNull(),
  meetingNo:      varchar("meeting_no", { length: 100 }),
  note:           text("note"),
  createdBy:      uuid("created_by").notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  // MEET-004 / Q-45: soft delete — үнэлэгдсэн оноотой хурлыг устгахгүй; бүх уншигч deleted_at IS NULL-ээр шүүнэ.
  deletedAt:      timestamp("deleted_at", { withTimezone: true }),
  deletedBy:      uuid("deleted_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── meeting_assignments ────────────────────────────────────────
export const meetingAssignments = pgTable("meeting_assignments", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  meetingId:      uuid("meeting_id").notNull()
    .references(() => meetings.id, { onDelete: "cascade" }),
  content:        text("content").notNull(),
  dueDate:        date("due_date"),
  createdBy:      uuid("created_by").notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  // MEET-004: soft delete (хурлын адил)
  deletedAt:      timestamp("deleted_at", { withTimezone: true }),
  deletedBy:      uuid("deleted_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── meeting_assignment_targets ─────────────────────────────────
// UNIQUE(assignmentId, assigneeUserId) — one person, one target per assignment.
// source_type + source_position_id: snapshot trail (position→user resolution).
export const meetingAssignmentTargets = pgTable(
  "meeting_assignment_targets",
  {
    id:               uuid("id").primaryKey().defaultRandom(),
    organizationId:   uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // FK declared below with a short name: the generated one is 66 chars, Postgres truncates it
    // to 63 and db:push then recreates it on every run (8.7d).
    assignmentId:     uuid("assignment_id").notNull(),
    assigneeUserId:   uuid("assignee_user_id").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    sourceType:       varchar("source_type", { length: 20 }).notNull(),
    sourcePositionId: uuid("source_position_id")
      .references(() => positions.id, { onDelete: "set null" }),
    status:           varchar("status", { length: 20 }).notNull().default("assigned"),
    fulfillmentText:  text("fulfillment_text"),
    submittedAt:      timestamp("submitted_at", { withTimezone: true }),
    approvedAt:       timestamp("approved_at", { withTimezone: true }), // Q-45: ашиглагдахгүй (8-р үе шатанд устгана)
    score:            integer("score"),
    evalNote:         text("eval_note"),
    evaluatedBy:      uuid("evaluated_by")
      .references(() => users.id, { onDelete: "set null" }),
    evaluatedAt:      timestamp("evaluated_at", { withTimezone: true }),
    // Assignee can delegate fulfillment writing to a specialist; they still own submit.
    delegatedToUserId: uuid("delegated_to_user_id")
      .references(() => users.id, { onDelete: "set null" }),
    // One re-edit slot per evaluation cycle: set true on evaluate, false on re-edit.
    editAllowed:      boolean("edit_allowed").notNull().default(false),
    createdAt:        timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:        timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), 
    uniqueIndex("mat_assignment_assignee_unique").on(t.assignmentId, t.assigneeUserId),
    foreignKey({ name: "mat_assignment_id_fk", columns: [t.assignmentId], foreignColumns: [meetingAssignments.id] })
      .onDelete("cascade"),
    statusCheck("meeting_assignment_targets_status_check", t.status, MEETING_ASSIGNMENT_TARGET_STATUS),
  ],
);

// ── Inferred types ─────────────────────────────────────────────
export type Meeting                    = typeof meetings.$inferSelect;
export type NewMeeting                 = typeof meetings.$inferInsert;
export type MeetingAssignment          = typeof meetingAssignments.$inferSelect;
export type NewMeetingAssignment       = typeof meetingAssignments.$inferInsert;
export type MeetingAssignmentTarget    = typeof meetingAssignmentTargets.$inferSelect;
export type NewMeetingAssignmentTarget = typeof meetingAssignmentTargets.$inferInsert;
