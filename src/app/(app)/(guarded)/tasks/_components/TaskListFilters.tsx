"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { TASK_PRIORITY, TASK_PRIORITY_LABELS } from "@/db/schema/tasks";

interface Props {
  q?: string;
  priority?: string;
  overdue: boolean;
  /** «Зөвхөн хэтэрсэн» — only in the active view. */
  showOverdue: boolean;
}

const SEARCH_DEBOUNCE_MS = 300;

/**
 * RM-17: search / priority / overdue for the server-paged /tasks lists. Writes the URL
 * (router.replace) and resets to page 1; the server component re-renders the page.
 */
export function TaskListFilters({ q = "", priority = "", overdue, showOverdue }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [typing, setTyping] = useState(false);

  // Back/forward or a tab switch changes the URL — follow it (derived-state pattern, no effect)
  // — but never while a debounced search is pending (it would wipe what the user is typing)
  const [urlQ, setUrlQ] = useState(q);
  if (q !== urlQ) {
    setUrlQ(q);
    if (q !== search.trim() && !typing) setSearch(q);
  }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function cancelPendingSearch() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setTyping(false);
  }

  // Reads the URL at call time: a debounced call must not restore a view/filter changed meanwhile
  function update(key: string, value: string | null, pendingSearch?: string) {
    const sp = new URLSearchParams(typeof window === "undefined" ? searchParams.toString() : window.location.search);
    if (value) sp.set(key, value);
    else sp.delete(key);
    if (pendingSearch !== undefined) {
      if (pendingSearch.trim()) sp.set("q", pendingSearch.trim());
      else sp.delete("q");
    }
    sp.delete("page");
    const qs = sp.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  function onSearch(value: string) {
    setSearch(value);
    cancelPendingSearch();
    setTyping(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setTyping(false);
      update("q", value.trim() || null);
    }, SEARCH_DEBOUNCE_MS);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative flex-1 min-w-[180px]">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Хайх..."
          aria-label="Даалгавар хайх"
          maxLength={200}
          className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-8 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
        />
        {pending && (
          <Loader2
            aria-hidden="true"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-muted-foreground"
          />
        )}
      </div>
      <select
        aria-label="Зэргээр шүүх"
        value={priority}
        onChange={(e) => { cancelPendingSearch(); update("priority", e.target.value || null, search); }}
        className="h-8 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <option value="">Бүх зэрэг</option>
        {TASK_PRIORITY.map((p) => (
          <option key={p} value={p}>{TASK_PRIORITY_LABELS[p]}</option>
        ))}
      </select>
      {showOverdue && (
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={overdue}
            onChange={(e) => { cancelPendingSearch(); update("overdue", e.target.checked ? "1" : null, search); }}
            className="h-3.5 w-3.5 rounded border-border accent-primary"
          />
          Зөвхөн хэтэрсэн
        </label>
      )}
    </div>
  );
}
