import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { guard, requirePermission } from "@/lib/rbac";
import { getOrganizationById } from "@/server/actions/organizations";
import { OrganizationForm } from "../../_components/OrganizationForm";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditOrganizationPage({ params }: Props) {
  const { id } = await params;
  // SEC-002: the page checks permission first so a denied user gets /forbidden, not a 500.
  await guard(requirePermission("organizations:update"));
  const org = await guard(getOrganizationById(id));

  if (!org) notFound();

  return (
    <div>
      <PageHeader
        title="Байгууллага засах"
        description={org.name}
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Байгууллагууд", href: "/organizations" },
          { label: "Засах" },
        ]}
      />
      <OrganizationForm org={org} />
    </div>
  );
}
