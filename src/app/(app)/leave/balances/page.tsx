import { guard } from "@/lib/rbac";
import { getAllLeaveBalances, getCalendarOrgUnits } from "@/server/actions/annual-leave";
import { PageHeader } from "@/components/shared";
import { LeaveBalancesClient } from "./_components/LeaveBalancesClient";

export default async function LeaveBalancesPage() {
  const [rows, units] = await guard(Promise.all([
    getAllLeaveBalances(),
    getCalendarOrgUnits(),
  ]));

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
      <LeaveBalancesClient rows={rows} units={units} />
    </div>
  );
}
