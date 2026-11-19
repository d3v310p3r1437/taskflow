import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { guard, getMyPermissions, requirePermission } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { ubYear } from "@/lib/utils/tz";
import {
  getMyLeaveEntitlement, getMyLeaveRequests, listLeaveRequests,
  getLeaveCalendarData, getCalendarOrgUnits, getYearlyLeaveStats, getAllLeaveBalances,
} from "@/server/actions/annual-leave";
import { getPublicHolidays, getLeavesNeedingRecalc, getMissingLunarHolidays } from "@/server/actions/public-holidays";
import { getOrgUnitsForRules, getOverlapRules, getUnitEmployees, getLeaveGapMonths } from "@/server/actions/leave-rules";
import { LeavePageClient } from "./_components/LeavePageClient";
import { LeaveRequestsTable } from "./_components/LeaveRequestsTable";
import { LeaveRecalcList } from "./_components/LeaveRecalcList";
import { LeaveCalendarClient } from "./_components/LeaveCalendarClient";
import { LeaveBalancesClient } from "./_components/LeaveBalancesClient";
import { LeaveGapSetting } from "./_components/LeaveGapSetting";
import { OverlapRulesClient } from "./_components/OverlapRulesClient";
import { HolidaysClient } from "./_components/HolidaysClient";

type Tab = "my" | "requests" | "calendar" | "balances" | "settings";

const DESCRIPTIONS: Record<Tab, string> = {
  my: "Таны жилийн амралтын эрх, хүсэлтүүд",
  requests: "Ажилтнуудын ээлжийн амралтын хүсэлтийг хянаж, шийдвэрлэнэ үү",
  calendar: "Хэлтэс, нэгжийн ажилтнуудын амралтын хуваарь — давхцлыг урьдчилан харна уу",
  balances: `${new Date().getFullYear()} оны ээлжийн амралтын эрх, хэрэглэсэн болон үлдэгдэл`,
  settings: "Зэрэг амрах дүрэм ба нийтээр амрах баярын өдрүүд",
};

interface PageProps {
  searchParams: Promise<{ tab?: string; unitId?: string; year?: string }>;
}

/**
 * PC-15/16: Ээлжийн амралт — «Миний амралт / Хүсэлтүүд / Календарь / Үлдэгдэл / Тохиргоо» (`?tab=`).
 * Old /leave/requests|calendar|balances|rules|holidays redirect here. HR (hr:write) lands on «Хүсэлтүүд».
 */
export default async function LeavePage({ searchParams }: PageProps) {
  const [perms, params] = await Promise.all([getMyPermissions(), searchParams]);
  const canHr = canAny(perms, ["hr:write"]);
  const canRead = canAny(perms, ["leave:read", "leave:read:unit"]);
  const canRules = canAny(perms, ["leave:manage", "leave:manage:unit"]);
  const tabs: TabDef<Tab>[] = [
    { key: "my", label: "Миний амралт" },
    { key: "requests", label: "Хүсэлтүүд", visible: canHr },
    { key: "calendar", label: "Календарь", visible: canRead },
    { key: "balances", label: "Үлдэгдэл", visible: canRead },
    { key: "settings", label: "Тохиргоо", visible: canRules || canHr },
  ];
  const tab = resolveTab(params.tab, tabs, canHr ? "requests" : "my") ?? "my";

  return (
    <div className="space-y-6">
      <PageHeader title="Ээлжийн амралт" description={DESCRIPTIONS[tab]} />
      <TabNav tabs={tabs} active={tab} pathname="/leave" label="Амралтын хэсгүүд" />
      {tab === "my" && <MyLeave />}
      {tab === "requests" && <LeaveRequests />}
      {tab === "calendar" && <LeaveCalendar />}
      {tab === "balances" && <LeaveBalances />}
      {tab === "settings" && (
        <div className="space-y-10">
          {canRules && <LeaveRules unitId={params.unitId} />}
          {canHr && <LeaveHolidays yearParam={params.year} />}
        </div>
      )}
    </div>
  );
}

async function MyLeave() {
  const [info, requests] = await Promise.all([getMyLeaveEntitlement(), getMyLeaveRequests()]);
  return <LeavePageClient info={info} requests={requests} />;
}

async function LeaveRequests() {
  const [requests, recalc] = await guard(Promise.all([
    listLeaveRequests(),
    getLeavesNeedingRecalc().catch(() => []), // hr:write only — readers just don't see the list
  ]));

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
      <LeaveRecalcList rows={recalc} />
      <LeaveRequestsTable rows={requests} orgHolidaysByYear={orgHolidaysByYear} />
    </div>
  );
}

async function LeaveCalendar() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const [{ entries, orgHolidays }, units, yearlyStats] = await guard(Promise.all([
    getLeaveCalendarData({ year, month }),
    getCalendarOrgUnits(),
    getYearlyLeaveStats(year),
  ]));
  return (
    <LeaveCalendarClient
      initialEntries={entries}
      initialOrgHolidays={orgHolidays}
      initialYear={year}
      initialMonth={month}
      units={units}
      initialYearlyStats={yearlyStats}
    />
  );
}

async function LeaveBalances() {
  const [rows, units, holidays] = await guard(Promise.all([
    getAllLeaveBalances(),
    getCalendarOrgUnits(),
    getPublicHolidays(new Date().getFullYear()),
  ]));
  return <LeaveBalancesClient rows={rows} units={units} orgHolidays={holidays.map((h) => h.holidayDate)} />;
}

async function LeaveRules({ unitId }: { unitId?: string }) {
  // SEC-002: guard the whole Promise.all so an unguarded sibling can't win the race with a 500.
  const [units, rules, employees, gap] = await guard(Promise.all([
    getOrgUnitsForRules(),
    unitId ? getOverlapRules(unitId) : Promise.resolve(null),
    unitId ? getUnitEmployees(unitId) : Promise.resolve([]),
    getLeaveGapMonths(),
  ]));
  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-foreground">Амралтын давхцлын дүрэм</h2>
        <p className="text-sm text-muted-foreground">Нэгж бүрт зэрэг амрах дээд тоо болон зөрчилдөх хосыг тохируулна.</p>
      </div>
      <LeaveGapSetting months={gap.months} canEdit={gap.canEdit} />
      <OverlapRulesClient units={units} selectedUnitId={unitId ?? null} rules={rules} employees={employees} />
    </section>
  );
}

async function LeaveHolidays({ yearParam }: { yearParam?: string }) {
  try {
    await requirePermission("hr:write");
  } catch {
    redirect("/forbidden");
  }
  const year = yearParam ? parseInt(yearParam, 10) : ubYear();
  const [holidays, missingLunar] = await guard(Promise.all([getPublicHolidays(year), getMissingLunarHolidays()]));
  const yearHref = (y: number) => `/leave?tab=settings&year=${y}`;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Баярын өдрүүд</h2>
          <p className="text-sm text-muted-foreground">Байгууллагын нийтээр амрах баярын өдрүүд. Ажлын өдрийн тооцоонд ашиглана.</p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={yearHref(year - 1)}
            aria-label="Өмнөх он"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            ◀
          </a>
          <span className="min-w-[60px] text-center text-sm font-semibold text-foreground">{year}</span>
          <a
            href={yearHref(year + 1)}
            aria-label="Дараах он"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            ▶
          </a>
        </div>
      </div>
      {missingLunar.length > 0 && (
        <div role="status" className="rounded-xl border border-warning/30 bg-warning-subtle p-4 text-sm text-warning-emphasis">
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
    </section>
  );
}
