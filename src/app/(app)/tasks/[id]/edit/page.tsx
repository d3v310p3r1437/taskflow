import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { TaskForm } from "../../_components";
import {
  getTaskById,
  getTaskOrgUsers,
  getTaskOrgUnits,
  getTaskPlanItems,
  getTaskParentOptions,
} from "@/server/actions/tasks";
import { guard } from "@/lib/rbac";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditTaskPage({ params }: Props) {
  const { id } = await params;

  const [task, orgUsers, orgUnits, planItems, parentTasks] = await Promise.all([
    guard(getTaskById(id)),
    guard(getTaskOrgUsers()),
    guard(getTaskOrgUnits()),
    guard(getTaskPlanItems()),
    guard(getTaskParentOptions(id)), // exclude self to prevent self-parenting
  ]);

  if (!task) notFound();
  // Group parent tasks (assignedTo=null) are not editable via the standard form
  if (!task.assignedTo) notFound();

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
        parentTasks={parentTasks}
      />
    </div>
  );
}
