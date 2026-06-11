"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, CalendarClock, Users } from "lucide-react";
import { StatusBadge } from "@/components/shared";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/db/schema/tasks";
import type { AssignedBatch } from "@/server/actions/tasks";
import type { StatusVariant } from "@/components/shared";
import { cn } from "@/lib/utils";

const PRIORITY_VARIANT: Record<TaskPriority, StatusVariant> = {
  normal:     "neutral",
  urgent:     "warning",
  very_urgent: "danger",
};

const STATUS_VARIANT: Record<TaskStatus, StatusVariant> = {
  new:        "info",
  in_progress: "purple",
  submitted:  "warning",
  returned:   "danger",
  closed:     "success",
  cancelled:  "neutral",
};

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  }).format(new Date(date));
}

function BatchRow({ batch }: { batch: AssignedBatch }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Batch header */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-3 p-4 text-left hover:bg-muted/40 transition-colors"
      >
        <span className="mt-0.5 shrink-0 text-muted-foreground">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground truncate">{batch.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {batch.tasks.length} хүн
            </span>
            {batch.dueDate && (
              <span className="flex items-center gap-1">
                <CalendarClock className="h-3.5 w-3.5" />
                {formatDate(batch.dueDate)}
              </span>
            )}
            <span>{formatDate(batch.createdAt)}</span>
          </div>
        </div>
        <div className="shrink-0">
          <StatusBadge
            variant={PRIORITY_VARIANT[batch.priority]}
            label={TASK_PRIORITY_LABELS[batch.priority]}
          />
        </div>
      </button>

      {/* Expanded: list of assignees + status */}
      {open && (
        <div className="border-t border-border divide-y divide-border">
          {batch.tasks.map((t) => (
            <Link
              key={t.taskId}
              href={`/tasks/${t.taskId}`}
              className="flex items-center justify-between gap-3 px-6 py-3 hover:bg-muted/30 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {t.assigneeLastName} {t.assigneeFirstName}
                </p>
                {t.unitName && (
                  <p className="text-xs text-muted-foreground">{t.unitName}</p>
                )}
              </div>
              <StatusBadge
                variant={STATUS_VARIANT[t.status]}
                label={TASK_STATUS_LABELS[t.status]}
              />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function BatchList({ batches }: { batches: AssignedBatch[] }) {
  return (
    <div className="grid gap-3">
      {batches.map((batch) => (
        <BatchRow key={batch.batchId} batch={batch} />
      ))}
    </div>
  );
}
