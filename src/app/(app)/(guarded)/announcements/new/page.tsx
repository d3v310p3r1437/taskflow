import { PageHeader } from "@/components/shared";
import { guard } from "@/lib/rbac";
import { getAnnouncementFormData } from "@/server/actions/announcements";
import { NewAnnouncementForm } from "../_components/NewAnnouncementForm";

export default async function NewAnnouncementPage() {
  const { units, users } = await guard(getAnnouncementFormData());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Зарлал нийтлэх"
        description="Байгууллагын мэдэгдэл, зарлал үүсгэх"
        breadcrumbs={[
          { label: "Зарлал", href: "/announcements" },
          { label: "Шинэ зарлал" },
        ]}
      />
      <div className="mx-auto max-w-2xl">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <NewAnnouncementForm units={units} users={users} />
        </div>
      </div>
    </div>
  );
}
