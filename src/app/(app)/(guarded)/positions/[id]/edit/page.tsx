import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getSessionOrgId } from "@/lib/rbac";
import { getOrgUnits } from "@/server/actions/org-units";
import { getPositionById } from "@/server/actions/positions";
import { PositionForm } from "../../_components/PositionForm";

interface Props { params: Promise<{ id: string }> }

export default async function EditPositionPage({ params }: Props) {
  const { id } = await params;
  const [position, orgId] = await Promise.all([
    getPositionById(id),
    getSessionOrgId(),
  ]);
  if (!position) notFound();

  const units = await getOrgUnits(orgId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Албан тушаал засах"
        breadcrumbs={[
          { label: "Албан тушаалууд", href: "/positions" },
          { label: position.name },
        ]}
      />
      <PositionForm
        position={position}
        orgUnits={units.map((u) => ({ id: u.id, name: u.name }))}
      />
    </div>
  );
}
