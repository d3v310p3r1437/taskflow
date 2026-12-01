"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Power, Search, X, BarChart3, FileSpreadsheet } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DataCardField } from "@/components/shared";
import { WORDSEARCH_LANGUAGE, WORDSEARCH_LANGUAGE_LABELS, type WordSearchLanguage } from "@/db/schema/wordsearch";
import {
  getWordSearchWords,
  toggleWordActive,
  type WordListItem,
} from "@/server/actions/wordsearch-words";
import { WordFormDialog } from "./WordFormDialog";
import { ImportWordsDialog } from "./ImportWordsDialog";
import { DeleteWordButton } from "./DeleteWordButton";

interface Props {
  initialWords: WordListItem[];
  initialTotal: number;
  categories:   string[];
}

function renderStatusBadge(w: WordListItem) {
  return (
    <StatusBadge
      variant={w.isActive ? "success" : "neutral"}
      label={w.isActive ? "Идэвхтэй" : "Идэвхгүй"}
      dot
    />
  );
}

export function WordSearchBankClient({ initialWords, initialTotal, categories }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Filters
  const [activeFilter,   setActiveFilter]   = useState<"" | "active" | "inactive">("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState<"" | WordSearchLanguage>("");
  const [search,      setSearch]      = useState("");
  const [searchInput, setSearchInput] = useState("");

  const [words, setWords] = useState(initialWords);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage]   = useState(1);
  const PAGE_SIZE = 20;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing]       = useState<WordListItem | undefined>();
  const [importOpen, setImportOpen] = useState(false);

  function applyFilters(
    af: "" | "active" | "inactive",
    cat: string,
    lang: "" | WordSearchLanguage,
    srch: string,
    pg: number,
  ) {
    startTransition(async () => {
      const res = await getWordSearchWords({
        isActive: af === "" ? undefined : af === "active",
        category: cat || undefined,
        language: lang || undefined,
        search:   srch || undefined,
        page:     pg,
        pageSize: PAGE_SIZE,
      });
      if (!res.ok) { toast.error(res.error); return; }
      setWords(res.data.words);
      setTotal(res.data.total);
      setPage(pg);
    });
  }

  function handleActiveChange(v: "" | "active" | "inactive") {
    setActiveFilter(v);
    applyFilters(v, categoryFilter, languageFilter, search, 1);
  }
  function handleCategoryChange(v: string) {
    setCategoryFilter(v);
    applyFilters(activeFilter, v, languageFilter, search, 1);
  }
  function handleLanguageChange(v: "" | WordSearchLanguage) {
    setLanguageFilter(v);
    applyFilters(activeFilter, categoryFilter, v, search, 1);
  }
  function handleSearch() {
    setSearch(searchInput);
    applyFilters(activeFilter, categoryFilter, languageFilter, searchInput, 1);
  }

  // Debounced auto-search: filter as the user types (~300ms). Button/Enter still work.
  useEffect(() => {
    if (searchInput === search) return;
    const t = setTimeout(() => {
      setSearch(searchInput);
      applyFilters(activeFilter, categoryFilter, languageFilter, searchInput, 1);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  function clearFilters() {
    setActiveFilter(""); setCategoryFilter(""); setLanguageFilter(""); setSearch(""); setSearchInput("");
    applyFilters("", "", "", "", 1);
  }

  function openCreate() {
    setEditing(undefined);
    setDialogOpen(true);
  }

  function openEdit(w: WordListItem) {
    setEditing(w);
    setDialogOpen(true);
  }

  function handleToggle(w: WordListItem) {
    startTransition(async () => {
      const res = await toggleWordActive(w.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(w.isActive ? "Идэвхгүй болгогдлоо." : "Идэвхтэй болгогдлоо.");
      applyFilters(activeFilter, categoryFilter, languageFilter, search, page);
    });
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = !!(activeFilter || categoryFilter || languageFilter || search);

  function renderActions(w: WordListItem) {
    return (
      <>
        <button
          onClick={() => openEdit(w)}
          disabled={isPending}
          className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          title="Засах"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => handleToggle(w)}
          disabled={isPending}
          className={`rounded p-1.5 transition-colors disabled:opacity-50 ${w.isActive ? "text-muted-foreground hover:text-warning" : "text-warning hover:text-foreground"}`}
          title={w.isActive ? "Идэвхгүй болгох" : "Идэвхтэй болгох"}
        >
          <Power className="h-3.5 w-3.5" />
        </button>
        <DeleteWordButton
          id={w.id}
          word={w.word}
          onDeleted={() => applyFilters(activeFilter, categoryFilter, languageFilter, search, page)}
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
                placeholder="Үг хайх..."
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
            value={categoryFilter}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Бүх ангилал</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          {/* Language filter */}
          <select
            aria-label="Хэлээр шүүх"
            value={languageFilter}
            onChange={(e) => handleLanguageChange(e.target.value as "" | WordSearchLanguage)}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">Бүх хэл</option>
            {WORDSEARCH_LANGUAGE.map((l) => (
              <option key={l} value={l}>{WORDSEARCH_LANGUAGE_LABELS[l]}</option>
            ))}
          </select>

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
              Шинэ үг
            </button>
          </div>
        </div>

        {/* Words table */}
        <div className="rounded-xl border border-border bg-card overflow-x-auto shadow-sm">
          <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border bg-muted/30">
            <BarChart3 className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              Нийт <span className="font-semibold text-foreground">{total}</span> үг
            </span>
          </div>

          {words.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-muted-foreground text-sm">
                {hasFilters ? "Шүүлтэд тохирох үг олдсонгүй." : "Үг байхгүй байна."}
              </p>
              {!hasFilters && (
                <button
                  onClick={openCreate}
                  className="mt-3 text-sm text-primary hover:underline"
                >
                  Эхний үг нэмэх
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile: карт хэлбэр (<md) */}
              <div className="md:hidden divide-y divide-border">
                {words.map((w) => (
                  <div key={w.id} className={`p-4 ${!w.isActive ? "opacity-50" : ""}`}>
                    <p className="text-sm font-semibold text-foreground leading-snug">{w.word}</p>
                    <div className="mt-3 border-t border-border pt-1">
                      <DataCardField label="Ангилал">{w.category}</DataCardField>
                      <DataCardField label="Хэл">{WORDSEARCH_LANGUAGE_LABELS[w.language]}</DataCardField>
                      <DataCardField label="Төлөв">{renderStatusBadge(w)}</DataCardField>
                    </div>
                    <div className="mt-2 flex flex-wrap justify-end gap-1 border-t border-border pt-2">
                      {renderActions(w)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Table (md-с дээш) */}
              <table className="hidden md:table w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Үг</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground hidden md:table-cell">Ангилал</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Хэл</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Төлөв</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">Үйлдэл</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {words.map((w) => (
                    <tr key={w.id} className={`hover:bg-muted/30 transition-colors ${!w.isActive ? "opacity-50" : ""}`}>
                      <td className="px-4 py-3">
                        <p className="text-sm text-foreground leading-snug">{w.word}</p>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell">
                        <span className="text-xs text-muted-foreground">{w.category}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs text-muted-foreground">{WORDSEARCH_LANGUAGE_LABELS[w.language]}</span>
                      </td>
                      <td className="px-4 py-3 text-center">{renderStatusBadge(w)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {renderActions(w)}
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
                  onClick={() => applyFilters(activeFilter, categoryFilter, languageFilter, search, page - 1)}
                  className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Өмнөх
                </button>
                <span className="text-xs px-2">{page} / {totalPages}</span>
                <button
                  disabled={page >= totalPages || isPending}
                  onClick={() => applyFilters(activeFilter, categoryFilter, languageFilter, search, page + 1)}
                  className="rounded px-2.5 py-1 text-xs border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Дараах
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <WordFormDialog
        open={dialogOpen}
        onOpenChange={(v) => {
          setDialogOpen(v);
          if (!v) applyFilters(activeFilter, categoryFilter, languageFilter, search, page);
        }}
        onSaved={() => router.refresh()} // зөвхөн амжилттай хадгалсны дараа — шинэ ангилал dropdown/datalist-д тусгагдана
        categories={categories}
        initial={editing}
      />

      <ImportWordsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => {
          applyFilters(activeFilter, categoryFilter, languageFilter, search, 1);
          router.refresh(); // импортоор ирсэн шинэ ангиллуудыг dropdown/datalist-д тусгана
        }}
      />
    </>
  );
}
