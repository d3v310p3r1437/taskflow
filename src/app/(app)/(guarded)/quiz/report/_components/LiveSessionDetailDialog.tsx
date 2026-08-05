"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Minus, ListChecks, Trophy } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { formatDate, formatNumber } from "@/lib/utils/format";
import { QUIZ_DIFFICULTY_LABELS, type QuizDifficulty } from "@/db/schema/quiz";
import {
  getLiveSessionDetail, type LiveSessionDetail,
} from "@/server/actions/quiz-report";

const MEDALS = ["🥇", "🥈", "🥉"] as const;

const DIFF_STYLES: Record<QuizDifficulty, string> = {
  easy:   "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-400",
  medium: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
  hard:   "bg-red-100   text-red-700   dark:bg-red-500/15   dark:text-red-400",
};

interface Props {
  sessionId: string | null;   // null = хаалттай
  onClose:   () => void;
}

export function LiveSessionDetailDialog({ sessionId, onClose }: Props) {
  const [data,    setData]    = useState<LiveSessionDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    setData(null);
    setError(null);
    setLoading(true);
    getLiveSessionDetail(sessionId).then((res) => {
      if (!active) return;
      if (res.ok) setData(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [sessionId]);

  return (
    <Dialog open={sessionId !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-6">
            {data ? data.quizTitle : "Уралдааны дэлгэрэнгүй"}
          </DialogTitle>
          {data && (
            <p className="text-xs text-muted-foreground">
              {data.startedAt ? formatDate(data.startedAt) : "—"} · {formatNumber(data.participantCount)} оролцогч
            </p>
          )}
        </DialogHeader>

        {loading && (
          <div className="py-10 text-center text-sm text-muted-foreground animate-pulse">Уншиж байна...</div>
        )}
        {error && !loading && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-6 text-center text-sm text-destructive">
            {error}
          </div>
        )}

        {data && !loading && (
          <div className="space-y-6">
            {/* ── Leaderboard ─────────────────────────────── */}
            <section>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                <Trophy className="h-4 w-4 text-amber-500" /> Эцсийн жагсаалт
              </h3>
              {data.leaderboard.length === 0 ? (
                <p className="text-sm text-muted-foreground">Оролцогч алга.</p>
              ) : (
                <ul className="divide-y divide-border/50 rounded-xl border border-border">
                  {data.leaderboard.map((e) => (
                    <li key={e.userId} className="flex items-center gap-3 px-3 py-2">
                      <span className="w-7 shrink-0 text-center text-sm">
                        {MEDALS[e.rank - 1] ?? <span className="text-muted-foreground">{e.rank}</span>}
                      </span>
                      <UserAvatar src={e.avatarUrl} name={e.name} size="sm" colorSeed={e.userId} />
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{e.name}</span>
                      <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
                        <span className="flex items-center gap-0.5 text-green-600 dark:text-green-400"><CheckCircle2 className="h-3.5 w-3.5" />{e.correctCount}</span>
                        <span className="flex items-center gap-0.5 text-red-600 dark:text-red-400"><XCircle className="h-3.5 w-3.5" />{e.wrongCount}</span>
                        <span className="flex items-center gap-0.5 text-muted-foreground"><Minus className="h-3.5 w-3.5" />{e.unansweredCount}</span>
                      </span>
                      <span className="w-12 shrink-0 text-right text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
                        {formatNumber(e.totalScore)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* ── Асуулт тус бүрийн задаргаа ────────────────── */}
            <section>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                <ListChecks className="h-4 w-4 text-sky-500" /> Асуултын задаргаа
                <span className="text-xs font-normal text-muted-foreground">({formatNumber(data.questions.length)})</span>
              </h3>
              {data.questions.length === 0 ? (
                <p className="text-sm text-muted-foreground">Асуулт алга.</p>
              ) : (
                <ul className="space-y-2">
                  {data.questions.map((q) => {
                    const pct = data.participantCount > 0
                      ? Math.round((q.correctCount / data.participantCount) * 100)
                      : 0;
                    return (
                      <li key={q.questionIndex} className="rounded-xl border border-border p-3 space-y-1.5">
                        <p className="text-sm text-foreground leading-snug">
                          <span className="text-muted-foreground">{q.questionIndex + 1}. </span>
                          {q.questionText}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {q.categoryName && (
                            <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground max-w-[10rem] truncate" title={q.categoryName}>
                              {q.categoryName}
                            </span>
                          )}
                          {q.difficulty in DIFF_STYLES && (
                            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${DIFF_STYLES[q.difficulty as QuizDifficulty]}`}>
                              {QUIZ_DIFFICULTY_LABELS[q.difficulty as QuizDifficulty]}
                            </span>
                          )}
                        </div>
                        {q.correctAnswerText && (
                          <p className="text-xs text-green-600 dark:text-green-400">
                            Зөв хариулт: <span className="text-foreground/80">{q.correctAnswerText}</span>
                          </p>
                        )}
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                          <span>Зөв: <span className="font-medium text-foreground">{formatNumber(q.correctCount)}/{formatNumber(data.participantCount)}</span> ({formatNumber(pct)}%)</span>
                          <span>Дундаж оноо: <span className="font-medium text-foreground">{q.avgScore === null ? "—" : formatNumber(q.avgScore)}</span></span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
