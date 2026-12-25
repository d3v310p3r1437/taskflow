import Link from "next/link";
import { BarChart3, Plus } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/shared";
import { PeriodLinks } from "@/components/shared/PeriodLinks";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { investigatesAny, listMySafetyTasks, listSafetyReports, SAFETY_LIST_LIMIT, safetyYears, type SafetyTask, type SafetyView } from "@/lib/safety/core";
import { isSafetyManager, resolveSafetyAccess } from "@/lib/safety/scope";
import { ActionBadges } from "../_components/badges";
import { SafetyTable } from "../_components/SafetyTable";

const EMPTY: Record<SafetyView, string> = {
  mine: "Та зөрчил, осол мэдээлээгүй байна", investigating: "Танд судлан бүртгэх мэдээлэл алга", open: "Шийдвэрлэх мэдээлэл алга", all: "Энэ онд мэдээлэл бүртгэгдээгүй байна",
};

function Tasks({ tasks }: { tasks: SafetyTask[] }) {
  if (tasks.length === 0) return <EmptyState title="Танд хийх арга хэмжээ алга" />;
  return (
    <ul className="space-y-3" data-testid="safety-tasks">
      {tasks.map((t) => (
        <li key={t.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-card p-4">
          <div className="min-w-0">
            <Link href={`/safety/${t.reportId}`} className="break-words font-medium hover:text-primary hover:underline">{t.title}</Link>
            <p className="mt-1 text-sm text-muted-foreground">{t.number} · {t.location} · Хугацаа {t.dueDate}</p>
          </div>
          <ActionBadges status={t.status} overdue={t.overdue} />
        </li>
      ))}
    </ul>
  );
}

/** MP-22: зөрчил, осол, арга хэмжээ. */
export default async function SafetyPage({ searchParams }: { searchParams: Promise<{ tab?: string; year?: string }> }) {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const userId = session.user.id;
  const [access, investigates] = await Promise.all([resolveSafetyAccess(userId, orgId), investigatesAny(orgId, userId)]);
  const manager = isSafetyManager(access);
  const tabs: TabDef<SafetyView | "tasks">[] = [
    { key: "mine", label: "Миний мэдээлсэн" },
    { key: "tasks", label: "Миний хийх арга хэмжээ" },
    { key: "investigating", label: "Миний судлах", visible: investigates },
    { key: "open", label: "Шийдвэрлэх", visible: manager },
    { key: "all", label: "Бүгд", visible: manager },
  ];
  const q = await searchParams;
  const tab = resolveTab(q.tab, tabs, "mine") ?? "mine";
  const years = tab === "all" ? await safetyYears(orgId) : [];
  const year = years.includes(Number(q.year)) ? Number(q.year) : years[0];
  const rows = tab === "tasks" ? [] : await listSafetyReports({ orgId, userId, access, view: tab, year });

  return (
    <div className="space-y-6">
      <PageHeader title="Зөрчил, осол" description="Аюултай нөхцөл, зөрчил, осолд дөхсөн тохиолдол, ослыг мэдээлж, залруулах арга хэмжээг хянана. Дотоод бүртгэл тул үйлдвэрлэлийн ослын албан ёсны акт, мэдэгдэх хуудсыг орлохгүй."
        actions={
          <div className="flex flex-wrap gap-2">
            {manager && <Link href="/safety/report" className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-muted"><BarChart3 className="size-4" /> Тайлан</Link>}
            <Link href="/safety/new" className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"><Plus className="size-4" /> Мэдээлэх</Link>
          </div>
        } />
      <TabNav tabs={tabs} active={tab} pathname="/safety" label="Зөрчил, ослын хэсгүүд" />
      {years.length > 1 && <PeriodLinks label="Он" items={years.map((y) => ({ href: `/safety?tab=all&year=${y}`, text: `${y}`, active: y === year }))} />}
      {rows.length === SAFETY_LIST_LIMIT && (
        <p role="status" className="rounded-md bg-info-subtle px-3 py-2 text-sm text-info-emphasis">Эхний {SAFETY_LIST_LIMIT} мэдээллийг харуулж байна. Бүрэн жагсаалтыг тайлангийн Excel-ээс авна уу.</p>
      )}
      {tab === "tasks" ? <Tasks tasks={await listMySafetyTasks({ orgId, userId })} /> : <SafetyTable rows={rows} emptyTitle={EMPTY[tab]} own={tab === "mine"} />}
    </div>
  );
}
