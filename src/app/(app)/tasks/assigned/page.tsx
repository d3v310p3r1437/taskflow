import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { guard } from "@/lib/rbac";
import { getAssignedByMe } from "@/server/actions/tasks";
import { AssignedTasksTabs } from "./_components/AssignedTasksTabs";

export default async function AssignedTasksPage() {
  const batches = await guard(getAssignedByMe());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Өгсөн даалгавар"
        description="Миний өгсөн даалгаврууд"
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
        <AssignedTasksTabs batches={batches} />
      )}
    </div>
  );
}
