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

export type StatusVariant = "success" | "warning" | "danger" | "info" | "neutral" | "purple";

interface StatusBadgeProps {
  variant: StatusVariant;
  label: string;
  dot?: boolean;
  className?: string;
}

// Light: soft tinted bg (low saturation, very high lightness) + legible dark tinted text
// Dark:  deep tinted bg + bright tinted text
const variantStyles: Record<StatusVariant, string> = {
  success: "bg-[hsl(142_45%_92%)] text-[hsl(142_55%_30%)] dark:bg-[hsl(142_38%_16%)] dark:text-[hsl(142_55%_58%)]",
  warning: "bg-[hsl(38_55%_92%)]  text-[hsl(32_60%_34%)]  dark:bg-[hsl(38_38%_16%)]  dark:text-[hsl(38_70%_58%)]",
  danger:  "bg-[hsl(0_55%_93%)]   text-[hsl(0_60%_38%)]   dark:bg-[hsl(0_38%_16%)]   dark:text-[hsl(0_65%_62%)]",
  info:    "bg-[hsl(214_50%_93%)]  text-[hsl(214_60%_34%)]  dark:bg-[hsl(214_38%_16%)]  dark:text-[hsl(214_65%_62%)]",
  purple:  "bg-[hsl(270_45%_93%)]  text-[hsl(270_50%_35%)]  dark:bg-[hsl(270_38%_16%)]  dark:text-[hsl(270_55%_62%)]",
  neutral: "bg-muted text-muted-foreground",
};

const dotStyles: Record<StatusVariant, string> = {
  success: "bg-[hsl(142_55%_38%)]",
  warning: "bg-[hsl(32_60%_42%)]",
  danger:  "bg-[hsl(0_60%_48%)]",
  info:    "bg-[hsl(214_60%_48%)]",
  purple:  "bg-[hsl(270_50%_45%)]",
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
