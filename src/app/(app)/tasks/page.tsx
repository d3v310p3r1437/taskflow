import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { TasksTable } from "./_components";
import { getTasks } from "@/server/actions/tasks";
import { guard } from "@/lib/rbac";

export default async function TasksPage() {
  const tasks = await guard(getTasks());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Даалгаврууд"
        breadcrumbs={[{ label: "Даалгаврууд" }]}
        actions={
          <PermissionGate permission="tasks:create">
            <Link
              href="/tasks/new"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Шинэ даалгавар
            </Link>
          </PermissionGate>
        }
      />
      <TasksTable data={tasks} />
    </div>
  );
}
