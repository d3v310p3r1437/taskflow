"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Award, Loader2, RotateCcw, Hourglass, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { finalizeEvaluation, reopenEvaluation, cancelEvaluation } from "@/server/actions/performance-evaluations";
import { formatDateTime } from "@/lib/utils/format";
import type { EvaluationDetail } from "@/server/actions/performance-evaluations";
import { scoreBgClass } from "@/lib/utils/grade";
import { needsDeviationReason, MAX_SILENT_DEVIATION } from "@/lib/evaluations/composite";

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
  /** EVAL-002: org-wide evaluation:manage may reopen a completed evaluation */
  canReopen?: boolean;
  /** RM-01b: composite score suggestion — pre-fills the score; a larger deviation needs a reason. */
  suggestedScore?: number | null;
}

export function FinalEvaluationPanel({ evaluation, canReopen = false, suggestedScore = null }: Props) {
  const isCompleted = evaluation.status === "completed";
  const isCancelled = evaluation.status === "cancelled";
  // EVAL-005 / Q-07: finalize only after the employee's self-evaluation
  const awaitingSelf = evaluation.status === "initiated";

  const router = useRouter();
  const [isPending, startTrans] = useTransition();
  const [reopenOpen, setReopenOpen]     = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [cancelOpen, setCancelOpen]     = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [score, setScore]       = useState(
    evaluation.finalScore !== null ? String(evaluation.finalScore) : suggestedScore != null ? String(suggestedScore) : "",
  );
  const [comment, setComment]   = useState(evaluation.finalComment ?? "");
  const [error, setError]       = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const reasonRequired = score !== "" && needsDeviationReason(Number(score), suggestedScore);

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
      }
    });
  }

  function handleCancel() {
    setError(null);
    if (!cancelReason.trim()) { setError("Цуцлах шалтгаан оруулна уу."); return; }
    startTrans(async () => {
      const result = await cancelEvaluation(evaluation.id, { reason: cancelReason });
      if (!result.ok) {
        setError(result.error);
      } else {
        setCancelOpen(false);
        setCancelReason("");
        router.refresh();
      }
    });
  }

  function handleReopen() {
    setError(null);
    if (!reopenReason.trim()) { setError("Дахин нээх шалтгаан оруулна уу."); return; }
    startTrans(async () => {
      const result = await reopenEvaluation(evaluation.id, { reason: reopenReason });
      if (!result.ok) {
        setError(result.error);
      } else {
        setReopenOpen(false);
        setReopenReason("");
        router.refresh();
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
        {!isCompleted && !isCancelled && canReopen && !cancelOpen && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setError(null); setCancelOpen(true); }}
            className="h-7 gap-1.5 text-xs text-muted-foreground"
          >
            <Ban className="h-3 w-3" />
            Цуцлах
          </Button>
        )}
        {isCompleted && canReopen && !reopenOpen && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setError(null); setReopenOpen(true); }}
            className="h-7 gap-1.5 text-xs"
          >
            <RotateCcw className="h-3 w-3" />
            Дахин нээх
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
        {isCompleted && reopenOpen && (
          <div className="rounded-lg border border-warning/60 bg-warning-subtle/60 p-4 space-y-3">
            <p className="text-sm text-foreground">
              Дууссан үнэлгээ түгжигдсэн. Дахин нээвэл эцсийн оноог засаад дахин эцэслэх боломжтой болно. Өмнөх оноо, шалтгаан бүртгэгдэж, ажилтанд мэдэгдэл очно.
            </p>
            <Label htmlFor="reopen-reason">Шалтгаан</Label>
            <Textarea
              id="reopen-reason"
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Яагаад дахин нээж байгааг бичнэ үү..."
            />
            {error && <p className="text-sm text-danger-emphasis">{error}</p>}
            <div className="flex gap-2">
              <Button size="sm" onClick={handleReopen} disabled={isPending}>
                {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Нээж байна...</> : "Дахин нээх"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setReopenOpen(false)} disabled={isPending}>Болих</Button>
            </div>
          </div>
        )}

        {cancelOpen && (
          <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
            <p className="text-sm text-foreground">
              Дуусаагүй үнэлгээг цуцална (жишээ нь ажилтан ажлаас гарсан эсвэл урт чөлөө авсан). Шалтгаан бүртгэгдэж, ажилтанд мэдэгдэл очно. Тухайн хугацааны үнэлгээг дараа нь дахин эхлүүлж болно.
            </p>
            <Label htmlFor="cancel-reason">Шалтгаан</Label>
            <Textarea
              id="cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Яагаад цуцалж байгааг бичнэ үү..."
            />
            {error && <p className="text-sm text-danger-emphasis">{error}</p>}
            <div className="flex gap-2">
              <Button size="sm" variant="destructive" onClick={handleCancel} disabled={isPending}>
                {isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Цуцалж байна...</> : "Үнэлгээг цуцлах"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCancelOpen(false)} disabled={isPending}>Болих</Button>
            </div>
          </div>
        )}

        {isCancelled ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Ban className="h-4 w-4" />
            Энэ үнэлгээ цуцлагдсан. Шаардлагатай бол тухайн хугацааны үнэлгээг дахин эхлүүлнэ үү.
          </p>
        ) : awaitingSelf ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Hourglass className="h-4 w-4" />
            Ажилтан өөрийгөө үнэлсний дараа эцсийн үнэлгээ өгнө.
          </p>
        ) : isCompleted ? (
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
            <p className="text-sm text-muted-foreground">
              Ажилтны гүйцэтгэлийг дүгнэж эцсийн оноо өгнө үү.
            </p>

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
              {suggestedScore != null && (
                <p className="text-xs text-muted-foreground">Нэгдсэн онооны санал: <strong>{suggestedScore}</strong></p>
              )}
              {fieldErrors.score && (
                <p className="text-xs text-danger-emphasis">{fieldErrors.score}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="final-comment">
                Тайлбар{" "}
                {reasonRequired
                  ? <span className="text-danger-emphasis">(заавал — саналаас {MAX_SILENT_DEVIATION}-аас их зөрсөн)</span>
                  : <span className="text-muted-foreground">(заавал биш)</span>}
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
                <p className="text-xs text-danger-emphasis">{fieldErrors.comment}</p>
              )}
            </div>

            {error && (
              <p className="text-sm text-danger-emphasis rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex gap-2">
              <Button
                onClick={handleSubmit}
                disabled={isPending || score === "" || (reasonRequired && !comment.trim())}
                size="sm"
              >
                {isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin mr-2" />Хадгалж байна...</>
                ) : (
                  "Эцсийн үнэлгээ өгөх"
                )}
              </Button>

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
