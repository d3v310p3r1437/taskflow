/**
 * Client-safe цолны метрик метадата (NO db import).
 *
 * ⚠️ ЧУХАЛ: KPI метрик нь ХУГАЦААНЫ (period), цолны метрик нь БҮХ ЦАГИЙН
 * НИЙЛБЭР (lifetime). Тооцооллын логик src/lib/badges/metrics.ts дотор (server-only).
 */
import type { ModuleKey } from "@/lib/modules/registry";

export type BadgeAutoMetric =
  | "tenure_years"
  | "position_years"
  | "quiz_passed_count"
  | "briefing_ack_count"
  | "kudos_received"
  | "kudos_given"
  | "service_completed"
  | "survey_review_count"
  | "new_member"; // тусгай: ажилд орсноос 30 хоног → 1, эс бөгөөс null

export type BadgeMetricUnit = "year" | "count";

export type BadgeMetricDef = {
  key:         BadgeAutoMetric;
  label:       string;
  unit:        BadgeMetricUnit;
  description: string;
  /**
   * RM-23: the module(s) whose data the metric counts (src/lib/badges/metrics.ts). When EVERY listed
   * module is off for the org the metric is not computed at all, so existing tiers stay frozen.
   * Several modules = summed sources: computed while ANY of them is on (an off module's rows can't
   * grow, so its share stays constant). Undefined = core data (employee profile), always computed.
   */
  sourceModule?: ModuleKey | readonly ModuleKey[];
};

export const BADGE_METRICS: readonly BadgeMetricDef[] = [
  { key: "tenure_years",        label: "Байгууллагад ажилласан жил", unit: "year",  description: "Байгууллагад анх орсноос хойшхи жил (дотоод ажлын түүх + томилгоо, хамгийн эрт)" },
  { key: "position_years",      label: "Албан тушаалын жил",         unit: "year",  description: "Одоогийн албан тушаалд томилогдсоноос хойшхи жил" },
  { key: "quiz_passed_count",   label: "Тэнцсэн тест",               unit: "count", description: "Тэнцсэн энгийн/заавал тестийн тоо (давхардалгүй)", sourceModule: "quiz" },
  { key: "briefing_ack_count",  label: "Аюулгүйн танилцалт",         unit: "count", description: "Аюулгүй ажиллагааны зааврыг танилцсан удаа", sourceModule: "briefings" },
  { key: "kudos_received",      label: "Хүлээн авсан магтаал",        unit: "count", description: "Хамт олноос хүлээн авсан магтаал (kudos)", sourceModule: "feed" },
  { key: "kudos_given",         label: "Илгээсэн магтаал",           unit: "count", description: "Бусдад илгээсэн магтаал (kudos)", sourceModule: "feed" },
  { key: "service_completed",   label: "Гүйцэтгэсэн хүсэлт",         unit: "count", description: "Гүйцэтгэж дуусгасан үйлчилгээний хүсэлт", sourceModule: "requests" },
  { key: "survey_review_count", label: "Судалгаа/үнэлгээ өгсөн",     unit: "count", description: "Оролцсон судалгаа + 360° үнэлгээ (нийлбэр)", sourceModule: ["surveys", "review360"] },
  { key: "new_member",          label: "Шинэ гишүүн",                unit: "count", description: "Байгууллагад орсноос 30 хоног өнгөрсөн" },
] as const;

const BADGE_METRIC_MAP = new Map(BADGE_METRICS.map((m) => [m.key, m]));

export function getBadgeMetricDef(key: string): BadgeMetricDef | undefined {
  return BADGE_METRIC_MAP.get(key as BadgeAutoMetric);
}

/** RM-23: false when every source module of the metric is off; core metrics are always on. */
export function badgeMetricEnabled(key: string, enabled: ReadonlySet<ModuleKey>): boolean {
  const src = BADGE_METRIC_MAP.get(key as BadgeAutoMetric)?.sourceModule;
  if (src === undefined) return true;
  return (typeof src === "string" ? [src] : src).some((m) => enabled.has(m));
}

export function isBadgeAutoMetric(key: string): key is BadgeAutoMetric {
  return BADGE_METRIC_MAP.has(key as BadgeAutoMetric);
}
