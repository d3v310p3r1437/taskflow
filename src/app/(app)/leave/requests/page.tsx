import { guard } from "@/lib/rbac";
import { listLeaveRequests } from "@/server/actions/annual-leave";
import { getPublicHolidays } from "@/server/actions/public-holidays";
import { PageHeader } from "@/components/shared";
import { LeaveRequestsTable } from "./_components/LeaveRequestsTable";

export default async function LeaveRequestsPage() {
  const [requests, holidays] = await guard(Promise.all([
    listLeaveRequests(),
    getPublicHolidays(new Date().getFullYear()),
  ]));
  const orgHolidays = holidays.map((h) => h.holidayDate);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Амралтын хүсэлтүүд"
        description="Ажилтнуудын ээлжийн амралтын хүсэлтийг хянаж, шийдвэрлэнэ үү"
        breadcrumbs={[
          { label: "Ээлжийн амралт", href: "/leave" },
          { label: "Хүсэлтүүд" },
        ]}
      />
      <LeaveRequestsTable rows={requests} orgHolidays={orgHolidays} />
    </div>
  );
}
