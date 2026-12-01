"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, User, Building2, Search, BarChart2 } from "lucide-react";
import { StatusBadge, EmptyState } from "@/components/shared";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/db/schema/tasks";
import type { UnitTask } from "@/server/actions/tasks";
import type { StatusVariant } from "@/components/shared";
import { cn } from "@/lib/utils";
import { UnitTaskStats } from "./UnitTaskStats";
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

const ACTIVE_STATUSES: TaskStatus[] = ["new", "in_progress", "returned"];

type TabId = "active" | "review" | "closed" | "stats";
type PriorityFilter = "all" | TaskPriority;

const LIST_TABS: { id: TabId; label: string }[] = [
  { id: "active", label: "Идэвхтэй"      },
  { id: "review", label: "Хянагдаж буй"  },
  { id: "closed", label: "Хаагдсан"      },
];

// CODE-005 (8.7): the standard UB formatter, not the browser/server time zone.
function formatDate(date: Date): string {
  return formatDateTime(date);
}

function dueDateColor(date: Date | null, isActive: boolean): string {
  if (!date || !isActive) return "text-muted-foreground";
  const diff = new Date(date).getTime() - Date.now();
  if (diff < 0) return "text-overdue font-semibold";
  if (diff <= 2 * 24 * 60 * 60 * 1000) return "text-warning font-semibold";
  return "text-muted-foreground";
}

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5 text-xs">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rating ? "text-star" : "text-muted-foreground/20"}>★</span>
      ))}
    </span>
  );
}

function UnitTaskRow({ task }: { task: UnitTask }) {
  const now = Date.now();
  const dueMs = task.dueDate ? new Date(task.dueDate).getTime() : null;
  const isActive = ACTIVE_STATUSES.includes(task.status);
  const isOverdue = dueMs !== null && dueMs < now && isActive;

  return (
    <Link
      href={`/tasks/${task.id}?from=unit`}
      className="group block rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 flex-1 truncate font-medium text-foreground group-hover:text-primary transition-colors">
          {task.title}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          {isOverdue && <StatusBadge variant="danger" label="Хэтэрсэн" />}
          <StatusBadge variant={STATUS_VARIANT[task.status]} label={TASK_STATUS_LABELS[task.status]} />
          <StatusBadge variant={PRIORITY_VARIANT[task.priority]} label={TASK_PRIORITY_LABELS[task.priority]} />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <User className="h-3.5 w-3.5" />
          {task.assignerLastName} {task.assignerFirstName} → {task.assigneeLastName} {task.assigneeFirstName}
        </span>
        {task.dueDate && (
          <span className={cn("flex items-center gap-1", dueDateColor(task.dueDate, isActive))}>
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

function sortByDue(tasks: UnitTask[]): UnitTask[] {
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

function groupByUnit(tasks: UnitTask[]): Map<string, UnitTask[]> {
  const map = new Map<string, UnitTask[]>();
  for (const t of tasks) {
    const key = t.unitName ?? "Нэгж тодорхойгүй";
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(t);
  }
  return map;
}

function TaskList({ tasks, isWide }: { tasks: UnitTask[]; isWide: boolean }) {
  if (tasks.length === 0) return null;

  if (!isWide) {
    return (
      <div className="grid gap-3">
        {tasks.map((t) => <UnitTaskRow key={t.id} task={t} />)}
      </div>
    );
  }

  const groups = groupByUnit(tasks);
  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([unitName, unitTasks]) => (
        <div key={unitName}>
          <div className="flex items-center gap-3 mb-3">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground shrink-0">
              <Building2 className="h-3.5 w-3.5" />
              {unitName}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground shrink-0">
              {unitTasks.length}
            </span>
            <div className="flex-1 h-px bg-border" />
          </div>
          <div className="grid gap-2">
            {unitTasks.map((t) => <UnitTaskRow key={t.id} task={t} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

interface Props {
  tasks: UnitTask[];
  isWide: boolean;
}

export function UnitTasksTabs({ tasks, isWide }: Props) {
  const [activeTab, setActiveTab]     = useState<TabId>("active");
  const [search, setSearch]           = useState("");
  const [priority, setPriority]       = useState<PriorityFilter>("all");
  const [overdueOnly, setOverdueOnly] = useState(false);

  const grouped = useMemo(() => ({
    active: sortByDue(tasks.filter((t) => ACTIVE_STATUSES.includes(t.status))),
    review: tasks.filter((t) => t.status === "submitted"),
    closed: tasks.filter((t) => t.status === "closed" || t.status === "cancelled"),
  }), [tasks]);

  const tabCounts = {
    active: grouped.active.length,
    review: grouped.review.length,
    closed: grouped.closed.length,
  };

  const filtered = useMemo(() => {
    if (activeTab === "stats") return [];
    const now = Date.now();
    const q = search.trim().toLowerCase();
    return grouped[activeTab as Exclude<TabId, "stats">].filter((t) => {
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
        {LIST_TABS.map((tab) => {
          const count = tabCounts[tab.id as keyof typeof tabCounts];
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
        {/* Stats tab */}
        <button
          onClick={() => setActiveTab("stats")}
          className={cn(
            "flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px sm:px-4",
            activeTab === "stats"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          <BarChart2 className="h-3.5 w-3.5" />
          Статистик
        </button>
      </div>

      {/* Filter bar (list tabs only) */}
      {activeTab !== "stats" && (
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
      )}

      {/* Content */}
      {activeTab === "stats" ? (
        <UnitTaskStats tasks={tasks} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description={
            search || priority !== "all" || overdueOnly
              ? "Шүүлтэнд тохирох даалгавар байхгүй байна."
              : `${LIST_TABS.find((t) => t.id === activeTab)?.label} даалгавар байхгүй байна.`
          }
        />
      ) : (
        <TaskList tasks={filtered} isWide={isWide} />
      )}
    </div>
  );
}
