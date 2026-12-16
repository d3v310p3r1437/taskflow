import { Scale } from "lucide-react";
import { EVAL_CRITERIA_LABELS } from "@/db/schema/evaluation-config";
import type { EvaluationReferences } from "@/server/actions/performance-evaluations";
import { scoreTextClass } from "@/lib/utils/grade";

/** RM-01b: suggested composite score (plan fulfilment + meeting assignments) with its A–F grade. */
export function CompositeScoreCard({ refs, frozen }: { refs: EvaluationReferences; frozen: boolean }) {
  const c = refs.composite;
  if (!c) return null; // a snapshot older than RM-01b
  return (
    <section aria-labelledby="composite-h" className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="composite-h" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Scale className="h-4 w-4 text-primary" /> Нэгдсэн оноо (санал)
        </h3>
        {c.score == null ? (
          <span className="text-sm text-muted-foreground">Өгөгдөлгүй</span>
        ) : (
          <span className="flex items-baseline gap-2">
            <span data-testid="composite-score" className={`text-2xl font-bold ${scoreTextClass(c.score)}`}>{c.score}</span>
            <span className="text-sm text-muted-foreground">/ 100</span>
            {c.grade && <span data-testid="composite-grade" className="rounded-md bg-muted px-2 py-0.5 text-sm font-semibold">{c.grade}</span>}
          </span>
        )}
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {c.parts.map((p) => (
          <li key={p.key} className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
            <div className="flex justify-between gap-2">
              <span>{EVAL_CRITERIA_LABELS[p.key]}</span>
              <span className="font-semibold">{p.value == null ? "—" : `${p.value.toFixed(1)}%`}</span>
            </div>
            <div className="text-xs text-muted-foreground">
              Жин {p.weight}%{p.value == null ? " · өгөгдөлгүй" : p.effectiveWeight !== p.weight ? ` → ${p.effectiveWeight}% (дахин хуваасан)` : ""}
              {p.key === "plan_fulfillment" && refs.plans.itemCount > 0 && ` · ${refs.plans.reportedCount}/${refs.plans.itemCount} зорилт батлагдсан`}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Зорилт бүр 100%-д тасалж тооцогдоно; батлагдсан биелэлтгүй зорилт 0%. Эцсийн оноо менежерийн шийдвэр —
        саналаас 10-аас их зөрвөл тайлбар заавал.{frozen ? " Эцэслэх үеийн тохиргоогоор хадгалагдсан." : ""}
      </p>
    </section>
  );
}
