import { Suspense } from "react";
import Link from "next/link";
import { Plus, Settings2 } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { requireSession, isSuperAdmin, getSessionOrgId, guard } from "@/lib/rbac";
import { getOrgUnitsWithCounts } from "@/server/actions/org-units";
import { getUnitTypes } from "@/server/actions/unit-types";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { OrgUnitTree } from "./_components/OrgUnitTree";
import { OrgPickerSelect } from "./_components/OrgPickerSelect";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ org?: string }>;
}

export default async function UnitsPage({ searchParams }: Props) {
  const { org: orgParam } = await searchParams;

  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);

  const orgId = superAdmin
    ? (orgParam ?? null)
    : await getSessionOrgId();

  const allOrgs = superAdmin ? await getOrganizationsLight() : [];

  const [units, unitTypes] = orgId
    ? await guard(Promise.all([getOrgUnitsWithCounts(orgId), getUnitTypes(orgId)]))
    : [[], []];

  const newUnitHref = `/units/new${orgId ? `?org=${orgId}` : ""}`;
  const typesHref = `/units/types${orgId ? `?org=${orgId}` : ""}`;

  return (
    <div>
      <PageHeader
        title="Нэгжийн бүтэц"
        description="Байгууллагын нэгжүүдийн шатлалт бүтэц"
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Нэгжийн бүтэц" },
        ]}
        actions={
          orgId ? (
            <div className="flex items-center gap-2">
              <PermissionGate permission="unit-types:list">
                <Link
                  href={typesHref}
                  className="flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Settings2 className="h-4 w-4" />
                  Нэгжийн төрлүүд
                </Link>
              </PermissionGate>
              <PermissionGate permission="units:create">
                <Link
                  href={newUnitHref}
                  className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Plus className="h-4 w-4" />
                  Нэгж нэмэх
                </Link>
              </PermissionGate>
            </div>
          ) : undefined
        }
      />

      {superAdmin && (
        <div className="mb-4">
          <Suspense>
            <OrgPickerSelect orgs={allOrgs} currentOrgId={orgId} />
          </Suspense>
        </div>
      )}

      {!orgId ? (
        <p className="text-sm text-muted-foreground">
          Байгууллага сонгоно уу.
        </p>
      ) : (
        <OrgUnitTree
          units={units}
          unitTypes={unitTypes}
          canDelete={superAdmin}
          orgId={orgId}
          onAddRoot={undefined}
        />
      )}
    </div>
  );
}
