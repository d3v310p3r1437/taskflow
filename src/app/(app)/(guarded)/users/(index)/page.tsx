import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getUsers } from "@/server/actions/users";
import { guard } from "@/lib/rbac";
import { UsersTable } from "../_components/UsersTable";

export default async function UsersPage() {
  const userList = await guard(getUsers());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хэрэглэгчид"
        description="Нэвтрэх эрх, дүр, нууц үг — ажилтныг Хүний нөөцөөс бүртгэнэ"
        actions={
          <PermissionGate permission="users:create">
            <Link
              href="/users/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Нэвтрэх эрх нэмэх
            </Link>
          </PermissionGate>
        }
      />
      <UsersTable data={userList} />
    </div>
  );
}
