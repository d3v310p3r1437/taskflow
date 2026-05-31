import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getPositions } from "@/server/actions/positions";
import { guard } from "@/lib/rbac";
import { PositionsTable } from "./_components/PositionsTable";

export default async function PositionsPage() {
  const positions = await guard(getPositions());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Албан тушаалууд"
        description="Байгууллагын албан тушаалын жагсаалт"
        actions={
          <PermissionGate permission="positions:create">
            <Link
              href="/positions/new"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Нэмэх
            </Link>
          </PermissionGate>
        }
      />
      <PositionsTable data={positions} />
    </div>
  );
}
