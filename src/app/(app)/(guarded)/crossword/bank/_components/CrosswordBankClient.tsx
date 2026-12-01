"use client";

import { useState, useTransition, useEffect } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Power, Search, X, BarChart3, FileSpreadsheet } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DataCardField } from "@/components/shared";
import {
  getCrosswordQuestions,
  toggleCrosswordQuestionActive,
  type CategoryOption,
  type QuestionListItem,
} from "@/server/actions/crossword-questions";
import { QuestionFormDialog } from "./QuestionFormDialog";
import { ImportQuestionsDialog } from "./ImportQuestionsDialog";
import { DeleteQuestionButton } from "./DeleteQuestionButton";

interface Props {
  initialQuestions: QuestionListItem[];
  initialTotal:     number;
  categories:       CategoryOption[];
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

export function CrosswordBankClient({ initialQuestions, initialTotal, categories }: Props) {
  const [isPending, startTransition] = useTransition();

  // Filters
  const [activeFilter, setActiveFilter] = useState<"" | "active" | "inactive">("");
  const [search,       setSearch]       = useState("");
  const [searchInput,  setSearchInput]  = useState("");

  const [questions, setQuestions] = useState(initialQuestions);
  const [total, setTotal]         = useState(initialTotal);
  const [page, setPage]           = useState(1);
  const PAGE_SIZE = 20;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing]       = useState<QuestionListItem | undefined>();
  const [importOpen, setImportOpen] = useState(false);

  function applyFilters(af: "" | "active" | "inactive", srch: string, pg: number) {
    startTransition(async () => {
      const res = await getCrosswordQuestions({
        isActive: af === "" ? undefined : af === "active",
        search:   srch || undefined,
        page:     pg,
        pageSize: PAGE_SIZE,
      });
      if (!res.ok) { toast.error(res.error); return; }
      setQuestions(res.data.questions);
      setTotal(res.data.total);
      setPage(pg);
    });
  }

  function handleActiveChange(v: "" | "active" | "inactive") {
    setActiveFilter(v);
    applyFilters(v, search, 1);
  }
  function handleSearch() {
    setSearch(searchInput);
    applyFilters(activeFilter, searchInput, 1);
  }

  // Debounced auto-search: filter as the user types (~300ms). Button/Enter still work.
  useEffect(() => {
    if (searchInput === search) return;
    const t = setTimeout(() => {
      setSearch(searchInput);
      applyFilters(activeFilter, searchInput, 1);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  function clearFilters() {
    setActiveFilter(""); setSearch(""); setSearchInput("");
    applyFilters("", "", 1);
  }

  function openCreate() {
    setEditing(undefined);
    setDialogOpen(true);
  }

  function openEdit(q: QuestionListItem) {
    setEditing(q);
    setDialogOpen(true);
  }

  function handleToggle(q: QuestionListItem) {
    startTransition(async () => {
      const res = await toggleCrosswordQuestionActive(q.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(q.isActive ? "Идэвхгүй болгогдлоо." : "Идэвхтэй болгогдлоо.");
      applyFilters(activeFilter, search, page);
    });
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = !!(activeFilter || search);

  function renderActions(q: QuestionListItem) {
    return (
      <>
        <button
          onClick={() => openEdit(q)}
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
        <DeleteQuestionButton
          id={q.id}
          question={q.question}
          onDeleted={() => applyFilters(activeFilter, search, page)}
        />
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

          {/* Active filter */}
          <select
            aria-label="Төлөвөөр шүүх"
            value={activeFilter}
            onChange={(e) => handleActiveChange(e.target.value as "" | "active" | "inactive")}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Бүх төлөв</option>
            <option value="active">Идэвхтэй</option>
            <option value="inactive">Идэвхгүй</option>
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

        {/* Questions table */}
        <div className="rounded-xl border border-border bg-card overflow-x-auto shadow-sm">
          <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border bg-muted/30">
            <BarChart3 className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              Нийт <span className="font-semibold text-foreground">{total}</span> асуулт
            </span>
          </div>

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
                  <div key={q.id} className={`p-4 ${!q.isActive ? "opacity-50" : ""}`}>
                    <p className="line-clamp-2 text-sm font-semibold text-foreground leading-snug">{q.question}</p>
                    <div className="mt-3 border-t border-border pt-1">
                      <DataCardField label="Ангилал">{q.categoryName ?? "—"}</DataCardField>
                      <DataCardField label="Хариулт">{q.answer}</DataCardField>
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
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Асуулт</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground hidden md:table-cell">Ангилал</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Хариулт</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Төлөв</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">Үйлдэл</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {questions.map((q) => (
                    <tr key={q.id} className={`hover:bg-muted/30 transition-colors ${!q.isActive ? "opacity-50" : ""}`}>
                      <td className="px-4 py-3 max-w-sm">
                        <p className="line-clamp-2 text-sm text-foreground leading-snug">{q.question}</p>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="text-xs text-muted-foreground">{q.categoryName ?? "—"}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-foreground">{q.answer}</span>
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
                  onClick={() => applyFilters(activeFilter, search, page - 1)}
                  className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Өмнөх
                </button>
                <span className="text-xs px-2">{page} / {totalPages}</span>
                <button
                  disabled={page >= totalPages || isPending}
                  onClick={() => applyFilters(activeFilter, search, page + 1)}
                  className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Дараах
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <QuestionFormDialog
        open={dialogOpen}
        onOpenChange={(v) => {
          setDialogOpen(v);
          if (!v) applyFilters(activeFilter, search, page);
        }}
        categories={categories}
        initial={editing}
      />

      <ImportQuestionsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => applyFilters(activeFilter, search, 1)}
      />
    </>
  );
}
