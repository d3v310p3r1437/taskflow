import {
  pgTable, uuid, text, timestamp, integer, index, uniqueIndex, varchar, boolean, date,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

import { orgIsolation } from "./rls";
export const orgValues = pgTable(
  "org_values",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    name:           varchar("name", { length: 100 }).notNull(),
    description:    text("description"),
    icon:           varchar("icon", { length: 50 }),
    color:          varchar("color", { length: 20 }),
    sortOrder:      integer("sort_order").notNull().default(0),
    isActive:       boolean("is_active").notNull().default(true),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), 
    index("org_values_org_sort_idx").on(t.organizationId, t.sortOrder),
  ],
);

export const feedPosts = pgTable(
  "feed_posts",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    authorId:       uuid("author_id").references(() => users.id, { onDelete: "cascade" }), // null for system auto posts
    content:        text("content").notNull(),
    type:           varchar("type", { length: 20 }).notNull().default("post"), // "post"|"kudos"|"poll"|"auto"
    valueId:        uuid("value_id").references(() => orgValues.id, { onDelete: "set null" }),
    // Auto-celebration fields
    autoType:       varchar("auto_type", { length: 20 }),          // "birthday"|"anniversary"|"new_employee"|"promotion"|"badge_tier"
    subjectUserId:  uuid("subject_user_id").references(() => users.id, { onDelete: "cascade" }),
    eventDate:      date("event_date"),                            // dedup key (NULL = not an auto post)
    // badge_tier авто постын медаль өгөгдөл (BadgeMedal рендерлэхэд). Бусад постод NULL.
    badgeDefinitionId: uuid("badge_definition_id"),
    badgeTierLevel:    integer("badge_tier_level"),
    // Pinning (only regular "post" type; max 3 per org enforced in server action)
    isPinned:       boolean("is_pinned").notNull().default(false),
    pinnedAt:       timestamp("pinned_at", { withTimezone: true }),
    // Soft delete
    deletedAt:      timestamp("deleted_at", { withTimezone: true }),
    deletedBy:      uuid("deleted_by").references(() => users.id),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("feed_posts_org_created_idx").on(t.organizationId, t.createdAt),
    // Speeds up pinned-post lookup (не хязгаарладаг — "дээд тал 3" нь server action-д)
    index("feed_posts_pinned_idx").on(t.organizationId, t.pinnedAt),
    // Prevents duplicate auto posts; NULLs in auto_type bypass this constraint for regular posts
    uniqueIndex("feed_auto_posts_dedup_idx").on(t.organizationId, t.autoType, t.subjectUserId, t.eventDate),
  ],
);

export const feedPostMedia = pgTable("feed_post_media", {
  id:             uuid("id").primaryKey().defaultRandom(),
  postId:         uuid("post_id").notNull().references(() => feedPosts.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull(),
  fileUrl:        text("file_url").notNull(),
  fileType:       varchar("file_type", { length: 10 }).notNull(),
  fileName:       text("file_name").notNull(),
  fileSize:       integer("file_size").notNull(),
  sortOrder:      integer("sort_order").notNull().default(0),
}, () => [orgIsolation()]);

export const feedReactions = pgTable(
  "feed_reactions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    postId:         uuid("post_id").notNull().references(() => feedPosts.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull(),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    emoji:          text("emoji").notNull(),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    uniqueIndex("feed_reactions_unique_idx").on(t.postId, t.userId, t.emoji),
    index("feed_reactions_user_idx").on(t.userId),
  ],
);

export const feedComments = pgTable(
  "feed_comments",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    postId:         uuid("post_id").notNull().references(() => feedPosts.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    authorId:       uuid("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    content:        text("content").notNull(),
    deletedAt:      timestamp("deleted_at", { withTimezone: true }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("feed_comments_post_idx").on(t.postId, t.createdAt),
  ],
);

export const kudosRecipients = pgTable(
  "kudos_recipients",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    postId:         uuid("post_id").notNull().references(() => feedPosts.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull(),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    uniqueIndex("kudos_recipients_unique_idx").on(t.postId, t.userId),
    index("kudos_recipients_user_idx").on(t.userId),
  ],
);

// ── Polls ─────────────────────────────────────────────────────

export const feedPolls = pgTable("feed_polls", {
  id:             uuid("id").primaryKey().defaultRandom(),
  postId:         uuid("post_id").notNull().unique().references(() => feedPosts.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  question:       text("question").notNull(),
  isAnonymous:    boolean("is_anonymous").notNull().default(false),
  multipleChoice: boolean("multiple_choice").notNull().default(false),
  closesAt:       timestamp("closes_at", { withTimezone: true }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

export const feedPollOptions = pgTable("feed_poll_options", {
  id:             uuid("id").primaryKey().defaultRandom(),
  pollId:         uuid("poll_id").notNull().references(() => feedPolls.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull(),
  text:           text("text").notNull(),
  sortOrder:      integer("sort_order").notNull().default(0),
}, () => [orgIsolation()]);

export const feedPollVotes = pgTable(
  "feed_poll_votes",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    pollId:         uuid("poll_id").notNull().references(() => feedPolls.id, { onDelete: "cascade" }),
    optionId:       uuid("option_id").notNull().references(() => feedPollOptions.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull(),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    uniqueIndex("feed_poll_votes_unique_idx").on(t.pollId, t.userId, t.optionId),
    index("feed_poll_votes_user_idx").on(t.userId),
  ],
);
