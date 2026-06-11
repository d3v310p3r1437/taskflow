import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CalendarClock, User, Building2, Paperclip } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getTaskById } from "@/server/actions/tasks";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_ACTION_TYPE,
  type TaskPriority,
  type TaskStatus,
  type TaskActionType,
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

const ACTION_LABELS: Record<TaskActionType, string> = {
  created:   "Даалгавар үүсгэгдлээ",
  started:   "Ажил эхлэлээ",
  submitted: "Биелэлт илгээгдлээ",
  returned:  "Буцаагдлаа",
  closed:    "Хаагдлаа",
  cancelled: "Цуцлагдлаа",
  comment:   "Тайлбар",
};

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  }).format(new Date(date));
}

function dueDateColor(date: Date): string {
  const diff = new Date(date).getTime() - Date.now();
  const twoDays = 2 * 24 * 60 * 60 * 1000;
  if (diff < 0) return "text-red-600 dark:text-red-400 font-semibold";
  if (diff <= twoDays) return "text-amber-600 dark:text-amber-400";
  return "text-muted-foreground";
}

export default async function TaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSession();
  const { id } = await params;
  const task = await getTaskById(id);
  if (!task) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title={task.title}
        breadcrumbs={[
          { label: "Миний даалгавар", href: "/tasks/my" },
          { label: task.title },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: detail */}
        <div className="lg:col-span-2 space-y-4">
          {/* Main card */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap gap-2">
              <StatusBadge
                variant={STATUS_VARIANT[task.status]}
                label={TASK_STATUS_LABELS[task.status]}
                dot
              />
              <StatusBadge
                variant={PRIORITY_VARIANT[task.priority]}
                label={TASK_PRIORITY_LABELS[task.priority]}
              />
            </div>

            {task.description && (
              <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {task.description}
              </p>
            )}

            {task.attachmentUrl && (
              <a
                href={task.attachmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                <Paperclip className="h-4 w-4" />
                Хавсралт харах
              </a>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2 border-t border-border text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <User className="h-4 w-4 shrink-0" />
                <span>
                  Өгсөн:{" "}
                  <span className="text-foreground font-medium">
                    {task.assignerLastName} {task.assignerFirstName}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <User className="h-4 w-4 shrink-0" />
                <span>
                  Авагч:{" "}
                  <span className="text-foreground font-medium">
                    {task.assigneeLastName} {task.assigneeFirstName}
                  </span>
                </span>
              </div>
              {task.unitName && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Building2 className="h-4 w-4 shrink-0" />
                  <span>{task.unitName}</span>
                </div>
              )}
              {task.dueDate && (
                <div className={`flex items-center gap-2 ${dueDateColor(task.dueDate)}`}>
                  <CalendarClock className="h-4 w-4 shrink-0" />
                  <span>{formatDate(task.dueDate)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: timeline */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Үйлдлийн түүх</h3>
          {task.actions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Үйлдэл байхгүй.</p>
          ) : (
            <div className="relative space-y-3 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-border">
              {task.actions.map((action, i) => (
                <div key={action.id} className="flex gap-3">
                  <div className="relative z-10 mt-1 h-5 w-5 shrink-0 flex items-center justify-center rounded-full border-2 border-border bg-card">
                    <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                  </div>
                  <div className="min-w-0 flex-1 pb-1">
                    <p className="text-xs font-medium text-foreground">
                      {ACTION_LABELS[action.actionType as TaskActionType] ?? action.actionType}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {action.actorLastName} {action.actorFirstName}
                    </p>
                    {action.note && (
                      <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap rounded bg-muted px-2 py-1.5">
                        {action.note}
                      </p>
                    )}
                    <p className="mt-0.5 text-[10px] text-muted-foreground/60">
                      {formatDate(action.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
