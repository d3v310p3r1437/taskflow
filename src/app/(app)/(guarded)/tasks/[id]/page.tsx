import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getTaskById, getLatestExtensionRequest } from "@/server/actions/tasks";
import { TaskActions } from "./_components/TaskActions";
import { TaskInfoCard } from "./_components/TaskInfoCard";
import { ExtensionRequestCard } from "./_components/ExtensionRequestCard";
import { SubmissionsCard } from "./_components/SubmissionsCard";
import { TaskTimeline } from "./_components/TaskTimeline";
import { pairSubmissions } from "./_components/task-display";

// SP-03 (8.7): the page only loads data and lays out the sections (was 432 lines).
export default async function TaskDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const session = await requireSession();
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const [task, extensionRequest] = await Promise.all([
    getTaskById(id),
    getLatestExtensionRequest(id),
  ]);
  if (!task) notFound();

  const currentUserId = session.user.id;
  const submissions = pairSubmissions(task.actions);

  return (
    <div className="space-y-6">
      <PageHeader
        title={task.title}
        breadcrumbs={[
          from === "unit"
            ? { label: "Нэгжийн даалгавар", href: "/tasks?tab=unit" }
            : currentUserId === task.assignedTo
            ? { label: "Миний даалгавар", href: "/tasks?tab=my" }
            : currentUserId === task.assignedBy
            ? { label: "Өгсөн даалгавар", href: "/tasks?tab=assigned" }
            : { label: "Нэгжийн даалгавар", href: "/tasks?tab=unit" },
          { label: task.title },
        ]}
      />

      <TaskActions task={task} currentUserId={currentUserId} extensionRequest={extensionRequest} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: task info + submissions */}
        <div className="lg:col-span-2 space-y-4">
          <TaskInfoCard task={task} />
          {extensionRequest && <ExtensionRequestCard extensionRequest={extensionRequest} />}
          {submissions.length > 0 && <SubmissionsCard task={task} submissions={submissions} />}
        </div>

        {/* Right: timeline */}
        <TaskTimeline task={task} />
      </div>
    </div>
  );
}
