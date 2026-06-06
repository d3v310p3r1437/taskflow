import Link from "next/link";
import { formatDateTime } from "@/lib/utils";
import { StatusBadge } from "@/components/shared";
import type { SubTaskRow } from "@/server/actions/tasks";

const STATUS_MAP: Record<string, { variant: "neutral" | "info" | "warning" | "success" | "danger"; label: string }> = {
  todo:        { variant: "neutral", label: "Хийгдээгүй" },
  in_progress: { variant: "info",    label: "Хийгдэж байна" },
  review:      { variant: "warning", label: "Хянагдаж байна" },
  done:        { variant: "success", label: "Дууссан" },
  cancelled:   { variant: "danger",  label: "Цуцлагдсан" },
};

interface Props {
  subTasks: SubTaskRow[];
}

export function SubtaskProgressHistory({ subTasks }: Props) {
  if (subTasks.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-4 text-center">
        Дэд үүрэг байхгүй байна.
      </p>
    );
  }

  return (
    <ol className="space-y-3">
      {subTasks.map((sub) => {
        const sm = STATUS_MAP[sub.status] ?? STATUS_MAP.todo;
        return (
          <li
            key={sub.id}
            className="rounded-lg border border-border bg-muted/20 p-3 space-y-2"
          >
            {/* Header: assignee + status + progress */}
            <div className="flex items-center gap-2 flex-wrap">
              {sub.assigneeAvatar ? (
                <img
                  src={sub.assigneeAvatar}
                  alt={sub.assigneeName ?? ""}
                  className="h-5 w-5 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground shrink-0">
                  {(sub.assigneeName ?? "?")[0]?.toUpperCase()}
                </span>
              )}
              <Link
                href={`/tasks/${sub.id}`}
                className="text-sm font-medium text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
              >
                {sub.assigneeName ?? "—"}
              </Link>
              <StatusBadge variant={sm.variant} label={sm.label} dot />
              <div className="flex items-center gap-1.5 ml-auto shrink-0">
                <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${sub.progressPercent}%` }}
                  />
                </div>
                <span className="text-xs font-semibold text-primary tabular-nums w-8 text-right">
                  {sub.progressPercent}%
                </span>
              </div>
            </div>

            {/* Last progress note */}
            {sub.lastProgressNote || sub.lastProgressAt ? (
              <div className="pl-7 space-y-0.5">
                {sub.lastProgressNote && (
                  <p className="text-sm text-foreground/80">{sub.lastProgressNote}</p>
                )}
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {sub.lastProgressReporterName && (
                    <span>{sub.lastProgressReporterName}</span>
                  )}
                  {sub.lastProgressAt && (
                    <>
                      {sub.lastProgressReporterName && <span>·</span>}
                      <time>{formatDateTime(sub.lastProgressAt)}</time>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <p className="pl-7 text-xs text-muted-foreground">Явц бүртгэгдээгүй</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
