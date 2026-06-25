import {
  pgTable, uuid, varchar, timestamp, boolean, integer,
  time, doublePrecision, unique,
} from "drizzle-orm/pg-core";
import { organizations, positions } from "./organizations";
import { employeeProfiles } from "./employee-profiles";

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
});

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
  (t) => [unique("uq_position_shift_type").on(t.positionId)],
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
  (t) => [unique("uq_employee_shift_setting").on(t.employeeId)],
);

export type ShiftType            = typeof shiftTypes.$inferSelect;
export type NewShiftType         = typeof shiftTypes.$inferInsert;
export type PositionShiftType    = typeof positionShiftTypes.$inferSelect;
export type EmployeeShiftSetting = typeof employeeShiftSettings.$inferSelect;
