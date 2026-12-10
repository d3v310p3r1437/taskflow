"use client";

import { Fragment, useEffect, useState } from "react";
import { Activity, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { formatNumber, formatDateTime } from "@/lib/utils/format";
import { getParticipantFoundWords, type ParticipantFoundWord } from "@/server/actions/wordsearch";
// `import type` only — the leaderboard module is server code (db)
import type { WordSearchLiveLeaderboardRow } from "@/lib/wordsearch/live-leaderboard";
import type { WordSearchWordProgress } from "@/lib/wordsearch/word-progress";
import { LeaderboardStatus } from "../../../_components/LeaderboardStatus";

interface Props {
  puzzleId: string;
  /** Live rows from the puzzle SSE stream (`leaderboard` events). */
  rows: WordSearchLiveLeaderboardRow[];
  /** Live counts from the puzzle SSE stream (`word_progress` events); null until the first one. */
  progress: WordSearchWordProgress | null;
  /** Placed words of the puzzle (word list is public to players — RM-12). */
  words: { placementId: string; word: string }[];
}

function formatMinSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * RM-13 (U-17): the organiser follows the game live — players' found/total, provisional score,
 * time and status from the same SSE stream players use, a player's found words on demand,
 * and how many players found each word.
 */
export function PuzzleLiveProgress({ puzzleId, rows, progress, words }: Props) {
  const [openUserId, setOpenUserId] = useState<string | null>(null);
  const [found, setFound] = useState<{ userId: string; count: number; words: ParticipantFoundWord[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A removed player's row disappears from the stream — treat it as closed
  const openRow = rows.find((r) => r.userId === openUserId);
  if (openUserId !== null && !openRow) setOpenUserId(null);
  const openCount = openRow?.foundWordsCount ?? null;

  // Load the open player's words; reload when their count moves (live)
  useEffect(() => {
    if (!openUserId || openCount === null) return;
    if (found && found.userId === openUserId && found.count === openCount) return;
    let cancelled = false;
    getParticipantFoundWords(puzzleId, openUserId)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) { setError(res.error); return; }
        setError(null);
        setFound({ userId: openUserId, count: openCount, words: res.data });
      })
      .catch(() => { if (!cancelled) setError("Холболтын алдаа гарлаа."); });
    return () => { cancelled = true; };
  }, [puzzleId, openUserId, openCount, found]);

  const participantCount = progress?.participantCount ?? 0;
  // Nothing loaded yet for the open player (later loads keep showing the previous list)
  const loading = openUserId !== null && error === null && found?.userId !== openUserId;

  return (
    <section aria-labelledby="ws-live-progress" className="space-y-4">
      <h2 id="ws-live-progress" className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Activity className="h-4 w-4 text-primary" />
        Тоглолтын явц
      </h2>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:col-span-2">
          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Одоогоор тоглож эхэлсэн оролцогч алга.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2 text-left font-semibold">#</th>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">Оролцогч</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Олсон</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Хугацаа</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Оноо</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((r, i) => {
                  const isOpen = r.userId === openUserId;
                  return (
                    <Fragment key={r.userId}>
                      <tr className={isOpen ? "bg-primary/5" : undefined}>
                        <td className="px-3 py-2 text-muted-foreground tabular-nums">{i + 1}</td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => { setError(null); setOpenUserId(isOpen ? null : r.userId); }}
                            aria-expanded={isOpen}
                            className="flex w-full min-w-0 items-center gap-2 text-left"
                          >
                            {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                            <UserAvatar src={r.avatarUrl} name={r.name} size="sm" colorSeed={r.userId} />
                            <span className="min-w-0 flex-1 truncate text-foreground">{r.name}</span>
                            <LeaderboardStatus entry={r} />
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">
                          {formatNumber(r.foundWordsCount)}/{formatNumber(r.totalWordsCount)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatMinSec(r.elapsedSeconds)}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-warning">{formatNumber(r.score)}</td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={5} className="bg-muted/20 px-4 py-3">
                            {error ? (
                              <p className="flex items-center gap-3 text-sm text-danger-emphasis">
                                {error}
                                <button
                                  type="button"
                                  onClick={() => { setError(null); setFound(null); }}
                                  className="rounded-md border border-border px-2 py-0.5 text-xs font-medium text-foreground hover:bg-muted"
                                >
                                  Дахин оролдох
                                </button>
                              </p>
                            ) : loading ? (
                              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Ачаалж байна…
                              </p>
                            ) : found && found.userId === r.userId && found.words.length > 0 ? (
                              <ul aria-label={`${r.name} — олсон үгс`} className="flex flex-wrap gap-1.5">
                                {found.words.map((w) => (
                                  <li
                                    key={w.placementId}
                                    title={formatDateTime(w.foundAt)}
                                    className="rounded-md bg-success-subtle px-2 py-0.5 text-xs font-medium text-success-emphasis"
                                  >
                                    {w.word}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-sm text-muted-foreground">Одоогоор үг олоогүй байна.</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Үг бүрийг олсон оролцогч
          </h3>
          <ul aria-label="Үг бүрийн явц" className="space-y-1.5 text-sm">
            {words.map((w) => {
              const n = progress?.counts[w.placementId] ?? 0;
              const pct = participantCount > 0 ? Math.round((n / participantCount) * 100) : 0;
              return (
                <li key={w.placementId} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-foreground">{w.word}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {n}/{participantCount}
                    </span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
