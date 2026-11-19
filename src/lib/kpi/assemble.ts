/** KPI summary угсралт — цэвэр функц (compute.ts-аас гаргасан, ажиллагаа хэвээр). */
import type { KpiScopeType, KpiUnit, KpiSource, KpiDefinition } from "@/db/schema/kpi";
import type { KpiItemResult, UserKpiSummary } from "./compute";
import { gradeForFulfillment } from "./metric-defs";

/** Q-09 / KPI-001: in the total score each KPI counts at most 120% (the row keeps its real %). */
export const KPI_TOTAL_CAP_PCT = 120;
/** Q-09: the weights of the KPIs that apply to one employee should add up to 100. */
export const KPI_WEIGHT_TARGET = 100;

/**
 * Applicable defs + шийдсэн actual утгууд → summary. Single/batch хоёул энэ цэвэр
 * функцээр item/жинтэй дундаж/зэрэглэлийг ЯГ ИЖИЛ логикоор угсарна.
 * autoActuals: auto def бүрийн actual (defId→утга); manualMap: manual def-ийн actual.
 */
export function assembleSummary(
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
  // KPI-001: нэг KPI-ийн хэт өндөр биелэлт бусдын дутууг нуухгүй — нийтэд дээд тал нь 120%.
  let weightedSum = 0;
  let weightTotal = 0;
  for (const it of items) {
    if (it.fulfillmentPct != null && it.weight > 0) {
      weightedSum += Math.min(it.fulfillmentPct, KPI_TOTAL_CAP_PCT) * it.weight;
      weightTotal += it.weight;
    }
  }
  const weightSum = items.reduce((s, it) => s + it.weight, 0);
  const totalScore = weightTotal > 0 ? Math.round((weightedSum / weightTotal) * 10) / 10 : null;

  return {
    items,
    totalScore,
    totalGrade: gradeForFulfillment(totalScore),
    kpiCount: items.length,
    weightSum,
    weightWarning: items.length > 0 && weightSum !== KPI_WEIGHT_TARGET,
  };
}

