/**
 * Page-level skeletons for `loading.tsx` (9.4). Server-safe (no hooks).
 *   <PageSkeleton />                 — list page: header + filters + table rows
 *   <PageSkeleton variant="cards" /> — dashboard: KPI cards + two panels
 *   <PageSkeleton variant="detail" /> — detail page: header + content blocks
 *   <PageSkeleton tabs />            — adds the TabNav row under the header (tabbed module pages)
 */
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

function Header() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-7 w-56" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  );
}

export function PageSkeleton({ variant = "list", tabs = false }: { variant?: "list" | "cards" | "detail"; tabs?: boolean }) {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Ачаалж байна…</span>
      <Header />
      {tabs && (
        <div className="flex gap-2 border-b border-border pb-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-32" />
        </div>
      )}

      {variant === "list" && (
        <>
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-9 w-64 max-w-full" />
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-9 w-36" />
          </div>
          <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border p-4">
              <Skeleton className="h-4 w-1/3" />
            </div>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 border-b border-border p-4 last:border-b-0">
                <Skeleton className="h-8 w-8 rounded-full" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="hidden h-4 w-24 sm:block" />
                <Skeleton className="h-6 w-20" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === "cards" && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-border bg-card p-5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-3 w-20" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="space-y-3 rounded-xl border border-border bg-card p-5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-48 w-full" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === "detail" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-4 rounded-xl border border-border bg-card p-6 lg:col-span-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-32 w-full" />
          </div>
          <div className="space-y-3 rounded-xl border border-border bg-card p-6">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      )}
    </div>
  );
}
