import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getUserById } from "@/server/actions/users";
import { getUserAssignments } from "@/server/actions/assignments";
import { getOrgUnits } from "@/server/actions/org-units";
import { getPositions } from "@/server/actions/positions";
import { UserForm } from "../../_components/UserForm";
import { AssignmentsSection } from "./_components/AssignmentsSection";

interface Props { params: Promise<{ id: string }> }

export default async function EditUserPage({ params }: Props) {
  const { id } = await params;
  const user = await getUserById(id);
  if (!user) notFound();

  const [assignments, allUnits, allPositions] = await Promise.all([
    getUserAssignments(id),
    getOrgUnits(user.organizationId),
    getPositions(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хэрэглэгч засах"
        breadcrumbs={[
          { label: "Хэрэглэгчид", href: "/users" },
          { label: `${user.lastName} ${user.firstName}` },
        ]}
      />
      <UserForm user={user} />
      <AssignmentsSection
        userId={id}
        initialAssignments={assignments}
        orgUnits={allUnits}
        positions={allPositions.map((p) => ({
          id: p.id,
          orgUnitId: p.orgUnitId,
          name: p.name,
        }))}
      />
    </div>
  );
}
