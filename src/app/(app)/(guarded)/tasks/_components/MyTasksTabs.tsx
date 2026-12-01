"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, User, Search } from "lucide-react";
import { StatusBadge, EmptyState } from "@/components/shared";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/db/schema/tasks";
import type { MyTask } from "@/server/actions/tasks";
import type { StatusVariant } from "@/components/shared";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/utils/format";

const PRIORITY_VARIANT: Record<TaskPriority, StatusVariant> = {
  normal:      "neutral",
  urgent:      "warning",
  very_urgent: "danger",
};

const STATUS_VARIANT: Record<TaskStatus, StatusVariant> = {
  new:         "info",
  in_progress: "purple",
  submitted:   "warning",
  returned:    "danger",
  closed:      "success",
  cancelled:   "neutral",
};

// CODE-005 (8.7): the standard UB formatter, not the browser/server time zone.
function formatDate(date: Date): string {
  return formatDateTime(date);
}

function dueDateColor(date: Date | null): string {
  if (!date) return "text-muted-foreground";
  const diff = new Date(date).getTime() - Date.now();
  if (diff < 0) return "text-overdue font-semibold";
  if (diff <= 2 * 24 * 60 * 60 * 1000) return "text-warning font-semibold";
  return "text-muted-foreground";
}

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5 text-sm">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rating ? "text-star" : "text-muted-foreground/20"}>★</span>
      ))}
    </span>
  );
}

function sortActive(tasks: MyTask[]): MyTask[] {
  const now = Date.now();
  return [...tasks].sort((a, b) => {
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

const ACTIVE_STATUSES: TaskStatus[] = ["new", "in_progress", "returned"];
type TabId = "active" | "submitted" | "closed" | "cancelled";
type PriorityFilter = "all" | TaskPriority;

const TABS: { id: TabId; label: string }[] = [
  { id: "active",    label: "Идэвхтэй"   },
  { id: "submitted", label: "Илгээсэн"   },
  { id: "closed",    label: "Хаагдсан"   },
  { id: "cancelled", label: "Цуцлагдсан" },
];

function TaskCard({ task }: { task: MyTask }) {
  const now = Date.now();
  const dueMs = task.dueDate ? new Date(task.dueDate).getTime() : null;
  const isOverdue = dueMs !== null && dueMs < now && ACTIVE_STATUSES.includes(task.status);

  return (
    <Link
      href={`/tasks/${task.id}`}
      className="group block rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-foreground group-hover:text-primary transition-colors">
            {task.title}
          </p>
          {task.description && (
            <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{task.description}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {isOverdue ? (
            <StatusBadge variant="danger" label="Хугацаа хэтэрсэн" />
          ) : (
            <StatusBadge variant={STATUS_VARIANT[task.status]} label={TASK_STATUS_LABELS[task.status]} />
          )}
          <StatusBadge variant={PRIORITY_VARIANT[task.priority]} label={TASK_PRIORITY_LABELS[task.priority]} />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-1 text-muted-foreground">
          <User className="h-3.5 w-3.5" />
          {task.assignerLastName} {task.assignerFirstName}
        </span>
        {task.dueDate && (
          <span className={cn("flex items-center gap-1", dueDateColor(task.dueDate))}>
            <CalendarClock className="h-3.5 w-3.5" />
            {formatDate(task.dueDate)}
          </span>
        )}
        {task.status === "closed" && task.starRating !== null && (
          <StarRow rating={task.starRating} />
        )}
      </div>
    </Link>
  );
}

interface Props {
  tasks: MyTask[];
  defaultTab?: TabId;
}

export function MyTasksTabs({ tasks, defaultTab = "active" }: Props) {
  const grouped = useMemo(() => ({
    active:    sortActive(tasks.filter((t) => ACTIVE_STATUSES.includes(t.status))),
    submitted: tasks.filter((t) => t.status === "submitted"),
    closed:    tasks.filter((t) => t.status === "closed"),
    cancelled: tasks.filter((t) => t.status === "cancelled"),
  }), [tasks]);

  const [activeTab, setActiveTab]     = useState<TabId>(defaultTab);
  const [search, setSearch]           = useState("");
  const [priority, setPriority]       = useState<PriorityFilter>("all");
  const [overdueOnly, setOverdueOnly] = useState(false);

  const currentTasks = useMemo(() => {
    const now = Date.now();
    const q = search.trim().toLowerCase();
    return grouped[activeTab].filter((t) => {
      if (q && !t.title.toLowerCase().includes(q)) return false;
      if (priority !== "all" && t.priority !== priority) return false;
      if (overdueOnly && activeTab === "active") {
        const ms = t.dueDate ? new Date(t.dueDate).getTime() : null;
        if (ms === null || ms >= now) return false;
      }
      return true;
    });
  }, [grouped, activeTab, search, priority, overdueOnly]);

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((tab) => {
          const count = grouped[tab.id].length;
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
                    : tab.id === "active" && grouped.active.some((t) => {
                        const ms = t.dueDate ? new Date(t.dueDate).getTime() : null;
                        return ms !== null && ms < Date.now();
                      })
                    ? "bg-destructive/10 text-destructive"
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
      {currentTasks.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description={
            search || priority !== "all" || overdueOnly
              ? "Шүүлтэнд тохирох даалгавар байхгүй байна."
              : `${TABS.find((t) => t.id === activeTab)?.label} даалгавар байхгүй байна.`
          }
        />
      ) : (
        <div className="grid gap-3">
          {currentTasks.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
