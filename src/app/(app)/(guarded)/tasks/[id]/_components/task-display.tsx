// SP-03 (8.7): shared display bits of the task detail page (server-safe, no client JS).
import type { StatusVariant } from "@/components/shared";
import type { TaskPriority, TaskStatus, TaskActionType } from "@/db/schema/tasks";
import type { TaskDetail } from "@/server/actions/tasks";

export type TaskActionRow = TaskDetail["actions"][number];

export const PRIORITY_VARIANT: Record<TaskPriority, StatusVariant> = {
  normal:      "neutral",
  urgent:      "warning",
  very_urgent: "danger",
};

export const STATUS_VARIANT: Record<TaskStatus, StatusVariant> = {
  new:         "info",
  in_progress: "purple",
  submitted:   "warning",
  returned:    "danger",
  closed:      "success",
  cancelled:   "neutral",
};

export const ACTION_LABELS: Record<TaskActionType, string> = {
  created:   "Даалгавар үүсгэгдлээ",
  started:   "Ажил эхлэлээ",
  reopened:  "Дахин нээгдлээ",
  submitted: "Биелэлт илгээгдлээ",
  returned:  "Буцаагдлаа",
  closed:    "Хаагдлаа",
  cancelled: "Цуцлагдлаа",
  comment:   "Тайлбар",
  reassigned: "Авагч солигдлоо",
};

export function dueDateColor(date: Date): string {
  const diff = new Date(date).getTime() - Date.now();
  const twoDays = 2 * 24 * 60 * 60 * 1000;
  if (diff < 0) return "text-danger font-semibold";
  if (diff <= twoDays) return "text-warning";
  return "text-muted-foreground";
}

export function StarDisplay({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rating ? "text-star" : "text-muted-foreground/20"}>
          ★
        </span>
      ))}
    </span>
  );
}

export type SubmissionEntry = {
  index: number;
  submission: TaskActionRow;
  returnAction: TaskActionRow | null;
};

/** Pairs each "submitted" action with the "returned" action that followed it (if any). */
export function pairSubmissions(actions: TaskActionRow[]): SubmissionEntry[] {
  const submissions: SubmissionEntry[] = [];
  for (const action of actions) {
    if (action.actionType === "submitted") {
      submissions.push({ index: submissions.length + 1, submission: action, returnAction: null });
    } else if (action.actionType === "returned" && submissions.length > 0) {
      submissions[submissions.length - 1].returnAction = action;
    }
  }
  return submissions;
}
