import Link from "next/link";
import { CheckSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import type { MyWorkTask } from "@/server/actions/my-work";
import type { StatusVariant } from "@/components/shared/StatusBadge";

const PRIORITY_LABEL: Record<MyWorkTask["priority"], string> = {
  urgent: "Яаралтай",
  high:   "Өндөр",
  medium: "Дунд",
  low:    "Бага",
};

const PRIORITY_VARIANT: Record<MyWorkTask["priority"], StatusVariant> = {
  urgent: "danger",
  high:   "warning",
  medium: "info",
  low:    "neutral",
};

const STATUS_LABEL: Record<string, string> = {
  todo:        "Хийх",
  in_progress: "Хийгдэж байна",
  review:      "Хянагдаж байна",
  done:        "Дууссан",
  cancelled:   "Цуцлагдсан",
};

const STATUS_VARIANT: Record<string, StatusVariant> = {
  todo:        "neutral",
  in_progress: "info",
  review:      "warning",
  done:        "success",
  cancelled:   "danger",
};

function formatDate(dateStr: string): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year:  "numeric",
    month: "2-digit",
    day:   "2-digit",
  }).format(new Date(dateStr + "T00:00:00"));
}

interface Props {
  tasks: MyWorkTask[];
}

export function MyTasksList({ tasks }: Props) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
        Миний даалгавар
        <span className="ml-2 font-normal normal-case text-muted-foreground">
          ({tasks.length})
        </span>
      </h2>

      {tasks.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState title="Танд одоогоор оноосон идэвхтэй даалгавар байхгүй байна" />
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => (
            <Link
              key={task.id}
              href={`/tasks/${task.id}`}
              className="block rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/40 hover:shadow-sm"
            >
              {/* Top row: badges + due date */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {task.isOverdue && (
                      <span className="text-xs font-semibold text-destructive">
                        Хугацаа хэтэрсэн
                      </span>
                    )}
                    <StatusBadge
                      variant={PRIORITY_VARIANT[task.priority]}
                      label={PRIORITY_LABEL[task.priority]}
                    />
                    <StatusBadge
                      variant={STATUS_VARIANT[task.status] ?? "neutral"}
                      label={STATUS_LABEL[task.status] ?? task.status}
                    />
                  </div>
                  <p className="truncate text-sm font-medium text-foreground">
                    {task.title}
                  </p>
                  {(task.planItemTitle ?? task.meetingTitle) && (
                    <p className="truncate text-xs text-muted-foreground">
                      {task.planItemTitle ?? task.meetingTitle}
                    </p>
                  )}
                </div>

                <div className="shrink-0 text-right">
                  {task.dueDate && (
                    <p
                      className={cn(
                        "text-xs",
                        task.isOverdue
                          ? "font-semibold text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {formatDate(task.dueDate)}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {task.progressPercent}%
                  </p>
                </div>
              </div>

              {/* Progress bar */}
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${task.progressPercent}%` }}
                />
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
