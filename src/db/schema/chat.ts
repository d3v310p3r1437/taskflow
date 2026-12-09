import {
  pgTable, uuid, varchar, text, timestamp, index, uniqueIndex, integer, jsonb,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation, viaParent, USER_IN_ORG } from "./rls";

export const conversations = pgTable(
  "conversations",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type:           varchar("type", { length: 10 }).notNull().default("direct"),
    name:           varchar("name", { length: 255 }),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    // Sorted "userId1_userId2" for 1:1 chats — prevents duplicates via unique index
    directKey:      varchar("direct_key", { length: 73 }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt:      timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [orgIsolation(), 
    uniqueIndex("conversations_direct_key_unique").on(t.directKey),
  ]
);

export const conversationMembers = pgTable(
  "conversation_members",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role:           varchar("role", { length: 10 }).notNull().default("member"),
    joinedAt:       timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    lastReadAt:     timestamp("last_read_at", { withTimezone: true }),
  },
  (t) => [viaParent("conversation_members", "conversations", "conversation_id", USER_IN_ORG("conversation_members")),
    uniqueIndex("cm_conv_user_unique").on(t.conversationId, t.userId),
    index("cm_user_idx").on(t.userId),
  ]
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    senderId:       uuid("sender_id").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    content:        text("content").notNull(),
    type:           varchar("type", { length: 20 }).notNull().default("text"),
    // @mention target list: [{ id: userId | "everyone", label }]. Highlight + notify source.
    mentions:       jsonb("mentions").$type<{ id: string; label: string }[]>().default([]),
    replyTo:        uuid("reply_to").references((): any => chatMessages.id, { onDelete: "set null" }),
    editedAt:       timestamp("edited_at", { withTimezone: true }),
    deletedAt:      timestamp("deleted_at", { withTimezone: true }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("chat_msg_conv_created_idx").on(t.conversationId, t.createdAt),
    orgIsolation(),
  ]
).enableRLS();

export const messageAttachments = pgTable(
  "message_attachments",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    messageId:      uuid("message_id").notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    fileUrl:        varchar("file_url", { length: 1000 }).notNull(),
    fileName:       varchar("file_name", { length: 255 }).notNull(),
    fileType:       varchar("file_type", { length: 100 }).notNull(),
    fileSize:       integer("file_size").notNull(),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), 
    index("ma_message_idx").on(t.messageId),
  ]
);

export const messageReactions = pgTable(
  "message_reactions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    messageId:      uuid("message_id").notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji:          varchar("emoji", { length: 16 }).notNull(),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), 
    uniqueIndex("mr_msg_user_emoji_unique").on(t.messageId, t.userId, t.emoji),
    index("mr_message_idx").on(t.messageId),
    index("message_reactions_user_idx").on(t.userId),
  ]
);

export type MessageMention     = { id: string; label: string };
export type Conversation       = typeof conversations.$inferSelect;
export type ConversationMember = typeof conversationMembers.$inferSelect;
export type ChatMessage        = typeof chatMessages.$inferSelect;
export type MessageAttachment  = typeof messageAttachments.$inferSelect;
export type MessageReaction    = typeof messageReactions.$inferSelect;
