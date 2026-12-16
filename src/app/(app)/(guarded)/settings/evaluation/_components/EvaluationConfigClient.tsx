"use client";

import { useMemo, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EVAL_CRITERIA_KEYS, EVAL_CRITERIA_LABELS, type EvalCriteriaKey } from "@/db/schema/evaluation-config";
import { DEFAULT_GRADES, DEFAULT_WEIGHTS, gradeScaleProblems, weightsProblem, type GradeBand } from "@/lib/evaluations/composite";
import { saveEvaluationConfig } from "@/server/actions/evaluation-config";
import type { EvalConfig } from "@/lib/evaluations/config";
import { cn } from "@/lib/utils";

export function EvaluationConfigClient({ initial, canEdit }: { initial: EvalConfig; canEdit: boolean }) {
  const [weights, setWeights] = useState<Record<EvalCriteriaKey, string>>(
    Object.fromEntries(EVAL_CRITERIA_KEYS.map((k) => [k, String(initial.weights[k])])) as Record<EvalCriteriaKey, string>,
  );
  const [grades, setGrades] = useState<{ grade: GradeBand["grade"]; min: string; max: string }[]>(
    initial.grades.map((g) => ({ grade: g.grade, min: String(g.min), max: String(g.max) })),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const numW = useMemo(() => Object.fromEntries(EVAL_CRITERIA_KEYS.map((k) => [k, Number(weights[k]) || 0])) as Record<EvalCriteriaKey, number>, [weights]);
  const sum = EVAL_CRITERIA_KEYS.reduce((s, k) => s + numW[k], 0);
  const wProblem = weightsProblem(numW);
  const numG = grades.map((g) => ({ grade: g.grade, min: Number(g.min), max: Number(g.max) }));
  const gProblems = gradeScaleProblems(numG);
  const invalid = !!wProblem || gProblems.errors.length > 0 || grades.some((g) => g.min === "" || g.max === "");

  function save() {
    setError(null);
    start(async () => {
      const res = await saveEvaluationConfig({ weights: numW, grades: numG });
      if (res.ok) toast.success("Үнэлгээний тохиргоо хадгалагдлаа.");
      else setError(res.error);
    });
  }

  function reset() {
    setWeights(Object.fromEntries(EVAL_CRITERIA_KEYS.map((k) => [k, String(DEFAULT_WEIGHTS[k])])) as Record<EvalCriteriaKey, string>);
    setGrades(DEFAULT_GRADES.map((g) => ({ grade: g.grade, min: String(g.min), max: String(g.max) })));
  }

  return (
    <div className="space-y-6">
      {initial.isDefault && (
        <p className="rounded-lg bg-info-subtle px-3 py-2 text-sm text-info-emphasis">Одоогоор анхдагч тохиргоо (70/30) ашиглагдаж байна.</p>
      )}

      <section className="rounded-xl border border-border bg-card p-5 space-y-4" aria-labelledby="weights-h">
        <h2 id="weights-h" className="font-medium">Нэгдсэн онооны жин</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {EVAL_CRITERIA_KEYS.map((k) => (
            <label key={k} className="space-y-1.5 text-sm">
              <span className="font-medium">{EVAL_CRITERIA_LABELS[k]} (%)</span>
              <Input type="number" min={0} max={100} step="1" value={weights[k]} disabled={!canEdit}
                onChange={(e) => setWeights((w) => ({ ...w, [k]: e.target.value }))} />
            </label>
          ))}
        </div>
        <p className={cn("text-sm", wProblem ? "text-danger-emphasis" : "text-muted-foreground")} aria-live="polite">
          Нийлбэр: <strong>{sum}%</strong>{wProblem ? ` — ${wProblem}` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          Аль нэг хэсгийн өгөгдөл байхгүй бол (жишээ нь хурлын үүрэг үнэлэгдээгүй) түүний жин бусад хэсэгт хуваагдана.
          Зорилт бүрийн биелэлт 100%-д тасалж тооцогдоно.
        </p>
      </section>

      <section className="rounded-xl border border-border bg-card p-5 space-y-4" aria-labelledby="grades-h">
        <h2 id="grades-h" className="font-medium">A–F үнэлгээний босго</h2>
        <div className="space-y-2">
          {grades.map((g, i) => (
            <div key={g.grade} className="flex items-center gap-3 text-sm">
              <span className="w-8 text-center text-base font-semibold">{g.grade}</span>
              <Input aria-label={`${g.grade} доод оноо`} type="number" min={0} max={100} className="w-24" value={g.min} disabled={!canEdit}
                onChange={(e) => setGrades((gs) => gs.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))} />
              <span className="text-muted-foreground">–</span>
              <Input aria-label={`${g.grade} дээд оноо`} type="number" min={0} max={100} className="w-24" value={g.max} disabled={!canEdit}
                onChange={(e) => setGrades((gs) => gs.map((x, j) => (j === i ? { ...x, max: e.target.value } : x)))} />
            </div>
          ))}
        </div>
        <div aria-live="polite" className="space-y-1 text-sm">
          {gProblems.errors.map((m) => <p key={m} className="text-danger-emphasis">{m}</p>)}
          {gProblems.warnings.map((m) => <p key={m} className="text-warning-emphasis">Анхааруулга: {m}</p>)}
        </div>
      </section>

      {error && <p role="alert" className="text-sm text-danger-emphasis">{error}</p>}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={pending || invalid}>
            {pending && <Loader2 className="size-4 animate-spin" />} Хадгалах
          </Button>
          <Button variant="outline" onClick={reset} disabled={pending}>Анхдагч утга</Button>
        </div>
      )}
    </div>
  );
}
