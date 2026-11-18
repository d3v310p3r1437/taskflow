import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { guard, requirePermission } from "@/lib/rbac";
import { getPublicHolidays, getMissingLunarHolidays } from "@/server/actions/public-holidays";
import { ubYear } from "@/lib/utils/tz";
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
  const year = yearStr ? parseInt(yearStr, 10) : ubYear();
  const [holidays, missingLunar] = await guard(Promise.all([getPublicHolidays(year), getMissingLunarHolidays()]));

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
      {missingLunar.length > 0 && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-medium">Билгийн тооллын баярын өдрийг бүртгэнэ үү (ХТХ 97.1)</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {missingLunar.map((m) => (
              <li key={m.year}>{m.year} он: {m.names.join(", ")}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Огноог албан ёсны хуанли, Засгийн газрын шийдвэрээр шалгаж оруулна. Ажлын өдөр шилжүүлсэн шийдвэрийг ч энд тусгана.</p>
        </div>
      )}
      <HolidaysClient holidays={holidays} year={year} />
    </div>
  );
}
