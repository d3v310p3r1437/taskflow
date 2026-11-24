import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requirePermission, isSuperAdmin, getSessionOrgId, guard } from "@/lib/rbac";
import { UnitTypeForm } from "../_components/UnitTypeForm";

interface Props {
  searchParams: Promise<{ org?: string }>;
}

export default async function NewUnitTypePage({ searchParams }: Props) {
  const { org: orgParam } = await searchParams;

  // SEC-003: the form was reachable by URL without unit-types:create.
  const session = await guard(requirePermission("unit-types:create"));
  const superAdmin = await isSuperAdmin(session.user.id);

  const organizationId = superAdmin
    ? (orgParam ?? await getSessionOrgId())
    : await getSessionOrgId();

  if (!organizationId) redirect("/units?tab=types");

  const returnUrl = `/units?tab=types${orgParam ? `&org=${orgParam}` : ""}`;

  return (
    <div>
      <PageHeader
        title="Нэгжийн төрөл нэмэх"
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Нэгжийн бүтэц", href: orgParam ? `/units?org=${orgParam}` : "/units" },
          { label: "Нэгжийн төрлүүд", href: returnUrl },
          { label: "Нэмэх" },
        ]}
      />
      <UnitTypeForm organizationId={organizationId} returnUrl={returnUrl} />
    </div>
  );
}
