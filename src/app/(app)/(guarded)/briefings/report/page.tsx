import { guard } from "@/lib/rbac";
import { ubToday, isValidDateStr } from "@/lib/utils/tz";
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

/** This month in Ulaanbaatar. */
function defaultRange() {
  const today = ubToday();
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    startDate: `${y}-${pad(m)}-01`,
    endDate:   `${y}-${pad(m)}-${pad(lastDay)}`,
  };
}

/** BRIEF-001: a hand-edited URL must not 500 — invalid ranges fall back to this month with a notice. */
function rangeProblem(startDate: string, endDate: string): string | null {
  if (!isValidDateStr(startDate) || !isValidDateStr(endDate)) return "Огноо буруу байна.";
  if (endDate < startDate) return "Дуусах огноо эхлэх огнооноос өмнө байна.";
  const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000;
  if (days > 90) return "Огнооны хязгаар 90 хоногоос ихгүй байна.";
  return null;
}

export default async function BriefingReportPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const def    = defaultRange();

  const requested = {
    startDate: params.startDate ?? def.startDate,
    endDate:   params.endDate   ?? def.endDate,
  };
  const problem = rangeProblem(requested.startDate, requested.endDate);
  const unitOk = !params.unitId || /^[0-9a-f-]{36}$/i.test(params.unitId);
  const filters = {
    ...(problem ? def : requested),
    unitId: unitOk ? params.unitId : undefined,
  };

  const data = await guard(getBriefingReport(filters));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Танилцсан тайлан"
        description="Өдрийн хувь ба ажилтан × өдрийн матриц. Нийт = тайлан татах үеийн идэвхтэй ажилтан."
      />

      {(problem || !unitOk) && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200">
          {problem ?? "Нэгжийн шүүлт буруу байна."} Энэ сарын тайланг харууллаа.
        </p>
      )}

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
