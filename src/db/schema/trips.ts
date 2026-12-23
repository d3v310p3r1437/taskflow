import { sql } from "drizzle-orm";
import {
  pgTable, uuid, varchar, text, timestamp, date, integer, numeric, index, unique, check,
} from "drizzle-orm/pg-core";
import { statusCheck } from "./_status-check";
import { organizations } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

/** MP-17 business trips. Approved/reported trips feed attendance (src/lib/attendance/load.ts). */
export const TRIP_STATUSES = ["pending", "approved", "rejected", "cancelled", "reported"] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  pending:   "Хүлээгдэж буй",
  approved:  "Батлагдсан",
  rejected:  "Татгалзсан",
  cancelled: "Цуцлагдсан",
  reported:  "Тайлагнасан",
};

export const TRIP_TRANSPORTS = ["car", "bus", "train", "plane", "other"] as const;
export type TripTransport = (typeof TRIP_TRANSPORTS)[number];
export const TRIP_TRANSPORT_LABELS: Record<TripTransport, string> = {
  car:   "Автомашин",
  bus:   "Автобус",
  train: "Галт тэрэг",
  plane: "Онгоц",
  other: "Бусад",
};

export const businessTrips = pgTable("business_trips", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  requestedBy:    uuid("requested_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  destination:    varchar("destination", { length: 300 }).notNull(),
  purpose:        text("purpose").notNull(),
  startDate:      date("start_date").notNull(),
  endDate:        date("end_date").notNull(),
  transport:      varchar("transport", { length: 20 }).notNull().default("car"),
  // Record only: the system neither calculates nor approves money
  costAmount:     numeric("cost_amount", { precision: 14, scale: 2 }),
  costNote:       text("cost_note"),
  status:         varchar("status", { length: 20 }).notNull().default("pending"),
  reviewedBy:     uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt:     timestamp("reviewed_at", { withTimezone: true }),
  reviewNote:     text("review_note"),
  cancelledBy:    uuid("cancelled_by").references(() => users.id, { onDelete: "set null" }),
  cancelledAt:    timestamp("cancelled_at", { withTimezone: true }),
  cancelReason:   text("cancel_reason"),
  reportText:     text("report_text"),
  reportedBy:     uuid("reported_by").references(() => users.id, { onDelete: "set null" }),
  reportedAt:     timestamp("reported_at", { withTimezone: true }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("business_trips_org_status_idx").on(t.organizationId, t.status, t.startDate),
  index("business_trips_requester_idx").on(t.requestedBy),
  check("business_trips_dates_check", sql`${t.endDate} >= ${t.startDate}`),
  statusCheck("business_trips_status_check", t.status, TRIP_STATUSES),
  statusCheck("business_trips_transport_check", t.transport, TRIP_TRANSPORTS),
]).enableRLS();

export const businessTripMembers = pgTable("business_trip_members", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  tripId:         uuid("trip_id").notNull().references(() => businessTrips.id, { onDelete: "cascade" }),
  userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("business_trip_members_trip_user_unique").on(t.tripId, t.userId),
  index("business_trip_members_user_idx").on(t.userId),
]).enableRLS();

export const businessTripAttachments = pgTable("business_trip_attachments", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  tripId:         uuid("trip_id").notNull().references(() => businessTrips.id, { onDelete: "cascade" }),
  fileName:       varchar("file_name", { length: 255 }).notNull(),
  fileUrl:        text("file_url").notNull(),
  fileSize:       integer("file_size"),
  mimeType:       varchar("mime_type", { length: 120 }),
  uploadedBy:     uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("business_trip_attachments_trip_idx").on(t.tripId),
]).enableRLS();

export type BusinessTrip = typeof businessTrips.$inferSelect;
