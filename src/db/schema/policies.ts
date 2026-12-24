import { sql } from "drizzle-orm";
import {
  pgTable, uuid, varchar, text, timestamp, date, integer, boolean, index, unique, uniqueIndex, check,
} from "drizzle-orm/pg-core";
import { statusCheck } from "./_status-check";
import { organizations, orgUnits, positions } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

/** MP-18 policies and regulations. Never deleted: draft → active → archived. Rules: src/lib/policies/ack-state.ts. */
export const POLICY_STATUSES = ["draft", "active", "archived"] as const;
export type PolicyStatus = (typeof POLICY_STATUSES)[number];
export const POLICY_STATUS_LABELS: Record<PolicyStatus, string> = {
  draft:    "Ноорог",
  active:   "Мөрдөж буй",
  archived: "Архивласан",
};

export const POLICY_TARGET_TYPES = ["all", "unit", "position"] as const;
export type PolicyTargetType = (typeof POLICY_TARGET_TYPES)[number];

export const policies = pgTable("policies", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  title:          varchar("title", { length: 300 }).notNull(),
  code:           varchar("code", { length: 50 }),
  category:       varchar("category", { length: 100 }),
  status:         varchar("status", { length: 20 }).notNull().default("draft"),
  ackDays:        integer("ack_days").notNull().default(7),
  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  archivedAt:     timestamp("archived_at", { withTimezone: true }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("policies_org_status_idx").on(t.organizationId, t.status),
  uniqueIndex("policies_org_code_unique").on(t.organizationId, t.code).where(sql`${t.code} is not null`),
  check("policies_ack_days_check", sql`${t.ackDays} between 1 and 365`),
  statusCheck("policies_status_check", t.status, POLICY_STATUSES),
]).enableRLS();

/** A published version never changes; at most one unpublished draft per policy. */
export const policyVersions = pgTable("policy_versions", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  policyId:       uuid("policy_id").notNull().references(() => policies.id, { onDelete: "cascade" }),
  versionNo:      integer("version_no").notNull(),
  body:           text("body"),
  fileUrl:        text("file_url"),
  fileName:       varchar("file_name", { length: 255 }),
  changeNote:     text("change_note"),
  effectiveDate:  date("effective_date").notNull(),
  requiresAck:    boolean("requires_ack").notNull().default(true),
  publishedBy:    uuid("published_by").references(() => users.id, { onDelete: "set null" }),
  publishedAt:    timestamp("published_at", { withTimezone: true }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("policy_versions_policy_no_unique").on(t.policyId, t.versionNo),
  uniqueIndex("policy_versions_one_draft_unique").on(t.policyId).where(sql`${t.publishedAt} is null`),
  check("policy_versions_content_check", sql`${t.publishedAt} is null or ${t.body} is not null or ${t.fileUrl} is not null`),
]).enableRLS();

/** Dynamic audience: whoever is in the unit / position today. */
export const policyTargets = pgTable("policy_targets", {
  id:              uuid("id").primaryKey().defaultRandom(),
  organizationId:  uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  policyId:        uuid("policy_id").notNull().references(() => policies.id, { onDelete: "cascade" }),
  targetType:      varchar("target_type", { length: 20 }).notNull(),
  orgUnitId:       uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "cascade" }),
  positionId:      uuid("position_id").references(() => positions.id, { onDelete: "cascade" }),
  includeSubunits: boolean("include_subunits").notNull().default(true),
  createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("policy_targets_policy_idx").on(t.policyId),
  check("policy_targets_ref_check", sql`(${t.targetType} = 'all' and ${t.orgUnitId} is null and ${t.positionId} is null) or (${t.targetType} = 'unit' and ${t.orgUnitId} is not null and ${t.positionId} is null) or (${t.targetType} = 'position' and ${t.positionId} is not null and ${t.orgUnitId} is null)`),
  statusCheck("policy_targets_type_check", t.targetType, POLICY_TARGET_TYPES),
]).enableRLS();

/** Evidence: who acknowledged which version. Never withdrawn. */
export const policyAcks = pgTable("policy_acks", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  versionId:      uuid("version_id").notNull().references(() => policyVersions.id, { onDelete: "cascade" }),
  userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  ackedAt:        timestamp("acked_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("policy_acks_version_user_unique").on(t.versionId, t.userId),
  index("policy_acks_user_idx").on(t.userId),
]).enableRLS();
