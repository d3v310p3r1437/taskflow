import { index, pgTable, smallint, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { orgIsolation } from "./rls";
import { organizations } from "./organizations";
import { sessions, users } from "./users";

/**
 * PWA stage 3: one browser that agreed to receive push messages. Tied to the sign-in session, so
 * signing out, a password change or deactivation (they delete the session) also stops the messages.
 */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique("push_subscriptions_endpoint_unique"),
  p256dh: varchar("p256dh", { length: 200 }).notNull(),
  auth: varchar("auth", { length: 100 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("push_subscriptions_user_idx").on(t.userId),
  index("push_subscriptions_session_idx").on(t.sessionId),
]).enableRLS();

/** No row = everything on, quiet 22:00–07:00 (src/lib/push/rules.ts). Both hours NULL = no quiet time. */
export const pushPreferences = pgTable("push_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  muted: text("muted").array().notNull(),
  quietFrom: smallint("quiet_from"),
  quietTo: smallint("quiet_to"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]).enableRLS();
