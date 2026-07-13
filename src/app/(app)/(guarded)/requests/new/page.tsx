import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getOrgUsersForRequest } from "@/server/actions/service-requests";
import { NewRequestForm } from "../_components/NewRequestForm";

export default async function NewRequestPage() {
  await requireSession();

  const result = await getOrgUsersForRequest();
  if (!result.ok) redirect("/requests");

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader
        title="Шинэ хүсэлт илгээх"
        description="Хамт олондоо үйлчилгээний хүсэлт илгээнэ үү."
        breadcrumbs={[
          { label: "Үйлчилгээний хүсэлт", href: "/requests" },
          { label: "Шинэ хүсэлт" },
        ]}
      />

      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <NewRequestForm orgUsers={result.data} />
      </div>
    </div>
  );
}
