import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getUserById } from "@/server/actions/users";
import { UserForm } from "../../_components/UserForm";

interface Props { params: Promise<{ id: string }> }

export default async function EditUserPage({ params }: Props) {
  const { id } = await params;
  const user = await getUserById(id);
  if (!user) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Хэрэглэгч засах"
        breadcrumbs={[
          { label: "Хэрэглэгчид", href: "/users" },
          { label: `${user.lastName} ${user.firstName}` },
        ]}
      />
      <UserForm user={user} />
    </div>
  );
}
