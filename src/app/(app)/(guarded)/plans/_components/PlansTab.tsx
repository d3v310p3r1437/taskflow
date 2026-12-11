"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ClipboardList, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared";
import type { PlanListItem } from "@/server/actions/plans";
import { PlanDialog } from "./PlanDialogs";
import { PctBar, PlanStatusBadge } from "./plan-ui";

export function PlansTab({ plans, units, canOrgLevel }: {
  plans: PlanListItem[]; units: { id: string; name: string }[]; canOrgLevel: boolean;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setCreating(true)}><Plus className="mr-2 h-4 w-4" />Төлөвлөгөө үүсгэх</Button>
      </div>
      {plans.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Төлөвлөгөө алга" description="Төлөвлөгөө үүсгээд зорилт нэмж, хариуцагч онооно уу." />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {plans.map((p) => (
            <li key={p.id}>
              <Link href={`/plans/${p.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.title}</p>
                  <p className="text-xs text-muted-foreground">{p.periodLabel} · {p.unitName ?? "Байгууллага"} · {p.itemCount} зорилт</p>
                </div>
                {p.pendingReviewCount > 0 && (
                  <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-xs font-medium text-warning-emphasis">{p.pendingReviewCount} хянах</span>
                )}
                <PctBar pct={p.avgApprovedPct} />
                <PlanStatusBadge status={p.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <PlanDialog units={units} canOrgLevel={canOrgLevel} onClose={() => setCreating(false)}
          onSaved={(id) => { setCreating(false); router.push(`/plans/${id}`); }} />
      )}
    </div>
  );
}
