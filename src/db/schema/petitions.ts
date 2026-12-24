import { sql } from "drizzle-orm";
import {
  pgTable, uuid, varchar, text, timestamp, date, integer, boolean, index, unique, check,
} from "drizzle-orm/pg-core";
import { statusCheck } from "./_status-check";
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

/** MP-19 citizens' petitions and complaints. Never deleted. Rules: src/lib/petitions/rules.ts. */
export const PETITION_KINDS = ["request", "complaint", "suggestion", "thanks"] as const;
export type PetitionKind = (typeof PETITION_KINDS)[number];
export const PETITION_KIND_LABELS: Record<PetitionKind, string> = {
  request:    "Өргөдөл",
  complaint:  "Гомдол",
  suggestion: "Санал",
  thanks:     "Талархал",
};

export const PETITION_CHANNELS = ["in_person", "phone", "written", "online", "other"] as const;
export type PetitionChannel = (typeof PETITION_CHANNELS)[number];
export const PETITION_CHANNEL_LABELS: Record<PetitionChannel, string> = {
  in_person: "Биечлэн",
  phone:     "Утсаар",
  written:   "Бичгээр",
  online:    "Цахимаар",
  other:     "Бусад",
};

export const PETITION_STATUSES = ["new", "assigned", "in_progress", "answered", "closed", "rejected"] as const;
export type PetitionStatus = (typeof PETITION_STATUSES)[number];
export const PETITION_STATUS_LABELS: Record<PetitionStatus, string> = {
  new:         "Шинэ",
  assigned:    "Хуваарилсан",
  in_progress: "Шийдвэрлэж буй",
  answered:    "Хариу өгсөн",
  closed:      "Хаагдсан",
  rejected:    "Хамаарахгүй",
};

export const PETITION_EVENT_TYPES = ["registered", "edited", "assigned", "started", "due_changed", "answered", "reopened", "closed", "rejected"] as const;
export type PetitionEventType = (typeof PETITION_EVENT_TYPES)[number];
export const PETITION_EVENT_LABELS: Record<PetitionEventType, string> = {
  registered:  "Бүртгэсэн",
  edited:      "Мэдээлэл зассан",
  assigned:    "Хуваарилсан",
  started:     "Ажиллаж эхэлсэн",
  due_changed: "Хугацаа өөрчилсөн",
  answered:    "Хариу өгсөн",
  reopened:    "Дахин нээсэн",
  closed:      "Хаасан",
  rejected:    "Хамаарахгүй гэж тэмдэглэсэн",
};

export const PETITION_DAY_MODES = ["calendar", "working"] as const;
export type PetitionDayMode = (typeof PETITION_DAY_MODES)[number];
export const PETITION_DAY_MODE_LABELS: Record<PetitionDayMode, string> = { calendar: "Хуанлийн өдөр", working: "Ажлын өдөр" };

/** One row per organization. No row: the registrar enters every deadline by hand (no legal default is assumed). */
export const petitionSettings = pgTable("petition_settings", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  dueDays:        integer("due_days").notNull(),
  dayMode:        varchar("day_mode", { length: 20 }).notNull().default("calendar"),
  warnDays:       integer("warn_days").notNull().default(3),
  updatedBy:      uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("petition_settings_org_unique").on(t.organizationId),
  check("petition_settings_days_check", sql`${t.dueDays} between 1 and 365 and ${t.warnDays} between 0 and 30`),
  statusCheck("petition_settings_mode_check", t.dayMode, PETITION_DAY_MODES),
]).enableRLS();

export const petitionTopics = pgTable("petition_topics", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name:           varchar("name", { length: 150 }).notNull(),
  isActive:       boolean("is_active").notNull().default(true),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("petition_topics_org_name_unique").on(t.organizationId, t.name),
]).enableRLS();

/** citizen_* is personal data: only through src/lib/petitions/core.ts, which redacts it (canSeePersonal). */
export const petitions = pgTable("petitions", {
  id:              uuid("id").primaryKey().defaultRandom(),
  organizationId:  uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  seqYear:         integer("seq_year").notNull(),
  seqNo:           integer("seq_no").notNull(),
  kind:            varchar("kind", { length: 20 }).notNull(),
  channel:         varchar("channel", { length: 20 }).notNull(),
  topicId:         uuid("topic_id").references(() => petitionTopics.id, { onDelete: "restrict" }),
  subject:         varchar("subject", { length: 300 }).notNull(),
  body:            text("body").notNull(),
  citizenName:     varchar("citizen_name", { length: 200 }),
  citizenPhone:    varchar("citizen_phone", { length: 50 }),
  citizenAddress:  varchar("citizen_address", { length: 500 }),
  receivedAt:      date("received_at").notNull(),
  dueDate:         date("due_date").notNull(),
  originalDueDate: date("original_due_date").notNull(),
  status:          varchar("status", { length: 20 }).notNull().default("new"),
  orgUnitId:       uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
  assigneeId:      uuid("assignee_id").references(() => users.id, { onDelete: "restrict" }),
  // The employee the complaint is about: never the assignee
  subjectUserId:   uuid("subject_user_id").references(() => users.id, { onDelete: "restrict" }),
  answerText:      text("answer_text"),
  answeredBy:      uuid("answered_by").references(() => users.id, { onDelete: "set null" }),
  answeredAt:      timestamp("answered_at", { withTimezone: true }),
  rejectReason:    text("reject_reason"),
  registeredBy:    uuid("registered_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("petitions_org_year_no_unique").on(t.organizationId, t.seqYear, t.seqNo),
  index("petitions_org_status_due_idx").on(t.organizationId, t.status, t.dueDate),
  index("petitions_org_received_idx").on(t.organizationId, t.receivedAt),
  index("petitions_assignee_idx").on(t.assigneeId),
  check("petitions_subject_not_assignee_check", sql`${t.assigneeId} is null or ${t.subjectUserId} is null or ${t.assigneeId} <> ${t.subjectUserId}`),
  check("petitions_due_check", sql`${t.dueDate} >= ${t.receivedAt}`),
  check("petitions_answer_check", sql`${t.status} not in ('answered', 'closed') or (${t.answerText} is not null and ${t.answeredAt} is not null)`),
  statusCheck("petitions_kind_check", t.kind, PETITION_KINDS),
  statusCheck("petitions_channel_check", t.channel, PETITION_CHANNELS),
  statusCheck("petitions_status_check", t.status, PETITION_STATUSES),
]).enableRLS();

/** History, append-only. Values are display snapshots and never hold citizen data. */
export const petitionEvents = pgTable("petition_events", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  petitionId:     uuid("petition_id").notNull().references(() => petitions.id, { onDelete: "cascade" }),
  actorId:        uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  type:           varchar("type", { length: 20 }).notNull(),
  fromValue:      text("from_value"),
  toValue:        text("to_value"),
  note:           text("note"),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("petition_events_petition_idx").on(t.petitionId, t.createdAt),
  statusCheck("petition_events_type_check", t.type, PETITION_EVENT_TYPES),
]).enableRLS();

export const PETITION_FILE_STAGES = ["petition", "answer"] as const;
export type PetitionFileStage = (typeof PETITION_FILE_STAGES)[number];

/** Scans carry the citizen's name: same visibility as citizen_*. */
export const petitionAttachments = pgTable("petition_attachments", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  petitionId:     uuid("petition_id").notNull().references(() => petitions.id, { onDelete: "cascade" }),
  stage:          varchar("stage", { length: 20 }).notNull(),
  fileName:       varchar("file_name", { length: 255 }).notNull(),
  fileUrl:        text("file_url").notNull(),
  fileSize:       integer("file_size"),
  mimeType:       varchar("mime_type", { length: 120 }),
  uploadedBy:     uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("petition_attachments_petition_idx").on(t.petitionId),
  statusCheck("petition_attachments_stage_check", t.stage, PETITION_FILE_STAGES),
]).enableRLS();
