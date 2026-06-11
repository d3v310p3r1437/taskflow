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
  normal:      "neutral",
  urgent:      "warning",
  very_urgent: "danger",
};

const STATUS_VARIANT: Record<TaskStatus, StatusVariant> = {
  new:         "info",
  in_progress: "purple",
  submitted:   "warning",
  returned:    "danger",
  closed:      "success",
  cancelled:   "neutral",
};

const ACTIVE_STATUSES: TaskStatus[] = ["new", "in_progress", "returned"];

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  }).format(new Date(date));
}

function formatDateShort(date: Date): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(date));
}

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="inline-flex gap-0.5 text-xs">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rating ? "text-yellow-400" : "text-muted-foreground/20"}>★</span>
      ))}
    </span>
  );
}

function BatchStats({ batch }: { batch: AssignedBatch }) {
  const now = Date.now();
  const dueMs = batch.dueDate ? new Date(batch.dueDate).getTime() : null;

  let closedCount = 0;
  let submittedCount = 0;
  let activeCount = 0;
  let overdueCount = 0;
  const stars: number[] = [];

  for (const t of batch.tasks) {
    if (t.status === "closed") {
      closedCount++;
      if (t.starRating !== null) stars.push(t.starRating);
    } else if (t.status === "submitted") {
      submittedCount++;
    } else if (ACTIVE_STATUSES.includes(t.status)) {
      activeCount++;
      if (dueMs !== null && dueMs < now) overdueCount++;
    }
  }

  const avgStar = stars.length > 0
    ? stars.reduce((a, b) => a + b, 0) / stars.length
    : null;

  const hasAny = closedCount > 0 || submittedCount > 0 || overdueCount > 0 || avgStar !== null;
  if (!hasAny) return null;

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
      {closedCount > 0 && (
        <span className="text-emerald-600 dark:text-emerald-400">✓ {closedCount} хаагдсан</span>
      )}
      {submittedCount > 0 && (
        <span className="text-amber-600 dark:text-amber-400">● {submittedCount} хянагдаж буй</span>
      )}
      {overdueCount > 0 && (
        <span className="text-red-600 dark:text-red-400 font-semibold">! {overdueCount} хэтэрсэн</span>
      )}
      {avgStar !== null && (
        <span className="text-amber-500">★ {avgStar.toFixed(1)}</span>
      )}
    </div>
  );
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
          <BatchStats batch={batch} />
        </div>
        <div className="shrink-0">
          <StatusBadge
            variant={PRIORITY_VARIANT[batch.priority]}
            label={TASK_PRIORITY_LABELS[batch.priority]}
          />
        </div>
      </button>

      {/* Expanded: list of assignees */}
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
                {t.status === "closed" && t.closedAt && (
                  <p className="text-xs text-muted-foreground">{formatDateShort(t.closedAt)} хаагдсан</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {t.status === "closed" && t.starRating !== null && (
                  <StarRow rating={t.starRating} />
                )}
                <StatusBadge
                  variant={STATUS_VARIANT[t.status]}
                  label={TASK_STATUS_LABELS[t.status]}
                />
              </div>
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
