import {
  pgTable, uuid, varchar, text, timestamp, integer, boolean, numeric, date, unique, index,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

import { orgIsolation } from "./rls";
// ── Constants ─────────────────────────────────────────────────
export const KPI_SOURCE = ["auto", "manual"] as const;
export type KpiSource = (typeof KPI_SOURCE)[number];

export const KPI_UNIT = ["percent", "count"] as const;
export type KpiUnit = (typeof KPI_UNIT)[number];

export const KPI_SCOPE_TYPE = ["position", "user", "all"] as const;
export type KpiScopeType = (typeof KPI_SCOPE_TYPE)[number];

// Зэрэглэл — биелэлт %-с хамаарна
export const KPI_GRADE = ["green", "amber", "red"] as const;
export type KpiGrade = (typeof KPI_GRADE)[number];

// ── KPI тодорхойлолт ──────────────────────────────────────────
// source="auto"  → auto_metric-ээс автомат тооцоо (одоогийн лавлагаа дахин ашиглана)
// source="manual"→ kpi_values-аас гараар оруулсан утга
export const kpiDefinitions = pgTable(
  "kpi_definitions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name:           varchar("name", { length: 255 }).notNull(),
    description:    text("description"),
    source:         varchar("source", { length: 10 }).notNull().default("auto"),
    // Зөвхөн source="auto" үед. metrics registry-ийн түлхүүр (task_completion, meeting_score, …)
    autoMetric:     varchar("auto_metric", { length: 40 }),
    unit:           varchar("unit", { length: 10 }).notNull().default("percent"),
    targetValue:    numeric("target_value").notNull(),
    weight:         integer("weight").notNull().default(0),
    scopeType:      varchar("scope_type", { length: 10 }).notNull().default("all"),
    // scope_type="position" → positions.id; "user" → users.id; "all" → null
    scopeId:        uuid("scope_id"),
    isActive:       boolean("is_active").notNull().default(true),
    sortOrder:      integer("sort_order").notNull().default(0),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  }, () => [orgIsolation()],
);

// ── KPI гараар оруулсан утга (manual, эсвэл snapshot) ──────────
export const kpiValues = pgTable(
  "kpi_values",
  {
    id:               uuid("id").primaryKey().defaultRandom(),
    kpiDefinitionId:  uuid("kpi_definition_id").notNull()
      .references(() => kpiDefinitions.id, { onDelete: "cascade" }),
    organizationId:   uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:           uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    periodStart:      date("period_start").notNull(),
    periodEnd:        date("period_end").notNull(),
    actualValue:      numeric("actual_value").notNull(),
    note:             text("note"),
    enteredBy:        uuid("entered_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:        timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("uq_kpi_value").on(t.kpiDefinitionId, t.userId, t.periodStart, t.periodEnd),
    index("kpi_values_user_idx").on(t.userId),
  ],
);

export type KpiDefinition    = typeof kpiDefinitions.$inferSelect;
export type NewKpiDefinition = typeof kpiDefinitions.$inferInsert;
export type KpiValue         = typeof kpiValues.$inferSelect;
export type NewKpiValue      = typeof kpiValues.$inferInsert;
