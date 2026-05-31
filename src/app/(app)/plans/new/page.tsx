import { PageHeader } from "@/components/shared";
import { getOrgUnits } from "@/server/actions/org-units";
import { getSessionOrgId } from "@/lib/rbac";
import { PlanForm } from "../_components";

export default async function NewPlanPage() {
  const orgId = await getSessionOrgId();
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
      <PlanForm orgUnits={units.map((u) => ({ id: u.id, name: u.name }))} />
    </div>
  );
}
