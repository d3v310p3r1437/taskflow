import Link from "next/link";
import { CalendarClock, User } from "lucide-react";
import { StatusBadge, EmptyState, Pager } from "@/components/shared";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/db/schema/tasks";
import type { MyTask, MyTaskCounts, TaskListPage } from "@/server/actions/tasks";
import { ACTIVE_TASK_STATUSES, MY_TASK_VIEWS, tasksHref, type MyTaskView } from "@/lib/tasks/list-params";
import { TaskViewTabs } from "./TaskViewTabs";
import { TaskListFilters } from "./TaskListFilters";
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

const ACTIVE_STATUSES: readonly TaskStatus[] = ACTIVE_TASK_STATUSES;

const TABS: { id: MyTaskView; label: string }[] = [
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
  data: TaskListPage<MyTask, MyTaskCounts, MyTaskView>;
}

/** «Миний даалгавар» — server-paged (RM-17); tabs, filters and pages are URL state. */
export function MyTasksTabs({ data }: Props) {
  const { rows, counts, filter, page, totalPages, total } = data;
  const state = { tab: "my", view: filter.view, defaultView: MY_TASK_VIEWS[0], q: filter.q, priority: filter.priority, overdue: filter.overdue };
  const filtered = Boolean(filter.q || filter.priority || filter.overdue);

  return (
    <div className="space-y-4">
      <TaskViewTabs
        label="Даалгаврын төлөв"
        active={filter.view}
        tabs={TABS.map((t) => ({
          key: t.id,
          label: t.label,
          count: counts[t.id],
          tone: t.id === "active" && counts.overdue > 0 ? "danger" : "muted",
          href: tasksHref({ ...state, view: t.id, overdue: false, page: 1 }),
        }))}
      />

      <TaskListFilters q={filter.q} priority={filter.priority} overdue={filter.overdue} showOverdue={filter.view === "active"} />

      {rows.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description={
            filtered
              ? "Шүүлтэнд тохирох даалгавар байхгүй байна."
              : `${TABS.find((t) => t.id === filter.view)?.label} даалгавар байхгүй байна.`
          }
        />
      ) : (
        <>
          {filtered && <p className="text-xs text-muted-foreground">{total} даалгавар олдлоо</p>}
          <div className="grid gap-3">
            {rows.map((task) => (
              <TaskCard key={task.id} task={task} />
            ))}
          </div>
          <Pager page={page} totalPages={totalPages} hrefFor={(p) => tasksHref({ ...state, page: p })} />
        </>
      )}
    </div>
  );
}
