import { PageHeader, EmptyState } from "@/components/shared";
import { CalendarRange } from "lucide-react";
import { getMyPermissions } from "@/lib/rbac";
import { getOkrCycles, getOkrTree, getOkrUnitOptions } from "@/server/actions/okr";
import { CycleSelect } from "../_components/CycleSelect";
import { OkrTreeView } from "../_components/OkrTreeView";

export const metadata = { title: "OKR" };

type PageProps = { searchParams: Promise<{ cycle?: string }> };

export default async function OkrPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const cyclesRes = await getOkrCycles();
  const cycles = cyclesRes.ok ? cyclesRes.data : [];

  if (cycles.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="OKR" description="Байгууллага → нэгж → ажилтан зорилгын шатлал" />
        <EmptyState
          icon={CalendarRange}
          title="Мөчлөг алга"
          description="OKR мөчлөг үүсгэсний дараа зорилгын шатлал харагдана."
        />
      </div>
    );
  }

  const selectedId = cycles.find((c) => c.id === sp.cycle)?.id
    ?? cycles.find((c) => c.status === "active")?.id
    ?? cycles[0].id;

  const [treeRes, unitOptions, perms] = await Promise.all([
    getOkrTree(selectedId),
    getOkrUnitOptions(),
    getMyPermissions(),
  ]);
  const hasManage = perms.includes("*") || perms.includes("okr:manage");

  return (
    <div className="space-y-6">
      <PageHeader title="OKR" description="Байгууллага → нэгж → ажилтан зорилгын шатлал (ил тод)" />
      <CycleSelect cycles={cycles} selectedId={selectedId} />

      {treeRes.ok ? (
        <OkrTreeView
          roots={treeRes.data.roots}
          cycleId={selectedId}
          cycleStatus={treeRes.data.cycle.status}
          unitOptions={unitOptions}
          hasManage={hasManage}
          showAddRoot={hasManage}
        />
      ) : (
        <p className="text-sm text-danger-emphasis">{treeRes.error}</p>
      )}
    </div>
  );
}
