/** KPI summary угсралт — цэвэр функц (compute.ts-аас гаргасан, ажиллагаа хэвээр). */
import type { KpiScopeType, KpiUnit, KpiSource, KpiDefinition } from "@/db/schema/kpi";
import type { KpiItemResult, UserKpiSummary } from "./compute";
import { gradeForFulfillment } from "./metric-defs";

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

