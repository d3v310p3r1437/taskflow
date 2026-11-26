import {
  pgTable, uuid, varchar, text, timestamp, date, integer, boolean, unique,
} from "drizzle-orm/pg-core";
import { orgIsolation } from "./rls";
import { organizations } from "./organizations";
import { employeeProfiles } from "./employee-profiles";
import { users } from "./users";

// ── Education level constants ─────────────────────────────────
export const EDUCATION_LEVELS = [
  "suuri",
  "buuren_dund",
  "merjleliin",
  "teknik_merjleliin",
  "diplomiin_deed",
  "ded_bakalavr",
  "bakalavr",
  "magistr",
  "doktor",
] as const;

export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  suuri:             "Суурь боловсрол",
  buuren_dund:       "Бүрэн дунд боловсрол",
  merjleliin:        "Мэргэжлийн боловсрол",
  teknik_merjleliin: "Техникийн болон мэргэжлийн боловсрол",
  diplomiin_deed:    "Дипломын дээд боловсрол",
  ded_bakalavr:      "Дэд бакалавр",
  bakalavr:          "Бакалавр",
  magistr:           "Магистр",
  doktor:            "Доктор",
};

// ── Competency constants (11 fixed keys) ──────────────────────
export const COMPETENCY_KEYS = [
  "ethics",
  "mongolian",
  "law",
  "history_society_culture",
  "digital",
  "critical_thinking",
  "innovation",
  "adaptability",
  "leadership",
  "management",
  "teamwork",
] as const;

export type CompetencyKey = (typeof COMPETENCY_KEYS)[number];

export const COMPETENCY_LABELS: Record<CompetencyKey, string> = {
  ethics:                  "Ёс зүй",
  mongolian:               "Монгол хэл",
  law:                     "Хууль эрх зүй",
  history_society_culture: "Түүх, нийгэм, соёл",
  digital:                 "Цахим чадамж",
  critical_thinking:       "Шүүн тунгаах чадвар",
  innovation:              "Инновацын сэтгэлгээ",
  adaptability:            "Дасан зохицох чадвар",
  leadership:              "Манлайлал",
  management:              "Удирдан зохион байгуулах чадвар",
  teamwork:                "Багаар ажиллах чадвар",
};

// ── Language level constants ──────────────────────────────────
export const LANGUAGE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];
export const LANGUAGE_LEVEL_LABELS: Record<LanguageLevel, string> = {
  beginner:     "Анхан",
  intermediate: "Дунд",
  advanced:     "Ахисан",
};

// ── employee_education ────────────────────────────────────────
export const employeeEducation = pgTable("employee_education", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  level:           varchar("level", { length: 50 }),
  country:         varchar("country", { length: 100 }),
  schoolName:      varchar("school_name", { length: 200 }),
  major:           varchar("major", { length: 200 }),
  enrolledYear:    integer("enrolled_year"),
  graduatedYear:   integer("graduated_year"),
  diplomaNo:       varchar("diploma_no", { length: 100 }),
  hasScholarship:  boolean("has_scholarship").notNull().default(false),
  scholarshipType: varchar("scholarship_type", { length: 200 }),
  thesisTopic:     varchar("thesis_topic", { length: 500 }),
  diplomaFileUrl:  text("diploma_file_url"),
  orderIndex:      integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── employee_trainings ────────────────────────────────────────
export const employeeTrainings = pgTable("employee_trainings", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  trainingName:       varchar("training_name", { length: 300 }).notNull(),
  institution:        varchar("institution", { length: 200 }),
  year:               integer("year"),
  duration:           varchar("duration", { length: 100 }),
  certificateNo:      varchar("certificate_no", { length: 100 }),
  hasScholarship:     boolean("has_scholarship").notNull().default(false),
  scholarshipType:    varchar("scholarship_type", { length: 200 }),
  certificateFileUrl: text("certificate_file_url"),
  orderIndex:         integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── employee_competencies ─────────────────────────────────────
export const employeeCompetencies = pgTable(
  "employee_competencies",
  {
    id:             uuid("id").defaultRandom().primaryKey(),
    employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

    competencyKey: varchar("competency_key", { length: 50 }).notNull(),
    score:         integer("score").notNull().default(1),
    assessedDate:  date("assessed_date"),
    assessedBy:    uuid("assessed_by").references(() => users.id, { onDelete: "set null" }),
    orderIndex:    integer("order_index").notNull().default(0),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(), unique("uq_employee_competency").on(t.employeeId, t.competencyKey)],
);

// ── employee_languages ────────────────────────────────────────
export const employeeLanguages = pgTable("employee_languages", {
  id:             uuid("id").defaultRandom().primaryKey(),
  employeeId:     uuid("employee_id").notNull().references(() => employeeProfiles.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),

  language:   varchar("language", { length: 100 }).notNull(),
  listening:  varchar("listening",  { length: 20 }),
  speaking:   varchar("speaking",   { length: 20 }),
  reading:    varchar("reading",    { length: 20 }),
  writing:    varchar("writing",    { length: 20 }),
  examName:   varchar("exam_name",  { length: 200 }),
  examScore:  varchar("exam_score", { length: 100 }),
  examDate:   date("exam_date"),
  orderIndex: integer("order_index").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── Inferred types ────────────────────────────────────────────
export type EmployeeEducation  = typeof employeeEducation.$inferSelect;
export type EmployeeTraining   = typeof employeeTrainings.$inferSelect;
export type EmployeeCompetency = typeof employeeCompetencies.$inferSelect;
export type EmployeeLanguage   = typeof employeeLanguages.$inferSelect;
