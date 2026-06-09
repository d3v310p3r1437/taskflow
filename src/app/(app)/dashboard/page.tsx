import { Users, Building2, LayoutGrid, Briefcase } from "lucide-react";
import { db } from "@/db";
import { users, organizations, orgUnits, positions } from "@/db/schema";
import { eq, and, count } from "drizzle-orm";
import { requireSession } from "@/lib/rbac";
import { MetricCard } from "./_components/MetricCard";

export default async function DashboardPage() {
  const session = await requireSession();
  const orgId = (session.user as { organizationId?: string }).organizationId;

  let employeeCount = 0;
  let unitCount = 0;
  let positionCount = 0;

  if (orgId) {
    const [empRow, unitRow, posRow] = await Promise.all([
      db.select({ c: count() }).from(users).where(and(eq(users.organizationId, orgId), eq(users.isActive, true))),
      db.select({ c: count() }).from(orgUnits).where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true))),
      db.select({ c: count() }).from(positions).where(eq(positions.organizationId, orgId)),
    ]);
    employeeCount = Number(empRow[0]?.c ?? 0);
    unitCount     = Number(unitRow[0]?.c ?? 0);
    positionCount = Number(posRow[0]?.c ?? 0);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Хяналтын самбар</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Байгууллагын ерөнхий дүр зураг
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          title="Идэвхтэй ажилтан"
          value={employeeCount}
          description="Нийт бүртгэлтэй идэвхтэй хэрэглэгч"
          icon={<Users className="h-5 w-5" />}
          highlight
          color="blue"
        />
        <MetricCard
          title="Нэгжийн тоо"
          value={unitCount}
          description="Идэвхтэй байгууллагын нэгжүүд"
          icon={<LayoutGrid className="h-5 w-5" />}
          highlight
          color="teal"
        />
        <MetricCard
          title="Албан тушаал"
          value={positionCount}
          description="Нийт бүртгэлтэй албан тушаал"
          icon={<Briefcase className="h-5 w-5" />}
          highlight
          color="violet"
        />
      </div>
    </div>
  );
}
