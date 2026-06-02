import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface Trend {
  value: number;
  label?: string;
}

interface Props {
  title: string;
  value: string | number;
  description: string;
  icon: React.ReactNode;
  highlight?: boolean;
  trend?: Trend;
}

export function MetricCard({ title, value, description, icon, highlight, trend }: Props) {
  return (
    <div className="rounded-xl border border-border bg-card flex flex-col">
      <div className="flex items-start gap-4 p-5 pb-4">
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
            highlight
              ? "bg-gradient-to-br from-accent/20 to-accent/5 text-accent"
              : "bg-muted text-muted-foreground",
          )}
        >
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground truncate">{title}</p>
          <p className="mt-0.5 text-3xl font-bold text-foreground tabular-nums leading-tight">
            {value}
          </p>
          {trend && <TrendIndicator trend={trend} />}
        </div>
      </div>
      <div className="border-t border-border px-5 py-3">
        <p className="text-xs text-muted-foreground">{description}</p>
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
        !positive && !neutral && "text-rose-600 dark:text-rose-400",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>
        {positive ? "+" : ""}{trend.value}%
        {trend.label && <span className="ml-1 font-normal text-muted-foreground">{trend.label}</span>}
      </span>
    </div>
  );
}
