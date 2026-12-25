/**
 * MP-22 part B — cores of check sheets and inspections, shared by the actions, pages and DB tests. Not "use server".
 * Callers authenticate and check the module; every mutation re-checks the rules inside its transaction, under a lock on the inspection.
 * The corrective actions of an inspection hang on ONE safety report (made with the first action), so finishing, verifying,
 * closing, the summary and the to-do lists of part A work for them unchanged.
 */
import { and, asc, count, desc, eq, gte, inArray, lte, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { orgUnits, users } from "@/db/schema";
import { hseActions, hseReports, type HseActionStatus } from "@/db/schema/safety";
import {
  hseChecklistItems, hseChecklists, hseInspectionAnswers, hseInspections, type HseAnswer, type HseInspectionStatus,
} from "@/db/schema/safety-inspections";
import { addDays } from "@/lib/attendance/dates";
import { ubToday } from "@/lib/utils/tz";
import type { ChecklistInput, StartInspectionInput } from "@/lib/validators/safety-inspections";
import {
  actionFacts, actionsOf, activeUnit, addEvent, factsOf, fail, fullName, insertAction, lockReport, nextNumber, orUndo, Refused, save, stamp, viewerOf,
  type Fail, type Plan, type SafetyChange, type Who,
} from "./core";
import { answerProblems, bySection, canInspect, canInspectUnit, canViewInspection, inspectionRights, scoreOf, type InspectionRights, type Score } from "./inspection-rules";
import { reportActions, safetyNumber } from "./rules";

export const INSPECTION_ERRORS = {
  notFound: "Үзлэг олдсонгүй.",
  sheetNotFound: "Хяналтын хуудас олдсонгүй эсвэл идэвхгүй болсон байна.",
  notAllowed: "Энэ үйлдлийг хийх боломжгүй. Төлөв өөрчлөгдсөн эсвэл танд эрх байхгүй байна.",
  badUnit: "Сонгосон нэгж олдсонгүй.",
  outOfScope: "Зөвхөн өөрийн нэгж, доод нэгжийг сонгоно.",
  future: "Үзлэгийн огноо ирээдүйд байж болохгүй.",
  tooOld: "Нэг жилээс өмнөх үзлэгийг бүртгэх боломжгүй.",
  incomplete: "Бүх асуултад хариулж, «Үгүй» бүрд тайлбар бичнэ үү.",
  notProblem: "Зөвхөн «Үгүй» гэсэн хариултад арга хэмжээ үүсгэнэ.",
  hasAction: "Энэ хариултад арга хэмжээ аль хэдийн үүссэн байна.",
  reportClosed: "Энэ үзлэгийн мэдээлэл хаагдсан тул арга хэмжээ нэмэх боломжгүй.",
} as const;
const no = (key: keyof typeof INSPECTION_ERRORS, field?: string): Fail => ({ ok: false, error: INSPECTION_ERRORS[key], field });

type Row = typeof hseInspections.$inferSelect;
const facts = (r: Row) => ({ ...r, status: r.status as HseInspectionStatus });

// ── Check sheets (hse:manage) ───────────────────────────────────────────────
export type ChecklistRow = { id: string; title: string; isActive: boolean; questions: number; inspections: number };
export async function listChecklists(orgId: string): Promise<ChecklistRow[]> {
  const [rows, items, used] = await Promise.all([
    db.select().from(hseChecklists).where(eq(hseChecklists.organizationId, orgId)).orderBy(desc(hseChecklists.isActive), asc(hseChecklists.title)),
    db.select({ id: hseChecklistItems.checklistId, n: count() }).from(hseChecklistItems).where(eq(hseChecklistItems.organizationId, orgId)).groupBy(hseChecklistItems.checklistId),
    db.select({ id: hseInspections.checklistId, n: count() }).from(hseInspections)
      .where(and(eq(hseInspections.organizationId, orgId), eq(hseInspections.status, "finished"))).groupBy(hseInspections.checklistId),
  ]);
  const of = (list: { id: string; n: number }[], id: string) => list.find((x) => x.id === id)?.n ?? 0;
  return rows.map((r) => ({ id: r.id, title: r.title, isActive: r.isActive, questions: of(items, r.id), inspections: of(used, r.id) }));
}

export type ChecklistDetail = { id: string; title: string; description: string | null; isActive: boolean; sections: { title: string; questions: string[] }[] };
export async function getChecklist(orgId: string, id: string): Promise<ChecklistDetail | null> {
  const [c] = await db.select().from(hseChecklists).where(and(eq(hseChecklists.id, id), eq(hseChecklists.organizationId, orgId))).limit(1);
  if (!c) return null;
  const items = await db.select().from(hseChecklistItems).where(eq(hseChecklistItems.checklistId, id)).orderBy(asc(hseChecklistItems.orderIndex));
  return { id, title: c.title, description: c.description, isActive: c.isActive, sections: bySection(items).map((s) => ({ title: s.section, questions: s.rows.map((r) => r.question) })) };
}

/** Creates or rewrites a sheet. Past and unfinished inspections hold their own copy of the questions. */
export async function saveChecklist(i: Who & { data: ChecklistInput }): Promise<{ ok: true; id: string } | Fail> {
  if (!i.access.manage) return no("notAllowed");
  const { id, title, description, sections } = i.data;
  return orUndo(withOrg(i.orgId, async (tx): Promise<{ ok: true; id: string } | Fail> => {
    const values = { title, description: description ?? null, updatedAt: i.now ?? new Date() };
    const [c] = id
      ? await tx.update(hseChecklists).set(values).where(and(eq(hseChecklists.id, id), eq(hseChecklists.organizationId, i.orgId))).returning({ id: hseChecklists.id })
      : await tx.insert(hseChecklists).values({ ...values, organizationId: i.orgId, createdBy: i.userId }).returning({ id: hseChecklists.id });
    if (!c) return no("sheetNotFound");
    await tx.delete(hseChecklistItems).where(eq(hseChecklistItems.checklistId, c.id));
    await tx.insert(hseChecklistItems).values(sections.flatMap((s) => s.questions.map((question) => ({ section: s.title, question })))
      .map((q, orderIndex) => ({ ...q, orderIndex, organizationId: i.orgId, checklistId: c.id })));
    return { ok: true, id: c.id };
  }));
}

export async function setChecklistActive(i: Who & { id: string; isActive: boolean }): Promise<{ ok: true; title: string } | Fail> {
  if (!i.access.manage) return no("notAllowed");
  const [c] = await withOrg(i.orgId, (tx) => tx.update(hseChecklists).set({ isActive: i.isActive, updatedAt: i.now ?? new Date() })
    .where(and(eq(hseChecklists.id, i.id), eq(hseChecklists.organizationId, i.orgId))).returning({ title: hseChecklists.title }));
  return c ? { ok: true, title: c.title } : no("sheetNotFound");
}

// ── Doing an inspection ─────────────────────────────────────────────────────
export async function startInspection(i: Who & { data: StartInspectionInput }): Promise<{ ok: true; id: string } | Fail> {
  const { checklistId, orgUnitId, location, inspectedOn } = i.data, today = ubToday(i.now ?? new Date());
  if (!canInspect(i.access)) return no("notAllowed");
  if (!canInspectUnit(i.access, orgUnitId ?? null)) return no("outOfScope", "orgUnitId");
  if (inspectedOn > today) return no("future", "inspectedOn");
  if (inspectedOn < addDays(today, -365)) return no("tooOld", "inspectedOn");
  return orUndo(withOrg(i.orgId, async (tx): Promise<{ ok: true; id: string } | Fail> => {
    if (orgUnitId && !(await activeUnit(tx, i.orgId, orgUnitId))) return no("badUnit", "orgUnitId");
    const [c] = await tx.select().from(hseChecklists).where(and(eq(hseChecklists.id, checklistId), eq(hseChecklists.organizationId, i.orgId), eq(hseChecklists.isActive, true))).for("share").limit(1);
    if (!c) return no("sheetNotFound", "checklistId");
    const items = await tx.select().from(hseChecklistItems).where(eq(hseChecklistItems.checklistId, c.id)).orderBy(asc(hseChecklistItems.orderIndex));
    const [row] = await tx.insert(hseInspections).values({ organizationId: i.orgId, checklistId: c.id, title: c.title, orgUnitId: orgUnitId ?? null, location, inspectedOn, inspectorId: i.userId }).returning({ id: hseInspections.id });
    await tx.insert(hseInspectionAnswers).values(items.map(({ section, question, orderIndex }) => ({ organizationId: i.orgId, inspectionId: row.id, section, question, orderIndex })));
    return { ok: true, id: row.id };
  }));
}

async function lockInspection(tx: OrgTx, i: Who, id: string): Promise<Row | null> {
  const [r] = await tx.select().from(hseInspections).where(and(eq(hseInspections.id, id), eq(hseInspections.organizationId, i.orgId))).for("update").limit(1);
  return r && canViewInspection(facts(r), i.access, i.userId) ? r : null;
}
type AnswerInput = { id: string; answer: HseAnswer | null; note: string | null };
async function writeAnswers(tx: OrgTx, inspectionId: string, answers: readonly AnswerInput[]) {
  // The inspection id in the condition: an answer of another inspection is never touched
  for (const a of answers) await tx.update(hseInspectionAnswers).set({ answer: a.answer, note: a.note }).where(and(eq(hseInspectionAnswers.id, a.id), eq(hseInspectionAnswers.inspectionId, inspectionId)));
}

/** Autosave of the draft: anything goes, only finishing asks for completeness. */
export const saveAnswers = (i: Who & { id: string; answers: AnswerInput[] }): Promise<{ ok: true } | Fail> =>
  withOrg(i.orgId, async (tx) => {
    const r = await lockInspection(tx, i, i.id);
    if (!r) return no("notFound");
    if (!inspectionRights(facts(r), i.access, i.userId).edit) return no("notAllowed");
    await writeAnswers(tx, r.id, i.answers);
    await tx.update(hseInspections).set({ updatedAt: i.now ?? new Date() }).where(eq(hseInspections.id, r.id));
    return { ok: true };
  });

export type FinishResult = { ok: true; id: string; title: string; location: string; orgUnitId: string | null; score: Score } | (Fail & { problems?: Record<string, string> });
export const finishInspection = (i: Who & { id: string; answers: AnswerInput[] }): Promise<FinishResult> =>
  withOrg(i.orgId, async (tx): Promise<FinishResult> => {
    const r = await lockInspection(tx, i, i.id), now = i.now ?? new Date();
    if (!r) return no("notFound");
    if (!inspectionRights(facts(r), i.access, i.userId).edit) return no("notAllowed");
    await writeAnswers(tx, r.id, i.answers); // kept even when something is missing: it is still a draft
    const rows = await tx.select().from(hseInspectionAnswers).where(eq(hseInspectionAnswers.inspectionId, r.id));
    const problems = answerProblems(rows.map((a) => ({ id: a.id, answer: a.answer as HseAnswer | null, note: a.note })));
    if (Object.keys(problems).length > 0) return { ...no("incomplete"), problems };
    await tx.update(hseInspections).set({ status: "finished", finishedAt: now, updatedAt: now }).where(eq(hseInspections.id, r.id));
    return { ok: true, id: r.id, title: r.title, location: r.location, orgUnitId: r.orgUnitId, score: scoreOf(rows) };
  });

/** Only a draft can go; a finished inspection is a record. */
export const discardInspection = (i: Who & { id: string }): Promise<{ ok: true; title: string } | Fail> =>
  withOrg(i.orgId, async (tx) => {
    const r = await lockInspection(tx, i, i.id);
    if (!r) return no("notFound");
    if (!inspectionRights(facts(r), i.access, i.userId).discard) return no("notAllowed");
    await tx.delete(hseInspections).where(eq(hseInspections.id, r.id));
    return { ok: true, title: r.title };
  });

/** Turn a "no" into a corrective action. The first one also makes the inspection's safety report, with the inspector as its investigator. */
export async function addInspectionAction(i: Who & { answerId: string } & Plan): Promise<{ ok: true; inspectionId: string; report: SafetyChange } | Fail> {
  const now = i.now ?? new Date(), today = ubToday(now);
  return orUndo(withOrg(i.orgId, async (tx): Promise<{ ok: true; inspectionId: string; report: SafetyChange } | Fail> => {
    const [ref] = await tx.select({ id: hseInspectionAnswers.inspectionId }).from(hseInspectionAnswers).where(and(eq(hseInspectionAnswers.id, i.answerId), eq(hseInspectionAnswers.organizationId, i.orgId))).limit(1);
    const r = ref && (await lockInspection(tx, i, ref.id));
    if (!r) return no("notFound");
    if (!inspectionRights(facts(r), i.access, i.userId).addAction) return no("notAllowed");
    const answers = await tx.select().from(hseInspectionAnswers).where(eq(hseInspectionAnswers.inspectionId, r.id)).orderBy(asc(hseInspectionAnswers.orderIndex));
    const a = answers.find((x) => x.id === i.answerId)!;
    if (a.answer !== "no") return no("notProblem");
    if (a.actionId) return no("hasAction");

    let report = r.reportId ? await lockReport(tx, i.orgId, r.reportId) : null;
    if (report) {
      const viewer = viewerOf(report, i), acts = (await actionsOf(tx, report.id)).map(actionFacts);
      // Whoever may act on the inspection may add to its report while that is open
      if (!reportActions(factsOf(report), { ...viewer, inScope: true }, acts).addAction) return no("reportClosed");
    } else {
      const found = answers.filter((x) => x.answer === "no").map((x) => `- ${x.question} ${x.note ?? ""}`.trim()).join("\n");
      [report] = await tx.insert(hseReports).values({
        organizationId: i.orgId, ...(await nextNumber(tx, i.orgId, today)), kind: "unsafe_condition", severity: "medium", status: "investigating",
        orgUnitId: r.orgUnitId, location: r.location, occurredOn: r.inspectedOn, description: `«${r.title}» үзлэгээр илэрсэн зөрчил:\n${found}`, reportedBy: r.inspectorId, investigatorId: r.inspectorId,
      }).returning();
      await addEvent(tx, i.orgId, report.id, r.inspectorId, "reported", `«${r.title}» үзлэгээр илэрсэн`);
      await tx.update(hseInspections).set({ reportId: report.id, updatedAt: now }).where(eq(hseInspections.id, r.id));
    }
    const step = await insertAction(tx, i, report.id, now);
    if ("ok" in step) throw new Refused(step);
    await tx.update(hseInspectionAnswers).set({ actionId: step.action.id }).where(eq(hseInspectionAnswers.id, a.id));
    const done = await save(tx, i, report, step, now);
    return done.ok ? { ok: true, inspectionId: r.id, report: done.report } : fail("notAllowed");
  }));
}

// ── Reading ─────────────────────────────────────────────────────────────────
/** What this viewer sees; a unit manager's part covers finished ones only (canViewInspection). */
function visibleWhere(v: Who): SQL | undefined {
  if (v.access.manage) return undefined;
  const own = eq(hseInspections.inspectorId, v.userId);
  return v.access.unitIds.size > 0 ? or(own, and(eq(hseInspections.status, "finished"), inArray(hseInspections.orgUnitId, [...v.access.unitIds]))) : own;
}

export type InspectionRow = {
  id: string; title: string; location: string; unit: string | null; inspectedOn: string; inspector: string; status: HseInspectionStatus; score: Score;
  /** Answered questions of all: the progress of a draft. */
  answered: number; total: number;
  /** "No" answers without a corrective action yet. */
  unhandled: number;
};
export const INSPECTION_LIST_LIMIT = 500;

export async function listInspections(v: Who & { status?: HseInspectionStatus; from?: string; to?: string; limit?: number }): Promise<InspectionRow[]> {
  const rows = await db.select({ i: hseInspections, unit: orgUnits.name, lastName: users.lastName, firstName: users.firstName }).from(hseInspections)
    .leftJoin(orgUnits, eq(orgUnits.id, hseInspections.orgUnitId)).innerJoin(users, eq(users.id, hseInspections.inspectorId))
    .where(and(
      eq(hseInspections.organizationId, v.orgId), visibleWhere(v), v.status && eq(hseInspections.status, v.status),
      v.from ? gte(hseInspections.inspectedOn, v.from) : undefined, v.to ? lte(hseInspections.inspectedOn, v.to) : undefined,
    )).orderBy(asc(hseInspections.status), desc(hseInspections.inspectedOn), desc(hseInspections.createdAt)).limit(v.limit ?? INSPECTION_LIST_LIMIT);
  if (rows.length === 0) return [];
  const answers = await db.select({ id: hseInspectionAnswers.inspectionId, answer: hseInspectionAnswers.answer, actionId: hseInspectionAnswers.actionId }).from(hseInspectionAnswers)
    .where(inArray(hseInspectionAnswers.inspectionId, rows.map((r) => r.i.id)));
  const by = Map.groupBy(answers, (a) => a.id);
  return rows.map(({ i, unit, ...u }) => {
    const mine = by.get(i.id) ?? [];
    return {
      id: i.id, title: i.title, location: i.location, unit, inspectedOn: i.inspectedOn, inspector: fullName(u), status: i.status as HseInspectionStatus, score: scoreOf(mine),
      answered: mine.filter((a) => a.answer).length, total: mine.length, unhandled: mine.filter((a) => a.answer === "no" && !a.actionId).length,
    };
  });
}

export const countMyDraftInspections = async (v: { orgId: string; userId: string }): Promise<number> =>
  (await db.select({ n: count() }).from(hseInspections).where(and(eq(hseInspections.organizationId, v.orgId), eq(hseInspections.inspectorId, v.userId), eq(hseInspections.status, "draft"))))[0].n;

export type InspectionAnswer = {
  id: string; section: string; question: string; answer: HseAnswer | null; note: string | null;
  action: { title: string; status: HseActionStatus; assignee: string; dueDate: string } | null;
};
export type InspectionDetail = {
  id: string; title: string; unit: string | null; location: string; inspectedOn: string; inspector: string; status: HseInspectionStatus; finishedAt: string | null;
  report: { id: string; number: string; open: boolean } | null; score: Score; answers: InspectionAnswer[]; rights: InspectionRights;
};
export async function getInspection(v: Who, id: string): Promise<InspectionDetail | null> {
  const [x] = await db.select({ i: hseInspections, unit: orgUnits.name, lastName: users.lastName, firstName: users.firstName, report: hseReports }).from(hseInspections)
    .leftJoin(orgUnits, eq(orgUnits.id, hseInspections.orgUnitId)).innerJoin(users, eq(users.id, hseInspections.inspectorId)).leftJoin(hseReports, eq(hseReports.id, hseInspections.reportId))
    .where(and(eq(hseInspections.id, id), eq(hseInspections.organizationId, v.orgId))).limit(1);
  if (!x || !canViewInspection(facts(x.i), v.access, v.userId)) return null;
  const rows = await db.select({ a: hseInspectionAnswers, act: hseActions, lastName: users.lastName, firstName: users.firstName }).from(hseInspectionAnswers)
    .leftJoin(hseActions, eq(hseActions.id, hseInspectionAnswers.actionId)).leftJoin(users, eq(users.id, hseActions.assigneeId))
    .where(eq(hseInspectionAnswers.inspectionId, id)).orderBy(asc(hseInspectionAnswers.orderIndex));
  const { i, report } = x, open = !!report && report.status !== "closed" && report.status !== "rejected";
  const rights = inspectionRights(facts(i), v.access, v.userId);
  return {
    id, title: i.title, unit: x.unit, location: i.location, inspectedOn: i.inspectedOn, inspector: fullName(x), status: i.status as HseInspectionStatus, finishedAt: stamp(i.finishedAt),
    report: report && { id: report.id, number: safetyNumber(report), open }, score: scoreOf(rows.map((r) => r.a)), rights: { ...rights, addAction: rights.addAction && (!report || open) },
    answers: rows.map(({ a, act, ...u }) => ({
      id: a.id, section: a.section, question: a.question, answer: a.answer as HseAnswer | null, note: a.note,
      action: act && { title: act.title, status: act.status as HseActionStatus, assignee: fullName(u), dueDate: act.dueDate },
    })),
  };
}

// ── Summary (part of /safety/report) ────────────────────────────────────────
export type InspectionSummary = {
  total: number; score: Score; unhandled: number;
  groups: { title: string; rows: { label: string; total: number; score: Score }[] }[];
  rows: InspectionRow[];
};
/** Finished inspections of from..to in the part this viewer manages. */
export async function getInspectionSummary(v: Who & { from: string; to: string }): Promise<InspectionSummary> {
  const all = await listInspections({ ...v, status: "finished", limit: 5000 });
  const sum = (rows: readonly InspectionRow[]): Score => {
    const yes = rows.reduce((n, r) => n + r.score.yes, 0), bad = rows.reduce((n, r) => n + r.score.no, 0), na = rows.reduce((n, r) => n + r.score.na, 0);
    return { yes, no: bad, na, percent: yes + bad === 0 ? null : Math.round((yes / (yes + bad)) * 100) };
  };
  const group = (title: string, label: (r: InspectionRow) => string) => ({
    title, rows: [...Map.groupBy(all, label)].map(([l, rs]) => ({ label: l, total: rs.length, score: sum(rs) })).sort((a, b) => (a.score.percent ?? 101) - (b.score.percent ?? 101) || a.label.localeCompare(b.label)),
  });
  return { total: all.length, score: sum(all), unhandled: all.reduce((n, r) => n + r.unhandled, 0), groups: [group("Нэгжээр", (r) => r.unit ?? "Нэгж заагаагүй"), group("Хяналтын хуудсаар", (r) => r.title)], rows: all };
}
