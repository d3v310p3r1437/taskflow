import { pgTable, uuid, varchar, text, timestamp, boolean, date, integer, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { organizations, orgUnits, positions } from "./organizations";
import { orgIsolation, viaParent, USER_IN_ORG } from "./rls";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),

  // Domain fields — source of truth for display
  lastName: varchar("last_name", { length: 100 }).notNull().default(""),
  firstName: varchar("first_name", { length: 100 }).notNull().default(""),
  registerNo: varchar("register_no", { length: 20 }),
  // Гадаад иргэн бол register_no хоосон; баримт бичгийн дугаарыг энд хадгална
  isForeign: boolean("is_foreign").notNull().default(false),
  foreignDocumentNumber: varchar("foreign_document_number", { length: 50 }),
  // Төрсөн огноо/хүйс — Монгол бол register-ээс тодорхойлно, Гадаад бол гараар
  birthDate: date("birth_date"),
  gender: varchar("gender", { length: 10 }),
  phone: varchar("phone", { length: 20 }),
  avatarUrl: text("avatar_url"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),

  // Better-Auth required fields (kept for adapter compatibility)
  name: varchar("name", { length: 255 }).notNull().default(""),
  image: text("image"),

  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  passwordHash: text("password_hash"),
  isActive: boolean("is_active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  // D-26: per-user sign-in lockout (src/lib/auth/lockout.ts)
  failedLoginCount: integer("failed_login_count").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("users_org_idx").on(t.organizationId),
]);

export const userOrgUnits = pgTable("user_org_units", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  orgUnitId: uuid("org_unit_id")
    .notNull()
    .references(() => orgUnits.id, { onDelete: "cascade" }),
  positionId: uuid("position_id").references(() => positions.id, { onDelete: "set null" }),
  isPrimary: boolean("is_primary").notNull().default(false),
  isManager: boolean("is_manager").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [viaParent("user_org_units", "org_units", "org_unit_id", USER_IN_ORG("user_org_units")),
  index("user_org_units_user_idx").on(t.userId),
  index("user_org_units_unit_idx").on(t.orgUnitId),
  index("user_org_units_position_idx").on(t.positionId), // RM-21: headcount per position
]);

// ── Better-Auth tables ──────────────────────────────────────
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: varchar("ip_address", { length: 45 }),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [viaParent("sessions", "users", "user_id"),
  index("sessions_user_idx").on(t.userId),
]);

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: varchar("provider_id", { length: 50 }).notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  idToken: text("id_token"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [viaParent("accounts", "users", "user_id"),
  index("accounts_user_idx").on(t.userId),
]);

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Relations (required for Better-Auth experimental joins) ─
export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  sessions: many(sessions),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));
