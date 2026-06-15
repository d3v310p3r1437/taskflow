import {
  pgTable, uuid, varchar, text, timestamp, date, integer,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";
import { employeeProfiles } from "./employee-profiles";

export const ANNUAL_LEAVE_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type AnnualLeaveStatus = (typeof ANNUAL_LEAVE_STATUSES)[number];
export const ANNUAL_LEAVE_STATUS_LABELS: Record<AnnualLeaveStatus, string> = {
  pending:   "Хүлээгдэж буй",
  approved:  "Зөвшөөрсөн",
  rejected:  "Татгалзсан",
  cancelled: "Цуцлагдсан",
};

export const annualLeaveRequests = pgTable("annual_leave_requests", {
  id:             uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  requestedBy:    uuid("requested_by").notNull().references(() => users.id, { onDelete: "cascade" }),

  startDate: date("start_date").notNull(),
  endDate:   date("end_date").notNull(),
  workDays:  integer("work_days").notNull(),
  reason:    text("reason"),

  status:      varchar("status", { length: 20 }).notNull().default("pending"),
  reviewedBy:  uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt:  timestamp("reviewed_at", { withTimezone: true }),
  reviewNote:  text("review_note"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AnnualLeaveRequest    = typeof annualLeaveRequests.$inferSelect;
export type NewAnnualLeaveRequest = typeof annualLeaveRequests.$inferInsert;
