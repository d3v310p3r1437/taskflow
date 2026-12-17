"use server";

/**
 * RM-01a — planning module: plans → items (tree) → fulfilment reports.
 * Managers (plan:manage / plan:manage:unit) build and activate plans and review reports; the owner
 * and collaborators of an item report its fulfilment. Approved reports feed RM-01b's composite score.
 */

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  plans, planItems, planItemCollaborators, fulfillments,
  type PlanPeriodType, type PlanStatus, type PlanItemStatus, type FulfillmentStatus,
} from "@/db/schema/plans";
import { users } from "@/db/schema/users";
import { orgUnits } from "@/db/schema/organizations";
import { requireSession, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { notify, notifyMany } from "@/lib/notify";
import { expectTransitioned, isStaleStateError } from "@/lib/state-guard";
import {
  planPeriodDates, planPeriodLabel, fulfillmentPercentage, weightProblems, checkPlanTransition,
  checkItemEdit, checkReport, checkReview, itemStatusAfter,
} from "@/lib/plans/rules";
import { resolvePlanScope, isPlanManager, canManagePlanUnit, filterAssignableUsers, planManagerIds, planAudience, type PlanScope } from "@/lib/plans/scope";
import { signalLive } from "@/lib/live-signal";
import { asOrg } from "@/db/org-routing";
import { planFormSchema, planItemSchema, fulfillmentSchema, fulfillmentReviewSchema } from "@/lib/validators/plans";
import { zodFieldErrors, actionErrorMessage, logActionError, type ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

const FORBIDDEN = "Эрх хүрэлцэхгүй байна.";
const NOT_FOUND = "Төлөвлөгөө олдсонгүй.";
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const num = (v: string | null) => (v == null ? null : Number(v));
const fullName = (u: { lastName: string | null; firstName: string | null }) =>
  [u.lastName ? `${u.lastName.charAt(0)}.` : "", u.firstName ?? ""].join("").trim() || "—";

function fail(action: string, err: unknown, fallback: string): { ok: false; error: string } {
  if (isStaleStateError(err)) return { ok: false, error: actionErrorMessage(err) };
  if (err instanceof AuthError) return { ok: false, error: err.code === "FORBIDDEN" ? FORBIDDEN : actionErrorMessage(err) };
  const code = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
  if (code === "23505") return { ok: false, error: "Өөр хэрэглэгч зэрэг хадгаллаа. Хуудсаа шинэчлээд дахин оролдоно уу." };
  logActionError(action, err);
  return { ok: false, error: fallback };
}

/**
 * Realtime: every open /plans page of the plan's audience re-reads itself (content-free signal).
 * `extra` = people who just lost access (removed owner / collaborator, deleted item); `formerUnitId`
 * = the unit a draft plan just moved away from (its managers lose the plan). Runs after the response
 * inside asOrg — the request's org context is gone by then.
 */
function signalPlan(orgId: string, planId: string, orgUnitId: string | null, extra: string[] = [], formerUnitId?: string | null) {
  void asOrg(orgId, async () => {
    const [ids, former] = await Promise.all([
      planAudience(orgId, planId, orgUnitId),
      formerUnitId !== undefined && formerUnitId !== orgUnitId ? planManagerIds(orgId, formerUnitId) : Promise.resolve([]),
    ]);
    signalLive([...ids, ...former, ...extra], "plan");
  }).catch((err) => logActionError("signalPlan", err));
}

function revalidatePlans(planId?: string) {
  revalidatePath("/plans");
  if (planId) revalidatePath(`/plans/${planId}`);
}

async function ctx() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const scope = await resolvePlanScope(session.user.id, orgId);
  return { session, orgId, scope };
}

async function loadPlan(id: string, orgId: string) {
  if (!isUuid(id)) return null;
  const [p] = await db.select().from(plans).where(and(eq(plans.id, id), eq(plans.organizationId, orgId))).limit(1);
  return p ?? null;
}

// ── Types ─────────────────────────────────────────────────────

export type PlanListItem = {
  id: string; title: string; unitName: string | null; periodLabel: string;
  status: PlanStatus; itemCount: number; avgApprovedPct: number | null; pendingReviewCount: number;
};

export type PlanItemNode = {
  id: string; parentId: string | null; title: string; description: string | null;
  baseline: string | null; targetDescription: string | null; targetValue: number | null; unitOfMeasure: string | null;
  weight: number; orderIndex: number; status: PlanItemStatus; dueDate: string | null;
  ownerId: string | null; ownerName: string | null;
  collaborators: { id: string; name: string }[];
  approvedPct: number | null;            // latest approved report
  openStatus: FulfillmentStatus | null;  // draft / submitted report, if any
};

export type PlanDetail = {
  id: string; title: string; description: string | null; orgUnitId: string | null; unitName: string | null;
  periodType: PlanPeriodType; periodYear: number; periodQuarter: number | null; periodMonth: number | null;
  periodLabel: string; startDate: string; endDate: string; status: PlanStatus; usesWeighting: boolean;
  canManage: boolean; items: PlanItemNode[]; weightProblems: { parentId: string | null; sum: number }[];
};

export type MyPlanItem = {
  id: string; title: string; planId: string; planTitle: string; periodLabel: string; planStatus: PlanStatus;
  role: "owner" | "collaborator"; targetDescription: string | null; targetValue: number | null; unitOfMeasure: string | null;
  dueDate: string | null; status: PlanItemStatus; approvedPct: number | null;
  open: { id: string; status: FulfillmentStatus; actualValue: number | null; percentage: number; note: string | null } | null;
  lastRejectedNote: string | null;
};

export type ReviewQueueItem = {
  id: string; planId: string; planTitle: string; itemTitle: string; reporterName: string;
  targetValue: number | null; unitOfMeasure: string | null; actualValue: number | null; percentage: number;
  note: string | null; reportedAt: Date | null;
};

export type PlanPageInfo = {
  canManage: boolean; canManageOrg: boolean;
  units: { id: string; name: string }[];
  pendingReviewCount: number;
};

// ── Read ──────────────────────────────────────────────────────

/** Units a manager may create plans for, plus the review badge count. */
export async function getPlanPageInfo(): Promise<ActionResult<PlanPageInfo>> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    if (!isPlanManager(scope)) return { ok: true, data: { canManage: false, canManageOrg: false, units: [], pendingReviewCount: 0 } };
    const unitRows = await db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits)
      .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true))).orderBy(asc(orgUnits.name));
    const units = scope.hasManage ? unitRows : unitRows.filter((u) => scope.unitScope?.has(u.id));
    const queue = await reviewQueueRows(orgId, scope, session.user.id);
    return { ok: true, data: { canManage: true, canManageOrg: scope.hasManage, units, pendingReviewCount: queue.length } };
  } catch (err) {
    return fail("getPlanPageInfo", err, "Мэдээлэл ачаалахад алдаа гарлаа.");
  }
}

export async function getPlans(): Promise<ActionResult<PlanListItem[]>> {
  await requireModule("plans");
  try {
    const { orgId, scope } = await ctx();
    if (!isPlanManager(scope)) return { ok: true, data: [] };
    const rows = await db
      .select({
        id: plans.id, title: plans.title, orgUnitId: plans.orgUnitId, unitName: orgUnits.name,
        periodType: plans.periodType, periodYear: plans.periodYear, periodQuarter: plans.periodQuarter, periodMonth: plans.periodMonth,
        status: plans.status,
      })
      .from(plans).leftJoin(orgUnits, eq(orgUnits.id, plans.orgUnitId))
      .where(eq(plans.organizationId, orgId))
      .orderBy(desc(plans.periodYear), desc(plans.createdAt));
    const visible = rows.filter((r) => canManagePlanUnit(scope, r.orgUnitId));
    const ids = visible.map((r) => r.id);
    // One row per item (latest approved % + pending flag), then aggregated per plan — no join fan-out.
    const stats = ids.length === 0 ? [] : await db
      .select({
        planId: planItems.planId,
        itemCount: sql<number>`count(*)::int`,
        // Leaf items only (a parent is the sum of its children); an item without an approved report counts as 0.
        avgPct: sql<string | null>`avg(coalesce((select f.percentage from fulfillments f where f.plan_item_id = ${planItems.id}
                                         and f.status = 'approved' order by f.reviewed_at desc nulls last limit 1), 0))
                                   filter (where not exists (select 1 from plan_items c where c.parent_id = ${planItems.id}))`,
        pending: sql<number>`count(*) filter (where exists (select 1 from fulfillments f where f.plan_item_id = ${planItems.id}
                                                             and f.status = 'submitted'))::int`,
      })
      .from(planItems)
      .where(inArray(planItems.planId, ids))
      .groupBy(planItems.planId);
    const byPlan = new Map(stats.map((s) => [s.planId, s]));
    return {
      ok: true,
      data: visible.map((r) => {
        const s = byPlan.get(r.id);
        return {
          id: r.id, title: r.title, unitName: r.unitName,
          periodLabel: planPeriodLabel(r.periodType as PlanPeriodType, r.periodYear, r.periodQuarter, r.periodMonth),
          status: r.status as PlanStatus, itemCount: s?.itemCount ?? 0,
          avgApprovedPct: s?.avgPct != null ? Math.round(Number(s.avgPct) * 10) / 10 : null,
          pendingReviewCount: s?.pending ?? 0,
        };
      }),
    };
  } catch (err) {
    return fail("getPlans", err, "Төлөвлөгөө ачаалахад алдаа гарлаа.");
  }
}

/** Plan detail — for its managers, and read-only for anyone owning / collaborating on an item. */
export async function getPlan(id: string): Promise<ActionResult<PlanDetail>> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    const p = await loadPlan(id, orgId);
    if (!p) return { ok: false, error: NOT_FOUND };
    const canManage = canManagePlanUnit(scope, p.orgUnitId);

    const items = await db
      .select({
        id: planItems.id, parentId: planItems.parentId, title: planItems.title, description: planItems.description,
        baseline: planItems.baseline, targetDescription: planItems.targetDescription, targetValue: planItems.targetValue,
        unitOfMeasure: planItems.unitOfMeasure, weight: planItems.weight, orderIndex: planItems.orderIndex,
        status: planItems.status, dueDate: planItems.dueDate, ownerId: planItems.ownerId,
        ownerLast: users.lastName, ownerFirst: users.firstName,
      })
      .from(planItems).leftJoin(users, eq(users.id, planItems.ownerId))
      .where(and(eq(planItems.planId, p.id), eq(planItems.organizationId, orgId)))
      .orderBy(asc(planItems.orderIndex), asc(planItems.createdAt));
    const itemIds = items.map((i) => i.id);

    const collabs = itemIds.length === 0 ? [] : await db
      .select({ itemId: planItemCollaborators.planItemId, id: users.id, lastName: users.lastName, firstName: users.firstName })
      .from(planItemCollaborators).innerJoin(users, eq(users.id, planItemCollaborators.userId))
      .where(inArray(planItemCollaborators.planItemId, itemIds));

    if (!canManage) {
      const involved = items.some((i) => i.ownerId === session.user.id) || collabs.some((c) => c.id === session.user.id);
      if (!involved || p.status === "draft") return { ok: false, error: FORBIDDEN };
    }

    const reports = itemIds.length === 0 ? [] : await db
      .select({ itemId: fulfillments.planItemId, status: fulfillments.status, percentage: fulfillments.percentage, reviewedAt: fulfillments.reviewedAt })
      .from(fulfillments).where(inArray(fulfillments.planItemId, itemIds))
      .orderBy(desc(fulfillments.reviewedAt));
    const approved = new Map<string, number>();
    const open = new Map<string, FulfillmentStatus>();
    for (const r of reports) {
      if (r.status === "approved" && !approved.has(r.itemId)) approved.set(r.itemId, Number(r.percentage));
      if (r.status === "draft" || r.status === "submitted") open.set(r.itemId, r.status as FulfillmentStatus);
    }

    const nodes: PlanItemNode[] = items.map((i) => ({
      id: i.id, parentId: i.parentId, title: i.title, description: i.description, baseline: i.baseline,
      targetDescription: i.targetDescription, targetValue: num(i.targetValue), unitOfMeasure: i.unitOfMeasure,
      weight: Number(i.weight), orderIndex: i.orderIndex, status: i.status as PlanItemStatus, dueDate: i.dueDate,
      ownerId: i.ownerId, ownerName: i.ownerId ? fullName({ lastName: i.ownerLast, firstName: i.ownerFirst }) : null,
      collaborators: collabs.filter((c) => c.itemId === i.id).map((c) => ({ id: c.id, name: fullName(c) })),
      approvedPct: approved.get(i.id) ?? null,
      openStatus: open.get(i.id) ?? null,
    }));

    const [unit] = p.orgUnitId ? await db.select({ name: orgUnits.name }).from(orgUnits).where(eq(orgUnits.id, p.orgUnitId)).limit(1) : [];
    return {
      ok: true,
      data: {
        id: p.id, title: p.title, description: p.description, orgUnitId: p.orgUnitId, unitName: unit?.name ?? null,
        periodType: p.periodType as PlanPeriodType, periodYear: p.periodYear, periodQuarter: p.periodQuarter, periodMonth: p.periodMonth,
        periodLabel: planPeriodLabel(p.periodType as PlanPeriodType, p.periodYear, p.periodQuarter, p.periodMonth),
        startDate: p.startDate, endDate: p.endDate, status: p.status as PlanStatus, usesWeighting: p.usesWeighting,
        canManage, items: nodes,
        weightProblems: p.usesWeighting ? weightProblems(nodes.map((n) => ({ id: n.id, parentId: n.parentId, weight: n.weight }))) : [],
      },
    };
  } catch (err) {
    return fail("getPlan", err, "Төлөвлөгөө ачаалахад алдаа гарлаа.");
  }
}

/** People who may be assigned in this plan (its unit + sub-units; everyone for an org-level plan). */
export async function getPlanAssignableUsers(planId: string): Promise<ActionResult<{ id: string; name: string }[]>> {
  await requireModule("plans");
  try {
    const { orgId, scope } = await ctx();
    const p = await loadPlan(planId, orgId);
    if (!p) return { ok: false, error: NOT_FOUND };
    if (!canManagePlanUnit(scope, p.orgUnitId)) return { ok: false, error: FORBIDDEN };
    const rows = await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName }).from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true))).orderBy(asc(users.firstName));
    const allowed = new Set(await filterAssignableUsers(rows.map((r) => r.id), p.orgUnitId, orgId));
    return { ok: true, data: rows.filter((r) => allowed.has(r.id)).map((r) => ({ id: r.id, name: `${r.lastName ?? ""} ${r.firstName ?? ""}`.trim() })) };
  } catch (err) {
    return fail("getPlanAssignableUsers", err, "Хэрэглэгч ачаалахад алдаа гарлаа.");
  }
}

/** «Миний зорилтууд»: items of active / closed plans the user owns or collaborates on. */
export async function getMyPlanItems(): Promise<ActionResult<MyPlanItem[]>> {
  try {
    await requireModule("plans");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const me = session.user.id;
    const collabItemIds = (await db.select({ id: planItemCollaborators.planItemId }).from(planItemCollaborators)
      .where(and(eq(planItemCollaborators.userId, me), eq(planItemCollaborators.organizationId, orgId)))).map((r) => r.id);

    const rows = await db
      .select({
        id: planItems.id, title: planItems.title, ownerId: planItems.ownerId, targetDescription: planItems.targetDescription,
        targetValue: planItems.targetValue, unitOfMeasure: planItems.unitOfMeasure, dueDate: planItems.dueDate, status: planItems.status,
        planId: plans.id, planTitle: plans.title, planStatus: plans.status,
        periodType: plans.periodType, periodYear: plans.periodYear, periodQuarter: plans.periodQuarter, periodMonth: plans.periodMonth,
      })
      .from(planItems).innerJoin(plans, eq(plans.id, planItems.planId))
      .where(and(
        eq(planItems.organizationId, orgId),
        inArray(plans.status, ["active", "closed"]),
        collabItemIds.length > 0 ? or(eq(planItems.ownerId, me), inArray(planItems.id, collabItemIds)) : eq(planItems.ownerId, me),
      ))
      .orderBy(desc(plans.periodYear), asc(plans.title), asc(planItems.orderIndex));
    const ids = rows.map((r) => r.id);
    const reports = ids.length === 0 ? [] : await db
      .select({
        id: fulfillments.id, itemId: fulfillments.planItemId, status: fulfillments.status, actualValue: fulfillments.actualValue,
        percentage: fulfillments.percentage, note: fulfillments.note, reviewNote: fulfillments.reviewNote, reviewedAt: fulfillments.reviewedAt,
      })
      .from(fulfillments).where(inArray(fulfillments.planItemId, ids)).orderBy(desc(fulfillments.updatedAt));

    return {
      ok: true,
      data: rows.map((r) => {
        const mine = reports.filter((f) => f.itemId === r.id);
        const open = mine.find((f) => f.status === "draft" || f.status === "submitted");
        const approved = mine.find((f) => f.status === "approved");
        const rejected = mine.find((f) => f.status === "rejected");
        return {
          id: r.id, title: r.title, planId: r.planId, planTitle: r.planTitle, planStatus: r.planStatus as PlanStatus,
          periodLabel: planPeriodLabel(r.periodType as PlanPeriodType, r.periodYear, r.periodQuarter, r.periodMonth),
          role: r.ownerId === me ? "owner" : "collaborator",
          targetDescription: r.targetDescription, targetValue: num(r.targetValue), unitOfMeasure: r.unitOfMeasure,
          dueDate: r.dueDate, status: r.status as PlanItemStatus, approvedPct: approved ? Number(approved.percentage) : null,
          open: open ? { id: open.id, status: open.status as FulfillmentStatus, actualValue: num(open.actualValue), percentage: Number(open.percentage), note: open.note } : null,
          lastRejectedNote: !open && rejected && (!approved || (rejected.reviewedAt ?? 0) > (approved.reviewedAt ?? 0)) ? rejected.reviewNote : null,
        };
      }),
    };
  } catch (err) {
    return fail("getMyPlanItems", err, "Зорилт ачаалахад алдаа гарлаа.");
  }
}

async function reviewQueueRows(orgId: string, scope: PlanScope, me: string) {
  const rows = await db
    .select({
      id: fulfillments.id, planId: plans.id, planTitle: plans.title, orgUnitId: plans.orgUnitId, itemTitle: planItems.title,
      lastName: users.lastName, firstName: users.firstName, targetValue: planItems.targetValue, unitOfMeasure: planItems.unitOfMeasure,
      actualValue: fulfillments.actualValue, percentage: fulfillments.percentage, note: fulfillments.note, reportedAt: fulfillments.reportedAt,
      reportedBy: fulfillments.reportedBy,
    })
    .from(fulfillments)
    .innerJoin(planItems, eq(planItems.id, fulfillments.planItemId))
    .innerJoin(plans, eq(plans.id, planItems.planId))
    .innerJoin(users, eq(users.id, fulfillments.reportedBy))
    .where(and(eq(fulfillments.organizationId, orgId), eq(fulfillments.status, "submitted")))
    .orderBy(asc(fulfillments.reportedAt));
  // Own reports are never one's own to decide (no self-approval).
  return rows.filter((r) => r.reportedBy !== me && canManagePlanUnit(scope, r.orgUnitId));
}

export async function getReviewQueue(): Promise<ActionResult<ReviewQueueItem[]>> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    if (!isPlanManager(scope)) return { ok: true, data: [] };
    const rows = await reviewQueueRows(orgId, scope, session.user.id);
    return {
      ok: true,
      data: rows.map((r) => ({
        id: r.id, planId: r.planId, planTitle: r.planTitle, itemTitle: r.itemTitle,
        reporterName: `${r.lastName ?? ""} ${r.firstName ?? ""}`.trim(),
        targetValue: num(r.targetValue), unitOfMeasure: r.unitOfMeasure, actualValue: num(r.actualValue),
        percentage: Number(r.percentage), note: r.note, reportedAt: r.reportedAt,
      })),
    };
  } catch (err) {
    return fail("getReviewQueue", err, "Хянах жагсаалт ачаалахад алдаа гарлаа.");
  }
}

// ── Plans ─────────────────────────────────────────────────────

export async function createPlan(raw: unknown): Promise<ActionResult<{ id: string }>> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    const parsed = planFormSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const d = parsed.data;
    if (!canManagePlanUnit(scope, d.orgUnitId)) return { ok: false, error: FORBIDDEN };
    if (d.orgUnitId) {
      const [u] = await db.select({ id: orgUnits.id }).from(orgUnits)
        .where(and(eq(orgUnits.id, d.orgUnitId), eq(orgUnits.organizationId, orgId))).limit(1);
      if (!u) return { ok: false, error: "Нэгж олдсонгүй.", fieldErrors: { orgUnitId: "Нэгж олдсонгүй." } };
    }
    const q = d.periodType === "quarterly" ? d.periodQuarter : null;
    const mo = d.periodType === "monthly" ? d.periodMonth : null;
    const { start, end } = planPeriodDates(d.periodType, d.periodYear, q, mo);
    const [row] = await db.insert(plans).values({
      organizationId: orgId, orgUnitId: d.orgUnitId, title: d.title, description: d.description,
      periodType: d.periodType, periodYear: d.periodYear, periodQuarter: q, periodMonth: mo,
      startDate: start, endDate: end, usesWeighting: d.usesWeighting, createdBy: session.user.id,
    }).returning({ id: plans.id });
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "plan.created", targetType: "plan", targetId: row.id, targetLabel: d.title, summary: `Төлөвлөгөө "${d.title}" үүсгэлээ`,
    });
    signalPlan(orgId, row.id, d.orgUnitId);
    revalidatePlans();
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    return fail("createPlan", err, "Төлөвлөгөө үүсгэхэд алдаа гарлаа.");
  }
}

/** Title / description always (until closed); period, unit and weighting only while draft. */
export async function updatePlan(id: string, raw: unknown): Promise<ActionResult> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    const p = await loadPlan(id, orgId);
    if (!p) return { ok: false, error: NOT_FOUND };
    if (!canManagePlanUnit(scope, p.orgUnitId)) return { ok: false, error: FORBIDDEN };
    if (p.status === "closed") return { ok: false, error: "Хаагдсан төлөвлөгөөг засах боломжгүй." };
    const parsed = planFormSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const d = parsed.data;
    const set: Partial<typeof plans.$inferInsert> = { title: d.title, description: d.description, updatedAt: new Date() };
    if (p.status === "draft") {
      if (!canManagePlanUnit(scope, d.orgUnitId)) return { ok: false, error: FORBIDDEN };
      const q = d.periodType === "quarterly" ? d.periodQuarter : null;
      const mo = d.periodType === "monthly" ? d.periodMonth : null;
      const { start, end } = planPeriodDates(d.periodType, d.periodYear, q, mo);
      Object.assign(set, { orgUnitId: d.orgUnitId, periodType: d.periodType, periodYear: d.periodYear, periodQuarter: q, periodMonth: mo,
        startDate: start, endDate: end, usesWeighting: d.usesWeighting });
    }
    await db.update(plans).set(set).where(and(eq(plans.id, id), eq(plans.organizationId, orgId)));
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "plan.updated", targetType: "plan", targetId: id, targetLabel: d.title, summary: `Төлөвлөгөө "${d.title}" засварлалаа`,
    });
    signalPlan(orgId, id, p.status === "draft" ? d.orgUnitId : p.orgUnitId, [], p.orgUnitId);
    revalidatePlans(id);
    return { ok: true, data: undefined };
  } catch (err) {
    return fail("updatePlan", err, "Төлөвлөгөө засахад алдаа гарлаа.");
  }
}

/** draft → active (validated; assignees notified) → closed. */
export async function setPlanStatus(id: string, to: "active" | "closed"): Promise<ActionResult> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    const p = await loadPlan(id, orgId);
    if (!p) return { ok: false, error: NOT_FOUND };
    if (!canManagePlanUnit(scope, p.orgUnitId)) return { ok: false, error: FORBIDDEN };

    const result = await db.transaction(async (tx) => {
      const items = await tx.select({ id: planItems.id, parentId: planItems.parentId, weight: planItems.weight, ownerId: planItems.ownerId })
        .from(planItems).where(eq(planItems.planId, id));
      const check = checkPlanTransition(p.status, to, {
        itemCount: items.length, usesWeighting: p.usesWeighting,
        weightProblemCount: weightProblems(items.map((i) => ({ id: i.id, parentId: i.parentId, weight: Number(i.weight) }))).length,
        unassignedCount: items.filter((i) => !i.ownerId).length,
      });
      if (!check.ok) return check;
      expectTransitioned(await tx.update(plans).set({ status: to, updatedAt: new Date() })
        .where(and(eq(plans.id, id), eq(plans.status, p.status))).returning({ id: plans.id }));
      const collabs = items.length === 0 ? [] : await tx.select({ userId: planItemCollaborators.userId }).from(planItemCollaborators)
        .where(inArray(planItemCollaborators.planItemId, items.map((i) => i.id)));
      return { ok: true as const, assignees: [...items.map((i) => i.ownerId).filter((x): x is string => !!x), ...collabs.map((c) => c.userId)] };
    });
    if (!result.ok) return { ok: false, error: result.error };

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: `plan.${to}`, targetType: "plan", targetId: id, targetLabel: p.title,
      summary: `Төлөвлөгөө "${p.title}" ${to === "active" ? "идэвхжүүлэв" : "хаалаа"}`, metadata: { from: p.status },
    });
    if (to === "active") {
      void notifyMany({
        organizationId: orgId, userIds: result.assignees, actorId: session.user.id, type: "plan",
        title: "Танд зорилт оноогдлоо", body: (a) => `${a} "${p.title}" төлөвлөгөөг идэвхжүүлэв. Зорилтынхоо биелэлтийг илгээнэ үү.`,
        link: "/plans",
      });
    }
    signalPlan(orgId, id, p.orgUnitId);
    revalidatePlans(id);
    return { ok: true, data: undefined };
  } catch (err) {
    return fail("setPlanStatus", err, "Төлөвлөгөөний төлөв өөрчлөхөд алдаа гарлаа.");
  }
}

// ── Items ─────────────────────────────────────────────────────

/** Create (no id) or update an item with its owner and collaborators (the owner is never a collaborator). */
export async function savePlanItem(raw: unknown, itemId?: string): Promise<ActionResult<{ id: string }>> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    const parsed = planItemSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const d = parsed.data;
    const p = await loadPlan(d.planId, orgId);
    if (!p) return { ok: false, error: NOT_FOUND };
    if (!canManagePlanUnit(scope, p.orgUnitId)) return { ok: false, error: FORBIDDEN };
    const edit = checkItemEdit(p.status, "edit");
    if (!edit.ok) return edit;
    if (p.status === "active") {
      if (!d.ownerId) return { ok: false, error: "Идэвхтэй төлөвлөгөөний зорилтод хариуцагч заавал.", fieldErrors: { ownerId: "Хариуцагчийг сонгоно уу." } };
      if (!itemId && p.usesWeighting) return { ok: false, error: "Жинтэй идэвхтэй төлөвлөгөөнд шинэ зорилт нэмэхгүй — жингийн нийлбэр алдагдана." };
    }

    const wanted = [d.ownerId, ...d.collaboratorIds].filter((x): x is string => !!x);
    const allowed = new Set(await filterAssignableUsers(wanted, p.orgUnitId, orgId));
    // People already on this item stay assignable (unit changed / assigned before the unit rule) —
    // only newly added people must belong to the plan's unit.
    if (itemId && isUuid(itemId)) {
      const [cur] = await db.select({ ownerId: planItems.ownerId }).from(planItems)
        .where(and(eq(planItems.id, itemId), eq(planItems.planId, p.id))).limit(1);
      const kept = await db.select({ userId: planItemCollaborators.userId }).from(planItemCollaborators)
        .where(eq(planItemCollaborators.planItemId, itemId));
      for (const u of [cur?.ownerId, ...kept.map((k) => k.userId)]) if (u) allowed.add(u);
    }
    if (d.ownerId && !allowed.has(d.ownerId)) return { ok: false, error: "Хариуцагчийг оноох эрхгүй.", fieldErrors: { ownerId: "Төлөвлөгөөний нэгжийн ажилтныг сонгоно уу." } };
    const collaboratorIds = [...new Set(d.collaboratorIds)].filter((u) => u !== d.ownerId);
    if (collaboratorIds.some((u) => !allowed.has(u))) return { ok: false, error: "Хамтрагчийг оноох эрхгүй.", fieldErrors: { collaboratorIds: "Зөвхөн төлөвлөгөөний нэгжийн ажилтныг сонгоно." } };

    if (d.parentId) {
      if (d.parentId === itemId) return { ok: false, error: "Зорилт өөрийгөө эцэг болгож болохгүй." };
      const [parent] = await db.select({ id: planItems.id }).from(planItems)
        .where(and(eq(planItems.id, d.parentId), eq(planItems.planId, p.id))).limit(1);
      if (!parent) return { ok: false, error: "Дээд зорилт олдсонгүй." };
      if (itemId && await isDescendant(itemId, d.parentId, p.id)) return { ok: false, error: "Дэд зорилтыг дээд болгож болохгүй." };
    }

    // Active plan: target, unit, weight and place in the tree are locked — reports were made against them.
    let locked: { parentId: string | null; targetValue: string | null; unitOfMeasure: string | null; weight: string } | null = null;
    let before: string[] = [];
    if (itemId && isUuid(itemId)) {
      const [cur] = await db.select({ parentId: planItems.parentId, targetValue: planItems.targetValue, unitOfMeasure: planItems.unitOfMeasure,
        weight: planItems.weight, ownerId: planItems.ownerId }).from(planItems)
        .where(and(eq(planItems.id, itemId), eq(planItems.planId, p.id))).limit(1);
      if (!cur) return { ok: false, error: "Зорилт олдсонгүй." };
      if (p.status === "active") locked = { parentId: cur.parentId, targetValue: cur.targetValue, unitOfMeasure: cur.unitOfMeasure, weight: cur.weight };
      const prevCollabs = await db.select({ userId: planItemCollaborators.userId }).from(planItemCollaborators)
        .where(eq(planItemCollaborators.planItemId, itemId));
      before = [cur.ownerId, ...prevCollabs.map((c) => c.userId)].filter((x): x is string => !!x);
    }
    const values = {
      parentId: d.parentId, title: d.title, description: d.description, baseline: d.baseline,
      targetDescription: d.targetDescription, targetValue: d.targetValue == null ? null : String(d.targetValue),
      unitOfMeasure: d.unitOfMeasure, weight: String(d.weight), orderIndex: d.orderIndex, ownerId: d.ownerId, dueDate: d.dueDate,
      ...(locked ?? {}),
    };
    const id = await db.transaction(async (tx) => {
      let rowId = itemId;
      if (rowId) {
        if (!isUuid(rowId)) throw new AuthError("FORBIDDEN", FORBIDDEN);
        const rows = await tx.update(planItems).set({ ...values, updatedAt: new Date() })
          .where(and(eq(planItems.id, rowId), eq(planItems.planId, p.id))).returning({ id: planItems.id });
        if (rows.length === 0) throw new AuthError("FORBIDDEN", FORBIDDEN);
      } else {
        const [row] = await tx.insert(planItems).values({ ...values, organizationId: orgId, planId: p.id }).returning({ id: planItems.id });
        rowId = row.id;
      }
      await tx.delete(planItemCollaborators).where(eq(planItemCollaborators.planItemId, rowId));
      if (collaboratorIds.length > 0) {
        await tx.insert(planItemCollaborators).values(collaboratorIds.map((userId) => ({ organizationId: orgId, planItemId: rowId!, userId })));
      }
      return rowId;
    });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: itemId ? "plan_item.updated" : "plan_item.created", targetType: "plan_item", targetId: id, targetLabel: d.title,
      summary: `"${p.title}" төлөвлөгөөнд зорилт "${d.title}" ${itemId ? "засварлалаа" : "нэмлээ"}`,
    });
    if (p.status === "active") {
      const added = [d.ownerId, ...collaboratorIds].filter((u): u is string => !!u && !before.includes(u));
      if (added.length > 0) void notifyMany({
        organizationId: orgId, userIds: added, actorId: session.user.id, type: "plan",
        title: "Танд зорилт оноогдлоо", body: (a) => `${a} "${p.title}" төлөвлөгөөний "${d.title}" зорилтод таныг оноолоо.`, link: "/plans",
      });
    }
    signalPlan(orgId, p.id, p.orgUnitId, before);
    revalidatePlans(p.id);
    return { ok: true, data: { id } };
  } catch (err) {
    return fail("savePlanItem", err, "Зорилт хадгалахад алдаа гарлаа.");
  }
}

async function isDescendant(ancestorId: string, candidateId: string, planId: string): Promise<boolean> {
  const all = await db.select({ id: planItems.id, parentId: planItems.parentId }).from(planItems).where(eq(planItems.planId, planId));
  const parentOf = new Map(all.map((r) => [r.id, r.parentId]));
  for (let cur: string | null | undefined = candidateId, guard = 0; cur && guard < 1000; cur = parentOf.get(cur), guard++) {
    if (cur === ancestorId) return true;
  }
  return false;
}

/** Delete an item (and its sub-items) while the plan is a draft. */
export async function deletePlanItem(itemId: string): Promise<ActionResult> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    if (!isUuid(itemId)) return { ok: false, error: "Зорилт олдсонгүй." };
    const [row] = await db.select({ id: planItems.id, title: planItems.title, planId: planItems.planId }).from(planItems)
      .where(and(eq(planItems.id, itemId), eq(planItems.organizationId, orgId))).limit(1);
    if (!row) return { ok: false, error: "Зорилт олдсонгүй." };
    const p = await loadPlan(row.planId, orgId);
    if (!p) return { ok: false, error: NOT_FOUND };
    if (!canManagePlanUnit(scope, p.orgUnitId)) return { ok: false, error: FORBIDDEN };
    const check = checkItemEdit(p.status, "delete");
    if (!check.ok) return check;
    const audience = await planAudience(orgId, p.id, p.orgUnitId);
    await db.delete(planItems).where(and(eq(planItems.id, itemId), eq(planItems.planId, p.id)));
    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: "plan_item.deleted", targetType: "plan_item", targetId: itemId, targetLabel: row.title,
      summary: `"${p.title}" төлөвлөгөөнөөс зорилт "${row.title}" устгалаа`,
    });
    signalLive(audience, "plan");
    revalidatePlans(p.id);
    return { ok: true, data: undefined };
  } catch (err) {
    return fail("deletePlanItem", err, "Зорилт устгахад алдаа гарлаа.");
  }
}

// ── Fulfilment ────────────────────────────────────────────────

/** Owner / collaborator saves the open report (draft) or submits it for review. */
export async function saveFulfillment(raw: unknown): Promise<ActionResult> {
  try {
    await requireModule("plans");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const me = session.user.id;
    const parsed = fulfillmentSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const d = parsed.data;

    const [item] = await db
      .select({ id: planItems.id, title: planItems.title, ownerId: planItems.ownerId, targetValue: planItems.targetValue,
        status: planItems.status, planId: plans.id, planTitle: plans.title, planStatus: plans.status, orgUnitId: plans.orgUnitId })
      .from(planItems).innerJoin(plans, eq(plans.id, planItems.planId))
      .where(and(eq(planItems.id, d.planItemId), eq(planItems.organizationId, orgId))).limit(1);
    if (!item) return { ok: false, error: "Зорилт олдсонгүй." };
    if (item.ownerId !== me) {
      const [c] = await db.select({ id: planItemCollaborators.id }).from(planItemCollaborators)
        .where(and(eq(planItemCollaborators.planItemId, item.id), eq(planItemCollaborators.userId, me))).limit(1);
      if (!c) return { ok: false, error: FORBIDDEN };
    }
    const pct = fulfillmentPercentage(num(item.targetValue), d.actualValue, d.percentage);
    if (!pct.ok) return { ok: false, error: pct.error, fieldErrors: { [item.targetValue != null ? "actualValue" : "percentage"]: pct.error } };

    const status = d.submit ? "submitted" : "draft";
    const outcome = await db.transaction(async (tx) => {
      const [openRow] = await tx.select({ id: fulfillments.id, status: fulfillments.status }).from(fulfillments)
        .where(and(eq(fulfillments.planItemId, item.id), inArray(fulfillments.status, ["draft", "submitted"]))).for("update").limit(1);
      const check = checkReport(item.planStatus, openRow?.status ?? null);
      if (!check.ok) return check;
      const values = {
        actualValue: item.targetValue != null && d.actualValue != null ? String(d.actualValue) : null,
        percentage: String(pct.pct), note: d.note, status, reportedBy: me,
        reportedAt: d.submit ? new Date() : null, updatedAt: new Date(),
      };
      if (openRow) {
        expectTransitioned(await tx.update(fulfillments).set(values)
          .where(and(eq(fulfillments.id, openRow.id), eq(fulfillments.status, "draft"))).returning({ id: fulfillments.id }));
      } else {
        await tx.insert(fulfillments).values({ ...values, organizationId: orgId, planItemId: item.id });
      }
      if (d.submit) {
        await tx.update(planItems).set({ status: itemStatusAfter("submitted", pct.pct, item.status), updatedAt: new Date() })
          .where(eq(planItems.id, item.id));
      }
      return { ok: true as const };
    });
    if (!outcome.ok) return { ok: false, error: outcome.error };

    if (d.submit) {
      void writeAuditLog({
        organizationId: orgId, actorUserId: me, actorName: session.user.name ?? null,
        action: "fulfillment.submitted", targetType: "plan_item", targetId: item.id, targetLabel: item.title,
        summary: `"${item.title}" зорилтын биелэлт (${pct.pct}%) илгээлээ`,
      });
      const reviewers = await planManagerIds(orgId, item.orgUnitId);
      void notifyMany({
        organizationId: orgId, userIds: reviewers, actorId: me, type: "plan",
        title: "Биелэлт хянах", body: (a) => `${a} "${item.title}" зорилтын биелэлтийг (${pct.pct}%) илгээлээ.`,
        link: "/plans?tab=review",
      });
    }
    signalPlan(orgId, item.planId, item.orgUnitId);
    revalidatePlans(item.planId);
    return { ok: true, data: undefined };
  } catch (err) {
    return fail("saveFulfillment", err, "Биелэлт хадгалахад алдаа гарлаа.");
  }
}

/** Manager approves or returns (with a reason) a submitted report. */
export async function reviewFulfillment(id: string, raw: unknown): Promise<ActionResult> {
  await requireModule("plans");
  try {
    const { session, orgId, scope } = await ctx();
    if (!isUuid(id)) return { ok: false, error: "Биелэлт олдсонгүй." };
    const parsed = fulfillmentReviewSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const d = parsed.data;

    const [row] = await db
      .select({ id: fulfillments.id, status: fulfillments.status, percentage: fulfillments.percentage, reportedBy: fulfillments.reportedBy,
        itemId: planItems.id, itemTitle: planItems.title, itemStatus: planItems.status, planId: plans.id, orgUnitId: plans.orgUnitId })
      .from(fulfillments).innerJoin(planItems, eq(planItems.id, fulfillments.planItemId)).innerJoin(plans, eq(plans.id, planItems.planId))
      .where(and(eq(fulfillments.id, id), eq(fulfillments.organizationId, orgId))).limit(1);
    if (!row) return { ok: false, error: "Биелэлт олдсонгүй." };
    if (!canManagePlanUnit(scope, row.orgUnitId)) return { ok: false, error: FORBIDDEN };
    if (row.reportedBy === session.user.id) return { ok: false, error: "Өөрийн илгээсэн биелэлтийг өөрөө шийдэх боломжгүй." };
    const check = checkReview(row.status);
    if (!check.ok) return check;
    const pct = Number(row.percentage);

    await db.transaction(async (tx) => {
      expectTransitioned(await tx.update(fulfillments)
        .set({ status: d.decision, reviewedBy: session.user.id, reviewedAt: new Date(), reviewNote: d.note, updatedAt: new Date() })
        .where(and(eq(fulfillments.id, id), eq(fulfillments.status, "submitted"))).returning({ id: fulfillments.id }));
      if (d.decision === "approved") {
        await tx.update(planItems).set({ status: itemStatusAfter("approved", pct, row.itemStatus), updatedAt: new Date() })
          .where(eq(planItems.id, row.itemId));
      }
    });

    void writeAuditLog({
      organizationId: orgId, actorUserId: session.user.id, actorName: session.user.name ?? null,
      action: `fulfillment.${d.decision}`, targetType: "plan_item", targetId: row.itemId, targetLabel: row.itemTitle,
      summary: `"${row.itemTitle}" зорилтын биелэлтийг (${pct}%) ${d.decision === "approved" ? "баталлаа" : "буцаалаа"}`,
      metadata: d.note ? { note: d.note } : undefined,
    });
    void notify({
      organizationId: orgId, userId: row.reportedBy, actorId: session.user.id, type: "plan",
      title: d.decision === "approved" ? "Биелэлт батлагдлаа" : "Биелэлт буцаагдлаа",
      body: (a) => d.decision === "approved"
        ? `${a} "${row.itemTitle}" зорилтын биелэлтийг (${pct}%) баталлаа.`
        : `${a} "${row.itemTitle}" зорилтын биелэлтийг буцаалаа: ${d.note ?? ""}`,
      link: "/plans",
    });
    signalPlan(orgId, row.planId, row.orgUnitId);
    revalidatePlans(row.planId);
    return { ok: true, data: undefined };
  } catch (err) {
    return fail("reviewFulfillment", err, "Биелэлт шийдэхэд алдаа гарлаа.");
  }
}
