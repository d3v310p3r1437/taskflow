import { guard } from "@/lib/rbac";
import { getLeaveCalendarData, getCalendarOrgUnits, getYearlyLeaveStats } from "@/server/actions/annual-leave";
import { PageHeader } from "@/components/shared";
import { LeaveCalendarClient } from "./_components/LeaveCalendarClient";

export default async function LeaveCalendarPage() {
  const now   = new Date();
  const year  = now.getFullYear();
  const month = now.getMonth() + 1;

  const [{ entries, orgHolidays }, units, yearlyStats] = await guard(Promise.all([
    getLeaveCalendarData({ year, month }),
    getCalendarOrgUnits(),
    getYearlyLeaveStats(year),
  ]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Амралтын календарь"
        description="Хэлтэс, нэгжийн ажилтнуудын амралтын хуваарь — давхцлыг урьдчилан харна уу"
        breadcrumbs={[
          { label: "Ээлжийн амралт", href: "/leave" },
          { label: "Календарь" },
        ]}
      />
      <LeaveCalendarClient
        initialEntries={entries}
        initialOrgHolidays={orgHolidays}
        initialYear={year}
        initialMonth={month}
        units={units}
        initialYearlyStats={yearlyStats}
      />
    </div>
  );
}
