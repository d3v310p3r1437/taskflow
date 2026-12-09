import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, text, timestamp, integer, numeric, date, index,
} from "drizzle-orm/pg-core";
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";

import { orgIsolation } from "./rls";
// ── OKR (зорилгын шатлал) ───────────────────────────────────────
// Байгууллага → нэгж → ажилтан зорилгын шатлал, гол үр дүн (KR), ахиц.
// Ил тод: бүх ажилтан бүх OKR харна. Ажилтан ЗӨВХӨН өөрийн (level=user) O засна;
// нэгж/байгууллагынхыг okr:manage. (Үе 2-т нэгжийн менежер :unit нэмнэ.)

// ── Constants ─────────────────────────────────────────────────
export const OKR_PERIOD_TYPE = ["quarter", "year"] as const;
export type OkrPeriodType = (typeof OKR_PERIOD_TYPE)[number];
export const OKR_PERIOD_TYPE_LABELS: Record<OkrPeriodType, string> = {
  quarter: "Улирал",
  year:    "Жил",
};

export const OKR_CYCLE_STATUS = ["draft", "active", "closed"] as const;
export type OkrCycleStatus = (typeof OKR_CYCLE_STATUS)[number];
export const OKR_CYCLE_STATUS_LABELS: Record<OkrCycleStatus, string> = {
  draft:  "Ноорог",
  active: "Идэвхтэй",
  closed: "Хаагдсан",
};

export const OKR_LEVEL = ["org", "unit", "user"] as const;
export type OkrLevel = (typeof OKR_LEVEL)[number];
export const OKR_LEVEL_LABELS: Record<OkrLevel, string> = {
  org:  "Байгууллага",
  unit: "Нэгж",
  user: "Ажилтан",
};
// Шатлалын түвшин — parent-ийн rank нь child-аас БАГА байх ёстой (org=0 хамгийн дээд).
export const OKR_LEVEL_RANK: Record<OkrLevel, number> = { org: 0, unit: 1, user: 2 };

export const OKR_OBJECTIVE_STATUS = ["active", "achieved", "cancelled"] as const;
export type OkrObjectiveStatus = (typeof OKR_OBJECTIVE_STATUS)[number];
export const OKR_OBJECTIVE_STATUS_LABELS: Record<OkrObjectiveStatus, string> = {
  active:    "Идэвхтэй",
  achieved:  "Биелсэн",
  cancelled: "Цуцлагдсан",
};

export const OKR_KR_UNIT = ["percent", "count", "currency", "binary"] as const;
export type OkrKrUnit = (typeof OKR_KR_UNIT)[number];
export const OKR_KR_UNIT_LABELS: Record<OkrKrUnit, string> = {
  percent:  "Хувь (%)",
  count:    "Тоо",
  currency: "Мөнгө (₮)",
  binary:   "Тийм/Үгүй",
};

// KR-ийн эх сурвалж — гар (checkin-ээр шинэчилнэ) эсвэл автомат (KPI метрикээс тооцоолно).
export const OKR_KR_SOURCE = ["manual", "auto"] as const;
export type OkrKrSource = (typeof OKR_KR_SOURCE)[number];
export const OKR_KR_SOURCE_LABELS: Record<OkrKrSource, string> = {
  manual: "Гар",
  auto:   "Автомат",
};

// ── okr_cycles — мөчлөг ────────────────────────────────────────
export const okrCycles = pgTable(
  "okr_cycles",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title:          varchar("title", { length: 255 }).notNull(),
    periodType:     varchar("period_type", { length: 10 }).notNull().default("quarter"),
    periodStart:    date("period_start").notNull(),
    periodEnd:      date("period_end").notNull(),
    status:         varchar("status", { length: 10 }).notNull().default("draft"),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("okr_cycles_org_status_idx").on(t.organizationId, t.status),
    statusCheck("okr_cycles_status_check", t.status, OKR_CYCLE_STATUS),
  ],
);

// ── okr_objectives — зорилго ───────────────────────────────────
export const okrObjectives = pgTable(
  "okr_objectives",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    cycleId:        uuid("cycle_id").notNull()
      .references(() => okrCycles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    level:          varchar("level", { length: 10 }).notNull(),
    // level=unit → owner_unit_id; level=user → owner_user_id; level=org → both null
    ownerUnitId:    uuid("owner_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
    ownerUserId:    uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    // Дээд зорилготой холбох (align) — сонголтоор. Self-ref (тодорхойлолтоор FK нэмэхгүй,
    // cascade нь cycle-ээр хийгдэнэ; удам мөшгих guard-ыг server баталгаажуулна).
    parentObjectiveId: uuid("parent_objective_id"),
    title:          varchar("title", { length: 500 }).notNull(),
    description:    text("description"),
    sortOrder:      integer("sort_order").notNull().default(0),
    status:         varchar("status", { length: 10 }).notNull().default("active"),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("okr_objectives_org_cycle_idx").on(t.organizationId, t.cycleId),
    index("okr_objectives_parent_idx").on(t.parentObjectiveId),
    statusCheck("okr_objectives_status_check", t.status, OKR_OBJECTIVE_STATUS),
  ],
);

// ── okr_key_results — гол үр дүн ───────────────────────────────
export const okrKeyResults = pgTable(
  "okr_key_results",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    objectiveId:    uuid("objective_id").notNull()
      .references(() => okrObjectives.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title:          varchar("title", { length: 500 }).notNull(),
    unit:           varchar("unit", { length: 10 }).notNull().default("percent"),
    // "manual" — currentValue-г checkin-ээр шинэчилнэ.
    // "auto"   — currentValue тооцоолж гаргана (autoMetric-ээс, мөчлөгийн хугацаанд); DB-д хадгалахгүй.
    source:         varchar("source", { length: 10 }).notNull().default("manual"),
    autoMetric:     varchar("auto_metric", { length: 50 }), // AutoMetric түлхүүр (source="auto" үед)
    startValue:     numeric("start_value").notNull().default("0"),
    targetValue:    numeric("target_value").notNull(),
    currentValue:   numeric("current_value").notNull().default("0"),
    sortOrder:      integer("sort_order").notNull().default(0),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("okr_key_results_objective_idx").on(t.objectiveId),
  ],
);

// ── okr_checkins — ахиц шинэчлэлтийн түүх ──────────────────────
export const okrCheckins = pgTable(
  "okr_checkins",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    keyResultId:    uuid("key_result_id").notNull()
      .references(() => okrKeyResults.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    value:          numeric("value").notNull(),
    note:           text("note"),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("okr_checkins_kr_idx").on(t.keyResultId),
  ],
);

// ── Inferred types ─────────────────────────────────────────────
export type OkrCycle        = typeof okrCycles.$inferSelect;
export type NewOkrCycle     = typeof okrCycles.$inferInsert;
export type OkrObjective    = typeof okrObjectives.$inferSelect;
export type NewOkrObjective = typeof okrObjectives.$inferInsert;
export type OkrKeyResult    = typeof okrKeyResults.$inferSelect;
export type NewOkrKeyResult = typeof okrKeyResults.$inferInsert;
export type OkrCheckin      = typeof okrCheckins.$inferSelect;
export type NewOkrCheckin   = typeof okrCheckins.$inferInsert;
