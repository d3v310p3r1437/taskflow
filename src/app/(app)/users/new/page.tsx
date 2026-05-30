import { PageHeader } from "@/components/shared";
import { UserForm } from "../_components/UserForm";

export default function NewUserPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Хэрэглэгч нэмэх"
        breadcrumbs={[
          { label: "Хэрэглэгчид", href: "/users" },
          { label: "Нэмэх" },
        ]}
      />
      <UserForm />
    </div>
  );
}
