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

export type StatusVariant = "success" | "warning" | "danger" | "info" | "neutral";

interface StatusBadgeProps {
  variant: StatusVariant;
  label: string;
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<StatusVariant, string> = {
  success: "bg-[hsl(142_76%_93%)] text-[hsl(142_72%_29%)] dark:bg-[hsl(142_40%_18%)] dark:text-[hsl(142_60%_60%)]",
  warning: "bg-[hsl(38_95%_92%)] text-[hsl(32_95%_35%)] dark:bg-[hsl(38_40%_18%)] dark:text-[hsl(38_80%_60%)]",
  danger:  "bg-[hsl(0_93%_94%)] text-[hsl(0_72%_40%)] dark:bg-[hsl(0_40%_18%)] dark:text-[hsl(0_70%_65%)]",
  info:    "bg-[hsl(214_95%_93%)] text-[hsl(214_80%_35%)] dark:bg-[hsl(214_40%_18%)] dark:text-[hsl(214_70%_65%)]",
  neutral: "bg-muted text-muted-foreground",
};

const dotStyles: Record<StatusVariant, string> = {
  success: "bg-[hsl(142_72%_40%)]",
  warning: "bg-[hsl(32_95%_44%)]",
  danger:  "bg-[hsl(0_72%_50%)]",
  info:    "bg-[hsl(214_80%_50%)]",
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
