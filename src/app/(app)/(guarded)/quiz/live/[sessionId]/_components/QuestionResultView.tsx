"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Trophy, Timer } from "lucide-react";
import type { LeaderboardEntry } from "@/lib/live-quiz-queries";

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
}

export function QuestionResultView({
  correctAnswerId, leaderboard, myAnswerId, myScore,
  remainingMs, questionIndex, totalQuestions, userId, correctAnswerText,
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-950 via-purple-900 to-indigo-950 flex flex-col p-4 gap-4">
      {/* My result */}
      <div className={[
        "max-w-3xl w-full mx-auto rounded-2xl border-2 p-5 text-center space-y-2",
        isCorrect
          ? "bg-green-500/20 border-green-400/50"
          : myAnswerId
            ? "bg-red-500/20 border-red-400/50"
            : "bg-white/10 border-white/20",
      ].join(" ")}>
        {myAnswerId ? (
          isCorrect ? (
            <>
              <CheckCircle2 className="h-10 w-10 text-green-400 mx-auto" />
              <p className="text-white font-bold text-lg">Зөв! +{myScore} оноо</p>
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
      </div>

      {/* Leaderboard */}
      <div className="max-w-3xl w-full mx-auto rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-5 flex-1 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-white font-semibold">
            <Trophy className="h-4 w-4 text-yellow-400" />
            Лидерборд
          </div>
          <span className="text-white/50 text-sm">
            {isLast ? "Уралдаан дуусах гэж байна..." : `Дараагийн асуулт ${countdown} сек...`}
          </span>
        </div>

        <ul className="space-y-2">
          {leaderboard.map((entry, i) => {
            const isMe = entry.userId === userId;
            return (
              <li
                key={entry.userId}
                className={[
                  "flex items-center gap-3 rounded-xl px-4 py-2.5 transition-colors",
                  isMe ? "bg-violet-500/30 ring-1 ring-violet-400/50" : "bg-white/5",
                ].join(" ")}
              >
                <span className="w-6 text-center text-sm font-bold text-white/60 shrink-0">
                  {i < 3 ? MEDAL[i] : `${entry.rank}`}
                </span>
                <span className={["flex-1 text-sm font-medium", isMe ? "text-violet-200" : "text-white"].join(" ")}>
                  {entry.name}{isMe ? " (Та)" : ""}
                </span>
                <span className="text-white font-bold tabular-nums">{entry.totalScore}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
