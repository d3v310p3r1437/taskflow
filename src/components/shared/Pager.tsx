import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface PagerProps {
  /** 1-based current page. */
  page: number;
  totalPages: number;
  /** Path the links point to; `?page=N` is appended (page 1 links to the bare path). */
  basePath?: string;
  /** Instead of basePath: builds the link for a page (lists that keep other query params). */
  hrefFor?: (page: number) => string;
  className?: string;
}

/** Server-rendered previous/next pager for `?page=` lists (PERF-002). No client JS. */
export function Pager({ page, totalPages, basePath = "", hrefFor, className }: PagerProps) {
  if (totalPages <= 1) return null;
  const href = hrefFor ?? ((p: number) => (p <= 1 ? basePath : `${basePath}?page=${p}`));
  const linkClass =
    "inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted";
  const disabledClass =
    "inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground opacity-50";

  return (
    <nav aria-label="Хуудаслалт" className={cn("flex items-center justify-between gap-3", className)}>
      {page > 1 ? (
        <Link href={href(page - 1)} className={linkClass} prefetch={false}>
          <ChevronLeft className="h-4 w-4" /> Өмнөх
        </Link>
      ) : (
        <span className={disabledClass} aria-disabled="true"><ChevronLeft className="h-4 w-4" /> Өмнөх</span>
      )}
      <span className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{page}</span> / {totalPages} хуудас
      </span>
      {page < totalPages ? (
        <Link href={href(page + 1)} className={linkClass} prefetch={false}>
          Дараах <ChevronRight className="h-4 w-4" />
        </Link>
      ) : (
        <span className={disabledClass} aria-disabled="true">Дараах <ChevronRight className="h-4 w-4" /></span>
      )}
    </nav>
  );
}
