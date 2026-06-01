import {
  pgTable,
  uuid,
  text,
  numeric,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";

export const evaluationCriteriaKeyEnum = pgEnum("evaluation_criteria_key", [
  "plan_fulfillment",
  "director_tasks",
]);

export const gradeLetter = pgEnum("grade_letter", ["A", "B", "C", "D", "F"]);

export const evaluationCriteria = pgTable(
  "evaluation_criteria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: evaluationCriteriaKeyEnum("key").notNull(),
    label: text("label").notNull(),
    weight: numeric("weight", { precision: 5, scale: 2 }).notNull().default("0"),
    orderIndex: integer("order_index").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("eval_criteria_org_key_unique").on(table.organizationId, table.key),
  ]
);

export const gradeScale = pgTable(
  "grade_scale",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    grade: gradeLetter("grade").notNull(),
    minScore: numeric("min_score", { precision: 5, scale: 2 }).notNull(),
    maxScore: numeric("max_score", { precision: 5, scale: 2 }).notNull(),
    label: text("label"),
    orderIndex: integer("order_index").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("grade_scale_org_grade_unique").on(table.organizationId, table.grade),
  ]
);
