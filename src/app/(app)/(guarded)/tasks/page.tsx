import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { guard, requireSession, getMyPermissions } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { getMyTasks, getAssignedByMe, getUnitTasks, type UnitTask } from "@/server/actions/tasks";
import { MyTasksTabs } from "./_components/MyTasksTabs";
import { AssignedTasksTabs } from "./_components/AssignedTasksTabs";
import { UnitTasksTabs } from "./_components/UnitTasksTabs";

type Tab = "my" | "assigned" | "unit";

const DESCRIPTIONS: Record<Tab, string> = {
  my: "Танд өгөгдсөн даалгаврууд",
  assigned: "Миний өгсөн даалгаврууд",
  unit: "Өөрийн нэгж болон доод нэгжүүдэд оноогдсон бүх даалгавар",
};

/** PC-11: «Миний / Өгсөн / Нэгжийн» даалгавар — one page (old /tasks/my|assigned|unit → ?tab=). */
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireSession();
  const [perms, { tab: requested }] = await Promise.all([getMyPermissions(), searchParams]);
  const canAssign = canAny(perms, ["tasks:assign"]);
  const tabs: TabDef<Tab>[] = [
    { key: "my", label: "Миний даалгавар" },
    { key: "assigned", label: "Өгсөн даалгавар", visible: canAssign },
    { key: "unit", label: "Нэгжийн даалгавар", visible: canAssign },
  ];
  const tab = resolveTab(requested, tabs, "my") ?? "my";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Даалгавар"
        description={DESCRIPTIONS[tab]}
        actions={
          canAssign ? (
            <Link
              href="/tasks/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Даалгавар өгөх
            </Link>
          ) : undefined
        }
      />
      <TabNav tabs={tabs} active={tab} pathname="/tasks" label="Даалгаврын хэсгүүд" />
      {tab === "my" && <MyTasks />}
      {tab === "assigned" && <AssignedTasks />}
      {tab === "unit" && <UnitTasks />}
    </div>
  );
}

async function MyTasks() {
  return <MyTasksTabs tasks={await getMyTasks()} />;
}

async function AssignedTasks() {
  const batches = await guard(getAssignedByMe());
  return batches.length === 0 ? (
    <EmptyState title="Даалгавар байхгүй" description="Та одоогоор ямар ч даалгавар өгөөгүй байна." />
  ) : (
    <AssignedTasksTabs batches={batches} />
  );
}

async function UnitTasks() {
  let tasks: UnitTask[];
  let isWide: boolean;
  try {
    ({ tasks, isWide } = await getUnitTasks());
  } catch {
    redirect("/forbidden");
  }
  return <UnitTasksTabs tasks={tasks} isWide={isWide} />;
}
