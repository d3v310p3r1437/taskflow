"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { evaluateTarget } from "@/server/actions/meetings";
import { scoreTextClass } from "@/lib/utils/grade";
import { ModalFrame } from "@/components/shared/ModalFrame";
import { FieldShell } from "@/components/shared/form/FormField";
import { checkFields } from "@/lib/validators/field-errors";
import { showClientErrors } from "@/components/shared/form/client-errors";
import { evaluateTargetSchema } from "@/lib/validators/meetings";

interface Props {
  targetId: string;
  currentScore: number | null;
  currentNote: string | null;
  assigneeName: string;
}

export function EvaluateDialog({ targetId, currentScore, currentNote, assigneeName }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState(currentScore?.toString() ?? "");
  const [note, setNote] = useState(currentNote ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function handleOpen() {
    setScore(currentScore?.toString() ?? "");
    setNote(currentNote ?? "");
    setErrors({});
    setOpen(true);
  }

  function handleClose() {
    if (!isPending) setOpen(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    // RM-18: same schema as the server action — inline errors without a round trip.
    const values = { score, note };
    const clientErrors = checkFields(evaluateTargetSchema, values);
    if (clientErrors) { setErrors(clientErrors); showClientErrors(clientErrors, e.currentTarget); return; }

    startTransition(async () => {
      const result = await evaluateTarget(targetId, values);
      if (!result.ok) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        toast.error(result.error);
        return;
      }
      toast.success(currentScore !== null ? "Үнэлгээ шинэчлэгдлээ." : "Үнэлгээ амжилттай хадгалагдлаа.");
      setOpen(false);
      router.refresh();
    });
  }

  const scoreNum = Number(score);
  const scoreValid = score !== "" && !isNaN(scoreNum) && scoreNum >= 0 && scoreNum <= 100;

  return (
    <>
      <button
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-md border border-warning/30 bg-warning-subtle px-3 py-1.5 text-xs font-medium text-warning-emphasis hover:bg-warning/20 transition-colors"
      >
        <Star className="h-3.5 w-3.5" />
        {currentScore !== null ? "Үнэлгээ засах" : "Үнэлэх"}
      </button>

      <ModalFrame
        open={open}
        onClose={handleClose}
        title={currentScore !== null ? "Үнэлгээ засах" : "Биелэлт үнэлэх"}
        size="md"
        busy={isPending}
      >
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-sm text-muted-foreground">
            Хариуцагч: <span className="font-medium text-foreground">{assigneeName}</span>
          </p>

          {/* Score input */}
          <div className="space-y-1.5">
            <label htmlFor="score" className="text-sm font-medium text-foreground">
              Оноо (0–100) <span className="text-danger-emphasis">*</span>
            </label>
            <div className="flex items-center gap-3">
              <input
                id="score"
                aria-invalid={errors.score ? true : undefined}
                aria-describedby={errors.score ? "score-error" : undefined}
                type="number"
                min={0}
                max={100}
                value={score}
                onChange={(e) => setScore(e.target.value)}
                disabled={isPending}
                placeholder="0–100"
                className="w-28 rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
              />
              {scoreValid && (
                <span className={`text-sm font-semibold ${scoreTextClass(scoreNum)}`}>
                  {scoreNum}%
                </span>
              )}
            </div>
            {errors.score && <p id="score-error" role="alert" className="text-xs text-danger-emphasis">{errors.score}</p>}
          </div>

          {/* Note */}
          <FieldShell id="note" label={<>Тайлбар<span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span></>} error={errors.note}>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              disabled={isPending}
              placeholder="Үнэлгээний тайлбар, санал..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 resize-none"
            />
          </FieldShell>

          <div className="flex justify-end gap-3 pt-1 border-t border-border">
            <button
              type="button"
              onClick={handleClose}
              disabled={isPending}
              className="rounded-lg border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              Болих
            </button>
            <button
              type="submit"
              disabled={isPending || !scoreValid}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
            >
              {isPending ? "Хадгалж байна..." : currentScore !== null ? "Шинэчлэх" : "Үнэлэх"}
            </button>
          </div>
        </form>
      </ModalFrame>
    </>
  );
}
