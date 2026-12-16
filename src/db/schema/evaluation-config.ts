import { statusCheck } from "./_status-check";
import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, numeric, integer, timestamp, unique, check } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { orgIsolation } from "./rls";

/**
 * RM-01b: per-organization weights of the composite performance score and the A–F grade scale.
 * No rows = the code defaults (DEFAULT_CRITERIA / DEFAULT_GRADES in src/lib/evaluations/composite.ts).
 */
export const EVAL_CRITERIA_KEYS = ["plan_fulfillment", "meeting_assignments"] as const;
export type EvalCriteriaKey = (typeof EVAL_CRITERIA_KEYS)[number];
export const EVAL_CRITERIA_LABELS: Record<EvalCriteriaKey, string> = {
  plan_fulfillment:    "Төлөвлөгөөний биелэлт",
  meeting_assignments: "Хурлын үүрэг (захирлын даалгавар)",
};

export const GRADE_LETTERS = ["A", "B", "C", "D", "F"] as const;
export type GradeLetter = (typeof GRADE_LETTERS)[number];

export const evaluationCriteria = pgTable(
  "evaluation_criteria",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    key:            varchar("key", { length: 30 }).notNull(),
    weight:         numeric("weight", { precision: 5, scale: 2 }).notNull(),
    orderIndex:     integer("order_index").notNull().default(0),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("evaluation_criteria_org_key_unique").on(t.organizationId, t.key),
    check("evaluation_criteria_weight_range", sql`${t.weight} >= 0 AND ${t.weight} <= 100`),
    statusCheck("evaluation_criteria_key_check", t.key, EVAL_CRITERIA_KEYS),
  ],
);

export const gradeScale = pgTable(
  "grade_scale",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    grade:          varchar("grade", { length: 1 }).notNull(),
    minScore:       integer("min_score").notNull(),
    maxScore:       integer("max_score").notNull(),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("grade_scale_org_grade_unique").on(t.organizationId, t.grade),
    check("grade_scale_range", sql`${t.minScore} >= 0 AND ${t.maxScore} <= 100 AND ${t.minScore} <= ${t.maxScore}`),
    statusCheck("grade_scale_grade_check", t.grade, GRADE_LETTERS),
  ],
);

export type EvaluationCriterion = typeof evaluationCriteria.$inferSelect;
export type GradeScaleRow = typeof gradeScale.$inferSelect;
