import { PageHeader } from "@/components/shared";
import { requirePermission, isSuperAdmin, guard } from "@/lib/rbac";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { UserForm } from "../_components/UserForm";

export default async function NewUserPage() {
  // SEC-003: the form was reachable by URL without users:create.
  const session = await guard(requirePermission("users:create"));
  const superAdmin = await isSuperAdmin(session.user.id);
  const organizations = superAdmin ? await guard(getOrganizationsLight()) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хэрэглэгч нэмэх"
        breadcrumbs={[
          { label: "Хэрэглэгчид", href: "/users" },
          { label: "Нэмэх" },
        ]}
      />
      <UserForm isSuperAdmin={superAdmin} organizations={organizations} />
    </div>
  );
}
