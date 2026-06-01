import {
  pgTable,
  uuid,
  text,
  timestamp,
  numeric,
  pgEnum,
  unique,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { planItems } from "./plans";
import { users } from "./users";

export const fulfillmentStatusEnum = pgEnum("fulfillment_status", [
  "draft",
  "submitted",
  "approved",
  "rejected",
]);

export const fulfillments = pgTable(
  "fulfillments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    planItemId: uuid("plan_item_id")
      .notNull()
      .references(() => planItems.id, { onDelete: "cascade" }),
    actualValue: numeric("actual_value", { precision: 15, scale: 4 }),
    percentage: numeric("percentage", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    note: text("note"),
    reportedBy: uuid("reported_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reportedAt: timestamp("reported_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    status: fulfillmentStatusEnum("status").notNull().default("draft"),
    approvedBy: uuid("approved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    rejectionNote: text("rejection_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique("fulfillments_plan_item_unique").on(t.planItemId)]
);
