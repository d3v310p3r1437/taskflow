import { guard, requirePermission } from "@/lib/rbac";
import { PageHeader } from "@/components/shared";
import { EmployeeForm } from "../_components/EmployeeForm";

export default async function NewEmployeePage() {
  await guard(requirePermission("hr:write")); // HR-014: /forbidden instead of a 500

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ ажилтан бүртгэх"
        description="Ажилтаны хувийн болон холбоо барих мэдээллийг бөглөнө үү"
      />
      <EmployeeForm />
    </div>
  );
}
