/** MP-22 who sees and does what — pure, client-safe. The server re-checks it inside every transaction. */
import type { HseActionStatus, HseKind, HseReportStatus } from "@/db/schema/safety";

export const ACTIVE_REPORTS = ["new", "investigating", "action_required"] as const satisfies readonly HseReportStatus[];
/** Unfinished actions: they keep the report from closing. */
export const UNFINISHED_ACTIONS = ["open", "done", "returned"] as const satisfies readonly HseActionStatus[];
/** The assignee has something to do. */
export const TODO_ACTIONS = ["open", "returned"] as const satisfies readonly HseActionStatus[];
const has = <T extends string>(list: readonly T[], v: string) => (list as readonly string[]).includes(v);
export const isActive = (s: HseReportStatus) => has(ACTIVE_REPORTS, s);
export const isUnfinished = (s: HseActionStatus) => has(UNFINISHED_ACTIONS, s);
export const isTodo = (s: HseActionStatus) => has(TODO_ACTIONS, s);

export type ReportFacts = { status: HseReportStatus; kind: HseKind; reportedBy: string; investigatorId: string | null };
export type ActionFacts = { status: HseActionStatus; assigneeId: string };
export type SafetyViewer = {
  userId: string;
  /** hse:manage */
  manage: boolean;
  /** hse:manage:unit covers the report's unit. */
  inScope: boolean;
};

const investigates = (r: ReportFacts, v: SafetyViewer) => r.investigatorId === v.userId;

/** Health data of the injured: hse:manage and the investigator; not the unit manager, not the reporter. */
export const canSeeInjuries = (r: ReportFacts, v: SafetyViewer) => v.manage || investigates(r, v);
/** Findings, history, all actions. The reporter and an action's assignee get only the report and their own part. */
export const canSeeAll = (r: ReportFacts, v: SafetyViewer) => canSeeInjuries(r, v) || v.inScope;
export const canView = (r: ReportFacts, v: SafetyViewer, actions: readonly ActionFacts[]) =>
  canSeeAll(r, v) || r.reportedBy === v.userId || actions.some((a) => a.assigneeId === v.userId);

export type ReportActions = {
  assess: boolean; findings: boolean; injuries: boolean; addAction: boolean; close: boolean; reject: boolean;
};
export function reportActions(r: ReportFacts, v: SafetyViewer, actions: readonly ActionFacts[]): ReportActions {
  const active = isActive(r.status), handles = active && (v.manage || v.inScope), works = handles || (active && investigates(r, v));
  return {
    assess: handles,
    findings: works,
    injuries: active && r.kind === "incident" && canSeeInjuries(r, v),
    addAction: works,
    close: handles && !actions.some((a) => isUnfinished(a.status)),
    reject: handles && r.status !== "action_required" && actions.length === 0,
  };
}

export type ActionRights = { finish: boolean; verify: boolean; change: boolean };
/** Nobody verifies their own work, not even with hse:manage. */
export function actionRights(a: ActionFacts, r: ReportFacts, v: SafetyViewer): ActionRights {
  const active = isActive(r.status), mine = a.assigneeId === v.userId, works = active && canSeeAll(r, v);
  return {
    finish: active && mine && isTodo(a.status),
    verify: works && !mine && a.status === "done",
    change: works && isTodo(a.status),
  };
}

export const HIDDEN_REPORTER = "Нэрээ нууцалсан";
/** Name shown for the reporter: a hidden one only to themselves; without canSeeAll none at all. */
export function reporterLabel(r: ReportFacts & { hideReporter: boolean }, v: SafetyViewer, name: string | null): string | null {
  if (r.reportedBy === v.userId) return r.hideReporter ? `${name ?? ""} (бусдад нууцалсан)`.trim() : name;
  if (!canSeeAll(r, v)) return null;
  return r.hideReporter ? HIDDEN_REPORTER : name;
}

export const safetyNumber = (r: { seqYear: number; seqNo: number }) => `ХБ-${r.seqYear}-${String(r.seqNo).padStart(4, "0")}`;
export const actionOverdue = (a: { status: HseActionStatus; dueDate: string }, today: string) => isTodo(a.status) && a.dueDate < today;
