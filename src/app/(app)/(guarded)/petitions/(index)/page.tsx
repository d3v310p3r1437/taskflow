import Link from "next/link";
import { BarChart3, Plus, Settings2 } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { listPetitionsCore, petitionYears, PETITION_LIST_LIMIT, type PetitionView } from "@/lib/petitions/core";
import { isPetitionManager, resolvePetitionAccess } from "@/lib/petitions/scope";
import { PeriodLinks } from "@/components/shared/PeriodLinks";
import { PetitionsTable } from "../_components/PetitionsTable";

const EMPTY: Record<PetitionView, string> = {
  mine: "Танд хуваарилсан өргөдөл алга", registered: "Та өргөдөл бүртгээгүй байна", open: "Шийдвэрлэх өргөдөл алга",
  overdue: "Хугацаа хэтэрсэн өргөдөл алга", all: "Энэ онд өргөдөл бүртгэгдээгүй байна",
};
const linkClass = "inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted";

/** MP-19: иргэдийн өргөдөл, гомдол. */
export default async function PetitionsPage({ searchParams }: { searchParams: Promise<{ tab?: string; year?: string }> }) {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const userId = session.user.id;
  const access = await resolvePetitionAccess(userId, orgId);
  const manager = isPetitionManager(access);
  const tabs: TabDef<PetitionView>[] = [
    { key: "mine", label: "Надад хуваарилсан" },
    { key: "registered", label: "Миний бүртгэсэн", visible: access.register },
    { key: "open", label: "Шийдвэрлэх", visible: manager },
    { key: "overdue", label: "Хугацаа хэтэрсэн", visible: manager },
    { key: "all", label: "Бүгд", visible: manager },
  ];
  const q = await searchParams;
  const tab = resolveTab(q.tab, tabs, "mine") ?? "mine";
  const years = tab === "all" ? await petitionYears(orgId) : [];
  const year = years.includes(Number(q.year)) ? Number(q.year) : years[0];
  const rows = await listPetitionsCore({ orgId, userId, access, view: tab, year });

  return (
    <div className="space-y-6">
      <PageHeader title="Өргөдөл, гомдол" description="Иргэдээс ирсэн өргөдөл, гомдол, санал, талархлын бүртгэл, хариуны хяналт."
        actions={
          <div className="flex flex-wrap gap-2">
            {manager && <Link href="/petitions/report" className={linkClass}><BarChart3 className="size-4" /> Тайлан</Link>}
            {access.manage && <Link href="/petitions/settings" className={linkClass}><Settings2 className="size-4" /> Тохиргоо</Link>}
            {access.register && (
              <Link href="/petitions/new" className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                <Plus className="size-4" /> Бүртгэх
              </Link>
            )}
          </div>
        } />
      <TabNav tabs={tabs} active={tab} pathname="/petitions" label="Өргөдлийн хэсгүүд" />
      {years.length > 1 && <PeriodLinks label="Он" items={years.map((y) => ({ href: `/petitions?tab=all&year=${y}`, text: `${y}`, active: y === year }))} />}
      {rows.length === PETITION_LIST_LIMIT && (
        <p role="status" className="rounded-md bg-info-subtle px-3 py-2 text-sm text-info-emphasis">Эхний {PETITION_LIST_LIMIT} өргөдлийг харуулж байна. Бүрэн жагсаалтыг тайлангийн Excel-ээс авна уу.</p>
      )}
      <PetitionsTable rows={rows} emptyTitle={EMPTY[tab]} />
    </div>
  );
}
