import Link from "next/link";
import { CalendarClock, User } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { StatusBadge } from "@/components/shared";
import { EmptyState } from "@/components/shared";
import { getMyTasks } from "@/server/actions/tasks";
import { requireSession } from "@/lib/rbac";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/db/schema/tasks";
import type { StatusVariant } from "@/components/shared";

const PRIORITY_VARIANT: Record<TaskPriority, StatusVariant> = {
  normal:     "neutral",
  urgent:     "warning",
  very_urgent: "danger",
};

const STATUS_VARIANT: Record<TaskStatus, StatusVariant> = {
  new:        "info",
  in_progress: "purple",
  submitted:  "warning",
  returned:   "danger",
  closed:     "success",
  cancelled:  "neutral",
};

function dueDateColor(date: Date | null): string {
  if (!date) return "text-muted-foreground";
  const diff = date.getTime() - Date.now();
  const twoDays = 2 * 24 * 60 * 60 * 1000;
  if (diff < 0) return "text-red-600 dark:text-red-400 font-semibold";
  if (diff <= twoDays) return "text-amber-600 dark:text-amber-400 font-semibold";
  return "text-muted-foreground";
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year:  "numeric",
    month: "2-digit",
    day:   "2-digit",
    hour:  "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default async function MyTasksPage() {
  await requireSession();
  const taskList = await getMyTasks();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний даалгавар"
        description="Танд өгөгдсөн даалгаврууд"
      />

      {taskList.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description="Танд одоогоор ямар ч даалгавар өгөгдөөгүй байна."
        />
      ) : (
        <div className="grid gap-3">
          {taskList.map((task) => (
            <Link
              key={task.id}
              href={`/tasks/${task.id}`}
              className="group block rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground group-hover:text-primary transition-colors">
                    {task.title}
                  </p>
                  {task.description && (
                    <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                      {task.description}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <StatusBadge
                    variant={STATUS_VARIANT[task.status]}
                    label={TASK_STATUS_LABELS[task.status]}
                  />
                  <StatusBadge
                    variant={PRIORITY_VARIANT[task.priority]}
                    label={TASK_PRIORITY_LABELS[task.priority]}
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <User className="h-3.5 w-3.5" />
                  {task.assignerLastName} {task.assignerFirstName}
                </span>
                {task.dueDate && (
                  <span className={`flex items-center gap-1 ${dueDateColor(task.dueDate)}`}>
                    <CalendarClock className="h-3.5 w-3.5" />
                    {formatDate(task.dueDate)}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
