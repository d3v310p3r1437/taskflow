import { pgTable, uuid, varchar, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  actorUserId: uuid("actor_user_id")
    .references(() => users.id, { onDelete: "set null" }),
  actorName: varchar("actor_name", { length: 255 }),
  action: varchar("action", { length: 100 }).notNull(),
  targetType: varchar("target_type", { length: 100 }),
  targetId: text("target_id"),
  targetLabel: text("target_label"),
  summary: text("summary"),
  metadata: jsonb("metadata"),
  result: varchar("result", { length: 20 }).notNull().default("success"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("audit_logs_org_created_idx").on(t.organizationId, t.createdAt),
  orgIsolation(),
    index("audit_logs_actor_idx").on(t.actorUserId),
  ]).enableRLS();
