import { statusCheck } from "./_status-check";
import { pgTable, uuid, varchar, boolean, timestamp, unique } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";
import { MODULE_KEYS } from "../../lib/modules/registry";

/**
 * RM-23: per-organization module switches. No row = the module is enabled.
 * Only rows with is_enabled=false change anything; written by a super-admin (organizations:modules).
 */
export const organizationModules = pgTable(
  "organization_modules",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    moduleKey:      varchar("module_key", { length: 40 }).notNull(),
    isEnabled:      boolean("is_enabled").notNull(),
    changedBy:      uuid("changed_by").references(() => users.id),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("organization_modules_org_key_unique").on(t.organizationId, t.moduleKey),
    statusCheck("organization_modules_module_key_check", t.moduleKey, MODULE_KEYS),
  ],
);

export type OrganizationModuleRow = typeof organizationModules.$inferSelect;
