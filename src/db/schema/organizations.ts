import { pgTable, uuid, varchar, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { orgIsolation, ownOrganization } from "./rls";

// ── Org category constants ────────────────────────────────────
export const ORG_CATEGORIES = [
  "tut", "tz", "tt", "tu",
  "huviin", "tob", "tbb", "ols", "busad",
] as const;
export type OrgCategory = (typeof ORG_CATEGORIES)[number];
export const ORG_CATEGORY_LABELS: Record<OrgCategory, string> = {
  tut:    "ТУТ — Төрийн улс төрийн",
  tz:     "ТЗ — Төрийн захиргааны",
  tt:     "ТТ — Төрийн тусгай",
  tu:     "ТҮ — Төрийн үйлчилгээний",
  huviin: "Хувийн байгуулага",
  tob:    "Төрийн өмчит байгуулага (ТӨБ)",
  tbb:    "Төрийн бус байгуулага (ТББ)",
  ols:    "Олон улсын байгуулага",
  busad:  "Бусад",
};
export const GOVERNMENT_ORG_CATEGORIES: ReadonlySet<string> = new Set(["tut", "tz", "tt", "tu"]);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 100 }).notNull().unique(),
  registerNo: varchar("register_no", { length: 50 }),
  logoUrl: text("logo_url"),
  brandColor: varchar("brand_color", { length: 7 }),
  category: varchar("category", { length: 10 }),
  isActive: boolean("is_active").notNull().default(true),
  // Q-41: minimum months between two annual leaves (organization setting); 0 = off (default)
  leaveMinGapMonths: integer("leave_min_gap_months").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [ownOrganization()]);

/**
 * Per-organization unit type definitions.
 * Organizations define their own types (Газ, Хэлтэс, Алба…) instead of using a fixed enum.
 * icon stores a Lucide icon name string; UI maps it to the component.
 */
export const unitTypes = pgTable("unit_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  icon: varchar("icon", { length: 50 }),
  orderIndex: integer("order_index").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

export const orgUnits = pgTable("org_units", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  unitTypeId: uuid("unit_type_id")
    .references(() => unitTypes.id, { onDelete: "set null" }),
  parentId: uuid("parent_id"),
  name: varchar("name", { length: 255 }).notNull(),
  code: varchar("code", { length: 50 }),
  orderIndex: integer("order_index").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

export const positions = pgTable("positions", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  orgUnitId: uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  positionType: varchar("position_type", { length: 5 }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);
