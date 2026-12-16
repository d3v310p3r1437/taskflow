import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { guard, requirePermission } from "@/lib/rbac";
import { getOrganizationById } from "@/server/actions/organizations";
import { getOrganizationModules } from "@/server/actions/organization-modules";
import { ModulesClient } from "./_components/ModulesClient";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function OrganizationModulesPage({ params }: Props) {
  const { id } = await params;
  await guard(requirePermission("organizations:modules"));
  const org = await guard(getOrganizationById(id));
  if (!org) notFound();
  const modules = await guard(getOrganizationModules({ id }));

  return (
    <div>
      <PageHeader
        title="Модулиуд"
        description={`${org.name} — модулийг асаах/унтраах. Унтраасан модуль хэрэглэгчдээс нуугдаж, ажил нь хөлддөг; өгөгдөл устахгүй.`}
        breadcrumbs={[
          { label: "Хяналтын самбар", href: "/dashboard" },
          { label: "Байгууллагууд", href: "/organizations" },
          { label: org.name },
          { label: "Модулиуд" },
        ]}
      />
      <ModulesClient organizationId={id} initial={modules} />
    </div>
  );
}
