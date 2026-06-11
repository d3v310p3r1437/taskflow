import { PageHeader } from "@/components/shared";
import { getMyTasks } from "@/server/actions/tasks";
import { requireSession } from "@/lib/rbac";
import { MyTasksTabs } from "./_components/MyTasksTabs";

export default async function MyTasksPage() {
  await requireSession();
  const taskList = await getMyTasks();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний даалгавар"
        description="Танд өгөгдсөн даалгаврууд"
      />
      <MyTasksTabs tasks={taskList} />
    </div>
  );
}
