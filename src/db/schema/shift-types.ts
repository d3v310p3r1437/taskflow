import { sql } from "drizzle-orm";
import { orgIsolation } from "./rls";
import { SCHEDULE_STATUSES } from "../../lib/work-schedule/rules";
import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, timestamp, boolean, integer,
  time, doublePrecision, unique, uniqueIndex, date, index, foreignKey,
} from "drizzle-orm/pg-core";
import { organizations, orgUnits, positions } from "./organizations";
import { employeeProfiles } from "./employee-profiles";
import { users } from "./users";

export const shiftTypes = pgTable("shift_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  startTime: time("start_time").notNull(),
  endTime: time("end_time").notNull(),
  breakMinutes: integer("break_minutes").notNull().default(0),
  isRotating: boolean("is_rotating").notNull().default(false),
  workHours: doublePrecision("work_hours").notNull(),
  color: varchar("color", { length: 7 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// One default shift type per position (UNIQUE on position_id)
export const positionShiftTypes = pgTable(
  "position_shift_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    positionId: uuid("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    shiftTypeId: uuid("shift_type_id")
      .notNull()
      .references(() => shiftTypes.id, { onDelete: "cascade" }),
  },
  (t) => [orgIsolation(), unique("uq_position_shift_type").on(t.positionId)],
);

// U-18: shift types a position may work, besides its default above. The monthly schedule cell offers
// default ∪ allowed ∪ the employee's override first; everything else stays under «Бусад цаг».
export const positionAllowedShiftTypes = pgTable(
  "position_allowed_shift_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // FKs named explicitly: the generated names exceed 63 chars, get truncated and db:push re-creates them
    organizationId: uuid("organization_id").notNull(),
    positionId: uuid("position_id").notNull(),
    shiftTypeId: uuid("shift_type_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), 
    foreignKey({ name: "past_organization_id_fk", columns: [t.organizationId], foreignColumns: [organizations.id] }).onDelete("cascade"),
    foreignKey({ name: "past_position_id_fk", columns: [t.positionId], foreignColumns: [positions.id] }).onDelete("cascade"),
    foreignKey({ name: "past_shift_type_id_fk", columns: [t.shiftTypeId], foreignColumns: [shiftTypes.id] }).onDelete("cascade"),
    unique("uq_position_allowed_shift_type").on(t.positionId, t.shiftTypeId),
    index("position_allowed_shift_types_org_idx").on(t.organizationId),
  ],
);

// Per-employee override: shift type AND/OR custom start/end times are independent.
// Effective resolution: shiftTypeId (employee > position), times (custom > shiftType's times)
export const employeeShiftSettings = pgTable(
  "employee_shift_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employeeProfiles.id, { onDelete: "cascade" }),
    shiftTypeId: uuid("shift_type_id").references(() => shiftTypes.id, { onDelete: "set null" }),
    customStartTime: time("custom_start_time"),
    customEndTime: time("custom_end_time"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), unique("uq_employee_shift_setting").on(t.employeeId)],
);

export type ShiftType            = typeof shiftTypes.$inferSelect;
export type NewShiftType         = typeof shiftTypes.$inferInsert;
export type PositionShiftType    = typeof positionShiftTypes.$inferSelect;
export type EmployeeShiftSetting = typeof employeeShiftSettings.$inferSelect;

// ── Monthly schedule (header) ─────────────────────────────────
// UNIQUE enforced in app layer for null orgUnitId (PG treats NULL as distinct in constraints)
export const monthlySchedules = pgTable(
  "monthly_schedules",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    year:           integer("year").notNull(),
    month:          integer("month").notNull(),
    orgUnitId:      uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
    // Q-53: draft → approved → locked (ХТХ 87.1: employees are notified when it is approved)
    status:         varchar("status", { length: 20 }).notNull().default("draft"),
    approvedAt:     timestamp("approved_at", { withTimezone: true }),
    approvedBy:     uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    lockedAt:       timestamp("locked_at", { withTimezone: true }),
    lockedBy:       uuid("locked_by").references(() => users.id, { onDelete: "set null" }),
    createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), unique("uq_monthly_schedule").on(t.organizationId, t.year, t.month, t.orgUnitId),
    // SCHED-006: NULL org_unit_id (the org-wide schedule) is never equal in a UNIQUE, so two
    // concurrent first opens could create two headers. (NULLS NOT DISTINCT is not introspected by
    // drizzle-kit and would be recreated on every push — a partial unique index is.)
    uniqueIndex("uq_monthly_schedule_org_wide").on(t.organizationId, t.year, t.month).where(sql`${t.orgUnitId} IS NULL`),
    statusCheck("monthly_schedules_status_check", t.status, SCHEDULE_STATUSES),
  ],
);

// ── Schedule entries (sparse — only assigned cells stored) ────
export const scheduleEntries = pgTable(
  "schedule_entries",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    scheduleId:     uuid("schedule_id").notNull().references(() => monthlySchedules.id, { onDelete: "cascade" }),
    employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
    workDate:       date("work_date").notNull(),
    shiftTypeId:    uuid("shift_type_id").references(() => shiftTypes.id, { onDelete: "set null" }),
    isDayOff:       boolean("is_day_off").notNull().default(false),
    note:           varchar("note", { length: 500 }),
    // SCHED-008: the shift as it was when the month was approved — reports read these first, so
    // editing a shift type later does not rewrite an approved/locked month
    snapStartTime:  time("snap_start_time"),
    snapEndTime:    time("snap_end_time"),
    snapWorkHours:  doublePrecision("snap_work_hours"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), unique("uq_schedule_entry").on(t.scheduleId, t.employeeId, t.workDate),
    index("schedule_entries_employee_idx").on(t.employeeId),
  ],
);

export type MonthlySchedule  = typeof monthlySchedules.$inferSelect;
export type ScheduleEntry    = typeof scheduleEntries.$inferSelect;
