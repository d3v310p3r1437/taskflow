import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { guard, requirePermission } from "@/lib/rbac";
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
  const holidays = await guard(getPublicHolidays(year));

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Баярын өдрүүд"
        description="Байгууллагын нийтээр амрах баярын өдрүүд. Ажлын өдрийн тооцоонд ашиглана."
        breadcrumbs={[{ label: "Ээлжийн амралт", href: "/leave" }, { label: "Баярын өдрүүд" }]}
        actions={
          <div className="flex items-center gap-2">
            <a
              href={`/leave/holidays?year=${year - 1}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              ◀
            </a>
            <span className="min-w-[60px] text-center text-sm font-semibold text-foreground">{year}</span>
            <a
              href={`/leave/holidays?year=${year + 1}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              ▶
            </a>
          </div>
        }
      />
      <HolidaysClient holidays={holidays} year={year} />
    </div>
  );
}
