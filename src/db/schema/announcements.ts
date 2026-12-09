import {
  pgTable, uuid, varchar, text, boolean, timestamp,
  unique, index,
} from "drizzle-orm/pg-core";
import { orgIsolation, viaParent, USER_IN_ORG } from "./rls";
import { organizations } from "./organizations";
import { orgUnits } from "./organizations";
import { users } from "./users";

export const REACTION_TYPES = ["like", "dislike", "heart", "angry", "thinking"] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export const REACTION_EMOJIS: Record<ReactionType, string> = {
  like:     "👍",
  dislike:  "👎",
  heart:    "❤️",
  angry:    "😠",
  thinking: "🤔",
};

export const REACTION_LABELS: Record<ReactionType, string> = {
  like:     "Дуртай",
  dislike:  "Дургүй",
  heart:    "Хайрт",
  angry:    "Уурласан",
  thinking: "Бодолтой",
};

export const ANNOUNCEMENT_PRIORITY = ["normal", "important", "urgent"] as const;
export type AnnouncementPriority = (typeof ANNOUNCEMENT_PRIORITY)[number];
export const ANNOUNCEMENT_PRIORITY_LABELS: Record<AnnouncementPriority, string> = {
  normal:    "Энгийн",
  important: "Чухал",
  urgent:    "Яаралтай",
};

export const ANNOUNCEMENT_AUDIENCE = ["all", "units", "users"] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCE)[number];
export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  all:   "Бүх ажилтан",
  units: "Нэгжүүд",
  users: "Тодорхой ажилтнууд",
};

export const announcements = pgTable("announcements", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  authorId:       uuid("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title:          varchar("title", { length: 500 }).notNull(),
  content:        text("content").notNull(),
  audienceType:   varchar("audience_type", { length: 10 }).notNull().default("all"),
  priority:       varchar("priority", { length: 20 }).notNull().default("normal"),
  isPinned:       boolean("is_pinned").notNull().default(false),
  isArchived:     boolean("is_archived").notNull().default(false),
  expiresAt:      timestamp("expires_at", { withTimezone: true }),
  attachmentUrl:  text("attachment_url"),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

export const announcementTargets = pgTable("announcement_targets", {
  id:             uuid("id").primaryKey().defaultRandom(),
  announcementId: uuid("announcement_id").notNull().references(() => announcements.id, { onDelete: "cascade" }),
  orgUnitId:      uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "cascade" }),
  userId:         uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  // ANN-005 / Q-30: нэгжийн зорилтод дэд нэгжүүдийг оруулах (анхдагч — зөвхөн сонгосон нэгж)
  includeSubunits: boolean("include_subunits").notNull().default(false),
}, (t) => [viaParent("announcement_targets", "announcements", "announcement_id", USER_IN_ORG("announcement_targets", { nullable: true })),
  index("announcement_targets_user_idx").on(t.userId),
]);

export const announcementReads = pgTable(
  "announcement_reads",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    announcementId: uuid("announcement_id").notNull().references(() => announcements.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    readAt:         timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [viaParent("announcement_reads", "announcements", "announcement_id", USER_IN_ORG("announcement_reads")), unique().on(t.announcementId, t.userId),
    index("announcement_reads_user_idx").on(t.userId),
  ],
);

export const announcementReactions = pgTable(
  "announcement_reactions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    announcementId: uuid("announcement_id").notNull().references(() => announcements.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    reactionType:   varchar("reaction_type", { length: 20 }).notNull(),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [viaParent("announcement_reactions", "announcements", "announcement_id", USER_IN_ORG("announcement_reactions")), unique().on(t.announcementId, t.userId),
    index("announcement_reactions_user_idx").on(t.userId),
  ],
);
