"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared";
import { formatDateTime } from "@/lib/utils/format";
import { reviewFulfillment, type ReviewQueueItem } from "@/server/actions/plans";
import { RejectDialog } from "./PlanDialogs";
import { formatTarget } from "./plan-ui";

export function ReviewTab({ items }: { items: ReviewQueueItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState<string | null>(null);

  if (items.length === 0) {
    return <EmptyState icon={CheckCircle2} title="Хянах биелэлт алга" description="Илгээгдсэн биелэлт энд харагдана." />;
  }

  function approve(id: string) {
    start(async () => {
      const r = await reviewFulfillment(id, { decision: "approved" });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Биелэлт батлагдлаа.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {items.map((r) => (
        <article key={r.id} className="rounded-lg border border-border bg-card p-4" aria-label={r.itemTitle}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium">{r.itemTitle}</p>
              <p className="text-xs text-muted-foreground">
                <Link href={`/plans/${r.planId}`} className="underline-offset-2 hover:underline">{r.planTitle}</Link>
                {" · "}{r.reporterName}{r.reportedAt && ` · ${formatDateTime(r.reportedAt)}`}
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold tabular-nums">{r.percentage}%</p>
              {r.targetValue != null && (
                <p className="text-xs text-muted-foreground">{formatTarget(r.actualValue, r.unitOfMeasure)} / {formatTarget(r.targetValue, r.unitOfMeasure)}</p>
              )}
            </div>
          </div>
          {r.note && <p className="mt-2 whitespace-pre-wrap text-sm">{r.note}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setRejecting(r.id)} disabled={pending}>Буцаах</Button>
            <Button size="sm" onClick={() => approve(r.id)} disabled={pending}>Батлах</Button>
          </div>
        </article>
      ))}
      {rejecting && <RejectDialog fulfillmentId={rejecting} onClose={() => setRejecting(null)} onSaved={() => { setRejecting(null); router.refresh(); }} />}
    </div>
  );
}
