/**
 * Usage:
 *   <StatusBadge variant="success" label="Идэвхтэй" />
 *   <StatusBadge variant="danger"  label="Цуцлагдсан" />
 *   <StatusBadge variant="warning" label="Хянагдаж байна" />
 *
 * Colors: theme tokens only (THEME_TOKENS.md §2). Status variants use subtle bg + emphasis text
 * (≥4.5:1 in both modes, tests/unit/theme-contrast.test.ts). Categorical variants (purple/pink/blue/orange)
 * use a chart-color tint + ring with foreground text, since chart colors are only guaranteed ≥3:1.
 */

import { cn } from "@/lib/utils";

export type StatusVariant = "success" | "warning" | "danger" | "info" | "neutral" | "purple" | "pink" | "blue" | "orange";

interface StatusBadgeProps {
  variant: StatusVariant;
  label: string;
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<StatusVariant, string> = {
  success: "bg-success-subtle text-success-emphasis",
  warning: "bg-warning-subtle text-warning-emphasis",
  danger:  "bg-danger-subtle text-danger-emphasis",
  info:    "bg-info-subtle text-info-emphasis",
  purple:  "bg-chart-3/15 text-foreground ring-1 ring-inset ring-chart-3/40",
  pink:    "bg-chart-5/15 text-foreground ring-1 ring-inset ring-chart-5/40",
  blue:    "bg-chart-1/15 text-foreground ring-1 ring-inset ring-chart-1/40",
  orange:  "bg-chart-7/15 text-foreground ring-1 ring-inset ring-chart-7/40",
  neutral: "bg-muted text-foreground",
};

const dotStyles: Record<StatusVariant, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger:  "bg-danger",
  info:    "bg-info",
  purple:  "bg-chart-3",
  pink:    "bg-chart-5",
  blue:    "bg-chart-1",
  orange:  "bg-chart-7",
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
