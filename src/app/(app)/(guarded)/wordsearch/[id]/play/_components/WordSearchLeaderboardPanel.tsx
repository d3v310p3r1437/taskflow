"use client";

import { Trophy } from "lucide-react";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { formatNumber } from "@/lib/utils/format";
// `import type` — compile-time-д бүрэн арилдаг тул live-leaderboard.ts-ийн db-хамааралтай
// runtime код client bundle-д ОРОХГҮЙ (зөвхөн төрлийг дахин ашиглана, тип давхардуулахгүй).
import type { WordSearchLiveLeaderboardRow } from "@/lib/wordsearch/live-leaderboard";
import { LeaderboardStatus } from "../../../_components/LeaderboardStatus";

interface Props {
  rows: WordSearchLiveLeaderboardRow[];
  meUserId: string;
}

function rankColor(rank: number): string {
  if (rank === 1) return "text-warning";
  if (rank === 2) return "text-muted-foreground";
  if (rank === 3) return "text-chart-7";
  return "text-muted-foreground";
}

// Тоглож байх үеийн бодит цагийн тэргүүлэгчид — цэвэр харагдац компонент, `rows`-ыг
// эцэг (WordSearchPlayGrid) EventSource-оор дамжуулна (нэг SSE холболт хуваалцахын тулд,
// word_found toast-той хамт). Оноо ЗАВСРЫН (provisional) — Дуусгах дарахад ижил
// томьёогоор эцэслэгдэнэ.
export function WordSearchLeaderboardPanel({ rows, meUserId }: Props) {
  if (rows.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center gap-2">
        <Trophy className="h-4 w-4 text-warning" />
        <h3 className="text-sm font-semibold text-foreground">Тэргүүлэгчид</h3>
      </div>
      <ul className="divide-y divide-border/50 max-h-96 overflow-y-auto">
        {rows.map((entry, i) => {
          const rank = i + 1;
          const isMe = entry.userId === meUserId;
          return (
            <li
              key={entry.userId}
              className={`flex items-center gap-2 px-4 py-2.5 ${isMe ? "bg-primary/5" : ""}`}
            >
              <span className={`flex w-6 shrink-0 items-center justify-center text-sm font-semibold ${rankColor(rank)}`}>
                {rank}
              </span>
              <UserAvatar src={entry.avatarUrl} name={entry.name} size="sm" colorSeed={entry.userId} />
              <span className={`flex-1 min-w-0 truncate text-sm ${isMe ? "font-semibold text-foreground" : "text-foreground"}`}>
                {entry.name}{isMe && <span className="ml-1 text-xs text-primary">(Та)</span>}
              </span>
              <LeaderboardStatus entry={entry} />
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatNumber(entry.foundWordsCount)}/{formatNumber(entry.totalWordsCount)}
              </span>
              <span className="w-12 shrink-0 text-right text-sm font-semibold text-warning tabular-nums">
                {formatNumber(entry.score)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
