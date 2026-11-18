"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Trophy, Clock, CheckCircle2, XCircle, ArrowRight, ArrowDown } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import type { CrosswordAttemptResult, CrosswordAttemptLeaderboardEntry } from "@/server/actions/crossword-play";

interface Props {
  result:      CrosswordAttemptResult;
  leaderboard: CrosswordAttemptLeaderboardEntry[];
}

type Direction = "across" | "down";

function delta(direction: Direction): [number, number] {
  return direction === "down" ? [1, 0] : [0, 1];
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

export function CrosswordResultClient({ result, leaderboard }: Props) {
  const elapsedSeconds = result.submittedAt
    ? Math.round((new Date(result.submittedAt).getTime() - new Date(result.startedAt).getTime()) / 1000)
    : 0;
  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;

  const { cells, numbers, gridRows, gridCols } = useMemo(() => {
    type CellStatus = "correct" | "wrong" | "empty";
    const cells = new Map<string, { letter: string; status: CellStatus }>();
    // Үг бүрийн эхлэх нүдэнд (i===0) clueNumber-ийг тэмдэглэнэ — play grid-ийн
    // дугаарлалттай ижил (хэвтээ/босоо хоёр үг нэг цэгээс эхэлбэл ижил дугаар давхацна).
    const numbers = new Map<string, number>();
    // Зөрчилдсөн (огтлолцлын) нүдэнд аль статусыг илүү харуулахыг тодорхойлно —
    // "зөв" хамгийн илэрхий (аль нэг үг тухайн нүдийг зөв бөглөсөн бол харуулна),
    // дараа нь "буруу", "хоосон" хамгийн бага.
    const priority: Record<CellStatus, number> = { empty: 0, wrong: 1, correct: 2 };
    let maxRow = 0;
    let maxCol = 0;
    for (const w of result.words) {
      const [dr, dc] = delta(w.direction as Direction);
      if (w.clueNumber !== null) numbers.set(`${w.row},${w.col}`, w.clueNumber);
      // "Хоосон" — энэ үгийг огт оролдоогүй (crossword_answers мөргүй → submittedWord
      // null, эсвэл хоосон мөр). Ийм үед бүх нүдийг өнгөгүй, энгийн харуулна.
      const isEmpty = !w.submittedWord || w.submittedWord.length === 0;
      const status: CellStatus = isEmpty ? "empty" : w.isCorrect ? "correct" : "wrong";
      for (let i = 0; i < w.wordLength; i++) {
        const r = w.row + dr * i;
        const c = w.col + dc * i;
        maxRow = Math.max(maxRow, r);
        maxCol = Math.max(maxCol, c);
        const key = `${r},${c}`;
        const existing = cells.get(key);
        if (!existing || priority[status] >= priority[existing.status]) {
          // Буруу үгийн хувьд ХЭРЭГЛЭГЧИЙН БОДИТ бичсэн үсгийг (w.submittedWord) харуулна —
          // зөв хариултын үсгийг (w.word) биш, эс бол улаанаар тэмдэглэсэн ч зөв үсэг
          // харагдаад хэрэглэгчийг андуурдаг байсан. Хоосон нүдэнд ямар ч үсэг харуулахгүй.
          const letter = status === "empty" ? "" : status === "correct" ? (w.word ?? w.submittedWord ?? "")[i] ?? "" : (w.submittedWord?.[i] ?? "");
          cells.set(key, { letter, status });
        }
      }
    }
    return { cells, numbers, gridRows: maxRow + 1, gridCols: maxCol + 1 };
  }, [result.words]);

  const correctWordCount = result.words.filter((w) => w.isCorrect).length;
  const cellSize = 32;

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
            <p className="text-xs text-muted-foreground">суурь {result.baseScore} + бонус {result.timeBonus}</p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-100 dark:bg-green-900/30">
            <CheckCircle2 className="h-6 w-6 text-green-600 dark:text-green-400" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Зөв бөглөсөн үг</p>
            <p className="text-2xl font-bold text-foreground">{correctWordCount}/{result.words.length}</p>
            <p className="text-xs text-muted-foreground">{result.correctLettersCount}/{result.totalLettersCount} үсэг</p>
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
        <div className="overflow-x-auto rounded-lg border border-border bg-muted p-3">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${gridCols}, ${cellSize}px)`,
              gridTemplateRows: `repeat(${gridRows}, ${cellSize}px)`,
              gap: 2,
            }}
          >
            {Array.from({ length: gridRows }).flatMap((_, r) =>
              Array.from({ length: gridCols }).map((_, c) => {
                const key = `${r},${c}`;
                const cell = cells.get(key);
                if (!cell) return null;
                const number = numbers.get(key);
                const statusClass =
                  cell.status === "correct"
                    ? "border-success/40 bg-success/15 text-success"
                    : cell.status === "wrong"
                      ? "border-destructive/40 bg-destructive/15 text-destructive"
                      : "border-border bg-background text-muted-foreground";
                return (
                  <div key={key} className="relative" style={{ gridColumn: c + 1, gridRow: r + 1 }}>
                    {number !== undefined && (
                      <span className="pointer-events-none absolute left-0.5 top-0 z-10 text-[9px] font-medium text-muted-foreground">
                        {number}
                      </span>
                    )}
                    <div className={`flex h-full w-full items-center justify-center rounded-sm border text-sm font-semibold ${statusClass}`}>
                      {cell.letter}
                    </div>
                  </div>
                );
              }),
            )}
          </div>
        </div>

        {/* Word list */}
        <div className="space-y-2">
          {result.words.map((w) => (
            <div
              key={w.placementId}
              className={`flex items-start gap-3 rounded-lg border p-3 ${
                w.isCorrect
                  ? "border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950/20"
                  : "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/20"
              }`}
            >
              {w.isCorrect
                ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-green-600 dark:text-green-400" />
                : <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-500" />}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground flex items-center gap-1.5">
                  <span className="font-medium">{w.clueNumber}.</span>
                  {w.direction === "across" ? <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" /> : <ArrowDown className="h-3.5 w-3.5 text-muted-foreground" />}
                  {w.question}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Зөв хариулт:{" "}
                  {w.word !== null
                    ? <span className="font-medium text-foreground">{w.word}</span>
                    : <span className="italic">тоглоом хаагдсаны дараа харагдана</span>}
                  {!w.isCorrect && w.submittedWord && (
                    <> · Таны хариулт: <span className="text-red-600 dark:text-red-400">{w.submittedWord}</span></>
                  )}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Тэргүүлэгчид */}
      {leaderboard.length > 0 && (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-foreground">Тэргүүлэгчид</h3>
          </div>
          <div className={leaderboard.length > 8 ? "max-h-96 overflow-y-auto" : ""}>
            <ul className="divide-y divide-border/50">
              {leaderboard.map((entry) => (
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
                    {formatNumber(entry.correctWordsCount)}/{formatNumber(entry.totalWordsCount)}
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
