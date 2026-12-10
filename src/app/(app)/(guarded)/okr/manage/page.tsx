import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { Separator } from "@/components/ui/separator";
import { requirePermission } from "@/lib/rbac";
import { getOkrCycles, getOkrTree, getOkrUnitOptions } from "@/server/actions/okr";
import { CycleSelect } from "../_components/CycleSelect";
import { OkrCycleManager } from "../_components/OkrCycleManager";
import { OkrTreeView } from "../_components/OkrTreeView";

export const metadata = { title: "OKR тохиргоо" };

type PageProps = { searchParams: Promise<{ cycle?: string }> };

export default async function OkrManagePage({ searchParams }: PageProps) {
  try {
    await requirePermission("okr:manage");
  } catch {
    redirect("/forbidden");
  }

  const sp = await searchParams;
  const cyclesRes = await getOkrCycles();
  const cycles = cyclesRes.ok ? cyclesRes.data : [];

  const selected = cycles.find((c) => c.id === sp.cycle)
    ?? cycles.find((c) => c.status === "active")
    ?? cycles[0];

  const [treeRes, unitOptions] = selected
    ? await Promise.all([getOkrTree(selected.id), getOkrUnitOptions()])
    : [null, [] as { id: string; name: string }[]];

  return (
    <div className="space-y-6">
      <PageHeader
        title="OKR тохиргоо"
        description="Мөчлөг үүсгэх, идэвхжүүлэх, хаах + байгууллага/нэгжийн зорилго удирдах"
      />

      <OkrCycleManager cycles={cycles} />

      {selected && (
        <>
          <Separator />
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-foreground">Зорилгын шатлал</h2>
            <CycleSelect cycles={cycles} selectedId={selected.id} />
            {treeRes?.ok ? (
              <OkrTreeView
                roots={treeRes.data.roots}
                cycleId={selected.id}
                cycleStatus={treeRes.data.cycle.status}
                unitOptions={unitOptions}
                hasManage
                showAddRoot
              />
            ) : (
              <p className="text-sm text-danger-emphasis">{treeRes?.error ?? "Ачаалахад алдаа гарлаа."}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
