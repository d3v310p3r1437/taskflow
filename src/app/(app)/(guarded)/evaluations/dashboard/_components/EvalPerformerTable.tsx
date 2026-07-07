import { cn } from "@/lib/utils";
import type { EvalPerformer } from "@/server/actions/performance-evaluations";

function scoreColor(score: number) {
  if (score >= 90) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 80) return "text-green-600 dark:text-green-400";
  if (score >= 70) return "text-amber-600 dark:text-amber-400";
  if (score >= 60) return "text-orange-600 dark:text-orange-400";
  return "text-red-600 dark:text-red-400";
}

function PerformerList({
  performers,
  startRank,
}: {
  performers: EvalPerformer[];
  startRank: number;
}) {
  if (performers.length === 0) {
    return (
      <p className="text-xs text-muted-foreground py-4 text-center">
        Дууссан үнэлгээ байхгүй.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {performers.map((p, i) => (
        <li key={p.employeeId} className="flex items-center gap-3 py-2.5 px-1">
          <span className="w-5 text-xs font-semibold text-muted-foreground text-right shrink-0">
            {startRank + i}
          </span>
          <span className="flex-1 text-sm font-medium text-foreground truncate">
            {p.lastName.charAt(0)}.{p.firstName}
          </span>
          <span className="text-[10px] text-muted-foreground shrink-0">
            {p.evalCount} үнэлгээ
          </span>
          <span className={cn("text-sm font-bold shrink-0 w-10 text-right", scoreColor(p.avgScore))}>
            {p.avgScore}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function EvalPerformerTable({ performers }: { performers: EvalPerformer[] }) {
  const top    = performers.slice(0, 5);
  const bottom = performers.length > 5 ? [...performers].slice(-5).reverse() : [];

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-1">Шилдэг ажилтнууд</p>
        <PerformerList performers={top} startRank={1} />
      </div>
      {bottom.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground mb-1">Анхаарал шаардсан</p>
          <PerformerList
            performers={bottom}
            startRank={performers.length - bottom.length + 1}
          />
        </div>
      )}
    </div>
  );
}
