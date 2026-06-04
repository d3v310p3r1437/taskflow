import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  boolean,
  date,
  pgEnum,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { orgUnits } from "./organizations";
import { users } from "./users";
import { planItems } from "./plans";
import { meetings } from "./meetings";

export const taskPriorityEnum = pgEnum("task_priority", [
  "low",
  "medium",
  "high",
  "urgent",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "todo",
  "in_progress",
  "review",
  "done",
  "cancelled",
]);

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  orgUnitId: uuid("org_unit_id").references(() => orgUnits.id, {
    onDelete: "set null",
  }),
  planItemId: uuid("plan_item_id").references(() => planItems.id, {
    onDelete: "set null",
  }),
  parentTaskId: uuid("parent_task_id").references((): AnyPgColumn => tasks.id, {
    onDelete: "set null",
  }),
  meetingId: uuid("meeting_id").references(() => meetings.id, {
    onDelete: "set null",
  }),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  assignedTo: uuid("assigned_to")
    .references(() => users.id, { onDelete: "restrict" }),
  assignedBy: uuid("assigned_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  priority: taskPriorityEnum("priority").notNull().default("medium"),
  status: taskStatusEnum("status").notNull().default("todo"),
  dueDate: date("due_date"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  progressPercent: integer("progress_percent").notNull().default(0),
  awaitingEvaluation: boolean("awaiting_evaluation").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const taskProgress = pgTable("task_progress", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  reportedBy: uuid("reported_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  progressPercent: integer("progress_percent").notNull(),
  note: text("note"),
  reportedAt: timestamp("reported_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
