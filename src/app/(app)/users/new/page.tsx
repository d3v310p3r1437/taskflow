import { PageHeader } from "@/components/shared";
import { requireSession, isSuperAdmin } from "@/lib/rbac";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { UserForm } from "../_components/UserForm";

export default async function NewUserPage() {
  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);
  const organizations = superAdmin ? await getOrganizationsLight() : [];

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
