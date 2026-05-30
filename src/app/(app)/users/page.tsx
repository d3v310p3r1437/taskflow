import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { getUsers } from "@/server/actions/users";
import { UsersTable } from "./_components/UsersTable";

export default async function UsersPage() {
  const userList = await getUsers();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хэрэглэгчид"
        description="Байгууллагын хэрэглэгчдийн жагсаалт"
        actions={
          <Link
            href="/users/new"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Нэмэх
          </Link>
        }
      />
      <UsersTable data={userList} />
    </div>
  );
}
