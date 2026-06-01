import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  numeric,
  date,
  pgEnum,
  unique,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { orgUnits } from "./organizations";
import { users } from "./users";

export const planPeriodTypeEnum = pgEnum("plan_period_type", [
  "yearly",
  "quarterly",
  "monthly",
]);

export const planStatusEnum = pgEnum("plan_status", [
  "draft",
  "active",
  "closed",
]);

export const planItemStatusEnum = pgEnum("plan_item_status", [
  "not_started",
  "in_progress",
  "done",
]);

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  orgUnitId: uuid("org_unit_id").references(() => orgUnits.id, {
    onDelete: "set null",
  }),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  periodType: planPeriodTypeEnum("period_type").notNull(),
  periodYear: integer("period_year").notNull(),
  periodQuarter: integer("period_quarter"),
  periodMonth: integer("period_month"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  status: planStatusEnum("status").notNull().default("draft"),
  usesWeighting: boolean("uses_weighting").notNull().default(false),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const planItems = pgTable("plan_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plans.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id"),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  baseline: text("baseline"),
  targetDescription: text("target_description"),
  targetValue: numeric("target_value", { precision: 15, scale: 4 }),
  unitOfMeasure: varchar("unit_of_measure", { length: 50 }),
  weight: numeric("weight", { precision: 5, scale: 2 }).notNull().default("0"),
  orderIndex: integer("order_index").notNull().default(0),
  status: planItemStatusEnum("status").notNull().default("not_started"),
  ownerId: uuid("owner_id").references(() => users.id, {
    onDelete: "set null",
  }),
  dueDate: date("due_date"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const planItemCollaborators = pgTable(
  "plan_item_collaborators",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planItemId: uuid("plan_item_id")
      .notNull()
      .references(() => planItems.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique().on(t.planItemId, t.userId)]
);
