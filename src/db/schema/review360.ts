import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, text, integer, boolean, timestamp, date, index, unique,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

import { orgIsolation } from "./rls";
// ── 360° санал (Review 360) ────────────────────────────────────
// Одоогийн гүйцэтгэлийн үнэлгээ (performance_evaluations: self + manager оноо)-НД
// НӨЛӨӨЛӨХГҮЙ бие даасан ДАВХАРГА. Энд олон үнэлэгч (peer/upward/self) ур чадвараар
// үнэлнэ. review_cycle нь performance_evaluations-аас ТУСДАА. Дараа шаардлагатай бол
// performance_evaluation_id nullable FK нэмж холбож болно (одоо оруулахгүй — YAGNI).
//
// ANONYMITY BASELINE (Үе 2-т чухал):
//   review_assignments.reviewer_user_id нь ҮРГЭЛЖ хадгалагдана — зөвхөн давхардал
//   сэргийлэх, засах эрх шалгах, notify-д. Үе 2-ийн ТАЙЛАН query нь reviewer_user_id-г
//   ХЭЗЭЭ Ч буцаахгүй — зөвхөн aggregate (дундаж, тоо). review_cycles.min_responses
//   босго: тухайн relationship-д хариулсан үнэлэгчийн тоо босгоос доош бол
//   тайланд задалж харуулахгүй (нэр хамгаална). Survey-ийн anonymity зарчимтай ижил.

export const REVIEW_CYCLE_STATUS = ["draft", "active", "closed"] as const;
export type ReviewCycleStatus = (typeof REVIEW_CYCLE_STATUS)[number];
export const REVIEW_CYCLE_STATUS_LABELS: Record<ReviewCycleStatus, string> = {
  draft:  "Ноорог",
  active: "Идэвхтэй",
  closed: "Хаагдсан",
};

// self  — subject өөрөө (subject нэмэхэд автомат)
// manager — subject-ийн шууд удирдлага (primary unit-ийн менежер)
// peer  — хамт олон (адил түвшний), удирдлага сонгоно (2–5)
// report — subject-ийн доод ажилтан (subject нь менежер бол)
export const REVIEW_RELATIONSHIP = ["self", "manager", "peer", "report"] as const;
export type ReviewRelationship = (typeof REVIEW_RELATIONSHIP)[number];
export const REVIEW_RELATIONSHIP_LABELS: Record<ReviewRelationship, string> = {
  self:    "Өөрийн үнэлгээ",
  manager: "Удирдлага",
  peer:    "Хамт олон",
  report:  "Дэд ажилтан",
};

// peer үнэлэгчийн тоо (удирдлага сонгоход мөрдөх хязгаар)
export const REVIEW_PEER_MIN = 3; // Q-15 / R360-003: an anonymous group needs ≥3
export const REVIEW_PEER_MAX = 5;
export const REVIEW_MIN_RESPONSES_DEFAULT = 3;

// ── review_competencies — ур чадвар (админ CRUD, org-түвшин) ────

export const reviewCompetencies = pgTable(
  "review_competencies",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name:           varchar("name", { length: 200 }).notNull(),
    description:    text("description"),
    sortOrder:      integer("sort_order").notNull().default(0),
    isActive:       boolean("is_active").notNull().default(true),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("review_competencies_org_sort_idx").on(t.organizationId, t.sortOrder),
  ],
);

// ── review_cycles — 360° мөчлөг (performance_evaluations-аас ТУСДАА) ──

export const reviewCycles = pgTable(
  "review_cycles",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title:          varchar("title", { length: 500 }).notNull(),
    periodStart:    date("period_start").notNull(),
    periodEnd:      date("period_end").notNull(),
    // Нэр хамгаалах босго — тайланд задлах хамгийн бага хариултын тоо (Үе 2).
    minResponses:   integer("min_responses").notNull().default(REVIEW_MIN_RESPONSES_DEFAULT),
    status:         varchar("status", { length: 20 }).notNull().default("draft"),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("review_cycles_org_status_idx").on(t.organizationId, t.status),
    statusCheck("review_cycles_status_check", t.status, REVIEW_CYCLE_STATUS),
  ],
);

// ── review_subjects — үнэлэгдэх ажилтан ────────────────────────

export const reviewSubjects = pgTable(
  "review_subjects",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    cycleId:        uuid("cycle_id").notNull()
      .references(() => reviewCycles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    subjectUserId:  uuid("subject_user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("review_subjects_cycle_user_uq").on(t.cycleId, t.subjectUserId),
    index("review_subjects_cycle_idx").on(t.cycleId),
  ],
);

// ── review_assignments — үнэлэгч томилолт ──────────────────────
// reviewer_user_id ҮРГЭЛЖ хадгална (dedup/эрх/notify). Үе 2-ийн ТАЙЛАН задлахгүй.
// relationship: self бол reviewer=subject; бусад (manager/peer/report)-д reviewer≠subject
// (server баталгаажуулна). Хариулт (competency бүрийн оноо) → review_answers, Үе 2.

export const reviewAssignments = pgTable(
  "review_assignments",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    subjectId:      uuid("subject_id").notNull()
      .references(() => reviewSubjects.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    reviewerUserId: uuid("reviewer_user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    relationship:   varchar("relationship", { length: 20 }).notNull(),
    status:         varchar("status", { length: 20 }).notNull().default("pending"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("review_assignments_subject_reviewer_uq").on(t.subjectId, t.reviewerUserId),
    index("review_assignments_subject_idx").on(t.subjectId),
  ],
);

// ── review_answers — ур чадвар бүрийн оноо (Үе 2) ──────────────
// Нэг assignment (нэг үнэлэгч → нэг subject) дор ур чадвар бүрд нэг оноо (1–5).
// ANONYMITY: тайлан query нь assignment/reviewer-г ХЭЗЭЭ Ч буцаахгүй — зөвхөн aggregate.

export const REVIEW_SCORE_MIN = 1;
export const REVIEW_SCORE_MAX = 5;

export const reviewAnswers = pgTable(
  "review_answers",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    assignmentId:   uuid("assignment_id").notNull()
      .references(() => reviewAssignments.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    competencyId:   uuid("competency_id").notNull()
      .references(() => reviewCompetencies.id, { onDelete: "cascade" }),
    score:          integer("score").notNull(),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("review_answers_assignment_competency_uq").on(t.assignmentId, t.competencyId),
    index("review_answers_assignment_idx").on(t.assignmentId),
  ],
);

// ── review_comments — нээлттэй текст санал (Үе 2) ───────────────
// assignment тус бүр НЭГ мөр (2 ерөнхий текст: давуу тал / сайжруулах). Ур чадвар бүрд БИШ.

export const reviewComments = pgTable(
  "review_comments",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    assignmentId:   uuid("assignment_id").notNull()
      .references(() => reviewAssignments.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    strengths:      text("strengths"),
    improvements:   text("improvements"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("review_comments_assignment_uq").on(t.assignmentId),
  ],
);

// ── Inferred types ─────────────────────────────────────────────

export type ReviewCompetency    = typeof reviewCompetencies.$inferSelect;
export type NewReviewCompetency = typeof reviewCompetencies.$inferInsert;
export type ReviewCycle         = typeof reviewCycles.$inferSelect;
export type NewReviewCycle      = typeof reviewCycles.$inferInsert;
export type ReviewSubject       = typeof reviewSubjects.$inferSelect;
export type ReviewAssignment    = typeof reviewAssignments.$inferSelect;
export type ReviewAnswer        = typeof reviewAnswers.$inferSelect;
export type ReviewComment       = typeof reviewComments.$inferSelect;
