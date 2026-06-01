"use client";

import type { UserCompositeScore, CompositeEvaluationResult } from "@/server/actions/composite-evaluations";
import { gradeColorClass } from "./grade-utils";

interface Props {
  user: UserCompositeScore;
  criteria: CompositeEvaluationResult["criteria"];
  onClose: () => void;
}

function fmt(pct: number | null): string {
  if (pct === null) return "—";
  return `${pct.toFixed(2)}%`;
}

export function ScoreBreakdownDialog({ user, criteria, onClose }: Props) {
  const planCriteria = criteria.find((c) => c.key === "plan_fulfillment");
  const taskCriteria = criteria.find((c) => c.key === "director_tasks");

  const totalActiveWeight = criteria
    .filter((c) => {
      if (c.key === "plan_fulfillment" && user.planFulfillmentPct === null) return false;
      if (c.key === "director_tasks" && user.directorTaskPct === null) return false;
      return true;
    })
    .reduce((s, c) => s + c.weight, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-xl p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">{user.userName}</h2>
            {user.unitName && (
              <p className="text-sm text-muted-foreground">{user.unitName}{user.positionName ? ` · ${user.positionName}` : ""}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground text-xl leading-none"
            aria-label="Хаах"
          >
            ×
          </button>
        </div>

        {/* Formula rows */}
        <div className="rounded-lg border border-border divide-y divide-border text-sm">
          {/* Plan fulfillment */}
          <div className="flex items-center justify-between px-4 py-3 gap-2">
            <div className="min-w-0">
              <p className="font-medium text-foreground">{planCriteria?.label ?? "Төлөвлөгөөний биелэлт"}</p>
              <p className="text-muted-foreground text-xs">
                {user.planItemCount > 0
                  ? `${user.planItemCount} зорилт`
                  : "Зорилт байхгүй"}
              </p>
            </div>
            <div className="text-right shrink-0">
              {user.planFulfillmentPct !== null ? (
                <>
                  <span className="font-mono">{fmt(user.planFulfillmentPct)}</span>
                  <span className="text-muted-foreground"> × {planCriteria?.weight ?? 0}%</span>
                </>
              ) : (
                <span className="text-muted-foreground italic text-xs">тооцохгүй</span>
              )}
            </div>
          </div>

          {/* Director tasks */}
          <div className="flex items-center justify-between px-4 py-3 gap-2">
            <div className="min-w-0">
              <p className="font-medium text-foreground">{taskCriteria?.label ?? "Захирлын үүргийн биелэлт"}</p>
              <p className="text-muted-foreground text-xs">
                {user.taskEffective > 0
                  ? `${user.taskDone} / ${user.taskEffective} даалгавар`
                  : "Даалгавар байхгүй"}
              </p>
            </div>
            <div className="text-right shrink-0">
              {user.directorTaskPct !== null ? (
                <>
                  <span className="font-mono">{fmt(user.directorTaskPct)}</span>
                  <span className="text-muted-foreground"> × {taskCriteria?.weight ?? 0}%</span>
                </>
              ) : (
                <span className="text-muted-foreground italic text-xs">тооцохгүй</span>
              )}
            </div>
          </div>
        </div>

        {/* Weight normalization notice */}
        {totalActiveWeight > 0 && totalActiveWeight < 100 && (
          <p className="text-xs text-muted-foreground">
            * Нэг эх сурвалж байхгүй тул үлдсэн {totalActiveWeight}% жинг 100% болгон нормалчилсан.
          </p>
        )}

        {/* Result */}
        <div className="rounded-lg bg-muted/50 px-4 py-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground mb-1">Нийлмэл оноо</p>
            <p className="text-2xl font-bold text-foreground font-mono">
              {user.compositeScore !== null ? `${user.compositeScore.toFixed(2)}%` : "—"}
            </p>
          </div>
          {user.grade && (
            <div className={`rounded-lg px-5 py-3 text-center ${gradeColorClass(user.grade)}`}>
              <p className="text-3xl font-bold">{user.grade}</p>
              {user.gradeLabel && (
                <p className="text-xs mt-0.5 opacity-80">{user.gradeLabel}</p>
              )}
            </div>
          )}
          {!user.grade && (
            <div className="rounded-lg px-5 py-3 text-center bg-muted text-muted-foreground">
              <p className="text-sm">Тооцох боломжгүй</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
