import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { guard, requireSession } from "@/lib/rbac";
import { resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { getMyPlanItems, getPlanPageInfo, getPlans, getReviewQueue } from "@/server/actions/plans";
import { MyItemsTab } from "../_components/MyItemsTab";
import { PlansTab } from "../_components/PlansTab";
import { ReviewTab } from "../_components/ReviewTab";
import { PlansLiveRefresh } from "../_components/PlansLiveRefresh";

export const metadata = { title: "Төлөвлөгөө" };

type Tab = "my" | "plans" | "review";

/** RM-01a: «Миний зорилтууд» for everyone; «Төлөвлөгөө» and «Хянах» for plan managers. */
export default async function PlansPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireSession();
  const [info, { tab: requested }] = await Promise.all([getPlanPageInfo(), searchParams]);
  const { canManage, canManageOrg, units, pendingReviewCount } = info.ok
    ? info.data : { canManage: false, canManageOrg: false, units: [], pendingReviewCount: 0 };
  const tabs: TabDef<Tab>[] = [
    { key: "my", label: "Миний зорилтууд" },
    { key: "plans", label: "Төлөвлөгөө", visible: canManage },
    { key: "review", label: pendingReviewCount > 0 ? `Хянах (${pendingReviewCount})` : "Хянах", visible: canManage },
  ];
  const tab = resolveTab(requested, tabs, canManage ? "plans" : "my") ?? "my";

  return (
    <div className="space-y-6">
      <PageHeader title="Төлөвлөгөө" description="Зорилт, хариуцагч, биелэлт" />
      <PlansLiveRefresh />
      <TabNav tabs={tabs} active={tab} pathname="/plans" label="Төлөвлөгөөний хэсгүүд" />
      {tab === "my" && <MyItemsTab items={unwrap(await guard(getMyPlanItems()))} />}
      {tab === "plans" && <PlansTab plans={unwrap(await guard(getPlans()))} units={units} canOrgLevel={canManageOrg} />}
      {tab === "review" && <ReviewTab items={unwrap(await guard(getReviewQueue()))} />}
    </div>
  );
}

function unwrap<T>(r: { ok: true; data: T[] } | { ok: false; error: string }): T[] {
  return r.ok ? r.data : [];
}
