import { CalendarClock, User, Building2, Paperclip, Star } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/db/schema/tasks";
import { formatDateTime } from "@/lib/utils/format";
import type { TaskDetail } from "@/server/actions/tasks";
import { PRIORITY_VARIANT, STATUS_VARIANT, StarDisplay, dueDateColor } from "./task-display";

/** «Өгөгдсөн үүрэг» — status, body, attachment and metadata. */
export function TaskInfoCard({ task }: { task: TaskDetail }) {
  return (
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
            <span>{formatDateTime(task.dueDate)}</span>
          </div>
        )}
        {task.status === "closed" && task.closedAt && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Star className="h-4 w-4 shrink-0" />
            <span>Хаасан: {formatDateTime(task.closedAt)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
