import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { guard, requirePermission } from "@/lib/rbac";
import { getRoleById, getAllPermissions } from "@/server/actions/roles";
import { RoleForm } from "../../_components/RoleForm";
import { PermissionsSection } from "./_components/PermissionsSection";

interface Props { params: Promise<{ id: string }> }

export default async function EditRolePage({ params }: Props) {
  const { id } = await params;

  // SEC-002: the roles table links here only for roles:update holders; enforce the same on the page.
  await guard(requirePermission("roles:update"));
  const [role, allPermissions] = await guard(Promise.all([
    getRoleById(id),
    getAllPermissions(),
  ]));

  if (!role) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Дүр засах"
        breadcrumbs={[
          { label: "Дүрүүд", href: "/roles" },
          { label: role.name },
        ]}
      />

      {role.isSystem ? (
        <>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800/40 dark:bg-amber-900/20 dark:text-amber-300">
            Системийн дүрийг засах боломжгүй. Эрхийн тохиргоог зөвхөн харах боломжтой.
          </div>
          <PermissionsSection
            roleId={role.id}
            allPermissions={allPermissions}
            currentPermissionIds={role.permissionIds}
            readOnly
          />
        </>
      ) : (
        <>
          <div className="rounded-lg border border-border bg-card p-6">
            <RoleForm role={role} />
          </div>
          <PermissionsSection
            roleId={role.id}
            allPermissions={allPermissions}
            currentPermissionIds={role.permissionIds}
          />
        </>
      )}
    </div>
  );
}
