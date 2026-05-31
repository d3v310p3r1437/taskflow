import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { requireSession, isSuperAdmin, getSessionOrgId, guard } from "@/lib/rbac";
import { getUnitTypes } from "@/server/actions/unit-types";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { UnitTypeTable } from "./_components/UnitTypeTable";
import { OrgPickerSelect } from "../_components/OrgPickerSelect";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ org?: string }>;
}

export default async function UnitTypesPage({ searchParams }: Props) {
  const { org: orgParam } = await searchParams;

  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);

  const orgId = superAdmin
    ? (orgParam ?? null)
    : await getSessionOrgId();

  const allOrgs = superAdmin ? await getOrganizationsLight() : [];
  const unitTypes = orgId ? await guard(getUnitTypes(orgId)) : [];

  const newHref = `/units/types/new${orgId ? `?org=${orgId}` : ""}`;

  return (
    <div>
      <PageHeader
        title="Нэгжийн төрлүүд"
        description="Байгууллагын нэгжийн төрлүүдийг удирдах"
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Нэгжийн бүтэц", href: orgId ? `/units?org=${orgId}` : "/units" },
          { label: "Нэгжийн төрлүүд" },
        ]}
        actions={
          orgId ? (
            <PermissionGate permission="unit-types:create">
              <Link
                href={newHref}
                className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                Төрөл нэмэх
              </Link>
            </PermissionGate>
          ) : undefined
        }
      />

      {superAdmin && (
        <div className="mb-4">
          <Suspense>
            <OrgPickerSelect orgs={allOrgs} currentOrgId={orgId} basePath="/units/types" />
          </Suspense>
        </div>
      )}

      {!orgId ? (
        <p className="text-sm text-muted-foreground">Байгууллага сонгоно уу.</p>
      ) : (
        <UnitTypeTable data={unitTypes} orgId={orgId} />
      )}
    </div>
  );
}
