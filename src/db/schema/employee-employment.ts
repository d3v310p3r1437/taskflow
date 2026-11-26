import {
  pgTable, uuid, varchar, text, timestamp, date, integer, boolean, index,
} from "drizzle-orm/pg-core";
import { orgIsolation } from "./rls";
import { organizations } from "./organizations";
import { orgUnits, positions } from "./organizations";
import { employeeProfiles } from "./employee-profiles";

// ── Position category constants ───────────────────────────────
export const POSITION_CATEGORIES = [
  "tut",    // Төрийн улс төрийн
  "tz",     // Төрийн захиргааны
  "tt",     // Төрийн тусгай
  "tu",     // Төрийн үйлчилгээний
  "huviin", // Хувийн байгуулага
  "tob",    // Төрийн өмчит байгуулага
  "tbb",    // Төрийн бус байгуулага
  "ols",    // Олон улсын байгуулага
  "busad",  // Бусад
] as const;
export type PositionCategory = (typeof POSITION_CATEGORIES)[number];
export const POSITION_CATEGORY_LABELS: Record<PositionCategory, string> = {
  tut:    "ТУТ — Төрийн улс төрийн",
  tz:     "ТЗ — Төрийн захиргааны",
  tt:     "ТТ — Төрийн тусгай",
  tu:     "ТҮ — Төрийн үйлчилгээний",
  huviin: "Хувийн байгуулага",
  tob:    "Төрийн өмчит байгуулага (ТӨБ)",
  tbb:    "Төрийн бус байгуулага (ТББ)",
  ols:    "Олон улсын байгуулага",
  busad:  "Бусад",
};
export const POSITION_CATEGORY_SHORT: Record<PositionCategory, string> = {
  tut:    "ТУТ",
  tz:     "ТЗ",
  tt:     "ТТ",
  tu:     "ТҮ",
  huviin: "Хувийн",
  tob:    "ТӨБ",
  tbb:    "ТББ",
  ols:    "Олон улс",
  busad:  "Бусад",
};
// Төрийн ангиллын утгууд — хугацаа тооцоонд ашиглана
export const GOVERNMENT_CATEGORIES: ReadonlySet<string> = new Set([
  "tut", "tz", "tt", "tu",
]);

// ── Position type constants ───────────────────────────────────
export const POSITION_TYPES = ["u", "g", "eb", "t"] as const; // Удирдах / Гүйцэтгэх / Эрх бүхий / Туслах
export type PositionType = (typeof POSITION_TYPES)[number];
export const POSITION_TYPE_LABELS: Record<PositionType, string> = {
  u:  "Удирдах",
  g:  "Гүйцэтгэх",
  eb: "Эрх бүхий",
  t:  "Туслах",
};

// ── Appointment type constants ────────────────────────────────
export const APPOINTMENT_TYPES = ["tomilgoo"] as const;
export type AppointmentType = (typeof APPOINTMENT_TYPES)[number];
export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
  tomilgoo: "Томилгоо",
};

// ── Appointment subtype constants (томилгооны дэд төрөл) ──────
export const APPOINTMENT_SUBTYPES = [
  "undsen",         // Үндсэн
  "tur_orlon",      // Түр орлон гүйцэтгэгч
  "geree",          // Гэрээт
  "havsran",        // Хавсран гүйцэтгэх
  "turshilt",       // Туршилт
  "hunii_oron_tur", // Хүний оронд түр
] as const;
export type AppointmentSubtype = (typeof APPOINTMENT_SUBTYPES)[number];
export const APPOINTMENT_SUBTYPE_LABELS: Record<AppointmentSubtype, string> = {
  undsen:         "Үндсэн",
  tur_orlon:      "Түр орлон гүйцэтгэгч",
  geree:          "Гэрээт",
  havsran:        "Хавсран гүйцэтгэх",
  turshilt:       "Туршилт",
  hunii_oron_tur: "Хүний оронд түр",
};

// ── Termination type constants (гарах шалтгааны төрөл) ───────
export const TERMINATION_TYPES = [
  "dismissed", // Чөлөөлөгдсөн
  "fired",     // Халагдсан
  "resigned",  // Өөрийн хүсэлтээр
  "retired",   // Тэтгэвэрт гарсан
] as const;
export type TerminationType = (typeof TERMINATION_TYPES)[number];
export const TERMINATION_TYPE_LABELS: Record<TerminationType, string> = {
  dismissed: "Чөлөөлөгдсөн",
  fired:     "Халагдсан",
  resigned:  "Өөрийн хүсэлтээр чөлөөлөгдсөн",
  retired:   "Тэтгэвэрт гарсан",
};

// ── Leave type constants (чөлөөний төрөл) ────────────────────
export const LEAVE_TYPES = [
  "unpaid_long", // Урт хугацааны чөлөө (цалингүй)
  "maternity",   // Жирэмсний/амаржсаны амралт
  "childcare",   // Хүүхэд асрах чөлөө
  "training",    // Сургалт/мэргэшүүлэх чөлөө
  "medical",     // Эмчилгээний урт чөлөө
] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];
export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  unpaid_long: "Урт хугацааны чөлөө (цалингүй)",
  maternity:   "Жирэмсний/амаржсаны амралт",
  childcare:   "Хүүхэд асрах чөлөө",
  training:    "Сургалт/мэргэшүүлэх чөлөө",
  medical:     "Эмчилгээний урт чөлөө",
};

// ── employment_history ────────────────────────────────────────
export const employmentHistory = pgTable("employment_history", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  organizationName: varchar("organization_name", { length: 300 }).notNull(),
  unitName:         varchar("unit_name",         { length: 300 }),
  positionName:     varchar("position_name",     { length: 300 }).notNull(),
  positionCategory: varchar("position_category", { length: 20 }),
  positionType:     varchar("position_type",     { length: 5 }),

  startDate:      date("start_date").notNull(),
  startOrderNo:   varchar("start_order_no", { length: 100 }),
  endDate:        date("end_date"),
  endOrderNo:     varchar("end_order_no",   { length: 100 }),
  reason:          text("reason"),
  terminationType: varchar("termination_type", { length: 20 }),
  isCurrent:       boolean("is_current").notNull().default(false),
  // true = энэ байгуулагад ажилласан (байгуулагад ажилласан хугацаа тооцоонд орно)
  isInternal:     boolean("is_internal").notNull().default(false),
  orderFileUrl:   text("order_file_url"),
  orderIndex:     integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("employment_history_employee_idx").on(t.employeeId),
]);

// ── employee_appointments ─────────────────────────────────────
export const employeeAppointments = pgTable("employee_appointments", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  appointmentType:    varchar("appointment_type",    { length: 20 }).notNull(),
  appointmentSubtype: varchar("appointment_subtype", { length: 20 }),
  orgUnitId:          uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
  positionId:         uuid("position_id").references(() => positions.id, { onDelete: "set null" }),
  rankOrTitle:        varchar("rank_or_title", { length: 200 }),
  appointedDate:      date("appointed_date").notNull(),
  orderNo:            varchar("order_no",   { length: 100 }),
  orderDate:          date("order_date"),
  endDate:            date("end_date"),
  isCurrent:          boolean("is_current").notNull().default(false),
  coversUserId:       uuid("covers_user_id").references(() => employeeProfiles.id, { onDelete: "set null" }),
  orderFileUrl:    text("order_file_url"),
  orderIndex:      integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("employee_appointments_employee_idx").on(t.employeeId),
]);

// ── employee_leaves ───────────────────────────────────────────
export const employeeLeaves = pgTable("employee_leaves", {
  id:              uuid("id").defaultRandom().primaryKey(),
  organizationId:  uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  profileId:       uuid("profile_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  appointmentId:   uuid("appointment_id").references(() => employeeAppointments.id, { onDelete: "set null" }),
  leaveType:       varchar("leave_type", { length: 30 }).notNull(),
  startDate:       date("start_date").notNull(),
  expectedEndDate: date("expected_end_date"),
  actualEndDate:   date("actual_end_date"),
  orderNo:         varchar("order_no", { length: 100 }),
  orderDate:       date("order_date"),
  orderFileUrl:    text("order_file_url"),
  reason:          text("reason"),
  status:          varchar("status", { length: 20 }).notNull().default("active"),
  createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:       timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── Inferred types ────────────────────────────────────────────
export type EmploymentHistory    = typeof employmentHistory.$inferSelect;
export type NewEmploymentHistory = typeof employmentHistory.$inferInsert;
export type EmployeeAppointment    = typeof employeeAppointments.$inferSelect;
export type NewEmployeeAppointment = typeof employeeAppointments.$inferInsert;
export type EmployeeLeave    = typeof employeeLeaves.$inferSelect;
export type NewEmployeeLeave = typeof employeeLeaves.$inferInsert;
