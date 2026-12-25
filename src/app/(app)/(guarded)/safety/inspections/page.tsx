import Link from "next/link";
import { redirect } from "next/navigation";
import { ListChecks, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { canInspect } from "@/lib/safety/inspection-rules";
import { INSPECTION_LIST_LIMIT, listInspections } from "@/lib/safety/inspections";
import { resolveSafetyAccess } from "@/lib/safety/scope";
import { InspectionTable } from "../_components/InspectionTable";

/** MP-22 part B: workplace inspections with the organization's own check sheets. */
export default async function InspectionsPage() {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const access = await resolveSafetyAccess(session.user.id, orgId);
  if (!canInspect(access)) redirect("/forbidden");
  const rows = await listInspections({ orgId, userId: session.user.id, access });
  return (
    <div className="space-y-6">
      <PageHeader title="ХАБЭА-н үзлэг" description="Байгууллагын өөрийн хяналтын хуудсаар ажлын байранд үзлэг хийж, илэрсэн зөрчилд залруулах арга хэмжээ өгнө. Дотоод бүртгэл тул хуульд заасан албан маягт, актыг орлохгүй."
        actions={
          <div className="flex flex-wrap gap-2">
            {access.manage && <Link href="/safety/checklists" className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted"><ListChecks className="size-4" /> Хяналтын хуудас</Link>}
            <Link href="/safety/inspections/new" className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"><Plus className="size-4" /> Үзлэг эхлүүлэх</Link>
          </div>
        } />
      {rows.length === INSPECTION_LIST_LIMIT && <p role="status" className="rounded-md bg-info-subtle px-3 py-2 text-sm text-info-emphasis">Сүүлийн {INSPECTION_LIST_LIMIT} үзлэгийг харуулж байна. Өмнөхийг тайлангаас үзнэ үү.</p>}
      <InspectionTable rows={rows} />
    </div>
  );
}
