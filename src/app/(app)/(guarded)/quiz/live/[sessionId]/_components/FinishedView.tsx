"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Trophy, Home, CheckCircle2, XCircle, Timer, ListChecks, ChevronDown, Minus } from "lucide-react";
import { getLiveReview, type LiveReviewItem } from "@/server/actions/quiz-live";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { formatNumber } from "@/lib/utils/format";
import { DifficultyBadge } from "./DifficultyBadge";
import { CategoryBadge } from "./CategoryBadge";
import type { LeaderboardEntry } from "@/lib/live-quiz-queries";

const PODIUM_COLORS = [
  "bg-yellow-500 shadow-yellow-500/40",   // 1st
  "bg-slate-400 shadow-slate-400/40",     // 2nd
  "bg-amber-700 shadow-amber-700/40",     // 3rd
] as const;
const PODIUM_HEIGHTS = ["h-28", "h-20", "h-14"] as const;
const MEDALS = ["🥇", "🥈", "🥉"] as const;

interface Props {
  sessionId:      string;
  quizTitle:      string;
  leaderboard:    LeaderboardEntry[];
  userId:         string;
}

export function FinishedView({ sessionId, quizTitle, leaderboard, userId }: Props) {
  const router = useRouter();
  const top3   = leaderboard.slice(0, 3);
  const rest   = leaderboard.slice(3);
  const me     = leaderboard.find((e) => e.userId === userId);

  const [review, setReview]     = useState<LiveReviewItem[] | null>(null);
  const [showReview, setShow]   = useState(false);

  useEffect(() => {
    let active = true;
    getLiveReview(sessionId).then((res) => {
      if (active && res.ok) setReview(res.data);
    });
    return () => { active = false; };
  }, [sessionId]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-950 via-purple-900 to-indigo-950 flex flex-col items-center p-4 gap-8 pt-10">
      {/* Title */}
      <div className="text-center space-y-1">
        <h1 className="text-3xl font-bold text-white">{quizTitle}</h1>
        <p className="text-white/60">Уралдаан дууслаа!</p>
      </div>

      {/* My result banner */}
      {me && (
        <div className="rounded-2xl bg-violet-500/20 border border-violet-400/30 px-6 py-3 text-center">
          <p className="text-violet-200 text-sm">Таны байр</p>
          <p className="text-white text-2xl font-bold">{me.rank} дугаар  ·  {formatNumber(me.totalScore)} оноо</p>
        </div>
      )}

      {/* Podium */}
      {top3.length > 0 && (
        <div className="flex items-end justify-center gap-3 w-full max-w-sm">
          {/* Reorder: 2nd, 1st, 3rd for visual podium */}
          {[top3[1], top3[0], top3[2]].map((entry, visualIdx) => {
            if (!entry) return <div key={visualIdx} className="flex-1" />;
            const actualIdx = visualIdx === 0 ? 1 : visualIdx === 1 ? 0 : 2;
            const isMe = entry.userId === userId;
            return (
              <div
                key={entry.userId}
                className={[
                  "flex-1 flex flex-col items-center gap-2 rounded-xl px-1 py-2",
                  isMe ? "bg-white/15 ring-2 ring-white/70" : "",
                ].join(" ")}
              >
                <div className="text-2xl">{MEDALS[actualIdx]}</div>
                <UserAvatar
                  src={entry.avatarUrl}
                  name={entry.name}
                  size="md"
                  colorSeed={entry.userId}
                  className={isMe ? "rounded-full ring-2 ring-white" : ""}
                />
                <p className={[
                  "text-xs font-medium text-center leading-tight line-clamp-2",
                  isMe ? "text-white font-bold" : "text-white",
                ].join(" ")}>
                  {entry.name}{isMe ? " (Та)" : ""}
                </p>
                <p className="text-white/70 text-xs tabular-nums">{formatNumber(entry.totalScore)} оноо</p>
                <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                  <span className="flex items-center gap-0.5 text-green-400"><CheckCircle2 className="h-3 w-3" />{entry.correctCount}</span>
                  <span className="flex items-center gap-0.5 text-red-400"><XCircle className="h-3 w-3" />{entry.wrongCount}</span>
                  <span className="flex items-center gap-0.5 text-white/50"><Minus className="h-3 w-3" />{entry.unansweredCount}</span>
                </div>
                <div className={[
                  "w-full rounded-t-xl flex items-end justify-center",
                  PODIUM_HEIGHTS[actualIdx],
                  PODIUM_COLORS[actualIdx],
                  isMe ? "shadow-lg ring-2 ring-white/80" : "shadow-lg",
                ].join(" ")}>
                  <span className="text-white font-bold text-lg pb-2">{actualIdx + 1}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rest of leaderboard */}
      {rest.length > 0 && (
        <div className="w-full max-w-md rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-4 space-y-2">
          {rest.map((entry) => {
            const isMe = entry.userId === userId;
            return (
              <div
                key={entry.userId}
                className={[
                  "flex items-center gap-3 rounded-xl px-4 py-2.5",
                  isMe ? "bg-violet-500/30 ring-1 ring-violet-400/50" : "bg-white/5",
                ].join(" ")}
              >
                <span className="w-6 text-center text-sm text-white/50 shrink-0">{entry.rank}</span>
                <UserAvatar src={entry.avatarUrl} name={entry.name} size="sm" colorSeed={entry.userId} />
                <span className={["flex-1 text-sm font-medium", isMe ? "text-violet-200" : "text-white"].join(" ")}>
                  {entry.name}{isMe ? " (Та)" : ""}
                </span>
                <span className="flex items-center gap-1.5 text-xs tabular-nums shrink-0">
                  <span className="flex items-center gap-0.5 text-green-400"><CheckCircle2 className="h-3.5 w-3.5" />{entry.correctCount}</span>
                  <span className="flex items-center gap-0.5 text-red-400"><XCircle className="h-3.5 w-3.5" />{entry.wrongCount}</span>
                  <span className="flex items-center gap-0.5 text-white/40"><Minus className="h-3.5 w-3.5" />{entry.unansweredCount}</span>
                </span>
                <span className="text-white font-bold tabular-nums w-12 text-right shrink-0">{formatNumber(entry.totalScore)}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Асуултын тойм (review) */}
      {review && review.length > 0 && (
        <div className="w-full max-w-md">
          <button
            onClick={() => setShow((v) => !v)}
            className="flex items-center justify-between w-full rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 px-5 py-3 text-white font-medium transition-all"
          >
            <span className="flex items-center gap-2">
              <ListChecks className="h-4 w-4" />
              Асуултын тойм
              <span className="text-white/50 text-sm font-normal">
                ({review.filter((r) => r.isCorrect).length}/{review.length})
              </span>
            </span>
            <ChevronDown className={["h-4 w-4 transition-transform", showReview ? "rotate-180" : ""].join(" ")} />
          </button>

          {showReview && (
            <ul className="mt-3 space-y-2">
              {review.map((item) => (
                <li
                  key={item.questionIndex}
                  className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-1.5"
                >
                  <div className="flex items-start gap-2">
                    <span className="shrink-0 mt-0.5">
                      {item.isCorrect
                        ? <CheckCircle2 className="h-4 w-4 text-green-400" />
                        : item.answered
                          ? <XCircle className="h-4 w-4 text-red-400" />
                          : <Timer className="h-4 w-4 text-yellow-400" />}
                    </span>
                    <p className="flex-1 text-sm text-white leading-snug">
                      <span className="text-white/50">{item.questionIndex + 1}. </span>
                      {item.questionText}
                    </p>
                    {item.isCorrect && (
                      <span className="shrink-0 text-green-400 text-xs font-bold tabular-nums">+{formatNumber(item.score)}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pl-6">
                    <CategoryBadge categoryName={item.categoryName} />
                    <DifficultyBadge difficulty={item.difficulty} />
                  </div>

                  {!item.isCorrect && (
                    <div className="pl-6 space-y-0.5 text-xs">
                      {item.answered && (
                        <p className="text-red-300">
                          Таны хариулт: <span className="text-white/80">{item.myAnswerText}</span>
                        </p>
                      )}
                      {!item.answered && (
                        <p className="text-yellow-300/80">Хариулаагүй</p>
                      )}
                      {item.correctAnswerText && (
                        <p className="text-green-300">
                          Зөв хариулт: <span className="text-white/90">{item.correctAnswerText}</span>
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <button
        onClick={() => router.push("/quiz")}
        className="inline-flex items-center gap-2 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 px-6 py-3 text-white font-medium transition-all"
      >
        <Home className="h-4 w-4" />
        Гарах
      </button>
    </div>
  );
}
