import { Users, CheckCircle2, Clock, Activity } from "lucide-react";
import { MetricCard } from "./MetricCard";
import { EmptyState } from "@/components/shared";
import type { MeetingDetail, MeetingTaskRow } from "@/server/actions/meetings";

const STATUS_LABEL: Record<string, string> = {
  todo: "Хийгдэх",
  in_progress: "Хийгдэж буй",
  review: "Хянагдаж буй",
  done: "Дууссан",
  cancelled: "Цуцлагдсан",
};

const STATUS_TEXT: Record<string, string> = {
  todo: "text-slate-500 dark:text-slate-400",
  in_progress: "text-blue-600 dark:text-blue-400",
  review: "text-amber-600 dark:text-amber-400",
  done: "text-green-600 dark:text-green-400",
  cancelled: "text-red-500",
};

interface Props {
  data: MeetingDetail | null;
}

export function MeetingDashboardView({ data }: Props) {
  if (!data) {
    return (
      <EmptyState
        icon={Users}
        title="Хурал олдсонгүй"
        description="Сонгосон хурал байхгүй эсвэл хандах эрх байхгүй байна."
      />
    );
  }

  const {
    title,
    meetingDate,
    meetingNo,
    taskTotal,
    taskDone,
    taskInProgress,
    avgProgress,
    taskList,
  } = data;

  const completionPct = taskTotal > 0 ? Math.round((taskDone / taskTotal) * 100) : 0;
  const doneTasks = taskList.filter((t) => t.status === "done");
  const activeTasks = taskList.filter(
    (t) => t.status !== "done" && t.status !== "cancelled",
  );
  const cancelledTasks = taskList.filter((t) => t.status === "cancelled");

  return (
    <div className="space-y-6">
      {/* Meeting header */}
      <div>
        <p className="text-lg font-semibold text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground mt-0.5">
          {meetingDate}
          {meetingNo ? ` · ${meetingNo}` : ""}
        </p>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Нийт даалгавар"
          value={taskTotal}
          description="Хурлаас үүссэн нийт"
          icon={<Users className="h-5 w-5" />}
        />
        <MetricCard
          title="Гүйцэтгэсэн"
          value={taskDone}
          description={`${completionPct}% биелэлт`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          highlight={completionPct >= 60}
        />
        <MetricCard
          title="Хийгдэж буй"
          value={taskInProgress}
          description="Явцтай даалгавар"
          icon={<Clock className="h-5 w-5" />}
        />
        <MetricCard
          title="Дундаж явц"
          value={`${avgProgress}%`}
          description="Цуцлагдаагүй даалгаврын дундаж"
          icon={<Activity className="h-5 w-5" />}
          highlight={avgProgress >= 60}
        />
      </div>

      {/* Task lists */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
            Гүйцэтгэсэн ({doneTasks.length})
          </h2>
          <TaskList tasks={doneTasks} emptyLabel="Гүйцэтгэсэн даалгавар байхгүй байна." />
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
            Хийгдэж байгаа / Хийгдэх ({activeTasks.length})
          </h2>
          <TaskList tasks={activeTasks} emptyLabel="Бүх даалгавар гүйцэтгэгдсэн байна." />
        </section>
      </div>

      {cancelledTasks.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
            Цуцлагдсан ({cancelledTasks.length})
          </h2>
          <TaskList tasks={cancelledTasks} emptyLabel="" />
        </section>
      )}
    </div>
  );
}

function TaskList({ tasks, emptyLabel }: { tasks: MeetingTaskRow[]; emptyLabel: string }) {
  if (tasks.length === 0) {
    return <p className="text-sm text-muted-foreground py-2">{emptyLabel}</p>;
  }

  return (
    <ul className="space-y-2">
      {tasks.map((task) => (
        <li
          key={task.id}
          className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
        >
          {/* Assignee avatar / initials */}
          <div className="h-8 w-8 shrink-0 rounded-full bg-muted flex items-center justify-center overflow-hidden">
            {task.assigneeAvatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={task.assigneeAvatar} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="text-xs font-medium text-muted-foreground">
                {task.assigneeName ? task.assigneeName.charAt(0).toUpperCase() : "?"}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground truncate">{task.title}</p>
            <p className="text-xs text-muted-foreground truncate">
              {task.assigneeName ?? "—"}
            </p>
          </div>

          <div className="text-right shrink-0">
            <span className={`text-xs font-medium ${STATUS_TEXT[task.status]}`}>
              {STATUS_LABEL[task.status]}
            </span>
            {task.status !== "done" && task.status !== "cancelled" && (
              <p className="text-xs text-muted-foreground">{task.progressPercent}%</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
