import { EmptyState, Pager } from "@/components/shared";
import { BatchList } from "./BatchList";
import type { AssignedBatch, AssignedCounts, TaskListPage } from "@/server/actions/tasks";
import { ASSIGNED_TASK_VIEWS, tasksHref, type AssignedTaskView } from "@/lib/tasks/list-params";
import { TaskViewTabs } from "./TaskViewTabs";
import { TaskListFilters } from "./TaskListFilters";

const TABS: { id: AssignedTaskView; label: string }[] = [
  { id: "active", label: "Идэвхтэй"  },
  { id: "review", label: "Хянах"     },
  { id: "closed", label: "Хаагдсан"  },
];

interface Props {
  data: TaskListPage<AssignedBatch, AssignedCounts, AssignedTaskView>;
}

/** «Өгсөн даалгавар» — batches, server-paged by batch (RM-17). */
export function AssignedTasksTabs({ data }: Props) {
  const { rows, counts, filter, page, totalPages, total } = data;
  const state = { tab: "assigned", view: filter.view, defaultView: ASSIGNED_TASK_VIEWS[0], q: filter.q, priority: filter.priority, overdue: filter.overdue };
  const filtered = Boolean(filter.q || filter.priority || filter.overdue);

  if (counts.active + counts.review + counts.closed === 0 && rows.length === 0) {
    return <EmptyState title="Даалгавар байхгүй" description="Та одоогоор ямар ч даалгавар өгөөгүй байна." />;
  }

  return (
    <div className="space-y-4">
      <TaskViewTabs
        label="Даалгаврын төлөв"
        active={filter.view}
        tabs={TABS.map((t) => ({
          key: t.id,
          label: t.label,
          count: counts[t.id],
          tone: t.id === "review" ? "warning" : "muted",
          href: tasksHref({ ...state, view: t.id, overdue: false, page: 1 }),
        }))}
      />

      <TaskListFilters q={filter.q} priority={filter.priority} overdue={filter.overdue} showOverdue={filter.view === "active"} />

      {rows.length === 0 ? (
        <EmptyState
          title="Даалгавар байхгүй"
          description={
            filtered
              ? "Шүүлтэнд тохирох батч байхгүй байна."
              : `${TABS.find((t) => t.id === filter.view)?.label} даалгавар байхгүй байна.`
          }
        />
      ) : (
        <>
          {filtered && <p className="text-xs text-muted-foreground">{total} батч олдлоо</p>}
          <BatchList batches={rows} />
          <Pager page={page} totalPages={totalPages} hrefFor={(p) => tasksHref({ ...state, page: p })} />
        </>
      )}
    </div>
  );
}
