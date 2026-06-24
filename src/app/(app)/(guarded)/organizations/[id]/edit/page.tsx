import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getOrganizationById } from "@/server/actions/organizations";
import { OrganizationForm } from "../../_components/OrganizationForm";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditOrganizationPage({ params }: Props) {
  const { id } = await params;
  const org = await getOrganizationById(id);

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
