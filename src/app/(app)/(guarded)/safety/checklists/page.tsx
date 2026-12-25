import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { listChecklists } from "@/lib/safety/inspections";
import { resolveSafetyAccess } from "@/lib/safety/scope";

export default async function ChecklistsPage() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  if (!(await resolveSafetyAccess(session.user.id, orgId)).manage) redirect("/forbidden");
  const sheets = await listChecklists(orgId);
  return (
    <div className="space-y-6">
      <PageHeader title="Хяналтын хуудас" description="Үзлэгт хэрэглэх асуултуудаа байгууллага өөрөө бичнэ. Засвар нь зөвхөн дараагийн үзлэгт хамаарна."
        breadcrumbs={[{ label: "ХАБЭА-н үзлэг", href: "/safety/inspections" }, { label: "Хяналтын хуудас" }]}
        actions={<Link href="/safety/checklists/new" className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"><Plus className="size-4" /> Шинэ хуудас</Link>} />
      {sheets.length === 0 ? <EmptyState title="Хяналтын хуудас алга" description="Танайд хэрэглэдэг маягтын асуултуудыг хуулж оруулахад болно." /> : (
        <ul className="space-y-3" data-testid="checklists">
          {sheets.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-card p-4">
              <div className="min-w-0">
                <Link href={`/safety/checklists/${s.id}`} className="break-words font-medium hover:text-primary hover:underline">{s.title}</Link>
                <p className="mt-1 text-sm text-muted-foreground">{s.questions} асуулт · {s.inspections} үзлэг хийсэн</p>
              </div>
              <StatusBadge variant={s.isActive ? "success" : "neutral"} label={s.isActive ? "Идэвхтэй" : "Идэвхгүй"} dot />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
