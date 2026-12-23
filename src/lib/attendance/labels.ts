import type { StatusVariant } from "@/components/shared/StatusBadge";
import type { DayStatus } from "./types";

export const DAY_STATUS_LABELS: Record<DayStatus, string> = {
  present: "Ирсэн",
  late: "Хоцорсон",
  early_leave: "Эрт явсан",
  late_early: "Хоцорсон, эрт явсан",
  absent: "Тасалсан",
  incomplete: "Явсан цаггүй",
  pending: "Хүлээгдэж буй",
  day_off: "Амралт",
  holiday: "Баяр",
  leave: "Чөлөөтэй",
  trip: "Томилолттой",
};

export const DAY_STATUS_VARIANTS: Record<DayStatus, StatusVariant> = {
  present: "success",
  late: "warning",
  early_leave: "warning",
  late_early: "warning",
  absent: "danger",
  incomplete: "info",
  pending: "neutral",
  day_off: "neutral",
  holiday: "info",
  leave: "info",
  trip: "info",
};

export function formatMinutes(min: number): string {
  if (min <= 0) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} ц ${m} мин` : `${m} мин`;
}
