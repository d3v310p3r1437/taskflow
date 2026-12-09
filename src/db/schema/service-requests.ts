import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, text, timestamp, index,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

// ── Status / priority constants ────────────────────────────────

export const SERVICE_REQUEST_STATUSES = [
  "new", "in_progress", "completed", "rejected",
] as const;
export type ServiceRequestStatus = (typeof SERVICE_REQUEST_STATUSES)[number];

export const SERVICE_REQUEST_STATUS_LABELS: Record<ServiceRequestStatus, string> = {
  new:         "Шинэ",
  in_progress: "Гүйцэтгэж буй",
  completed:   "Дууссан",
  rejected:    "Татгалзсан",
};

export const SERVICE_REQUEST_PRIORITIES = ["urgent", "normal", "low"] as const;
export type ServiceRequestPriority = (typeof SERVICE_REQUEST_PRIORITIES)[number];

export const SERVICE_REQUEST_PRIORITY_LABELS: Record<ServiceRequestPriority, string> = {
  urgent: "Яаралтай",
  normal: "Энгийн",
  low:    "Бага",
};

// ── service_requests ───────────────────────────────────────────
export const serviceRequests = pgTable(
  "service_requests",
  {
    id:              uuid("id").primaryKey().defaultRandom(),
    organizationId:  uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    requesterId:     uuid("requester_id").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    assigneeId:      uuid("assignee_id").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title:           varchar("title", { length: 255 }).notNull(),
    body:            text("body").notNull().default(""),
    priority:        varchar("priority", { length: 20 }).notNull().default("normal"),
    status:          varchar("status", { length: 20 }).notNull().default("new"),
    // Set when assignee first opens the request (auto-transitions to in_progress)
    readAt:          timestamp("read_at", { withTimezone: true }),
    completionNote:  text("completion_note"),
    completedAt:     timestamp("completed_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    rejectedAt:      timestamp("rejected_at", { withTimezone: true }),
    createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), 
    index("sr_org_assignee_idx").on(t.organizationId, t.assigneeId),
    index("sr_org_requester_idx").on(t.organizationId, t.requesterId),
    index("sr_status_idx").on(t.status),
    statusCheck("service_requests_status_check", t.status, SERVICE_REQUEST_STATUSES),
  ],
);

// ── service_request_attachments ────────────────────────────────
export const serviceRequestAttachments = pgTable("service_request_attachments", {
  id:             uuid("id").primaryKey().defaultRandom(),
  requestId:      uuid("request_id").notNull()
    .references(() => serviceRequests.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  fileUrl:        text("file_url").notNull(),
  fileName:       varchar("file_name", { length: 500 }).notNull(),
  fileType:       varchar("file_type", { length: 100 }).notNull().default(""),
  fileSize:       varchar("file_size", { length: 20 }).notNull().default("0"),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── Inferred types ─────────────────────────────────────────────
export type ServiceRequest            = typeof serviceRequests.$inferSelect;
export type NewServiceRequest         = typeof serviceRequests.$inferInsert;
export type ServiceRequestAttachment  = typeof serviceRequestAttachments.$inferSelect;
