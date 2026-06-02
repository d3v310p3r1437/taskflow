import Link from "next/link";
import { Target } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import type { MyWorkPlanItem } from "@/server/actions/my-work";
import type { StatusVariant } from "@/components/shared/StatusBadge";

const PLAN_ITEM_STATUS_LABEL: Record<MyWorkPlanItem["status"], string> = {
  not_started: "Эхлээгүй",
  in_progress: "Хийгдэж байна",
  done:        "Дууссан",
};

const PLAN_ITEM_STATUS_VARIANT: Record<MyWorkPlanItem["status"], StatusVariant> = {
  not_started: "neutral",
  in_progress: "info",
  done:        "success",
};

function formatDate(dateStr: string): string {
  return new Intl.DateTimeFormat("mn-MN", {
    year:  "numeric",
    month: "2-digit",
    day:   "2-digit",
  }).format(new Date(dateStr + "T00:00:00"));
}

interface Props {
  planItems: MyWorkPlanItem[];
}

export function MyPlanItemsList({ planItems }: Props) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
        Миний зорилт
        <span className="ml-2 font-normal normal-case text-muted-foreground">
          ({planItems.length})
        </span>
      </h2>

      {planItems.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={Target}
            title="Танд одоогоор оногдсон зорилт байхгүй байна"
          />
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {planItems.map((item) => (
            <Link
              key={item.id}
              href={`/plans/${item.planId}`}
              className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {item.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {item.planTitle}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={
                    item.role === "owner"
                      ? "text-xs font-medium text-primary"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {item.role === "owner" ? "Эзэмшигч" : "Хамтрагч"}
                </span>
                <StatusBadge
                  variant={PLAN_ITEM_STATUS_VARIANT[item.status]}
                  label={PLAN_ITEM_STATUS_LABEL[item.status]}
                />
                {item.dueDate && (
                  <span className="text-xs text-muted-foreground">
                    {formatDate(item.dueDate)}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
