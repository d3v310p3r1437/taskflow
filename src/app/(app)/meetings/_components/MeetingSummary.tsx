import { CheckCircle2, Clock, Circle, XCircle, Star, AlertCircle, HelpCircle } from "lucide-react";
import type { MeetingDetail } from "@/server/actions/meetings";

interface MeetingSummaryProps {
  meeting: Pick<
    MeetingDetail,
    | "taskTotal" | "taskDone" | "taskInProgress" | "taskCancelled" | "avgProgress"
    | "avgEvalScore" | "fullScoreCount" | "incompleteEvalCount" | "noEvalCount"
  >;
}

export function MeetingSummary({ meeting }: MeetingSummaryProps) {
  const {
    taskTotal, taskDone, taskInProgress, taskCancelled, avgProgress,
    avgEvalScore, fullScoreCount, incompleteEvalCount, noEvalCount,
  } = meeting;
  const taskTodo = taskTotal - taskDone - taskInProgress - taskCancelled;

  if (taskTotal === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        Энэ хуралд одоогоор үүрэг байхгүй байна.
      </div>
    );
  }

  const showEvalSection = taskDone > 0 && (avgEvalScore !== null || fullScoreCount > 0 || incompleteEvalCount > 0 || noEvalCount > 0);

  return (
    <div className="rounded-lg border border-border bg-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Үүргийн тойм</h2>
        <span className="text-sm font-medium text-muted-foreground">
          Нийт дундаж явц: <span className="text-foreground">{avgProgress}%</span>
        </span>
      </div>

      {/* Progress bar */}
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all duration-500"
          style={{ width: `${avgProgress}%` }}
        />
      </div>

      {/* Stat chips */}
      <div className="flex flex-wrap gap-3 text-sm">
        <Chip icon={<CheckCircle2 className="h-4 w-4 text-[hsl(142_72%_40%)]" />} label="Дууссан" count={taskDone} total={taskTotal} />
        <Chip icon={<Clock className="h-4 w-4 text-[hsl(214_80%_50%)]" />} label="Хийгдэж байна" count={taskInProgress} total={taskTotal} />
        <Chip icon={<Circle className="h-4 w-4 text-muted-foreground" />} label="Хийгдээгүй" count={taskTodo} total={taskTotal} />
        {taskCancelled > 0 && (
          <Chip icon={<XCircle className="h-4 w-4 text-[hsl(0_72%_50%)]" />} label="Цуцлагдсан" count={taskCancelled} total={taskTotal} />
        )}
      </div>

      {/* Evaluation metrics */}
      {showEvalSection && (
        <div className="border-t border-border pt-3 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Үнэлгээ</h3>
          <div className="flex flex-wrap gap-3 text-sm">
            {avgEvalScore !== null && (
              <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-3 py-1.5">
                <Star className="h-4 w-4 text-amber-500" />
                <span className="font-medium text-foreground">{avgEvalScore}%</span>
                <span className="text-muted-foreground">Дундаж оноо</span>
              </div>
            )}
            <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-3 py-1.5">
              <CheckCircle2 className="h-4 w-4 text-[hsl(142_72%_40%)]" />
              <span className="font-medium text-foreground">{fullScoreCount}</span>
              <span className="text-muted-foreground">Бүрэн оноо</span>
            </div>
            {noEvalCount > 0 && (
              <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-3 py-1.5">
                <HelpCircle className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium text-foreground">{noEvalCount}</span>
                <span className="text-muted-foreground">Үнэлгээгүй</span>
              </div>
            )}
            {incompleteEvalCount > 0 && (
              <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-3 py-1.5">
                <AlertCircle className="h-4 w-4 text-orange-500" />
                <span className="font-medium text-foreground">{incompleteEvalCount}</span>
                <span className="text-muted-foreground">Дутуу үнэлгээ</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({
  icon,
  label,
  count,
  total,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  total: number;
}) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-3 py-1.5">
      {icon}
      <span className="text-foreground font-medium">{count}</span>
      <span className="text-muted-foreground">{label}</span>
      <span className="text-xs text-muted-foreground/60">({Math.round((count / total) * 100)}%)</span>
    </div>
  );
}
