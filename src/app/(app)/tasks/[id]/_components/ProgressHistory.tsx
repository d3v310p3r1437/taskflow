import type { TaskProgressRow } from "@/server/actions/tasks";

interface ProgressHistoryProps {
  rows: TaskProgressRow[];
}

export function ProgressHistory({ rows }: ProgressHistoryProps) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-4 text-center">
        Явцын бүртгэл байхгүй байна.
      </p>
    );
  }

  return (
    <ol className="relative border-l border-border ml-3 space-y-4">
      {rows.map((row) => (
        <li key={row.id} className="ml-4">
          <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-background bg-primary" />

          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              {/* Reporter */}
              <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                {row.reporterAvatar ? (
                  <img
                    src={row.reporterAvatar}
                    alt={row.reporterName ?? ""}
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
                    {(row.reporterName ?? "?")[0]?.toUpperCase()}
                  </span>
                )}
                {row.reporterName ?? "Хэрэглэгч"}
              </div>

              {/* Note */}
              {row.note && (
                <p className="text-sm text-foreground/80">{row.note}</p>
              )}
            </div>

            {/* Progress + date */}
            <div className="flex flex-col items-end gap-0.5 shrink-0">
              <span className="text-sm font-semibold text-primary tabular-nums">
                {row.progressPercent}%
              </span>
              <time className="text-xs text-muted-foreground">
                {new Date(row.reportedAt).toLocaleString("mn-MN", {
                  year: "numeric", month: "2-digit", day: "2-digit",
                  hour: "2-digit", minute: "2-digit",
                })}
              </time>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
