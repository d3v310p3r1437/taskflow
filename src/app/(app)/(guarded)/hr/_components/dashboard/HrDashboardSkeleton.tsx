function Pulse({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-muted ${className ?? ""}`} />;
}

function CardSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-3">
      <Pulse className="h-3 w-24" />
      <Pulse className="h-8 w-16" />
      <Pulse className="h-3 w-32" />
    </div>
  );
}

function ChartSkeleton({ height = "h-52" }: { height?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-3">
      <Pulse className="h-3.5 w-32" />
      <Pulse className="h-2.5 w-48" />
      <Pulse className={`w-full ${height}`} />
    </div>
  );
}

/** Skeleton for the HR dashboard tab (was hr/dashboard/loading.tsx). */
export function HrDashboardSkeleton() {
  return (
    <div className="space-y-6">
      {/* PageHeader */}
      <div className="space-y-2">
        <Pulse className="h-6 w-40" />
        <Pulse className="h-4 w-64" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <Pulse className="h-9 w-40" />
        <Pulse className="h-9 w-28" />
        <Pulse className="h-9 w-32" />
        <Pulse className="h-9 w-32" />
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <CardSkeleton key={i} />)}
      </div>

      {/* Хүйс & Нас */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>

      {/* Нэгжийн ажилтан */}
      <ChartSkeleton height="h-64" />

      {/* Боловсрол & Гадаад хэл */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>

      {/* Чадамж */}
      <ChartSkeleton />

      {/* Ажилласан хугацаа & Албан тушаал */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>

      {/* Тэтгэвэр */}
      <ChartSkeleton height="h-24" />

      {/* Гүйцэтгэл хэсэг хуваагч */}
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <Pulse className="h-4 w-20" />
        <div className="h-px flex-1 bg-border" />
      </div>

      {/* Task metric cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
      </div>

      {/* Топ ажилтнууд & Нэгжийн харьцуулалт */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartSkeleton height="h-72" />
        <ChartSkeleton height="h-72" />
      </div>
    </div>
  );
}
