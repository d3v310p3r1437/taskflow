"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared";
import { BatchList } from "./BatchList";
import type { AssignedBatch } from "@/server/actions/tasks";
import { TASK_PRIORITY_LABELS, type TaskPriority, type TaskStatus } from "@/db/schema/tasks";

type TabId = "active" | "review" | "closed";
type PriorityFilter = "all" | TaskPriority;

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

function applyFilters(
  batches: AssignedBatch[],
  search: string,
  priority: PriorityFilter,
  overdueOnly: boolean,
): AssignedBatch[] {
  const now = Date.now();
  const q = search.trim().toLowerCase();
  return batches.filter((b) => {
    if (q && !b.title.toLowerCase().includes(q)) return false;
    if (priority !== "all" && b.priority !== priority) return false;
    if (overdueOnly) {
      const dueMs = b.dueDate ? new Date(b.dueDate).getTime() : null;
      const hasActive = b.tasks.some((t) => ACTIVE_STATUSES.includes(t.status as TaskStatus));
      if (!hasActive || dueMs === null || dueMs >= now) return false;
    }
    return true;
  });
}

interface Props {
  batches: AssignedBatch[];
}

export function AssignedTasksTabs({ batches }: Props) {
  const [activeTab, setActiveTab] = useState<TabId>("active");
  const [search, setSearch]         = useState("");
  const [priority, setPriority]     = useState<PriorityFilter>("all");
  const [overdueOnly, setOverdueOnly] = useState(false);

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
    return { active: sortByDue(active), review, closed };
  }, [batches]);

  const reviewTaskCount = useMemo(
    () => grouped.review.reduce(
      (sum, b) => sum + b.tasks.filter((t) => t.status === "submitted").length,
      0,
    ),
    [grouped.review],
  );

  const tabCount: Record<TabId, number> = {
    active: grouped.active.length,
    review: reviewTaskCount,
    closed: grouped.closed.length,
  };

  const filtered = useMemo(
    () => applyFilters(grouped[activeTab], search, priority, overdueOnly && activeTab === "active"),
    [grouped, activeTab, search, priority, overdueOnly],
  );

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((tab) => {
          const count = tabCount[tab.id];
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px sm:px-4",
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
              {count > 0 && (
                <span className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none",
                  isActive
                    ? "bg-primary/10 text-foreground"
                    : tab.id === "review"
                    ? "bg-warning-subtle text-warning-emphasis"
                    : "bg-muted text-muted-foreground",
                )}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Хайх..."
            className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <select
          aria-label="Зэргээр шүүх"
          value={priority}
          onChange={(e) => setPriority(e.target.value as PriorityFilter)}
          className="h-8 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
        >
          <option value="all">Бүх зэрэг</option>
          {(["normal", "urgent", "very_urgent"] as TaskPriority[]).map((p) => (
            <option key={p} value={p}>{TASK_PRIORITY_LABELS[p]}</option>
          ))}
        </select>
        {activeTab === "active" && (
          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border accent-primary"
            />
            Зөвхөн хэтэрсэн
          </label>
        )}
      </div>

      {/* Content */}
      {filtered.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description={
            search || priority !== "all" || overdueOnly
              ? "Шүүлтэнд тохирох батч байхгүй байна."
              : `${TABS.find((t) => t.id === activeTab)?.label} даалгавар байхгүй байна.`
          }
        />
      ) : (
        <BatchList batches={filtered} />
      )}
    </div>
  );
}
