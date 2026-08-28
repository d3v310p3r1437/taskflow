"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Puzzle, Type, Trophy, PlayCircle, Hourglass, CalendarClock } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { startCrosswordAttempt } from "@/server/actions/crossword-play";
import type { MyCrosswordItem } from "@/server/actions/crossword-play";
import { formatDateTime } from "@/lib/utils/format";

interface Props {
  crosswords: MyCrosswordItem[];
}

function statusBadge(c: MyCrosswordItem) {
  if (c.myStatus === "submitted") return <StatusBadge variant="success" label={`Дууссан · ${c.myScore} оноо`} dot />;
  if (c.myStatus === "in_progress") return <StatusBadge variant="info" label="Үргэлжилж байна" dot />;
  return <StatusBadge variant="neutral" label="Тоглоогүй" />;
}

function isPlayable(c: MyCrosswordItem): boolean {
  if (c.status !== "published") return false;
  const now = new Date();
  if (c.availableFrom && now < new Date(c.availableFrom)) return false;
  if (c.availableTo && now > new Date(c.availableTo)) return false;
  return true;
}

function notPlayableReason(c: MyCrosswordItem): string {
  if (c.status === "closed") return "Хаагдсан";
  const now = new Date();
  if (c.availableFrom && now < new Date(c.availableFrom)) return "Эхлээгүй";
  if (c.availableTo && now > new Date(c.availableTo)) return "Хугацаа дууссан";
  return "Хаагдсан";
}

export function CrosswordCard({ crossword }: { crossword: MyCrosswordItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  function handleStart() {
    start(async () => {
      const res = await startCrosswordAttempt(crossword.id);
      if (!res.ok) { toast.error(res.error); return; }
      if (res.data.alreadyPlayed) {
        router.push(`/crossword/attempts/${res.data.attemptId}`);
        return;
      }
      router.push(`/crossword/${crossword.id}/play?a=${res.data.attemptId}`);
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2">{crossword.title}</h3>
        </div>
        {statusBadge(crossword)}
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5" />
          {crossword.wordCount} үг
        </span>
        <span className="flex items-center gap-1.5">
          <Puzzle className="h-3.5 w-3.5" />
          {crossword.gridRows}×{crossword.gridCols} тор
        </span>
      </div>

      {crossword.myScore !== null && (
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-primary shrink-0" />
          <span className="text-sm font-medium text-foreground">Таны оноо: {crossword.myScore}</span>
        </div>
      )}

      {crossword.myStatus !== "submitted" && crossword.availableTo && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatDateTime(crossword.availableTo)} хүртэл
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        {crossword.myStatus === "not_started" && !isPlayable(crossword) && (
          <StatusBadge variant="neutral" label={notPlayableReason(crossword)} />
        )}
        {crossword.myStatus === "not_started" && isPlayable(crossword) && (
          <button
            type="button"
            onClick={handleStart}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            <PlayCircle className="h-4 w-4" />
            {isPending ? "Эхлүүлж байна..." : "Тоглох"}
          </button>
        )}
        {crossword.myStatus === "in_progress" && crossword.myAttemptId && (
          <Link
            href={`/crossword/${crossword.id}/play?a=${crossword.myAttemptId}`}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 transition-colors"
          >
            <Hourglass className="h-4 w-4" /> Үргэлжлүүлэх
          </Link>
        )}
        {crossword.myStatus === "submitted" && crossword.myAttemptId && (
          <Link
            href={`/crossword/attempts/${crossword.myAttemptId}`}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            Үр дүн харах
          </Link>
        )}
      </div>
    </div>
  );
}

export function MyCrosswordList({ crosswords }: Props) {
  if (crosswords.length === 0) {
    return <EmptyState title="Үгийн сүлжээ байхгүй байна" description="Танд одоогоор тоглох үгийн сүлжээ алга байна." />;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {crosswords.map((c) => <CrosswordCard key={c.id} crossword={c} />)}
    </div>
  );
}
