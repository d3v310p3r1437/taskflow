"use client";

import { useState } from "react";
import type { CompositeEvaluationResult, UserCompositeScore } from "@/server/actions/composite-evaluations";
import { ScoreBreakdownDialog } from "./ScoreBreakdownDialog";
import { gradeColorClass } from "./grade-utils";

interface Props {
  result: CompositeEvaluationResult;
}

function fmt(pct: number | null): string {
  if (pct === null) return "—";
  return `${pct.toFixed(2)}%`;
}

export function CompositeTable({ result }: Props) {
  const [selected, setSelected] = useState<UserCompositeScore | null>(null);
  const [search, setSearch] = useState("");

  const filtered = result.users.filter((u) =>
    u.userName.toLowerCase().includes(search.toLowerCase()) ||
    (u.unitName ?? "").toLowerCase().includes(search.toLowerCase())
  );

  // Sort: scored users first (desc by compositeScore), then unscored
  const sorted = [...filtered].sort((a, b) => {
    if (a.compositeScore === null && b.compositeScore === null) return 0;
    if (a.compositeScore === null) return 1;
    if (b.compositeScore === null) return -1;
    return b.compositeScore - a.compositeScore;
  });

  // Criteria weight labels for column headers
  const planCriteria = result.criteria.find((c) => c.key === "plan_fulfillment");
  const taskCriteria = result.criteria.find((c) => c.key === "director_tasks");

  return (
    <>
      {/* Search */}
      <div className="mb-4">
        <input
          type="search"
          placeholder="Хэрэглэгч, нэгжээр хайх..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-sm rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-4 py-3 text-left font-medium text-muted-foreground">Хэрэглэгч</th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground hidden sm:table-cell">Нэгж</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground whitespace-nowrap">
                  {planCriteria ? `${planCriteria.label} (${planCriteria.weight}%)` : "Төлөвлөгөөний биелэлт"}
                </th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground whitespace-nowrap hidden md:table-cell">
                  {taskCriteria ? `${taskCriteria.label} (${taskCriteria.weight}%)` : "Захирлын үүрэг"}
                </th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">Нийлмэл оноо</th>
                <th className="px-4 py-3 text-center font-medium text-muted-foreground">Үнэлгээ</th>
                <th className="px-4 py-3 text-center font-medium text-muted-foreground sr-only">Үйлдэл</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    {search ? "Хайлтад тохирох хэрэглэгч олдсонгүй." : "Хэрэглэгч байхгүй."}
                  </td>
                </tr>
              ) : (
                sorted.map((user) => (
                  <tr key={user.userId} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{user.userName}</div>
                      {user.positionName && (
                        <div className="text-xs text-muted-foreground sm:hidden">{user.unitName}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">
                      <div>{user.unitName ?? "—"}</div>
                      {user.positionName && (
                        <div className="text-xs opacity-70">{user.positionName}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-foreground">
                      <span>{fmt(user.planFulfillmentPct)}</span>
                      {user.planItemCount > 0 && (
                        <div className="text-xs text-muted-foreground">{user.planItemCount} зорилт</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-foreground hidden md:table-cell">
                      <span>{fmt(user.directorTaskPct)}</span>
                      {user.taskEffective > 0 && (
                        <div className="text-xs text-muted-foreground">
                          {user.taskDone}/{user.taskEffective} даалгавар
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-foreground">
                      {user.compositeScore !== null ? `${user.compositeScore.toFixed(2)}%` : "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {user.grade ? (
                        <span
                          className={`inline-flex items-center justify-center rounded-md px-2.5 py-1 text-sm font-bold ${gradeColorClass(user.grade)}`}
                          title={user.gradeLabel ?? undefined}
                        >
                          {user.grade}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => setSelected(user)}
                        className="text-xs text-primary hover:underline"
                      >
                        Задаргаа
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Summary footer */}
        <div className="border-t border-border bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
          Нийт {result.users.length} хэрэглэгч
          {result.users.filter((u) => u.grade).length > 0 && (
            <> · {result.users.filter((u) => u.grade).length} оноо авсан</>
          )}
        </div>
      </div>

      {selected && (
        <ScoreBreakdownDialog
          user={selected}
          criteria={result.criteria}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
