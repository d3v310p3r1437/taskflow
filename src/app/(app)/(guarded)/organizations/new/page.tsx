import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession, isSuperAdmin } from "@/lib/rbac";
import { OrganizationForm } from "../_components/OrganizationForm";

export default async function NewOrganizationPage() {
  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);

  // Only super-admin can create organizations
  if (!superAdmin) redirect("/organizations");

  return (
    <div>
      <PageHeader
        title="Байгууллага нэмэх"
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Байгууллагууд", href: "/organizations" },
          { label: "Нэмэх" },
        ]}
      />
      <OrganizationForm />
    </div>
  );
}
