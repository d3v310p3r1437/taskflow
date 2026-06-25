import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import { getScheduleOrgUnits } from "@/server/actions/monthly-schedule";
import { MonthlyScheduleClient } from "./_components/MonthlyScheduleClient";

export default async function MonthlySchedulePage() {
  const orgUnitsResult = await guard(getScheduleOrgUnits());

  const now   = new Date();
  const year  = now.getFullYear();
  const month = now.getMonth() + 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Сарын хуваарь"
        description="Ээлжийн ажилтнуудын сарын ажлын хуваарь"
        breadcrumbs={[
          { label: "Нүүр", href: "/dashboard" },
          { label: "Цагийн хуваарь", href: "/work-schedule" },
          { label: "Сарын хуваарь" },
        ]}
      />
      <MonthlyScheduleClient
        orgUnits={orgUnitsResult}
        initialYear={year}
        initialMonth={month}
      />
    </div>
  );
}
