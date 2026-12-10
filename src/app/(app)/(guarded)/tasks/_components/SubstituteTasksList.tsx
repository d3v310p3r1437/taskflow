import Link from "next/link";
import { StatusBadge, EmptyState } from "@/components/shared";
import { TASK_STATUS_LABELS } from "@/db/schema/tasks";
import { formatDate } from "@/lib/utils/format";
import type { SubstituteTaskRow } from "@/server/actions/tasks";
import { STATUS_VARIANT } from "../[id]/_components/task-display";

/** RM-04: open tasks of the people the viewer substitutes today — decisions waiting first. */
export function SubstituteTasksList({ rows }: { rows: SubstituteTaskRow[] }) {
  if (rows.length === 0) {
    return <EmptyState title="Орлож буй даалгавар алга" description="Таны орлож буй хүний нээлттэй даалгавар байхгүй байна." />;
  }
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
            <div className="min-w-0 flex-1">
              <Link href={`/tasks/${r.id}`} className="font-medium text-foreground hover:text-primary hover:underline">
                {r.title}
              </Link>
              <p className="text-xs text-muted-foreground">
                Өгөгч: {r.giverName} (орлон) · Авагч: {r.assigneeName}
                {r.dueDate ? ` · Хугацаа: ${formatDate(r.dueDate)}` : ""}
              </p>
            </div>
            {r.hasPendingExtension && (
              <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-xs font-medium text-warning-emphasis">Сунгалтын хүсэлт</span>
            )}
            <StatusBadge variant={STATUS_VARIANT[r.status]} label={TASK_STATUS_LABELS[r.status]} />
          </li>
        ))}
      </ul>
    </div>
  );
}
