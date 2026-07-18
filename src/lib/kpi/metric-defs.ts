/**
 * Client-safe KPI metric metadata (NO db import).
 *
 * АВТОМАТ метрикүүд — бүгд одоо байгаа лавлагаа тооцооллоос гарна
 * (getEvaluationReferences-ийн эх сурвалжуудыг дахин ашиглана).
 * Тооцооллын логик нь src/lib/kpi/metrics.ts дотор (server-only).
 */
import type { KpiUnit, KpiGrade } from "@/db/schema/kpi";

export type AutoMetric =
  | "task_completion"
  | "task_count"
  | "meeting_score"
  | "request_completed"
  | "request_rate"
  | "quiz_avg"
  | "attendance";

export type AutoMetricDef = {
  key: AutoMetric;
  label: string;       // сонголтод харагдах нэр
  unit: KpiUnit;       // байгалийн нэгж — target-ийн утгыг тайлбарлана
  description: string; // тайлбар (эх сурвалж)
};

export const AUTO_METRICS: readonly AutoMetricDef[] = [
  {
    key: "task_completion",
    label: "Даалгаврын гүйцэтгэл",
    unit: "percent",
    description: "Хаагдсан / нийт (цуцлагдсанг хасаад) даалгаврын хувь",
  },
  {
    key: "task_count",
    label: "Хаагдсан даалгаврын тоо",
    unit: "count",
    description: "Тухайн хугацаанд хаагдсан даалгаврын тоо",
  },
  {
    key: "meeting_score",
    label: "Хурлын үүргийн үнэлгээ",
    unit: "percent",
    description: "Хурлын үүргийн дундаж үнэлгээ (%)",
  },
  {
    key: "request_completed",
    label: "Гүйцэтгэсэн хүсэлт",
    unit: "count",
    description: "Тухайн хугацаанд гүйцэтгэсэн үйлчилгээний хүсэлтийн тоо",
  },
  {
    key: "request_rate",
    label: "Хүсэлтийн шийдвэрлэлт",
    unit: "percent",
    description: "Ирсэн хүсэлтийн шийдвэрлэлтийн хувь",
  },
  {
    key: "quiz_avg",
    label: "Тестийн дундаж",
    unit: "percent",
    description: "Энгийн тестийн дундаж оноо (%)",
  },
  {
    key: "attendance",
    label: "Ажилласан өдөр",
    unit: "count",
    description: "Хуваарьт бүртгэлтэй ажлын өдрийн тоо",
  },
] as const;

const AUTO_METRIC_MAP = new Map(AUTO_METRICS.map((mtc) => [mtc.key, mtc]));

export function getAutoMetricDef(key: string): AutoMetricDef | undefined {
  return AUTO_METRIC_MAP.get(key as AutoMetric);
}

export function isAutoMetric(key: string): key is AutoMetric {
  return AUTO_METRIC_MAP.has(key as AutoMetric);
}

// ── Grading ───────────────────────────────────────────────────
// Биелэлт %: 🟢 ≥100 / 🟡 80–99 / 🔴 <80
export function gradeForFulfillment(pct: number | null): KpiGrade | null {
  if (pct === null) return null;
  if (pct >= 100) return "green";
  if (pct >= 80) return "amber";
  return "red";
}

export const KPI_GRADE_LABELS: Record<KpiGrade, string> = {
  green: "Хангасан",
  amber: "Дунд",
  red:   "Хангаагүй",
};
