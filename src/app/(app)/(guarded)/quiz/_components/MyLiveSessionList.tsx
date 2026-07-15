"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Zap, Radio, Users } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { joinLiveSession } from "@/server/actions/quiz-live";
import { LIVE_SESSION_STATUS_LABELS } from "@/db/schema/quiz";
import type { MyLiveSessionItem } from "@/server/actions/quiz-live";

const STATUS_VARIANT: Record<string, "neutral" | "info" | "warning"> = {
  lobby:           "neutral",
  active:          "info",
  question_result: "warning",
};

function LiveSessionCard({ session }: { session: MyLiveSessionItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  function handleJoin() {
    start(async () => {
      const res = await joinLiveSession(session.sessionId);
      if (!res.ok) { toast.error(res.error); return; }
      router.push(`/quiz/live/${session.sessionId}`);
    });
  }

  function handleResume() {
    router.push(`/quiz/live/${session.sessionId}`);
  }

  const isActive = session.status === "active" || session.status === "question_result";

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
        <StatusBadge
          variant={STATUS_VARIANT[session.status] ?? "neutral"}
          label={LIVE_SESSION_STATUS_LABELS[session.status as keyof typeof LIVE_SESSION_STATUS_LABELS] ?? session.status}
          dot
        />
      </div>

      {session.joined && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5" />
          <span>Нэгдсэн · {session.totalScore} оноо</span>
        </div>
      )}

      {isActive && (
        <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          Уралдаан явагдаж байна!
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        {session.joined ? (
          <button
            onClick={handleResume}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-700 px-4 py-2 text-sm font-medium text-white transition-colors"
          >
            <Radio className="h-4 w-4" />
            Үргэлжлүүлэх
          </button>
        ) : (
          <button
            onClick={handleJoin}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition-colors"
          >
            <Zap className="h-4 w-4" />
            {isPending ? "Нэгдэж байна..." : "Нэгдэх"}
          </button>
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
        {sessions.map((s) => <LiveSessionCard key={s.sessionId} session={s} />)}
      </div>
    </section>
  );
}
