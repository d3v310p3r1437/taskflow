"use client";

import { useRouter } from "next/navigation";
import { Trophy, Home } from "lucide-react";
import type { LeaderboardEntry } from "@/lib/live-quiz-queries";

const PODIUM_COLORS = [
  "bg-yellow-500 shadow-yellow-500/40",   // 1st
  "bg-slate-400 shadow-slate-400/40",     // 2nd
  "bg-amber-700 shadow-amber-700/40",     // 3rd
] as const;
const PODIUM_HEIGHTS = ["h-28", "h-20", "h-14"] as const;
const MEDALS = ["🥇", "🥈", "🥉"] as const;

interface Props {
  quizTitle:      string;
  leaderboard:    LeaderboardEntry[];
  userId:         string;
}

export function FinishedView({ quizTitle, leaderboard, userId }: Props) {
  const router = useRouter();
  const top3   = leaderboard.slice(0, 3);
  const rest   = leaderboard.slice(3);
  const me     = leaderboard.find((e) => e.userId === userId);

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
          <p className="text-white text-2xl font-bold">{me.rank} дугаар  ·  {me.totalScore} оноо</p>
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
                <div className={[
                  "h-8 w-8 rounded-full flex items-center justify-center text-white text-xs font-bold",
                  isMe ? "bg-white/40 ring-2 ring-white" : "bg-white/20",
                ].join(" ")}>
                  {entry.name.charAt(0).toUpperCase()}
                </div>
                <p className={[
                  "text-xs font-medium text-center leading-tight line-clamp-2",
                  isMe ? "text-white font-bold" : "text-white",
                ].join(" ")}>
                  {entry.name}{isMe ? " (Та)" : ""}
                </p>
                <p className="text-white/70 text-xs tabular-nums">{entry.totalScore} оноо</p>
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
                <span className={["flex-1 text-sm font-medium", isMe ? "text-violet-200" : "text-white"].join(" ")}>
                  {entry.name}{isMe ? " (Та)" : ""}
                </span>
                <span className="text-white font-bold tabular-nums">{entry.totalScore}</span>
              </div>
            );
          })}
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
