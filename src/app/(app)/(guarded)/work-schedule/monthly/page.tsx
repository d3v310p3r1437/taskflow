import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import {
  getScheduleOrgUnits,
  getRotatingPositions,
} from "@/server/actions/monthly-schedule";
import { MonthlyScheduleClient } from "./_components/MonthlyScheduleClient";

export default async function MonthlySchedulePage() {
  const [orgUnits, posResult] = await Promise.all([
    guard(getScheduleOrgUnits()),
    guard(getRotatingPositions()),
  ]);
  const rotatingPositions = posResult.ok ? posResult.data : [];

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
        orgUnits={orgUnits}
        rotatingPositions={rotatingPositions}
        initialYear={year}
        initialMonth={month}
      />
    </div>
  );
}
