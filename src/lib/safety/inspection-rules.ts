/** MP-22 part B: who inspects and sees what, when an inspection is complete — pure, client-safe. */
import type { HseAnswer, HseInspectionStatus } from "@/db/schema/safety-inspections";

export type InspectAccess = { manage: boolean; inspect?: boolean; unitIds: ReadonlySet<string> };

/** hse:manage and hse:inspect inspect any unit, a unit manager only their own. */
export const canInspect = (a: InspectAccess) => a.manage || !!a.inspect || a.unitIds.size > 0;
export const canInspectUnit = (a: InspectAccess, unitId: string | null) => a.manage || !!a.inspect || (!!unitId && a.unitIds.has(unitId));

export type InspectionFacts = { status: HseInspectionStatus; inspectorId: string; orgUnitId: string | null };
const inScope = (i: InspectionFacts, a: InspectAccess) => a.manage || (!!i.orgUnitId && a.unitIds.has(i.orgUnitId));
/** An unfinished inspection is nobody's business but the inspector's and hse:manage's. */
export const canViewInspection = (i: InspectionFacts, a: InspectAccess, userId: string) =>
  i.inspectorId === userId || a.manage || (i.status === "finished" && inScope(i, a));

export type InspectionRights = { edit: boolean; discard: boolean; addAction: boolean };
/** Finished is final: the answers never change again. */
export const inspectionRights = (i: InspectionFacts, a: InspectAccess, userId: string): InspectionRights => ({
  edit: i.status === "draft" && i.inspectorId === userId,
  discard: i.status === "draft" && (i.inspectorId === userId || a.manage),
  addAction: i.status === "finished" && (i.inspectorId === userId || inScope(i, a)),
});

export type AnswerFacts = { id: string; answer: HseAnswer | null; note: string | null };
export const NOTE_REQUIRED = "«Үгүй» бол юу болохыг бичнэ үү.";
export const ANSWER_REQUIRED = "Хариултаа сонгоно уу.";
/** What keeps the inspection from being finished, by answer id. */
export function answerProblems(answers: readonly AnswerFacts[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of answers) {
    if (!a.answer) out[a.id] = ANSWER_REQUIRED;
    else if (a.answer === "no" && !a.note?.trim()) out[a.id] = NOTE_REQUIRED;
  }
  return out;
}

export type Score = { yes: number; no: number; na: number; /** % of "yes" among the applicable ones; null: none apply. */ percent: number | null };
export function scoreOf(answers: readonly { answer: string | null }[]): Score {
  const n = (v: HseAnswer) => answers.filter((a) => a.answer === v).length;
  const yes = n("yes"), no = n("no");
  return { yes, no, na: n("na"), percent: yes + no === 0 ? null : Math.round((yes / (yes + no)) * 100) };
}

/** Consecutive rows with the same section, order kept. */
export function bySection<T extends { section: string }>(rows: readonly T[]): { section: string; rows: T[] }[] {
  const out: { section: string; rows: T[] }[] = [];
  for (const r of rows) {
    const last = out.at(-1);
    if (last && last.section === r.section) last.rows.push(r);
    else out.push({ section: r.section, rows: [r] });
  }
  return out;
}

/** Title offered for the corrective action of a "no" (500 = the column's length). */
export const actionTitle = (a: { question: string; note: string | null }) => `${a.note?.trim() || a.question}`.slice(0, 500);
