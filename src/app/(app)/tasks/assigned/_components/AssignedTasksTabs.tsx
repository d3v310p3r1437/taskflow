"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared";
import { BatchList } from "./BatchList";
import type { AssignedBatch } from "@/server/actions/tasks";
import type { TaskStatus } from "@/db/schema/tasks";

type TabId = "active" | "review" | "closed";

const TABS: { id: TabId; label: string }[] = [
  { id: "active", label: "Идэвхтэй"  },
  { id: "review", label: "Хянах"     },
  { id: "closed", label: "Хаагдсан"  },
];

const ACTIVE_STATUSES: TaskStatus[] = ["new", "in_progress", "returned"];
const CLOSED_STATUSES: TaskStatus[] = ["closed", "cancelled"];

function classifyBatch(batch: AssignedBatch): TabId {
  const statuses = batch.tasks.map((t) => t.status as TaskStatus);
  if (statuses.some((s) => s === "submitted")) return "review";
  if (statuses.every((s) => CLOSED_STATUSES.includes(s))) return "closed";
  return "active";
}

function sortByDue(batches: AssignedBatch[]): AssignedBatch[] {
  const now = Date.now();
  return [...batches].sort((a, b) => {
    const aMs = a.dueDate ? new Date(a.dueDate).getTime() : null;
    const bMs = b.dueDate ? new Date(b.dueDate).getTime() : null;
    const aOver = aMs !== null && aMs < now;
    const bOver = bMs !== null && bMs < now;
    if (aOver && bOver) return aMs! - bMs!;
    if (aOver) return -1;
    if (bOver) return 1;
    if (aMs !== null && bMs !== null) return aMs - bMs;
    if (aMs !== null) return -1;
    if (bMs !== null) return 1;
    return 0;
  });
}

interface Props {
  batches: AssignedBatch[];
}

export function AssignedTasksTabs({ batches }: Props) {
  const [activeTab, setActiveTab] = useState<TabId>("active");

  const grouped = useMemo(() => {
    const active: AssignedBatch[] = [];
    const review: AssignedBatch[] = [];
    const closed: AssignedBatch[] = [];
    for (const b of batches) {
      const tab = classifyBatch(b);
      if (tab === "active") active.push(b);
      else if (tab === "review") review.push(b);
      else closed.push(b);
    }
    return {
      active: sortByDue(active),
      review,
      closed,
    };
  }, [batches]);

  // Count badge for review = total submitted tasks (across all review batches)
  const reviewTaskCount = useMemo(
    () => grouped.review.reduce(
      (sum, b) => sum + b.tasks.filter((t) => t.status === "submitted").length,
      0
    ),
    [grouped.review]
  );

  const tabCount: Record<TabId, number> = {
    active: grouped.active.length,
    review: reviewTaskCount,
    closed: grouped.closed.length,
  };

  const currentBatches = grouped[activeTab];

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-1 border-b border-border">
        {TABS.map((tab) => {
          const count = tabCount[tab.id];
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px",
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
              {count > 0 && (
                <span className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : tab.id === "review"
                    ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                    : "bg-muted text-muted-foreground"
                )}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {currentBatches.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description={`${TABS.find((t) => t.id === activeTab)?.label} даалгавар байхгүй байна.`}
        />
      ) : (
        <BatchList batches={currentBatches} />
      )}
    </div>
  );
}
