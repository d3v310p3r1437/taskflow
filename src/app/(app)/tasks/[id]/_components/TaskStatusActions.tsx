"use client";

import { useTransition, useState } from "react";
import { changeTaskStatus } from "@/server/actions/tasks";

interface TaskStatusActionsProps {
  taskId: string;
  currentStatus: "todo" | "in_progress" | "review" | "done" | "cancelled";
  canUpdate: boolean;
  canDelete: boolean;
  isSelf: boolean;
}

const TRANSITIONS: Record<string, { value: string; label: string; variant: "default" | "success" | "danger" | "warning" }[]> = {
  todo:        [{ value: "in_progress", label: "Эхлэх", variant: "default" },  { value: "cancelled", label: "Цуцлах", variant: "danger" }],
  in_progress: [{ value: "review",      label: "Хянуулах", variant: "warning" }, { value: "done", label: "Дуусгах", variant: "success" }, { value: "cancelled", label: "Цуцлах", variant: "danger" }],
  review:      [{ value: "in_progress", label: "Буцаах", variant: "default" }, { value: "done", label: "Дуусгах", variant: "success" }, { value: "cancelled", label: "Цуцлах", variant: "danger" }],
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
}: TaskStatusActionsProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const transitions = TRANSITIONS[currentStatus] ?? [];
  if (transitions.length === 0) return null;

  // Filter transitions the user is allowed to trigger
  const allowed = transitions.filter((t) => {
    if (t.value === "cancelled") return canDelete || isSelf;
    return canUpdate;
  });

  if (allowed.length === 0) return null;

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
