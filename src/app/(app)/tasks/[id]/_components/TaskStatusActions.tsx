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
  isAssignedBy: boolean;
  allSubTasksDone: boolean;
}

// Transitions per state — "Батлах" specifically for review→done (approval)
const TRANSITIONS: Record<string, { value: string; label: string; variant: "default" | "success" | "danger" | "warning" }[]> = {
  todo:        [{ value: "in_progress", label: "Эхлэх",    variant: "default"  }, { value: "cancelled", label: "Цуцлах",  variant: "danger"  }],
  in_progress: [{ value: "review",      label: "Хянуулах", variant: "warning"  }, { value: "done",      label: "Дуусгах", variant: "success" }, { value: "cancelled", label: "Цуцлах", variant: "danger" }],
  review:      [{ value: "in_progress", label: "Буцаах",   variant: "default"  }, { value: "done",      label: "Батлах",  variant: "success" }, { value: "cancelled", label: "Цуцлах", variant: "danger" }],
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
  isAssignedBy,
  allSubTasksDone,
}: TaskStatusActionsProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError]           = useState<string | null>(null);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectNote, setRejectNote] = useState("");

  const transitions = TRANSITIONS[currentStatus] ?? [];
  const isTerminal  = transitions.length === 0;

  const allowed = transitions.filter((t) => {
    if (t.value === "cancelled") return canDelete || isSelf;
    // Submit for review: assignee or admin/manager
    if (currentStatus === "in_progress" && t.value === "review") return isSelf || canUpdate;
    // Approve (done) or reject (in_progress) from review: only assigner or admin
    if (currentStatus === "review" && (t.value === "done" || t.value === "in_progress")) return isAssignedBy || canUpdate;
    return canUpdate;
  });

  if (isTerminal && !allSubTasksDone) return null;

  function handleTransition(newStatus: string, note?: string) {
    setError(null);
    startTransition(async () => {
      const result = await changeTaskStatus(
        taskId,
        newStatus as "todo" | "in_progress" | "review" | "done" | "cancelled",
        note
      );
      if (!result.ok) setError(result.error);
    });
  }

  function handleRejectSubmit() {
    setShowRejectForm(false);
    handleTransition("in_progress", rejectNote.trim() || undefined);
    setRejectNote("");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {allSubTasksDone && !isTerminal && currentStatus !== "review" && (
        <span className="flex items-center gap-1.5 rounded-md border border-[hsl(142_76%_36%/0.3)] bg-[hsl(142_76%_36%/0.08)] px-3 py-1.5 text-sm text-[hsl(142_76%_28%)] dark:text-[hsl(142_60%_55%)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Бүх дэд үүрэг биелсэн — баталж дуусгах уу?
        </span>
      )}

      {allowed.map((t) => {
        // "Буцаах" from review opens inline reject form
        if (currentStatus === "review" && t.value === "in_progress") {
          return (
            <button
              key={t.value}
              onClick={() => setShowRejectForm((v) => !v)}
              disabled={isPending}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${VARIANT_CLASS[t.variant]}`}
            >
              {t.label}
            </button>
          );
        }
        return (
          <button
            key={t.value}
            onClick={() => handleTransition(t.value)}
            disabled={isPending}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${VARIANT_CLASS[t.variant]}`}
          >
            {t.label}
          </button>
        );
      })}

      {error && (
        <span className="text-sm text-destructive">{error}</span>
      )}

      {/* Inline reject form */}
      {showRejectForm && (
        <div className="w-full mt-1 space-y-2 rounded-lg border border-border bg-card p-3">
          <textarea
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Буцаасан шалтгаан (заавал биш)..."
            rows={2}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={handleRejectSubmit}
              disabled={isPending}
              className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background hover:bg-foreground/80 disabled:opacity-50 transition-colors"
            >
              {isPending ? "Хадгалж байна..." : "Буцаах"}
            </button>
            <button
              onClick={() => { setShowRejectForm(false); setRejectNote(""); }}
              disabled={isPending}
              className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Болих
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
