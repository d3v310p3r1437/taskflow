import type { KpiGrade, KpiUnit } from "@/db/schema/kpi";

/** Зэрэглэл → текст өнгө */
export function gradeTextClass(grade: KpiGrade | null): string {
  if (grade === "green") return "text-green-600 dark:text-green-400";
  if (grade === "amber") return "text-amber-600 dark:text-amber-400";
  if (grade === "red")   return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

/** Зэрэглэл → progress bar-ын background */
export function gradeBarClass(grade: KpiGrade | null): string {
  if (grade === "green") return "bg-green-500";
  if (grade === "amber") return "bg-amber-500";
  if (grade === "red")   return "bg-red-500";
  return "bg-muted-foreground/40";
}

/** Зорилт/бодит утгыг нэгжтэй нь форматлана */
export function formatKpiValue(value: number | null, unit: KpiUnit): string {
  if (value === null) return "—";
  if (unit === "percent") return `${value}%`;
  return `${value} ш`;
}
