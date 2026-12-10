import { Paperclip } from "lucide-react";
import { onBehalfLabel } from "@/lib/delegation/rules";
import type { TaskActionType } from "@/db/schema/tasks";
import { formatDateTime } from "@/lib/utils/format";
import type { TaskDetail } from "@/server/actions/tasks";
import { ACTION_LABELS, StarDisplay } from "./task-display";

/** «Үйлдлийн түүх» — every action in order. */
export function TaskTimeline({ task }: { task: TaskDetail }) {
  return (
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
                    {onBehalfLabel(`${action.actorLastName} ${action.actorFirstName}`, action.onBehalfOfName)}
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

                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    {formatDateTime(action.createdAt)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
