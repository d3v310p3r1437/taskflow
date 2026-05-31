import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getPlanById } from "@/server/actions/plans";
import { getOrgUnits } from "@/server/actions/org-units";
import { guard, getSessionOrgId } from "@/lib/rbac";
import { PlanForm } from "../../_components";
import { StatusActions } from "../../_components";

interface EditPlanPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditPlanPage({ params }: EditPlanPageProps) {
  const { id } = await params;
  const [plan, orgId] = await Promise.all([
    guard(getPlanById(id)),
    getSessionOrgId(),
  ]);

  if (!plan) notFound();

  const units = await getOrgUnits(orgId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Төлөвлөгөө засах"
        breadcrumbs={[
          { label: "Төлөвлөгөөнүүд", href: "/plans" },
          { label: plan.title },
        ]}
        actions={
          <StatusActions
            planId={plan.id}
            currentStatus={plan.status}
          />
        }
      />
      <PlanForm
        plan={{
          ...plan,
          startDate: typeof plan.startDate === "string" ? plan.startDate : String(plan.startDate),
          endDate:   typeof plan.endDate   === "string" ? plan.endDate   : String(plan.endDate),
        }}
        orgUnits={units.map((u) => ({ id: u.id, name: u.name }))}
      />
    </div>
  );
}
