import Link from "next/link";
import { Baby, Users, ArrowLeft, User, UserRound, UsersRound, Cake, CalendarHeart, FileDown } from "lucide-react";
import { guard } from "@/lib/rbac";
import { PageHeader } from "@/components/shared";
import { getOrgChildrenData, type OrgChildRow } from "@/server/actions/employee-extra";
import { getHrOrgUnitsForFilter } from "@/server/actions/hr-dashboard";
import { ChildrenFilter } from "./_components/ChildrenFilter";
import { ChildrenTable } from "./_components/ChildrenTable";
import { MetricCard } from "../dashboard/_components/MetricCards";
import { ChildrenAgeBarChart, type ChildAgeGroupData } from "./_components/ChildrenAgeBarChart";

interface PageProps {
  searchParams: Promise<{ orgUnitId?: string }>;
}

export default async function HrChildrenPage({ searchParams }: PageProps) {
  const params    = await searchParams;
  const orgUnitId = params.orgUnitId;

  const [rows, units] = await Promise.all([
    guard(getOrgChildrenData(orgUnitId)),
    guard(getHrOrgUnitsForFilter()),
  ]);

  const total   = rows.length;
  const under16 = rows.filter(r => r.isUnder16).length;
  const adult   = total - under16;

  const under16Rows: OrgChildRow[] = rows.filter(r => r.isUnder16);
  const adultRows:   OrgChildRow[] = rows.filter(r => !r.isUnder16);

  // Хүйсийн задаргаа — насанд хүрээгүй / хүрсэн тус бүрээр
  const maleUnder16   = under16Rows.filter(r => r.gender === "male").length;
  const femaleUnder16 = under16Rows.filter(r => r.gender === "female").length;
  const maleAdult     = adultRows.filter(r => r.gender === "male").length;
  const femaleAdult   = adultRows.filter(r => r.gender === "female").length;

  // Excel татах холбоос — одоогийн нэгжийн шүүлтийг дамжуулна.
  const unitQs      = orgUnitId ? `&orgUnitId=${encodeURIComponent(orgUnitId)}` : "";
  const exportMinor = `/api/hr/children/export?type=minor${unitQs}`;
  const exportAdult = `/api/hr/children/export?type=adult${unitQs}`;

  // ── Age groups for under-16 chart (by gender) ────────────────
  const childAgeGroups: ChildAgeGroupData[] = [
    { label: "0–5 нас",   male: 0, female: 0 },
    { label: "6–10 нас",  male: 0, female: 0 },
    { label: "11–15 нас", male: 0, female: 0 },
  ];
  for (const child of under16Rows) {
    const age = child.ageYears;
    if (age === null) continue;
    const idx = age <= 5 ? 0 : age <= 10 ? 1 : 2;
    if (child.gender === "male")   childAgeGroups[idx].male++;
    else if (child.gender === "female") childAgeGroups[idx].female++;
  }

  // ── Interesting stats ─────────────────────────────────────────
  const uniqueEmployees = new Set(rows.map(r => r.employeeId)).size;
  const avgPerEmployee  = uniqueEmployees > 0 ? total / uniqueEmployees : 0;

  const rowsWithAge    = rows.filter(r => r.ageYears !== null);
  const avgAge         = rowsWithAge.length > 0
    ? rowsWithAge.reduce((s, r) => s + r.ageYears!, 0) / rowsWithAge.length
    : 0;

  const under16WithAge = under16Rows.filter(r => r.ageYears !== null);
  const avgAgeUnder16  = under16WithAge.length > 0
    ? under16WithAge.reduce((s, r) => s + r.ageYears!, 0) / under16WithAge.length
    : 0;

  // ── Top employees ─────────────────────────────────────────────
  const totalByEmp = new Map<string, { name: string; count: number }>();
  for (const child of rows) {
    const cur = totalByEmp.get(child.employeeId) ?? { name: child.employeeName, count: 0 };
    cur.count++;
    totalByEmp.set(child.employeeId, cur);
  }
  const topByTotal = [...totalByEmp.values()].sort((a, b) => b.count - a.count).slice(0, 5);

  const under16ByEmp = new Map<string, { name: string; count: number }>();
  for (const child of under16Rows) {
    const cur = under16ByEmp.get(child.employeeId) ?? { name: child.employeeName, count: 0 };
    cur.count++;
    under16ByEmp.set(child.employeeId, cur);
  }
  const topByUnder16 = [...under16ByEmp.values()].sort((a, b) => b.count - a.count).slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/hr/dashboard"
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Дашбоард
        </Link>
      </div>

      <PageHeader
        title="Хүүхдийн бүртгэл"
        description="Ажилчдын хүүхдийн мэдээлэл — насны бүлгээр"
      />

      {/* Main stat cards — MetricCard загвартай ижил */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard
          label="Нийт хүүхэд"
          value={total}
          icon={Baby}
          colorClass="text-blue-500"
          bgClass="bg-blue-500/10"
        />
        <MetricCard
          label="Насанд хүрээгүй"
          sublabel="16-аас доош"
          value={under16}
          icon={Baby}
          colorClass="text-amber-500"
          bgClass="bg-amber-500/10"
        />
        <MetricCard
          label="Насанд хүрсэн"
          sublabel="16 ба дээш"
          value={adult}
          icon={Users}
          colorClass="text-slate-500"
          bgClass="bg-slate-500/10"
        />
      </div>

      {/* Хүйсийн задаргаа — насанд хүрээгүй / хүрсэн тус бүрээр */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard
          label="Эрэгтэй"
          sublabel="Насанд хүрээгүй"
          value={maleUnder16}
          icon={User}
          colorClass="text-sky-500"
          bgClass="bg-sky-500/10"
        />
        <MetricCard
          label="Эмэгтэй"
          sublabel="Насанд хүрээгүй"
          value={femaleUnder16}
          icon={UserRound}
          colorClass="text-rose-500"
          bgClass="bg-rose-500/10"
        />
        <MetricCard
          label="Эрэгтэй"
          sublabel="Насанд хүрсэн"
          value={maleAdult}
          icon={User}
          colorClass="text-blue-500"
          bgClass="bg-blue-500/10"
        />
        <MetricCard
          label="Эмэгтэй"
          sublabel="Насанд хүрсэн"
          value={femaleAdult}
          icon={UserRound}
          colorClass="text-pink-500"
          bgClass="bg-pink-500/10"
        />
      </div>

      {/* Filter */}
      <ChildrenFilter units={units} orgUnitId={orgUnitId} />

      {/* Analytics section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* Насны бүлгийн график — насанд хүрээгүй, хүйсээр */}
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Насанд хүрээгүй хүүхдийн насны бүлэг</h3>
          <p className="mb-4 text-xs text-muted-foreground">16-аас доош хүүхдийг насны бүлгээр, хүйсийн ялгаатайгаар.</p>
          <ChildrenAgeBarChart data={childAgeGroups} />
        </div>

        {/* Хурдан тоо + Топ ажилтнууд */}
        <div className="space-y-4">

          {/* Mini stats — StatCard хэлбэрийн (MetricCard дахин ашиглав) */}
          <div>
            <h3 className="mb-4 text-sm font-semibold text-foreground">Хурдан тоо</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <MetricCard
                label="Дундаж хүүхэд/ажилтан"
                value={avgPerEmployee.toFixed(1)}
                icon={Baby}
                colorClass="text-blue-500"
                bgClass="bg-blue-500/10"
              />
              <MetricCard
                label="Хүүхдийн дундаж нас"
                value={rowsWithAge.length > 0 ? avgAge.toFixed(1) : "—"}
                icon={Cake}
                colorClass="text-violet-500"
                bgClass="bg-violet-500/10"
              />
              <MetricCard
                label="16- дундаж нас"
                sublabel="Насанд хүрээгүй"
                value={under16WithAge.length > 0 ? avgAgeUnder16.toFixed(1) : "—"}
                icon={CalendarHeart}
                colorClass="text-amber-500"
                bgClass="bg-amber-500/10"
              />
              <MetricCard
                label="Хүүхэдтэй ажилтан"
                value={uniqueEmployees}
                icon={UsersRound}
                colorClass="text-emerald-500"
                bgClass="bg-emerald-500/10"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Топ ажилтнуудын жагсаалт */}
      {(topByTotal.length > 0 || topByUnder16.length > 0) && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-4 text-sm font-semibold text-foreground">Хамгийн олон хүүхэдтэй ажилтан (топ 5)</h3>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">

            <div>
              <p className="mb-3 text-xs font-medium text-muted-foreground">Нийт хүүхдээр</p>
              {topByTotal.length === 0 ? (
                <p className="text-xs text-muted-foreground">Бүртгэл байхгүй</p>
              ) : (
                <ol className="space-y-2">
                  {topByTotal.map((emp, i) => (
                    <li key={i} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0 text-xs text-muted-foreground w-4">{i + 1}.</span>
                        <span className="text-sm text-foreground truncate">{emp.name}</span>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-blue-500">{emp.count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div>
              <p className="mb-3 text-xs font-medium text-muted-foreground">Насанд хүрээгүй хүүхдээр</p>
              {topByUnder16.length === 0 ? (
                <p className="text-xs text-muted-foreground">Бүртгэл байхгүй</p>
              ) : (
                <ol className="space-y-2">
                  {topByUnder16.map((emp, i) => (
                    <li key={i} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0 text-xs text-muted-foreground w-4">{i + 1}.</span>
                        <span className="text-sm text-foreground truncate">{emp.name}</span>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-amber-500">{emp.count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

          </div>
        </div>
      )}

      {/* Under 16 table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Baby className="h-4 w-4 text-primary" />
            <h2 className="font-semibold text-foreground">Насанд хүрээгүй хүүхэд</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{under16}</span>
          </div>
          {under16Rows.length > 0 && (
            <a
              href={exportMinor}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <FileDown className="h-4 w-4" />
              Excel татах
            </a>
          )}
        </div>
        {under16Rows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
            Бүртгэл байхгүй
          </div>
        ) : (
          <ChildrenTable rows={under16Rows} />
        )}
      </div>

      {/* 16+ table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            <h2 className="font-semibold text-foreground">Насанд хүрсэн хүүхэд (16+)</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{adult}</span>
          </div>
          {adultRows.length > 0 && (
            <a
              href={exportAdult}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <FileDown className="h-4 w-4" />
              Excel татах
            </a>
          )}
        </div>
        {adultRows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
            Бүртгэл байхгүй
          </div>
        ) : (
          <ChildrenTable rows={adultRows} />
        )}
      </div>
    </div>
  );
}
