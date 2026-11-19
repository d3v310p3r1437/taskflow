import Link from "next/link";
import { Baby, Info } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import { getHrDashboardData, getHrOrgUnitsForFilter } from "@/server/actions/hr-dashboard";
import { HrDashboardFilters } from "./_components/HrDashboardFilters";
import { MetricCards } from "./_components/MetricCards";
import { GenderDonutChart } from "./_components/GenderDonutChart";
import { AgeBarChart } from "./_components/AgeBarChart";
import { UnitHorizontalBarChart } from "./_components/UnitHorizontalBarChart";
import { EducationBarChart } from "./_components/EducationBarChart";
import { LanguageBarChart } from "./_components/LanguageBarChart";
import { CompetencyHorizontalBar } from "./_components/CompetencyHorizontalBar";
import { ServiceDurationBarChart } from "./_components/ServiceDurationBarChart";
import { RetirementAlertCard } from "./_components/RetirementAlertCard";
import { PositionTypeDonutChart } from "./_components/PositionTypeDonutChart";
import { TaskMetricCards } from "./_components/TaskMetricCards";
import { TopPerformersTable } from "./_components/TopPerformersTable";
import { UnitTaskComparisonChart } from "./_components/UnitTaskComparisonChart";
import { LeaveBreakdownCard } from "./_components/LeaveBreakdownCard";
import { DisabilityBreakdownCard } from "./_components/DisabilityBreakdownCard";
import { ubToday, ubYear } from "@/lib/utils/tz";

interface PageProps {
  searchParams: Promise<{
    orgUnitId?: string;
    gender?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
}

function todayStr() {
  return ubToday();
}

function thisYearStart() {
  return `${ubYear()}-01-01`;
}

export default async function HrDashboardPage({ searchParams }: PageProps) {
  const params = await searchParams;

  const filters = {
    orgUnitId: params.orgUnitId,
    gender: params.gender,
    dateFrom: params.dateFrom ?? thisYearStart(),
    dateTo: params.dateTo ?? todayStr(),
  };

  const [data, units] = await Promise.all([
    guard(getHrDashboardData(filters)),
    guard(getHrOrgUnitsForFilter()),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR Дашбоард"
        description="Хүний нөөцийн ерөнхий тойм ба шинжилгээ"
      />

      <HrDashboardFilters units={units} filters={filters} />

      {data.isScopedView && (
        <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-400">
          <Info className="h-4 w-4 shrink-0" />
          Та зөвхөн өөрийн нэгж болон харьяа дэд нэгжийн мэдээлэл харж байна.
        </div>
      )}

      {/* Quick links */}
      <div className="flex flex-wrap gap-3">
        <Link
          href="/hr/children"
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted"
        >
          <Baby className="h-4 w-4 text-primary" />
          Хүүхдийн бүртгэл
        </Link>
      </div>

      <MetricCards data={data} />

      {/* ── Үе 1: Хүйс & Нас ── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Хүйсийн харьцаа</h3>
          <GenderDonutChart data={data.genderBreakdown} />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Насны бүтэц</h3>
          <AgeBarChart data={data.ageGroups} />
        </div>
      </div>

      {/* ── Нэгжийн хуваарилалт (drill-down) ── */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Нэгжийн ажилтан</h3>
        <p className="mb-4 text-xs text-muted-foreground">Баар дарахад тухайн нэгжийн ажилчдын жагсаалт руу шилжинэ.</p>
        <UnitHorizontalBarChart data={data.byUnit} currentOrgUnitId={filters.orgUnitId} />
      </div>

      {/* ── Үе 2: Боловсрол & Гадаад хэл ── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Боловсролын бүтэц</h3>
          <p className="mb-4 text-xs text-muted-foreground">Ажилтан тус бүрийн хамгийн өндөр боловсролын түвшин.</p>
          <EducationBarChart data={data.educationBreakdown} />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Гадаад хэл</h3>
          <p className="mb-4 text-xs text-muted-foreground">Хамгийн түгээмэл 6 хэл (эзэмшигч ажилтны тоо).</p>
          <LanguageBarChart data={data.languageBreakdown} />
        </div>
      </div>

      {/* ── Чадамжийн дундаж оноо ── */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Чадамжийн дундаж оноо</h3>
        <p className="mb-4 text-xs text-muted-foreground">Байгууллагын нийт дундаж (1–4 оноо, үнэлгээгүй ажилтныг тооцохгүй).</p>
        <CompetencyHorizontalBar data={data.competencyAverages} />
      </div>

      {/* ── Ажилласан хугацаа & Албан тушаалын бүтэц ── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Ажилласан хугацааны бүтэц</h3>
          <p className="mb-4 text-xs text-muted-foreground">Нийт туршлага (бүх ажил, давхардсаныг merge хийж тооцно).</p>
          <ServiceDurationBarChart data={data.serviceGroups} />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Албан тушаалын бүтэц</h3>
          <PositionTypeDonutChart data={data.positionTypeBreakdown} />
        </div>
      </div>

      {/* ── Чөлөөтэй ажилтнууд ── */}
      <LeaveBreakdownCard leaveByType={data.leaveByType} activeLeaveList={data.activeLeaveList} />

      {/* ── Хөдөлмөрийн чадвар алдалт (0 бол бүхэлдээ нуугдана) ── */}
      <DisabilityBreakdownCard
        disabilityActiveCount={data.disabilityActiveCount}
        disabilityList={data.disabilityList}
      />

      {/* ── Тэтгэвэрт дөхсөн анхааруулга ── */}
      <RetirementAlertCard data={data.retirementApproaching} />

      {/* ── Гүйцэтгэл (Даалгаврын статистик) ── */}
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-sm font-semibold text-muted-foreground">Гүйцэтгэл</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <TaskMetricCards data={data} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Топ ажилтнууд</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Интервалд 2+ даалгавар хаасан, дундаж одоор үнэлэгдсэн шилдэг 10 ажилтан.
          </p>
          <TopPerformersTable data={data} />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Нэгжийн харьцуулалт</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Нэгж тус бүрийн гүйцэтгэл — хаасан даалгавар, дундаж оноо, хугацаа хэтэрсэн.
          </p>
          <UnitTaskComparisonChart data={data} />
        </div>
      </div>
    </div>
  );
}
