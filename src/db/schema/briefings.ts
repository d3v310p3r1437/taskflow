import {
  pgTable, uuid, text, timestamp, integer, date, unique,
} from "drizzle-orm/pg-core";
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

export const orgVision = pgTable("org_vision", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .unique()
    .references(() => organizations.id, { onDelete: "cascade" }),
  visionContent:  text("vision_content"),
  missionContent: text("mission_content"),
  updatedBy:      uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  version:        integer("version").notNull().default(1),
}, () => [orgIsolation()]);

export const safetyBriefings = pgTable("safety_briefings", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  orgUnitId:      uuid("org_unit_id")
    .notNull()
    .unique()
    .references(() => orgUnits.id, { onDelete: "cascade" }),
  content:        text("content"),
  updatedBy:      uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  version:        integer("version").notNull().default(1),
}, () => [orgIsolation()]);

export const briefingAcknowledgments = pgTable(
  "briefing_acknowledgments",
  {
    id:              uuid("id").primaryKey().defaultRandom(),
    organizationId:  uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:          uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orgUnitId:       uuid("org_unit_id")
      .references(() => orgUnits.id, { onDelete: "set null" }),
    ackDate:         date("ack_date").notNull(),
    visionVersion:   integer("vision_version"),
    briefingVersion: integer("briefing_version"),
    createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), unique("briefing_ack_user_date").on(t.userId, t.ackDate)],
);
