/**
 * Usage:
 *   <StatusBadge variant="success" label="Идэвхтэй" />
 *   <StatusBadge variant="danger"  label="Цуцлагдсан" />
 *   <StatusBadge variant="warning" label="Хянагдаж байна" />
 *
 * Colors come entirely from CSS variables — they follow the dark/light theme
 * and never hard-code a hex value.
 */

import { cn } from "@/lib/utils";

export type StatusVariant = "success" | "warning" | "danger" | "info" | "neutral" | "purple" | "pink";

interface StatusBadgeProps {
  variant: StatusVariant;
  label: string;
  dot?: boolean;
  className?: string;
}

// Light: Tailwind palette soft bg + readable dark text
// Dark:  deep tinted bg (opacity) + bright tinted text
const variantStyles: Record<StatusVariant, string> = {
  success: "bg-green-100  text-green-800  dark:bg-green-900/50  dark:text-green-300",
  warning: "bg-amber-100  text-amber-800  dark:bg-amber-900/50  dark:text-amber-300",
  danger:  "bg-red-100    text-red-700    dark:bg-red-900/50    dark:text-red-300",
  info:    "bg-sky-100    text-sky-700    dark:bg-sky-900/50    dark:text-sky-300",
  purple:  "bg-violet-100 text-violet-600 dark:bg-violet-900/50 dark:text-violet-300",
  pink:    "bg-pink-100   text-pink-800   dark:bg-pink-900/50   dark:text-pink-300",
  neutral: "bg-muted text-muted-foreground",
};

const dotStyles: Record<StatusVariant, string> = {
  success: "bg-green-600",
  warning: "bg-amber-500",
  danger:  "bg-red-500",
  info:    "bg-sky-500",
  purple:  "bg-violet-500",
  pink:    "bg-pink-600",
  neutral: "bg-muted-foreground",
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
