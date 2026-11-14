import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requirePermission, isSuperAdmin, getSessionOrgId, guard } from "@/lib/rbac";
import { getOrgUnits } from "@/server/actions/org-units";
import { getUnitTypes } from "@/server/actions/unit-types";
import { OrgUnitForm } from "../_components/OrgUnitForm";

interface Props {
  searchParams: Promise<{ org?: string; parent?: string }>;
}

export default async function NewUnitPage({ searchParams }: Props) {
  const { org: orgParam, parent: parentParam } = await searchParams;

  // SEC-003 / ORG-007: check units:create, not only the list permission the loaders need.
  const session = await guard(requirePermission("units:create"));
  const superAdmin = await isSuperAdmin(session.user.id);

  const organizationId = superAdmin
    ? (orgParam ?? await getSessionOrgId())
    : await getSessionOrgId();

  if (!organizationId) redirect("/units");

  const [allUnits, unitTypes] = await guard(Promise.all([
    getOrgUnits(organizationId),
    getUnitTypes(organizationId),
  ]));

  const returnUrl = `/units${orgParam ? `?org=${orgParam}` : ""}`;

  return (
    <div>
      <PageHeader
        title="Нэгж нэмэх"
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Нэгжийн бүтэц", href: returnUrl },
          { label: "Нэмэх" },
        ]}
      />
      <OrgUnitForm
        allUnits={allUnits}
        unitTypes={unitTypes}
        organizationId={organizationId}
        defaultParentId={parentParam ?? null}
        returnUrl={returnUrl}
      />
    </div>
  );
}
