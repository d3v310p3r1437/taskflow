import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, CalendarDays, User, Link2, GitBranch, Users } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/shared";
import { formatDate } from "@/lib/utils";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { TaskProgressForm, ProgressHistory, TaskStatusActions, SubTasksSection } from "../../tasks/[id]/_components";
import { SubtaskProgressHistory } from "../../tasks/[id]/_components/SubtaskProgressHistory";
import { TaskEvaluationSection } from "../../tasks/[id]/_components/TaskEvaluationSection";
import { DeleteTaskButton } from "../../tasks/[id]/_components/DeleteTaskButton";
import {
  getTaskById,
  getTaskProgress,
  getSubTasks,
  getTaskOrgUsers,
  getTaskEvaluation,
} from "@/server/actions/tasks";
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
  todo:        { variant: "neutral"  as const, label: "Хийгдээгүй" },
  in_progress: { variant: "info"     as const, label: "Хийгдэж байна" },
  review:      { variant: "warning"  as const, label: "Хянагдаж байна" },
  done:        { variant: "success"  as const, label: "Дууссан" },
  cancelled:   { variant: "danger"   as const, label: "Цуцлагдсан" },
};

export default async function MeetingTaskDetailPage({ params }: Props) {
  const { id } = await params;

  const [task, progressHistory, subTasks, orgUsers, evaluation, perms, session] = await Promise.all([
    guard(getTaskById(id)),
    guard(getTaskProgress(id)),
    guard(getSubTasks(id)),
    guard(getTaskOrgUsers()),
    getTaskEvaluation(id),
    getMyPermissions(),
    requireSession(),
  ]);

  if (!task) notFound();

  const hasPerm     = (key: string) => perms.includes("*") || perms.includes(key);
  const canUpdate   = hasPerm("tasks:update");
  const canDelete   = hasPerm("tasks:delete");
  const canCreate   = hasPerm("tasks:create");
  const isGroupParent = task.childCount > 0;
  const isSelf        = !isGroupParent && task.assignedTo === session.user.id;
  const isAssignedBy  = task.assignedBy === session.user.id;
  const canProgress = (isSelf || hasPerm("tasks:progress")) && !isGroupParent;
  const isTerminal  = task.status === "done" || task.status === "cancelled";
  const canEvaluate = hasPerm("tasks:evaluate") && !isSelf;

  const priorityInfo = PRIORITY_MAP[task.priority] ?? PRIORITY_MAP.medium;
  const statusInfo   = STATUS_MAP[task.status]     ?? STATUS_MAP.todo;

  return (
    <div className="space-y-6">
      <PageHeader
        title={task.title}
        breadcrumbs={[
          { label: "Хурлын үүрэг", href: "/meeting-tasks" },
          ...(task.parentTaskTitle && task.parentTaskId
            ? [{ label: task.parentTaskTitle, href: `/meeting-tasks/${task.parentTaskId}` }]
            : []),
          { label: task.title },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <DeleteTaskButton taskId={id} taskTitle={task.title} canDelete={canDelete} returnPath="/meeting-tasks" />
            {canUpdate && !isTerminal && !isGroupParent && (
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
              isAssignedBy={isAssignedBy}
              allSubTasksDone={task.allSubTasksDone}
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
              {formatDate(task.dueDate)}
            </span>
          )}
          {isGroupParent ? (
            <span className="flex items-center gap-1.5 text-sm font-medium text-primary">
              <Users className="h-4 w-4" />
              Бүлгийн үүрэг
            </span>
          ) : task.assigneeName ? (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <User className="h-4 w-4" />
              {task.assigneeName}
            </span>
          ) : null}
          {task.planItemTitle && (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Link2 className="h-4 w-4" />
              {task.planItemTitle}
            </span>
          )}
          {task.parentTaskTitle && task.parentTaskId && (
            <Link
              href={`/meeting-tasks/${task.parentTaskId}`}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors"
            >
              <GitBranch className="h-4 w-4" />
              {task.parentTaskTitle}
            </Link>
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

      {/* Sub-tasks */}
      <div className="rounded-lg border border-border bg-card p-4">
        <SubTasksSection
          parentTaskId={id}
          parentTaskTitle={task.title}
          parentOrgId={task.organizationId}
          subTasks={subTasks}
          orgUsers={orgUsers}
          canCreate={canCreate && !isTerminal}
        />
      </div>

      {/* Evaluation section — meeting tasks only */}
      {(task.awaitingEvaluation || evaluation) && (
        <TaskEvaluationSection
          taskId={id}
          awaitingEvaluation={task.awaitingEvaluation}
          evaluation={evaluation}
          canEvaluate={canEvaluate}
          assigneeName={task.assigneeName}
        />
      )}

      {/* Progress section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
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

        <section className={`space-y-3 ${isGroupParent ? "lg:col-span-2" : ""}`}>
          <h2 className="text-base font-semibold text-foreground">
            {isGroupParent ? "Дэдүүдийн явцын тойм" : "Явцын түүх"}
          </h2>
          <div className="rounded-lg border border-border bg-card p-4">
            {isGroupParent
              ? <SubtaskProgressHistory subTasks={subTasks} />
              : <ProgressHistory rows={progressHistory} />
            }
          </div>
        </section>
      </div>
    </div>
  );
}
