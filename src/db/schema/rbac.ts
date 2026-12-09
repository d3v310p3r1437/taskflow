import { pgTable, uuid, varchar, text, timestamp, boolean, unique, pgPolicy } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { APP_ORG, viaRole } from "./rls";
import { organizations } from "./organizations";
import { users } from "./users";

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  // nullable — system roles have no org
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [
  // System roles (organization_id NULL) are readable by every org; writes only within the org.
  pgPolicy("org_isolation_read", { as: "permissive", for: "select", using: sql`organization_id IS NULL OR organization_id = ${APP_ORG}` }),
  pgPolicy("org_isolation_write", {
    as: "permissive", for: "all",
    using: sql`organization_id = ${APP_ORG}`,
    withCheck: sql`organization_id = ${APP_ORG}`,
  }),
]).enableRLS();

export const permissions = pgTable("permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rolePermissions = pgTable("role_permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  roleId: uuid("role_id")
    .notNull()
    .references(() => roles.id, { onDelete: "cascade" }),
  permissionId: uuid("permission_id")
    .notNull()
    .references(() => permissions.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [...viaRole("role_permissions"), unique("role_permissions_role_perm_uq").on(t.roleId, t.permissionId)]);

export const userRoles = pgTable("user_roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  roleId: uuid("role_id")
    .notNull()
    .references(() => roles.id, { onDelete: "cascade" }),
  // org_unit_id dropped (Q-20): unit scope comes from ":unit" permission keys + user_org_units.
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("user_roles_user_role_uq").on(t.userId, t.roleId),
  // No organization_id column: the user must belong to the caller's org, and the role must be a
  // system role or one of that org's roles (Q-24 also enforced in the DB).
  pgPolicy("org_isolation", {
    as: "permissive", for: "all",
    using: sql`EXISTS (SELECT 1 FROM users u WHERE u.id = user_roles.user_id AND u.organization_id = ${APP_ORG})`,
    withCheck: sql`EXISTS (SELECT 1 FROM users u WHERE u.id = user_roles.user_id AND u.organization_id = ${APP_ORG})
      AND EXISTS (SELECT 1 FROM roles r WHERE r.id = user_roles.role_id AND (r.organization_id IS NULL OR r.organization_id = ${APP_ORG}))`,
  }),
]).enableRLS();
