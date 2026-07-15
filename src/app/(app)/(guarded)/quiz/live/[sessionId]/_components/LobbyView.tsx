"use client";

import { useState, useTransition } from "react";
import { Users, Zap, Clock } from "lucide-react";
import { toast } from "sonner";
import { startLiveSession } from "@/server/actions/quiz-live";
import type { LiveStatePayload } from "@/lib/live-quiz-queries";

interface Props {
  sessionId:  string;
  state:      LiveStatePayload;
  isHost:     boolean;
  userId:     string;
}

export function LobbyView({ sessionId, state, isHost }: Props) {
  const [isPending, start] = useTransition();

  function handleStart() {
    start(async () => {
      const res = await startLiveSession(sessionId);
      if (!res.ok) toast.error(res.error);
    });
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-950 via-purple-900 to-indigo-950 flex flex-col items-center justify-center p-4 gap-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm text-white/70 mb-2">
          <div className="h-2 w-2 rounded-full bg-green-400 animate-pulse" />
          Lobby — хүлээж байна
        </div>
        <h1 className="text-3xl font-bold text-white">{state.quizTitle}</h1>
        <p className="text-white/60">{state.totalQuestions} асуулт</p>
      </div>

      {/* Participant list */}
      <div className="w-full max-w-md rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-5 space-y-4">
        <div className="flex items-center gap-2 text-white font-semibold">
          <Users className="h-4 w-4" />
          Нэгдсэн оролцогчид ({state.participants.length})
        </div>
        {state.participants.length === 0 ? (
          <p className="text-white/50 text-sm text-center py-4">Одоогоор хэн ч нэгдээгүй байна...</p>
        ) : (
          <ul className="space-y-2 max-h-64 overflow-y-auto">
            {state.participants.map((p) => (
              <li
                key={p.userId}
                className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-2.5"
              >
                <div className="h-8 w-8 rounded-full bg-violet-500 flex items-center justify-center text-white text-sm font-semibold shrink-0">
                  {p.name.charAt(0).toUpperCase()}
                </div>
                <span className="text-white text-sm font-medium">{p.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Host controls */}
      {isHost && (
        <button
          onClick={handleStart}
          disabled={isPending || state.participants.length === 0}
          className="inline-flex items-center gap-2 rounded-2xl bg-green-500 hover:bg-green-400 disabled:opacity-50 disabled:cursor-not-allowed px-8 py-4 text-lg font-bold text-white transition-all shadow-lg shadow-green-500/30 active:scale-95"
        >
          <Zap className="h-5 w-5" />
          {isPending ? "Эхлүүлж байна..." : "Уралдаан эхлүүлэх"}
        </button>
      )}

      {!isHost && (
        <div className="flex items-center gap-2 text-white/60 text-sm">
          <Clock className="h-4 w-4 animate-spin" style={{ animationDuration: "3s" }} />
          Зохион байгуулагч эхлүүлэхийг хүлээж байна...
        </div>
      )}
    </div>
  );
}
