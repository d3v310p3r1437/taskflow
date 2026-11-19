import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import { getMyRequests, getAssignedRequests, getAllRequests } from "@/server/actions/service-requests";
import { canManageRequests } from "@/lib/requests/rules";
import { RequestListClient } from "./_components/RequestListClient";

export default async function RequestsPage() {
  await requireSession();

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
    <div className="space-y-6">
      <PageHeader
        title="Үйлчилгээний хүсэлт"
        description="Ирсэн болон илгээсэн хүсэлтүүд"
        actions={
          <Link
            href="/requests/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Шинэ хүсэлт
          </Link>
        }
      />

      <RequestListClient
        assignedItems={assignedItems}
        sentItems={sentItems}
        unreadCount={unreadCount}
        allItems={allResult?.ok ? allResult.data : undefined}
      />
    </div>
  );
}
