import { PageHeader, EmptyState } from "@/components/shared";
import { CalendarRange, Target, Building2, Users } from "lucide-react";
import { getOkrCycles, getMyOkr } from "@/server/actions/okr";
import { CycleSelect } from "../_components/CycleSelect";
import { OkrTreeView } from "../_components/OkrTreeView";

export const metadata = { title: "Миний OKR" };

type PageProps = { searchParams: Promise<{ cycle?: string }> };

function SectionHeading({
  icon: Icon, title, description,
}: {
  icon: typeof Target;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}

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
        <div className="space-y-8">
          {/* 1. Миний зорилго */}
          <section className="space-y-4">
            <SectionHeading icon={Users} title="Миний зорилго" description="Өөрийн зорилго, гол үр дүн — засварлах боломжтой" />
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
          </section>

          {/* 2. Миний нэгжийн зорилго (зөвхөн байвал) */}
          {myRes.data.unitObjectives.length > 0 && (
            <section className="space-y-4">
              <SectionHeading
                icon={Target}
                title={myRes.data.primaryUnitName ? `${myRes.data.primaryUnitName} — нэгжийн зорилго` : "Миний нэгжийн зорилго"}
                description="Миний зорилго холбогдож болох нэгжийн зорилго (эрхтэй бол засварлана)"
              />
              <OkrTreeView
                roots={myRes.data.unitObjectives}
                cycleId={selected.id}
                cycleStatus={selected.status}
                unitOptions={[]}
                hasManage={false}
                showAddRoot={false}
                alignmentOverride={myRes.data.alignment}
              />
            </section>
          )}

          {/* 3. Байгууллагын зорилго (зөвхөн байвал — контекст) */}
          {myRes.data.orgObjectives.length > 0 && (
            <section className="space-y-4">
              <SectionHeading
                icon={Building2}
                title="Байгууллагын зорилго"
                description="Юунд хувь нэмэр оруулж байгаа контекст (зөвхөн харах)"
              />
              <OkrTreeView
                roots={myRes.data.orgObjectives}
                cycleId={selected.id}
                cycleStatus={selected.status}
                unitOptions={[]}
                hasManage={false}
                showAddRoot={false}
                alignmentOverride={[]}
              />
            </section>
          )}
        </div>
      ) : (
        <p className="text-sm text-danger-emphasis">{myRes.error}</p>
      )}
    </div>
  );
}
