import { PageHeader } from "@/components/shared";
import { getSessionOrgId, getSessionPrimaryUnitId, guard, requirePermission } from "@/lib/rbac";
import { getOrgUnits } from "@/server/actions/org-units";
import { getPositions } from "@/server/actions/positions";
import { PositionForm } from "../_components/PositionForm";

export default async function NewPositionPage() {
  // SEC-002: permission first; every loader inside guard() so a denial is /forbidden, not a 500.
  await guard(requirePermission("positions:create"));
  const [orgId, primaryUnitId] = await Promise.all([
    getSessionOrgId(),
    getSessionPrimaryUnitId(),
  ]);
  const [units, allPositions] = await guard(Promise.all([
    getOrgUnits(orgId),
    getPositions(),
  ]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Албан тушаал нэмэх"
        breadcrumbs={[
          { label: "Албан тушаалууд", href: "/units?tab=positions" },
          { label: "Нэмэх" },
        ]}
      />
      <PositionForm
        orgUnits={units.map((u) => ({ id: u.id, name: u.name }))}
        defaultOrgUnitId={primaryUnitId ?? undefined}
        allPositions={allPositions.map((p) => ({
          id: p.id,
          name: p.name,
          orgUnitId: p.orgUnitId,
          sortOrder: p.sortOrder,
        }))}
      />
    </div>
  );
}
