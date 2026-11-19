import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { guard, getMyPermissions } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { listShiftTypes, listPositionShiftAssignments, listActiveShiftTypes } from "@/server/actions/work-schedule";
import { getScheduleOrgUnits, getRotatingPositions } from "@/server/actions/monthly-schedule";
import { ShiftTypesClient } from "./_components/ShiftTypesClient";
import { PositionShiftClient } from "./_components/PositionShiftClient";
import { MonthlyScheduleClient } from "./_components/MonthlyScheduleClient";
import { ScheduleReportTabs } from "./_components/ScheduleReportTabs";

type Tab = "monthly" | "report" | "types" | "positions";

const DESCRIPTIONS: Record<Tab, string> = {
  monthly: "Ээлжийн ажилтнуудын сарын ажлын хуваарь",
  report: "Ажилтан бүрийн нийт болон шөнийн цагийн нэгтгэл",
  types: "Байгууллагын ажлын цагийн төрлийг тодорхойлох",
  positions: "Албан тушаал бүрт default цагийн хуваарь тохируулна",
};

/**
 * PC-17: Цагийн хуваарь — «Сарын хуваарь / Тайлан / Цагийн төрөл / Албан тушаал» (`?tab=`).
 * Old /work-schedule/monthly|report|positions redirect here; the bare URL used to be «Цагийн төрөл».
 */
export default async function WorkSchedulePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [perms, { tab: requested }] = await Promise.all([getMyPermissions(), searchParams]);
  const canManage = canAny(perms, ["schedule:manage"]);
  const canMonthly = canAny(perms, ["schedule:manage", "schedule:manage:unit"]);
  const tabs: TabDef<Tab>[] = [
    { key: "monthly", label: "Сарын хуваарь", visible: canMonthly },
    { key: "report", label: "Тайлан", visible: canMonthly },
    { key: "types", label: "Цагийн төрөл", visible: canManage },
    { key: "positions", label: "Албан тушаалын тохиргоо", visible: canManage },
  ];
  // Nobody visible → fall through to «Цагийн төрөл», whose guard() sends the user to /forbidden as before.
  const tab = resolveTab(requested, tabs) ?? "types";

  return (
    <div className="space-y-6">
      <PageHeader title="Цагийн хуваарь" description={DESCRIPTIONS[tab]} />
      <TabNav tabs={tabs} active={tab} pathname="/work-schedule" label="Цагийн хуваарийн хэсгүүд" />
      {tab === "monthly" && <Monthly />}
      {tab === "report" && <Report />}
      {tab === "types" && <ShiftTypes />}
      {tab === "positions" && <Positions />}
    </div>
  );
}

async function ShiftTypes() {
  return <ShiftTypesClient data={await guard(listShiftTypes())} />;
}

async function Positions() {
  // SEC-002 / SCHED-009: guard the whole Promise.all — a sibling's AuthError used to win the race (500).
  const [assignments, shiftTypesResult] = await guard(Promise.all([
    listPositionShiftAssignments(),
    listActiveShiftTypes(),
  ]));
  return <PositionShiftClient assignments={assignments} shiftTypes={shiftTypesResult.ok ? shiftTypesResult.data : []} />;
}

async function scheduleBase() {
  const [orgUnits, posResult] = await Promise.all([guard(getScheduleOrgUnits()), guard(getRotatingPositions())]);
  const now = new Date();
  return {
    orgUnits,
    rotatingPositions: posResult.ok ? posResult.data : [],
    initialYear: now.getFullYear(),
    initialMonth: now.getMonth() + 1,
  };
}

async function Monthly() {
  return <MonthlyScheduleClient {...await scheduleBase()} />;
}

async function Report() {
  return <ScheduleReportTabs {...await scheduleBase()} />;
}
