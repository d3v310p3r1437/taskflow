import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, text, timestamp, date, integer, unique, boolean, index,
} from "drizzle-orm/pg-core";
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";
import { employeeProfiles } from "./employee-profiles";
import { orgIsolation } from "./rls";

// ── Public holidays (per organization) ───────────────────────────
export const publicHolidays = pgTable("public_holidays", {
  id:             uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  holidayDate:    date("holiday_date").notNull(),
  name:           varchar("name", { length: 200 }).notNull(),
  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("public_holidays_org_date_unique").on(t.organizationId, t.holidayDate),
  orgIsolation(),
]);

export type PublicHoliday    = typeof publicHolidays.$inferSelect;
export type NewPublicHoliday = typeof publicHolidays.$inferInsert;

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
  // RM-04: substitute chosen with the request — a delegation is created for the leave when approved
  substituteUserId: uuid("substitute_user_id").references(() => users.id, { onDelete: "set null" }),

  status:      varchar("status", { length: 20 }).notNull().default("pending"),
  reviewedBy:  uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt:  timestamp("reviewed_at", { withTimezone: true }),
  reviewNote:  text("review_note"),

  earlyTerminated: boolean("early_terminated").notNull().default(false),
  originalEndDate: date("original_end_date"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
    index("annual_leave_requests_org_status_idx").on(t.organizationId, t.status),
    index("annual_leave_requests_employee_idx").on(t.employeeId),
    statusCheck("annual_leave_requests_status_check", t.status, ANNUAL_LEAVE_STATUSES),
  ]).enableRLS();

export type AnnualLeaveRequest    = typeof annualLeaveRequests.$inferSelect;
export type NewAnnualLeaveRequest = typeof annualLeaveRequests.$inferInsert;

// ── Disability records (Хөдөлмөрийн чадвар алдалт) ─────────────────
// Ажилтанд идэвхтэй бичлэг байвал ээлжийн амралтын суурь хугацаа 15→20
// (Хөдөлмөрийн тухай хууль 99.2). Олон бичлэг байж болно (сунгалт/шинэчлэл).
// end_date NULL = тодорхойгүй хугацаа.
export const employeeDisabilityRecords = pgTable("employee_disability_records", {
  id:             uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),

  startDate:      date("start_date").notNull(),
  endDate:        date("end_date"),                          // NULL = тодорхойгүй хугацаагаар
  percentage:     integer("percentage"),                     // хөдөлмөрийн чадвар алдалтын хувь (1-100)
  documentNumber: varchar("document_number", { length: 100 }),
  diseaseName:    varchar("disease_name", { length: 300 }),  // өвчний нэр
  diseaseCode:    varchar("disease_code", { length: 100 }),  // онош/өвчний код

  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

export type EmployeeDisabilityRecord    = typeof employeeDisabilityRecords.$inferSelect;
export type NewEmployeeDisabilityRecord = typeof employeeDisabilityRecords.$inferInsert;

// ── Overlap rules (one row per org unit) ─────────────────────────
export const leaveOverlapRules = pgTable("leave_overlap_rules", {
  id:             uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  orgUnitId:      uuid("org_unit_id").notNull().references(() => orgUnits.id, { onDelete: "cascade" }).unique(),
  maxConcurrent:  integer("max_concurrent"),          // null = unlimited
  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

export type LeaveOverlapRule = typeof leaveOverlapRules.$inferSelect;

// ── Conflict pairs (specific people must not be on leave together) ─
export const leaveConflictPairs = pgTable("leave_conflict_pairs", {
  id:             uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  orgUnitId:      uuid("org_unit_id").notNull().references(() => orgUnits.id, { onDelete: "cascade" }),
  profileId1:     uuid("profile_id_1").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  profileId2:     uuid("profile_id_2").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  note:           text("note"),
  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(), 
  unique("leave_conflict_pairs_unique").on(t.orgUnitId, t.profileId1, t.profileId2),
]);

export type LeaveConflictPair = typeof leaveConflictPairs.$inferSelect;
