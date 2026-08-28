"use client";

import { useMemo, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { PlacementItem } from "@/server/actions/crossword";

interface Props {
  gridRows: number;
  gridCols: number;
  placements: PlacementItem[];
}

export function CrosswordPreview({ gridRows, gridCols, placements }: Props) {
  const [showLetters, setShowLetters] = useState(false);

  const { cells, numbers } = useMemo(() => {
    const cells = new Map<string, string>();
    const numbers = new Map<string, number>();
    for (const p of placements) {
      if (!p.placed || p.row === null || p.col === null || !p.direction) continue;
      const dr = p.direction === "down" ? 1 : 0;
      const dc = p.direction === "across" ? 1 : 0;
      for (let i = 0; i < p.word.length; i++) {
        cells.set(`${p.row + dr * i},${p.col + dc * i}`, p.word[i]);
      }
      if (p.clueNumber !== null) numbers.set(`${p.row},${p.col}`, p.clueNumber);
    }
    return { cells, numbers };
  }, [placements]);

  const cellSize = 28;

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowLetters((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
        >
          {showLetters ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {showLetters ? "Үсэг нуух" : "Үсэг харуулах"}
        </button>
      </div>

      <div className="overflow-x-auto">
        <svg
          width={gridCols * cellSize}
          height={gridRows * cellSize}
          className="rounded-lg border border-border"
          role="img"
          aria-label="Үгийн сүлжээний тор"
        >
          <rect width="100%" height="100%" className="fill-muted" />
          {Array.from({ length: gridRows }).map((_, r) =>
            Array.from({ length: gridCols }).map((_, c) => {
              const key = `${r},${c}`;
              const letter = cells.get(key);
              const number = numbers.get(key);
              if (letter === undefined) return null;
              return (
                <g key={key}>
                  <rect
                    x={c * cellSize}
                    y={r * cellSize}
                    width={cellSize}
                    height={cellSize}
                    className="fill-background stroke-border"
                    strokeWidth={1}
                  />
                  {number !== undefined && (
                    <text
                      x={c * cellSize + 3}
                      y={r * cellSize + 10}
                      fontSize={8}
                      className="fill-muted-foreground"
                    >
                      {number}
                    </text>
                  )}
                  {showLetters && (
                    <text
                      x={c * cellSize + cellSize / 2}
                      y={r * cellSize + cellSize / 2 + 5}
                      fontSize={13}
                      textAnchor="middle"
                      className="fill-foreground font-semibold"
                    >
                      {letter}
                    </text>
                  )}
                </g>
              );
            }),
          )}
        </svg>
      </div>
    </div>
  );
}
