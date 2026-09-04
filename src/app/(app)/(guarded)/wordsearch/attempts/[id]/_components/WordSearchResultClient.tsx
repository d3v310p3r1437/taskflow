"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Trophy, Clock, CheckCircle2, XCircle } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import { WORDSEARCH_FOUND_COLORS } from "@/lib/wordsearch/colors";
import type { WordSearchAttemptResult, WordSearchAttemptLeaderboardEntry } from "@/server/actions/wordsearch-play";

interface Props {
  result:      WordSearchAttemptResult;
  leaderboard: WordSearchAttemptLeaderboardEntry[];
  meUserId:    string;
}

function rankColor(rank: number): string {
  if (rank === 1) return "text-amber-500";
  if (rank === 2) return "text-slate-400";
  if (rank === 3) return "text-orange-600";
  return "text-muted-foreground";
}

function formatMinSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function WordSearchResultClient({ result, leaderboard, meUserId }: Props) {
  const elapsedSeconds = result.submittedAt
    ? Math.round((new Date(result.submittedAt).getTime() - new Date(result.startedAt).getTime()) / 1000)
    : 0;
  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;

  // Сервер эхэндээ "live" эх сурвалжаас (in_progress + submitted хоёуланг) уншсан жагсаалт
  // дамжуулна (getWordSearchAttemptLeaderboard) — ЭНЭ хуудсанд ирэхэд бусад тоглогч ХАРАХАН
  // тоглож дуусаагүй байж болно, тэдний "одоогийн" явцыг ЧУЛУУЖУУЛАЛТГҮЙ (frozen БИШ) харуулах
  // ёстой тул play page-тэй ИЖИЛ SSE stream-ийг сонсож дараагийн шинэчлэлтүүдийг live авна.
  const [rows, setRows] = useState(leaderboard);

  useEffect(() => {
    const es = new EventSource(`/api/wordsearch/${result.puzzleId}/stream`);
    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === "leaderboard") {
          // Raw rows-д rank/isMe байхгүй (broadcast нь бүх сонсогчид ижилхэн байдаг тул) —
          // эрэмбэ аль хэдийн серверт эрэмбэлэгдсэн тул индексээр rank тооцно хангалттай.
          setRows(payload.rows.map((r: Omit<WordSearchAttemptLeaderboardEntry, "rank" | "isMe">, i: number) => ({
            ...r, rank: i + 1, isMe: r.userId === meUserId,
          })));
        }
      } catch { /* keepalive comment эсвэл танигдаагүй payload — алгасна */ }
    };
    es.onerror = () => console.debug("wordsearch result stream алдаа/тасарлаа");
    return () => es.close();
  }, [result.puzzleId, meUserId]);

  // Олдсон үг тус бүрд тогтмол өнгө оноож, тэдгээрийн зам дагуух нүдийг тэмдэглэнэ. Олдоогүй
  // үгсийн замыг ЗӨВХӨН тодруулах хүрээгээр (өнгөгүй) харуулна — тоглогч хаана байснаа хардаг.
  const { foundCellColor, missedCells } = useMemo(() => {
    const foundCellColor = new Map<string, number>();
    const missedCells = new Set<string>();
    let colorIndex = 0;
    for (const w of result.words) {
      const dr = w.dr, dc = w.dc;
      const cells: [number, number][] = [];
      for (let i = 0; i < w.word.length; i++) cells.push([w.startRow + dr * i, w.startCol + dc * i]);
      if (w.found) {
        const idx = colorIndex % WORDSEARCH_FOUND_COLORS.length;
        colorIndex++;
        for (const [r, c] of cells) foundCellColor.set(`${r},${c}`, idx);
      } else {
        for (const [r, c] of cells) missedCells.add(`${r},${c}`);
      }
    }
    return { foundCellColor, missedCells };
  }, [result.words]);

  const cellSize = result.gridCols > 20 || result.gridRows > 20 ? 28 : 32;
  // Тоглох хуудасны адил (WordSearchPlayGrid) — үгсийн жагсаалтыг торны бодит өндөрт
  // тааруулж CSS multi-column-оор олон баганад хуваана (доош хэт сунахаас сэргийлнэ).
  const gridHeightPx = result.gridRows * cellSize + (result.gridRows - 1) * 2;

  return (
    <div className="space-y-6">
      <PageHeader
        title={result.title}
        description="Тоглосон үр дүн"
        actions={
          <Link
            href="/quiz"
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            Миний тест рүү буцах
          </Link>
        }
      />

      {/* Score summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5 flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            <Trophy className="h-6 w-6 text-primary" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Нийт оноо</p>
            <p className="text-2xl font-bold text-foreground">{result.score}</p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-100 dark:bg-green-900/30">
            <CheckCircle2 className="h-6 w-6 text-green-600 dark:text-green-400" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Олсон үг</p>
            <p className="text-2xl font-bold text-foreground">{result.foundWordsCount}/{result.totalWordsCount}</p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-100 dark:bg-sky-900/30">
            <Clock className="h-6 w-6 text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Зарцуулсан хугацаа</p>
            <p className="text-2xl font-bold text-foreground">{minutes}:{String(seconds).padStart(2, "0")}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(result.submittedAt)}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        {/* Grid */}
        <div className="min-w-0 overflow-x-auto rounded-lg border border-border bg-muted p-3">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${result.gridCols}, ${cellSize}px)`,
              gridTemplateRows: `repeat(${result.gridRows}, ${cellSize}px)`,
              gap: 2,
            }}
          >
            {result.gridLetters.flatMap((rowLetters, r) =>
              rowLetters.map((letter, c) => {
                const key = `${r},${c}`;
                const colorIdx = foundCellColor.get(key);
                const isMissed = missedCells.has(key);
                const cls = colorIdx !== undefined
                  ? WORDSEARCH_FOUND_COLORS[colorIdx]
                  : isMissed
                    ? "bg-background border-destructive/40 border-dashed"
                    : "bg-background border-border";
                return (
                  <div
                    key={key}
                    className={`flex items-center justify-center rounded-sm border text-sm font-semibold uppercase text-foreground ${cls}`}
                    style={{ gridColumn: c + 1, gridRow: r + 1 }}
                  >
                    {letter}
                  </div>
                );
              }),
            )}
          </div>
        </div>

        {/* Word list — торны өндрөөс ХЭТРЭЛГҮЙ, олон баганад хуваана (CSS multi-column,
            WordSearchPlayGrid-тэй ижил техник). */}
        <div className="min-w-0 overflow-x-auto">
          <div style={{ height: gridHeightPx, columnWidth: "12rem", columnGap: "1rem" }}>
            {result.words.map((w) => (
              <div
                key={w.placementId}
                className={`mb-2 flex items-center gap-3 rounded-lg border p-3 ${
                  w.found
                    ? "border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950/20"
                    : "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/20"
                }`}
                style={{ breakInside: "avoid" }}
              >
                {w.found
                  ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 dark:text-green-400" />
                  : <XCircle className="h-4 w-4 shrink-0 text-red-500" />}
                <span className="text-sm font-medium text-foreground">{w.word}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Тэргүүлэгчид — live (бусад тоглогч хараахан дуусаагүй ч одоогийн явц харагдана) */}
      {rows.length > 0 && (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-foreground">Тэргүүлэгчид</h3>
          </div>
          <div className={rows.length > 8 ? "max-h-96 overflow-y-auto" : ""}>
            <ul className="divide-y divide-border/50">
              {rows.map((entry) => (
                <li
                  key={entry.userId}
                  className={`flex items-center gap-3 px-6 py-3 ${entry.isMe ? "bg-primary/5" : ""}`}
                >
                  <span className={`flex w-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap text-sm font-semibold ${rankColor(entry.rank)}`}>
                    {entry.rank <= 3 && <Trophy className="h-3.5 w-3.5 shrink-0" />}{entry.rank}
                  </span>
                  <UserAvatar src={entry.avatarUrl} name={entry.name} size="sm" colorSeed={entry.userId} />
                  <span className={`flex-1 min-w-0 truncate text-sm ${entry.isMe ? "font-semibold text-foreground" : "text-foreground"}`}>
                    {entry.name}{entry.isMe && <span className="ml-1 text-xs text-primary">(Та)</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatNumber(entry.foundWordsCount)}/{formatNumber(entry.totalWordsCount)}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatMinSec(entry.elapsedSeconds)}</span>
                  <span className="w-14 shrink-0 text-right text-sm font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                    {formatNumber(entry.score)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
