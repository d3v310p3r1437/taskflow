"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { submitSelfEvaluation } from "@/server/actions/performance-evaluations";
import { formatDateTime } from "@/lib/utils/format";
import type { EvaluationDetail } from "@/server/actions/performance-evaluations";
import { scoreBgClass } from "@/lib/utils/grade";

interface Props {
  evaluation: Pick<
    EvaluationDetail,
    "id" | "status" | "selfScore" | "selfComment" | "selfEvaluatedAt"
  >;
}

export function SelfEvaluationPanel({ evaluation }: Props) {
  const router = useRouter();
  const [isPending, startTrans] = useTransition();
  // Re-edit үед урьдын утгаар pre-fill хийнэ
  const [score, setScore]     = useState(
    evaluation.selfScore !== null ? String(evaluation.selfScore) : "",
  );
  const [comment, setComment] = useState(evaluation.selfComment ?? "");
  const [error, setError]     = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // completed болохоос өмнө (initiated/self_evaluated) засаж болно
  const canSubmit = evaluation.status !== "completed" && evaluation.status !== "cancelled";

  function handleSubmit() {
    setError(null);
    setFieldErrors({});
    startTrans(async () => {
      const result = await submitSelfEvaluation(evaluation.id, {
        score:   score === "" ? undefined : Number(score),
        comment: comment || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-border bg-muted/30">
        <UserCheck className="h-4 w-4 text-warning" />
        <h2 className="text-sm font-semibold text-foreground">Өөрийн үнэлгээ</h2>
      </div>

      <div className="p-5">
        {evaluation.status === "cancelled" && (
          <p className="mb-3 text-sm text-muted-foreground">Энэ үнэлгээ цуцлагдсан тул өөрийн үнэлгээ өгөх шаардлагагүй.</p>
        )}
        {canSubmit ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Тухайн мөчлөгт өөрийнхөө гүйцэтгэлийг үнэлнэ үү. Оноо нь 0–100 хооронд байх ёстой.
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="self-score">
                Оноо <span className="text-muted-foreground">(0–100)</span>
              </Label>
              <Input
                id="self-score"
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
                <p className="text-xs text-danger-emphasis">{fieldErrors.score}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="self-comment">
                Тайлбар <span className="text-muted-foreground">(заавал биш)</span>
              </Label>
              <Textarea
                id="self-comment"
                placeholder="Гүйцэтгэлийн талаарх тайлбар..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                maxLength={1000}
              />
              {fieldErrors.comment && (
                <p className="text-xs text-danger-emphasis">{fieldErrors.comment}</p>
              )}
            </div>

            {error && (
              <p className="text-sm text-danger-emphasis rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
                {error}
              </p>
            )}

            <Button
              onClick={handleSubmit}
              disabled={isPending || score === ""}
              size="sm"
            >
              {isPending ? (
                <><Loader2 className="h-4 w-4 animate-spin mr-2" />Илгээж байна...</>
              ) : evaluation.selfScore !== null ? (
                "Засах"
              ) : (
                "Өөрийн үнэлгээ илгээх"
              )}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex items-baseline gap-1">
                <span className="text-4xl font-bold text-foreground">
                  {evaluation.selfScore ?? "—"}
                </span>
                <span className="text-lg text-muted-foreground">/100</span>
              </div>
              <ScoreBar score={evaluation.selfScore} />
            </div>

            {evaluation.selfComment && (
              <p className="text-sm text-foreground bg-muted/40 rounded-lg px-4 py-3 border border-border">
                {evaluation.selfComment}
              </p>
            )}

            {evaluation.selfEvaluatedAt && (
              <p className="text-xs text-muted-foreground">
                Илгээсэн: {formatDateTime(evaluation.selfEvaluatedAt)}
              </p>
            )}
            <p className="text-xs text-muted-foreground italic">
              Үнэлгээ дууссан тул өөрийн үнэлгээг засах боломжгүй.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreBar({ score }: { score: number | null }) {
  if (score === null) return null;
  const pct = Math.min(100, Math.max(0, score));
  const color = scoreBgClass(pct); // Q-03
  return (
    <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
      <div
        className={`h-full rounded-full transition-all ${color}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
