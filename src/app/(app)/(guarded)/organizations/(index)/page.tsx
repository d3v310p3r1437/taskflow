import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getOrganizations } from "@/server/actions/organizations";
import { requireSession, isSuperAdmin, guard } from "@/lib/rbac";
import { OrganizationsTable } from "../_components/OrganizationsTable";

export const dynamic = "force-dynamic";

export default async function OrganizationsPage() {
  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgs = await guard(getOrganizations());

  return (
    <div>
      <PageHeader
        title="Байгууллагууд"
        description="Системд бүртгэлтэй байгууллагуудын жагсаалт"
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Байгууллагууд" },
        ]}
        actions={
          <PermissionGate permission="organizations:create">
            <Link
              href="/organizations/new"
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Нэмэх
            </Link>
          </PermissionGate>
        }
      />
      <OrganizationsTable data={orgs} canToggle={superAdmin} />
    </div>
  );
}
