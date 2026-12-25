import { sql } from "drizzle-orm";
import {
  pgTable, uuid, varchar, text, timestamp, date, time, integer, boolean, index, unique, check,
} from "drizzle-orm/pg-core";
import { statusCheck } from "./_status-check";
import { organizations, orgUnits } from "./organizations";
import { users } from "./users";
import { orgIsolation } from "./rls";

/**
 * MP-22 safety reports (hazards, near misses, accidents) and corrective actions. Never deleted. Rules: src/lib/safety/rules.ts.
 * Wording follows the OSH law (2008), the accident registration rule (Government resolution 269 of 2015) and MNS ISO 45001:2018 —
 * sources and the reason for each term: docs/improvement/MP22_SAFETY_TERMS.md. Check there before renaming a label.
 */
export const HSE_KINDS = ["unsafe_condition", "unsafe_act", "near_miss", "accident", "poisoning"] as const;
export type HseKind = (typeof HSE_KINDS)[number];
export const HSE_KIND_LABELS: Record<HseKind, string> = {
  unsafe_condition: "Аюултай нөхцөл",
  unsafe_act:       "Аюулгүй ажиллагааны зөрчил",
  near_miss:        "Осолд дөхсөн тохиолдол",
  accident:         "Үйлдвэрлэлийн осол",
  poisoning:        "Хурц хордлого",
};

/** Risk level: how bad it could get. How bad the harm was is the injury degree. */
export const HSE_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type HseSeverity = (typeof HSE_SEVERITIES)[number];
export const HSE_SEVERITY_LABELS: Record<HseSeverity, string> = {
  low:      "Бага",
  medium:   "Дунд",
  high:     "Өндөр",
  critical: "Маш өндөр",
};

/** The three degrees of the official act (resolution 269, annex 1, field 10). */
export const HSE_INJURY_DEGREES = ["light", "severe", "fatal"] as const;
export type HseInjuryDegree = (typeof HSE_INJURY_DEGREES)[number];
export const HSE_INJURY_DEGREE_LABELS: Record<HseInjuryDegree, string> = {
  light:  "Хөнгөн",
  severe: "Хүнд",
  fatal:  "Нас барсан",
};

export const HSE_REPORT_STATUSES = ["new", "investigating", "action_required", "closed", "rejected"] as const;
export type HseReportStatus = (typeof HSE_REPORT_STATUSES)[number];
export const HSE_REPORT_STATUS_LABELS: Record<HseReportStatus, string> = {
  new:             "Шинэ",
  investigating:   "Судлан бүртгэж буй",
  action_required: "Залруулах арга хэмжээ авч буй",
  closed:          "Хаагдсан",
  rejected:        "Үндэслэлгүй",
};

export const HSE_ACTION_STATUSES = ["open", "done", "returned", "verified", "cancelled"] as const;
export type HseActionStatus = (typeof HSE_ACTION_STATUSES)[number];
export const HSE_ACTION_STATUS_LABELS: Record<HseActionStatus, string> = {
  open:      "Хийх",
  done:      "Шалгах",
  returned:  "Буцаасан",
  verified:  "Баталгаажсан",
  cancelled: "Цуцалсан",
};

export const HSE_EVENT_TYPES = [
  "reported", "assessed", "findings", "injury_added", "injury_removed",
  "action_added", "action_changed", "action_done", "action_returned", "action_verified", "action_cancelled", "closed", "rejected",
] as const;
export type HseEventType = (typeof HSE_EVENT_TYPES)[number];
export const HSE_EVENT_LABELS: Record<HseEventType, string> = {
  reported:         "Мэдээлсэн",
  assessed:         "Үнэлж, хариуцагч томилсон",
  findings:         "Шалтгаан, дүгнэлт бичсэн",
  injury_added:     "Осолдогч бүртгэсэн",
  injury_removed:   "Осолдогчийн бүртгэл хассан",
  action_added:     "Арга хэмжээ нэмсэн",
  action_changed:   "Арга хэмжээг өөрчилсөн",
  action_done:      "Арга хэмжээг хийсэн",
  action_returned:  "Арга хэмжээг буцаасан",
  action_verified:  "Арга хэмжээг баталгаажуулсан",
  action_cancelled: "Арга хэмжээг цуцалсан",
  closed:           "Хаасан",
  rejected:         "Үндэслэлгүй гэж тэмдэглэсэн",
};

const orgRef = () => uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const hseReports = pgTable("hse_reports", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  seqYear:        integer("seq_year").notNull(),
  seqNo:          integer("seq_no").notNull(),
  kind:           varchar("kind", { length: 20 }).notNull(),
  severity:       varchar("severity", { length: 20 }).notNull(),
  status:         varchar("status", { length: 20 }).notNull().default("new"),
  /** Where it happened: decides which unit manager sees it. */
  orgUnitId:      uuid("org_unit_id").references(() => orgUnits.id, { onDelete: "set null" }),
  location:       varchar("location", { length: 300 }).notNull(),
  occurredOn:     date("occurred_on").notNull(),
  /** The 48 hours for the official act run from here. */
  occurredTime:   time("occurred_time"),
  description:    text("description").notNull(),
  /** The reporter asked not to be named: reported_by never leaves the server. */
  hideReporter:   boolean("hide_reporter").notNull().default(false),
  reportedBy:     uuid("reported_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  investigatorId: uuid("investigator_id").references(() => users.id, { onDelete: "restrict" }),
  findings:       text("findings"),
  rejectReason:   text("reject_reason"),
  closedBy:       uuid("closed_by").references(() => users.id, { onDelete: "set null" }),
  closedAt:       ts("closed_at"),
  createdAt:      ts("created_at").notNull().defaultNow(),
  updatedAt:      ts("updated_at").notNull().defaultNow(),
}, (t) => [orgIsolation(),
  unique("hse_reports_org_year_no_unique").on(t.organizationId, t.seqYear, t.seqNo),
  index("hse_reports_org_status_idx").on(t.organizationId, t.status),
  index("hse_reports_org_occurred_idx").on(t.organizationId, t.occurredOn),
  index("hse_reports_reported_by_idx").on(t.reportedBy),
  index("hse_reports_investigator_idx").on(t.investigatorId),
  check("hse_reports_closed_check", sql`${t.status} <> 'closed' OR (${t.findings} IS NOT NULL AND ${t.closedAt} IS NOT NULL)`),
  statusCheck("hse_reports_kind_check", t.kind, HSE_KINDS),
  statusCheck("hse_reports_severity_check", t.severity, HSE_SEVERITIES),
  statusCheck("hse_reports_status_check", t.status, HSE_REPORT_STATUSES),
]);

/** Health data: only hse:manage and the report's investigator read it. */
export const hseInjuries = pgTable("hse_injuries", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  reportId:       uuid("report_id").notNull().references(() => hseReports.id, { onDelete: "cascade" }),
  userId:         uuid("user_id").references(() => users.id, { onDelete: "restrict" }),
  /** An injured person who is not an employee. */
  personName:     varchar("person_name", { length: 200 }),
  degree:         varchar("degree", { length: 20 }).notNull(),
  description:    text("description").notNull(),
  lostDays:       integer("lost_days").notNull().default(0),
  createdBy:      uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      ts("created_at").notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("hse_injuries_report_idx").on(t.reportId),
  check("hse_injuries_person_check", sql`(${t.userId} IS NULL) <> (${t.personName} IS NULL)`),
  check("hse_injuries_lost_days_check", sql`${t.lostDays} BETWEEN 0 AND 3650`),
  statusCheck("hse_injuries_degree_check", t.degree, HSE_INJURY_DEGREES),
]);

export const hseActions = pgTable("hse_actions", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  reportId:       uuid("report_id").notNull().references(() => hseReports.id, { onDelete: "cascade" }),
  title:          varchar("title", { length: 500 }).notNull(),
  assigneeId:     uuid("assignee_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  dueDate:        date("due_date").notNull(),
  status:         varchar("status", { length: 20 }).notNull().default("open"),
  doneNote:       text("done_note"),
  doneAt:         ts("done_at"),
  /** Why it was sent back or cancelled. */
  reason:         text("reason"),
  verifiedBy:     uuid("verified_by").references(() => users.id, { onDelete: "restrict" }),
  verifiedAt:     ts("verified_at"),
  createdBy:      uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt:      ts("created_at").notNull().defaultNow(),
  updatedAt:      ts("updated_at").notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("hse_actions_report_idx").on(t.reportId),
  index("hse_actions_assignee_status_idx").on(t.assigneeId, t.status),
  index("hse_actions_org_status_due_idx").on(t.organizationId, t.status, t.dueDate),
  check("hse_actions_done_check", sql`${t.status} NOT IN ('done', 'verified') OR (${t.doneNote} IS NOT NULL AND ${t.doneAt} IS NOT NULL)`),
  check("hse_actions_verified_check", sql`${t.status} <> 'verified' OR (${t.verifiedBy} IS NOT NULL AND ${t.verifiedAt} IS NOT NULL AND ${t.verifiedBy} <> ${t.assigneeId})`),
  statusCheck("hse_actions_status_check", t.status, HSE_ACTION_STATUSES),
]);

/** Photos of a report (action_id null) or of a finished action. */
export const hsePhotos = pgTable("hse_photos", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  reportId:       uuid("report_id").notNull().references(() => hseReports.id, { onDelete: "cascade" }),
  actionId:       uuid("action_id").references(() => hseActions.id, { onDelete: "cascade" }),
  fileUrl:        text("file_url").notNull(),
  fileSize:       integer("file_size"),
  mimeType:       varchar("mime_type", { length: 120 }),
  uploadedBy:     uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:      ts("created_at").notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("hse_photos_report_idx").on(t.reportId),
  index("hse_photos_action_idx").on(t.actionId),
]);

/** Append-only history of a report and its actions. Never holds health data or a hidden reporter's name. */
export const hseEvents = pgTable("hse_events", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: orgRef(),
  reportId:       uuid("report_id").notNull().references(() => hseReports.id, { onDelete: "cascade" }),
  /** null for a hidden reporter's own report. */
  actorId:        uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  type:           varchar("type", { length: 20 }).notNull(),
  note:           text("note"),
  createdAt:      ts("created_at").notNull().defaultNow(),
}, (t) => [orgIsolation(),
  index("hse_events_report_idx").on(t.reportId, t.createdAt),
  statusCheck("hse_events_type_check", t.type, HSE_EVENT_TYPES),
]);
