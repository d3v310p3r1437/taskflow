import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { getUnitTypeById } from "@/server/actions/unit-types";
import { UnitTypeForm } from "../../_components/UnitTypeForm";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ org?: string }>;
}

export default async function EditUnitTypePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { org: orgParam } = await searchParams;

  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);

  const unitType = await getUnitTypeById(id);
  if (!unitType) notFound();

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (unitType.organizationId !== orgId) notFound();
  }

  const returnUrl = `/units/types${orgParam ? `?org=${orgParam}` : superAdmin ? `?org=${unitType.organizationId}` : ""}`;

  return (
    <div>
      <PageHeader
        title="Нэгжийн төрөл засах"
        description={unitType.name}
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Нэгжийн бүтэц", href: orgParam ? `/units?org=${orgParam}` : "/units" },
          { label: "Нэгжийн төрлүүд", href: returnUrl },
          { label: "Засах" },
        ]}
      />
      <UnitTypeForm
        unitType={unitType}
        organizationId={unitType.organizationId}
        returnUrl={returnUrl}
      />
    </div>
  );
}
