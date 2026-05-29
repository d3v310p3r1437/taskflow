import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { getOrgUnits } from "@/server/actions/org-units";
import { OrgUnitForm } from "../_components/OrgUnitForm";

interface Props {
  searchParams: Promise<{ org?: string; parent?: string }>;
}

export default async function NewUnitPage({ searchParams }: Props) {
  const { org: orgParam, parent: parentParam } = await searchParams;

  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);

  const organizationId = superAdmin
    ? (orgParam ?? await getSessionOrgId())
    : await getSessionOrgId();

  if (!organizationId) redirect("/units");

  const allUnits = await getOrgUnits(organizationId);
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
        organizationId={organizationId}
        defaultParentId={parentParam ?? null}
        returnUrl={returnUrl}
      />
    </div>
  );
}
