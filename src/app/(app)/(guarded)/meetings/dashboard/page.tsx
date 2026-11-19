import { guard } from "@/lib/rbac";
import { getMeetingDashboard } from "@/server/actions/meetings";
import { PageHeader } from "@/components/shared";
import { MeetingDashFilters } from "./_components/MeetingDashFilters";
import { MeetingMetricCards } from "./_components/MeetingMetricCards";
import { StatusPieChart } from "./_components/StatusPieChart";
import { ScoreDistChart } from "./_components/ScoreDistChart";
import { MonthlyTrendChart } from "./_components/MonthlyTrendChart";
import { TopPerformersTable } from "./_components/TopPerformersTable";
import { ubParts } from "@/lib/utils/tz";

interface PageProps {
  searchParams: Promise<{ startDate?: string; endDate?: string; unitId?: string }>;
}

function pad(n: number) {
  return n.toString().padStart(2, "0");
}

function defaultRange() {
  const { year: y, month } = ubParts(new Date());
  const m = pad(month);
  const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
  return { startDate: `${y}-${m}-01`, endDate: `${y}-${m}-${pad(lastDay)}` };
}

export default async function MeetingDashboardPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const def    = defaultRange();
  const filters = {
    startDate: params.startDate ?? def.startDate,
    endDate:   params.endDate   ?? def.endDate,
    unitId:    params.unitId,
  };

  const data = await guard(getMeetingDashboard(filters));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хурлын тайлан"
        description="Хурал, үүрэг, биелэлт, үнэлгээний нэгдсэн дашбоард."
      />

      <MeetingDashFilters units={data.units} filters={filters} />

      <MeetingMetricCards summary={data.summary} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Төлөвөөр задаргаа</h3>
          <StatusPieChart data={data.statusBreakdown} />
        </div>
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Үнэлгээний тархалт</h3>
          <ScoreDistChart data={data.scoreDistribution} />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Сараар явц</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Хурлын тоо (баар) ба дундаж оноо (шугам, баруун тэнхлэг)
        </p>
        <MonthlyTrendChart data={data.monthlyTrend} />
      </div>

      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Хариуцагчийн гүйцэтгэл</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Дундаж оноо: зөвхөн үнэлэгдсэн үүргүүдийн дундаж. Дор хаяж {data.topPerformersMinEvaluated} үнэлэгдсэн үүрэгтэй хүн л жагсаалтад орно.
        </p>
        <TopPerformersTable performers={data.topPerformers} />
      </div>
    </div>
  );
}
