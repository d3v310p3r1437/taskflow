import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, text, timestamp, date, integer, boolean, index, check } from "drizzle-orm/pg-core";
import { statusCheck } from "./_status-check";
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";
import { hseActions, hseReports } from "./safety";

/**
 * MP-22 part B: the organization's own check sheets and the inspections done with them. Rules: src/lib/safety/inspection-rules.ts.
 * An inspection copies its questions, so editing a check sheet never changes a past inspection.
 */
export const HSE_INSPECTION_STATUSES = ["draft", "finished"] as const;
export type HseInspectionStatus = (typeof HSE_INSPECTION_STATUSES)[number];
export const HSE_INSPECTION_STATUS_LABELS: Record<HseInspectionStatus, string> = { draft: "Бөглөж буй", finished: "Дууссан" };

/** Every question is worded so that "yes" is the safe answer. */
export const HSE_ANSWERS = ["yes", "no", "na"] as const;
export type HseAnswer = (typeof HSE_ANSWERS)[number];
export const HSE_ANSWER_LABELS: Record<HseAnswer, string> = { yes: "Тийм", no: "Үгүй", na: "Хамаарахгүй" };

const orgRef = () => uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const hseChecklists = pgTable("hse_checklists", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  title:          varchar("title", { length: 200 }).notNull(),
  description:    text("description"),
  isActive:       boolean("is_active").notNull().default(true),
  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      ts("created_at").notNull().defaultNow(),
  updatedAt:      ts("updated_at").notNull().defaultNow(),
}, (t) => [orgIsolation(), index("hse_checklists_org_idx").on(t.organizationId, t.isActive)]);

export const hseChecklistItems = pgTable("hse_checklist_items", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  checklistId:    uuid("checklist_id").notNull().references(() => hseChecklists.id, { onDelete: "cascade" }),
  /** "" = questions without a section heading. */
  section:        varchar("section", { length: 200 }).notNull().default(""),
  question:       varchar("question", { length: 400 }).notNull(),
  orderIndex:     integer("order_index").notNull(),
}, (t) => [orgIsolation(), index("hse_checklist_items_checklist_idx").on(t.checklistId, t.orderIndex)]);

export const hseInspections = pgTable("hse_inspections", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  checklistId:    uuid("checklist_id").notNull().references(() => hseChecklists.id, { onDelete: "restrict" }),
  /** The sheet's name on the day of the inspection. */
  title:          varchar("title", { length: 200 }).notNull(),
  /** Decides which unit manager sees it. */
  orgUnitId:      uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
  location:       varchar("location", { length: 300 }).notNull(),
  inspectedOn:    date("inspected_on").notNull(),
  inspectorId:    uuid("inspector_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  status:         varchar("status", { length: 20 }).notNull().default("draft"),
  finishedAt:     ts("finished_at"),
  /** The safety report that carries the corrective actions of this inspection; made with the first action. */
  reportId:       uuid("report_id").references(() => hseReports.id, { onDelete: "set null" }),
  createdAt:      ts("created_at").notNull().defaultNow(),
  updatedAt:      ts("updated_at").notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("hse_inspections_org_date_idx").on(t.organizationId, t.inspectedOn),
  index("hse_inspections_inspector_status_idx").on(t.inspectorId, t.status),
  index("hse_inspections_checklist_idx").on(t.checklistId),
  index("hse_inspections_report_idx").on(t.reportId),
  check("hse_inspections_finished_check", sql`(${t.status} = 'finished') = (${t.finishedAt} IS NOT NULL)`),
  statusCheck("hse_inspections_status_check", t.status, HSE_INSPECTION_STATUSES),
]);

export const hseInspectionAnswers = pgTable("hse_inspection_answers", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  inspectionId:   uuid("inspection_id").notNull().references(() => hseInspections.id, { onDelete: "cascade" }),
  section:        varchar("section", { length: 200 }).notNull().default(""),
  question:       varchar("question", { length: 400 }).notNull(),
  orderIndex:     integer("order_index").notNull(),
  answer:         varchar("answer", { length: 10 }),
  note:           text("note"),
  /** The corrective action made from this "no". */
  actionId:       uuid("action_id").references(() => hseActions.id, { onDelete: "set null" }),
}, (t) => [orgIsolation(),
  index("hse_inspection_answers_inspection_idx").on(t.inspectionId, t.orderIndex),
  index("hse_inspection_answers_action_idx").on(t.actionId),
  statusCheck("hse_inspection_answers_answer_check", t.answer, HSE_ANSWERS),
]);
