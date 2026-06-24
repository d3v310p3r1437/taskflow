import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getUnitTasks } from "@/server/actions/tasks";
import { UnitTasksTabs } from "./_components/UnitTasksTabs";

export default async function UnitTasksPage() {
  let tasks: import("@/server/actions/tasks").UnitTask[];
  let isWide: boolean;
  try {
    ({ tasks, isWide } = await getUnitTasks());
  } catch {
    redirect("/forbidden");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Нэгжийн даалгавар"
        description="Өөрийн нэгж болон доод нэгжүүдэд оноогдсон бүх даалгавар"
      />
      <UnitTasksTabs tasks={tasks} isWide={isWide} />
    </div>
  );
}
