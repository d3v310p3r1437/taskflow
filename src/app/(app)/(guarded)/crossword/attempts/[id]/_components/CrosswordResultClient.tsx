"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Trophy, Clock, CheckCircle2, XCircle, ArrowRight, ArrowDown } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { formatDateTime } from "@/lib/utils/format";
import type { CrosswordAttemptResult } from "@/server/actions/crossword-play";

interface Props {
  result: CrosswordAttemptResult;
}

type Direction = "across" | "down";

function delta(direction: Direction): [number, number] {
  return direction === "down" ? [1, 0] : [0, 1];
}

export function CrosswordResultClient({ result }: Props) {
  const elapsedSeconds = result.submittedAt
    ? Math.round((new Date(result.submittedAt).getTime() - new Date(result.startedAt).getTime()) / 1000)
    : 0;
  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;

  const { cells, gridRows, gridCols } = useMemo(() => {
    const cells = new Map<string, { letter: string; status: "correct" | "wrong" }>();
    let maxRow = 0;
    let maxCol = 0;
    for (const w of result.words) {
      const [dr, dc] = delta(w.direction as Direction);
      for (let i = 0; i < w.word.length; i++) {
        const r = w.row + dr * i;
        const c = w.col + dc * i;
        maxRow = Math.max(maxRow, r);
        maxCol = Math.max(maxCol, c);
        const key = `${r},${c}`;
        const existing = cells.get(key);
        // Алдаа илэрсэн эсэхийг илүү харуулах — аль нэг үг буруу бол улаанаар.
        // Буруу үгийн хувьд ХЭРЭГЛЭГЧИЙН БОДИТ бичсэн үсгийг (w.submittedWord) харуулна —
        // зөв хариултын үсгийг (w.word) биш, эс бол улаанаар тэмдэглэсэн ч зөв үсэг
        // харагдаад хэрэглэгчийг андуурдаг байсан.
        if (!w.isCorrect || !existing) {
          const letter = w.isCorrect ? w.word[i] : (w.submittedWord?.[i] ?? "");
          cells.set(key, { letter, status: w.isCorrect ? "correct" : "wrong" });
        }
      }
    }
    return { cells, gridRows: maxRow + 1, gridCols: maxCol + 1 };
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
                return (
                  <div
                    key={key}
                    style={{ gridColumn: c + 1, gridRow: r + 1 }}
                    className={`flex items-center justify-center rounded-sm border text-sm font-semibold ${
                      cell.status === "correct"
                        ? "border-green-300 bg-green-100 text-green-900 dark:border-green-800 dark:bg-green-900/40 dark:text-green-300"
                        : "border-red-300 bg-red-100 text-red-900 dark:border-red-800 dark:bg-red-900/40 dark:text-red-300"
                    }`}
                  >
                    {cell.letter}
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
                  Зөв хариулт: <span className="font-medium text-foreground">{w.word}</span>
                  {!w.isCorrect && w.submittedWord && (
                    <> · Таны хариулт: <span className="text-red-600 dark:text-red-400">{w.submittedWord}</span></>
                  )}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
