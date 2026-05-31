import { PageHeader } from "@/components/shared";
import { TaskForm } from "../_components";
import { getTaskOrgUsers, getTaskOrgUnits, getTaskPlanItems } from "@/server/actions/tasks";
import { guard } from "@/lib/rbac";

export default async function NewTaskPage() {
  const [orgUsers, orgUnits, planItems] = await Promise.all([
    guard(getTaskOrgUsers()),
    guard(getTaskOrgUnits()),
    guard(getTaskPlanItems()),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ даалгавар"
        breadcrumbs={[
          { label: "Даалгаврууд", href: "/tasks" },
          { label: "Шинэ даалгавар" },
        ]}
      />
      <TaskForm orgUsers={orgUsers} orgUnits={orgUnits} planItems={planItems} />
    </div>
  );
}
