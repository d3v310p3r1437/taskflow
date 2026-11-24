import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import { getAssignableUsers } from "@/server/actions/tasks";
import { NewTaskForm } from "./_components/NewTaskForm";

export default async function NewTaskPage() {
  const result = await guard(getAssignableUsers());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Даалгавар өгөх"
        description="Шинэ даалгавар үүсгэж, хэрэглэгчдэд хуваарилах"
        breadcrumbs={[
          { label: "Өгсөн даалгавар", href: "/tasks?tab=assigned" },
          { label: "Шинэ даалгавар" },
        ]}
      />
      <div className="mx-auto max-w-2xl">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <NewTaskForm
            assignableUsers={result.users}
            hasNoUnit={result.scope === "none"}
          />
        </div>
      </div>
    </div>
  );
}
