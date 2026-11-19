/**
 * Q-03: one score → grade scale for every module that shows a 0–100 evaluation score
 * (performance evaluations, meeting assignments, KPI totals, badges): A–F at 90/80/70/60.
 * KPI fulfilment status (green/amber/red, `KPI_GRADE_LABELS`) is a separate concept.
 *
 * Colors are Tailwind palette classes until the semantic status tokens land (phase 5).
 */

export type Grade = "A" | "B" | "C" | "D" | "F";

export type GradeInfo = {
  grade: Grade;
  min: number;
  label: string;
  /** text color class (light + dark) */
  text: string;
  /** solid background class, e.g. for progress bars */
  bg: string;
};

export const GRADE_SCALE: readonly GradeInfo[] = [
  { grade: "A", min: 90, label: "Маш сайн",   text: "text-success",   bg: "bg-success" },
  { grade: "B", min: 80, label: "Сайн",       text: "text-info",     bg: "bg-info" },
  { grade: "C", min: 70, label: "Дундаж",     text: "text-warning",   bg: "bg-warning" },
  { grade: "D", min: 60, label: "Хангалттай", text: "text-chart-7", bg: "bg-chart-7" },
  { grade: "F", min: 0,  label: "Хангалтгүй", text: "text-danger",       bg: "bg-danger" },
];

const NO_SCORE_TEXT = "text-muted-foreground";

/** Grade of a 0–100 score (boundaries inclusive: 90 → A, 89.99 → B). */
export function scoreGrade(score: number): GradeInfo {
  return GRADE_SCALE.find((g) => score >= g.min) ?? GRADE_SCALE[GRADE_SCALE.length - 1];
}

/** Text color class for a score; muted for a missing score. */
export function scoreTextClass(score: number | null | undefined): string {
  return score == null ? NO_SCORE_TEXT : scoreGrade(score).text;
}

/** Background class for a score bar. */
export function scoreBgClass(score: number): string {
  return scoreGrade(score).bg;
}
