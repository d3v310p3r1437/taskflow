import { guard } from "@/lib/rbac";
import { listLeaveRequests } from "@/server/actions/annual-leave";
import { getPublicHolidays } from "@/server/actions/public-holidays";
import { PageHeader } from "@/components/shared";
import { LeaveRequestsTable } from "./_components/LeaveRequestsTable";

export default async function LeaveRequestsPage() {
  const requests = await guard(listLeaveRequests());

  // Хүсэлтүүдэд байгаа бүх жилийн баяр fetch хийнэ (preview-д зөв жилийн баяр хэрэгтэй)
  const years = [...new Set(requests.map((r) => parseInt(r.startDate.slice(0, 4), 10)))];
  const currentYear = new Date().getFullYear();
  if (!years.includes(currentYear)) years.push(currentYear);

  const holidayResults = await guard(Promise.all(years.map((y) => getPublicHolidays(y))));
  const orgHolidaysByYear = Object.fromEntries(
    years.map((y, i) => [y, holidayResults[i].map((h) => h.holidayDate)]),
  ) as Record<number, string[]>;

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
      <LeaveRequestsTable rows={requests} orgHolidaysByYear={orgHolidaysByYear} />
    </div>
  );
}
