import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, CalendarDays, User, Link2 } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { TaskProgressForm, ProgressHistory, TaskStatusActions } from "./_components";
import { getTaskById, getTaskProgress } from "@/server/actions/tasks";
import { guard, getMyPermissions, requireSession } from "@/lib/rbac";

interface Props {
  params: Promise<{ id: string }>;
}

const PRIORITY_MAP = {
  low:    { variant: "neutral" as const, label: "Бага" },
  medium: { variant: "info"    as const, label: "Дунд" },
  high:   { variant: "warning" as const, label: "Өндөр" },
  urgent: { variant: "danger"  as const, label: "Яаралтай" },
};

const STATUS_MAP = {
  todo:        { variant: "neutral"  as const, label: "Хийгдэхгүй" },
  in_progress: { variant: "info"     as const, label: "Хийгдэж байна" },
  review:      { variant: "warning"  as const, label: "Хянагдаж байна" },
  done:        { variant: "success"  as const, label: "Дууссан" },
  cancelled:   { variant: "danger"   as const, label: "Цуцлагдсан" },
};

export default async function TaskDetailPage({ params }: Props) {
  const { id } = await params;

  const [task, progressHistory, perms, session] = await Promise.all([
    guard(getTaskById(id)),
    guard(getTaskProgress(id)),
    getMyPermissions(),
    requireSession(),
  ]);

  if (!task) notFound();

  const hasPerm   = (key: string) => perms.includes("*") || perms.includes(key);
  const canUpdate = hasPerm("tasks:update");
  const canDelete = hasPerm("tasks:delete");
  const isSelf    = task.assignedTo === session.user.id;
  // Can add progress: assignee always can; others need tasks:progress
  const canProgress = isSelf || hasPerm("tasks:progress");
  const isTerminal  = task.status === "done" || task.status === "cancelled";

  const priorityInfo = PRIORITY_MAP[task.priority] ?? PRIORITY_MAP.medium;
  const statusInfo   = STATUS_MAP[task.status]     ?? STATUS_MAP.todo;

  return (
    <div className="space-y-6">
      <PageHeader
        title={task.title}
        breadcrumbs={[
          { label: "Даалгаврууд", href: "/tasks" },
          { label: task.title },
        ]}
        actions={
          <div className="flex items-center gap-2">
            {canUpdate && !isTerminal && (
              <Link
                href={`/tasks/${id}/edit`}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                <Pencil className="h-4 w-4" />
                Засах
              </Link>
            )}
            <TaskStatusActions
              taskId={id}
              currentStatus={task.status}
              canUpdate={canUpdate}
              canDelete={canDelete}
              isSelf={isSelf}
            />
          </div>
        }
      />

      {/* Meta card */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge variant={statusInfo.variant}   label={statusInfo.label}   dot />
          <StatusBadge variant={priorityInfo.variant} label={priorityInfo.label} />
          {task.dueDate && (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarDays className="h-4 w-4" />
              {new Date(task.dueDate).toLocaleDateString("mn-MN")}
            </span>
          )}
          {task.assigneeName && (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <User className="h-4 w-4" />
              {task.assigneeName}
            </span>
          )}
          {task.planItemTitle && (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Link2 className="h-4 w-4" />
              {task.planItemTitle}
            </span>
          )}
        </div>

        {/* Progress bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Явц</span>
            <span className="font-medium text-foreground">{task.progressPercent}%</span>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${task.progressPercent}%` }}
            />
          </div>
        </div>

        {task.description && (
          <p className="text-sm text-foreground/80 border-t border-border pt-3">{task.description}</p>
        )}
      </div>

      {/* Progress section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Add progress */}
        {canProgress && !isTerminal && (
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Явц бүртгэх</h2>
            <div className="rounded-lg border border-border bg-card p-4">
              <TaskProgressForm
                taskId={id}
                currentPercent={task.progressPercent}
              />
            </div>
          </section>
        )}

        {/* History */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-foreground">Явцын түүх</h2>
          <div className="rounded-lg border border-border bg-card p-4">
            <ProgressHistory rows={progressHistory} />
          </div>
        </section>
      </div>
    </div>
  );
}
