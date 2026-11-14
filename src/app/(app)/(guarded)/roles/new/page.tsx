import { PageHeader } from "@/components/shared";
import { guard, isSuperAdmin, requirePermission } from "@/lib/rbac";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { RoleForm } from "../_components/RoleForm";

export default async function NewRolePage() {
  const session = await guard(requirePermission("roles:create"));
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgs = superAdmin ? await guard(getOrganizationsLight()) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ дүр"
        breadcrumbs={[
          { label: "Дүрүүд", href: "/roles" },
          { label: "Шинэ дүр" },
        ]}
      />
      <div className="rounded-lg border border-border bg-card p-6">
        <RoleForm isSuperAdmin={superAdmin} orgs={orgs} />
      </div>
    </div>
  );
}
