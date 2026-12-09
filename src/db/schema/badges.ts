import {
  pgTable, uuid, varchar, text, integer, boolean, numeric, timestamp, index, unique,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

// ── Цол (Badges) ───────────────────────────────────────────────
// Ажилтны амжилтыг цолоор хүлээн зөвшөөрөх. Leaderboard БАЙХГҮЙ, эерэг,
// tier БУУРАХГҮЙ, үнэлгээ/цалинтай холбоогүй. Бүх нэр/босго админ засна.
//
// ⚠️ key vs name:
//   key  — код метрик холбох ТОГТМОЛ түлхүүр (жишээ "tenure"). ЗАСАГДАХГҮЙ.
//   name — харагдах нэр (жишээ "Тууштай зүтгэл"). Админ засна.

// metric_source: "auto" (кодын метрикээс тооцно) | "manual" (гараар олгоно)
export const BADGE_METRIC_SOURCES = ["auto", "manual"] as const;
export type BadgeMetricSource = (typeof BADGE_METRIC_SOURCES)[number];

// tier түвшний өнгө токен (globals.css: --badge-bronze/silver/gold/diamond)
export const BADGE_TIER_COLORS = [
  "var(--badge-bronze)",
  "var(--badge-silver)",
  "var(--badge-gold)",
  "var(--badge-diamond)",
] as const;

// ── badge_definitions ─────────────────────────────────────────
export const badgeDefinitions = pgTable(
  "badge_definitions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // ТОГТМОЛ түлхүүр — метрик мапладаг, засагдахгүй
    key:            varchar("key", { length: 50 }).notNull(),
    // Харагдах нэр — админ засна
    name:           varchar("name", { length: 100 }).notNull(),
    description:    text("description"),
    icon:           varchar("icon", { length: 50 }),
    metricSource:   varchar("metric_source", { length: 10 }).notNull().default("auto"),
    // auto бол метрикийн key (metrics.ts), manual бол null
    autoMetric:     varchar("auto_metric", { length: 50 }),
    isActive:       boolean("is_active").notNull().default(true),
    sortOrder:      integer("sort_order").notNull().default(0),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    // key нь org дотор давхардахгүй — idempotent seed-д зайлшгүй
    unique("badge_definitions_org_key_uq").on(t.organizationId, t.key),
    index("badge_definitions_org_sort_idx").on(t.organizationId, t.sortOrder),
  ],
);

// ── badge_tiers ───────────────────────────────────────────────
export const badgeTiers = pgTable(
  "badge_tiers",
  {
    id:                 uuid("id").primaryKey().defaultRandom(),
    badgeDefinitionId:  uuid("badge_definition_id").notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    organizationId:     uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    tierLevel:          integer("tier_level").notNull(), // 1–4
    name:               varchar("name", { length: 100 }).notNull(), // цол бүрд өөр (админ засна)
    color:              varchar("color", { length: 40 }).notNull(),  // өнгө токен (CSS var)
    // tier ЧИМЭГЛЭЛ icon (lucide нэр эсвэл эможи). Хоосон бол чимэглэлгүй.
    icon:               varchar("icon", { length: 50 }),
    thresholdValue:     numeric("threshold_value").notNull(),        // босго (админ засна)
    createdAt:          timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:          timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("badge_tiers_def_level_uq").on(t.badgeDefinitionId, t.tierLevel),
    index("badge_tiers_def_idx").on(t.badgeDefinitionId),
  ],
);

// ── employee_badges — ажилтны одоогийн цол (нэг цол нэг мөр) ────
export const employeeBadges = pgTable(
  "employee_badges",
  {
    id:                uuid("id").primaryKey().defaultRandom(),
    organizationId:    uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:            uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeDefinitionId: uuid("badge_definition_id").notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    tierLevel:         integer("tier_level").notNull(), // авсан хамгийн өндөр tier (буурахгүй)
    currentValue:      numeric("current_value").notNull().default("0"), // хамгийн сүүлд тооцсон утга
    awardedAt:         timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
    isHidden:          boolean("is_hidden").notNull().default(false),
    updatedAt:         timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("employee_badges_user_badge_uq").on(t.userId, t.badgeDefinitionId),
    index("employee_badges_org_user_idx").on(t.organizationId, t.userId),
  ],
);

// ── badge_history — tier бүрийг анх авсан огноо (буцаж устахгүй) ─
export const badgeHistory = pgTable(
  "badge_history",
  {
    id:                uuid("id").primaryKey().defaultRandom(),
    organizationId:    uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:            uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeDefinitionId: uuid("badge_definition_id").notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    tierLevel:         integer("tier_level").notNull(),
    awardedAt:         timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
    // Feed-д зарласан огноо. NULL = хараахан зараагүй (шинэ tier).
    // ⚠️ DEFAULT БАЙХГҮЙ — шинэ мөр NULL болж feed-д зарлагдана. Байгаа мөрүүдийг
    // scripts/backfill-badge-announced.ts НЭГ УДАА тэмдэглэнэ (feed үерлэхээс сэргийлэх).
    announcedAt:       timestamp("announced_at", { withTimezone: true }),
  },
  (t) => [orgIsolation(),
    unique("badge_history_user_badge_tier_uq").on(t.userId, t.badgeDefinitionId, t.tierLevel),
    index("badge_history_org_user_idx").on(t.organizationId, t.userId),
  ],
);

// ── user_badge_settings — ажилтны цолны тохиргоо (opt-out, featured) ──
export const userBadgeSettings = pgTable("user_badge_settings", {
  userId:          uuid("user_id").primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  organizationId:  uuid("organization_id").notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  // Аватар хүрээнд харуулах цол (NULL = хамгийн өндөр tier-т fallback)
  featuredBadgeId: uuid("featured_badge_id")
    .references(() => badgeDefinitions.id, { onDelete: "set null" }),
  // Цол бусдад харуулах эсэх (OPT-IN — default false. Ажилтан өөрөө асаах хүртэл
  // хүрээ/feed/бусдын профайлд нуугдана. Өөрийн my-profile-д ҮРГЭЛЖ харагдана.)
  badgesVisible:   boolean("badges_visible").notNull().default(false),
  updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── Inferred types ────────────────────────────────────────────
export type BadgeDefinition    = typeof badgeDefinitions.$inferSelect;
export type NewBadgeDefinition = typeof badgeDefinitions.$inferInsert;
export type BadgeTier          = typeof badgeTiers.$inferSelect;
export type NewBadgeTier       = typeof badgeTiers.$inferInsert;
export type EmployeeBadge      = typeof employeeBadges.$inferSelect;
export type BadgeHistoryRow    = typeof badgeHistory.$inferSelect;
export type UserBadgeSettings  = typeof userBadgeSettings.$inferSelect;
