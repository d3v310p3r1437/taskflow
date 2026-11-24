import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getSessionOrgId, guard, requirePermission } from "@/lib/rbac";
import { getOrgUnits } from "@/server/actions/org-units";
import { getPositionById, getPositions } from "@/server/actions/positions";
import { PositionForm } from "../../_components/PositionForm";

interface Props { params: Promise<{ id: string }> }

export default async function EditPositionPage({ params }: Props) {
  const { id } = await params;
  // SEC-002: permission first; every loader inside guard() so a denial is /forbidden, not a 500.
  await guard(requirePermission("positions:update"));
  const [position, orgId] = await guard(Promise.all([
    getPositionById(id),
    getSessionOrgId(),
  ]));
  if (!position) notFound();

  const [units, allPositions] = await guard(Promise.all([
    getOrgUnits(orgId),
    getPositions(),
  ]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Албан тушаал засах"
        breadcrumbs={[
          { label: "Албан тушаалууд", href: "/units?tab=positions" },
          { label: position.name },
        ]}
      />
      <PositionForm
        position={position}
        orgUnits={units.map((u) => ({ id: u.id, name: u.name }))}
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
