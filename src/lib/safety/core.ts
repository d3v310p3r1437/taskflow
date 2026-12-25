/**
 * MP-22 safety — cores shared by the server actions, pages, routes and DB tests. Not "use server".
 * Callers authenticate and check the module; every mutation re-checks the rules inside its transaction, under a lock on the report.
 * Injury (health) data leaves this file only through getSafetyReport for canSeeInjuries; a hidden reporter's name only to themselves.
 */
import { and, asc, desc, eq, gte, inArray, lte, max, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { withOrg, type OrgTx } from "@/db/with-org";
import { orgUnits, users } from "@/db/schema";
import {
  hseActions, hseEvents, hseInjuries, hsePhotos, hseReports, HSE_KIND_LABELS, HSE_KINDS, HSE_SEVERITY_LABELS,
  type HseActionStatus, type HseEventType, type HseInjuryDegree, type HseKind, type HseReportStatus, type HseSeverity,
} from "@/db/schema/safety";
import { addDays } from "@/lib/attendance/dates";
import { getUnitScopeIds } from "@/lib/rbac";
import { UPLOAD_PRESETS } from "@/lib/storage";
import { claimUploads } from "@/lib/storage/claim-uploads";
import { formatDate } from "@/lib/utils/format";
import { ubDateTimeOf, ubToday } from "@/lib/utils/tz";
import { usersWithPermission } from "@/server/queries/permission-holders";
import type { CreateSafetyReportInput } from "@/lib/validators/safety";
import {
  ACCIDENT_KINDS, ACTIVE_REPORTS, actDue, actionOverdue, actionRights, canSeeAll, canSeeInjuries, canView, isAccident, reportActions, reporterLabel, safetyNumber, TODO_ACTIONS, UNFINISHED_ACTIONS,
  type ActionRights, type ReportActions, type ReportFacts, type SafetyViewer,
} from "./rules";
import { safetyTotals, type SafetyTotals } from "./summary";
import type { SafetyAccess } from "./scope";

export const SAFETY_ERRORS = {
  notFound: "Мэдээлэл олдсонгүй.",
  notAllowed: "Энэ үйлдлийг хийх боломжгүй. Төлөв өөрчлөгдсөн эсвэл танд эрх байхгүй байна.",
  badFile: "Зураг буруу байна. Дахин хуулна уу.",
  badPerson: "Сонгосон ажилтан идэвхгүй эсвэл энэ байгууллагад бүртгэлгүй байна.",
  badUnit: "Сонгосон нэгж олдсонгүй.",
  outOfScope: "Зөвхөн өөрийн нэгж, доод нэгжийг сонгоно.",
  future: "Болсон огноо, цаг ирээдүйд байж болохгүй.",
  tooOld: "Нэг жилээс өмнөх явдлыг бүртгэх боломжгүй.",
  pastDue: "Хугацаа өнөөдрөөс өмнө байж болохгүй.",
  openActions: "Дуусаагүй залруулах арга хэмжээтэй тул хаах боломжгүй.",
  findingsRequired: "Хаахын өмнө шалтгаан, дүгнэлтээ бичнэ үү.",
  injuriesKept: "Осолдогч бүртгэсэн тул төрлийг зөвхөн «Үйлдвэрлэлийн осол», «Хурц хордлого» болгоно.",
} as const;

export type Fail = { ok: false; error: string; field?: string };
export const fail = (key: keyof typeof SAFETY_ERRORS, field?: string): Fail => ({ ok: false, error: SAFETY_ERRORS[key], field });
export const fullName = (u: { lastName: string | null; firstName: string | null }) => [u.lastName, u.firstName].filter(Boolean).join(" ");
export const stamp = (d: Date | null) => (d ? ubDateTimeOf(d).slice(0, 16) : null);
type Q = OrgTx | typeof db;
type Row = typeof hseReports.$inferSelect;
type ActionRow = typeof hseActions.$inferSelect;
type FileInput = { fileUrl: string; fileName: string };
export type Who = { orgId: string; userId: string; access: SafetyAccess; now?: Date };

export const factsOf = (r: Row): ReportFacts & { hideReporter: boolean } => ({ ...r, status: r.status as HseReportStatus, kind: r.kind as HseKind });
export const actionFacts = (a: ActionRow) => ({ status: a.status as HseActionStatus, assigneeId: a.assigneeId });
export const viewerOf = (r: Row, v: Who): SafetyViewer => ({ userId: v.userId, manage: v.access.manage, inScope: !!r.orgUnitId && v.access.unitIds.has(r.orgUnitId) });
export const actionsOf = (q: Q, reportId: string) => q.select().from(hseActions).where(eq(hseActions.reportId, reportId)).orderBy(asc(hseActions.createdAt));

async function person(tx: OrgTx, orgId: string, userId: string): Promise<string | null> {
  const [u] = await tx.select({ lastName: users.lastName, firstName: users.firstName }).from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, orgId), eq(users.isActive, true))).limit(1);
  return u ? fullName(u) : null;
}
export async function activeUnit(tx: OrgTx, orgId: string, unitId: string): Promise<boolean> {
  const [u] = await tx.select({ id: orgUnits.id }).from(orgUnits)
    .where(and(eq(orgUnits.id, unitId), eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true))).limit(1);
  return !!u;
}

/** Undo the transaction but return a normal answer. */
export class Refused extends Error { constructor(readonly fail: Fail) { super(fail.error); } }
export const orUndo = <T,>(p: Promise<T>): Promise<T | Fail> => p.catch((e) => { if (e instanceof Refused) return e.fail; throw e; });

export const addEvent = (tx: OrgTx, orgId: string, reportId: string, actorId: string | null, type: HseEventType, note?: string | null) =>
  tx.insert(hseEvents).values({ organizationId: orgId, reportId, actorId, type, note: note ?? null });

async function savePhotos(tx: OrgTx, i: { orgId: string; userId: string; reportId: string; actionId?: string; files: readonly FileInput[] }): Promise<Fail | null> {
  const claimed = await claimUploads(tx, { orgId: i.orgId, userId: i.userId, module: "safety", entity: { type: "hse_report", id: i.reportId }, files: i.files, types: UPLOAD_PRESETS.photo });
  if (!claimed) return fail("badFile", "photos");
  if (claimed.length) {
    await tx.insert(hsePhotos).values(claimed.map(({ fileUrl, fileSize, mimeType, uploadedBy }) => ({
      organizationId: i.orgId, reportId: i.reportId, actionId: i.actionId ?? null, fileUrl, fileSize, mimeType, uploadedBy,
    })));
  }
  return null;
}

/** One number at a time per organization and year. */
export async function nextNumber(tx: OrgTx, orgId: string, today: string): Promise<{ seqYear: number; seqNo: number }> {
  const seqYear = Number(today.slice(0, 4));
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`hse-seq:${orgId}:${seqYear}`}))`);
  const [{ last }] = await tx.select({ last: max(hseReports.seqNo) }).from(hseReports)
    .where(and(eq(hseReports.organizationId, orgId), eq(hseReports.seqYear, seqYear)));
  return { seqYear, seqNo: (last ?? 0) + 1 };
}

// ── Reporting ───────────────────────────────────────────────────────────────
export async function createSafetyReport(i: {
  orgId: string; userId: string; data: CreateSafetyReportInput; now?: Date;
}): Promise<{ ok: true; id: string; number: string } | Fail> {
  const { orgId, userId, data: d } = i;
  const now = i.now ?? new Date(), today = ubToday(now);
  if (d.occurredOn > today || (d.occurredTime && `${d.occurredOn} ${d.occurredTime}` > ubDateTimeOf(now).slice(0, 16))) return fail("future", "occurredOn");
  if (d.occurredOn < addDays(today, -365)) return fail("tooOld", "occurredOn");
  return orUndo(withOrg(orgId, async (tx): Promise<{ ok: true; id: string; number: string } | Fail> => {
    if (d.orgUnitId && !(await activeUnit(tx, orgId, d.orgUnitId))) return fail("badUnit", "orgUnitId");
    const { seqYear, seqNo } = await nextNumber(tx, orgId, today);
    const [row] = await tx.insert(hseReports).values({
      organizationId: orgId, seqYear, seqNo, kind: d.kind, severity: d.severity, orgUnitId: d.orgUnitId ?? null, location: d.location,
      occurredOn: d.occurredOn, occurredTime: d.occurredTime ?? null, description: d.description, hideReporter: d.hideReporter, reportedBy: userId,
    }).returning({ id: hseReports.id });
    const bad = await savePhotos(tx, { orgId, userId, reportId: row.id, files: d.photos });
    if (bad) throw new Refused(bad);
    await addEvent(tx, orgId, row.id, d.hideReporter ? null : userId, "reported");
    return { ok: true, id: row.id, number: safetyNumber({ seqYear, seqNo }) };
  }));
}

// ── Handling a report ───────────────────────────────────────────────────────
/** What a finished change tells the caller (notifications, audit log). Holds no health data and no reporter name. */
export type SafetyChange = {
  id: string; number: string; kind: HseKind; severity: HseSeverity; reportedBy: string; investigatorId: string | null; previousInvestigatorId: string | null;
  action?: { id: string; title: string; assigneeId: string; previousAssigneeId: string; createdBy: string; dueDate: string };
};
export type Done = { ok: true; report: SafetyChange } | Fail;
type Step = { patch?: Partial<typeof hseReports.$inferInsert>; action?: ActionRow; event: HseEventType; note?: string | null };

export async function lockReport(tx: OrgTx, orgId: string, id: string): Promise<Row | null> {
  const [r] = await tx.select().from(hseReports).where(and(eq(hseReports.id, id), eq(hseReports.organizationId, orgId))).for("update").limit(1);
  return r ?? null;
}

/** Lock the report, check that `right` is open to this viewer now, then save the patch and its event. */
async function change(i: Who & { id: string }, right: keyof ReportActions, build: (tx: OrgTx, r: Row, actions: ActionRow[], now: Date) => Promise<Step | Fail>): Promise<Done> {
  const now = i.now ?? new Date();
  return orUndo(withOrg(i.orgId, async (tx): Promise<Done> => {
    const r = await lockReport(tx, i.orgId, i.id);
    if (!r) return fail("notFound");
    const actions = await actionsOf(tx, r.id), viewer = viewerOf(r, i);
    if (!canView(factsOf(r), viewer, actions.map(actionFacts))) return fail("notFound"); // a stranger gets the same answer as for a missing one
    if (!reportActions(factsOf(r), viewer, actions.map(actionFacts))[right]) {
      return fail(right === "close" && reportActions(factsOf(r), viewer, []).close ? "openActions" : "notAllowed");
    }
    const out = await build(tx, r, actions, now);
    if ("ok" in out) throw new Refused(out);
    return save(tx, i, r, out, now);
  }));
}

export async function save(tx: OrgTx, i: Who, r: Row, out: Step, now: Date, before?: ActionRow): Promise<Done> {
  const [saved] = await tx.update(hseReports).set({ ...out.patch, updatedAt: now }).where(eq(hseReports.id, r.id)).returning();
  await addEvent(tx, i.orgId, r.id, i.userId, out.event, out.note);
  const a = out.action;
  return {
    ok: true,
    report: {
      id: r.id, number: safetyNumber(r), kind: saved.kind as HseKind, severity: saved.severity as HseSeverity, reportedBy: r.reportedBy,
      investigatorId: saved.investigatorId, previousInvestigatorId: r.investigatorId,
      action: a && { id: a.id, title: a.title, assigneeId: a.assigneeId, previousAssigneeId: before?.assigneeId ?? a.assigneeId, createdBy: a.createdBy, dueDate: a.dueDate },
    },
  };
}

export const assessSafetyReport = (i: Who & { id: string; kind: HseKind; severity: HseSeverity; orgUnitId?: string; investigatorId?: string }) =>
  change(i, "assess", async (tx, r) => {
    const orgUnitId = i.orgUnitId ?? null, investigatorId = i.investigatorId ?? null;
    if (orgUnitId !== r.orgUnitId) {
      if (orgUnitId && !(await activeUnit(tx, i.orgId, orgUnitId))) return fail("badUnit", "orgUnitId");
      if (!i.access.manage && !(orgUnitId && i.access.unitIds.has(orgUnitId))) return fail("outOfScope", "orgUnitId");
    }
    let name: string | null = null;
    if (investigatorId) {
      name = await person(tx, i.orgId, investigatorId);
      if (!name && investigatorId !== r.investigatorId) return fail("badPerson", "investigatorId");
    }
    if (!isAccident(i.kind) && isAccident(r.kind as HseKind)) {
      const [hurt] = await tx.select({ id: hseInjuries.id }).from(hseInjuries).where(eq(hseInjuries.reportId, r.id)).limit(1);
      if (hurt) return fail("injuriesKept", "kind");
    }
    const note = [HSE_KIND_LABELS[i.kind], `эрсдэлийн түвшин: ${HSE_SEVERITY_LABELS[i.severity].toLowerCase()}`, name && `судлах хариуцагч: ${name}`].filter(Boolean).join(", ");
    return { patch: { kind: i.kind, severity: i.severity, orgUnitId, investigatorId, status: r.status === "new" ? "investigating" : r.status }, event: "assessed", note };
  });

export const saveSafetyFindings = (i: Who & { id: string; findings: string }) =>
  change(i, "findings", async (_tx, r) => ({ patch: { findings: i.findings, status: r.status === "new" ? "investigating" : r.status }, event: "findings" }));

export const addInjury = (i: Who & { id: string; injured: { userId?: string; personName?: string; degree: HseInjuryDegree; description: string; lostDays: number } }) =>
  change(i, "injuries", async (tx, r) => {
    const { userId, personName, degree, description, lostDays } = i.injured;
    if (userId && !(await person(tx, i.orgId, userId))) return fail("badPerson", "userId");
    await tx.insert(hseInjuries).values({ organizationId: i.orgId, reportId: r.id, userId: userId ?? null, personName: personName ?? null, degree, description, lostDays, createdBy: i.userId });
    return { event: "injury_added" };
  });

export const removeInjury = (i: Who & { id: string; injuryId: string }) =>
  change(i, "injuries", async (tx, r) => {
    const gone = await tx.delete(hseInjuries).where(and(eq(hseInjuries.id, i.injuryId), eq(hseInjuries.reportId, r.id))).returning({ id: hseInjuries.id });
    return gone.length ? { event: "injury_removed" } : fail("notFound");
  });

export const closeSafetyReport = (i: Who & { id: string }) =>
  change(i, "close", async (_tx, r, _a, now) => (r.findings
    ? { patch: { status: "closed", closedBy: i.userId, closedAt: now }, event: "closed" }
    : fail("findingsRequired")));

export const rejectSafetyReport = (i: Who & { id: string; reason: string }) =>
  change(i, "reject", async () => ({ patch: { status: "rejected", rejectReason: i.reason }, event: "rejected", note: i.reason }));

// ── Corrective actions ──────────────────────────────────────────────────────
export type Plan = { title: string; assigneeId: string; dueDate: string };
export async function planProblem(tx: OrgTx, i: Who & Plan, now: Date, current?: ActionRow): Promise<Fail | string> {
  if (i.dueDate < ubToday(now) && i.dueDate !== current?.dueDate) return fail("pastDue", "dueDate");
  const name = await person(tx, i.orgId, i.assigneeId);
  return name ?? fail("badPerson", "assigneeId");
}

export const addSafetyAction = (i: Who & { id: string } & Plan) =>
  change(i, "addAction", (tx, r, _a, now) => insertAction(tx, i, r.id, now));
/** The step that adds an action; the caller holds the report's lock and has checked the right. */
export async function insertAction(tx: OrgTx, i: Who & Plan, reportId: string, now: Date): Promise<(Step & { action: ActionRow }) | Fail> {
  const name = await planProblem(tx, i, now);
  if (typeof name !== "string") return name;
  const [action] = await tx.insert(hseActions).values({ organizationId: i.orgId, reportId, title: i.title, assigneeId: i.assigneeId, dueDate: i.dueDate, createdBy: i.userId }).returning();
  return { patch: { status: "action_required" }, action, event: "action_added", note: `${i.title} (${name}, ${i.dueDate})` };
}

async function changeAction(
  i: Who & { actionId: string }, right: keyof ActionRights,
  build: (tx: OrgTx, a: ActionRow, now: Date) => Promise<{ patch: Partial<typeof hseActions.$inferInsert>; event: HseEventType; note?: string } | Fail>,
): Promise<Done> {
  const now = i.now ?? new Date();
  return orUndo(withOrg(i.orgId, async (tx): Promise<Done> => {
    const [ref] = await tx.select({ reportId: hseActions.reportId }).from(hseActions).where(and(eq(hseActions.id, i.actionId), eq(hseActions.organizationId, i.orgId))).limit(1);
    const r = ref && (await lockReport(tx, i.orgId, ref.reportId)); // the report's lock also serializes its actions
    if (!r) return fail("notFound");
    const actions = await actionsOf(tx, r.id), viewer = viewerOf(r, i);
    const a = actions.find((x) => x.id === i.actionId);
    if (!a || !(canSeeAll(factsOf(r), viewer) || a.assigneeId === i.userId)) return fail("notFound");
    if (!actionRights(actionFacts(a), factsOf(r), viewer)[right]) return fail("notAllowed");
    const out = await build(tx, a, now);
    if ("ok" in out) throw new Refused(out);
    const [action] = await tx.update(hseActions).set({ ...out.patch, updatedAt: now }).where(eq(hseActions.id, a.id)).returning();
    return save(tx, i, r, { action, event: out.event, note: [action.title, out.note].filter(Boolean).join(": ") }, now, a);
  }));
}

export const changeSafetyAction = (i: Who & { actionId: string } & Plan) =>
  changeAction(i, "change", async (tx, a, now) => {
    const name = await planProblem(tx, i, now, a);
    if (typeof name !== "string") return name;
    return { patch: { title: i.title, assigneeId: i.assigneeId, dueDate: i.dueDate }, event: "action_changed", note: `${name}, ${i.dueDate}` };
  });

export const finishSafetyAction = (i: Who & { actionId: string; note: string; photos: FileInput[] }) =>
  changeAction(i, "finish", async (tx, a, now) => {
    const bad = await savePhotos(tx, { orgId: i.orgId, userId: i.userId, reportId: a.reportId, actionId: a.id, files: i.photos });
    return bad ?? { patch: { status: "done", doneNote: i.note, doneAt: now, reason: null }, event: "action_done", note: i.note };
  });

export const verifySafetyAction = (i: Who & { actionId: string }) =>
  changeAction(i, "verify", async (_tx, _a, now) => ({ patch: { status: "verified", verifiedBy: i.userId, verifiedAt: now }, event: "action_verified" }));

/** The earlier note stays in the history and as the draft of the next one. */
export const returnSafetyAction = (i: Who & { actionId: string; reason: string }) =>
  changeAction(i, "verify", async () => ({ patch: { status: "returned", reason: i.reason, doneAt: null }, event: "action_returned", note: i.reason }));

export const cancelSafetyAction = (i: Who & { actionId: string; reason: string }) =>
  changeAction(i, "change", async () => ({ patch: { status: "cancelled", reason: i.reason }, event: "action_cancelled", note: i.reason }));

// ── Who hears about it ──────────────────────────────────────────────────────
/** hse:manage holders, plus the unit managers whose scope covers the place. */
export async function safetyManagers(orgId: string, unitId: string | null): Promise<string[]> {
  const out = await usersWithPermission(orgId, "hse:manage");
  if (unitId) {
    for (const u of await usersWithPermission(orgId, "hse:manage:unit")) if (!out.includes(u) && (await getUnitScopeIds(u, orgId)).includes(unitId)) out.push(u);
  }
  return out;
}

// ── Reading ─────────────────────────────────────────────────────────────────
/** What this viewer manages; null = everything in the organization, undefined = nothing. */
export function managedWhere(v: Who): SQL | null | undefined {
  if (v.access.manage) return null;
  return v.access.unitIds.size > 0 ? inArray(hseReports.orgUnitId, [...v.access.unitIds]) : undefined;
}

export type SafetyListRow = {
  id: string; number: string; kind: HseKind; severity: HseSeverity; status: HseReportStatus; location: string; unit: string | null; occurredOn: string;
  openActions: number; overdueActions: number;
};
export type SafetyView = "mine" | "investigating" | "open" | "all";
export const SAFETY_LIST_LIMIT = 1000;

/** Lists never name the reporter. `all` is one registration year. */
export async function listSafetyReports(v: Who & { view: SafetyView; year?: number }): Promise<SafetyListRow[]> {
  const today = ubToday(v.now ?? new Date());
  const conds: (SQL | undefined)[] = [eq(hseReports.organizationId, v.orgId)];
  if (v.view === "mine") conds.push(eq(hseReports.reportedBy, v.userId));
  else if (v.view === "investigating") conds.push(eq(hseReports.investigatorId, v.userId), inArray(hseReports.status, [...ACTIVE_REPORTS]));
  else {
    const managed = managedWhere(v);
    if (managed === undefined) return [];
    conds.push(managed ?? undefined, v.view === "all" ? eq(hseReports.seqYear, v.year ?? Number(today.slice(0, 4))) : inArray(hseReports.status, [...ACTIVE_REPORTS]));
  }
  const rows = await db.select({ r: hseReports, unit: orgUnits.name }).from(hseReports).leftJoin(orgUnits, eq(orgUnits.id, hseReports.orgUnitId))
    .where(and(...conds)).orderBy(desc(hseReports.seqYear), desc(hseReports.seqNo)).limit(SAFETY_LIST_LIMIT);
  const pending = rows.length
    ? await db.select().from(hseActions).where(and(inArray(hseActions.reportId, rows.map((x) => x.r.id)), inArray(hseActions.status, [...UNFINISHED_ACTIONS])))
    : [];
  const byReport = Map.groupBy(pending, (a) => a.reportId);
  return rows.map(({ r, unit }) => {
    const acts = byReport.get(r.id) ?? [];
    return {
      id: r.id, number: safetyNumber(r), kind: r.kind as HseKind, severity: r.severity as HseSeverity, status: r.status as HseReportStatus, location: r.location, unit,
      occurredOn: r.occurredOn, openActions: acts.length, overdueActions: acts.filter((a) => actionOverdue({ status: a.status as HseActionStatus, dueDate: a.dueDate }, today)).length,
    };
  });
}

export type SafetyTask = { id: string; reportId: string; number: string; title: string; location: string; dueDate: string; status: HseActionStatus; overdue: boolean };
/** Actions this person must do, the most urgent first. */
export async function listMySafetyTasks(v: { orgId: string; userId: string; now?: Date }): Promise<SafetyTask[]> {
  const today = ubToday(v.now ?? new Date());
  const rows = await db.select({ a: hseActions, seqYear: hseReports.seqYear, seqNo: hseReports.seqNo, location: hseReports.location }).from(hseActions)
    .innerJoin(hseReports, eq(hseReports.id, hseActions.reportId))
    .where(and(eq(hseActions.organizationId, v.orgId), eq(hseActions.assigneeId, v.userId), inArray(hseActions.status, [...TODO_ACTIONS]))).orderBy(asc(hseActions.dueDate));
  return rows.map(({ a, location, ...r }) => {
    const status = a.status as HseActionStatus;
    return { id: a.id, reportId: a.reportId, number: safetyNumber(r), title: a.title, location, dueDate: a.dueDate, status, overdue: actionOverdue({ status, dueDate: a.dueDate }, today) };
  });
}

export async function investigatesAny(orgId: string, userId: string): Promise<boolean> {
  const [r] = await db.select({ id: hseReports.id }).from(hseReports)
    .where(and(eq(hseReports.organizationId, orgId), eq(hseReports.investigatorId, userId), inArray(hseReports.status, [...ACTIVE_REPORTS]))).limit(1);
  return !!r;
}

export type SafetyActionView = {
  id: string; title: string; assigneeId: string; assignee: string; dueDate: string; status: HseActionStatus; overdue: boolean;
  doneNote: string | null; doneAt: string | null; reason: string | null; verifiedBy: string | null; verifiedAt: string | null; photos: string[]; rights: ActionRights;
};
export type SafetyDetail = {
  id: string; number: string; kind: HseKind; severity: HseSeverity; status: HseReportStatus; orgUnitId: string | null; unit: string | null; location: string;
  occurredOn: string; occurredTime: string | null; /** Full viewers of an accident: when the act is due. */ actDue: string | null;
  description: string; createdAt: string; rejectReason: string | null; closedAt: string | null; photos: string[];
  /** null: this viewer does not see who reported it. */
  reporter: string | null;
  /** false: only the report itself and the viewer's own actions are filled in. */
  full: boolean;
  investigatorId: string | null; investigator: string | null; findings: string | null;
  /** null: this viewer may not see health data. */
  injuries: { id: string; person: string; degree: HseInjuryDegree; description: string; lostDays: number }[] | null;
  actions: SafetyActionView[];
  events: { id: string; type: HseEventType; actor: string | null; note: string | null; at: string }[];
  rights: ReportActions;
};

export async function getSafetyReport(v: Who, id: string): Promise<SafetyDetail | null> {
  const [r] = await db.select().from(hseReports).where(and(eq(hseReports.id, id), eq(hseReports.organizationId, v.orgId))).limit(1);
  if (!r) return null;
  const facts = factsOf(r), viewer = viewerOf(r, v), allActions = await actionsOf(db, id);
  if (!canView(facts, viewer, allActions.map(actionFacts))) return null;
  const occurredTime = r.occurredTime?.slice(0, 5) ?? null;
  const full = canSeeAll(facts, viewer), today = ubToday(v.now ?? new Date());
  const shown = full ? allActions : allActions.filter((a) => a.assigneeId === v.userId);
  const seesInjuries = isAccident(facts.kind) && canSeeInjuries(facts, viewer);
  const [events, injuries, photos, [unit]] = await Promise.all([
    full ? db.select().from(hseEvents).where(eq(hseEvents.reportId, id)).orderBy(desc(hseEvents.createdAt)) : Promise.resolve([]),
    seesInjuries ? db.select().from(hseInjuries).where(eq(hseInjuries.reportId, id)).orderBy(asc(hseInjuries.createdAt)) : Promise.resolve([]),
    db.select({ id: hsePhotos.id, actionId: hsePhotos.actionId }).from(hsePhotos).where(eq(hsePhotos.reportId, id)).orderBy(asc(hsePhotos.createdAt)),
    r.orgUnitId ? db.select({ name: orgUnits.name }).from(orgUnits).where(eq(orgUnits.id, r.orgUnitId)) : Promise.resolve([]),
  ]);
  const ids = [...new Set([r.reportedBy, r.investigatorId, ...shown.flatMap((a) => [a.assigneeId, a.verifiedBy]), ...events.map((e) => e.actorId), ...injuries.map((x) => x.userId)].filter((x): x is string => !!x))];
  const names = new Map((await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, fullName(u)]));
  const nameOf = (u: string | null) => (u ? names.get(u) ?? null : null);
  return {
    id, number: safetyNumber(r), kind: facts.kind, severity: r.severity as HseSeverity, status: facts.status, orgUnitId: r.orgUnitId, unit: unit?.name ?? null, location: r.location,
    occurredOn: r.occurredOn, occurredTime, actDue: full && isAccident(facts.kind) ? actDue({ occurredOn: r.occurredOn, occurredTime }) : null, description: r.description, createdAt: stamp(r.createdAt)!, rejectReason: r.rejectReason, closedAt: stamp(r.closedAt),
    photos: photos.filter((p) => !p.actionId).map((p) => p.id),
    reporter: reporterLabel(facts, viewer, nameOf(r.reportedBy)), full,
    investigatorId: full ? r.investigatorId : null, investigator: full ? nameOf(r.investigatorId) : null, findings: full ? r.findings : null,
    injuries: seesInjuries ? injuries.map((x) => ({ id: x.id, person: x.personName ?? nameOf(x.userId) ?? "", degree: x.degree as HseInjuryDegree, description: x.description, lostDays: x.lostDays })) : null,
    actions: shown.map((a) => ({
      id: a.id, title: a.title, assigneeId: a.assigneeId, assignee: nameOf(a.assigneeId) ?? "", dueDate: a.dueDate, status: a.status as HseActionStatus,
      overdue: actionOverdue({ status: a.status as HseActionStatus, dueDate: a.dueDate }, today), doneNote: a.doneNote, doneAt: stamp(a.doneAt), reason: a.reason,
      verifiedBy: nameOf(a.verifiedBy), verifiedAt: stamp(a.verifiedAt), photos: photos.filter((p) => p.actionId === a.id).map((p) => p.id),
      rights: actionRights(actionFacts(a), facts, viewer),
    })),
    events: events.map((e) => ({ id: e.id, type: e.type as HseEventType, actor: nameOf(e.actorId), note: e.note, at: stamp(e.createdAt)! })),
    rights: reportActions(facts, viewer, allActions.map(actionFacts)),
  };
}

/** A photo opens to whoever sees the report; an action's photo not to the reporter or another action's assignee. */
export async function getSafetyPhoto(v: Who, photoId: string): Promise<{ fileUrl: string } | null> {
  const [p] = await db.select().from(hsePhotos).where(and(eq(hsePhotos.id, photoId), eq(hsePhotos.organizationId, v.orgId))).limit(1);
  const report = p && (await getSafetyReport(v, p.reportId));
  if (!report || !(p.actionId ? report.actions.some((a) => a.id === p.actionId) : true)) return null;
  return { fileUrl: p.fileUrl };
}

export type Option = { id: string; name: string };
export async function safetyUnits(orgId: string, access?: SafetyAccess): Promise<Option[]> {
  return db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits)
    .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true), access && !access.manage ? inArray(orgUnits.id, [...access.unitIds]) : undefined)).orderBy(asc(orgUnits.name));
}
export async function safetyPeople(orgId: string): Promise<Option[]> {
  const rows = await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users)
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
    .orderBy(asc(users.lastName), asc(users.firstName));
  return rows.map((u) => ({ id: u.id, name: fullName(u) }));
}

// ── Summary ─────────────────────────────────────────────────────────────────
export type SafetySummary = {
  totals: SafetyTotals;
  actions: { open: number; overdue: number; waiting: number };
  /** Days since the last accident or poisoning of any year; null: none registered. */
  daysSinceAccident: number | null;
  groups: { title: string; rows: (SafetyTotals & { label: string })[] }[];
  reports: { number: string; kind: HseKind; severity: HseSeverity; status: HseReportStatus; unit: string | null; location: string; occurredOn: string; closedAt: string | null }[];
  actionRows: { number: string; title: string; assignee: string; dueDate: string; status: HseActionStatus; overdue: boolean; doneAt: string | null }[];
};

/** What happened from..to in the part this viewer manages. No reporter, description or health data. null: no right. */
export async function getSafetySummary(v: Who & { from: string; to: string }): Promise<SafetySummary | null> {
  const managed = managedWhere(v);
  if (managed === undefined) return null;
  const today = ubToday(v.now ?? new Date());
  const scope = and(eq(hseReports.organizationId, v.orgId), managed ?? undefined);
  const [rows, acts, [last]] = await Promise.all([
    db.select({ r: hseReports, unit: orgUnits.name }).from(hseReports).leftJoin(orgUnits, eq(orgUnits.id, hseReports.orgUnitId))
      .where(and(scope, gte(hseReports.occurredOn, v.from), lte(hseReports.occurredOn, v.to))).orderBy(asc(hseReports.occurredOn), asc(hseReports.seqYear), asc(hseReports.seqNo)),
    // Every unfinished action, plus the finished ones of reports in the period
    db.select({ a: hseActions, seqYear: hseReports.seqYear, seqNo: hseReports.seqNo, lastName: users.lastName, firstName: users.firstName }).from(hseActions)
      .innerJoin(hseReports, eq(hseReports.id, hseActions.reportId)).innerJoin(users, eq(users.id, hseActions.assigneeId))
      .where(and(scope, or(inArray(hseActions.status, [...UNFINISHED_ACTIONS]), and(gte(hseReports.occurredOn, v.from), lte(hseReports.occurredOn, v.to))))).orderBy(asc(hseActions.dueDate)),
    db.select({ d: max(hseReports.occurredOn) }).from(hseReports).where(and(scope, inArray(hseReports.kind, [...ACCIDENT_KINDS]), ne(hseReports.status, "rejected"))),
  ]);
  const all = rows.map(({ r, unit }) => ({ ...r, unit, kind: r.kind as HseKind, severity: r.severity as HseSeverity, status: r.status as HseReportStatus }));
  const group = (title: string, label: (r: (typeof all)[number]) => string, order?: (a: string, b: string) => number) => {
    const out = [...Map.groupBy(all, label)].map(([l, rs]) => ({ label: l, ...safetyTotals(rs) }));
    return { title, rows: out.sort((a, b) => (order ? order(a.label, b.label) : b.total - a.total || a.label.localeCompare(b.label))) };
  };
  const kinds = HSE_KINDS.map((k) => HSE_KIND_LABELS[k]);
  const actionRows = acts.map(({ a, seqYear, seqNo, ...u }) => {
    const status = a.status as HseActionStatus;
    return { number: safetyNumber({ seqYear, seqNo }), title: a.title, assignee: fullName(u), dueDate: a.dueDate, status, overdue: actionOverdue({ status, dueDate: a.dueDate }, today), doneAt: stamp(a.doneAt) };
  });
  return {
    totals: safetyTotals(all),
    actions: {
      open: actionRows.filter((a) => a.status === "open" || a.status === "returned").length,
      overdue: actionRows.filter((a) => a.overdue).length,
      waiting: actionRows.filter((a) => a.status === "done").length,
    },
    daysSinceAccident: last?.d ? Math.round((Date.parse(today) - Date.parse(last.d)) / 86_400_000) : null,
    groups: [
      group("Төрлөөр", (r) => HSE_KIND_LABELS[r.kind], (a, b) => kinds.indexOf(a) - kinds.indexOf(b)),
      group("Нэгжээр", (r) => r.unit ?? "Нэгж заагаагүй"),
      group("Сараар", (r) => r.occurredOn.slice(0, 7), (a, b) => a.localeCompare(b)),
    ],
    reports: all.map((r) => ({ number: safetyNumber(r), kind: r.kind, severity: r.severity, status: r.status, unit: r.unit, location: r.location, occurredOn: formatDate(r.occurredOn), closedAt: stamp(r.closedAt) })),
    actionRows,
  };
}

/** Years with reports (by registration or occurrence), newest first; always includes this year. */
export async function safetyYears(orgId: string, now = new Date()): Promise<number[]> {
  const current = Number(ubToday(now).slice(0, 4));
  const [r] = await db.select({ first: sql<string | null>`min(${hseReports.occurredOn})` }).from(hseReports).where(eq(hseReports.organizationId, orgId));
  const from = r?.first ? Math.min(Number(r.first.slice(0, 4)), current) : current;
  return Array.from({ length: current - from + 1 }, (_, i) => current - i);
}
