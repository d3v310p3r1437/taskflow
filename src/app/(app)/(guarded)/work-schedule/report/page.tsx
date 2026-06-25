import { guard } from "@/lib/rbac";
import { getScheduleOrgUnits } from "@/server/actions/monthly-schedule";
import { PageHeader } from "@/components/shared";
import { ScheduleReportClient } from "./_components/ScheduleReportClient";

export default async function ScheduleReportPage() {
  const orgUnits = await guard(getScheduleOrgUnits());
  const now = new Date();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Цагийн нэгтгэл тайлан"
        description="Ажилтан бүрийн нийт болон шөнийн цагийн нэгтгэл."
      />
      <ScheduleReportClient
        orgUnits={orgUnits}
        initialYear={now.getFullYear()}
        initialMonth={now.getMonth() + 1}
      />
    </div>
  );
}
