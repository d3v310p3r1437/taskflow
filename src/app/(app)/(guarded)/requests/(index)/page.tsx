import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import { resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { RequestReportTab } from "../_components/RequestReportTab";
import { getMyRequests, getAssignedRequests, getAllRequests } from "@/server/actions/service-requests";
import { canManageRequests } from "@/lib/requests/rules";
import { RequestListClient } from "../_components/RequestListClient";

type Tab = "list" | "report";

/** PC-26: «Хүсэлтүүд» + «Тайлан» (old /requests/report → ?tab=report; report scope org/unit/self, open to all). */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireSession();
  const tabs: TabDef<Tab>[] = [
    { key: "list", label: "Хүсэлтүүд" },
    { key: "report", label: "Тайлан" },
  ];
  const tab = resolveTab((await searchParams).tab, tabs, "list") ?? "list";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үйлчилгээний хүсэлт"
        description={tab === "report" ? "Статистик ба ажилтнаар гүйцэтгэл" : "Ирсэн болон илгээсэн хүсэлтүүд"}
        actions={
          tab === "list" ? (
            <Link
              href="/requests/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Шинэ хүсэлт
            </Link>
          ) : undefined
        }
      />
      <TabNav tabs={tabs} active={tab} pathname="/requests" label="Хүсэлтийн хэсгүүд" />
      {tab === "report" ? <RequestReportTab /> : <RequestList />}
    </div>
  );
}

async function RequestList() {
  const canManage = canManageRequests(await getMyPermissions()); // Q-28
  const [assignedResult, sentResult, allResult] = await Promise.all([
    getAssignedRequests(),
    getMyRequests(),
    canManage ? getAllRequests() : Promise.resolve(null),
  ]);

  const assignedItems = assignedResult.ok ? assignedResult.data : [];
  const sentItems     = sentResult.ok     ? sentResult.data     : [];
  const unreadCount   = assignedItems.filter((r) => r.status === "new").length;

  return (
    <>
      <RequestListClient
        assignedItems={assignedItems}
        sentItems={sentItems}
        unreadCount={unreadCount}
        allItems={allResult?.ok ? allResult.data : undefined}
      />
    </>
  );
}
