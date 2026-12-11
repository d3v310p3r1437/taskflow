"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared";
import { formatDate } from "@/lib/utils/format";
import type { MyPlanItem } from "@/server/actions/plans";
import { FulfillmentDialog } from "./PlanDialogs";
import { ItemStatusBadge, PctBar, ReportStatusBadge, formatTarget } from "./plan-ui";

export function MyItemsTab({ items }: { items: MyPlanItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<MyPlanItem | null>(null);

  if (items.length === 0) {
    return <EmptyState icon={Target} title="Зорилт алга" description="Идэвхтэй төлөвлөгөөнд танд оноогдсон зорилт байхгүй байна." />;
  }

  return (
    <div className="space-y-3">
      {items.map((i) => {
        const canReport = i.planStatus === "active" && i.open?.status !== "submitted";
        return (
          <article key={i.id} className="rounded-lg border border-border bg-card p-4" aria-label={i.title}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium">{i.title}</p>
                <p className="text-xs text-muted-foreground">
                  {i.planTitle} · {i.periodLabel} · {i.role === "owner" ? "Хариуцагч" : "Хамтрагч"}
                  {i.dueDate && ` · Дуусах: ${formatDate(i.dueDate)}`}
                </p>
                {(i.targetDescription || i.targetValue != null) && (
                  <p className="text-sm text-muted-foreground">
                    Зорилт: {[i.targetDescription, formatTarget(i.targetValue, i.unitOfMeasure)].filter(Boolean).join(" — ")}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <ItemStatusBadge status={i.status} />
                <PctBar pct={i.approvedPct} />
              </div>
            </div>
            {i.lastRejectedNote && (
              <p className="mt-3 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger-emphasis">Буцаагдсан: {i.lastRejectedNote}</p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground">
                {i.open && <span className="inline-flex items-center gap-2"><ReportStatusBadge status={i.open.status} /> {i.open.percentage}%</span>}
              </div>
              {canReport && (
                <Button size="sm" onClick={() => setOpen(i)}>{i.open ? "Биелэлт засах" : "Биелэлт бичих"}</Button>
              )}
            </div>
          </article>
        );
      })}
      {open && <FulfillmentDialog item={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); router.refresh(); }} />}
    </div>
  );
}
