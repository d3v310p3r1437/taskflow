"use server";

import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  plans,
  planItems,
  planItemCollaborators,
  fulfillments,
  evaluations,
  orgUnits,
  users,
} from "@/db/schema";
import {
  requirePermission,
  isSuperAdmin,
  getSessionOrgId,
} from "@/lib/rbac";
import { computePlanCompletion } from "@/lib/fulfillment-utils";
import type { FulfillmentMapEntry } from "@/lib/fulfillment-utils";

// ── Types ──────────────────────────────────────────────────────

export type ReportPlanOption = {
  id: string;
  title: string;
  periodType: string;
  periodYear: number;
  periodQuarter: number | null;
  periodMonth: number | null;
  status: string;
  orgUnitName: string | null;
};

export type ReportItem = {
  id: string;
  parentId: string | null;
  title: string;
  baseline: string | null;
  targetDescription: string | null;
  targetValue: string | null;
  unitOfMeasure: string | null;
  weight: string;
  orderIndex: number;
  ownerName: string | null;
  collaboratorNames: string[];
  fulfillmentPct: number | null;
  fulfillmentStatus: "draft" | "submitted" | "approved" | "rejected" | null;
  selfEvalPct: number | null;
  managerEvalPct: number | null;
};

export type PlanFulfillmentReport = {
  plan: {
    id: string;
    title: string;
    periodType: string;
    periodYear: number;
    periodQuarter: number | null;
    periodMonth: number | null;
    orgUnitName: string | null;
    usesWeighting: boolean;
    status: string;
  };
  items: ReportItem[];
  officialPct: number;
  preliminaryPct: number;
};

// ── Helpers ────────────────────────────────────────────────────

const FULFILLMENT_PRIORITY: Record<string, number> = {
  approved: 3,
  submitted: 2,
  draft: 1,
  rejected: 0,
};

type RawItem = {
  id: string;
  parentId: string | null;
  orderIndex: number;
  title: string;
  baseline: string | null;
  targetDescription: string | null;
  targetValue: string | null;
  unitOfMeasure: string | null;
  weight: string;
  ownerId: string | null;
  ownerName: string | null;
};

function flattenByHierarchy(items: RawItem[]): RawItem[] {
  const result: RawItem[] = [];
  function visit(item: RawItem) {
    result.push(item);
    const children = items
      .filter((i) => i.parentId === item.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    for (const child of children) visit(child);
  }
  const roots = items
    .filter((i) => !i.parentId)
    .sort((a, b) => a.orderIndex - b.orderIndex);
  for (const root of roots) visit(root);
  return result;
}

// ── Read: plan list for selector ───────────────────────────────

export async function getReportablePlans(): Promise<ReportPlanOption[]> {
  const session = await requirePermission("reports:view");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const rows = await db
    .select({
      id: plans.id,
      title: plans.title,
      periodType: plans.periodType,
      periodYear: plans.periodYear,
      periodQuarter: plans.periodQuarter,
      periodMonth: plans.periodMonth,
      status: plans.status,
      orgUnitName: orgUnits.name,
    })
    .from(plans)
    .leftJoin(orgUnits, eq(plans.orgUnitId, orgUnits.id))
    .where(orgId ? eq(plans.organizationId, orgId) : undefined)
    .orderBy(plans.periodYear, plans.createdAt);

  return rows.map((r) => ({
    ...r,
    periodType: r.periodType as string,
    status: r.status as string,
  }));
}

// ── Read: full fulfillment report for one plan ─────────────────

export async function getPlanFulfillmentReport(
  planId: string
): Promise<PlanFulfillmentReport | null> {
  const session = await requirePermission("reports:view");
  const superAdmin = await isSuperAdmin(session.user.id);

  // Fetch plan + org scope check
  const [planRow] = await db
    .select({
      id: plans.id,
      organizationId: plans.organizationId,
      title: plans.title,
      periodType: plans.periodType,
      periodYear: plans.periodYear,
      periodQuarter: plans.periodQuarter,
      periodMonth: plans.periodMonth,
      status: plans.status,
      usesWeighting: plans.usesWeighting,
      orgUnitName: orgUnits.name,
    })
    .from(plans)
    .leftJoin(orgUnits, eq(plans.orgUnitId, orgUnits.id))
    .where(eq(plans.id, planId))
    .limit(1);

  if (!planRow) return null;
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (planRow.organizationId !== orgId) return null;
  }

  // Fetch items + owner names
  const itemRows = await db
    .select({
      id: planItems.id,
      parentId: planItems.parentId,
      title: planItems.title,
      baseline: planItems.baseline,
      targetDescription: planItems.targetDescription,
      targetValue: planItems.targetValue,
      unitOfMeasure: planItems.unitOfMeasure,
      weight: planItems.weight,
      orderIndex: planItems.orderIndex,
      ownerId: planItems.ownerId,
      ownerName: users.name,
    })
    .from(planItems)
    .leftJoin(users, eq(planItems.ownerId, users.id))
    .where(eq(planItems.planId, planId))
    .orderBy(planItems.orderIndex);

  if (itemRows.length === 0) {
    return {
      plan: {
        id: planRow.id,
        title: planRow.title,
        periodType: planRow.periodType as string,
        periodYear: planRow.periodYear,
        periodQuarter: planRow.periodQuarter,
        periodMonth: planRow.periodMonth,
        orgUnitName: planRow.orgUnitName ?? null,
        usesWeighting: planRow.usesWeighting,
        status: planRow.status as string,
      },
      items: [],
      officialPct: 0,
      preliminaryPct: 0,
    };
  }

  const itemIds = itemRows.map((i) => i.id);

  // Collaborators
  const collabRows = await db
    .select({
      planItemId: planItemCollaborators.planItemId,
      userName: users.name,
    })
    .from(planItemCollaborators)
    .leftJoin(users, eq(planItemCollaborators.userId, users.id))
    .where(inArray(planItemCollaborators.planItemId, itemIds));

  const collabMap = new Map<string, string[]>();
  for (const c of collabRows) {
    const names = collabMap.get(c.planItemId) ?? [];
    if (c.userName) names.push(c.userName);
    collabMap.set(c.planItemId, names);
  }

  // Fulfillments — best status per item
  const fulfillmentRows = await db
    .select({
      planItemId: fulfillments.planItemId,
      percentage: fulfillments.percentage,
      status: fulfillments.status,
    })
    .from(fulfillments)
    .where(inArray(fulfillments.planItemId, itemIds));

  const fulfillmentMap = new Map<string, FulfillmentMapEntry>();
  for (const f of fulfillmentRows) {
    const existing = fulfillmentMap.get(f.planItemId);
    const newP = FULFILLMENT_PRIORITY[f.status] ?? 0;
    const oldP = existing ? (FULFILLMENT_PRIORITY[existing.status] ?? 0) : -1;
    if (newP > oldP) fulfillmentMap.set(f.planItemId, { percentage: f.percentage, status: f.status });
  }

  // Evaluations
  const evalRows = await db
    .select({
      targetId: evaluations.targetId,
      evaluationType: evaluations.evaluationType,
      scorePercentage: evaluations.scorePercentage,
    })
    .from(evaluations)
    .where(
      and(
        eq(evaluations.targetType, "plan_item"),
        inArray(evaluations.targetId, itemIds)
      )
    );

  const evalMap = new Map<string, { selfPct: number | null; managerPct: number | null }>();
  for (const e of evalRows) {
    const entry = evalMap.get(e.targetId) ?? { selfPct: null, managerPct: null };
    if (e.evaluationType === "self") entry.selfPct = parseFloat(e.scorePercentage);
    else if (e.evaluationType === "manager") entry.managerPct = parseFloat(e.scorePercentage);
    evalMap.set(e.targetId, entry);
  }

  // Completion
  const { officialPct, preliminaryPct } = computePlanCompletion(
    itemRows.map((i) => ({ id: i.id, parentId: i.parentId, weight: i.weight })),
    fulfillmentMap,
    planRow.usesWeighting
  );

  // Flatten in hierarchical order
  const ordered = flattenByHierarchy(itemRows);

  const reportItems: ReportItem[] = ordered.map((item) => {
    const f = fulfillmentMap.get(item.id) ?? null;
    const e = evalMap.get(item.id) ?? { selfPct: null, managerPct: null };
    return {
      id: item.id,
      parentId: item.parentId,
      title: item.title,
      baseline: item.baseline,
      targetDescription: item.targetDescription,
      targetValue: item.targetValue,
      unitOfMeasure: item.unitOfMeasure,
      weight: item.weight,
      orderIndex: item.orderIndex,
      ownerName: item.ownerName ?? null,
      collaboratorNames: collabMap.get(item.id) ?? [],
      fulfillmentPct: f ? parseFloat(f.percentage) : null,
      fulfillmentStatus: f
        ? (f.status as "draft" | "submitted" | "approved" | "rejected")
        : null,
      selfEvalPct: e.selfPct,
      managerEvalPct: e.managerPct,
    };
  });

  return {
    plan: {
      id: planRow.id,
      title: planRow.title,
      periodType: planRow.periodType as string,
      periodYear: planRow.periodYear,
      periodQuarter: planRow.periodQuarter,
      periodMonth: planRow.periodMonth,
      orgUnitName: planRow.orgUnitName ?? null,
      usesWeighting: planRow.usesWeighting,
      status: planRow.status as string,
    },
    items: reportItems,
    officialPct,
    preliminaryPct,
  };
}
