function Pulse({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-muted ${className ?? ""}`} />;
}

function CardSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-2">
      <Pulse className="h-3 w-28" />
      <Pulse className="h-8 w-16" />
      <Pulse className="h-3 w-20" />
    </div>
  );
}

export default function BriefingReportLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Pulse className="h-6 w-44" />
        <Pulse className="h-4 w-72" />
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
        <div className="flex gap-3">
          <Pulse className="h-9 w-44" />
        </div>
        <div className="flex gap-2">
          <Pulse className="h-7 w-20" />
          <Pulse className="h-7 w-24" />
          <Pulse className="h-7 w-28" />
          <Pulse className="h-1 w-px" />
          <Pulse className="h-8 w-32" />
          <Pulse className="h-8 w-32" />
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
      </div>

      {/* Chart */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-3">
        <Pulse className="h-4 w-40" />
        <Pulse className="h-3 w-64" />
        <Pulse className="h-52 w-full" />
      </div>

      {/* Matrix */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
        <Pulse className="h-4 w-48" />
        <Pulse className="h-64 w-full" />
      </div>
    </div>
  );
}
