import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getAnnouncementById, getAnnouncementFormData, canManageAnnouncement } from "@/server/actions/announcements";
import { requireSession } from "@/lib/rbac";
import { EditAnnouncementForm } from "../../_components/EditAnnouncementForm";

export default async function EditAnnouncementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  await requireSession();

  const announcement = await getAnnouncementById(id);
  if (!announcement) notFound();

  // Зохиогч, байгууллагын эрх, эсвэл (D-29) аудитори нь өөрийн нэгжийн хүрээнд багтах зарлал
  if (!(await canManageAnnouncement(id))) redirect("/forbidden");

  const { units, users, allowAll } = await getAnnouncementFormData();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Зарлал засах"
        breadcrumbs={[
          { label: "Зарлал", href: "/announcements" },
          { label: announcement.title, href: `/announcements/${id}` },
          { label: "Засах" },
        ]}
      />

      <div className="mx-auto max-w-2xl">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <EditAnnouncementForm
            announcement={announcement}
            units={units}
            users={users}
            allowAll={allowAll}
          />
        </div>
      </div>
    </div>
  );
}
