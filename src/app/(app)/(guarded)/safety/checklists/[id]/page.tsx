import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { getChecklist } from "@/lib/safety/inspections";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { ChecklistForm } from "../../_components/ChecklistForm";

export default async function ChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  if (!(await resolveSafetyAccess(session.user.id, orgId)).manage) redirect("/forbidden");
  const c = z.string().uuid().safeParse(id).success ? await getChecklist(orgId, id) : null;
  if (!c) notFound();
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={c.title} description="Засвар нь зөвхөн дараагийн үзлэгт хамаарна. Эхэлсэн, дууссан үзлэгийн асуулт өөрчлөгдөхгүй."
        breadcrumbs={[{ label: "ХАБЭА-н үзлэг", href: "/safety/inspections" }, { label: "Хяналтын хуудас", href: "/safety/checklists" }, { label: c.title }]} />
      <ChecklistForm sheet={c} />
    </div>
  );
}
