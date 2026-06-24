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
  blue:   { bg: "bg-blue-500/10",    text: "text-blue-700",    darkText: "dark:text-blue-400"    },
  green:  { bg: "bg-emerald-600/10", text: "text-emerald-700", darkText: "dark:text-emerald-400" },
  amber:  { bg: "bg-amber-500/10",   text: "text-amber-700",   darkText: "dark:text-amber-400"   },
  rose:   { bg: "bg-rose-500/10",    text: "text-rose-700",    darkText: "dark:text-rose-400"    },
  violet: { bg: "bg-violet-500/10",  text: "text-violet-700",  darkText: "dark:text-violet-400"  },
  teal:   { bg: "bg-teal-600/10",    text: "text-teal-700",    darkText: "dark:text-teal-500"    },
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
