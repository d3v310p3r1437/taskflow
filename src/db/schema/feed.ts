import {
  pgTable, uuid, text, timestamp, integer, index, uniqueIndex, varchar, boolean,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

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
  (t) => [
    index("org_values_org_sort_idx").on(t.organizationId, t.sortOrder),
  ],
);

export const feedPosts = pgTable(
  "feed_posts",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    authorId:       uuid("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    content:        text("content").notNull(),
    type:           varchar("type", { length: 20 }).notNull().default("post"),
    valueId:        uuid("value_id").references(() => orgValues.id, { onDelete: "set null" }),
    deletedAt:      timestamp("deleted_at", { withTimezone: true }),
    deletedBy:      uuid("deleted_by").references(() => users.id),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("feed_posts_org_created_idx").on(t.organizationId, t.createdAt),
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
});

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
  (t) => [
    uniqueIndex("feed_reactions_unique_idx").on(t.postId, t.userId, t.emoji),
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
  (t) => [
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
  (t) => [
    uniqueIndex("kudos_recipients_unique_idx").on(t.postId, t.userId),
  ],
);
