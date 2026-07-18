/**
 * Server-only: тухайн хэрэглэгчийн KPI-г scope-оор шүүж, биелэлт/зэрэглэл/нийт
 * оноог тооцно. getMyKpi / getKpiForUser / үнэлгээний лавлагаа бүгд эндээс уншина.
 */
import { db } from "@/db";
import { kpiDefinitions, kpiValues } from "@/db/schema/kpi";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { userOrgUnits } from "@/db/schema/users";
import { and, eq, inArray, or } from "drizzle-orm";
import type { KpiScopeType, KpiUnit, KpiGrade, KpiSource } from "@/db/schema/kpi";
import { computeAutoMetric, type MetricCtx } from "./metrics";
import { gradeForFulfillment } from "./metric-defs";

export type KpiItemResult = {
  definitionId: string;
  name: string;
  description: string | null;
  source: KpiSource;
  autoMetric: string | null;
  unit: KpiUnit;
  targetValue: number;
  actualValue: number | null;
  fulfillmentPct: number | null;
  grade: KpiGrade | null;
  weight: number;
  scopeType: KpiScopeType;
  hasValue: boolean; // manual утга оруулаагүй бол false
};

export type UserKpiSummary = {
  items: KpiItemResult[];
  totalScore: number | null;
  totalGrade: KpiGrade | null;
  kpiCount: number;
};

const EMPTY: UserKpiSummary = { items: [], totalScore: null, totalGrade: null, kpiCount: 0 };

/**
 * userId-д хамаарах идэвхтэй KPI бүрийн биелэлтийг тухайн хугацаанд тооцно.
 * scope: "all" → бүгд; "position" → primary албан тушаал; "user" → тухайн хэрэглэгч.
 */
export async function computeUserKpi(input: {
  orgId: string;
  userId: string;
  periodStart: string;
  periodEnd: string;
}): Promise<UserKpiSummary> {
  const { orgId, userId, periodStart, periodEnd } = input;

  // employeeProfile.id (хуваарь) + primary албан тушаал
  const [profile] = await db
    .select({
      employeeId: employeeProfiles.id,
      positionId: userOrgUnits.positionId,
    })
    .from(employeeProfiles)
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, employeeProfiles.userId), eq(userOrgUnits.isPrimary, true)),
    )
    .where(and(eq(employeeProfiles.userId, userId), eq(employeeProfiles.organizationId, orgId)))
    .limit(1);

  const employeeId = profile?.employeeId ?? null;
  const positionId = profile?.positionId ?? null;

  // Хамаарах тодорхойлолтууд — scope шүүлт
  const scopeCond = positionId
    ? or(
        eq(kpiDefinitions.scopeType, "all"),
        eq(kpiDefinitions.scopeType, "user") /* scopeId шалгана доор */,
        and(eq(kpiDefinitions.scopeType, "position"), eq(kpiDefinitions.scopeId, positionId)),
      )
    : or(
        eq(kpiDefinitions.scopeType, "all"),
        eq(kpiDefinitions.scopeType, "user"),
      );

  const defs = await db
    .select()
    .from(kpiDefinitions)
    .where(and(eq(kpiDefinitions.organizationId, orgId), eq(kpiDefinitions.isActive, true), scopeCond))
    .orderBy(kpiDefinitions.sortOrder);

  // "user" scope-ыг тухайн хэрэглэгчид хамаарахаар нарийвчлан шүүнэ
  const applicable = defs.filter((d) => {
    if (d.scopeType === "user") return d.scopeId === userId;
    if (d.scopeType === "position") return positionId != null && d.scopeId === positionId;
    return true; // all
  });

  if (applicable.length === 0) return EMPTY;

  const ctx: MetricCtx = { orgId, userId, employeeId, periodStart, periodEnd };

  // Manual утгуудыг нэг дор татах
  const manualDefIds = applicable.filter((d) => d.source === "manual").map((d) => d.id);
  const manualMap = new Map<string, number>();
  if (manualDefIds.length > 0) {
    const vals = await db
      .select({ defId: kpiValues.kpiDefinitionId, actual: kpiValues.actualValue })
      .from(kpiValues)
      .where(
        and(
          eq(kpiValues.organizationId, orgId),
          eq(kpiValues.userId, userId),
          eq(kpiValues.periodStart, periodStart),
          eq(kpiValues.periodEnd, periodEnd),
          inArray(kpiValues.kpiDefinitionId, manualDefIds),
        ),
      );
    for (const v of vals) manualMap.set(v.defId, Number(v.actual));
  }

  const items: KpiItemResult[] = await Promise.all(
    applicable.map(async (d): Promise<KpiItemResult> => {
      const target = Number(d.targetValue);
      let actual: number | null;
      let hasValue = true;
      if (d.source === "auto") {
        actual = d.autoMetric ? await computeAutoMetric(d.autoMetric, ctx) : null;
      } else {
        if (manualMap.has(d.id)) {
          actual = manualMap.get(d.id)!;
        } else {
          actual = null;
          hasValue = false;
        }
      }
      const fulfillmentPct =
        actual != null && target > 0 ? Math.round((actual / target) * 1000) / 10 : null;
      return {
        definitionId: d.id,
        name:         d.name,
        description:  d.description,
        source:       d.source as KpiSource,
        autoMetric:   d.autoMetric,
        unit:         d.unit as KpiUnit,
        targetValue:  target,
        actualValue:  actual,
        fulfillmentPct,
        grade:        gradeForFulfillment(fulfillmentPct),
        weight:       d.weight,
        scopeType:    d.scopeType as KpiScopeType,
        hasValue,
      };
    }),
  );

  // Нийт оноо — жинтэй дундаж (fulfillment-тэй, жин>0 гишүүд). Σжин=0 бол null.
  let weightedSum = 0;
  let weightTotal = 0;
  for (const it of items) {
    if (it.fulfillmentPct != null && it.weight > 0) {
      weightedSum += it.fulfillmentPct * it.weight;
      weightTotal += it.weight;
    }
  }
  const totalScore = weightTotal > 0 ? Math.round((weightedSum / weightTotal) * 10) / 10 : null;

  return {
    items,
    totalScore,
    totalGrade: gradeForFulfillment(totalScore),
    kpiCount: items.length,
  };
}
