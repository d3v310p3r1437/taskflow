import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { listTripsCore } from "@/lib/trips/core";
import { isTripManager, resolveTripScope } from "@/lib/trips/scope";
import { TripsTable } from "../_components/TripsTable";

type Tab = "mine" | "review" | "all";

/** MP-17: албан томилолт — өөрийн, шийдвэрлэх, хүрээн доторх бүх томилолт. */
export default async function TripsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const userId = session.user.id;
  const scope = await resolveTripScope(userId, orgId);
  const manager = isTripManager(scope);
  const tabs: TabDef<Tab>[] = [
    { key: "mine", label: "Миний томилолт" },
    { key: "review", label: "Батлах", visible: manager },
    { key: "all", label: "Бүгд", visible: manager },
  ];
  const tab = resolveTab((await searchParams).tab, tabs, "mine") ?? "mine";
  const rows = tab === "review"
    ? (await listTripsCore({ orgId, userId, scope, view: "scope", status: "pending" })).filter((r) => r.canReview)
    : await listTripsCore({ orgId, userId, scope, view: tab === "all" ? "scope" : "mine" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Албан томилолт"
        description="Томилолтын хүсэлт, батлалт, тайлан. Батлагдсан өдрүүд ирцэд «Томилолттой» гэж тооцогдоно."
        actions={
          <Link href="/trips/new" className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            <Plus className="h-4 w-4" /> Хүсэлт гаргах
          </Link>
        }
      />
      <TabNav tabs={tabs} active={tab} pathname="/trips" label="Томилолтын хэсгүүд" />
      <TripsTable rows={rows} emptyTitle={tab === "review" ? "Шийдвэрлэх хүсэлт алга" : "Томилолт бүртгэгдээгүй байна"} />
    </div>
  );
}
