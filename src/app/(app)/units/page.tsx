import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { getOrgUnits } from "@/server/actions/org-units";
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

  // Resolve which org to show
  const orgId = superAdmin
    ? (orgParam ?? null)
    : await getSessionOrgId();

  // Super-admin needs org list for the picker
  const allOrgs = superAdmin ? await getOrganizationsLight() : [];

  const units = orgId ? await getOrgUnits(orgId) : [];

  const newUnitHref = `/units/new${orgId ? `?org=${orgId}` : ""}`;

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
            <Link
              href={newUnitHref}
              className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Нэгж нэмэх
            </Link>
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
          canDelete={superAdmin}
          orgId={orgId}
          onAddRoot={undefined}
        />
      )}
    </div>
  );
}
