"use client";

import { useMemo } from "react";
import type { PuzzlePlacementItem } from "@/server/actions/wordsearch";

interface Props {
  gridRows: number;
  gridCols: number;
  gridLetters: string[][];
  placements: PuzzlePlacementItem[];
}

export function WordSearchPreview({ gridRows, gridCols, gridLetters, placements }: Props) {
  // Байрласан үг бүрийн замд орох нүднүүдийг тэмдэглэнэ — эдгээрийг тод, бусад
  // (filler) нүдийг бүдэг өнгөөр ялгаж харуулна (админ preview — бүх үсэг харагдана).
  const wordCells = useMemo(() => {
    const set = new Set<string>();
    for (const p of placements) {
      if (!p.placed || p.startRow === null || p.startCol === null || p.dr === null || p.dc === null) continue;
      for (let i = 0; i < p.word.length; i++) {
        set.add(`${p.startRow + p.dr * i},${p.startCol + p.dc * i}`);
      }
    }
    return set;
  }, [placements]);

  const cellSize = 26;

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="overflow-x-auto">
        <svg
          width={gridCols * cellSize}
          height={gridRows * cellSize}
          className="rounded-lg border border-border"
          role="img"
          aria-label="Үг олдогийн тор"
        >
          <rect width="100%" height="100%" className="fill-background" />
          {gridLetters.map((row, r) =>
            row.map((letter, c) => {
              const isWordCell = wordCells.has(`${r},${c}`);
              return (
                <g key={`${r},${c}`}>
                  <rect
                    x={c * cellSize}
                    y={r * cellSize}
                    width={cellSize}
                    height={cellSize}
                    className={isWordCell ? "fill-primary/10 stroke-border" : "fill-background stroke-border"}
                    strokeWidth={1}
                  />
                  <text
                    x={c * cellSize + cellSize / 2}
                    y={r * cellSize + cellSize / 2 + 5}
                    fontSize={13}
                    textAnchor="middle"
                    className={isWordCell ? "fill-primary font-semibold" : "fill-muted-foreground"}
                  >
                    {letter}
                  </text>
                </g>
              );
            }),
          )}
        </svg>
      </div>
    </div>
  );
}
