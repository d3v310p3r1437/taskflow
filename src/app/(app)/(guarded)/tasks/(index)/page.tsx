import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { guard, requireSession, getMyPermissions } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { getMyTasks, getAssignedByMe, getUnitTasks, getSubstituteTasks, type GetUnitTasksResult } from "@/server/actions/tasks";
import { getActingFor } from "@/lib/delegation";
import { SubstituteTasksList } from "../_components/SubstituteTasksList";
import { MyTasksTabs } from "../_components/MyTasksTabs";
import { AssignedTasksTabs } from "../_components/AssignedTasksTabs";
import { UnitTasksTabs } from "../_components/UnitTasksTabs";

type Tab = "my" | "assigned" | "unit" | "substitute";

const DESCRIPTIONS: Record<Tab, string> = {
  my: "Танд өгөгдсөн даалгаврууд",
  assigned: "Миний өгсөн даалгаврууд",
  unit: "Өөрийн нэгж болон доод нэгжүүдэд оноогдсон бүх даалгавар",
  substitute: "Таны орлож буй хүний өгсөн, шийдвэр хүлээж буй даалгаврууд",
};

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * PC-11: «Миний / Өгсөн / Нэгжийн» даалгавар — one page (old /tasks/my|assigned|unit → ?tab=).
 * RM-17: each list is server-paged; its view/filters/page are the remaining query params.
 */
export default async function TasksPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireSession();
  const [perms, sp, actingFor] = await Promise.all([getMyPermissions(), searchParams, getActingFor(session.user.id)]);
  const requested = typeof sp.tab === "string" ? sp.tab : undefined;
  const canAssign = canAny(perms, ["tasks:assign"]);
  const tabs: TabDef<Tab>[] = [
    { key: "my", label: "Миний даалгавар" },
    { key: "assigned", label: "Өгсөн даалгавар", visible: canAssign },
    { key: "unit", label: "Нэгжийн даалгавар", visible: canAssign },
    // RM-04: only while the viewer is an active substitute
    { key: "substitute", label: "Орлож буй", visible: actingFor.length > 0 },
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
      {tab === "my" && <MyTasks sp={sp} />}
      {tab === "assigned" && <AssignedTasks sp={sp} />}
      {tab === "unit" && <UnitTasks sp={sp} />}
      {tab === "substitute" && <SubstituteTasksList rows={await getSubstituteTasks()} />}
    </div>
  );
}

async function MyTasks({ sp }: { sp: SearchParams }) {
  return <MyTasksTabs data={await getMyTasks(sp)} />;
}

async function AssignedTasks({ sp }: { sp: SearchParams }) {
  return <AssignedTasksTabs data={await guard(getAssignedByMe(sp))} />;
}

async function UnitTasks({ sp }: { sp: SearchParams }) {
  let data: GetUnitTasksResult;
  try {
    data = await getUnitTasks(sp);
  } catch {
    redirect("/forbidden");
  }
  return <UnitTasksTabs data={data} />;
}
