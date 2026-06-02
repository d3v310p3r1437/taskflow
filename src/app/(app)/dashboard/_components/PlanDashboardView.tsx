import Link from "next/link";
import { ClipboardList, CheckCircle2, ListTodo, Target } from "lucide-react";
import { MetricCard } from "./MetricCard";
import { TaskStatusSummary } from "./TaskStatusSummary";
import { EmptyState } from "@/components/shared";
import type { PlanDashboardData } from "@/server/actions/dashboard";

const PERIOD_LABEL: Record<string, string> = {
  yearly: "Жилийн",
  quarterly: "Улирлын",
  monthly: "Сарын",
};

const ITEM_STATUS_CONFIG = [
  {
    key: "not_started" as const,
    label: "Эхлээгүй",
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-700 dark:text-slate-300",
  },
  {
    key: "in_progress" as const,
    label: "Хийгдэж буй",
    bg: "bg-blue-50 dark:bg-blue-950/40",
    text: "text-blue-700 dark:text-blue-300",
  },
  {
    key: "done" as const,
    label: "Дууссан",
    bg: "bg-green-50 dark:bg-green-950/40",
    text: "text-green-700 dark:text-green-300",
  },
];

interface Props {
  data: PlanDashboardData | null;
}

export function PlanDashboardView({ data }: Props) {
  if (!data) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Төлөвлөгөө олдсонгүй"
        description="Сонгосон төлөвлөгөө байхгүй эсвэл хандах эрх байхгүй байна."
      />
    );
  }

  const {
    plan,
    officialPct,
    preliminaryPct,
    itemStatusCounts,
    taskStatusCounts,
    openTasksCount,
    totalItemsCount,
  } = data;

  return (
    <div className="space-y-6">
      {/* Plan header */}
      <div className="flex flex-wrap items-baseline gap-2">
        <Link
          href={`/plans/${plan.id}`}
          className="text-lg font-semibold text-foreground hover:text-[var(--accent)] transition-colors"
        >
          {plan.title}
        </Link>
        <span className="text-sm text-muted-foreground">
          · {PERIOD_LABEL[plan.periodType] ?? plan.periodType} {plan.periodYear} он
        </span>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Нийт биелэлт"
          value={`${officialPct}%`}
          description="Баталгаажсан биелэлт"
          icon={<CheckCircle2 className="h-5 w-5" />}
          highlight={officialPct >= 60}
        />
        <MetricCard
          title="Урьдчилсан биелэлт"
          value={`${preliminaryPct}%`}
          description="Илгээсэн + баталгаажсан"
          icon={<CheckCircle2 className="h-5 w-5" />}
          highlight={preliminaryPct >= 60}
        />
        <MetricCard
          title="Зорилтын тоо"
          value={totalItemsCount}
          description="Нийт зорилт, зорилтот үзүүлэлт"
          icon={<Target className="h-5 w-5" />}
        />
        <MetricCard
          title="Нээлттэй даалгавар"
          value={openTasksCount}
          description="Дуусаагүй, цуцлагдаагүй"
          icon={<ListTodo className="h-5 w-5" />}
        />
      </div>

      {/* Item status breakdown */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
          Зорилтын гүйцэтгэлийн явц
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ITEM_STATUS_CONFIG.map(({ key, label, bg, text }) => (
            <div key={key} className={`${bg} rounded-xl px-5 py-4`}>
              <p className={`text-3xl font-semibold tabular-nums ${text}`}>
                {itemStatusCounts[key]}
              </p>
              <p className={`mt-1 text-sm ${text} opacity-80`}>{label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Task status summary */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
          Даалгаврын статус
        </h2>
        <div className="rounded-xl border border-border bg-card p-4">
          <TaskStatusSummary counts={taskStatusCounts} />
        </div>
      </section>
    </div>
  );
}
