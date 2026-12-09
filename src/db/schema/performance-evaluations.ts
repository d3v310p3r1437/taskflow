import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, text, timestamp, integer, date, unique, jsonb, index,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { employeeProfiles } from "./employee-profiles";

import { orgIsolation } from "./rls";
export const PERF_EVAL_PERIOD_TYPE = ["month", "quarter", "half_year", "year", "custom"] as const;
export type PerfEvalPeriodType = (typeof PERF_EVAL_PERIOD_TYPE)[number];
export const PERF_EVAL_PERIOD_TYPE_LABELS: Record<PerfEvalPeriodType, string> = {
  month:     "Сар",
  quarter:   "Улирал",
  half_year: "Хагас жил",
  year:      "Жил",
  custom:    "Тодорхой хугацаа",
};

// "cancelled" (4.6 follow-up): an unfinished evaluation withdrawn with a reason (e.g. the employee left)
export const PERF_EVAL_STATUS = ["initiated", "self_evaluated", "completed", "cancelled"] as const;
export type PerfEvalStatus = (typeof PERF_EVAL_STATUS)[number];
export const PERF_EVAL_STATUS_LABELS: Record<PerfEvalStatus, string> = {
  initiated:      "Эхлүүлсэн",
  self_evaluated: "Өөрийгөө үнэлсэн",
  completed:      "Дууссан",
  cancelled:      "Цуцалсан",
};

export const performanceEvaluations = pgTable(
  "performance_evaluations",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    employeeId:     uuid("employee_id").notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    periodType:     varchar("period_type", { length: 20 }).notNull(),
    periodStart:    date("period_start").notNull(),
    periodEnd:      date("period_end").notNull(),
    status:         varchar("status", { length: 20 }).notNull().default("initiated"),
    // Үе 2-т нэмэгдэх талбарууд — schema-д бэлдэж байна
    selfScore:       integer("self_score"),
    selfComment:     text("self_comment"),
    selfEvaluatedAt: timestamp("self_evaluated_at", { withTimezone: true }),
    finalScore:      integer("final_score"),
    finalComment:    text("final_comment"),
    evaluatedBy:     uuid("evaluated_by")
      .references(() => users.id, { onDelete: "set null" }),
    evaluatedAt:     timestamp("evaluated_at", { withTimezone: true }),
    // EVAL-006: references (KPI/meeting/OKR/…) frozen at finalize; a completed evaluation shows these.
    referenceSnapshot:   jsonb("reference_snapshot"),
    referenceSnapshotAt: timestamp("reference_snapshot_at", { withTimezone: true }),
    initiatedBy:     uuid("initiated_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    // Нэг ажилтан нэг хугацаанд нэг л үнэлгээтэй байна
    unique("uq_perf_eval").on(t.organizationId, t.employeeId, t.periodStart, t.periodEnd),
    index("performance_evaluations_employee_idx").on(t.employeeId),
    statusCheck("performance_evaluations_status_check", t.status, PERF_EVAL_STATUS),
  ],
);

export type PerformanceEvaluation    = typeof performanceEvaluations.$inferSelect;
export type NewPerformanceEvaluation = typeof performanceEvaluations.$inferInsert;
