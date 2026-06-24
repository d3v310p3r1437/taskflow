import { guard } from "@/lib/rbac";
import { getBriefingReport } from "@/server/actions/daily-briefing";
import { PageHeader } from "@/components/shared";
import { BriefingFilters } from "./_components/BriefingFilters";
import { BriefingSummaryCards } from "./_components/BriefingSummaryCards";
import { DailyRateChart } from "./_components/DailyRateChart";
import { EmployeeMatrixTable } from "./_components/EmployeeMatrixTable";

interface PageProps {
  searchParams: Promise<{
    startDate?: string;
    endDate?: string;
    unitId?: string;
  }>;
}

function pad(n: number) {
  return n.toString().padStart(2, "0");
}

function defaultRange() {
  const t = new Date();
  const y = t.getFullYear();
  const m = pad(t.getMonth() + 1);
  const lastDay = new Date(y, t.getMonth() + 1, 0).getDate();
  return {
    startDate: `${y}-${m}-01`,
    endDate:   `${y}-${m}-${pad(lastDay)}`,
  };
}

export default async function BriefingReportPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const def    = defaultRange();

  const filters = {
    startDate: params.startDate ?? def.startDate,
    endDate:   params.endDate   ?? def.endDate,
    unitId:    params.unitId,
  };

  const data = await guard(getBriefingReport(filters));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Танилцсан тайлан"
        description="Өдрийн хувь ба ажилтан × өдрийн матриц. Нийт = тайлан татах үеийн идэвхтэй ажилтан."
      />

      <BriefingFilters units={data.units} filters={filters} scope={data.scope} />

      <BriefingSummaryCards summary={data.summary} />

      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Өдрийн танилцсан хувь</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Өнгийн утга: ногоон ≥ 80%, шар ≥ 50%, улаан &lt; 50%
        </p>
        <DailyRateChart data={data.dailyStats} />
      </div>

      <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="mb-4 px-2">
          <h3 className="text-sm font-semibold text-foreground">Ажилтан × Өдрийн матриц</h3>
          {data.employees.length > 200 && (
            <p className="mt-1 text-xs text-amber-600">
              {data.employees.length} ажилтан — хүснэгт том байна. Нэгжээр шүүлтүүр ашиглана уу.
            </p>
          )}
        </div>
        <EmployeeMatrixTable employees={data.employees} dates={data.dates} />
      </div>
    </div>
  );
}
