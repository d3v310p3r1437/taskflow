import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requirePermission } from "@/lib/rbac";
import { getPublicHolidays } from "@/server/actions/public-holidays";
import { HolidaysClient } from "./_components/HolidaysClient";

interface Props {
  searchParams: Promise<{ year?: string }>;
}

export default async function LeaveHolidaysPage({ searchParams }: Props) {
  try {
    await requirePermission("hr:write");
  } catch {
    redirect("/forbidden");
  }

  const { year: yearStr } = await searchParams;
  const year = yearStr ? parseInt(yearStr, 10) : new Date().getFullYear();
  const holidays = await getPublicHolidays(year);

  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear, currentYear + 1];

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Баярын өдрүүд"
        description="Байгууллагын нийтээр амрах баярын өдрүүд. Ажлын өдрийн тооцоонд ашиглана."
        breadcrumbs={[{ label: "Ээлжийн амралт", href: "/leave" }, { label: "Баярын өдрүүд" }]}
        actions={
          <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
            {years.map((y) => (
              <a
                key={y}
                href={`/leave/holidays?year=${y}`}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  y === year
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {y}
              </a>
            ))}
          </div>
        }
      />
      <HolidaysClient holidays={holidays} year={year} />
    </div>
  );
}
