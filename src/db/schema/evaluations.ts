import {
  pgTable,
  uuid,
  text,
  timestamp,
  numeric,
  pgEnum,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

export const evaluationTargetTypeEnum = pgEnum("evaluation_target_type", [
  "plan_item",
  "fulfillment",
  "plan",
  "task",
  "user",
]);

export const evaluationStatusEnum = pgEnum("evaluation_status", [
  "draft",
  "final",
]);

export const evaluationTypeEnum = pgEnum("evaluation_type", [
  "self",
  "manager",
]);

export const evaluations = pgTable(
  "evaluations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    targetType: evaluationTargetTypeEnum("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    evaluatorId: uuid("evaluator_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    evaluationType: evaluationTypeEnum("evaluation_type").notNull(),
    score: numeric("score", { precision: 8, scale: 2 }).notNull(),
    maxScore: numeric("max_score", { precision: 8, scale: 2 })
      .notNull()
      .default("10"),
    scorePercentage: numeric("score_percentage", { precision: 5, scale: 2 }).notNull(),
    comment: text("comment"),
    status: evaluationStatusEnum("status").notNull().default("draft"),
    evaluatedAt: timestamp("evaluated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("evaluations_target_type_unique").on(
      table.targetType,
      table.targetId,
      table.evaluationType
    ),
  ]
);
