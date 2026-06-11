import { pgTable, uuid, varchar, text, timestamp, integer } from "drizzle-orm/pg-core";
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
  "created", "started", "submitted", "returned", "closed", "cancelled", "comment",
] as const;
export type TaskActionType = (typeof TASK_ACTION_TYPE)[number];

export const tasks = pgTable("tasks", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  batchId:        uuid("batch_id").notNull(),
  title:          text("title").notNull(),
  description:    text("description"),
  dueDate:        timestamp("due_date", { withTimezone: true }),
  priority:       varchar("priority", { length: 20 }).notNull().default("normal"),
  status:         varchar("status", { length: 20 }).notNull().default("new"),
  assignedBy:     uuid("assigned_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  assignedTo:     uuid("assigned_to").notNull().references(() => users.id, { onDelete: "cascade" }),
  orgUnitId:      uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
  attachmentUrl:  text("attachment_url"),
  starRating:     integer("star_rating"),
  closedAt:       timestamp("closed_at", { withTimezone: true }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const taskActions = pgTable("task_actions", {
  id:            uuid("id").primaryKey().defaultRandom(),
  taskId:        uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  actorId:       uuid("actor_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  actionType:    varchar("action_type", { length: 20 }).notNull(),
  note:          text("note"),
  attachmentUrl: text("attachment_url"),
  createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
