import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { getAnnouncementById, getAnnouncementFormData } from "@/server/actions/announcements";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import { EditAnnouncementForm } from "../../_components/EditAnnouncementForm";

export default async function EditAnnouncementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [session, perms] = await Promise.all([requireSession(), getMyPermissions()]);

  const announcement = await getAnnouncementById(id);
  if (!announcement) notFound();

  const isAuthor    = session.user.id === announcement.authorId;
  // D-29: нэгжийн эрхтэй бол хүрээг сервер (updateAnnouncement) шалгана
  const canManage   = perms.includes("*") || perms.includes("announcement:manage") || perms.includes("announcement:manage:unit");
  if (!isAuthor && !canManage) redirect("/forbidden");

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
