"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Award, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { finalizeEvaluation } from "@/server/actions/performance-evaluations";
import { formatDateTime } from "@/lib/utils/format";
import type { EvaluationDetail } from "@/server/actions/performance-evaluations";

interface Props {
  evaluation: Pick<
    EvaluationDetail,
    | "id"
    | "status"
    | "selfScore"
    | "selfComment"
    | "selfEvaluatedAt"
    | "finalScore"
    | "finalComment"
    | "evaluatedByLastName"
    | "evaluatedByFirstName"
    | "evaluatedAt"
  >;
}

export function FinalEvaluationPanel({ evaluation }: Props) {
  const isCompleted = evaluation.status === "completed";

  const router = useRouter();
  const [isPending, startTrans] = useTransition();
  const [editing, setEditing]   = useState(!isCompleted);
  const [score, setScore]       = useState(
    evaluation.finalScore !== null ? String(evaluation.finalScore) : "",
  );
  const [comment, setComment]   = useState(evaluation.finalComment ?? "");
  const [error, setError]       = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function handleSubmit() {
    setError(null);
    setFieldErrors({});
    startTrans(async () => {
      const result = await finalizeEvaluation(evaluation.id, {
        score:   score === "" ? undefined : Number(score),
        comment: comment || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      } else {
        router.refresh();
        setEditing(false);
      }
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2.5">
          <Award className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">Эцсийн үнэлгээ</h2>
        </div>
        {isCompleted && !editing && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditing(true)}
            className="h-7 gap-1.5 text-xs"
          >
            <Pencil className="h-3 w-3" />
            Засах
          </Button>
        )}
      </div>

      <div className="p-5 space-y-5">
        {/* Ажилтны өөрийн үнэлгээ (read-only) */}
        {(evaluation.selfScore !== null || evaluation.selfEvaluatedAt) && (
          <div className="rounded-lg border border-border bg-muted/20 px-4 py-3 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Ажилтны өөрийн үнэлгээ
            </p>
            <div className="flex items-center gap-3">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-foreground">
                  {evaluation.selfScore ?? "—"}
                </span>
                <span className="text-sm text-muted-foreground">/100</span>
              </div>
              <ScoreBar score={evaluation.selfScore} />
            </div>
            {evaluation.selfComment && (
              <p className="text-sm text-muted-foreground">{evaluation.selfComment}</p>
            )}
            {evaluation.selfEvaluatedAt && (
              <p className="text-xs text-muted-foreground">
                {formatDateTime(evaluation.selfEvaluatedAt)}
              </p>
            )}
          </div>
        )}

        {/* Эцсийн үнэлгээ — харуулах эсвэл форм */}
        {isCompleted && !editing ? (
          <div className="space-y-3">
            <div className="flex items-center gap-4">
              <div className="flex items-baseline gap-1">
                <span className="text-4xl font-bold text-foreground">
                  {evaluation.finalScore ?? "—"}
                </span>
                <span className="text-lg text-muted-foreground">/100</span>
              </div>
              <ScoreBar score={evaluation.finalScore} />
            </div>
            {evaluation.finalComment && (
              <p className="text-sm text-foreground bg-muted/40 rounded-lg px-4 py-3 border border-border">
                {evaluation.finalComment}
              </p>
            )}
            {evaluation.evaluatedAt && (
              <p className="text-xs text-muted-foreground">
                {evaluation.evaluatedByLastName && evaluation.evaluatedByFirstName
                  ? `${evaluation.evaluatedByLastName.charAt(0)}.${evaluation.evaluatedByFirstName} · `
                  : ""}
                {formatDateTime(evaluation.evaluatedAt)}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {!isCompleted && (
              <p className="text-sm text-muted-foreground">
                Ажилтны гүйцэтгэлийг дүгнэж эцсийн оноо өгнө үү.
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="final-score">
                Оноо <span className="text-muted-foreground">(0–100)</span>
              </Label>
              <Input
                id="final-score"
                type="number"
                min={0}
                max={100}
                step={1}
                placeholder="0–100"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                className="w-32"
              />
              {fieldErrors.score && (
                <p className="text-xs text-destructive">{fieldErrors.score}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="final-comment">
                Тайлбар <span className="text-muted-foreground">(заавал биш)</span>
              </Label>
              <Textarea
                id="final-comment"
                placeholder="Үнэлгээний тайлбар, санал..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                maxLength={1000}
              />
              {fieldErrors.comment && (
                <p className="text-xs text-destructive">{fieldErrors.comment}</p>
              )}
            </div>

            {error && (
              <p className="text-sm text-destructive rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex gap-2">
              <Button
                onClick={handleSubmit}
                disabled={isPending || score === ""}
                size="sm"
              >
                {isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</>
                ) : isCompleted ? (
                  "Шинэчлэх"
                ) : (
                  "Эцсийн үнэлгээ өгөх"
                )}
              </Button>
              {isCompleted && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditing(false);
                    setScore(evaluation.finalScore !== null ? String(evaluation.finalScore) : "");
                    setComment(evaluation.finalComment ?? "");
                    setError(null);
                    setFieldErrors({});
                  }}
                  disabled={isPending}
                >
                  Болих
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreBar({ score }: { score: number | null }) {
  if (score === null) return null;
  const pct = Math.min(100, Math.max(0, score));
  const color =
    pct >= 90 ? "bg-green-500" :
    pct >= 70 ? "bg-amber-500" :
    pct >= 50 ? "bg-orange-500" :
    "bg-red-500";
  return (
    <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
      <div
        className={`h-full rounded-full transition-all ${color}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
