import { PageHeader } from "@/components/shared";
import { guard, requirePermission } from "@/lib/rbac";
import { NewMeetingForm } from "./_components/NewMeetingForm";

export default async function NewMeetingPage() {
  await guard(requirePermission("meeting:manage"));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ хурал"
        description="Хурал үүсгэж хурлын үүрэг хуваарилах"
        breadcrumbs={[
          { label: "Хурлын үүрэг", href: "/meetings" },
          { label: "Шинэ хурал" },
        ]}
      />
      <div className="mx-auto max-w-2xl">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <NewMeetingForm />
        </div>
      </div>
    </div>
  );
}
