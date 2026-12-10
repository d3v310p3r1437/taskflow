import Link from "next/link";
import { CalendarClock, User, Building2, BarChart2 } from "lucide-react";
import { StatusBadge, EmptyState, Pager } from "@/components/shared";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/db/schema/tasks";
import type { UnitTask, GetUnitTasksResult } from "@/server/actions/tasks";
import { ACTIVE_TASK_STATUSES, UNIT_TASK_VIEWS, tasksHref, type UnitTaskView } from "@/lib/tasks/list-params";
import { TaskViewTabs } from "./TaskViewTabs";
import { TaskListFilters } from "./TaskListFilters";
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

const ACTIVE_STATUSES: readonly TaskStatus[] = ACTIVE_TASK_STATUSES;

const LIST_TABS: { id: Exclude<UnitTaskView, "stats">; label: string }[] = [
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

type UnitGroup = { key: string; unitName: string; tasks: UnitTask[] };

/** Consecutive rows of one unit (the server orders the wide view by unit). */
function groupByUnit(tasks: UnitTask[]): UnitGroup[] {
  const groups: UnitGroup[] = [];
  for (const t of tasks) {
    const key = t.orgUnitId ?? "";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.tasks.push(t);
    else groups.push({ key, unitName: t.unitName ?? "Нэгж тодорхойгүй", tasks: [t] });
  }
  return groups;
}

function TaskList({ tasks, isWide, unitTotals }: { tasks: UnitTask[]; isWide: boolean; unitTotals: Record<string, number> }) {
  if (!isWide) {
    return (
      <div className="grid gap-3">
        {tasks.map((t) => <UnitTaskRow key={t.id} task={t} />)}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {groupByUnit(tasks).map((g) => (
        <div key={g.key}>
          <div className="flex items-center gap-3 mb-3">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground shrink-0">
              <Building2 className="h-3.5 w-3.5" />
              {g.unitName}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground shrink-0">
              {unitTotals[g.key] ?? g.tasks.length}
            </span>
            <div className="flex-1 h-px bg-border" />
          </div>
          <div className="grid gap-2">
            {g.tasks.map((t) => <UnitTaskRow key={t.id} task={t} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

interface Props {
  data: GetUnitTasksResult;
}

/** «Нэгжийн даалгавар» — server-paged (RM-17); the stats tab is a SQL aggregate. */
export function UnitTasksTabs({ data }: Props) {
  const { rows, counts, filter, page, totalPages, total, isWide, unitTotals, stats } = data;
  const state = { tab: "unit", view: filter.view, defaultView: UNIT_TASK_VIEWS[0], q: filter.q, priority: filter.priority, overdue: filter.overdue };
  const filtered = Boolean(filter.q || filter.priority || filter.overdue);

  return (
    <div className="space-y-4">
      <TaskViewTabs
        label="Даалгаврын төлөв"
        active={filter.view}
        tabs={[
          ...LIST_TABS.map((t) => ({
            key: t.id,
            label: t.label,
            count: counts[t.id],
            tone: (t.id === "review" ? "warning" : t.id === "active" && counts.overdue > 0 ? "danger" : "muted") as "warning" | "danger" | "muted",
            href: tasksHref({ ...state, view: t.id, overdue: false, page: 1 }),
          })),
          {
            key: "stats",
            label: "Статистик",
            icon: <BarChart2 className="h-3.5 w-3.5" />,
            href: tasksHref({ tab: "unit", view: "stats", defaultView: UNIT_TASK_VIEWS[0] }),
          },
        ]}
      />

      {filter.view === "stats" ? (
        <UnitTaskStats rows={stats ?? []} period={filter.period} />
      ) : (
        <>
          <TaskListFilters q={filter.q} priority={filter.priority} overdue={filter.overdue} showOverdue={filter.view === "active"} />
          {rows.length === 0 ? (
            <EmptyState
              title="Даалгавар байхгүй"
              description={
                filtered
                  ? "Шүүлтэнд тохирох даалгавар байхгүй байна."
                  : `${LIST_TABS.find((t) => t.id === filter.view)?.label} даалгавар байхгүй байна.`
              }
            />
          ) : (
            <>
              {filtered && <p className="text-xs text-muted-foreground">{total} даалгавар олдлоо</p>}
              <TaskList tasks={rows} isWide={isWide} unitTotals={unitTotals} />
              <Pager page={page} totalPages={totalPages} hrefFor={(p) => tasksHref({ ...state, page: p })} />
            </>
          )}
        </>
      )}
    </div>
  );
}
