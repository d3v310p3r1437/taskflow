import { PageHeader, EmptyState } from "@/components/shared";
import { CalendarRange } from "lucide-react";
import { getOkrCycles, getMyOkr } from "@/server/actions/okr";
import { CycleSelect } from "../_components/CycleSelect";
import { OkrTreeView } from "../_components/OkrTreeView";

export const metadata = { title: "Миний OKR" };

type PageProps = { searchParams: Promise<{ cycle?: string }> };

export default async function MyOkrPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const cyclesRes = await getOkrCycles();
  const cycles = cyclesRes.ok ? cyclesRes.data : [];

  if (cycles.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Миний OKR" description="Өөрийн зорилго, гол үр дүн, ахиц" />
        <EmptyState icon={CalendarRange} title="Мөчлөг алга" description="OKR мөчлөг үүсгэсний дараа зорилго нэмэх боломжтой." />
      </div>
    );
  }

  const selected = cycles.find((c) => c.id === sp.cycle)
    ?? cycles.find((c) => c.status === "active")
    ?? cycles[0];

  const myRes = await getMyOkr(selected.id);

  return (
    <div className="space-y-6">
      <PageHeader title="Миний OKR" description="Өөрийн зорилго, гол үр дүн, ахиц (зөвхөн өөрийн зорилго засварлана)" />
      <CycleSelect cycles={cycles} selectedId={selected.id} />

      {myRes.ok ? (
        <OkrTreeView
          roots={myRes.data.myObjectives}
          cycleId={selected.id}
          cycleStatus={selected.status}
          unitOptions={[]}
          hasManage={false}
          showAddRoot
          newObjectiveLevel="user"
          alignmentOverride={myRes.data.alignment}
        />
      ) : (
        <p className="text-sm text-destructive">{myRes.error}</p>
      )}
    </div>
  );
}
