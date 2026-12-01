"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Power, Search, Filter, X, BarChart3, FileSpreadsheet, Trash2 } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataCardField } from "@/components/shared";
import {
  toggleQuestionActive,
  getQuestionDetail,
  getCategories,
  bulkDeleteQuestions,
  type CategoryListItem,
  type QuestionListItem,
} from "@/server/actions/quiz-questions";
import {
  QUIZ_DIFFICULTY_LABELS,
  type QuizDifficulty,
} from "@/db/schema/quiz";
import { CategoryManager } from "./CategoryManager";
import { QuestionFormDialog } from "./QuestionFormDialog";
import { ImportQuestionsDialog } from "./ImportQuestionsDialog";
import { DeleteQuestionButton } from "./DeleteQuestionButton";
import type { QuestionDetail } from "@/server/actions/quiz-questions";

const DIFFICULTY_VARIANT: Record<QuizDifficulty, "success" | "warning" | "danger"> = {
  easy:   "success",
  medium: "warning",
  hard:   "danger",
};

const POINTS_LABEL: Record<string, string> = { easy: "1", medium: "2", hard: "3" };

function renderDifficultyBadge(q: QuestionListItem) {
  return (
    <StatusBadge
      variant={DIFFICULTY_VARIANT[q.difficulty as QuizDifficulty]}
      label={QUIZ_DIFFICULTY_LABELS[q.difficulty as QuizDifficulty]}
    />
  );
}

function renderStatusBadge(q: QuestionListItem) {
  return (
    <StatusBadge
      variant={q.isActive ? "success" : "neutral"}
      label={q.isActive ? "Идэвхтэй" : "Идэвхгүй"}
      dot
    />
  );
}

interface Props {
  categories:       CategoryListItem[];
  initialQuestions: QuestionListItem[];
  initialTotal:     number;
}

export function QuizBankClient({ categories, initialQuestions, initialTotal }: Props) {
  const [isPending, startTransition]  = useTransition();

  // Panel
  const [showCategories, setShowCategories] = useState(false);

  // Categories — local state so CategoryManager mutations refresh immediately.
  // useEffect syncs RSC prop changes (after revalidatePath) as a reliable fallback.
  const [localCategories, setLocalCategories] = useState(categories);
  useEffect(() => { setLocalCategories(categories); }, [categories]);

  async function refreshCategories() {
    const res = await getCategories();
    if (res.ok) setLocalCategories(res.data);
  }

  // Filters
  const [categoryId,  setCategoryId]  = useState("");
  const [difficulty,  setDifficulty]  = useState("");
  const [search,      setSearch]      = useState("");
  const [searchInput, setSearchInput] = useState("");

  // Questions (client-side pagination is fine for ~200 users; RSC re-fetch on filter change)
  const [questions, setQuestions]     = useState(initialQuestions);
  const [total, setTotal]             = useState(initialTotal);
  const [page, setPage]               = useState(1);
  const PAGE_SIZE = 20;

  // Dialog
  const [dialogOpen, setDialogOpen]   = useState(false);
  const [editing, setEditing]         = useState<QuestionDetail | undefined>();
  const [importOpen, setImportOpen]   = useState(false);

  // Bulk selection (scoped to the current page's rows)
  const [selected, setSelected]           = useState<Set<string>>(new Set());
  const [bulkConfirm, setBulkConfirm]     = useState(false);

  function applyFilters(catId: string, diff: string, srch: string, pg: number) {
    startTransition(async () => {
      const { getQuestions } = await import("@/server/actions/quiz-questions");
      const res = await getQuestions({
        categoryId: catId || undefined,
        difficulty: diff || undefined,
        search:     srch || undefined,
        page:       pg,
        pageSize:   PAGE_SIZE,
      });
      if (!res.ok) { toast.error(res.error); return; }
      setQuestions(res.data.questions);
      setTotal(res.data.total);
      setPage(pg);
      setSelected(new Set());
    });
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAllOnPage(checked: boolean) {
    setSelected(checked ? new Set(questions.map((q) => q.id)) : new Set());
  }

  function handleBulkDelete() {
    const ids = [...selected];
    if (ids.length === 0) return;
    startTransition(async () => {
      const res = await bulkDeleteQuestions(ids);
      if (!res.ok) { toast.error(res.error); return; }
      const { deleted, skippedInUse } = res.data;
      if (deleted === 0) {
        toast.warning(`Сонгосон ${skippedInUse} асуулт тестэд ашиглагдсан тул устгагдсангүй.`);
      } else if (skippedInUse > 0) {
        toast.success(`${deleted} асуулт устгагдлаа, ${skippedInUse} нь тестэд ашиглагдсан тул устгагдсангүй.`);
      } else {
        toast.success(`${deleted} асуулт устгагдлаа.`);
      }
      setBulkConfirm(false);
      applyFilters(categoryId, difficulty, search, page);
    });
  }

  function handleCatChange(v: string) {
    setCategoryId(v);
    applyFilters(v, difficulty, search, 1);
  }
  function handleDiffChange(v: string) {
    setDifficulty(v);
    applyFilters(categoryId, v, search, 1);
  }
  function handleSearch() {
    setSearch(searchInput);
    applyFilters(categoryId, difficulty, searchInput, 1);
  }

  // Debounced auto-search: filter as the user types (~300ms). Button/Enter still work.
  useEffect(() => {
    if (searchInput === search) return;
    const t = setTimeout(() => {
      setSearch(searchInput);
      applyFilters(categoryId, difficulty, searchInput, 1);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);
  function clearFilters() {
    setCategoryId(""); setDifficulty(""); setSearch(""); setSearchInput("");
    applyFilters("", "", "", 1);
  }

  function openCreate() {
    setEditing(undefined);
    setDialogOpen(true);
  }

  function openEdit(id: string) {
    startTransition(async () => {
      const res = await getQuestionDetail(id);
      if (!res.ok) { toast.error(res.error); return; }
      setEditing(res.data);
      setDialogOpen(true);
    });
  }

  function handleToggle(q: QuestionListItem) {
    startTransition(async () => {
      const res = await toggleQuestionActive(q.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(q.isActive ? "Идэвхгүй болгогдлоо." : "Идэвхтэй болгогдлоо.");
      if (res.data.shortQuizzes.length > 0) {
        toast.warning(`Нийтлэгдсэн тестэд асуулт хүрэлцэхгүй боллоо: ${res.data.shortQuizzes.join(", ")}. Ажилтан эдгээр тестийг эхлүүлж чадахгүй — асуулт нэмнэ үү.`, { duration: 10000 });
      }
      applyFilters(categoryId, difficulty, search, page);
    });
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = !!(categoryId || difficulty || search);
  const allOnPageSelected = questions.length > 0 && questions.every((q) => selected.has(q.id));
  const selectedCount = selected.size;
  const someOnPageSelected = questions.some((q) => selected.has(q.id));

  const headerCheckboxRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = someOnPageSelected && !allOnPageSelected;
    }
  }, [someOnPageSelected, allOnPageSelected]);

  function renderActions(q: QuestionListItem) {
    return (
      <>
        <button
          onClick={() => openEdit(q.id)}
          disabled={isPending}
          className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          title="Засах"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => handleToggle(q)}
          disabled={isPending}
          className={`rounded p-1.5 transition-colors disabled:opacity-50 ${q.isActive ? "text-muted-foreground hover:text-warning" : "text-warning hover:text-foreground"}`}
          title={q.isActive ? "Идэвхгүй болгох" : "Идэвхтэй болгох"}
        >
          <Power className="h-3.5 w-3.5" />
        </button>
        <DeleteQuestionButton id={q.id} text={q.text} />
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-6">
        {/* Top controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Search */}
          <div className="flex items-center gap-2 flex-1 min-w-48 max-w-sm">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                placeholder="Асуулт хайх..."
                className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <button
              onClick={handleSearch}
              disabled={isPending}
              className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              Хайх
            </button>
          </div>

          {/* Category filter */}
          <select
            aria-label="Ангиллаар шүүх"
            value={categoryId}
            onChange={(e) => handleCatChange(e.target.value)}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Бүх ангилал</option>
            {localCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          {/* Difficulty filter */}
          <select
            aria-label="Хүндрэлээр шүүх"
            value={difficulty}
            onChange={(e) => handleDiffChange(e.target.value)}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Бүх хүндрэл</option>
            {(["easy", "medium", "hard"] as QuizDifficulty[]).map((d) => (
              <option key={d} value={d}>{QUIZ_DIFFICULTY_LABELS[d]}</option>
            ))}
          </select>

          {hasFilters && (
            <button
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />Цэвэрлэх
            </button>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setShowCategories((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${showCategories ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted"}`}
            >
              <Filter className="h-3.5 w-3.5" />
              Ангилал
            </button>
            <button
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel импорт
            </button>
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Шинэ асуулт
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-6 md:flex-row">
          {/* Category panel */}
          {showCategories && (
            <div className="w-full shrink-0 rounded-xl border border-border bg-card p-4 self-start md:w-[22.4rem]">
              <CategoryManager categories={localCategories} onMutated={refreshCategories} />
            </div>
          )}

          {/* Questions table */}
          <div className="flex-1 min-w-0">
            <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
              {/* Stats / bulk-action bar */}
              {selectedCount > 0 ? (
                <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border bg-primary/5">
                  <span className="text-xs font-medium text-foreground">
                    {selectedCount} асуулт сонгосон
                  </span>
                  <button
                    onClick={() => setSelected(new Set())}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Сонголт цуцлах
                  </button>
                  <button
                    onClick={() => setBulkConfirm(true)}
                    disabled={isPending}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Сонгосныг устгах
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border bg-muted/30">
                  <BarChart3 className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">
                    Нийт <span className="font-semibold text-foreground">{total}</span> асуулт
                  </span>
                </div>
              )}

              {questions.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="text-muted-foreground text-sm">
                    {hasFilters ? "Шүүлтэд тохирох асуулт олдсонгүй." : "Асуулт байхгүй байна."}
                  </p>
                  {!hasFilters && (
                    <button
                      onClick={openCreate}
                      className="mt-3 text-sm text-primary hover:underline"
                    >
                      Эхний асуулт нэмэх
                    </button>
                  )}
                </div>
              ) : (
                <>
                {/* Mobile: карт хэлбэр (<md) */}
                <div className="md:hidden divide-y divide-border">
                  {questions.map((q) => (
                    <div
                      key={q.id}
                      className={`p-4 ${!q.isActive ? "opacity-50" : ""} ${selected.has(q.id) ? "bg-primary/5" : ""}`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={selected.has(q.id)}
                          onChange={() => toggleOne(q.id)}
                          className="mt-1 h-4 w-4 shrink-0 rounded border-input accent-primary cursor-pointer"
                          aria-label="Асуулт сонгох"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-semibold text-foreground leading-snug">{q.text}</p>
                          {q.imageUrl && (
                            <span className="text-xs text-muted-foreground mt-0.5">📷 зураг</span>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 border-t border-border pt-1">
                        <DataCardField label="Ангилал">{q.categoryName}</DataCardField>
                        <DataCardField label="Хүндрэл">{renderDifficultyBadge(q)}</DataCardField>
                        <DataCardField label="Оноо">
                          <span className="font-semibold">{q.points}</span>
                        </DataCardField>
                        <DataCardField label="Хариулт">{q.answerCount}</DataCardField>
                        <DataCardField label="Төлөв">{renderStatusBadge(q)}</DataCardField>
                      </div>
                      <div className="mt-2 flex flex-wrap justify-end gap-1 border-t border-border pt-2">
                        {renderActions(q)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Table (md-с дээш) */}
                <table className="hidden md:table w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-4 py-3 w-10">
                        <input
                          ref={headerCheckboxRef}
                          type="checkbox"
                          checked={allOnPageSelected}
                          onChange={(e) => toggleAllOnPage(e.target.checked)}
                          className="h-4 w-4 rounded border-input accent-primary cursor-pointer align-middle"
                          title="Энэ хуудасны бүх асуултыг сонгох"
                          aria-label="Энэ хуудасны бүх асуултыг сонгох"
                        />
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Асуулт</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground hidden md:table-cell">Ангилал</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Хүндрэл</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Оноо</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground hidden sm:table-cell">Хариулт</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Төлөв</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">Үйлдэл</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {questions.map((q) => (
                      <tr key={q.id} className={`hover:bg-muted/30 transition-colors ${!q.isActive ? "opacity-50" : ""} ${selected.has(q.id) ? "bg-primary/5" : ""}`}>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selected.has(q.id)}
                            onChange={() => toggleOne(q.id)}
                            className="h-4 w-4 rounded border-input accent-primary cursor-pointer align-middle"
                            aria-label="Асуулт сонгох"
                          />
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="line-clamp-2 text-sm text-foreground leading-snug">{q.text}</p>
                          {q.imageUrl && (
                            <span className="text-xs text-muted-foreground mt-0.5">📷 зураг</span>
                          )}
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className="text-xs text-muted-foreground">{q.categoryName}</span>
                        </td>
                        <td className="px-4 py-3 text-center">{renderDifficultyBadge(q)}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-xs font-semibold text-foreground">{q.points}</span>
                        </td>
                        <td className="px-4 py-3 text-center hidden sm:table-cell">
                          <span className="text-xs text-muted-foreground">{q.answerCount}</span>
                        </td>
                        <td className="px-4 py-3 text-center">{renderStatusBadge(q)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {renderActions(q)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </>
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                  <span className="text-xs text-muted-foreground">
                    {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} / {total}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      disabled={page <= 1 || isPending}
                      onClick={() => applyFilters(categoryId, difficulty, search, page - 1)}
                      className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Өмнөх
                    </button>
                    <span className="text-xs px-2">{page} / {totalPages}</span>
                    <button
                      disabled={page >= totalPages || isPending}
                      onClick={() => applyFilters(categoryId, difficulty, search, page + 1)}
                      className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Дараах
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <QuestionFormDialog
        open={dialogOpen}
        onOpenChange={(v) => {
          setDialogOpen(v);
          if (!v) {
            // Refresh questions after close
            applyFilters(categoryId, difficulty, search, page);
          }
        }}
        categories={localCategories}
        initial={editing}
      />

      <ImportQuestionsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => {
          void refreshCategories();
          applyFilters(categoryId, difficulty, search, 1);
        }}
      />

      <ConfirmDialog
        open={bulkConfirm}
        onOpenChange={setBulkConfirm}
        title="Сонгосон асуултуудыг устгах уу?"
        description={`${selectedCount} асуулт болон тэдгээрийн хариултууд устгагдана. Буцаах боломжгүй. Тестэд ашиглагдсан асуулт устгагдахгүй.`}
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleBulkDelete}
      />
    </>
  );
}
