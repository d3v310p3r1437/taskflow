import type { WordSearchLiveLeaderboardRow } from "@/lib/wordsearch/live-leaderboard";

/** RM-14: «all words found» / «finished» markers next to a live leaderboard row. */
export function LeaderboardStatus({ entry }: { entry: Pick<WordSearchLiveLeaderboardRow, "foundWordsCount" | "totalWordsCount" | "finished"> }) {
  const allFound = entry.totalWordsCount > 0 && entry.foundWordsCount >= entry.totalWordsCount;
  if (!allFound && !entry.finished) return null;
  return (
    <span className="flex shrink-0 items-center gap-1">
      {allFound && (
        <span className="rounded-full bg-success-subtle px-1.5 py-0.5 text-xs font-medium text-success-emphasis" title="Бүх үгийг олсон">
          ✓ Бүгд
        </span>
      )}
      {entry.finished && (
        <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground" title="Дуусгасан — оноо эцэслэгдсэн">
          Дуусгасан
        </span>
      )}
    </span>
  );
}
