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

/**
 * KPI-005 / Q-12: хэмжих суурь.
 * - cohort: тухайн хугацаанд ҮҮССЭН зүйлсийн өнөөгийн төлөв (дараа нь өөрчлөгдөж болно);
 * - action: тухайн хугацаанд ХИЙГДСЭН үйлдэл (огноогоор тогтмол).
 */
export type MetricBasis = "cohort" | "action";

export const METRIC_BASIS_LABELS: Record<MetricBasis, string> = {
  cohort: "хугацаанд үүссэн зүйлсийн өнөөгийн төлөв",
  action: "хугацаанд хийгдсэн үйлдэл",
};

export type AutoMetricDef = {
  key: AutoMetric;
  label: string;       // сонголтод харагдах нэр
  unit: KpiUnit;       // байгалийн нэгж — target-ийн утгыг тайлбарлана
  description: string; // тайлбар (эх сурвалж)
  basis: MetricBasis;  // хэмжих суурь (KPI-005)
};

export const AUTO_METRICS: readonly AutoMetricDef[] = [
  {
    key: "task_completion",
    label: "Даалгаврын гүйцэтгэл",
    unit: "percent",
    description: "Хугацаанд өгсөн даалгавраас хаагдсаных нь хувь (цуцлагдсанг хасаад)",
    basis: "cohort",
  },
  {
    key: "task_count",
    label: "Хаагдсан даалгаврын тоо",
    unit: "count",
    description: "Тухайн хугацаанд хаагдсан даалгаврын тоо",
    basis: "action",
  },
  {
    key: "meeting_score",
    label: "Хурлын үүргийн үнэлгээ",
    unit: "percent",
    description: "Хурлын үүргийн дундаж үнэлгээ (%) — зөвхөн үнэлэгдсэн, анх үнэлэгдсэн огноогоор",
    basis: "action",
  },
  {
    key: "request_completed",
    label: "Гүйцэтгэсэн хүсэлт",
    unit: "count",
    description: "Тухайн хугацаанд гүйцэтгэсэн үйлчилгээний хүсэлтийн тоо",
    basis: "action",
  },
  {
    key: "request_rate",
    label: "Хүсэлтийн шийдвэрлэлт",
    unit: "percent",
    description: "Хугацаанд ирсэн хүсэлтээс шийдвэрлэгдсэний хувь",
    basis: "cohort",
  },
  {
    key: "quiz_avg",
    label: "Тестийн дундаж",
    unit: "percent",
    description: "Энгийн тестийн дундаж оноо (%)",
    basis: "action",
  },
  {
    key: "attendance",
    label: "Хуваарьт ажлын өдөр",
    unit: "count",
    description: "Ирцийн модуль асаалттай бол бодитоор ирсэн ажлын өдрийн тоо; унтраалттай бол ажлын хуваарьт (амралтын бус) өдрийн тоо",
    basis: "action",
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
