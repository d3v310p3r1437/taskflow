import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, text, timestamp, date, index, check } from "drizzle-orm/pg-core";
import { statusCheck } from "./_status-check";
import { organizations } from "./organizations";
import { users } from "./users";
import { annualLeaveRequests } from "./annual-leave";
import { orgIsolation } from "./rls";

/**
 * RM-04 / Q-36: dated substitute ("орлогч"). While active (starts_on ≤ today ≤ ends_on, not revoked)
 * the delegate may take the delegator's task-giver and request-assignee actions; the work stays with
 * the delegator. `source = "leave"` rows are created when a leave request with a substitute is
 * approved and revoked when that leave is rejected / cancelled.
 */
export const DELEGATION_SOURCES = ["manual", "leave"] as const;
export type DelegationSource = (typeof DELEGATION_SOURCES)[number];

export const userDelegations = pgTable("user_delegations", {
  id:             uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  // Users are never hard-deleted (DB-004) — restrict keeps the history
  delegatorId:    uuid("delegator_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  delegateId:     uuid("delegate_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  startsOn:       date("starts_on").notNull(),
  endsOn:         date("ends_on").notNull(),
  source:         varchar("source", { length: 10 }).notNull().default("manual"),
  leaveRequestId: uuid("leave_request_id").references(() => annualLeaveRequests.id, { onDelete: "set null" }),
  note:           text("note"),
  createdBy:      uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt:      timestamp("revoked_at", { withTimezone: true }),
  revokedBy:      uuid("revoked_by").references(() => users.id, { onDelete: "restrict" }),
}, (t) => [orgIsolation(),
  index("user_delegations_delegate_idx").on(t.delegateId, t.startsOn),
  index("user_delegations_delegator_idx").on(t.delegatorId, t.startsOn),
  index("user_delegations_leave_idx").on(t.leaveRequestId),
  check("user_delegations_not_self", sql`${t.delegatorId} <> ${t.delegateId}`),
  check("user_delegations_dates", sql`${t.endsOn} >= ${t.startsOn}`),
  statusCheck("user_delegations_source_check", t.source, DELEGATION_SOURCES),
]).enableRLS();

export type UserDelegation = typeof userDelegations.$inferSelect;
