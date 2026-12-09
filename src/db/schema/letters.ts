import {
  pgTable, uuid, varchar, text, timestamp, unique, index,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

export const LETTER_TARGET_TYPES = ["user", "position", "unit"] as const;
export type LetterTargetType = (typeof LETTER_TARGET_TYPES)[number];

export const letters = pgTable("letters", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  senderId:       uuid("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  subject:        varchar("subject", { length: 500 }).notNull(),
  body:           text("body").notNull().default(""),
  status:         varchar("status", { length: 20 }).notNull().default("sent"),
  sentAt:         timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
    index("letters_sender_sent_idx").on(t.senderId, t.sentAt.desc()),
  ]).enableRLS();

export const letterRecipients = pgTable(
  "letter_recipients",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    letterId:       uuid("letter_id").notNull().references(() => letters.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    readAt:         timestamp("read_at", { withTimezone: true }),
    targetType:     varchar("target_type", { length: 20 }).notNull().default("user"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), unique().on(t.letterId, t.userId),
    index("letter_recipients_user_idx").on(t.userId, t.organizationId),
  ],
);

export const letterAttachments = pgTable("letter_attachments", {
  id:             uuid("id").primaryKey().defaultRandom(),
  letterId:       uuid("letter_id").notNull().references(() => letters.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  fileUrl:        text("file_url").notNull(),
  fileName:       varchar("file_name", { length: 500 }).notNull(),
  fileType:       varchar("file_type", { length: 100 }).notNull().default(""),
  fileSize:       varchar("file_size", { length: 20 }).notNull().default("0"),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

export const letterReplies = pgTable("letter_replies", {
  id:                uuid("id").primaryKey().defaultRandom(),
  letterId:          uuid("letter_id").notNull().references(() => letters.id, { onDelete: "cascade" }),
  organizationId:    uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  threadRecipientId: uuid("thread_recipient_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  senderId:          uuid("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body:              text("body").notNull(),
  createdAt:         timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);
