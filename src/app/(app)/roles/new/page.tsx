import { PageHeader } from "@/components/shared";
import { RoleForm } from "../_components/RoleForm";

export default function NewRolePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ дүр"
        breadcrumbs={[
          { label: "Дүрүүд", href: "/roles" },
          { label: "Шинэ дүр" },
        ]}
      />
      <div className="rounded-lg border border-border bg-card p-6">
        <RoleForm />
      </div>
    </div>
  );
}
