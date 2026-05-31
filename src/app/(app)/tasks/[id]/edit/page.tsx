import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { TaskForm } from "../../_components";
import {
  getTaskById,
  getTaskOrgUsers,
  getTaskOrgUnits,
  getTaskPlanItems,
} from "@/server/actions/tasks";
import { guard } from "@/lib/rbac";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditTaskPage({ params }: Props) {
  const { id } = await params;

  const [task, orgUsers, orgUnits, planItems] = await Promise.all([
    guard(getTaskById(id)),
    guard(getTaskOrgUsers()),
    guard(getTaskOrgUnits()),
    guard(getTaskPlanItems()),
  ]);

  if (!task) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Даалгавар засах"
        breadcrumbs={[
          { label: "Даалгаврууд", href: "/tasks" },
          { label: task.title, href: `/tasks/${id}` },
          { label: "Засах" },
        ]}
      />
      <TaskForm
        task={task}
        orgUsers={orgUsers}
        orgUnits={orgUnits}
        planItems={planItems}
      />
    </div>
  );
}
