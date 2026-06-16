import { guard } from "@/lib/rbac";
import { getAllLeaveBalances, getCalendarOrgUnits } from "@/server/actions/annual-leave";
import { getPublicHolidays } from "@/server/actions/public-holidays";
import { PageHeader } from "@/components/shared";
import { LeaveBalancesClient } from "./_components/LeaveBalancesClient";

export default async function LeaveBalancesPage() {
  const [rows, units, holidays] = await guard(Promise.all([
    getAllLeaveBalances(),
    getCalendarOrgUnits(),
    getPublicHolidays(new Date().getFullYear()),
  ]));
  const orgHolidays = holidays.map((h) => h.holidayDate);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үлдэгдэл хяналт"
        description={`${new Date().getFullYear()} оны ээлжийн амралтын эрх, хэрэглэсэн болон үлдэгдэл`}
        breadcrumbs={[
          { label: "Ээлжийн амралт", href: "/leave" },
          { label: "Үлдэгдэл хяналт" },
        ]}
      />
      <LeaveBalancesClient rows={rows} units={units} orgHolidays={orgHolidays} />
    </div>
  );
}
