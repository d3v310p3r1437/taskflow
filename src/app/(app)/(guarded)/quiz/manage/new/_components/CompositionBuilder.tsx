"use client";

import { useState } from "react";
import { Plus, Trash2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { QUIZ_DIFFICULTY, QUIZ_DIFFICULTY_LABELS, type QuizDifficulty } from "@/db/schema/quiz";
import { checkCompositionFeasibility } from "@/server/actions/quiz";
import type { CategoryListItem } from "@/server/actions/quiz-questions";
import type { QuizCompositionRowInput } from "@/lib/validators/quiz";
import type { CompositionFeasibility } from "@/server/actions/quiz";

interface CompositionRow {
  key: number;
  categoryId: string;
  difficulty: QuizDifficulty;
  questionCount: number;
}

interface Props {
  categories: CategoryListItem[];
  value: QuizCompositionRowInput[];
  onChange: (rows: QuizCompositionRowInput[]) => void;
  error?: string;
}

let nextKey = 0;

export function CompositionBuilder({ categories, value, onChange, error }: Props) {
  const [rows, setRows] = useState<CompositionRow[]>(
    value.length > 0
      ? value.map((r) => ({ key: nextKey++, categoryId: r.categoryId, difficulty: r.difficulty as QuizDifficulty, questionCount: r.questionCount }))
      : [{ key: nextKey++, categoryId: "", difficulty: "easy", questionCount: 5 }],
  );
  const [feasibility, setFeasibility] = useState<CompositionFeasibility[]>([]);
  const [checking, setChecking] = useState(false);

  function update(updated: CompositionRow[]) {
    setRows(updated);
    onChange(
      updated
        .filter((r) => r.categoryId)
        .map((r) => ({ categoryId: r.categoryId, difficulty: r.difficulty, questionCount: r.questionCount })),
    );
  }

  function addRow() {
    update([...rows, { key: nextKey++, categoryId: "", difficulty: "easy", questionCount: 5 }]);
  }

  function removeRow(key: number) {
    update(rows.filter((r) => r.key !== key));
  }

  function updateRow(key: number, patch: Partial<CompositionRow>) {
    update(rows.map((r) => r.key === key ? { ...r, ...patch } : r));
  }

  async function checkFeasibility() {
    setChecking(true);
    try {
      const filtered = rows.filter((r) => r.categoryId);
      if (filtered.length === 0) { setFeasibility([]); return; }
      const res = await checkCompositionFeasibility(
        filtered.map((r) => ({ categoryId: r.categoryId, difficulty: r.difficulty, questionCount: r.questionCount })),
      );
      if (res.ok) setFeasibility(res.data);
    } finally {
      setChecking(false);
    }
  }

  const totalQs = rows.filter((r) => r.categoryId).reduce((s, r) => s + r.questionCount, 0);

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {rows.map((row) => (
          <div key={row.key} className="flex flex-wrap gap-2 items-center">
            <select
              aria-label="Ангилал"
              value={row.categoryId}
              onChange={(e) => updateRow(row.key, { categoryId: e.target.value })}
              className="flex-1 min-w-36 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="">Ангилал сонгоно уу</option>
              {categories.filter((c) => c.isActive).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>

            <select
              aria-label="Хүндрэл"
              value={row.difficulty}
              onChange={(e) => updateRow(row.key, { difficulty: e.target.value as QuizDifficulty })}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {QUIZ_DIFFICULTY.map((d) => (
                <option key={d} value={d}>{QUIZ_DIFFICULTY_LABELS[d]}</option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <input
                aria-label="Асуултын тоо"
                type="number"
                min={1}
                max={50}
                value={row.questionCount}
                onChange={(e) => updateRow(row.key, { questionCount: Math.max(1, parseInt(e.target.value) || 1) })}
                className="w-20 rounded-md border border-input bg-background px-3 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <span className="text-xs text-muted-foreground shrink-0">асуулт</span>
            </div>

            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => removeRow(row.key)}
                className="rounded p-1.5 text-muted-foreground hover:text-danger-emphasis hover:bg-muted transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 font-medium"
        >
          <Plus className="h-3.5 w-3.5" /> Найрлага нэмэх
        </button>
        {totalQs > 0 && (
          <>
            <span className="text-xs text-muted-foreground">Нийт: {totalQs} асуулт</span>
            <button
              type="button"
              onClick={checkFeasibility}
              disabled={checking}
              className="text-xs text-muted-foreground hover:text-foreground underline disabled:opacity-50"
            >
              {checking ? "Шалгаж байна..." : "Хүрэлцэх эсэх шалгах"}
            </button>
          </>
        )}
      </div>

      {/* Feasibility results */}
      {feasibility.length > 0 && (
        <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5">
          {feasibility.map((f, i) => (
            <div key={i} className="flex items-center gap-2 text-xs">
              {f.ok
                ? <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
                : <AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0" />}
              <span className={f.ok ? "text-foreground" : "text-warning-emphasis"}>
                {f.categoryName} · {QUIZ_DIFFICULTY_LABELS[f.difficulty as QuizDifficulty]}:
                {" "}{f.available}/{f.requested} асуулт байна
                {!f.ok && " — анхааруулга"}
              </span>
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-danger-emphasis">{error}</p>}
    </div>
  );
}
