import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getPlans } from "@/server/actions/plans";
import { guard } from "@/lib/rbac";
import { PlansTable } from "./_components";

export default async function PlansPage() {
  const plans = await guard(getPlans());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Төлөвлөгөөнүүд"
        description="Байгууллагын гүйцэтгэлийн төлөвлөгөөний жагсаалт"
        actions={
          <PermissionGate permission="plans:create">
            <Link
              href="/plans/new"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Нэмэх
            </Link>
          </PermissionGate>
        }
      />
      <PlansTable data={plans} />
    </div>
  );
}
