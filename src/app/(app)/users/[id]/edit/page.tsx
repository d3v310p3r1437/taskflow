import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getUserById } from "@/server/actions/users";
import { getUserAssignments } from "@/server/actions/assignments";
import { getOrgUnits } from "@/server/actions/org-units";
import { getPositions } from "@/server/actions/positions";
import { getUserRoles, getRoles } from "@/server/actions/roles";
import { guard } from "@/lib/rbac";
import { UserForm } from "../../_components/UserForm";
import { AssignmentsSection } from "./_components/AssignmentsSection";
import { UserRolesSection } from "./_components/UserRolesSection";

interface Props { params: Promise<{ id: string }> }

export default async function EditUserPage({ params }: Props) {
  const { id } = await params;

  const user = await guard(getUserById(id));
  if (!user) notFound();

  const [assignments, allUnits, allPositions, userRoles, allRoles] = await guard(
    Promise.all([
      getUserAssignments(id),
      getOrgUnits(user.organizationId),
      getPositions(),
      getUserRoles(id),
      getRoles(),
    ])
  );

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
      <UserRolesSection
        userId={id}
        initialUserRoles={userRoles}
        availableRoles={allRoles.map((r) => ({
          id: r.id,
          name: r.name,
          isSystem: r.isSystem,
          description: r.description,
        }))}
      />
    </div>
  );
}
