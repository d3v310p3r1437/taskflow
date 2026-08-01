"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Trophy, Timer, ChevronUp, ChevronDown, Minus } from "lucide-react";
import type { LeaderboardEntry } from "@/lib/live-quiz-queries";
import { formatNumber } from "@/lib/utils/format";
import { DifficultyBadge } from "./DifficultyBadge";
import { CategoryBadge } from "./CategoryBadge";

const MEDAL = ["🥇", "🥈", "🥉"] as const;

interface Props {
  correctAnswerId: string | null;
  leaderboard:     LeaderboardEntry[];
  myAnswerId:      string | null;
  myScore:         number;
  remainingMs:     number;
  questionIndex:   number;
  totalQuestions:  number;
  userId:          string;
  // answer text lookup (passed from parent that has the answers)
  correctAnswerText: string | null;
  difficulty:      string | null;
  categoryName:    string | null;
  explanation:     string | null;
  rankDeltas:      Record<string, number>;   // userId → өмнөх байрнаас өөрчлөлт (+ дээшилсэн)
  questionScores:  Record<string, number>;   // userId → тухайн асуултаас авсан оноо
}

export function QuestionResultView({
  correctAnswerId, leaderboard, myAnswerId, myScore,
  remainingMs, questionIndex, totalQuestions, userId, correctAnswerText, difficulty, categoryName, explanation, rankDeltas, questionScores,
}: Props) {
  const [countdown, setCountdown] = useState(Math.max(0, Math.ceil(remainingMs / 1000)));

  useEffect(() => {
    setCountdown(Math.max(0, Math.ceil(remainingMs / 1000)));
    const t = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) { clearInterval(t); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [questionIndex, remainingMs]);

  const isCorrect = !!myAnswerId && myAnswerId === correctAnswerId;
  const isLast    = questionIndex + 1 >= totalQuestions;

  // Тухайн асуултын ТОП-3: эерэг оноонуудын хамгийн өндөр 3 distinct утга → 🥇🥈🥉.
  // Тэнцүү оноотой бүх хүн ижил медаль авна (ерөнхий leaderboard байрнаас ялгаатай түр тэмдэг).
  const topQScores = Array.from(new Set(Object.values(questionScores).filter((s) => s > 0)))
    .sort((a, b) => b - a)
    .slice(0, 3);
  const questionMedal = (score: number): string | null =>
    score > 0 && topQScores.indexOf(score) >= 0 ? MEDAL[topQScores.indexOf(score)] : null;

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-gradient-to-br from-violet-950 via-purple-900 to-indigo-950 flex flex-col p-3 gap-3">
      {/* My result */}
      <div className={[
        "relative max-w-3xl w-full mx-auto rounded-2xl border-2 p-5 text-center space-y-2",
        isCorrect
          ? "bg-green-500/20 border-green-400/50"
          : myAnswerId
            ? "bg-red-500/20 border-red-400/50"
            : "bg-white/10 border-white/20",
      ].join(" ")}>
        <span className="absolute top-3 right-3 flex items-center gap-1.5 max-w-[60%] justify-end">
          <CategoryBadge categoryName={categoryName} />
          <DifficultyBadge difficulty={difficulty} />
        </span>
        {myAnswerId ? (
          isCorrect ? (
            <>
              <CheckCircle2 className="h-10 w-10 text-green-400 mx-auto" />
              <p className="text-white font-bold text-lg">Зөв! +{formatNumber(myScore)} оноо</p>
            </>
          ) : (
            <>
              <XCircle className="h-10 w-10 text-red-400 mx-auto" />
              <p className="text-white font-bold text-lg">Буруу</p>
            </>
          )
        ) : (
          <>
            <Timer className="h-10 w-10 text-yellow-400 mx-auto" />
            <p className="text-white font-bold text-lg">Хугацаа дуусав</p>
          </>
        )}

        {correctAnswerText && (
          <p className="text-white/70 text-sm">
            Зөв хариулт: <span className="text-white font-medium">{correctAnswerText}</span>
          </p>
        )}
        {explanation && explanation.trim() && (
          <p className="text-white/50 text-xs leading-snug line-clamp-3 mx-auto max-w-xl" title={explanation}>
            Учир нь: {explanation}
          </p>
        )}
      </div>

      {/* Leaderboard */}
      <div className="max-w-3xl w-full mx-auto rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-5 flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-white font-semibold">
            <Trophy className="h-4 w-4 text-yellow-400" />
            Лидерборд
          </div>
          <span className="text-white/50 text-sm">
            {isLast
              ? "Уралдаан дуусах гэж байна..."
              : `Дараагийн асуулт (${questionIndex + 2}/${totalQuestions}) ${countdown} сек...`}
          </span>
        </div>

        <ul className="space-y-2 flex-1 min-h-0 overflow-y-auto">
          {leaderboard.map((entry, i) => {
            const isMe   = entry.userId === userId;
            const delta  = rankDeltas[entry.userId] ?? 0;
            const qScore = questionScores[entry.userId] ?? 0;
            const qMedal = questionMedal(qScore);
            return (
              <li
                key={entry.userId}
                className={[
                  "flex items-center gap-3 rounded-xl px-4 py-2.5 transition-all duration-500",
                  isMe ? "bg-violet-500/30 ring-1 ring-violet-400/50" : "bg-white/5",
                ].join(" ")}
              >
                <span className="w-6 text-center text-sm font-bold text-white/60 shrink-0">
                  {i < 3 ? MEDAL[i] : `${entry.rank}`}
                </span>
                {/* Байрын өөрчлөлт (өмнөх асуултын дүнтэй харьцуулж) */}
                <span className="w-10 shrink-0 flex items-center justify-center">
                  {delta > 0 ? (
                    <span className="flex items-center gap-0.5 rounded-full bg-green-500/25 px-1.5 py-0.5 text-[11px] font-bold text-green-300 tabular-nums">
                      <ChevronUp className="h-3.5 w-3.5" />{delta}
                    </span>
                  ) : delta < 0 ? (
                    <span className="flex items-center gap-0.5 rounded-full bg-red-500/25 px-1.5 py-0.5 text-[11px] font-bold text-red-300 tabular-nums">
                      <ChevronDown className="h-3.5 w-3.5" />{-delta}
                    </span>
                  ) : (
                    <Minus className="h-3 w-3 text-white/25" />
                  )}
                </span>
                <span className={["flex-1 text-sm font-medium", isMe ? "text-violet-200" : "text-white"].join(" ")}>
                  {entry.name}{isMe ? " (Та)" : ""}
                </span>
                <span className="flex items-center gap-1.5 text-xs tabular-nums shrink-0">
                  <span className="flex items-center gap-0.5 text-green-400"><CheckCircle2 className="h-3.5 w-3.5" />{entry.correctCount}</span>
                  <span className="flex items-center gap-0.5 text-red-400"><XCircle className="h-3.5 w-3.5" />{entry.wrongCount}</span>
                  <span className="flex items-center gap-0.5 text-white/40"><Minus className="h-3.5 w-3.5" />{entry.unansweredCount}</span>
                </span>
                {/* Нийт оноо (том) + тухайн асуултаас авсан оноо (+N badge, топ-3 бол медаль) */}
                <span className="flex flex-col items-end w-16 shrink-0 leading-none">
                  <span className="text-white font-bold tabular-nums">{formatNumber(entry.totalScore)}</span>
                  <span
                    key={`${entry.userId}-${questionIndex}`}
                    className={[
                      "animate-score-pop mt-1 flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-bold tabular-nums",
                      qScore > 0 ? "bg-green-500/25 text-green-300" : "bg-white/10 text-white/40",
                    ].join(" ")}
                  >
                    {qMedal && <span className="text-[11px] leading-none">{qMedal}</span>}
                    +{formatNumber(qScore)}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
