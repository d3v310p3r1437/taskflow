import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, isSuperAdmin, getSessionOrgId, guard, getMyPermissions, requireAnyPermission } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { getOrgUnitsWithCounts } from "@/server/actions/org-units";
import { getUnitTypes } from "@/server/actions/unit-types";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { getPositions } from "@/server/actions/positions";
import { OrgUnitTree } from "../_components/OrgUnitTree";
import { OrgPickerSelect } from "../_components/OrgPickerSelect";
import { UnitTypeTable } from "../types/_components/UnitTypeTable";
import { PositionsTable } from "../../positions/_components/PositionsTable";

export const dynamic = "force-dynamic";

type Tab = "units" | "types" | "positions";

const DESCRIPTIONS: Record<Tab, string> = {
  units: "Байгууллагын нэгжүүдийн шатлалт бүтэц",
  types: "Байгууллагын нэгжийн төрлүүдийг удирдах",
  positions: "Байгууллагын албан тушаалын жагсаалт",
};

interface Props {
  searchParams: Promise<{ org?: string; tab?: string }>;
}

/**
 * PC-22: Байгууллагын бүтэц — «Нэгжүүд / Нэгжийн төрөл / Албан тушаал» (`?tab=`).
 * Old /units/types and /positions redirect here; create/edit forms keep their own routes.
 */
export default async function UnitsPage({ searchParams }: Props) {
  const { org: orgParam, tab: requested } = await searchParams;

  const session = await requireSession();
  const [superAdmin, perms] = await Promise.all([isSuperAdmin(session.user.id), getMyPermissions()]);
  const tabs: TabDef<Tab>[] = [
    { key: "units", label: "Нэгжүүд", visible: canAny(perms, ["units:list"]) },
    { key: "types", label: "Нэгжийн төрөл", visible: canAny(perms, ["unit-types:list"]) },
    { key: "positions", label: "Албан тушаал", visible: canAny(perms, ["positions:list"]) },
  ];
  // Nothing visible → «Нэгжүүд», whose guard() redirects to /forbidden as before.
  const tab = resolveTab(requested, tabs) ?? "units";

  const orgId = superAdmin ? (orgParam ?? null) : await getSessionOrgId();
  const orgQuery = orgId ? `?org=${orgId}` : "";

  const action: Record<Tab, { href: string; label: string; perm: string }> = {
    units: { href: `/units/new${orgQuery}`, label: "Нэгж нэмэх", perm: "units:create" },
    types: { href: `/units/types/new${orgQuery}`, label: "Төрөл нэмэх", perm: "unit-types:create" },
    positions: { href: "/positions/new", label: "Албан тушаал нэмэх", perm: "positions:create" },
  };
  const a = action[tab];
  const showOrgPicker = superAdmin && tab !== "positions";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Байгууллагын бүтэц"
        description={DESCRIPTIONS[tab]}
        actions={
          (orgId || tab === "positions") && canAny(perms, [a.perm]) ? (
            <Link
              href={a.href}
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              {a.label}
            </Link>
          ) : undefined
        }
      />
      <TabNav tabs={tabs} active={tab} pathname="/units" label="Бүтцийн хэсгүүд" keep={{ org: orgParam }} />

      {showOrgPicker && (
        <Suspense>
          <OrgPickerSelect orgs={await getOrganizationsLight()} currentOrgId={orgId} />
        </Suspense>
      )}

      {tab === "positions" ? (
        <Positions />
      ) : !orgId ? (
        <p className="text-sm text-muted-foreground">Байгууллага сонгоно уу.</p>
      ) : tab === "types" ? (
        <UnitTypes orgId={orgId} />
      ) : (
        <Units orgId={orgId} canDelete={superAdmin} />
      )}
    </div>
  );
}

async function Units({ orgId, canDelete }: { orgId: string; canDelete: boolean }) {
  const [units, unitTypes] = await guard(Promise.all([getOrgUnitsWithCounts(orgId), getUnitTypes(orgId)]));
  return <OrgUnitTree units={units} unitTypes={unitTypes} canDelete={canDelete} orgId={orgId} onAddRoot={undefined} />;
}

async function UnitTypes({ orgId }: { orgId: string }) {
  // SEC-003: the old /units/types page only required a session; the tab now needs unit-types:list.
  await guard(requireAnyPermission(["unit-types:list"]));
  return <UnitTypeTable data={await guard(getUnitTypes(orgId))} orgId={orgId} />;
}

async function Positions() {
  return <PositionsTable data={await guard(getPositions())} />;
}
