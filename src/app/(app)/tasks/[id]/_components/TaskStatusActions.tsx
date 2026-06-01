"use client";

import { useTransition, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { changeTaskStatus } from "@/server/actions/tasks";

interface TaskStatusActionsProps {
  taskId: string;
  currentStatus: "todo" | "in_progress" | "review" | "done" | "cancelled";
  canUpdate: boolean;
  canDelete: boolean;
  isSelf: boolean;
  allSubTasksDone: boolean;
}

const TRANSITIONS: Record<string, { value: string; label: string; variant: "default" | "success" | "danger" | "warning" }[]> = {
  todo:        [{ value: "in_progress", label: "Эхлэх",    variant: "default"  }, { value: "cancelled", label: "Цуцлах",    variant: "danger"  }],
  in_progress: [{ value: "review",      label: "Хянуулах", variant: "warning"  }, { value: "done",      label: "Дуусгах",   variant: "success" }, { value: "cancelled", label: "Цуцлах", variant: "danger" }],
  review:      [{ value: "in_progress", label: "Буцаах",   variant: "default"  }, { value: "done",      label: "Дуусгах",   variant: "success" }, { value: "cancelled", label: "Цуцлах", variant: "danger" }],
  done:        [],
  cancelled:   [],
};

const VARIANT_CLASS = {
  default: "border border-border bg-background text-foreground hover:bg-muted",
  success: "bg-[hsl(142_76%_36%)] text-white hover:bg-[hsl(142_76%_30%)]",
  warning: "border border-[hsl(38_95%_50%/0.4)] bg-[hsl(38_95%_92%)] text-[hsl(32_95%_35%)] hover:bg-[hsl(38_95%_85%)] dark:bg-[hsl(38_40%_18%)] dark:text-[hsl(38_80%_60%)]",
  danger:  "border border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20",
};

export function TaskStatusActions({
  taskId,
  currentStatus,
  canUpdate,
  canDelete,
  isSelf,
  allSubTasksDone,
}: TaskStatusActionsProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const transitions = TRANSITIONS[currentStatus] ?? [];
  const isTerminal  = transitions.length === 0;

  const allowed = transitions.filter((t) => {
    if (t.value === "cancelled") return canDelete || isSelf;
    return canUpdate;
  });

  if (isTerminal && !allSubTasksDone) return null;

  function handleTransition(newStatus: string) {
    setError(null);
    startTransition(async () => {
      const result = await changeTaskStatus(
        taskId,
        newStatus as "todo" | "in_progress" | "review" | "done" | "cancelled"
      );
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* All-subtasks-done hint — shown when all non-cancelled children are done */}
      {allSubTasksDone && !isTerminal && (
        <span className="flex items-center gap-1.5 rounded-md border border-[hsl(142_76%_36%/0.3)] bg-[hsl(142_76%_36%/0.08)] px-3 py-1.5 text-sm text-[hsl(142_76%_28%)] dark:text-[hsl(142_60%_55%)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Бүх дэд үүрэг биелсэн — баталж дуусгах уу?
        </span>
      )}

      {allowed.map((t) => (
        <button
          key={t.value}
          onClick={() => handleTransition(t.value)}
          disabled={isPending}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${VARIANT_CLASS[t.variant]}`}
        >
          {t.label}
        </button>
      ))}

      {error && (
        <span className="text-sm text-destructive">{error}</span>
      )}
    </div>
  );
}
