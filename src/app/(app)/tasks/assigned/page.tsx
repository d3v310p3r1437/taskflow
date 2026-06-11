import Link from "next/link";
import { Plus, CalendarClock, ChevronDown } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { StatusBadge } from "@/components/shared";
import { EmptyState } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { guard } from "@/lib/rbac";
import { getAssignedByMe } from "@/server/actions/tasks";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type TaskPriority,
  type TaskStatus,
} from "@/db/schema/tasks";
import type { StatusVariant } from "@/components/shared";
import { BatchList } from "./_components/BatchList";

const PRIORITY_VARIANT: Record<TaskPriority, StatusVariant> = {
  normal:     "neutral",
  urgent:     "warning",
  very_urgent: "danger",
};

export { PRIORITY_VARIANT };

const STATUS_VARIANT: Record<TaskStatus, StatusVariant> = {
  new:        "info",
  in_progress: "purple",
  submitted:  "warning",
  returned:   "danger",
  closed:     "success",
  cancelled:  "neutral",
};

export { STATUS_VARIANT };

export default async function AssignedTasksPage() {
  const batches = await guard(getAssignedByMe());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Өгсөн даалгавар"
        description="Миний өгсөн даалгаврууд (batch-аар бүлэглэсэн)"
        actions={
          <PermissionGate permission="tasks:assign">
            <Link
              href="/tasks/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Даалгавар өгөх
            </Link>
          </PermissionGate>
        }
      />

      {batches.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description="Та одоогоор ямар ч даалгавар өгөөгүй байна."
        />
      ) : (
        <BatchList batches={batches} />
      )}
    </div>
  );
}
