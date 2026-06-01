import type { TaskStatusCounts } from "@/server/actions/dashboard";

const STATUS_CONFIG: {
  key: keyof TaskStatusCounts;
  label: string;
  bg: string;
  text: string;
  dot: string;
}[] = [
  {
    key: "todo",
    label: "Хийгдэх",
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-700 dark:text-slate-300",
    dot: "bg-slate-400",
  },
  {
    key: "in_progress",
    label: "Хийгдэж буй",
    bg: "bg-blue-50 dark:bg-blue-950/40",
    text: "text-blue-700 dark:text-blue-300",
    dot: "bg-blue-500",
  },
  {
    key: "review",
    label: "Хянагдаж буй",
    bg: "bg-amber-50 dark:bg-amber-950/40",
    text: "text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  {
    key: "done",
    label: "Дууссан",
    bg: "bg-green-50 dark:bg-green-950/40",
    text: "text-green-700 dark:text-green-300",
    dot: "bg-green-500",
  },
  {
    key: "cancelled",
    label: "Цуцлагдсан",
    bg: "bg-red-50 dark:bg-red-950/40",
    text: "text-red-700 dark:text-red-300",
    dot: "bg-red-400",
  },
];

interface Props {
  counts: TaskStatusCounts;
}

export function TaskStatusSummary({ counts }: Props) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-3">
      {/* Stacked bar */}
      {total > 0 && (
        <div className="flex h-3 w-full overflow-hidden rounded-full gap-0.5">
          {STATUS_CONFIG.map(({ key, dot }) => {
            const pct = (counts[key] / total) * 100;
            if (pct === 0) return null;
            return (
              <div
                key={key}
                className={`${dot} h-full transition-all duration-500`}
                style={{ width: `${pct}%` }}
                title={`${counts[key]}`}
              />
            );
          })}
        </div>
      )}

      {/* Status grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {STATUS_CONFIG.map(({ key, label, bg, text, dot }) => (
          <div
            key={key}
            className={`${bg} rounded-lg px-3 py-2.5 flex items-center gap-2`}
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
            <div className="min-w-0">
              <p className={`text-lg font-semibold tabular-nums ${text}`}>
                {counts[key]}
              </p>
              <p className={`text-xs truncate ${text} opacity-80`}>{label}</p>
            </div>
          </div>
        ))}
      </div>

      {total === 0 && (
        <p className="text-sm text-muted-foreground text-center py-2">
          Даалгавар байхгүй байна.
        </p>
      )}
    </div>
  );
}
