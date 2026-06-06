import { getMeetingTasks } from "@/server/actions/tasks";
import { PageHeader } from "@/components/shared";
import { MeetingTasksTable } from "./_components/MeetingTasksTable";

export default async function MeetingTasksPage() {
  const data = await getMeetingTasks();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хурлын үүрэг"
        breadcrumbs={[
          { label: "Нүүр", href: "/dashboard" },
          { label: "Хурлын үүрэг" },
        ]}
      />
      <MeetingTasksTable data={data} />
    </div>
  );
}
