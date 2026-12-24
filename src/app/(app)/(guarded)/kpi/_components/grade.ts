import type { KpiGrade, KpiUnit } from "@/db/schema/kpi";
import { formatNumber } from "@/lib/utils/format";

/** Зэрэглэл → текст өнгө */
export function gradeTextClass(grade: KpiGrade | null): string {
  if (grade === "green") return "text-success";
  if (grade === "amber") return "text-warning";
  if (grade === "red")   return "text-danger";
  return "text-muted-foreground";
}

/** Зэрэглэл → progress bar-ын background */
export function gradeBarClass(grade: KpiGrade | null): string {
  if (grade === "green") return "bg-success";
  if (grade === "amber") return "bg-warning";
  if (grade === "red")   return "bg-danger";
  return "bg-muted-foreground/40";
}

/** Зорилт/бодит утгыг нэгжтэй нь форматлана */
export function formatKpiValue(value: number | null, unit: KpiUnit): string {
  if (value === null) return "—";
  if (unit === "percent") return `${value}%`;
  return `${formatNumber(value)} ш`;
}
