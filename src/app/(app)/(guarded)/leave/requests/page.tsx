import { guard } from "@/lib/rbac";
import { listLeaveRequests } from "@/server/actions/annual-leave";
import { getPublicHolidays, getLeavesNeedingRecalc } from "@/server/actions/public-holidays";
import { ubYear } from "@/lib/utils/tz";
import { PageHeader } from "@/components/shared";
import { LeaveRequestsTable } from "./_components/LeaveRequestsTable";
import { LeaveRecalcList } from "./_components/LeaveRecalcList";

export default async function LeaveRequestsPage() {
  const [requests, recalc] = await Promise.all([
    guard(listLeaveRequests()),
    getLeavesNeedingRecalc().catch(() => []), // hr:write only — readers just don't see the list
  ]);

  // Хүсэлтүүдэд байгаа бүх жилийн баяр fetch хийнэ (preview-д зөв жилийн баяр хэрэгтэй)
  const years = [...new Set(requests.map((r) => parseInt(r.startDate.slice(0, 4), 10)))];
  const currentYear = ubYear();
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
      <LeaveRecalcList rows={recalc} />
      <LeaveRequestsTable rows={requests} orgHolidaysByYear={orgHolidaysByYear} />
    </div>
  );
}
