"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Zap, Radio, Users, ListChecks, CalendarClock, Trophy } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { joinLiveSession } from "@/server/actions/quiz-live";
import type { MyLiveSessionItem } from "@/server/actions/quiz-live";
import { formatDateTime, formatNumber, toRoman } from "@/lib/utils/format";

const RANK_MEDAL: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

type CardState = {
  label:   string;
  variant: "neutral" | "info" | "warning" | "success";
  action:  "join" | "resume" | "result" | "none";
};

// Derive card state from the live session lifecycle — NOT from standard-quiz fields.
function deriveState(s: MyLiveSessionItem): CardState {
  switch (s.sessionStatus) {
    case "finished":
      // Only prior participants may re-open the results (server blocks non-participants).
      return s.joined
        ? { label: "Дууссан", variant: "neutral", action: "result" }
        : { label: "Дууссан", variant: "neutral", action: "none" };
    case "active":
    case "question_result":
      return { label: "Явагдаж байна", variant: "info", action: s.joined ? "resume" : "join" };
    case "lobby":
      return { label: "Элсэлт нээлттэй", variant: "warning", action: s.joined ? "resume" : "join" };
    default: {
      // No session created yet
      if (s.liveStartType === "scheduled" && s.liveScheduledAt && new Date(s.liveScheduledAt) > new Date()) {
        return { label: "Товлосон", variant: "neutral", action: "none" };
      }
      return { label: "Хүлээгдэж байна", variant: "neutral", action: "none" };
    }
  }
}

export function LiveSessionCard({ session }: { session: MyLiveSessionItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const state = deriveState(session);

  function goToSession() {
    if (session.sessionId) router.push(`/quiz/live/${session.sessionId}`);
  }

  function handleJoin() {
    if (!session.sessionId) return;
    start(async () => {
      const res = await joinLiveSession(session.sessionId!);
      if (!res.ok) { toast.error(res.error); return; }
      router.push(`/quiz/live/${session.sessionId}`);
    });
  }

  const isRunning = session.sessionStatus === "active" || session.sessionStatus === "question_result";

  return (
    <div className="rounded-xl border-2 border-violet-200 dark:border-violet-800 bg-gradient-to-br from-violet-50 to-purple-50 dark:from-violet-950/30 dark:to-purple-950/20 p-5 flex flex-col gap-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
            <span className="text-xs font-semibold text-violet-600 dark:text-violet-400 uppercase tracking-wide">Уралдааны горим</span>
          </div>
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2">{session.quizTitle}</h3>
          {session.quizDescription && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{session.quizDescription}</p>
          )}
        </div>
        <StatusBadge variant={state.variant} label={state.label} dot />
      </div>

      {/* Live-only meta — never show duration / attempts / available-to */}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {session.sessionId && session.questionCount > 0 && (
          <span className="flex items-center gap-1.5">
            <ListChecks className="h-3.5 w-3.5" />
            {session.questionCount} асуулт
          </span>
        )}
        {session.sessionId && (
          <span className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            {session.participantCount} оролцогч
          </span>
        )}
        {!session.sessionId && session.liveStartType === "scheduled" && session.liveScheduledAt && (
          <span className="flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" />
            Эхлэх: {formatDateTime(session.liveScheduledAt)}
          </span>
        )}
      </div>

      {isRunning && (
        <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          Уралдаан явагдаж байна!
        </div>
      )}
      {session.sessionStatus === "finished" && session.joined && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {session.myRank !== null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 px-2 py-0.5 font-semibold">
              {RANK_MEDAL[session.myRank] ?? "🏅"} {toRoman(session.myRank)} байр
            </span>
          )}
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Trophy className="h-3.5 w-3.5" />
            {formatNumber(session.totalScore)} оноо
          </span>
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        {state.action === "resume" && (
          <button
            onClick={goToSession}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-700 px-4 py-2 text-sm font-medium text-white transition-colors"
          >
            <Radio className="h-4 w-4" />
            Үргэлжлүүлэх
          </button>
        )}
        {state.action === "join" && (
          <button
            onClick={handleJoin}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition-colors"
          >
            <Zap className="h-4 w-4" />
            {isPending ? "Нэгдэж байна..." : "Нэгдэх"}
          </button>
        )}
        {state.action === "result" && (
          <button
            onClick={goToSession}
            className="inline-flex items-center gap-2 rounded-lg border border-violet-300 dark:border-violet-700 px-4 py-2 text-sm font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/30 transition-colors"
          >
            <Trophy className="h-4 w-4" />
            Дүн харах
          </button>
        )}
        {state.action === "none" && (
          <p className="text-xs text-muted-foreground py-2">
            {session.sessionStatus === "finished"
              ? "Та энэ уралдаанд оролцоогүй."
              : state.label === "Товлосон"
                ? "Товлосон цагт эхэлнэ."
                : "Зохион байгуулагч эхлүүлэхийг хүлээж байна."}
          </p>
        )}
      </div>
    </div>
  );
}

interface Props {
  sessions: MyLiveSessionItem[];
}

export function MyLiveSessionList({ sessions }: Props) {
  if (sessions.length === 0) return null;

  return (
    <section>
      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3 flex items-center gap-2">
        <Zap className="h-3.5 w-3.5 text-violet-500" />
        Уралдааны тест
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sessions.map((s) => <LiveSessionCard key={s.quizId} session={s} />)}
      </div>
    </section>
  );
}
