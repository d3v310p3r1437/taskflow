import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { getMyPermissions } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { listKpiDefinitions, getKpiScopeOptions } from "@/server/actions/kpi";
import { MyKpiClient } from "./_components/MyKpiClient";
import { KpiReportClient } from "./_components/KpiReportClient";
import { KpiManageClient } from "./_components/KpiManageClient";

export const metadata = { title: "KPI" };

type Tab = "my" | "report" | "manage";

const DESCRIPTIONS: Record<Tab, string> = {
  my: "Гүйцэтгэлийн зорилтын биелэлт — мөчлөгөөр автомат тооцоо",
  report: "Ажилтнаар нийт биелэлт, зэрэглэлийн тархалт",
  manage: "KPI зорилт тодорхойлох, автомат эх сурвалж холбох, гараар утга оруулах",
};

/** PC-08: «Миний KPI», «Тайлан», «Тохиргоо» — one page, `?tab=` (old /kpi/report, /kpi/manage redirect here). */
export default async function KpiPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [perms, { tab: requested }] = await Promise.all([getMyPermissions(), searchParams]);
  const tabs: TabDef<Tab>[] = [
    { key: "my", label: "Миний KPI" },
    { key: "report", label: "Тайлан", visible: canAny(perms, ["kpi:read", "kpi:read:unit", "kpi:manage"]) },
    { key: "manage", label: "Тохиргоо", visible: canAny(perms, ["kpi:manage"]) },
  ];
  const tab = resolveTab(requested, tabs, "my") ?? "my";

  let manage: React.ReactNode = null;
  if (tab === "manage") {
    const [defsRes, scope] = await Promise.all([listKpiDefinitions(), getKpiScopeOptions()]);
    manage = <KpiManageClient definitions={defsRes.ok ? defsRes.data : []} scope={scope} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="KPI" description={DESCRIPTIONS[tab]} />
      <TabNav tabs={tabs} active={tab} pathname="/kpi" label="KPI хэсгүүд" />
      {tab === "my" && <MyKpiClient />}
      {tab === "report" && <KpiReportClient />}
      {tab === "manage" && manage}
    </div>
  );
}
