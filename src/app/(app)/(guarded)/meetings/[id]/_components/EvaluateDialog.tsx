"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Star, X } from "lucide-react";
import { evaluateTarget } from "@/server/actions/meetings";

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
    startTransition(async () => {
      const result = await evaluateTarget(targetId, { score, note });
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
        className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-200 transition-colors dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-400 dark:hover:bg-amber-950/50"
      >
        <Star className="h-3.5 w-3.5" />
        {currentScore !== null ? "Үнэлгээ засах" : "Үнэлэх"}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="text-base font-semibold text-foreground">
                {currentScore !== null ? "Үнэлгээ засах" : "Биелэлт үнэлэх"}
              </h2>
              <button onClick={handleClose} disabled={isPending} className="rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <p className="text-sm text-muted-foreground">
                Хариуцагч: <span className="font-medium text-foreground">{assigneeName}</span>
              </p>

              {/* Score input */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Оноо (0–100) <span className="text-destructive">*</span>
                </label>
                <div className="flex items-center gap-3">
                  <input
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
                    <span className={`text-sm font-semibold ${
                      scoreNum >= 90 ? "text-green-600 dark:text-green-400"
                      : scoreNum >= 70 ? "text-amber-600 dark:text-amber-400"
                      : "text-red-600 dark:text-red-400"
                    }`}>
                      {scoreNum}%
                    </span>
                  )}
                </div>
                {errors.score && <p className="text-xs text-destructive">{errors.score}</p>}
              </div>

              {/* Note */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Тайлбар
                  <span className="ml-1.5 text-xs text-muted-foreground">(заавал биш)</span>
                </label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  disabled={isPending}
                  placeholder="Үнэлгээний тайлбар, санал..."
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 resize-none"
                />
              </div>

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
          </div>
        </div>
      )}
    </>
  );
}
