import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { ChecklistForm } from "../../_components/ChecklistForm";

export default async function NewChecklistPage() {
  const session = await requireSession();
  if (!(await resolveSafetyAccess(session.user.id, await getSessionOrgId())).manage) redirect("/forbidden");
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Шинэ хяналтын хуудас" breadcrumbs={[{ label: "ХАБЭА-н үзлэг", href: "/safety/inspections" }, { label: "Хяналтын хуудас", href: "/safety/checklists" }, { label: "Шинэ" }]} />
      <ChecklistForm />
    </div>
  );
}
