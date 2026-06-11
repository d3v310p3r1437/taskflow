import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface Trend {
  value: number;
  label?: string;
}

interface BreakdownItem {
  label: string;
  count: number;
}

interface Props {
  title: string;
  value: string | number;
  description: string;
  icon: React.ReactNode;
  highlight?: boolean;
  color?: "blue" | "green" | "amber" | "rose" | "violet" | "teal";
  trend?: Trend;
  breakdown?: BreakdownItem[];
}

const colorMap = {
  blue:   { bg: "bg-[hsl(213_80%_52%/0.12)]", text: "text-[hsl(213_70%_42%)]", darkText: "dark:text-[hsl(213_70%_65%)]" },
  green:  { bg: "bg-[hsl(152_65%_40%/0.12)]", text: "text-[hsl(152_60%_32%)]", darkText: "dark:text-[hsl(152_55%_55%)]" },
  amber:  { bg: "bg-[hsl(40_90%_50%/0.12)]",  text: "text-[hsl(32_85%_38%)]",  darkText: "dark:text-[hsl(38_80%_58%)]"  },
  rose:   { bg: "bg-[hsl(350_80%_55%/0.12)]", text: "text-[hsl(350_65%_42%)]", darkText: "dark:text-[hsl(350_65%_65%)]" },
  violet: { bg: "bg-[hsl(262_65%_55%/0.12)]", text: "text-[hsl(262_55%_42%)]", darkText: "dark:text-[hsl(262_60%_68%)]" },
  teal:   { bg: "bg-[hsl(176_60%_38%/0.12)]", text: "text-[hsl(176_55%_32%)]", darkText: "dark:text-[hsl(176_50%_55%)]" },
};

export function MetricCard({ title, value, description, icon, highlight, color = "blue", trend, breakdown }: Props) {
  const c = highlight ? colorMap[color] : null;

  return (
    <div
      className="rounded-xl border border-border bg-card flex flex-col overflow-hidden"
      style={{ boxShadow: "var(--shadow)" }}
    >
      <div className="flex items-start gap-4 p-5 pb-4">
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform",
            c
              ? cn(c.bg, c.text, c.darkText)
              : "bg-muted text-muted-foreground",
          )}
        >
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide truncate">{title}</p>
          <p className="mt-1 text-3xl font-bold text-foreground tabular-nums leading-none">
            {value}
          </p>
          {trend && <TrendIndicator trend={trend} />}
        </div>
      </div>
      <div className="border-t border-border bg-muted/30 px-5 py-2.5 space-y-1.5">
        <p className="text-xs text-muted-foreground">{description}</p>
        {breakdown && breakdown.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {breakdown.map((item) => (
              <span
                key={item.label}
                className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                <span className="font-semibold text-foreground tabular-nums">{item.count}</span>
                {item.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TrendIndicator({ trend }: { trend: Trend }) {
  const positive = trend.value > 0;
  const neutral  = trend.value === 0;
  const Icon = neutral ? Minus : positive ? TrendingUp : TrendingDown;

  return (
    <div
      className={cn(
        "mt-1.5 flex items-center gap-1 text-xs font-medium",
        neutral  && "text-muted-foreground",
        positive && "text-emerald-600 dark:text-emerald-400",
        !positive && !neutral && "text-rose-500 dark:text-rose-400",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>
        {positive ? "+" : ""}{trend.value}%
        {trend.label && (
          <span className="ml-1 font-normal text-muted-foreground">{trend.label}</span>
        )}
      </span>
    </div>
  );
}
