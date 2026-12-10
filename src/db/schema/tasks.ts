import { statusCheck } from "./_status-check";
import { orgIsolation, viaParent } from "./rls";
import { pgTable, uuid, varchar, text, timestamp, integer, boolean, index } from "drizzle-orm/pg-core";
// title is text (not varchar) — stores the full task body typed in one textarea
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";

export const TASK_PRIORITY = ["normal", "urgent", "very_urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITY)[number];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  normal:     "Энгийн",
  urgent:     "Яаралтай",
  very_urgent: "Маш яаралтай",
};

export const TASK_STATUS = [
  "new", "in_progress", "submitted", "returned", "closed", "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUS)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  new:        "Шинэ",
  in_progress: "Хийгдэж байна",
  submitted:  "Илгээсэн",
  returned:   "Буцаасан",
  closed:     "Хаасан",
  cancelled:  "Цуцлагдсан",
};

export const TASK_ACTION_TYPE = [
  "created", "started", "submitted", "returned", "closed", "cancelled", "comment", "reopened",
  "reassigned", // RM-04: assignee changed (note = reason)
] as const;
export type TaskActionType = (typeof TASK_ACTION_TYPE)[number];

// DB-003 (8.7d): user FKs are restrict — users are never hard-deleted (is_active); a manual
// DELETE must not wipe the task history they authored or received.
export const tasks = pgTable("tasks", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  batchId:        uuid("batch_id").notNull(),
  title:          text("title").notNull(),
  description:    text("description"),
  dueDate:        timestamp("due_date", { withTimezone: true }),
  priority:       varchar("priority", { length: 20 }).notNull().default("normal"),
  status:         varchar("status", { length: 20 }).notNull().default("new"),
  assignedBy:     uuid("assigned_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  assignedTo:     uuid("assigned_to").notNull().references(() => users.id, { onDelete: "restrict" }),
  orgUnitId:      uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
  attachmentUrl:   text("attachment_url"),
  starRating:      integer("star_rating"),
  closedAt:        timestamp("closed_at", { withTimezone: true }),
  dueWarningSent:  boolean("due_warning_sent").notNull().default(false),
  createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(), 
  index("tasks_assignee_status_idx").on(t.assignedTo, t.status),
  // RM-17: paged lists — «Өгсөн» (by assigner, newest first) and «Нэгжийн» (org + status + deadline)
  index("tasks_assigned_by_created_idx").on(t.assignedBy, t.createdAt),
  index("tasks_org_status_due_idx").on(t.organizationId, t.status, t.dueDate),
  index("tasks_org_unit_idx").on(t.organizationId, t.orgUnitId),
  statusCheck("tasks_status_check", t.status, TASK_STATUS),
]);

export const EXTENSION_REQUEST_STATUS = ["pending", "approved", "rejected"] as const;
export type ExtensionRequestStatus = (typeof EXTENSION_REQUEST_STATUS)[number];

export const taskExtensionRequests = pgTable("task_extension_requests", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  taskId:         uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  requestedBy:    uuid("requested_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  newDueDate:     timestamp("new_due_date", { withTimezone: true }).notNull(),
  reason:         text("reason").notNull(),
  status:         varchar("status", { length: 20 }).notNull().default("pending"),
  reviewedBy:     uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt:     timestamp("reviewed_at", { withTimezone: true }),
  reviewNote:     text("review_note"),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(), 
  statusCheck("task_extension_requests_status_check", t.status, EXTENSION_REQUEST_STATUS),
]);

export const taskActions = pgTable("task_actions", {
  id:            uuid("id").primaryKey().defaultRandom(),
  taskId:        uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  actorId:       uuid("actor_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  actionType:    varchar("action_type", { length: 20 }).notNull(),
  note:          text("note"),
  attachmentUrl: text("attachment_url"),
  // RM-04: set when a substitute acted for this user (the task giver); actorId is the substitute
  onBehalfOf:    uuid("on_behalf_of").references(() => users.id, { onDelete: "restrict" }),
  createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [viaParent("task_actions", "tasks", "task_id")]);
