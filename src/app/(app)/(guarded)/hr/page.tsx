import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { getEmployees } from "@/server/actions/employees";
import { guard } from "@/lib/rbac";
import { EmployeesTable } from "./_components/EmployeesTable";

export default async function HrPage() {
  const employees = await guard(getEmployees());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ажилчид"
        description="Байгууллагын ажилтануудын бүртгэл"
        actions={
          <PermissionGate permission="hr:write">
            <Link
              href="/hr/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Шинэ ажилтан
            </Link>
          </PermissionGate>
        }
      />
      <EmployeesTable data={employees} />
    </div>
  );
}
