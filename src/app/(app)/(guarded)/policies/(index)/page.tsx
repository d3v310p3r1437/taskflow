import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { listManagedPolicies, listMyPolicies } from "@/lib/policies/core";
import { resolvePolicyAccess } from "@/lib/policies/scope";
import { ManagedPoliciesTable, MyPoliciesTable } from "../_components/PolicyTables";

type Tab = "mine" | "manage";

/** MP-18: дүрэм, журам — өөрт хамаарах ба удирдах/тайлангийн жагсаалт. */
export default async function PoliciesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const access = await resolvePolicyAccess(session.user.id, orgId);
  const tabs: TabDef<Tab>[] = [
    { key: "mine", label: "Надад хамаарах" },
    { key: "manage", label: access.manage ? "Удирдах" : "Тайлан", visible: access.manage || access.report !== null },
  ];
  const tab = resolveTab((await searchParams).tab, tabs, "mine") ?? "mine";

  return (
    <div className="space-y-6">
      <PageHeader title="Дүрэм, журам" description="Байгууллагын мөрдөх журам, танилцсан баталгаа."
        actions={access.manage && (
          <Link href="/policies/new" className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            <Plus className="h-4 w-4" /> Журам нэмэх
          </Link>
        )} />
      <TabNav tabs={tabs} active={tab} pathname="/policies" label="Журмын хэсгүүд" />
      {tab === "mine"
        ? <MyPoliciesTable rows={await listMyPolicies({ orgId, userId: session.user.id })} />
        : <ManagedPoliciesTable manage={access.manage} rows={await listManagedPolicies({ orgId, access })} />}
    </div>
  );
}
