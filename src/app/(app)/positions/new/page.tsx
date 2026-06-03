import { PageHeader } from "@/components/shared";
import { getSessionOrgId, getSessionPrimaryUnitId } from "@/lib/rbac";
import { getOrgUnits } from "@/server/actions/org-units";
import { PositionForm } from "../_components/PositionForm";

export default async function NewPositionPage() {
  const [orgId, primaryUnitId] = await Promise.all([
    getSessionOrgId(),
    getSessionPrimaryUnitId(),
  ]);
  const units = await getOrgUnits(orgId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Албан тушаал нэмэх"
        breadcrumbs={[
          { label: "Албан тушаалууд", href: "/positions" },
          { label: "Нэмэх" },
        ]}
      />
      <PositionForm
        orgUnits={units.map((u) => ({ id: u.id, name: u.name }))}
        defaultOrgUnitId={primaryUnitId ?? undefined}
      />
    </div>
  );
}
