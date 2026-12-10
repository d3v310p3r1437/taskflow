import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getRoles } from "@/server/actions/roles";
import { guard } from "@/lib/rbac";
import { RolesTable } from "../_components/RolesTable";

export default async function RolesPage() {
  const roles = await guard(getRoles());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Дүрүүд"
        breadcrumbs={[{ label: "Дүрүүд" }]}
        actions={
          <PermissionGate permission="roles:create">
            <Link
              href="/roles/new"
              className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Шинэ дүр
            </Link>
          </PermissionGate>
        }
      />
      <RolesTable roles={roles} />
    </div>
  );
}
