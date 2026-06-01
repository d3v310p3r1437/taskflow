import Link from "next/link";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared";
import { ClipboardList } from "lucide-react";
import type { PlanWithCompletion } from "@/server/actions/dashboard";

const PERIOD_LABEL: Record<string, string> = {
  yearly: "Жилийн",
  quarterly: "Улирлын",
  monthly: "Сарын",
};

function pctColor(pct: number) {
  if (pct >= 90) return "bg-green-500";
  if (pct >= 60) return "bg-yellow-500";
  return "bg-[var(--accent)]";
}

function pctTextColor(pct: number) {
  if (pct >= 90) return "text-green-600 dark:text-green-400";
  if (pct >= 60) return "text-yellow-600 dark:text-yellow-400";
  return "text-[var(--accent)]";
}

interface Props {
  plans: PlanWithCompletion[];
}

export function PlanCompletionList({ plans }: Props) {
  if (plans.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Идэвхтэй төлөвлөгөө байхгүй"
        description="Идэвхтэй төлөвлөгөө байхгүй байна."
      />
    );
  }

  return (
    <ul className="space-y-3">
      {plans.map((plan) => (
        <li key={plan.id}>
          <Link
            href={`/plans/${plan.id}`}
            className="group block rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:bg-muted/50"
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate group-hover:text-[var(--accent)] transition-colors">
                  {plan.title}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {PERIOD_LABEL[plan.periodType] ?? plan.periodType} · {plan.periodYear} он
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className={cn("text-lg font-semibold tabular-nums", pctTextColor(plan.officialPct))}>
                  {plan.officialPct}%
                </span>
                {plan.preliminaryPct > plan.officialPct && (
                  <p className="text-xs text-muted-foreground">
                    урьд. {plan.preliminaryPct}%
                  </p>
                )}
              </div>
            </div>

            {/* Progress bars */}
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
              {plan.preliminaryPct > plan.officialPct && (
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]/25 transition-all duration-500"
                  style={{ width: `${Math.min(100, plan.preliminaryPct)}%` }}
                />
              )}
              <div
                className={cn(
                  "absolute inset-y-0 left-0 rounded-full transition-all duration-500",
                  pctColor(plan.officialPct),
                )}
                style={{ width: `${Math.min(100, plan.officialPct)}%` }}
              />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
