import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requirePermission, isSuperAdmin, getSessionOrgId, guard } from "@/lib/rbac";
import { getOrgUnitById, getOrgUnits } from "@/server/actions/org-units";
import { getUnitTypes } from "@/server/actions/unit-types";
import { OrgUnitForm } from "../../_components/OrgUnitForm";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ org?: string }>;
}

export default async function EditUnitPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { org: orgParam } = await searchParams;

  // SEC-002: permission first; loaders inside guard() so a denial is /forbidden, not a 500.
  const session = await guard(requirePermission("units:update"));
  const superAdmin = await isSuperAdmin(session.user.id);

  const unit = await guard(getOrgUnitById(id));
  if (!unit) notFound();

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (unit.organizationId !== orgId) notFound();
  }

  const [allUnits, unitTypes] = await guard(Promise.all([
    getOrgUnits(unit.organizationId),
    getUnitTypes(unit.organizationId),
  ]));

  const returnUrl = `/units${orgParam ? `?org=${orgParam}` : superAdmin ? `?org=${unit.organizationId}` : ""}`;

  return (
    <div>
      <PageHeader
        title="Нэгж засах"
        description={unit.name}
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Нэгжийн бүтэц", href: returnUrl },
          { label: "Засах" },
        ]}
      />
      <OrgUnitForm
        unit={unit}
        allUnits={allUnits}
        unitTypes={unitTypes}
        organizationId={unit.organizationId}
        returnUrl={returnUrl}
      />
    </div>
  );
}
