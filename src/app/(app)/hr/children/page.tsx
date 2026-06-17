import Link from "next/link";
import { Baby, Users, ArrowLeft } from "lucide-react";
import { guard } from "@/lib/rbac";
import { PageHeader } from "@/components/shared";
import { getOrgChildrenData, type OrgChildRow } from "@/server/actions/employee-extra";
import { getHrOrgUnitsForFilter } from "@/server/actions/hr-dashboard";
import { ChildrenFilter } from "./_components/ChildrenFilter";
import { ChildrenTable } from "./_components/ChildrenTable";

interface PageProps {
  searchParams: Promise<{ orgUnitId?: string }>;
}

function StatCard({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-5 py-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-foreground">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export default async function HrChildrenPage({ searchParams }: PageProps) {
  const params   = await searchParams;
  const orgUnitId = params.orgUnitId;

  const [rows, units] = await Promise.all([
    guard(getOrgChildrenData(orgUnitId)),
    guard(getHrOrgUnitsForFilter()),
  ]);

  const total    = rows.length;
  const under16  = rows.filter(r => r.isUnder16).length;
  const adult    = total - under16;
  const male     = rows.filter(r => r.gender === "male").length;
  const female   = rows.filter(r => r.gender === "female").length;

  const under16Rows: OrgChildRow[] = rows.filter(r => r.isUnder16);
  const adultRows:   OrgChildRow[] = rows.filter(r => !r.isUnder16);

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

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <StatCard label="Нийт хүүхэд"         value={total}   />
        <StatCard label="16-аас доош"          value={under16} />
        <StatCard label="16 ба түүнээс дээш"   value={adult}   />
        <StatCard label="Эрэгтэй"              value={male}    />
        <StatCard label="Эмэгтэй"              value={female}  />
      </div>

      {/* Filter */}
      <ChildrenFilter units={units} orgUnitId={orgUnitId} />

      {/* Under 16 */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Baby className="h-4 w-4 text-primary" />
          <h2 className="font-semibold text-foreground">Насанд хүрээгүй хүүхэд</h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{under16}</span>
        </div>
        {under16Rows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
            Бүртгэл байхгүй
          </div>
        ) : (
          <ChildrenTable rows={under16Rows} />
        )}
      </div>

      {/* 16+ */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <h2 className="font-semibold text-foreground">Насанд хүрсэн хүүхэд (16+)</h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{adult}</span>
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
