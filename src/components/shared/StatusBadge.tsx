/**
 * Usage:
 *   <StatusBadge variant="success" label="Идэвхтэй" />
 *   <StatusBadge variant="danger"  label="Цуцлагдсан" />
 *   <StatusBadge variant="warning" label="Хянагдаж байна" />
 *
 * Colors: Tailwind palette classes (-200 bg / -900 text in light; deep bg / -200 text in dark).
 * All pairs ≥7:1 contrast (WCAG AA). Never use bg-muted or arbitrary hex.
 */

import { cn } from "@/lib/utils";

export type StatusVariant = "success" | "warning" | "danger" | "info" | "neutral" | "purple" | "pink" | "blue" | "orange";

interface StatusBadgeProps {
  variant: StatusVariant;
  label: string;
  dot?: boolean;
  className?: string;
}

// Light: soft pastel bg + very dark text (≥7:1 contrast, WCAG AA ✓)
// Dark:  deep tinted bg + bright tinted text
const variantStyles: Record<StatusVariant, string> = {
  success: "bg-green-200  text-green-900  dark:bg-green-900/50  dark:text-green-300",
  warning: "bg-amber-200  text-amber-900  dark:bg-amber-900/50  dark:text-amber-300",
  danger:  "bg-red-200    text-red-900    dark:bg-red-900/50    dark:text-red-300",
  info:    "bg-sky-200    text-sky-900    dark:bg-sky-900/50    dark:text-sky-300",
  purple:  "bg-violet-200 text-violet-900 dark:bg-violet-900/50 dark:text-violet-300",
  pink:    "bg-pink-200   text-pink-900   dark:bg-pink-900/50   dark:text-pink-300",
  blue:    "bg-blue-200   text-blue-900   dark:bg-blue-900/50   dark:text-blue-300",
  orange:  "bg-orange-200 text-orange-900 dark:bg-orange-900/50 dark:text-orange-300",
  neutral: "bg-slate-200  text-slate-900  dark:bg-slate-700     dark:text-slate-200",
};

const dotStyles: Record<StatusVariant, string> = {
  success: "bg-green-600",
  warning: "bg-amber-500",
  danger:  "bg-red-500",
  info:    "bg-sky-500",
  purple:  "bg-violet-500",
  pink:    "bg-pink-600",
  blue:    "bg-blue-600",
  orange:  "bg-orange-500",
  neutral: "bg-slate-600",
};

export function StatusBadge({ variant, label, dot = false, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        variantStyles[variant],
        className
      )}
    >
      {dot && (
        <span className={cn("h-1.5 w-1.5 rounded-full", dotStyles[variant])} />
      )}
      {label}
    </span>
  );
}
