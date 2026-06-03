import { PageHeader } from "@/components/shared";
import { getOrgUnits } from "@/server/actions/org-units";
import { getSessionOrgId, getSessionPrimaryUnitId } from "@/lib/rbac";
import { PlanForm } from "../_components";

export default async function NewPlanPage() {
  const [orgId, primaryUnitId] = await Promise.all([
    getSessionOrgId(),
    getSessionPrimaryUnitId(),
  ]);
  const units = await getOrgUnits(orgId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Төлөвлөгөө нэмэх"
        breadcrumbs={[
          { label: "Төлөвлөгөөнүүд", href: "/plans" },
          { label: "Нэмэх" },
        ]}
      />
      <PlanForm
        orgUnits={units.map((u) => ({ id: u.id, name: u.name }))}
        defaultOrgUnitId={primaryUnitId ?? undefined}
      />
    </div>
  );
}
