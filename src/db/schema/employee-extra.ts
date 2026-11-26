import {
  pgTable, uuid, varchar, text, timestamp, date, integer, boolean, unique,
} from "drizzle-orm/pg-core";
import { orgIsolation } from "./rls";
import { organizations } from "./organizations";
import { employeeProfiles } from "./employee-profiles";

// ── Family / relative category ────────────────────────────────
export const FAMILY_CATEGORIES = ["ger_bul", "sadan"] as const;
export type FamilyCategory = (typeof FAMILY_CATEGORIES)[number];
export const FAMILY_CATEGORY_LABELS: Record<FamilyCategory, string> = {
  ger_bul: "Гэр бүл",
  sadan:   "Садан төрөл",
};

// Relation types — гэр бүл болон садан тус тусдаа
export const FAMILY_RELATION_TYPES = [
  // Гэр бүл
  "exner",    // Эхнэр
  "nohör",    // Нөхөр
  "huuhed",   // Хүүхэд
  // Садан төрөл
  "eceg",     // Эцэг
  "eh",       // Эх
  "ah",       // Ах
  "eguuch",   // Эгч
  "duu",      // Дүү
  "avga",     // Авга
  "nagats",   // Нагац
  "busad",    // Бусад
] as const;
export type FamilyRelationType = (typeof FAMILY_RELATION_TYPES)[number];
export const FAMILY_RELATION_LABELS: Record<FamilyRelationType, string> = {
  exner:   "Эхнэр",
  nohör:   "Нөхөр",
  huuhed:  "Хүүхэд",
  eceg:    "Эцэг",
  eh:      "Эх",
  ah:      "Ах",
  eguuch:  "Эгч",
  duu:     "Дүү",
  avga:    "Авга",
  nagats:  "Нагац",
  busad:   "Бусад",
};

// Категориор ялгасан хамааралын төрлүүд
export const FAMILY_RELATIONS_BY_CATEGORY: Record<FamilyCategory, FamilyRelationType[]> = {
  ger_bul: ["exner", "nohör", "huuhed"],
  sadan:   ["eceg", "eh", "ah", "eguuch", "duu", "avga", "nagats", "busad"],
};

// ── Award type ────────────────────────────────────────────────
export const AWARD_TYPES = ["tor", "salbur", "baiguullaga"] as const;
export type AwardType = (typeof AWARD_TYPES)[number];
export const AWARD_TYPE_LABELS: Record<AwardType, string> = {
  tor:         "Төрийн шагнал",
  salbur:      "Салбарын шагнал",
  baiguullaga: "Байгууллагын шагнал",
};

// ── Legal record type ─────────────────────────────────────────
export const LEGAL_RECORD_TYPES = ["eruugiin", "sahilgiin", "yos_zuiin"] as const;
export type LegalRecordType = (typeof LEGAL_RECORD_TYPES)[number];
export const LEGAL_RECORD_TYPE_LABELS: Record<LegalRecordType, string> = {
  eruugiin:  "Эрүүгийн",
  sahilgiin: "Сахилгын",
  yos_zuiin: "Ёс зүйн",
};

// ── Work / publication type ───────────────────────────────────
export const WORK_TYPES = ["nom", "oguulel", "sudalgaa", "busad"] as const;
export type WorkType = (typeof WORK_TYPES)[number];
export const WORK_TYPE_LABELS: Record<WorkType, string> = {
  nom:      "Ном",
  oguulel:  "Өгүүлэл",
  sudalgaa: "Судалгаа",
  busad:    "Бусад",
};

// ── employee_family ───────────────────────────────────────────
export const employeeFamily = pgTable("employee_family", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  category:     varchar("category",      { length: 20 }).notNull(),
  relationType: varchar("relation_type", { length: 30 }).notNull(),
  name:         varchar("name",          { length: 200 }).notNull(),
  birthYear:    integer("birth_year"),
  birthPlace:   varchar("birth_place",   { length: 200 }),
  occupation:   varchar("occupation",    { length: 300 }),
  orderIndex:   integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── employee_military (1:1 per employee) ─────────────────────
export const employeeMilitary = pgTable(
  "employee_military",
  {
    id:             uuid("id").defaultRandom().primaryKey(),
    employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

    served:        boolean("served").notNull().default(false),
    militaryIdNo:  varchar("military_id_no", { length: 100 }),
    serviceType:   text("service_type"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), unique("uq_employee_military").on(t.employeeId)],
);

// ── employee_awards ───────────────────────────────────────────
export const employeeAwards = pgTable("employee_awards", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  awardType:    varchar("award_type",    { length: 30 }).notNull(),
  awardName:    varchar("award_name",    { length: 300 }).notNull(),
  orderNo:      varchar("order_no",      { length: 100 }),
  awardedDate:  date("awarded_date"),
  awardFileUrl: text("award_file_url"),
  orderIndex:   integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── employee_legal_records (SENSITIVE: hr:read-sensitive) ─────
export const employeeLegalRecords = pgTable("employee_legal_records", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  recordType:  varchar("record_type", { length: 30 }).notNull(),
  description: text("description").notNull(),
  recordDate:  date("record_date"),
  resolution:  text("resolution"),
  orderIndex:  integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── employee_works ────────────────────────────────────────────
export const employeeWorks = pgTable("employee_works", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  workTitle:     varchar("work_title",  { length: 500 }).notNull(),
  workType:      varchar("work_type",   { length: 30 }).notNull(),
  publishedDate: date("published_date"),
  description:   text("description"),
  orderIndex:    integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── employee_children ─────────────────────────────────────────
export const employeeChildren = pgTable("employee_children", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  lastName:       varchar("last_name",       { length: 100 }).notNull(),
  firstName:      varchar("first_name",      { length: 100 }).notNull(),
  registrationNo: varchar("registration_no", { length: 10  }),
  birthDate:      date("birth_date"),
  gender:         varchar("gender",          { length: 10  }),
  // Гадаад иргэн бол registration_no хоосон; баримт бичгийн дугаарыг энд хадгална
  isForeign:             boolean("is_foreign").notNull().default(false),
  foreignDocumentNumber: varchar("foreign_document_number", { length: 50 }),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── Inferred types ────────────────────────────────────────────
export type EmployeeFamily      = typeof employeeFamily.$inferSelect;
export type NewEmployeeFamily   = typeof employeeFamily.$inferInsert;
export type EmployeeMilitary    = typeof employeeMilitary.$inferSelect;
export type NewEmployeeMilitary = typeof employeeMilitary.$inferInsert;
export type EmployeeAward       = typeof employeeAwards.$inferSelect;
export type NewEmployeeAward    = typeof employeeAwards.$inferInsert;
export type EmployeeLegalRecord     = typeof employeeLegalRecords.$inferSelect;
export type NewEmployeeLegalRecord  = typeof employeeLegalRecords.$inferInsert;
export type EmployeeWork        = typeof employeeWorks.$inferSelect;
export type NewEmployeeWork     = typeof employeeWorks.$inferInsert;
export type EmployeeChild       = typeof employeeChildren.$inferSelect;
export type NewEmployeeChild    = typeof employeeChildren.$inferInsert;
