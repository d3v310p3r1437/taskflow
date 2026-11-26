import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { PageHeader } from "@/components/shared";
import { getUserById } from "@/server/actions/users";
import { getUserAssignments } from "@/server/actions/assignments";
import { getOrgUnits } from "@/server/actions/org-units";
import { getPositions } from "@/server/actions/positions";
import { getUserRoles, getRoles, getUserEffectivePermissions } from "@/server/actions/roles";
import { getOrganizationsLight } from "@/server/actions/organizations";
import { guard, requirePermission, isSuperAdmin } from "@/lib/rbac";
import { withOrg } from "@/db/with-org";
import { employeeProfiles } from "@/db/schema";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { UserForm } from "../../_components/UserForm";
import { AssignmentsSection } from "./_components/AssignmentsSection";
import { UserRolesSection } from "./_components/UserRolesSection";
import { PasswordResetSection } from "./_components/PasswordResetSection";
import { LockoutSection } from "./_components/LockoutSection";
import { EffectivePermissionsSection } from "./_components/EffectivePermissionsSection";
import { isLocked } from "@/lib/auth/lockout";

interface Props { params: Promise<{ id: string }> }

export default async function EditUserPage({ params }: Props) {
  const { id } = await params;

  const session = await guard(requirePermission("users:update"));
  const superAdmin = await isSuperAdmin(session.user.id);

  const user = await guard(getUserById(id));
  if (!user) notFound();

  const [assignments, allUnits, allPositions, userRoles, allRoles, orgOptions, hrProfileRow, effectivePerms] = await guard(
    Promise.all([
      getUserAssignments(id),
      getOrgUnits(user.organizationId),
      getPositions(),
      getUserRoles(id),
      getRoles(),
      superAdmin ? getOrganizationsLight() : Promise.resolve([]),
      withOrg(user.organizationId, (tx) =>
        tx.select({ id: employeeProfiles.id }).from(employeeProfiles).where(eq(employeeProfiles.userId, id)).limit(1)),
      getUserEffectivePermissions(id),
    ])
  );

  const hasHrProfile    = hrProfileRow.length > 0;
  const canEditAssignment = superAdmin || !hasHrProfile;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хэрэглэгч засах"
        breadcrumbs={[
          { label: "Хэрэглэгчид", href: "/users" },
          { label: `${user.lastName} ${user.firstName}` },
        ]}
      />
      <UserForm user={user} isSuperAdmin={superAdmin} organizations={orgOptions} />
      {user.lockedUntil && isLocked(user.lockedUntil) && (
        <PermissionGate permission="users:update">
          <LockoutSection userId={id} userName={`${user.lastName} ${user.firstName}`} lockedUntil={user.lockedUntil.toISOString()} />
        </PermissionGate>
      )}
      <PermissionGate permission="users:update">
        <PasswordResetSection
          userId={id}
          userName={`${user.lastName} ${user.firstName}`}
        />
      </PermissionGate>
      <AssignmentsSection
        userId={id}
        initialAssignments={assignments}
        orgUnits={allUnits}
        positions={allPositions.map((p) => ({
          id: p.id,
          orgUnitId: p.orgUnitId,
          name: p.name,
        }))}
        canEdit={canEditAssignment}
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
      <EffectivePermissionsSection permissions={effectivePerms} />
    </div>
  );
}
