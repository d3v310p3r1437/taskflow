import { notFound } from "next/navigation";
import { getEmployeeById } from "@/server/actions/employees";
import { guard, requirePermission } from "@/lib/rbac";
import { PageHeader } from "@/components/shared";
import { EmployeeForm } from "../../_components/EmployeeForm";

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await guard(requirePermission("hr:write").then(() => undefined));
  const employee = await guard(getEmployeeById(id));
  if (!employee) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${employee.lastName} ${employee.firstName} — засах`}
        description="Ажилтаны мэдээллийг шинэчлэнэ үү"
      />
      <EmployeeForm employee={employee} />
    </div>
  );
}
