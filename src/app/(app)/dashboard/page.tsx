import { ClipboardList, CheckCircle2, ListTodo, Users } from "lucide-react";
import {
  getDashboardData,
  getDashboardFilterOptions,
  getDashboardPlanData,
  getDashboardMeetingData,
} from "@/server/actions/dashboard";
import { guard } from "@/lib/rbac";
import { MetricCard } from "./_components/MetricCard";
import { PlanCompletionList } from "./_components/PlanCompletionList";
import { TaskStatusSummary } from "./_components/TaskStatusSummary";
import { RecentActivity } from "./_components/RecentActivity";
import { DashboardFilterBar } from "./_components/DashboardFilterBar";
import { PlanDashboardView } from "./_components/PlanDashboardView";
import { MeetingDashboardView } from "./_components/MeetingDashboardView";

interface Props {
  searchParams: Promise<{ planId?: string; meetingId?: string }>;
}

export default async function DashboardPage({ searchParams }: Props) {
  const { planId, meetingId } = await searchParams;

  const [filterOptions, allData, planData, meetingData] = await Promise.all([
    guard(getDashboardFilterOptions()),
    !planId && !meetingId ? guard(getDashboardData()) : Promise.resolve(null),
    planId ? getDashboardPlanData(planId) : Promise.resolve(null),
    meetingId ? getDashboardMeetingData(meetingId) : Promise.resolve(null),
  ]);

  const { canViewPlans, canViewMeetings } = filterOptions;
  const showFilterBar = canViewPlans || canViewMeetings;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Хяналтын самбар</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Байгууллагын гүйцэтгэлийн ерөнхий дүр зураг
        </p>
      </div>

      {/* Filter bar — only when user has at least one filter permission */}
      {showFilterBar && (
        <DashboardFilterBar
          plans={filterOptions.plans}
          meetings={filterOptions.meetings}
          canViewPlans={canViewPlans}
          canViewMeetings={canViewMeetings}
          currentPlanId={planId}
          currentMeetingId={meetingId}
        />
      )}

      {/* ── All view (default) ── */}
      {!planId && !meetingId && allData && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {canViewPlans && (
              <MetricCard
                title="Идэвхтэй төлөвлөгөө"
                value={allData.metrics.activePlansCount}
                description="Одоогийн үеийн идэвхтэй"
                icon={<ClipboardList className="h-5 w-5" />}
                highlight
              />
            )}
            {canViewPlans && (
              <MetricCard
                title="Дундаж биелэлт"
                value={`${allData.metrics.avgCompletion}%`}
                description="Идэвхтэй төлөвлөгөөнүүдийн дундаж"
                icon={<CheckCircle2 className="h-5 w-5" />}
                highlight={allData.metrics.avgCompletion >= 60}
              />
            )}
            <MetricCard
              title="Нээлттэй даалгавар"
              value={allData.metrics.openTasksCount}
              description="Дуусаагүй, цуцлагдаагүй"
              icon={<ListTodo className="h-5 w-5" />}
            />
            <MetricCard
              title="Ажилтны тоо"
              value={allData.metrics.employeeCount}
              description="Идэвхтэй бүртгэлтэй"
              icon={<Users className="h-5 w-5" />}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {canViewPlans && (
                <section>
                  <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
                    Идэвхтэй төлөвлөгөөний биелэлт
                  </h2>
                  <PlanCompletionList plans={allData.plansWithCompletion} />
                </section>
              )}
              <section>
                <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
                  Даалгаврын статус
                </h2>
                <div className="rounded-xl border border-border bg-card p-4">
                  <TaskStatusSummary counts={allData.taskStatusCounts} />
                </div>
              </section>
            </div>
            <div className="lg:col-span-1">
              <section>
                <h2 className="mb-3 text-sm font-semibold text-foreground uppercase tracking-wide">
                  Сүүлийн үйл явдал
                </h2>
                <div className="rounded-xl border border-border bg-card px-4 py-3">
                  <RecentActivity entries={allData.recentActivity} />
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {/* ── Plan-filtered view ── */}
      {planId && <PlanDashboardView data={planData} />}

      {/* ── Meeting-filtered view ── */}
      {meetingId && <MeetingDashboardView data={meetingData} />}
    </div>
  );
}
