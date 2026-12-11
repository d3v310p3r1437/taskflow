import { statusCheck } from "./_status-check";
import { sql } from "drizzle-orm";
import {
  pgTable, uuid, varchar, text, timestamp, integer, numeric, date, boolean, index, unique, check,
  foreignKey, uniqueIndex,
} from "drizzle-orm/pg-core";
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

// ── Төлөвлөгөө (RM-01a) ──────────────────────────────────────────
// Байгууллага эсвэл нэгжийн төлөвлөгөө → зорилтууд (шатлалтай) → биелэлтийн тайлан.
// Хариуцагч / хамтрагч биелэлтээ илгээнэ, plan:manage(:unit) батална. Хатуу устгалгүй:
// төлөвлөгөө draft → active → closed. Батлагдсан биелэлт RM-01b-ийн нэгдсэн оноонд (70%) орно.

export const PLAN_PERIOD_TYPE = ["yearly", "quarterly", "monthly"] as const;
export type PlanPeriodType = (typeof PLAN_PERIOD_TYPE)[number];
export const PLAN_PERIOD_TYPE_LABELS: Record<PlanPeriodType, string> = {
  yearly:    "Жил",
  quarterly: "Улирал",
  monthly:   "Сар",
};

export const PLAN_STATUS = ["draft", "active", "closed"] as const;
export type PlanStatus = (typeof PLAN_STATUS)[number];
export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  draft:  "Ноорог",
  active: "Идэвхтэй",
  closed: "Хаагдсан",
};

export const PLAN_ITEM_STATUS = ["not_started", "in_progress", "done"] as const;
export type PlanItemStatus = (typeof PLAN_ITEM_STATUS)[number];
export const PLAN_ITEM_STATUS_LABELS: Record<PlanItemStatus, string> = {
  not_started: "Эхлээгүй",
  in_progress: "Хийгдэж байна",
  done:        "Биелсэн",
};

export const FULFILLMENT_STATUS = ["draft", "submitted", "approved", "rejected"] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUS)[number];
export const FULFILLMENT_STATUS_LABELS: Record<FulfillmentStatus, string> = {
  draft:     "Ноорог",
  submitted: "Хянагдаж байна",
  approved:  "Батлагдсан",
  rejected:  "Буцаагдсан",
};

// ── plans ─────────────────────────────────────────────────────────
export const plans = pgTable(
  "plans",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // null → байгууллагын төлөвлөгөө
    orgUnitId:      uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "restrict" }),
    title:          varchar("title", { length: 255 }).notNull(),
    description:    text("description"),
    periodType:     varchar("period_type", { length: 10 }).notNull(),
    periodYear:     integer("period_year").notNull(),
    periodQuarter:  integer("period_quarter"),
    periodMonth:    integer("period_month"),
    startDate:      date("start_date").notNull(),
    endDate:        date("end_date").notNull(),
    status:         varchar("status", { length: 10 }).notNull().default("draft"),
    usesWeighting:  boolean("uses_weighting").notNull().default(false),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("plans_org_status_idx").on(t.organizationId, t.status),
    index("plans_unit_idx").on(t.orgUnitId),
    statusCheck("plans_status_check", t.status, PLAN_STATUS),
    statusCheck("plans_period_type_check", t.periodType, PLAN_PERIOD_TYPE),
    check("plans_dates", sql`${t.endDate} >= ${t.startDate}`),
  ],
);

// ── plan_items — зорилтууд ───────────────────────────────────────
export const planItems = pgTable(
  "plan_items",
  {
    id:                uuid("id").primaryKey().defaultRandom(),
    organizationId:    uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    planId:            uuid("plan_id").notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    parentId:          uuid("parent_id"),
    title:             varchar("title", { length: 500 }).notNull(),
    description:       text("description"),
    baseline:          text("baseline"),
    targetDescription: text("target_description"),
    targetValue:       numeric("target_value", { precision: 14, scale: 2 }),
    unitOfMeasure:     varchar("unit_of_measure", { length: 50 }),
    weight:            numeric("weight", { precision: 5, scale: 2 }).notNull().default("0"),
    orderIndex:        integer("order_index").notNull().default(0),
    status:            varchar("status", { length: 15 }).notNull().default("not_started"),
    ownerId:           uuid("owner_id").references(() => users.id, { onDelete: "restrict" }),
    dueDate:           date("due_date"),
    createdAt:         timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:         timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    foreignKey({ columns: [t.parentId], foreignColumns: [t.id], name: "plan_items_parent_id_fk" }).onDelete("cascade"),
    index("plan_items_plan_idx").on(t.planId),
    index("plan_items_owner_idx").on(t.ownerId),
    index("plan_items_parent_idx").on(t.parentId),
    statusCheck("plan_items_status_check", t.status, PLAN_ITEM_STATUS),
    check("plan_items_weight_range", sql`${t.weight} >= 0 AND ${t.weight} <= 100`),
    check("plan_items_target_positive", sql`${t.targetValue} IS NULL OR ${t.targetValue} > 0`),
  ],
);

// ── plan_item_collaborators — хамтрагчид ────────────────────────
export const planItemCollaborators = pgTable(
  "plan_item_collaborators",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    planItemId:     uuid("plan_item_id").notNull()
      .references(() => planItems.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("plan_item_collaborators_item_user").on(t.planItemId, t.userId),
    index("plan_item_collaborators_user_idx").on(t.userId),
  ],
);

// ── fulfillments — биелэлтийн тайлан ────────────────────────────
export const fulfillments = pgTable(
  "fulfillments",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    planItemId:     uuid("plan_item_id").notNull()
      .references(() => planItems.id, { onDelete: "cascade" }),
    actualValue:    numeric("actual_value", { precision: 14, scale: 2 }),
    percentage:     numeric("percentage", { precision: 5, scale: 2 }).notNull(),
    note:           text("note"),
    status:         varchar("status", { length: 10 }).notNull().default("draft"),
    reportedBy:     uuid("reported_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reportedAt:     timestamp("reported_at", { withTimezone: true }),
    reviewedBy:     uuid("reviewed_by").references(() => users.id, { onDelete: "restrict" }),
    reviewedAt:     timestamp("reviewed_at", { withTimezone: true }),
    reviewNote:     text("review_note"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("fulfillments_item_status_idx").on(t.planItemId, t.status),
    index("fulfillments_org_status_idx").on(t.organizationId, t.status),
    // One open report (draft / submitted) per item at a time
    uniqueIndex("fulfillments_one_open_per_item").on(t.planItemId).where(sql`${t.status} IN ('draft', 'submitted')`),
    statusCheck("fulfillments_status_check", t.status, FULFILLMENT_STATUS),
    check("fulfillments_percentage_range", sql`${t.percentage} >= 0 AND ${t.percentage} <= 200`),
  ],
);

export type Plan = typeof plans.$inferSelect;
export type PlanItem = typeof planItems.$inferSelect;
export type Fulfillment = typeof fulfillments.$inferSelect;
