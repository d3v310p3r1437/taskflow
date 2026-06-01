import {
  ClipboardList,
  CheckCircle2,
  ListTodo,
  Users,
} from "lucide-react";
import { getDashboardData } from "@/server/actions/dashboard";
import { guard } from "@/lib/rbac";
import { MetricCard } from "./_components/MetricCard";
import { PlanCompletionList } from "./_components/PlanCompletionList";
import { TaskStatusSummary } from "./_components/TaskStatusSummary";
import { RecentActivity } from "./_components/RecentActivity";

export default async function DashboardPage() {
  const data = await guard(getDashboardData());
  const { metrics, plansWithCompletion, taskStatusCounts, recentActivity, canViewPlans } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Хяналтын самбар</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Байгууллагын гүйцэтгэлийн ерөнхий дүр зураг
        </p>
      </div>

      {/* Metric cards — 4 columns */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canViewPlans && (
          <MetricCard
            title="Идэвхтэй төлөвлөгөө"
            value={metrics.activePlansCount}
            description="Одоогийн үеийн идэвхтэй"
            icon={<ClipboardList className="h-5 w-5" />}
            highlight
          />
        )}
        {canViewPlans && (
          <MetricCard
            title="Дундаж биелэлт"
            value={`${metrics.avgCompletion}%`}
            description="Идэвхтэй төлөвлөгөөнүүдийн дундаж"
            icon={<CheckCircle2 className="h-5 w-5" />}
            highlight={metrics.avgCompletion >= 60}
          />
        )}
        <MetricCard
          title="Нээлттэй даалгавар"
          value={metrics.openTasksCount}
          description="Дуусаагүй, цуцлагдаагүй"
          icon={<ListTodo className="h-5 w-5" />}
        />
        <MetricCard
          title="Ажилтны тоо"
          value={metrics.employeeCount}
          description="Идэвхтэй бүртгэлтэй"
          icon={<Users className="h-5 w-5" />}
        />
      </div>

      {/* Main content — 2 column layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: plans + task status */}
        <div className="space-y-6 lg:col-span-2">
          {canViewPlans && (
            <section>
              <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
                Идэвхтэй төлөвлөгөөний биелэлт
              </h2>
              <PlanCompletionList plans={plansWithCompletion} />
            </section>
          )}

          <section>
            <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
              Даалгаврын статус
            </h2>
            <div className="rounded-xl border border-border bg-card p-4">
              <TaskStatusSummary counts={taskStatusCounts} />
            </div>
          </section>
        </div>

        {/* Right: recent activity */}
        <div className="lg:col-span-1">
          <section>
            <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
              Сүүлийн үйл явдал
            </h2>
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <RecentActivity entries={recentActivity} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
