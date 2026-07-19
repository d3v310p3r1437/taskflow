/**
 * Server-only: тухайн хэрэглэгчийн KPI-г scope-оор шүүж, биелэлт/зэрэглэл/нийт
 * оноог тооцно. getMyKpi / getKpiForUser / үнэлгээний лавлагаа бүгд эндээс уншина.
 */
import { db } from "@/db";
import { kpiDefinitions, kpiValues } from "@/db/schema/kpi";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { userOrgUnits } from "@/db/schema/users";
import { and, eq, inArray } from "drizzle-orm";
import type { KpiScopeType, KpiUnit, KpiGrade, KpiSource, KpiDefinition } from "@/db/schema/kpi";
import { computeAutoMetric, buildUsersMetricResolver, type MetricCtx } from "./metrics";
import { gradeForFulfillment, isAutoMetric, type AutoMetric } from "./metric-defs";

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
 * KPI тодорхойлолт тухайн хэрэглэгчид хамаарах эсэх (scope шүүлт — нэг эх сурвалж).
 * single (computeUserKpi), batch (computeUsersKpi), enterKpiValue бүгд эндээс уншина.
 */
export function isKpiApplicable(
  def: { scopeType: string; scopeId: string | null },
  positionId: string | null,
  userId: string,
): boolean {
  if (def.scopeType === "user") return def.scopeId === userId;
  if (def.scopeType === "position") return positionId != null && def.scopeId === positionId;
  return true; // all
}

/**
 * Applicable defs + шийдсэн actual утгууд → summary. Single/batch хоёул энэ цэвэр
 * функцээр item/жинтэй дундаж/зэрэглэлийг ЯГ ИЖИЛ логикоор угсарна.
 * autoActuals: auto def бүрийн actual (defId→утга); manualMap: manual def-ийн actual.
 */
function assembleSummary(
  applicable: KpiDefinition[],
  autoActuals: Map<string, number | null>,
  manualMap: Map<string, number>,
): UserKpiSummary {
  const items: KpiItemResult[] = applicable.map((d): KpiItemResult => {
    const target = Number(d.targetValue);
    let actual: number | null;
    let hasValue = true;
    if (d.source === "auto") {
      actual = autoActuals.get(d.id) ?? null;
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
  });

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

/**
 * userId-д хамаарах идэвхтэй KPI бүрийн биелэлтийг тухайн хугацаанд тооцно.
 * scope: "all" → бүгд; "position" → primary албан тушаал; "user" → тухайн хэрэглэгч.
 *
 * Нэг хэрэглэгчийн зам — auto метрикийг single helper (computeAutoMetric)-аар уншина.
 * getMyKpi / getKpiForUser бүгд эндээс. Batch (computeUsersKpi)-аас ТУСДАА байлгаж
 * үнэлгээ/самбарын утгыг эрсдэлгүй байлгана.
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
    .orderBy(userOrgUnits.orgUnitId)
    .limit(1);

  const employeeId = profile?.employeeId ?? null;
  const positionId = profile?.positionId ?? null;

  const defs = await db
    .select()
    .from(kpiDefinitions)
    .where(and(eq(kpiDefinitions.organizationId, orgId), eq(kpiDefinitions.isActive, true)))
    .orderBy(kpiDefinitions.sortOrder);

  const applicable = defs.filter((d) => isKpiApplicable(d, positionId, userId));
  if (applicable.length === 0) return EMPTY;

  const ctx: MetricCtx = { orgId, userId, employeeId, periodStart, periodEnd };

  // Auto actual-уудыг single helper замаар (getMyKpi эрсдэлгүй)
  const autoActuals = new Map<string, number | null>();
  await Promise.all(
    applicable
      .filter((d) => d.source === "auto")
      .map(async (d) => {
        autoActuals.set(d.id, d.autoMetric ? await computeAutoMetric(d.autoMetric, ctx) : null);
      }),
  );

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

  return assembleSummary(applicable, autoActuals, manualMap);
}

/**
 * ОЛОН хэрэглэгчийн KPI-г нэг дор тооцно (тайлан — N+1 сэргийлэх).
 * Query тоо = profiles(1) + defs(1) + manual(1) + metric sources(≤5), хэрэглэгчийн
 * тооноос ХАМААРАХГҮЙ. Үр дүн нь computeUserKpi-тэй ЯГ ИЖИЛ байхаар угсарна.
 */
export async function computeUsersKpi(input: {
  orgId: string;
  userIds: string[];
  periodStart: string;
  periodEnd: string;
}): Promise<Map<string, UserKpiSummary>> {
  const { orgId, userIds, periodStart, periodEnd } = input;
  const result = new Map<string, UserKpiSummary>();
  if (userIds.length === 0) return result;

  // 1. Profiles (employeeId + primary positionId) — batch, first-wins (single limit-1 parity)
  const profileRows = await db
    .select({
      userId:     employeeProfiles.userId,
      employeeId: employeeProfiles.id,
      positionId: userOrgUnits.positionId,
    })
    .from(employeeProfiles)
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, employeeProfiles.userId), eq(userOrgUnits.isPrimary, true)),
    )
    .where(and(eq(employeeProfiles.organizationId, orgId), inArray(employeeProfiles.userId, userIds)))
    .orderBy(userOrgUnits.orgUnitId); // single limit(1)-тэй ижил primary сонголт (тогтвортой)

  const employeeIdByUser = new Map<string, string | null>();
  const positionByUser = new Map<string, string | null>();
  for (const r of profileRows) {
    if (employeeIdByUser.has(r.userId)) continue; // first-wins → хамгийн бага orgUnitId
    employeeIdByUser.set(r.userId, r.employeeId ?? null);
    positionByUser.set(r.userId, r.positionId ?? null);
  }
  // Профайлгүй хэрэглэгч → lookup default null/null (single-тэй ижил)

  // 2. Идэвхтэй тодорхойлолтууд (нэг удаа)
  const defs = await db
    .select()
    .from(kpiDefinitions)
    .where(and(eq(kpiDefinitions.organizationId, orgId), eq(kpiDefinitions.isActive, true)))
    .orderBy(kpiDefinitions.sortOrder);

  // 3. Хэрэглэгч бүрийн applicable + хэрэгтэй метрик + manual defId-ууд
  const applicableByUser = new Map<string, KpiDefinition[]>();
  const neededMetrics = new Set<AutoMetric>();
  const manualDefIdSet = new Set<string>();
  for (const uid of userIds) {
    const positionId = positionByUser.get(uid) ?? null;
    const app = defs.filter((d) => isKpiApplicable(d, positionId, uid));
    applicableByUser.set(uid, app);
    for (const d of app) {
      if (d.source === "auto" && d.autoMetric && isAutoMetric(d.autoMetric)) neededMetrics.add(d.autoMetric);
      if (d.source === "manual") manualDefIdSet.add(d.id);
    }
  }

  // 4. Manual утгууд (batch)
  const manualByUser = new Map<string, Map<string, number>>();
  if (manualDefIdSet.size > 0) {
    const vals = await db
      .select({ defId: kpiValues.kpiDefinitionId, userId: kpiValues.userId, actual: kpiValues.actualValue })
      .from(kpiValues)
      .where(
        and(
          eq(kpiValues.organizationId, orgId),
          eq(kpiValues.periodStart, periodStart),
          eq(kpiValues.periodEnd, periodEnd),
          inArray(kpiValues.kpiDefinitionId, [...manualDefIdSet]),
          inArray(kpiValues.userId, userIds),
        ),
      );
    for (const v of vals) {
      const m = manualByUser.get(v.userId) ?? new Map<string, number>();
      m.set(v.defId, Number(v.actual));
      manualByUser.set(v.userId, m);
    }
  }

  // 5. Batch метрик resolver (≤5 query)
  const resolve = await buildUsersMetricResolver(
    { orgId, userIds, employeeIdByUser, periodStart, periodEnd },
    neededMetrics,
  );

  // 6. Хэрэглэгч бүрийг угсрах
  for (const uid of userIds) {
    const app = applicableByUser.get(uid) ?? [];
    const autoActuals = new Map<string, number | null>();
    for (const d of app) {
      if (d.source === "auto") {
        autoActuals.set(d.id, d.autoMetric && isAutoMetric(d.autoMetric) ? resolve(uid, d.autoMetric) : null);
      }
    }
    result.set(uid, assembleSummary(app, autoActuals, manualByUser.get(uid) ?? new Map()));
  }

  return result;
}
