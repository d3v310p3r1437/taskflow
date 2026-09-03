"use client";

import React, { useState, useMemo } from "react";
import { ChevronUp, ChevronDown, ChevronsUpDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "./EmptyState";

export interface ColumnDef<T> {
  key: keyof T & string;
  header: string;
  sortable?: boolean;
  width?: string;
  render?: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  loading?: boolean;
  searchKey?: keyof T & string;
  /** Multiple columns to match against (OR). Takes precedence over searchKey. */
  searchKeys?: (keyof T & string)[];
  searchPlaceholder?: string;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  rowKey?: keyof T & string;
  renderChildRows?: (row: T) => React.ReactNode;
  /** Хайлтын хажууд харагдах нэмэлт контрол (ж: нэгжээр шүүх combobox). */
  toolbar?: React.ReactNode;
  /**
   * Mobile (<md) картын агуулга. Өгвөл <md дэлгэцэд хэвтээ scroll-тэй хүснэгтийн
   * оронд карт бүрийн жагсаалт харуулна (хайлт/pagination хэвээр). Өгөхгүй бол
   * одоогийн зан төлөв бүрэн хэвээр — хүснэгт mobile дээр ч хэвээр харагдана.
   * Картын гадна бүрхүүл (хүрээ, padding, tap highlight) DataTable-аас ирнэ;
   * дуудагч зөвхөн дотор агуулгаа өгнө. label:value мөрөнд `DataCardField` ашигла.
   */
  renderMobileCard?: (row: T) => React.ReactNode;
}

type SortDir = "asc" | "desc" | null;

const SKELETON_ROWS = 5;

export function DataTable<T extends Record<string, unknown>>({
  columns,
  data,
  loading = false,
  searchKey,
  searchKeys,
  searchPlaceholder = "Хайх...",
  pageSize = 10,
  emptyTitle = "Өгөгдөл олдсонгүй",
  emptyDescription,
  rowKey,
  renderChildRows,
  toolbar,
  renderMobileCard,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [page, setPage] = useState(1);

  const activeKeys = searchKeys ?? (searchKey ? [searchKey] : []);

  const filtered = useMemo(() => {
    if (activeKeys.length === 0 || !search.trim()) return data;
    // Tokenise the query so a whole-name search ("Овог Нэр") matches across
    // multiple columns: every token must appear somewhere in the row's
    // concatenated searchable fields (word order independent).
    const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
    return data.filter((row) => {
      const haystack = activeKeys
        .map((k) => String(row[k] ?? ""))
        .join(" ")
        .toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, search, searchKeys, searchKey]);

  const sorted = useMemo(() => {
    if (!sortKey || !sortDir) return filtered;
    return [...filtered].sort((a, b) => {
      const av = a[sortKey] ?? "";
      const bv = b[sortKey] ?? "";
      const cmp = String(av).localeCompare(String(bv), "mn");
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginated = sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function toggleSort(key: string) {
    if (sortKey !== key) { setSortKey(key); setSortDir("asc"); }
    else if (sortDir === "asc") setSortDir("desc");
    else { setSortKey(null); setSortDir(null); }
    setPage(1);
  }

  function SortIcon({ colKey }: { colKey: string }) {
    if (sortKey !== colKey) return <ChevronsUpDown className="h-3.5 w-3.5 opacity-30" />;
    if (sortDir === "asc") return <ChevronUp className="h-3.5 w-3.5 text-primary" />;
    return <ChevronDown className="h-3.5 w-3.5 text-primary" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Search + toolbar */}
      {(activeKeys.length > 0 || toolbar) && (
        <div className="flex flex-wrap items-center gap-3">
          {activeKeys.length > 0 && (
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-input bg-background py-2.5 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-shadow"
              />
            </div>
          )}
          {toolbar}
        </div>
      )}

      {/* Mobile: карт хэлбэр (<md). renderMobileCard өгсөн үед л render хийнэ. */}
      {renderMobileCard && (
        <div className="flex flex-col gap-3 md:hidden">
          {loading ? (
            Array.from({ length: SKELETON_ROWS }).map((_, ri) => (
              <div
                key={ri}
                className="rounded-xl border border-border bg-card p-4"
                style={{ boxShadow: "var(--shadow-sm)" }}
              >
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 shrink-0 animate-shimmer rounded-full" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-1/2 animate-shimmer rounded-md" />
                    <div className="h-3 w-1/3 animate-shimmer rounded-md" />
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  <div className="h-3 w-full animate-shimmer rounded-md" />
                  <div className="h-3 w-4/5 animate-shimmer rounded-md" />
                </div>
              </div>
            ))
          ) : paginated.length === 0 ? (
            <div className="rounded-xl border border-border bg-card py-12" style={{ boxShadow: "var(--shadow-sm)" }}>
              <EmptyState title={emptyTitle} description={emptyDescription} />
            </div>
          ) : (
            paginated.map((row, ri) => (
              <div
                key={rowKey ? String(row[rowKey]) : ri}
                className="rounded-xl border border-border bg-card p-4 transition-colors active:bg-muted/50"
                style={{ boxShadow: "var(--shadow-sm)" }}
              >
                {renderMobileCard(row)}
              </div>
            ))
          )}
        </div>
      )}

      {/* Table */}
      <div
        className={cn(
          "overflow-x-auto rounded-xl border border-border bg-card",
          renderMobileCard && "hidden md:block"
        )}
        style={{ boxShadow: "var(--shadow-sm)" }}
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={cn(
                    "px-4 py-3 text-left text-xs font-semibold tracking-wide text-muted-foreground select-none",
                    col.sortable && "cursor-pointer hover:text-foreground transition-colors"
                  )}
                  onClick={() => col.sortable && toggleSort(col.key)}
                >
                  <span className="flex items-center gap-1.5">
                    {col.header}
                    {col.sortable && <SortIcon colKey={col.key} />}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: SKELETON_ROWS }).map((_, ri) => (
                <tr key={ri} className="border-t border-border">
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3.5">
                      <div
                        className="h-4 animate-shimmer rounded-md"
                        style={{ width: `${60 + ((ri * col.key.length) % 30)}%` }}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : paginated.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-12">
                  <EmptyState title={emptyTitle} description={emptyDescription} />
                </td>
              </tr>
            ) : (
              paginated.map((row, ri) => {
                const key = rowKey ? String(row[rowKey]) : ri;
                const childRows = renderChildRows ? renderChildRows(row) : null;
                return (
                  <React.Fragment key={key}>
                    <tr className="border-t border-border transition-colors duration-100 hover:bg-muted/50">
                      {columns.map((col) => (
                        <td key={col.key} className="px-4 py-3.5 text-foreground">
                          {col.render ? col.render(row) : String(row[col.key] ?? "")}
                        </td>
                      ))}
                    </tr>
                    {childRows}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {!loading && totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Нийт <span className="font-medium text-foreground">{sorted.length}</span> бичлэгийн{" "}
            {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, sorted.length)}-г харуулж байна
          </span>
          <div className="flex items-center gap-1">
            <PaginationButton onClick={() => setPage(1)} disabled={currentPage === 1}>«</PaginationButton>
            <PaginationButton onClick={() => setPage((p) => p - 1)} disabled={currentPage === 1}>‹</PaginationButton>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
              .reduce<(number | "…")[]>((acc, p, i, arr) => {
                if (i > 0 && p - (arr[i - 1] as number) > 1) acc.push("…");
                acc.push(p);
                return acc;
              }, [])
              .map((p, i) =>
                p === "…" ? (
                  <span key={`ellipsis-${i}`} className="px-1.5 text-muted-foreground">…</span>
                ) : (
                  <PaginationButton key={p} onClick={() => setPage(p as number)} active={currentPage === p}>
                    {p}
                  </PaginationButton>
                )
              )}
            <PaginationButton onClick={() => setPage((p) => p + 1)} disabled={currentPage === totalPages}>›</PaginationButton>
            <PaginationButton onClick={() => setPage(totalPages)} disabled={currentPage === totalPages}>»</PaginationButton>
          </div>
        </div>
      )}
    </div>
  );
}

function PaginationButton({
  children,
  onClick,
  disabled,
  active,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm transition-colors",
        active
          ? "bg-primary text-primary-foreground font-medium"
          : "hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
      )}
    >
      {children}
    </button>
  );
}

/**
 * Mobile картын дотор нэг мөр: зүүн талд label, баруун талд утга.
 * `renderMobileCard`-ийн дотор ашиглана — бүх хүснэгтийн карт ижил харагдана.
 */
export function DataCardField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-sm">
      <span className="shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-foreground">{children}</span>
    </div>
  );
}
