import { notFound } from "next/navigation";
import { CalendarClock, User, Building2, Paperclip, Star, RotateCcw, Clock } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getTaskById, getLatestExtensionRequest } from "@/server/actions/tasks";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_ACTION_TYPE,
  type TaskPriority,
  type TaskStatus,
  type TaskActionType,
} from "@/db/schema/tasks";
import type { StatusVariant } from "@/components/shared";
import { TaskActions } from "./_components/TaskActions";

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

const ACTION_LABELS: Record<TaskActionType, string> = {
  created:   "Даалгавар үүсгэгдлээ",
  started:   "Ажил эхлэлээ",
  reopened:  "Дахин нээгдлээ",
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

function StarDisplay({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rating ? "text-yellow-400" : "text-muted-foreground/20"}>
          ★
        </span>
      ))}
    </span>
  );
}

export default async function TaskDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const session = await requireSession();
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const [task, extensionRequest] = await Promise.all([
    getTaskById(id),
    getLatestExtensionRequest(id),
  ]);
  if (!task) notFound();

  const currentUserId = session.user.id;

  // Pair submitted actions with their returned follow-up (if any)
  type ActionRow = (typeof task.actions)[0];
  type SubmissionEntry = {
    index: number;
    submission: ActionRow;
    returnAction: ActionRow | null;
  };

  const submissions: SubmissionEntry[] = [];
  for (const action of task.actions) {
    if (action.actionType === "submitted") {
      submissions.push({ index: submissions.length + 1, submission: action, returnAction: null });
    } else if (action.actionType === "returned" && submissions.length > 0) {
      submissions[submissions.length - 1].returnAction = action;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={task.title}
        breadcrumbs={[
          from === "unit"
            ? { label: "Нэгжийн даалгавар", href: "/tasks/unit" }
            : currentUserId === task.assignedTo
            ? { label: "Миний даалгавар", href: "/tasks/my" }
            : currentUserId === task.assignedBy
            ? { label: "Өгсөн даалгавар", href: "/tasks/assigned" }
            : { label: "Нэгжийн даалгавар", href: "/tasks/unit" },
          { label: task.title },
        ]}
      />

      <TaskActions task={task} currentUserId={currentUserId} extensionRequest={extensionRequest} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: task info + submissions */}
        <div className="lg:col-span-2 space-y-4">

          {/* ── Өгөгдсөн үүрэг ────────────────────────────── */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Өгөгдсөн үүрэг
            </h2>

            {/* Status + priority badges */}
            <div className="flex flex-wrap gap-2 items-center">
              <StatusBadge
                variant={STATUS_VARIANT[task.status]}
                label={TASK_STATUS_LABELS[task.status]}
                dot
              />
              <StatusBadge
                variant={PRIORITY_VARIANT[task.priority]}
                label={TASK_PRIORITY_LABELS[task.priority]}
              />
              {task.status === "closed" && task.starRating !== null && (
                <span className="inline-flex items-center gap-1 text-sm font-medium">
                  <StarDisplay rating={task.starRating} />
                  <span className="text-muted-foreground text-xs ml-0.5">{task.starRating}/5</span>
                </span>
              )}
            </div>

            {/* Task body */}
            <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
              {task.title}
            </p>

            {task.description && (
              <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {task.description}
              </p>
            )}

            {/* Task-level attachment (from creation) */}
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

            {/* Metadata */}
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
              {task.status === "closed" && task.closedAt && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Star className="h-4 w-4 shrink-0" />
                  <span>Хаасан: {formatDate(task.closedAt)}</span>
                </div>
              )}
            </div>
          </div>

          {/* ── Хугацаа сунгалтын хүсэлт ─────────────────── */}
          {extensionRequest && (
            <div className={`rounded-xl border p-5 shadow-sm space-y-3 ${
              extensionRequest.status === "pending"
                ? "border-amber-400/50 bg-amber-50/40 dark:bg-amber-950/20"
                : extensionRequest.status === "approved"
                ? "border-green-400/50 bg-green-50/40 dark:bg-green-950/20"
                : "border-destructive/30 bg-destructive/5"
            }`}>
              <div className="flex items-center gap-2">
                <Clock className={`h-4 w-4 shrink-0 ${
                  extensionRequest.status === "pending"   ? "text-amber-600 dark:text-amber-400" :
                  extensionRequest.status === "approved"  ? "text-green-600 dark:text-green-500"  :
                  "text-destructive"
                }`} />
                <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Хугацаа сунгалтын хүсэлт
                </span>
                <div className="ml-auto">
                  {extensionRequest.status === "pending"  && <StatusBadge variant="warning" label="Хүлээгдэж байна" dot />}
                  {extensionRequest.status === "approved" && <StatusBadge variant="success" label="Зөвшөөрөгдсөн" />}
                  {extensionRequest.status === "rejected" && <StatusBadge variant="danger"  label="Татгалзагдсан" />}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Шинэ хугацаа: </span>
                  <span className="font-medium">{formatDate(extensionRequest.newDueDate)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Гаргасан: </span>
                  <span className="font-medium">{formatDate(extensionRequest.createdAt)}</span>
                </div>
              </div>
              <p className="text-sm text-foreground whitespace-pre-wrap">{extensionRequest.reason}</p>
              {extensionRequest.reviewNote && (
                <p className="text-sm text-muted-foreground italic border-t border-border pt-2">
                  Шийдвэр: {extensionRequest.reviewNote}
                </p>
              )}
            </div>
          )}

          {/* ── Биелэлт ───────────────────────────────────── */}
          {submissions.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-5">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Биелэлт
              </h2>

              <div className="space-y-5">
                {submissions.map((entry, idx) => {
                  const isLast = idx === submissions.length - 1;
                  const isReturned = !!entry.returnAction;
                  const isPendingReview = isLast && !isReturned && task.status === "submitted";
                  const isClosed = isLast && !isReturned && task.status === "closed";

                  return (
                    <div
                      key={entry.submission.id}
                      className="space-y-3 pb-5 border-b border-border last:pb-0 last:border-0"
                    >
                      {/* Submission header */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">
                          Биелэлт #{entry.index}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          — {formatDate(entry.submission.createdAt)}
                        </span>
                        <div className="ml-auto flex items-center gap-2">
                          {isReturned && (
                            <StatusBadge variant="danger" label="Буцаагдсан" />
                          )}
                          {isPendingReview && (
                            <StatusBadge variant="warning" label="Хянагдаж буй" dot />
                          )}
                          {isClosed && task.starRating !== null && (
                            <span className="inline-flex items-center gap-1">
                              <StarDisplay rating={task.starRating} />
                              <span className="text-xs text-muted-foreground">{task.starRating}/5</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Submission text */}
                      {entry.submission.note && (
                        <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                          {entry.submission.note}
                        </p>
                      )}

                      {/* Submission attachment */}
                      {entry.submission.attachmentUrl && (
                        <a
                          href={entry.submission.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                        >
                          <Paperclip className="h-4 w-4" />
                          Хавсралт харах
                        </a>
                      )}

                      {/* Return note (if this submission was returned) */}
                      {entry.returnAction && (
                        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <RotateCcw className="h-3.5 w-3.5 text-destructive shrink-0" />
                            <span className="text-xs font-semibold text-destructive">
                              Буцаалтын тайлбар
                            </span>
                            <span className="text-xs text-muted-foreground ml-auto">
                              {formatDate(entry.returnAction.createdAt)}
                            </span>
                          </div>
                          {entry.returnAction.note && (
                            <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                              {entry.returnAction.note}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: timeline */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Үйлдлийн түүх</h3>
          {task.actions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Үйлдэл байхгүй.</p>
          ) : (
            <div className="relative space-y-3 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-border">
              {task.actions.map((action) => {
                const type = action.actionType as TaskActionType;
                return (
                  <div key={action.id} className="flex gap-3">
                    <div className="relative z-10 mt-1 h-5 w-5 shrink-0 flex items-center justify-center rounded-full border-2 border-border bg-card">
                      <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                    </div>
                    <div className="min-w-0 flex-1 pb-1">
                      <p className="text-xs font-medium text-foreground">
                        {ACTION_LABELS[type] ?? action.actionType}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {action.actorLastName} {action.actorFirstName}
                      </p>

                      {type === "submitted" && (
                        <div className="mt-1.5 space-y-1.5">
                          {action.note && (
                            <p className="text-xs text-foreground whitespace-pre-wrap rounded bg-muted px-2 py-2 leading-relaxed">
                              {action.note}
                            </p>
                          )}
                          {action.attachmentUrl && (
                            <a
                              href={action.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                            >
                              <Paperclip className="h-3 w-3" />
                              Хавсралт харах
                            </a>
                          )}
                        </div>
                      )}

                      {type === "returned" && action.note && (
                        <p className="mt-1.5 text-xs text-foreground whitespace-pre-wrap rounded border border-destructive/30 bg-destructive/5 px-2 py-2 leading-relaxed">
                          {action.note}
                        </p>
                      )}

                      {type === "closed" && (
                        <div className="mt-1.5 space-y-1">
                          {task.starRating !== null && (
                            <div className="flex items-center gap-1.5">
                              <StarDisplay rating={task.starRating} />
                              <span className="text-xs text-muted-foreground">{task.starRating}/5</span>
                            </div>
                          )}
                          {action.note && (
                            <p className="text-xs text-muted-foreground whitespace-pre-wrap rounded bg-muted px-2 py-1.5">
                              {action.note}
                            </p>
                          )}
                        </div>
                      )}

                      {!["submitted", "returned", "closed"].includes(type) && action.note && (
                        <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap rounded bg-muted px-2 py-1.5">
                          {action.note}
                        </p>
                      )}

                      <p className="mt-0.5 text-[10px] text-muted-foreground/60">
                        {formatDate(action.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
