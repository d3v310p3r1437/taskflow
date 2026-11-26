import { pgTable, uuid, varchar, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { orgIsolation } from "./rls";
import { organizations } from "./organizations";
import { users } from "./users";
import { employeeProfiles } from "./employee-profiles";

export const employeeChangeRequests = pgTable("employee_change_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => employeeProfiles.id, { onDelete: "cascade" }),
  requestedBy: uuid("requested_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  entityType: varchar("entity_type", { length: 50 }).notNull().default("profile"),
  action: varchar("action", { length: 20 }).notNull().default("update"),
  targetId: uuid("target_id"),
  payload: jsonb("payload").notNull().$type<Record<string, string | null>>(),
  oldPayload: jsonb("old_payload").notNull().$type<Record<string, string | null>>(),
  // pending | approved | rejected | superseded | cancelled
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("employee_change_requests_org_status_idx").on(t.organizationId, t.status),
]);

export type EmployeeChangeRequest    = typeof employeeChangeRequests.$inferSelect;
export type NewEmployeeChangeRequest = typeof employeeChangeRequests.$inferInsert;
