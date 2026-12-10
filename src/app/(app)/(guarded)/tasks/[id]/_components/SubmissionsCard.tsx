import { Paperclip, RotateCcw } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import { formatDateTime } from "@/lib/utils/format";
import type { TaskDetail } from "@/server/actions/tasks";
import { StarDisplay, type SubmissionEntry } from "./task-display";

/** «Биелэлт» — every submission with its return note; the last one shows review / closed state. */
export function SubmissionsCard({ task, submissions }: { task: TaskDetail; submissions: SubmissionEntry[] }) {
  return (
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
                  — {formatDateTime(entry.submission.createdAt)}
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
                    <RotateCcw className="h-3.5 w-3.5 text-danger-emphasis shrink-0" />
                    <span className="text-xs font-semibold text-danger-emphasis">
                      Буцаалтын тайлбар
                    </span>
                    <span className="text-xs text-muted-foreground ml-auto">
                      {formatDateTime(entry.returnAction.createdAt)}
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
  );
}
