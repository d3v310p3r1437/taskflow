import { guard } from "@/lib/rbac";
import {
  getScheduleOrgUnits,
  getRotatingPositions,
} from "@/server/actions/monthly-schedule";
import { PageHeader } from "@/components/shared";
import { ScheduleReportTabs } from "./_components/ScheduleReportTabs";

export default async function ScheduleReportPage() {
  const [orgUnits, posResult] = await Promise.all([
    guard(getScheduleOrgUnits()),
    guard(getRotatingPositions()),
  ]);
  const rotatingPositions = posResult.ok ? posResult.data : [];
  const now = new Date();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Цагийн нэгтгэл тайлан"
        description="Ажилтан бүрийн нийт болон шөнийн цагийн нэгтгэл."
      />
      <ScheduleReportTabs
        orgUnits={orgUnits}
        rotatingPositions={rotatingPositions}
        initialYear={now.getFullYear()}
        initialMonth={now.getMonth() + 1}
      />
    </div>
  );
}
