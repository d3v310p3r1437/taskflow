import { and, count, eq, inArray, ne } from "drizzle-orm";
import type { OrgTx } from "@/db/with-org";
import {
  annualLeaveRequests, tasks, fulfillments, meetingAssignmentTargets, quizAttempts, liveSessions,
  crosswords, crosswordAttempts, wordsearchPuzzles, wordsearchAttempts, surveys, reviewCycles,
  serviceRequests, businessTrips, policies, petitions, hseReports, hseActions,
} from "@/db/schema";
import { OPEN_STATUSES as PETITION_OPEN } from "@/lib/petitions/due-date";
import { ACTIVE_REPORTS, UNFINISHED_ACTIONS } from "@/lib/safety/rules";
import { TASK_STATUS } from "@/db/schema/tasks";
import type { ModuleKey } from "./registry";

/**
 * RM-23: «what freezes when this module is switched off» counters shown in the confirm dialog.
 * Read-only, run in the TARGET organization's context. Statuses come from the schema `as const`
 * lists. A module without an entry has no meaningful "open item" concept (chat, files, feed …).
 */
export type OpenItem = { label: string; count: number };
export type OpenItemCounter = (tx: OrgTx, orgId: string) => Promise<OpenItem[]>;

const num = (rows: { n: number }[]): number => rows[0]?.n ?? 0;

// Open = not yet closed out. Derived from TASK_STATUS so a new status is a compile-time decision.
const TASK_DONE: readonly (typeof TASK_STATUS)[number][] = ["closed", "cancelled"];
const TASK_OPEN = TASK_STATUS.filter((s) => !TASK_DONE.includes(s));

export const OPEN_ITEM_COUNTERS: Partial<Record<ModuleKey, OpenItemCounter>> = {
  leave: async (tx, orgId) => [{
    label: "ээлжийн амралтын хүсэлт (хүлээгдэж буй)",
    count: num(await tx.select({ n: count() }).from(annualLeaveRequests)
      .where(and(eq(annualLeaveRequests.organizationId, orgId), eq(annualLeaveRequests.status, "pending")))),
  }],
  trips: async (tx, orgId) => [{
    label: "томилолтын хүсэлт (хүлээгдэж буй)",
    count: num(await tx.select({ n: count() }).from(businessTrips)
      .where(and(eq(businessTrips.organizationId, orgId), eq(businessTrips.status, "pending")))),
  }],
  policies: async (tx, orgId) => [{
    label: "мөрдөж буй дүрэм, журам",
    count: num(await tx.select({ n: count() }).from(policies)
      .where(and(eq(policies.organizationId, orgId), eq(policies.status, "active")))),
  }],
  petitions: async (tx, orgId) => [{
    label: "хариу өгөөгүй өргөдөл, гомдол",
    count: num(await tx.select({ n: count() }).from(petitions)
      .where(and(eq(petitions.organizationId, orgId), inArray(petitions.status, [...PETITION_OPEN])))),
  }],
  safety: async (tx, orgId) => [{
    label: "хаагаагүй зөрчил, ослын мэдээлэл",
    count: num(await tx.select({ n: count() }).from(hseReports)
      .where(and(eq(hseReports.organizationId, orgId), inArray(hseReports.status, [...ACTIVE_REPORTS])))),
  }, {
    label: "дуусаагүй залруулах арга хэмжээ",
    count: num(await tx.select({ n: count() }).from(hseActions)
      .where(and(eq(hseActions.organizationId, orgId), inArray(hseActions.status, [...UNFINISHED_ACTIONS])))),
  }],
  tasks: async (tx, orgId) => [{
    label: "дуусаагүй даалгавар",
    count: num(await tx.select({ n: count() }).from(tasks)
      .where(and(eq(tasks.organizationId, orgId), inArray(tasks.status, TASK_OPEN)))),
  }],
  plans: async (tx, orgId) => [{
    label: "төлөвлөгөөний биелэлтийн тайлан (батлагдахыг хүлээж буй)",
    count: num(await tx.select({ n: count() }).from(fulfillments)
      .where(and(eq(fulfillments.organizationId, orgId), eq(fulfillments.status, "submitted")))),
  }],
  meetings: async (tx, orgId) => [{
    label: "хурлын үүргийн биелэлт (үнэлэгдэхийг хүлээж буй)",
    count: num(await tx.select({ n: count() }).from(meetingAssignmentTargets)
      .where(and(eq(meetingAssignmentTargets.organizationId, orgId), eq(meetingAssignmentTargets.status, "submitted")))),
  }],
  quiz: async (tx, orgId) => [
    {
      label: "дуусаагүй тестийн оролдлого",
      count: num(await tx.select({ n: count() }).from(quizAttempts)
        .where(and(eq(quizAttempts.organizationId, orgId), eq(quizAttempts.status, "in_progress")))),
    },
    {
      label: "дуусаагүй шууд (live) тэмцээн",
      count: num(await tx.select({ n: count() }).from(liveSessions)
        .where(and(eq(liveSessions.organizationId, orgId), ne(liveSessions.status, "finished")))),
    },
  ],
  crossword: async (tx, orgId) => [
    {
      label: "нийтлэгдсэн үгийн сүлжээ",
      count: num(await tx.select({ n: count() }).from(crosswords)
        .where(and(eq(crosswords.organizationId, orgId), eq(crosswords.status, "published")))),
    },
    {
      label: "дуусаагүй үгийн сүлжээний оролдлого",
      count: num(await tx.select({ n: count() }).from(crosswordAttempts)
        .where(and(eq(crosswordAttempts.organizationId, orgId), eq(crosswordAttempts.status, "in_progress")))),
    },
  ],
  wordsearch: async (tx, orgId) => [
    {
      label: "нийтлэгдсэн «Үг олдог» тоглоом",
      count: num(await tx.select({ n: count() }).from(wordsearchPuzzles)
        .where(and(eq(wordsearchPuzzles.organizationId, orgId), eq(wordsearchPuzzles.status, "published")))),
    },
    {
      label: "дуусаагүй «Үг олдог» оролдлого",
      count: num(await tx.select({ n: count() }).from(wordsearchAttempts)
        .where(and(eq(wordsearchAttempts.organizationId, orgId), eq(wordsearchAttempts.status, "in_progress")))),
    },
  ],
  surveys: async (tx, orgId) => [{
    label: "нээлттэй судалгаа",
    count: num(await tx.select({ n: count() }).from(surveys)
      .where(and(eq(surveys.organizationId, orgId), eq(surveys.status, "published")))),
  }],
  review360: async (tx, orgId) => [{
    label: "идэвхтэй 360° санал асуулгын цикл",
    count: num(await tx.select({ n: count() }).from(reviewCycles)
      .where(and(eq(reviewCycles.organizationId, orgId), eq(reviewCycles.status, "active")))),
  }],
  requests: async (tx, orgId) => [{
    label: "шийдэгдээгүй үйлчилгээний хүсэлт",
    count: num(await tx.select({ n: count() }).from(serviceRequests)
      .where(and(eq(serviceRequests.organizationId, orgId), inArray(serviceRequests.status, ["new", "in_progress"])))),
  }],
};
